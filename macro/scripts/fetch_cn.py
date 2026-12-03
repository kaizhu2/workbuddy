#!/usr/bin/env python3
"""
China macro fetcher (AKShare, no API key).
==========================================
Outputs the same "ind" shape as the US block so the front-end can render both
with one renderer:

    {"ind": {"CN_PMI_MFG": {"name":..., "unit":..., "dec":..., "freq":...,
                            "pts": [[date, value], ...], "last":..., "prev":...,
                            "date":...}}, "derived": {...}}

Every source is fetched in a worker thread with a hard deadline; a source that
fails or times out falls back to the previous snapshot on disk, so a partial
upstream outage degrades instead of breaking the build.
"""
from __future__ import annotations

import json
import os
import re
import sys
import time
import warnings
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime

warnings.filterwarnings("ignore")

HERE = os.path.dirname(os.path.abspath(__file__))
CACHE = os.path.join(HERE, ".cache", "cn.json")
DEADLINE = float(os.environ.get("CN_DEADLINE", "150"))


# --------------------------------------------------------------------------
def parse_month(s):
    """'2026年10月份' / '202610' / '2026-10' -> '2026-10-01'"""
    s = str(s)
    m = re.match(r"(\d{4})\D*(\d{1,2})", s)
    if not m:
        return None
    y, mo = int(m.group(1)), int(m.group(2))
    if not (1 <= mo <= 12):
        return None
    return "%04d-%02d-01" % (y, mo)


KEEP = {"D": 800, "M": 240, "Q": 60}


def series(rows, unit, dec, freq, name, src):
    rows = sorted([r for r in rows if r[0] and r[1] is not None])
    if not rows:
        return None
    rows = rows[-KEEP.get(freq, 240):]
    return {
        "name": name, "unit": unit, "dec": dec, "freq": freq, "src": src,
        "pts": [[d, round(float(v), 4)] for d, v in rows],
        "last": round(float(rows[-1][1]), 4),
        "prev": round(float(rows[-2][1]), 4) if len(rows) > 1 else None,
        "chg": (round(float(rows[-1][1]) - float(rows[-2][1]), 4) if len(rows) > 1 else None),
        "date": rows[-1][0],
    }


# --------------------------------------------------------------------------
# individual sources
# --------------------------------------------------------------------------
def f_cpi():
    import akshare as ak
    df = ak.macro_china_cpi()
    rows = []
    for _, r in df.iterrows():
        d = parse_month(r["月份"])
        v = r.get("全国-同比增长")
        if d and v == v:
            rows.append((d, float(v)))
    return {"CN_CPI_YOY": series(rows, "%", 1, "M", "中国 CPI 同比", "国家统计局 / AKShare")}


def f_ppi():
    import akshare as ak
    df = ak.macro_china_ppi()
    rows = []
    for _, r in df.iterrows():
        d = parse_month(r["月份"])
        v = r.get("当月同比增长")
        if d and v == v:
            rows.append((d, float(v)))
    return {"CN_PPI_YOY": series(rows, "%", 1, "M", "中国 PPI 同比", "国家统计局 / AKShare")}


def f_pmi():
    import akshare as ak
    df = ak.macro_china_pmi()
    mfg, nmfg = [], []
    for _, r in df.iterrows():
        d = parse_month(r["月份"])
        if not d:
            continue
        if r.get("制造业-指数") == r.get("制造业-指数"):
            mfg.append((d, float(r["制造业-指数"])))
        if r.get("非制造业-指数") == r.get("非制造业-指数"):
            nmfg.append((d, float(r["非制造业-指数"])))
    return {
        "CN_PMI_MFG": series(mfg, "指数", 1, "M", "中国制造业 PMI", "国家统计局 / AKShare"),
        "CN_PMI_NMFG": series(nmfg, "指数", 1, "M", "中国非制造业 PMI", "国家统计局 / AKShare"),
    }


def f_money():
    import akshare as ak
    df = ak.macro_china_money_supply()
    m2, m1 = [], []
    for _, r in df.iterrows():
        d = parse_month(r["月份"])
        if not d:
            continue
        if r.get("货币和准货币(M2)-同比增长") == r.get("货币和准货币(M2)-同比增长"):
            m2.append((d, float(r["货币和准货币(M2)-同比增长"])))
        if r.get("货币(M1)-同比增长") == r.get("货币(M1)-同比增长"):
            m1.append((d, float(r["货币(M1)-同比增长"])))
    return {
        "CN_M2_YOY": series(m2, "%", 1, "M", "中国 M2 同比", "中国人民银行 / AKShare"),
        "CN_M1_YOY": series(m1, "%", 1, "M", "中国 M1 同比", "中国人民银行 / AKShare"),
    }


