#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Bond page data builder — 中美债券（国债 / 信用债 / 期限溢价 / 波动率）
=====================================================================
Fixes & Institutional Upgrades:
  * CRITICAL FIX: Uses THREEFYTP1/2/5/10 (ACM Term Premiums) instead of THREEFY* (fitted yields)
  * CRITICAL FIX: US Liquidity Buffer = WRESBAL + RRP (properly forward-filled weekly reserves;
                  previously double-subtracted TGA!)
  * CRITICAL FIX: Switches Treasury TIC from frozen mfh.txt (2023-01) to live slt_table5.txt (2026-10)
  * CRITICAL FIX: Fixes US bond backtest 20d liquidity signal bug & CN bond backtest M1-M2/CGB10 sourcing
  * NEW: Adds ICE BofA MOVE Index (^MOVE via Yahoo Finance) — US bond market volatility barometer
"""
import json
import math
import os
import re
import subprocess
import sys
import time as _t
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta

import requests

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)
CACHE = os.path.join(HERE, ".cache", "bonds_daily.json")

import backtest as B  # noqa: E402

UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
                    "(KHTML, like Gecko) Chrome/122.0 Safari/537.36"}
FRED = "https://fred.stlouisfed.org/graph/fredgraph.csv"
EM_URL = "https://datacenter-web.eastmoney.com/api/data/v1/get"
TEN_Y = 2520  # ~10 年交易日


def _load_cache():
    try:
        with open(CACHE, encoding="utf-8") as fh:
            return json.load(fh) or {}
    except Exception:
        return {}


def cache_get(key, allow_stale=False):
    j = _load_cache()
    if allow_stale or j.get("date") == datetime.now().strftime("%Y-%m-%d"):
        return j.get(key)
    return None


def cache_put(key, val):
    try:
        os.makedirs(os.path.dirname(CACHE), exist_ok=True)
        j = _load_cache()
        j["date"] = datetime.now().strftime("%Y-%m-%d")
        j[key] = val
        with open(CACHE, "w", encoding="utf-8") as fh:
            json.dump(j, fh)
    except Exception:
        pass


# ---------------------------------------------------------------------------
def fred(sid, start="2014-01-01"):
    url = FRED + "?id=" + sid + "&cosd=" + (start or "2014-01-01")
    for _ in range(3):
        try:
            r = subprocess.run(["curl", "-s", "--max-time", "45", url],
                               stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=60)
            txt = r.stdout.decode("utf-8", "ignore") if r.stdout else ""
            if "," not in txt:
                _t.sleep(1.2)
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
            _t.sleep(1.2)
    return []


def yf_daily(sym, rng="5y"):
    """Fetch daily closes from Yahoo Finance chart API (zero API key)."""
    url = "https://query1.finance.yahoo.com/v8/finance/chart/%s?range=%s&interval=1d" % (sym, rng)
    for _ in range(2):
        try:
            r = requests.get(url, headers=UA, timeout=20)
            if r.status_code != 200:
                _t.sleep(1.0)
                continue
            res = (r.json().get("chart") or {}).get("result") or []
            if not res:
                continue
            ts = res[0].get("timestamp") or []
            cl = ((res[0].get("indicators") or {}).get("quote") or [{}])[0].get("close") or []
            out = []
            for t, c in zip(ts, cl):
                if t and c is not None and c == c:
                    d = datetime.utcfromtimestamp(t).strftime("%Y-%m-%d")
                    out.append((d, float(c)))
            if out:
                return sorted(dict(out).items())
        except Exception:
            _t.sleep(1.0)
    return []


def em_cgb10_full():
    """Fetch ~10 years of China 10Y CGB yield directly from Eastmoney (zero AKShare)."""
    out = []
    sess = requests.Session()
    sess.headers.update(UA)
    for pg in range(1, 7):
        try:
            r = sess.get(EM_URL, params={
                "reportName": "RPTA_WEB_TREASURYYIELD",
                "columns": "SOLAR_DATE,EMM00166466",
                "pageSize": 500, "pageNumber": pg,
                "sortColumns": "SOLAR_DATE", "sortTypes": "-1",
            }, timeout=20)
            if r.status_code != 200:
                break
            rows = (r.json().get("result") or {}).get("data") or []
            if not rows:
                break
            for row in rows:
                d = str(row.get("SOLAR_DATE") or "")[:10]
                v = row.get("EMM00166466")
                if d and v is not None:
                    try:
                        out.append((d, float(v)))
                    except (TypeError, ValueError):
                        pass
            if len(rows) < 500:
                break
        except Exception:
            break
    return sorted(dict(out).items())


def trim(pts, n):
    return pts[-n:] if len(pts) > n else pts


def ser_obj(pts, unit, label, en, dec=2, keep=430):
    pts = [p for p in pts if p[1] is not None and not (isinstance(p[1], float) and math.isnan(p[1]))]
    if not pts:
        return None
    last = pts[-1][1]
    chg = last - pts[-2][1] if len(pts) > 1 else None
    chg20 = last - pts[-21][1] if len(pts) > 21 else None
    return {"pts": [[d, round(v, dec)] for d, v in trim(pts, keep)], "last": round(last, dec),
            "chg": None if chg is None else round(chg, dec), "chg20": None if chg20 is None else round(chg20, dec),
            "date": pts[-1][0], "unit": unit, "label": label, "en": en, "dec": dec}


# ---------------------------------------------------------------------------
# 10Y 恒久期总回报代理
# ---------------------------------------------------------------------------
def duration10(y):
    if not y or y <= 0:
        return 8.0
    r = y / 200.0
    n = 20
    mac_periods = (1 + r) / r * (1 - (1 + r) ** (-n)) if r else n
    mac_years = mac_periods / 2.0
    return mac_years / (1 + r)


def proxy_px(yields):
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
    pm, pm_lev, pm_turn = B.backtest(pxv, B.sig_tsmom(pxv), vol_target=0.10, cost_bp=3.0)
    return {"name": name, "desc": desc, "stats": st,
            "mom": B.stats(pm, pm_lev, pm_turn),
            "bh": B.stats([0.0] + [pxv[i] / pxv[i - 1] - 1 for i in range(1, len(pxv))]),
            "equity": eq}


# ---------------------------------------------------------------------------
def fetch_auctions():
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
    seen, out = set(), []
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
    """Fetch official Treasury TIC Table 5 (slt_table5.txt — live monthly foreign holdings)."""
    url = "https://ticdata.treasury.gov/resource-center/data-chart-center/tic/Documents/slt_table5.txt"
    txt = None
    for _ in range(2):
        try:
            r = requests.get(url, headers=UA, timeout=40)
            if r.status_code == 200 and "Japan" in r.text:
                txt = r.text
                break
        except Exception:
            pass
        _t.sleep(1.0)
    if not txt:
        return {}
    lines = txt.replace("\r", "").splitlines()
    months = []
    for ln in lines[:20]:
        if ln.startswith("Country"):
            months = re.findall(r"\d{4}-\d{2}", ln)
            break
    res = {}
    for ln in lines:
        for key, tag in (("中国", "China, Mainland"), ("日本", "Japan"), ("英国", "United Kingdom")):
            if ln.startswith(tag):
                parts = ln.split("\t")[1:]
                vals = []
                for p in parts:
                    p = p.strip().replace(",", "")
                    try:
                        vals.append(float(p))
                    except ValueError:
                        pass
                if vals:
                    res[key] = {"vals": vals[:13]}
    res["months"] = months[:13]
    return res


# ---------------------------------------------------------------------------
def main(ind=None, cn=None):
    ind = ind or {}
    # Support passing either full cn dict {ind, derived} or flat cn_ind dict
    if isinstance(cn, dict) and ("ind" in cn or "derived" in cn):
        cnind = cn.get("ind") or {}
        cnder = cn.get("derived") or {}
    else:
        cnind = cn or {}
        cnder = {}
    t0 = datetime.now()

    # ---------------- US ----------------
    full10 = fred("DGS10", "2014-01-01")
    # CRITICAL FIX: Use THREEFYTP* (Term Premium), NOT THREEFY* (Fitted Yield!)
    new_ids = ["DGS1", "THREEFYTP1", "THREEFYTP2", "THREEFYTP5", "THREEFYTP10", "JTSQUR"]
    with ThreadPoolExecutor(max_workers=4) as ex:
        got = dict(zip(new_ids, ex.map(fred, new_ids)))

    def s(sid):
        return (ind.get(sid) or {}).get("pts") or []

    us = {}
    us["US_TP10"] = ser_obj(got["THREEFYTP10"], "%", "ACM 期限溢价 10Y", "ACM 10Y Term Premium")
    us["US_TP5"] = ser_obj(got["THREEFYTP5"], "%", "ACM 期限溢价 5Y", "ACM 5Y Term Premium")
    us["US_TP2"] = ser_obj(got["THREEFYTP2"], "%", "ACM 期限溢价 2Y", "ACM 2Y Term Premium")
    us["US_DGS1"] = ser_obj(got["DGS1"], "%", "美债 1Y", "UST 1Y")
    us["US_QUR"] = ser_obj(got["JTSQUR"], "%", "JOLTS 离职率", "Quits Rate", dec=1)

    # NEW: ICE BofA MOVE Index (Bond Market Volatility)
    move_pts = yf_daily("^MOVE", "5y")
    if move_pts:
        us["US_MOVE"] = ser_obj(move_pts, "指数", "美债波动率 MOVE", "ICE BofA MOVE Index", dec=1, keep=430)

    # 市场隐含 1Y 预期短端 = DGS1 − THREEFYTP1；gap = 隐含 − EFFR
    d1 = dict(got["DGS1"])
    tp1 = dict(got["THREEFYTP1"])
    implied = sorted([(d, d1[d] - tp1[d]) for d in d1 if d in tp1])
    us["US_IMPLIED_1Y"] = ser_obj(implied, "%", "市场隐含 1Y 预期短端", "Implied 1Y Avg Short Rate")
    effr = dict(s("DFF"))
    gap = [(d, v - effr[d]) for d, v in implied if d in effr]
    us["US_POL_GAP"] = ser_obj(gap, "pp", "隐含短端 − 有效政策利率", "Pricing Gap vs EFFR", dec=2)

    # CRITICAL FIX: 流动性缓冲水位计 = 银行准备金 (WRESBAL) + RRP（单位万亿美元）
    # (此前 WRESBAL + RRP - TGA 重复扣除了 TGA，因为 TGA 增加本身已 1:1 消耗准备金/RRP)
    # 正确前向填充周频准备金到日频 RRP 轴上
    rrp_pts = s("RRPONTSYD")
    res_pts = s("WRESBAL")
    gauge = []
    if rrp_pts and res_pts:
        rrp_dates = [d for d, _ in rrp_pts]
        res_daily = to_daily(res_pts, rrp_dates)
        for (d, rrp_b), r_t in zip(rrp_pts, res_daily):
            if r_t is not None:
                gauge.append((d, r_t + rrp_b / 1000.0))
    us["US_LIQ_GAUGE"] = ser_obj(gauge, "万亿美元", "流动性缓冲 = 准备金 + RRP", "Liquidity Buffer (Reserves+RRP)")

    # 时薪同比
    wage = s("CES0500000003")
    if len(wage) > 13:
        wy = [(wage[i][0], (wage[i][1] / wage[i - 12][1] - 1) * 100) for i in range(12, len(wage)) if wage[i - 12][1]]
        us["US_WAGE_YOY"] = ser_obj(wy, "%", "平均时薪同比", "Avg Hourly Earnings YoY", dec=1)

    for sid in ("PAYEMS", "UNRATE", "JTSJOL", "ICSA", "DFII10", "T10YIE", "T5YIFR",
                "DGS2", "DGS30", "BAMLH0A0HYM2", "BAMLC0A0CM", "DFF", "T10Y2Y", "SOFR", "IORB"):
        o = ind.get(sid)
        if o:
            us[sid] = o

    # 非农 3M 均值
    pay = s("PAYEMS")
    if len(pay) > 4:
        diffs = [(pay[i][0], pay[i][1] - pay[i - 1][1]) for i in range(1, len(pay))]
        m3 = [(diffs[i][0], sum(v for _, v in diffs[i - 2:i + 1]) / 3.0) for i in range(2, len(diffs))]
        us["US_PAY3M"] = ser_obj(m3, "千人", "非农 3M 均值", "Payrolls 3M Avg", dec=0)

    # ---------------- CN ----------------
    cns = {}
    for sid in ("CN_CGB2", "CN_CGB5", "CN_CGB10", "CN_CGB30", "CN_US_10Y_BP",
                "CN_CREDIT", "CN_SRF_12M", "CN_M1M2_PP", "CN_CPI_YOY", "CN_PPI_YOY",
                "CN_PMI_MFG", "CN_LPR1Y", "CN_LPR5Y", "CN_CPI_PPI_PP", "CN_HOUSE_YOY"):
        o = cnind.get(sid) or cnder.get(sid) or (ind.get(sid) if sid in ind else None)
        if o:
            cns[sid] = o

    # 国房景气指数 (AKShare optional + stale cache fallback)
    try:
        import akshare as ak
        df = ak.macro_china_real_estate()
        pts = [(str(r["日期"])[:10], float(r["最新值"])) for _, r in df.iterrows()]
        if pts:
            cache_put("cn_house", pts)
            cns["CN_HOUSE"] = ser_obj(pts, "指数", "国房景气指数", "Real Estate Climate Index", dec=1)
    except Exception:
        old_h = cache_get("cn_house", allow_stale=True)
        if old_h:
            cns["CN_HOUSE"] = ser_obj([tuple(x) for x in old_h], "指数", "国房景气指数", "Real Estate Climate Index", dec=1)

    # DR007 / DR001 (AKShare optional + stale cache fallback)
    dr7, dr1 = [], []
    cached_dr = cache_get("dr", allow_stale=True)
    if cached_dr:
        dr7, dr1 = [tuple(x) for x in cached_dr[0]], [tuple(x) for x in cached_dr[1]]
    try:
        import akshare as ak
        y0 = 2016 if not cached_dr else datetime.now().year
        new7, new1 = list(dr7), list(dr1)
        while y0 <= datetime.now().year:
            try:
                df = ak.repo_rate_hist(start_date="%d0101" % y0, end_date="%d1231" % y0)
                for _, r in df.iterrows():
                    d = str(r["date"])[:10]
                    if r.get("FDR007") == r.get("FDR007") and r["FDR007"] is not None:
                        new7.append((d, float(r["FDR007"])))
                    if r.get("FDR001") == r.get("FDR001") and r["FDR001"] is not None:
                        new1.append((d, float(r["FDR001"])))
            except Exception:
                pass
            y0 += 1
        dr7 = sorted(dict(new7).items())
        dr1 = sorted(dict(new1).items())
        if dr7:
            cache_put("dr", [dr7, dr1])
    except Exception:
        pass
    if dr7:
        cns["CN_DR007"] = ser_obj(dr7, "%", "DR007 资金利率", "DR007", dec=2)
    if dr1:
        cns["CN_DR001"] = ser_obj(dr1, "%", "DR001 资金利率", "DR001", dec=2)
    if dr7 and dr1:
        d7, d1m = dict(dr7), dict(dr1)
        sp = sorted([(d, d7[d] - d1m[d]) for d in d7 if d in d1m])
        cns["CN_DR_SPREAD"] = ser_obj(sp, "pp", "DR007 − DR001", "DR Term Spread", dec=2)

    # ---------------- auctions / tic ----------------
    auctions = fetch_auctions()
    tic = fetch_tic()

    # ---------------- backtests (10y) ----------------
    bt = {}

    def slice10(px):
        return px[-TEN_Y:]

    # US: 动量 45% + ACM 期限溢价 z 30% + 流动性缓冲 20 日变化 25%
    try:
        px = slice10(proxy_px(full10))
        dates = [p[0] for p in px]
        mom = B.sig_tsmom([p[1] for p in px])
        tp = to_daily(got["THREEFYTP10"], dates)
        tpz = zsig([0.0 if v is None else v for v in tp], n=756, cap=2.0)
        # FIXED: 20-day change of liquidity buffer lg[i] - lg[i - 21] (not broken prev[-1] loop!)
        lg = to_daily(gauge, dates)
        liq_sig = []
        for i in range(len(lg)):
            if i < 21 or lg[i] is None or lg[i - 21] is None:
                liq_sig.append(0.0)
            else:
                chg = lg[i] - lg[i - 21]
                liq_sig.append(1.0 if chg > 0.02 else (-1.0 if chg < -0.02 else 0.0))
        bt["us"] = run_bt(px, [mom, tpz, liq_sig], [0.45, 0.30, 0.25], dates, "美国 · 宏观久期组合",
                          "动量 45% + ACM 期限溢价 z 30% + 流动性缓冲 20 日变化 25%，10Y 恒久期代理，10% 波动率目标")
    except Exception as e:
        print("[warn] bt us:", str(e)[:120], file=sys.stderr)

    # CN: 动量 50% + M1−M2 反向 30% + PPI 方向 20% (Direct Eastmoney 10Y CGB10!)
    try:
        cn10 = em_cgb10_full()
        if len(cn10) < 500:
            old_cn10 = cache_get("cn10", allow_stale=True)
            if old_cn10:
                cn10 = [tuple(x) for x in old_cn10]
        if len(cn10) >= 500:
            cache_put("cn10", cn10)
            px = slice10(proxy_px(cn10))
            dates = [p[0] for p in px]
            mom = B.sig_tsmom([p[1] for p in px])
            m1m2 = to_daily((cnder.get("CN_M1M2_PP") or {}).get("pts") or [], dates)
            # M1 > M2 (资金活化/宽信用) → 减久期; M1 < M2 (资金沉淀) → 加久期
            m1sig = [0.0 if v is None else (-1.0 if v > 0 else 1.0) for v in m1m2]
            ppi = to_daily((cnind.get("CN_PPI_YOY") or {}).get("pts") or [], dates)
            dchg = [0.0] * len(ppi)
            for i in range(63, len(ppi)):
                if ppi[i] is not None and ppi[i - 63] is not None:
                    dchg[i] = 1.0 if ppi[i] < ppi[i - 63] else (-1.0 if ppi[i] > ppi[i - 63] else 0.0)
            bt["cn"] = run_bt(px, [mom, m1sig, dchg], [0.50, 0.30, 0.20], dates, "中国 · 宏观久期组合",
                              "动量 50% + M1−M2 反向 30% + PPI 3 月方向 20%，10Y 恒久期代理，10% 波动率目标")
    except Exception as e:
        print("[warn] bt cn:", str(e)[:120], file=sys.stderr)

    return {
        "us": us, "cn": cns,
        "auctions": auctions,
        "tic": tic,
        "bt": bt,
        "updated": datetime.now().strftime("%Y-%m-%d %H:%M"),
        "build_seconds": round((datetime.now() - t0).total_seconds(), 1),
    }


if __name__ == "__main__":
    b = main()
    print(json.dumps({
        "us": {k: v.get("last") for k, v in b["us"].items() if v},
        "cn": {k: v.get("last") for k, v in b["cn"].items() if v},
        "bt": {k: (v.get("stats") or {}).get("sharpe") for k, v in b["bt"].items()},
        "n_auc": len(b["auctions"]),
        "tic_months": b["tic"].get("months", [])[:3],
    }, ensure_ascii=False, indent=1))
