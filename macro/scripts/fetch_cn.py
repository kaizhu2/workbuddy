#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
China macro fetcher — direct Eastmoney Datacenter API (zero-dep) + AKShare fallback.
====================================================================================
Outputs the same "ind" shape as the US block so the front-end can render both
with one renderer:

    {"ind": {"CN_PMI_MFG": {"name":..., "unit":..., "dec":..., "freq":...,
                            "pts": [[date, value], ...], "last":..., "prev":...,
                            "date":...}}, "derived": {...}}

Upgrades:
  * Direct Eastmoney Datacenter APIs (no AKShare required in CI or local env)
  * Fixes CN_M1M2_PP sign bug (M1 - M2, previously inverted as M2 - M1)
  * Adds 6 institutional China pillars:
      - CN_EXPORTS_YOY / CN_IMPORTS_YOY / CN_TRADE_BAL (Customs trade cycle)
      - CN_FAI_YOY (Fixed Asset Investment — domestic capex/property drag)
      - CN_HOUSE_YOY (Tier-1 4-city existing home price YoY — property cycle)
      - CN_TAX_YOY (Fiscal tax revenue YoY — fiscal health)
"""
import json
import os
import re
import sys
import time
import warnings
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime

import requests

warnings.filterwarnings("ignore")

HERE = os.path.dirname(os.path.abspath(__file__))
CACHE = os.path.join(HERE, ".cache", "cn.json")
EM_URL = "https://datacenter-web.eastmoney.com/api/data/v1/get"
UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
                    "(KHTML, like Gecko) Chrome/122.0 Safari/537.36"}

KEEP = {"D": 800, "M": 240, "Q": 60}


def parse_month(s):
    """'2026年10月份' / '2026-10-01 00:00:00' / '202610' -> '2026-10-01'"""
    s = str(s or "")
    m = re.match(r"(\d{4})\D*(\d{1,2})", s)
    if not m:
        return None
    y, mo = int(m.group(1)), int(m.group(2))
    if not (1 <= mo <= 12):
        return None
    return "%04d-%02d-01" % (y, mo)


def _isnum(v):
    if v is None:
        return False
    try:
        x = float(v)
        return x == x
    except (TypeError, ValueError):
        return False


def series(rows, unit, dec, freq, name, src):
    dedup = {}
    for d, v in rows:
        if d and _isnum(v):
            dedup[d] = float(v)
    items = sorted(dedup.items())
    if not items:
        return None
    items = items[-KEEP.get(freq, 240):]
    return {
        "name": name, "unit": unit, "dec": dec, "freq": freq, "src": src,
        "pts": [[d, round(v, 4)] for d, v in items],
        "last": round(items[-1][1], 4),
        "prev": round(items[-2][1], 4) if len(items) > 1 else None,
        "chg": (round(items[-1][1] - items[-2][1], 4) if len(items) > 1 else None),
        "date": items[-1][0],
    }


def em_fetch(report, sort_col="REPORT_DATE", page_size=260, pages=1, filt=None):
    """Direct Eastmoney Datacenter query (fast, no AKShare needed)."""
    out = []
    sess = requests.Session()
    sess.headers.update(UA)
    for pg in range(1, pages + 1):
        params = {
            "reportName": report,
            "columns": "ALL",
            "pageSize": page_size,
            "pageNumber": pg,
            "sortColumns": sort_col,
            "sortTypes": "-1",
        }
        if filt:
            params["filter"] = filt
        ok = False
        for _ in range(2):
            try:
                r = sess.get(EM_URL, params=params, timeout=18)
                if r.status_code == 200:
                    j = r.json()
                    data = (j.get("result") or {}).get("data") or []
                    out.extend(data)
                    ok = True
                    if len(data) < page_size:
                        return out
                    break
            except Exception:
                time.sleep(0.8)
        if not ok:
            break
    return out


# --------------------------------------------------------------------------
# individual sources (Direct Eastmoney API)
# --------------------------------------------------------------------------
def f_cpi():
    data = em_fetch("RPT_ECONOMY_CPI", "REPORT_DATE", 240)
    rows = []
    for r in data:
        d = parse_month(r.get("REPORT_DATE"))
        v = r.get("NATIONAL_SAME")
        if d and _isnum(v):
            rows.append((d, float(v)))
    return {"CN_CPI_YOY": series(rows, "%", 1, "M", "中国 CPI 同比", "国家统计局 / 东方财富")}


def f_ppi():
    data = em_fetch("RPT_ECONOMY_PPI", "REPORT_DATE", 240)
    rows = []
    for r in data:
        d = parse_month(r.get("REPORT_DATE"))
        v = r.get("BASE_SAME")
        if d and _isnum(v):
            rows.append((d, float(v)))
    return {"CN_PPI_YOY": series(rows, "%", 1, "M", "中国 PPI 同比", "国家统计局 / 东方财富")}


def f_pmi():
    data = em_fetch("RPT_ECONOMY_PMI", "REPORT_DATE", 240)
    mfg, nmfg = [], []
    for r in data:
        d = parse_month(r.get("REPORT_DATE"))
        if not d:
            continue
        if _isnum(r.get("MAKE_INDEX")):
            mfg.append((d, float(r["MAKE_INDEX"])))
        if _isnum(r.get("NMAKE_INDEX")):
            nmfg.append((d, float(r["NMAKE_INDEX"])))
    return {
        "CN_PMI_MFG": series(mfg, "指数", 1, "M", "中国制造业 PMI", "国家统计局 / 东方财富"),
        "CN_PMI_NMFG": series(nmfg, "指数", 1, "M", "中国非制造业 PMI", "国家统计局 / 东方财富"),
    }


def f_money():
    data = em_fetch("RPT_ECONOMY_CURRENCY_SUPPLY", "REPORT_DATE", 240)
    m2, m1 = [], []
    for r in data:
        d = parse_month(r.get("REPORT_DATE"))
        if not d:
            continue
        if _isnum(r.get("BASIC_CURRENCY_SAME")):
            m2.append((d, float(r["BASIC_CURRENCY_SAME"])))
        if _isnum(r.get("CURRENCY_SAME")):
            m1.append((d, float(r["CURRENCY_SAME"])))
    return {
        "CN_M2_YOY": series(m2, "%", 1, "M", "中国 M2 同比", "中国人民银行 / 东方财富"),
        "CN_M1_YOY": series(m1, "%", 1, "M", "中国 M1 同比", "中国人民银行 / 东方财富"),
    }


def f_loan():
    """新增人民币贷款（月度）及 12M 滚动合计（信用脉冲）。"""
    data = em_fetch("RPT_ECONOMY_RMB_LOAN", "REPORT_DATE", 240)
    rows = []
    for r in data:
        d = parse_month(r.get("REPORT_DATE"))
        v = r.get("RMB_LOAN")
        if d and _isnum(v):
            rows.append((d, float(v)))
    rows = sorted(dict(rows).items())
    out = {"CN_LOAN": series(rows, "亿元", 0, "M", "新增人民币贷款", "中国人民银行 / 东方财富")}
    if len(rows) >= 12:
        roll = [(rows[i][0], sum(x[1] for x in rows[i - 11:i + 1]) / 1e4) for i in range(11, len(rows))]
        out["CN_CREDIT"] = series(roll, "万亿元", 2, "M", "新增贷款 12M 滚动", "中国人民银行 / 东方财富")
    return out


def f_srf():
    """社会融资规模增量（仅 AKShare 可得；若失败由缓存兜底）。"""
    try:
        import akshare as ak
        df = ak.macro_china_shrzgm()
        rows = []
        for _, r in df.iterrows():
            d = parse_month(r["月份"])
            v = r.get("社会融资规模增量")
            if d and _isnum(v):
                rows.append((d, float(v)))
        rows = sorted(dict(rows).items())
        out = {"CN_SRF": series(rows, "亿元", 0, "M", "社会融资规模增量", "中国人民银行 / AKShare")}
        if len(rows) >= 12:
            roll = [(rows[i][0], sum(x[1] for x in rows[i - 11:i + 1]) / 1e4) for i in range(11, len(rows))]
            out["CN_SRF_12M"] = series(roll, "万亿元", 2, "M", "社融 12 个月滚动合计", "中国人民银行 / AKShare")
        return out
    except Exception:
        return {}


def f_gdp():
    data = em_fetch("RPT_ECONOMY_GDP", "REPORT_DATE", 80)
    rows = []
    for r in data:
        d = parse_month(r.get("REPORT_DATE"))
        v = r.get("SUM_SAME")
        if d and _isnum(v):
            rows.append((d, float(v)))
    return {"CN_GDP_YOY": series(rows, "%", 1, "Q", "中国 GDP 同比", "国家统计局 / 东方财富")}


def f_indpro():
    data = em_fetch("RPT_ECONOMY_INDUS_GROW", "REPORT_DATE", 240)
    rows = []
    for r in data:
        d = parse_month(r.get("REPORT_DATE"))
        v = r.get("BASE_SAME")
        if d and _isnum(v):
            rows.append((d, float(v)))
    return {"CN_IP_YOY": series(rows, "%", 1, "M", "中国工业增加值同比", "国家统计局 / 东方财富")}


def f_retail():
    data = em_fetch("RPT_ECONOMY_TOTAL_RETAIL", "REPORT_DATE", 240)
    rows = []
    for r in data:
        d = parse_month(r.get("REPORT_DATE"))
        v = r.get("RETAIL_TOTAL_SAME")
        if d and _isnum(v):
            rows.append((d, float(v)))
    return {"CN_RETAIL_YOY": series(rows, "%", 1, "M", "中国社零同比", "国家统计局 / 东方财富")}


def f_customs():
    """中国海关进出口同比与月度贸易顺差（外需核心锚）。"""
    data = em_fetch("RPT_ECONOMY_CUSTOMS", "REPORT_DATE", 180)
    exp, imp, bal = [], [], []
    for r in data:
        d = parse_month(r.get("REPORT_DATE"))
        if not d:
            continue
        if _isnum(r.get("EXIT_BASE_SAME")):
            exp.append((d, float(r["EXIT_BASE_SAME"])))
        if _isnum(r.get("IMPORT_BASE_SAME")):
            imp.append((d, float(r["IMPORT_BASE_SAME"])))
        if _isnum(r.get("EXIT_BASE")) and _isnum(r.get("IMPORT_BASE")):
            # EXIT_BASE / IMPORT_BASE 为千美元 → 除以 1e6 = 十亿美元
            bal.append((d, (float(r["EXIT_BASE"]) - float(r["IMPORT_BASE"])) / 1e6))
    return {
        "CN_EXPORTS_YOY": series(exp, "%", 1, "M", "中国出口同比", "海关总署 / 东方财富"),
        "CN_IMPORTS_YOY": series(imp, "%", 1, "M", "中国进口同比", "海关总署 / 东方财富"),
        "CN_TRADE_BAL": series(bal, "十亿美元", 1, "M", "中国贸易顺差", "海关总署 / 东方财富"),
    }


def f_fai():
    """固定资产投资同比（内需与地产/基建投资动能）。"""
    data = em_fetch("RPT_ECONOMY_ASSET_INVEST", "REPORT_DATE", 180)
    rows = []
    for r in data:
        d = parse_month(r.get("REPORT_DATE"))
        v = r.get("BASE_SAME")
        if d and _isnum(v):
            rows.append((d, float(v)))
    return {"CN_FAI_YOY": series(rows, "%", 1, "M", "中国固投同比", "国家统计局 / 东方财富")}


def f_house_price():
    """一线四城（北上广深）二手住宅价格同比均值（地产价格周期核心读数）。"""
    filt = '(CITY in ("北京","上海","广州","深圳"))'
    data = em_fetch("RPT_ECONOMY_HOUSE_PRICE", "REPORT_DATE", 500, pages=2, filt=filt)
    by_dt_sec = {}
    by_dt_new = {}
    for r in data:
        d = parse_month(r.get("REPORT_DATE"))
        if not d:
            continue
        v2 = r.get("SECOND_HOUSE_SAME")
        v1 = r.get("FIRST_COMHOUSE_SAME")
        if _isnum(v2):
            by_dt_sec.setdefault(d, []).append(float(v2) - 100.0)
        if _isnum(v1):
            by_dt_new.setdefault(d, []).append(float(v1) - 100.0)
    sec_rows = [(d, sum(vs) / len(vs)) for d, vs in sorted(by_dt_sec.items()) if vs]
    new_rows = [(d, sum(vs) / len(vs)) for d, vs in sorted(by_dt_new.items()) if vs]
    out = {}
    if sec_rows:
        out["CN_HOUSE_YOY"] = series(sec_rows, "%", 1, "M", "一线二手房价同比", "国家统计局70城 / 东方财富")
    if new_rows:
        out["CN_HOUSE_NEW_YOY"] = series(new_rows, "%", 1, "M", "一线新房价格同比", "国家统计局70城 / 东方财富")
    return out


def f_tax():
    """全国税收收入同比（财政周期健康度）。"""
    data = em_fetch("RPT_ECONOMY_TAX", "REPORT_DATE", 80)
    rows = []
    for r in data:
        d = parse_month(r.get("REPORT_DATE"))
        v = r.get("TAX_INCOME_SAME")
        if d and _isnum(v):
            rows.append((d, float(v)))
    return {"CN_TAX_YOY": series(rows, "%", 1, "Q", "中国税收收入同比", "财政部 / 东方财富")}


def f_lpr():
    data = em_fetch("RPTA_WEB_RATE", "TRADE_DATE", 240)
    a, b = [], []
    for r in data:
        d = str(r.get("TRADE_DATE") or "")[:10]
        if not d:
            continue
        if _isnum(r.get("LPR1Y")):
            a.append((d, float(r["LPR1Y"])))
        if _isnum(r.get("LPR5Y")):
            b.append((d, float(r["LPR5Y"])))
    return {
        "CN_LPR1Y": series(a, "%", 2, "M", "LPR 1 年", "全国银行间同业拆借中心 / 东方财富"),
        "CN_LPR5Y": series(b, "%", 2, "M", "LPR 5 年", "全国银行间同业拆借中心 / 东方财富"),
    }


def f_cgb():
    """中债 + 美债收益率曲线（直接东财 RPTA_WEB_TREASURYYIELD，日频最新）。"""
    data = em_fetch("RPTA_WEB_TREASURYYIELD", "SOLAR_DATE", 500, pages=2)
    cols = {
        "CN_CGB2": ("EMM00588704", "中国国债 2Y", 2),
        "CN_CGB5": ("EMM00166462", "中国国债 5Y", 2),
        "CN_CGB10": ("EMM00166466", "中国国债 10Y", 2),
        "CN_CGB30": ("EMM00166469", "中国国债 30Y", 2),
        "US_UST2_X": ("EMG00001306", "美国国债 2Y（同源）", 2),
        "US_UST10_X": ("EMG00001310", "美国国债 10Y（同源）", 2),
    }
    cache = {}
    for r in data:
        d = str(r.get("SOLAR_DATE") or "")[:10]
        if not d:
            continue
        for k, (col, nm, dec) in cols.items():
            v = r.get(col)
            if _isnum(v):
                cache.setdefault(k, []).append((d, float(v)))
    out = {}
    for k, (col, nm, dec) in cols.items():
        out[k] = series(cache.get(k, []), "%", dec, "D", nm, "中债 / 财政部 / 东方财富")
    if out.get("CN_CGB10") and out.get("US_UST10_X"):
        us = dict((d, v) for d, v in out["US_UST10_X"]["pts"])
        rows = [(d, (v - us[d]) * 100.0) for d, v in out["CN_CGB10"]["pts"] if d in us]
        out["CN_US_10Y_BP"] = series(rows, "bp", 0, "D", "中美 10Y 利差", "中债 − 美债")
    if out.get("CN_CGB2") and out.get("US_UST2_X"):
        us = dict((d, v) for d, v in out["US_UST2_X"]["pts"])
        rows = [(d, (v - us[d]) * 100.0) for d, v in out["CN_CGB2"]["pts"] if d in us]
        out["CN_US_2Y_BP"] = series(rows, "bp", 0, "D", "中美 2Y 利差", "中债 − 美债")
    out.pop("US_UST2_X", None)
    out.pop("US_UST10_X", None)
    return out


SOURCES = [
    ("cpi", f_cpi), ("ppi", f_ppi), ("pmi", f_pmi), ("money", f_money),
    ("loan", f_loan), ("gdp", f_gdp), ("indpro", f_indpro), ("retail", f_retail),
    ("customs", f_customs), ("fai", f_fai), ("house", f_house_price), ("tax", f_tax),
    ("lpr", f_lpr), ("cgb", f_cgb), ("srf", f_srf),
]


def _run_one(item):
    name, fn = item
    try:
        return name, fn()
    except Exception as e:
        print("  ! cn/%s: %s" % (name, str(e)[:90]), file=sys.stderr)
        return name, None


def main():
    t0 = time.time()
    ind, done = {}, []

    with ThreadPoolExecutor(max_workers=6) as ex:
        for name, out in ex.map(_run_one, SOURCES):
            if out:
                valid = {k: v for k, v in out.items() if v}
                if valid:
                    ind.update(valid)
                    done.append(name)

    # fallback to cache for anything missing
    old = {}
    try:
        with open(CACHE, encoding="utf-8") as fh:
            old = json.load(fh)
    except Exception:
        pass
    for k, v in (old.get("ind") or {}).items():
        if k not in ind and v:
            ind[k] = v

    # derived (FIXED: explicit map alignment — NEVER invert argument order!)
    d = {}

    def add_diff(key, left_id, right_id, label):
        """Computes left_id - right_id on common dates."""
        if ind.get(left_id) and ind.get(right_id):
            rm = dict((x[0], x[1]) for x in ind[right_id]["pts"])
            rows = [(dt, v - rm[dt]) for dt, v in ind[left_id]["pts"] if dt in rm]
            d[key] = series(rows, "pp", 2, "M", label, "计算值")

    # CRITICAL FIX: M1 - M2 (previously accidentally computed M2 - M1!)
    add_diff("CN_M1M2_PP", "CN_M1_YOY", "CN_M2_YOY", "M1 − M2 剪刀差")
    add_diff("CN_CPI_PPI_PP", "CN_CPI_YOY", "CN_PPI_YOY", "CPI − PPI 剪刀差")

    if ind.get("CN_PMI_MFG"):
        p = ind["CN_PMI_MFG"]["pts"]
        rows = [(p[i][0], sum(x[1] for x in p[i - 2:i + 1]) / 3.0) for i in range(2, len(p))]
        d["CN_PMI_3M"] = series(rows, "指数", 2, "M", "制造业 PMI 3 个月均值", "计算值")

    if ind.get("CN_US_10Y_BP"):
        p = ind["CN_US_10Y_BP"]["pts"]
        if len(p) > 21:
            d["CN_US_10Y_CHG20"] = round(p[-1][1] - p[-21][1], 1)

    if ind.get("CN_CREDIT"):
        p = ind["CN_CREDIT"]["pts"]
        if len(p) > 12:
            yoy_rows = [(p[i][0], (p[i][1] / p[i - 12][1] - 1.0) * 100.0)
                        for i in range(12, len(p)) if p[i - 12][1]]
            d["CN_CREDIT_YOY"] = series(yoy_rows, "%", 1, "M", "新增贷款 12M 滚动同比", "计算值")

    payload = {
        "updated_cn": datetime.now().strftime("%Y-%m-%d %H:%M"),
        "ind": ind,
        "derived": d,
        "ok": done,
    }
    os.makedirs(os.path.dirname(CACHE), exist_ok=True)
    with open(CACHE, "w", encoding="utf-8") as fh:
        json.dump(payload, fh, ensure_ascii=False)
    print("china: %d series (%d/%d sources) in %.1fs" % (len(ind), len(done), len(SOURCES), time.time() - t0),
          file=sys.stderr)
    return payload


if __name__ == "__main__":
    out = main()
    if "--print" in sys.argv:
        print(json.dumps({
            "ind": {k: (v.get("date"), v.get("last")) for k, v in out["ind"].items()},
            "derived": {k: (v.get("date"), v.get("last")) if isinstance(v, dict) else v for k, v in out["derived"].items()},
        }, ensure_ascii=False, indent=1))