def f_srf():
    import akshare as ak
    df = ak.macro_china_shrzgm()
    rows = []
    for _, r in df.iterrows():
        d = parse_month(r["月份"])
        v = r.get("社会融资规模增量")
        if d and v == v:
            rows.append((d, float(v)))
    rows.sort()
    out = {"CN_SRF": series(rows, "亿元", 0, "M", "社会融资规模增量", "中国人民银行 / AKShare")}
    if rows:
        # 12 个月滚动合计，消除春节与季节性
        roll = []
        for i in range(11, len(rows)):
            roll.append((rows[i][0], sum(x[1] for x in rows[i - 11:i + 1])))
        out["CN_SRF_12M"] = series(roll, "万亿元", 2, "M", "社融 12 个月滚动合计", "中国人民银行 / AKShare")
        for p in out["CN_SRF_12M"]["pts"]:
            p[1] = round(p[1] / 1e4, 4)
        out["CN_SRF_12M"]["last"] = out["CN_SRF_12M"]["pts"][-1][1]
        if len(out["CN_SRF_12M"]["pts"]) > 1:
            out["CN_SRF_12M"]["prev"] = out["CN_SRF_12M"]["pts"][-2][1]
    return out


def f_loan():
    """新增人民币贷款（月度，比社融更新更快），12M 滚动作为信用脉冲代理。"""
    import akshare as ak
    df = ak.macro_china_new_financial_credit()
    rows = []
    for _, r in df.iterrows():
        d = parse_month(r["月份"])
        v = r.get("当月")
        if d and v == v and v is not None:
            rows.append((d, float(v)))
    rows.sort()
    out = {"CN_LOAN": series(rows, "亿元", 0, "M", "新增人民币贷款", "中国人民银行 / AKShare")}
    if len(rows) > 12:
        roll = [(rows[i][0], sum(x[1] for x in rows[i - 11:i + 1]) / 1e4) for i in range(11, len(rows))]
        out["CN_CREDIT"] = series(roll, "万亿元", 2, "M", "新增贷款 12M 滚动", "中国人民银行 / AKShare")
    return out


def f_gdp():
    import akshare as ak
    df = ak.macro_china_gdp()
    rows = []
    for _, r in df.iterrows():
        q = str(r["季度"])
        m = re.match(r"(\d{4})年第([\d\-]+)季度", q)
        if not m:
            continue
        y = int(m.group(1))
        n = int(re.findall(r"\d+", m.group(2))[-1])   # 累计口径取最后一季
        v = r.get("国内生产总值-同比增长")
        if v == v:
            rows.append(("%04d-%02d-01" % (y, n * 3), float(v)))
    return {"CN_GDP_YOY": series(rows, "%", 1, "Q", "中国 GDP 同比", "国家统计局 / AKShare")}


def f_indpro():
    import akshare as ak
    df = ak.macro_china_gyzjz()
    rows = []
    for _, r in df.iterrows():
        d = parse_month(r["月份"])
        v = r.get("同比增长")
        if d and v == v and v is not None:
            rows.append((d, float(v)))
    return {"CN_IP_YOY": series(rows, "%", 1, "M", "中国工业增加值同比", "国家统计局 / AKShare")}


def f_retail():
    import akshare as ak
    df = ak.macro_china_consumer_goods_retail()
    rows = []
    for _, r in df.iterrows():
        d = parse_month(r["月份"])
        v = r.get("同比增长")
        if d and v == v:
            rows.append((d, float(v)))
    return {"CN_RETAIL_YOY": series(rows, "%", 1, "M", "中国社零同比", "国家统计局 / AKShare")}


def f_lpr():
    import akshare as ak
    df = ak.macro_china_lpr()
    a, b = [], []
    for _, r in df.iterrows():
        d = str(r["TRADE_DATE"])[:10]
        if r.get("LPR1Y") == r.get("LPR1Y"):
            a.append((d, float(r["LPR1Y"])))
        if r.get("LPR5Y") == r.get("LPR5Y"):
            b.append((d, float(r["LPR5Y"])))
    return {
        "CN_LPR1Y": series(a, "%", 2, "M", "LPR 1 年", "全国银行间同业拆借中心"),
        "CN_LPR5Y": series(b, "%", 2, "M", "LPR 5 年", "全国银行间同业拆借中心"),
    }


def f_cgb():
    """中债 + 美债收益率（同一接口，含中美利差），是本页最关键的一条中国数据。"""
    import akshare as ak
    df = ak.bond_zh_us_rate(start_date="20100101")
    cols = {
        "CN_CGB2": ("中国国债收益率2年", "中国国债 2Y", 2),
        "CN_CGB5": ("中国国债收益率5年", "中国国债 5Y", 2),
        "CN_CGB10": ("中国国债收益率10年", "中国国债 10Y", 2),
        "CN_CGB30": ("中国国债收益率30年", "中国国债 30Y", 2),
        "US_UST2_X": ("美国国债收益率2年", "美国国债 2Y（同源）", 2),
        "US_UST10_X": ("美国国债收益率10年", "美国国债 10Y（同源）", 2),
    }
    out, cache = {}, {}
    for _, r in df.iterrows():
        d = str(r["日期"])[:10]
        for k, (col, nm, dec) in cols.items():
            v = r.get(col)
            if v == v and v is not None:
                cache.setdefault(k, []).append((d, float(v)))
    for k, (col, nm, dec) in cols.items():
        out[k] = series(cache.get(k, []), "%", dec, "D", nm, "中债 / 财政部 / AKShare")
    # 中美利差（bp）
    if out.get("CN_CGB10") and out.get("US_UST10_X"):
        us = dict((d, v) for d, v in out["US_UST10_X"]["pts"])
        rows = [(d, (v - us[d]) * 100) for d, v in out["CN_CGB10"]["pts"] if d in us]
        out["CN_US_10Y_BP"] = series(rows, "bp", 0, "D", "中美 10Y 利差", "中债 − 美债")
    if out.get("CN_CGB2") and out.get("US_UST2_X"):
        us = dict((d, v) for d, v in out["US_UST2_X"]["pts"])
        rows = [(d, (v - us[d]) * 100) for d, v in out["CN_CGB2"]["pts"] if d in us]
        out["CN_US_2Y_BP"] = series(rows, "bp", 0, "D", "中美 2Y 利差", "中债 − 美债")
    out.pop("US_UST2_X", None)
    out.pop("US_UST10_X", None)
    return out


