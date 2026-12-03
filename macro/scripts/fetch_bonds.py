#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Bond page data builder — 中美债券（国债 / 信用债）
==================================================
Sources (all free, no key):
  * FRED CSV              — DGS1/10 全历史、ACM 期限溢价 (THREEFY*)、JOLTS 离职率
  * ind / cn 参数         — 复用 fetch_data.py 已抓好的美/中宏观序列
  * AKShare bond_zh_us_rate — 中债 2/5/10/30Y 全历史（回测）
  * AKShare repo_rate_hist  — DR001/DR007 资金面（chinamoney）
  * AKShare macro_china_real_estate — 国房景气指数
  * TreasuryDirect TA_WS  — 国债拍卖 bid-to-cover / 尾部
  * TIC mfh.txt           — 外资（中日）持仓月度

Backtest: 由收益率序列构造 10Y 恒久期总回报代理（票息 + 久期×Δy），
组合 = 动量 + 期限溢价 z + 流动性水位（美国）/ 动量 + M1−M2 + PPI 方向（中国），
含成本、10% 波动率目标、信号滞后一日。
"""
from __future__ import annotations

import math
import re
import sys
import time as _t
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta

import json
import os
import subprocess

import requests

sys.path.insert(0, __file__.rsplit("/", 1)[0])
HERE = os.path.dirname(os.path.abspath(__file__))
CACHE = os.path.join(HERE, ".cache", "bonds_daily.json")


def cache_get(key):
    try:
        with open(CACHE, encoding="utf-8") as fh:
            j = json.load(fh)
        if j.get("date") == datetime.now().strftime("%Y-%m-%d"):
            return j.get(key)
    except Exception:
        pass
    return None


def cache_put(key, val):
    try:
        os.makedirs(os.path.dirname(CACHE), exist_ok=True)
        try:
            with open(CACHE, encoding="utf-8") as fh:
                j = json.load(fh)
        except Exception:
            j = {}
        if j.get("date") != datetime.now().strftime("%Y-%m-%d"):
            j = {"date": datetime.now().strftime("%Y-%m-%d")}
        j[key] = val
        with open(CACHE, "w", encoding="utf-8") as fh:
            json.dump(j, fh)
    except Exception:
        pass
import backtest as B  # noqa: E402

UA = {"User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 "
                    "(KHTML, like Gecko) Chrome/122.0 Safari/537.36"}
FRED = "https://fred.stlouisfed.org/graph/fredgraph.csv"
TEN_Y = 2520  # ~10 年交易日


# ---------------------------------------------------------------------------
def fred(sid, start="20140101"):
    url = FRED + "?id=" + sid + "&cosd=" + (start or "20140101")
    for _ in range(3):
        try:
            r = subprocess.run(["curl", "-s", "--max-time", "45", url],
                               capture_output=True, text=True, timeout=60)
            txt = r.stdout or ""
            if "VALUE" not in txt[:200] and "," not in txt:
                _t.sleep(1.5)
                continue
            out = []
            for row in txt.strip().splitlines()[1:]:
                p = row.split(",")
                if len(p) >= 2 and p[1] not in (".", ""):
                    try:
                        out.append((p[0], float(p[1])))
                    except ValueError:
                        pass
            if out:
                return out
        except Exception:
            _t.sleep(1.5)
    return []


def trim(pts, n):
    return pts[-n:] if len(pts) > n else pts


def ser_obj(pts, unit, label, en, dec=2, keep=430):
    """与前端 IND 结构一致: pts / last / chg / chg20 / date / unit / label / en"""
    pts = [p for p in pts if p[1] is not None and not (isinstance(p[1], float) and math.isnan(p[1]))]
    if not pts:
        return None
    last = pts[-1][1]
    chg = last - pts[-2][1] if len(pts) > 1 else None
    chg20 = last - pts[-21][1] if len(pts) > 21 else None
    return {"pts": [[d, round(v, dec)] for d, v in trim(pts, keep)], "last": round(last, dec),
            "chg": None if chg is None else round(chg, dec), "chg20": None if chg20 is None else round(chg20, dec),
            "date": pts[-1][0], "unit": unit, "label": label, "en": en, "dec": dec}


def weekly(pts, n=180):
    return B.weekly(pts, n)


# ---------------------------------------------------------------------------
# 10Y 恒久期总回报代理
# ---------------------------------------------------------------------------
def duration10(y):
    """10Y 息票债修正久期（半年付息，票息=y，par bond）。"""
    if not y or y <= 0:
        return 8.0
    r = y / 200.0
    n = 20
    mac_periods = (1 + r) / r * (1 - (1 + r) ** (-n)) if r else n
    mac_years = mac_periods / 2.0
    return mac_years / (1 + r)


def proxy_px(yields):
    """由收益率序列构造总回报指数（日频，含票息按天计提）。"""
    px, cur = [], 100.0
    prev = None
    for d, y in yields:
        if prev is not None and prev > 0:
            r = y / 100.0 / 365.0 - duration10(y) * (y - prev) / 100.0
            cur *= (1 + r)
        px.append((d, cur))
        prev = y
    return px


def zsig(xs, n=252, cap=2.0):
    z = B.zscore(xs, n)
    return [0.0 if v is None else max(-1.0, min(1.0, v / cap)) for v in z]


def to_daily(monthly, dates):
    """月度序列按日期前向填充到日频。"""
    monthly = sorted(monthly)
    out, i, cur = [], 0, None
    for d in dates:
        while i < len(monthly) and monthly[i][0] <= d:
            cur = monthly[i][1]
            i += 1
        out.append(cur)
    return out


def run_bt(px, pos_list, weights, dates, name, desc):
    tot = sum(weights)
    pos = [sum(p[i] * w for p, w in zip(pos_list, weights)) / tot for i in range(len(px))]
    pxv = [p[1] for p in px]
    pnl, levs, turns = B.backtest(pxv, pos, vol_target=0.10, cost_bp=3.0)
    st = B.stats(pnl, levs, turns)
    eq = []
    v = 1.0
    for i, r in enumerate(pnl):
        v *= 1 + r
        if i % 21 == 0:
            eq.append([px[i][0], round(v, 4)])
    if not eq or eq[-1][0] != px[-1][0]:
        eq.append([px[-1][0], round(v, 4)])
    # 纯动量与买入持有对照
    pm, pm_lev, pm_turn = B.backtest(pxv, B.sig_tsmom(pxv), vol_target=0.10, cost_bp=3.0)
    return {"name": name, "desc": desc, "stats": st,
            "mom": B.stats(pm, pm_lev, pm_turn), "bh": B.stats([0.0] + [pxv[i] / pxv[i - 1] - 1 for i in range(1, len(pxv))]),
            "equity": eq}


# ---------------------------------------------------------------------------
def fetch_auctions():
    out = []
    def one(tp):
        for _ in range(2):
            try:
                r = requests.get("https://www.treasurydirect.gov/TA_WS/securities/search",
                                 params={"days": 130, "type": tp, "format": "json"}, headers=UA, timeout=40)
                if r.status_code == 200:
                    return r.json()
            except Exception:
                pass
            _t.sleep(1.0)
        return []
    with ThreadPoolExecutor(max_workers=3) as ex:
        rows = sum(ex.map(one, ["Bill", "Note", "Bond"]), [])
    cutoff = (datetime.now() - timedelta(days=130)).strftime("%Y-%m-%d")
    seen = set()
    for k in rows:
        try:
            btc = float(k.get("bidToCoverRatio") or "")
        except ValueError:
            continue
        d = (k.get("competitiveAuctionCloseDate") or k.get("auctionDate") or k.get("issueDate") or "")[:10]
        if not d or d < cutoff or (d, k.get("cusip")) in seen:
            continue
        seen.add((d, k.get("cusip")))
        tp = k.get("securityType")
        term = k.get("securityTerm") or ""
        if tp == "Bill":
            tail = (float(k.get("highDiscountMargin") or 0) - float(k.get("medianDiscountMargin") or 0)) if k.get("medianDiscountMargin") else None
            hi = k.get("highDiscountMargin")
        else:
            tail = (float(k.get("highYield") or 0) - float(k.get("medianYield") or 0)) if k.get("medianYield") else None
            hi = k.get("highYield")
        out.append({"date": d, "type": tp, "term": term, "btc": btc,
                    "tail": None if tail is None else round(tail, 3), "hi": hi})
    out.sort(key=lambda x: x["date"], reverse=True)
    return out[:120]


def fetch_tic():
    for _ in range(2):
        try:
            r = requests.get("https://ticdata.treasury.gov/Publish/mfh.txt", headers=UA, timeout=40)
            if r.status_code == 200:
                break
        except Exception:
            pass
        _t.sleep(1.0)
    else:
        return {}
    lines = r.text.replace("\r", "").splitlines()
    # 表头跨两行: 月份行 ("Jan Dec Nov ...") + 年份行 ("Country 2023 2022 ...")
    months = []
    for i, ln in enumerate(lines[:25]):
        toks = ln.split()
        if len(toks) >= 8 and all(re.fullmatch(r"[A-Z][a-z]{2}", t) for t in toks):
            yrs = []
            for ln2 in lines[i + 1:i + 3]:
                cand = re.findall(r"(19|20)\d{2}", ln2)
                if cand:
                    yrs = [y for y in re.findall(r"((?:19|20)\d{2})", ln2)]
                    break
            if len(yrs) == len(toks):
                months = list(zip(toks, yrs))
            break
    res = {}
    for ln in lines:
        for key, tag in (("中国", "China, Mainland"), ("日本", "Japan")):
            if ln.startswith(tag):
                vals = re.findall(r"\d[\d,]*\.?\d*", ln)
                vals = [float(v.replace(",", "")) for v in vals if v.strip(",.")]
                if vals:
                    res[key] = {"vals": vals[:13]}
    # 月份标签通常最新在最左
    labels = []
    MM = {"Jan": "01", "Feb": "02", "Mar": "03", "Apr": "04", "May": "05", "Jun": "06",
          "Jul": "07", "Aug": "08", "Sep": "09", "Oct": "10", "Nov": "11", "Dec": "12"}
    if months:
        for m, y in months:
            if m in MM:
                labels.append("%s-%s" % (y, MM[m]))
    res["months"] = labels[:13]
    return res


# ---------------------------------------------------------------------------
def main(ind=None, cn=None):
    ind = ind or {}
    cn = cn or {}
    t0 = datetime.now()

    # ---------------- US ----------------
    full10 = fred("DGS10")  # 全历史（回测）
    new_ids = ["DGS1", "THREEFY1", "THREEFY2", "THREEFY5", "THREEFY10", "JTSQUR"]
    with ThreadPoolExecutor(max_workers=4) as ex:
        got = dict(zip(new_ids, ex.map(fred, new_ids)))

    def s(sid):
        return (ind.get(sid) or {}).get("pts") or []

    us = {}
    us["US_TP10"] = ser_obj(got["THREEFY10"], "%", "ACM 期限溢价 10Y", "ACM 10Y Term Premium")
    us["US_TP5"] = ser_obj(got["THREEFY5"], "%", "ACM 期限溢价 5Y", "ACM 5Y Term Premium")
    us["US_TP2"] = ser_obj(got["THREEFY2"], "%", "ACM 期限溢价 2Y", "ACM 2Y Term Premium")
    us["US_DGS1"] = ser_obj(got["DGS1"], "%", "美债 1Y", "UST 1Y")
    us["US_QUR"] = ser_obj(got["JTSQUR"], "%", "JOLTS 离职率", "Quits Rate", dec=1)
    # 市场隐含 1Y 预期短端 = DGS1 − TP1；gap = 隐含 − 政策利率
    d1 = dict(got["DGS1"]); tp1 = dict(got["THREEFY1"])
    implied = [(d, d1[d] - tp1[d]) for d in d1 if d in tp1]
    us["US_IMPLIED_1Y"] = ser_obj(implied, "%", "市场隐含 1Y 预期短端", "Implied 1Y Avg Short Rate")
    effr = dict(s("DFF"))
    gap = [(d, v - effr[d]) for d, v in implied if d in effr]
    us["US_POL_GAP"] = ser_obj(gap, "pp", "隐含短端 − 有效政策利率", "Pricing Gap vs EFFR", dec=2)
    # 流动性水位计: 准备金 + RRP − TGA (万亿美元, 日频前向填充)
    # 以 RRP(日频) 为日历轴, 准备金/TGA(周频) 前向填充; 三者齐备才计入
    res_m = dict(s("WRESBAL")); tga_m = dict(s("WTREGEN"))
    gauge = []
    for d, v in s("RRPONTSYD"):
        r_ = res_m.get(d); t_ = tga_m.get(d)
        if r_ is None or t_ is None:
            continue
        gauge.append((d, r_ + v / 1000.0 - t_))
    us["US_LIQ_GAUGE"] = ser_obj(gauge, "万亿美元", "水位计 = 准备金 + RRP − TGA", "Liquidity Gauge")
    # 时薪同比
    wage = s("CES0500000003")
    if len(wage) > 13:
        wy = [(wage[i][0], (wage[i][1] / wage[i - 12][1] - 1) * 100) for i in range(12, len(wage)) if wage[i - 12][1]]
        us["US_WAGE_YOY"] = ser_obj(wy, "%", "平均时薪同比", "Avg Hourly Earnings YoY", dec=1)
    # 复用展示
    for sid, label, en in (("PAYEMS", "非农 3M 均值", "Payrolls 3M Avg"),
                           ("UNRATE", "失业率", "Unemployment"),
                           ("JTSJOL", "JOLTS 职位空缺", "JOLTS Openings"),
                           ("ICSA", "初请失业金", "Initial Claims"),
                           ("DFII10", "10Y 实际利率", "10Y Real Yield"),
                           ("T10YIE", "10Y 通胀预期", "10Y Breakeven"),
                           ("T5YIFR", "5Y5Y 远期通胀", "5Y5Y Forward"),
                           ("DGS2", "美债 2Y", "UST 2Y"),
                           ("DGS30", "美债 30Y", "UST 30Y"),
                           ("BAMLH0A0HYM2", "高收益债利差", "HY OAS"),
                           ("BAMLC0A0CM", "投资级利差", "IG OAS"),
                           ("DFF", "有效联邦基金", "EFFR"),
                           ("T10Y2Y", "10Y-2Y 利差", "Curve 10-2"),
                           ("SOFR", "SOFR", "SOFR"),
                           ("IORB", "IORB", "IORB")):
        o = ind.get(sid)
        if o:
            us[sid] = o
    # 非农 3M 均值
    pay = s("PAYEMS")
    if len(pay) > 4:
        diffs = [(pay[i][0], pay[i][1] - pay[i - 1][1]) for i in range(1, len(pay))]
        m3 = [(diffs[i][0], sum(v for _, v in diffs[i - 2:i + 1]) / 3) for i in range(2, len(diffs))]
        us["US_PAY3M"] = ser_obj(m3, "千人", "非农 3M 均值", "Payrolls 3M Avg", dec=0)

    # ---------------- CN ----------------
    cns = {}
    for sid in ("CN_CGB2", "CN_CGB5", "CN_CGB10", "CN_CGB30", "CN_US_10Y_BP",
                "CN_SRF_12M", "CN_M1M2_PP", "CN_CPI_YOY", "CN_PPI_YOY",
                "CN_PMI_MFG", "CN_LPR1Y", "CN_LPR5Y", "CN_CPI_PPI_PP"):
        o = (cn.get(sid) or (ind.get(sid) if sid in ind else None))
        if o:
            cns[sid] = o
    # 国房景气指数
    try:
        import akshare as ak
        df = ak.macro_china_real_estate()
        pts = [(str(r["日期"])[:10], float(r["最新值"])) for _, r in df.iterrows()]
        cns["CN_HOUSE"] = ser_obj(pts, "指数", "国房景气指数", "Real Estate Climate Index", dec=1)
    except Exception as e:
        print("[warn] real_estate:", str(e)[:80], file=sys.stderr)
    # DR007 / DR001（分年拉，10 年）
    dr7, dr1 = [], []
    cached = cache_get("dr")
    if cached:
        dr7, dr1 = [tuple(x) for x in cached[0]], [tuple(x) for x in cached[1]]
    try:
        import akshare as ak
        y0 = 2016 if not cached else datetime.now().year
        while y0 <= datetime.now().year:
            try:
                df = ak.repo_rate_hist(start_date="%d0101" % y0, end_date="%d1231" % y0)
                for _, r in df.iterrows():
                    d = str(r["date"])[:10]
                    if r.get("FDR007") == r.get("FDR007") and r["FDR007"] is not None:
                        dr7.append((d, float(r["FDR007"])))
                    if r.get("FDR001") == r.get("FDR001") and r["FDR001"] is not None:
                        dr1.append((d, float(r["FDR001"])))
            except Exception:
                pass
            y0 += 1
        dr7.sort(); dr1.sort()
        if not cached:
            cache_put("dr", [dr7, dr1])
        cns["CN_DR007"] = ser_obj(dr7, "%", "DR007 资金利率", "DR007", dec=2)
        cns["CN_DR001"] = ser_obj(dr1, "%", "DR001 资金利率", "DR001", dec=2)
        # DR007 − 中债 1Y 近似政策-市场缺口: 用 LPR 无法对齐, 改用 DR007−DR001 期限溢价
        d7, d1m = dict(dr7), dict(dr1)
        sp = [(d, d7[d] - d1m[d]) for d in d7 if d in d1m]
        cns["CN_DR_SPREAD"] = ser_obj(sp, "pp", "DR007 − DR001", "DR Term Spread", dec=2)
    except Exception as e:
        print("[warn] repo_rate:", str(e)[:80], file=sys.stderr)

    # ---------------- auctions / tic ----------------
    auctions = fetch_auctions()
    tic = fetch_tic()

    # ---------------- backtests (10y) ----------------
    bt = {}
    def slice10(px):
        return px[-TEN_Y:]

    # US: 动量 + 期限溢价 z + 流动性水位
    try:
        px = slice10(proxy_px(full10))
        dates = [p[0] for p in px]
        mom = B.sig_tsmom([p[1] for p in px])
        tp = to_daily(got["THREEFY10"], dates)
        tpz = zsig([0.0 if v is None else v for v in tp])
        lg = to_daily([(d, v) for d, v in gauge], dates)
        prev = [0.0]
        for v in lg[1:]:
            prev.append(0.0 if v is None or prev[-1] is None else v - prev[-1])
        liq_sig = [0.0 if prev[i] is None or i < 1 else (1.0 if prev[i] > 0 else -1.0) for i in range(len(prev))]
        bt["us"] = run_bt(px, [mom, tpz, liq_sig], [0.45, 0.30, 0.25], dates, "美国 · 宏观久期组合",
                          "动量 45% + ACM 期限溢价 30% + 流动性水位 25%，10Y 恒久期代理，10% 波动率目标")
    except Exception as e:
        print("[warn] bt us:", str(e)[:120], file=sys.stderr)
    # CN: 动量 + M1−M2 + PPI 方向
    try:
        import akshare as ak
        cn10 = cache_get("cn10")
        if cn10:
            cn10 = [tuple(x) for x in cn10]
        df = ak.bond_zh_us_rate(start_date="20140101")
        cn10_new = [(str(r["日期"])[:10], float(r["中国国债收益率10年"])) for _, r in df.iterrows()
                    if r["中国国债收益率10年"] == r["中国国债收益率10年"]]
        if cn10_new:
            cn10 = cn10_new
            cache_put("cn10", cn10)
        px = slice10(proxy_px(cn10))
        dates = [p[0] for p in px]
        mom = B.sig_tsmom([p[1] for p in px])
        m1m2 = to_daily((cn.get("CN_M1M2_PP") or {}).get("pts") or [], dates)
        m1sig = [0.0 if v is None else (-1.0 if v > 0 else 1.0) for v in m1m2]  # M1>M2 → 风险偏好回升 → 减久期
        ppi = to_daily((cn.get("CN_PPI_YOY") or {}).get("pts") or [], dates)
        dchg = [0.0]
        for i in range(1, len(ppi)):
            a = ppi[i - 1] if i >= 2 else None
            dchg.append(0.0 if ppi[i] is None or a is None else (1.0 if ppi[i] < a else -1.0))  # PPI 回落 → 加久期
        bt["cn"] = run_bt(px, [mom, m1sig, dchg], [0.50, 0.30, 0.20], dates, "中国 · 宏观久期组合",
                          "动量 50% + M1−M2 反向 30% + PPI 方向 20%，10Y 恒久期代理，10% 波动率目标")
    except Exception as e:
        print("[warn] bt cn:", str(e)[:120], file=sys.stderr)

    bond = {
        "us": us, "cn": cns,
        "auctions": auctions,
        "tic": tic,
        "bt": bt,
        "updated": datetime.now().strftime("%Y-%m-%d %H:%M"),
        "build_seconds": round((datetime.now() - t0).total_seconds(), 1),
    }
    return bond


if __name__ == "__main__":
    import json
    b = main()
    print(json.dumps({"us": {k: v.get("last") for k, v in b["us"].items() if v},
                      "us_none": [k for k, v in b["us"].items() if not v],
                      "cn": {k: v.get("last") for k, v in b["cn"].items() if v},
                      "cn_none": [k for k, v in b["cn"].items() if not v],
                      "bt": {k: (v.get("stats") or {}).get("sharpe") for k, v in b["bt"].items()},
                      "n_auc": len(b["auctions"]), "tic_months": b["tic"].get("months", [])[:3]},
                     ensure_ascii=False, indent=1))