def f_northbound():
    import akshare as ak
    df = ak.stock_hsgt_north_net_flow_in_em(symbol="北上")
    rows = []
    for _, r in df.iterrows():
        rows.append((str(r.iloc[0])[:10], float(r.iloc[1])))
    return {"CN_NORTH": series(rows[-500:], "亿元", 1, "D", "北向资金净流入", "东方财富 / AKShare")}


SOURCES = [
    ("cpi", f_cpi), ("ppi", f_ppi), ("pmi", f_pmi), ("money", f_money),
    ("srf", f_srf), ("gdp", f_gdp), ("indpro", f_indpro), ("retail", f_retail),
    ("lpr", f_lpr), ("cgb", f_cgb), ("loan", f_loan),
]


def _worker(name):
    fn = dict(SOURCES)[name]
    try:
        return name, fn()
    except Exception as e:
        print("  ! %s: %s" % (name, str(e)[:90]), file=sys.stderr)
        return name, None


def main():
    t0 = time.time()
    ind, done = {}, []

    # 每个数据源在独立子进程里跑，超时就杀掉——AKShare 的接口偶尔会挂住，
    # 用线程无法强杀，会把整个构建卡死。
    import multiprocessing as mp
    names = [n for n, _ in SOURCES]
    try:
        ctx = mp.get_context("fork")
    except ValueError:
        ctx = mp.get_context()
    pool = ctx.Pool(processes=5)
    try:
        res = pool.map_async(_worker, names)
        got = res.get(timeout=DEADLINE)
    except Exception:
        print("  ! deadline %.0fs reached, using partial results" % DEADLINE, file=sys.stderr)
        got = []
    finally:
        pool.terminate()
        pool.join()

    for name, out in got:
        if out:
            ind.update({k: v for k, v in out.items() if v})
            done.append(name)

    # fallback to cache for anything missing
    old = {}
    try:
        with open(CACHE, encoding="utf-8") as fh:
            old = json.load(fh)
    except Exception:
        pass
    for k, v in (old.get("ind") or {}).items():
        if k not in ind:
            ind[k] = v

    # derived
    d = {}
    def add(key, a, b, fn, label):
        if ind.get(a) and ind.get(b):
            am = dict((x[0], x[1]) for x in ind[a]["pts"])
            rows = [(dt, fn(v, am[dt])) for dt, v in ind[b]["pts"] if dt in am]
            d[key] = series(rows, "pp", 2, "M", label, "计算值")
    add("CN_M1M2_PP", "CN_M2_YOY", "CN_M1_YOY", lambda m2, m1: m1 - m2, "M1 − M2 剪刀差")
    add("CN_CPI_PPI_PP", "CN_CPI_YOY", "CN_PPI_YOY", lambda ppi, cpi: cpi - ppi, "CPI − PPI 剪刀差")

    if ind.get("CN_PMI_MFG"):
        p = ind["CN_PMI_MFG"]["pts"]
        rows = [(p[i][0], sum(x[1] for x in p[i - 2:i + 1]) / 3) for i in range(2, len(p))]
        d["CN_PMI_3M"] = series(rows, "指数", 2, "M", "制造业 PMI 3 个月均值", "计算值")

    if ind.get("CN_US_10Y_BP"):
        p = ind["CN_US_10Y_BP"]["pts"]
        if len(p) > 21:
            d["CN_US_10Y_CHG20"] = round(p[-1][1] - p[-21][1], 1)

    payload = {
        "updated_cn": datetime.now().strftime("%Y-%m-%d %H:%M"),
        "ind": ind,
        "derived": d,
        "ok": done,
    }
    os.makedirs(os.path.dirname(CACHE), exist_ok=True)
    with open(CACHE, "w", encoding="utf-8") as fh:
        json.dump(payload, fh, ensure_ascii=False)
    print("china: %d series (%d/%d sources) in %.1fs" % (len(ind), len(done), len(names), time.time() - t0), file=sys.stderr)
    return payload


if __name__ == "__main__":
    out = main()
    if "--print" in sys.argv:
        print(json.dumps(out, ensure_ascii=False)[:2000])
