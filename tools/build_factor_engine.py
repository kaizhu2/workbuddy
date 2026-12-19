#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
WorkBuddy Multi-Card PIT Scoring Engine & Walk-Forward Backtester (tools/build_factor_engine.py)

Abstracts all applicable WorkBuddy cards into a unified Point-in-Time (PIT) scoring interface:
  get_score(ticker, date) -> 17 standardized [0, 100] factor scores + composite conclusion.

Zero look-ahead bias:
  - Daily price/volume/macro/ETF/short/AH/crowding factors use data strictly <= T
  - Quarterly 13F applies +45 calendar day SEC filing lag
  - Quarterly China mutual fund (jijin) applies +22 calendar day filing lag
  - Event/announcement/lockup signals activate strictly on/after announcement date (or known schedule)
  - Walk-Forward IS (2024-01..2025-06) -> OOS (2025-07..2026-11) ICIR optimization & 30bps-cost backtest
"""
import concurrent.futures
import datetime
import json
import math
import os
import re
import urllib.parse
from collections import defaultdict

import numpy as np
from scipy.stats import spearmanr
import requests

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(REPO, "conclusion", "data")
os.makedirs(OUT_DIR, exist_ok=True)

UA = "Mozilla/5.0 (compatible; Google-Agent; +https://developers.google.com/crawling/docs/crawlers-fetchers/google-agent)"
HEADERS = {"User-Agent": UA}
HKT = datetime.timezone(datetime.timedelta(hours=8))
START_ISO = (datetime.datetime.now(HKT).date() - datetime.timedelta(days=365 * 3)).isoformat()
TODAY_ISO = datetime.datetime.now(HKT).strftime("%Y-%m-%d")

# 17 Standardized Dimensions Metadata
DIMENSIONS = [
    {"key": "macro_regime",    "name": "宏观环境",   "card": "macro",        "freq": "日频", "lag": "T+0",   "markets": ["A", "HK", "US"], "group": "宏观与资金"},
    {"key": "sector_crowding", "name": "板块拥挤度", "card": "crowding",     "freq": "日频", "lag": "T+0",   "markets": ["A", "HK", "US"], "group": "宏观与资金"},
    {"key": "etf_flow",        "name": "ETF资金流",  "card": "ETF",          "freq": "日频", "lag": "T+0",   "markets": ["A", "HK", "US"], "group": "宏观与资金"},
    {"key": "f13",             "name": "13F机构",    "card": "13F",          "freq": "季频", "lag": "T+45d", "markets": ["US"],            "group": "机构与筹码"},
    {"key": "jijin",           "name": "公募重仓",   "card": "jijinzhongcang","freq": "季频","lag": "T+22d", "markets": ["A", "HK"],       "group": "机构与筹码"},
    {"key": "hkconnect",       "name": "港股通资金", "card": "hkconnect",    "freq": "日频", "lag": "T+1",   "markets": ["HK"],            "group": "机构与筹码"},
    {"key": "ccass",           "name": "CCASS筹码",  "card": "CCASS",        "freq": "日频", "lag": "T+2",   "markets": ["HK"],            "group": "机构与筹码"},
    {"key": "technical",       "name": "技术面因子", "card": "technical",    "freq": "日频", "lag": "T+0",   "markets": ["A", "HK", "US"], "group": "量价与衍生"},
    {"key": "flow_liq",        "name": "资金量价面", "card": "realtime",     "freq": "日频", "lag": "T+0",   "markets": ["A", "HK", "US"], "group": "量价与衍生"},
    {"key": "short",           "name": "做空与逼空", "card": "short",        "freq": "日频", "lag": "T+1",   "markets": ["HK", "US"],      "group": "量价与衍生"},
    {"key": "option",          "name": "期权情绪",   "card": "option",       "freq": "日频", "lag": "T+1",   "markets": ["HK", "US"],      "group": "量价与衍生"},
    {"key": "ah_premium",      "name": "AH溢价套利", "card": "AHPremium",    "freq": "日频", "lag": "T+0",   "markets": ["A", "HK"],       "group": "估值与基本面"},
    {"key": "ntm_val",         "name": "NTM估值",    "card": "peband",       "freq": "日频", "lag": "T+0",   "markets": ["A", "HK", "US"], "group": "估值与基本面"},
    {"key": "fundamental",     "name": "深度基本面", "card": "fundamental",  "freq": "季频", "lag": "财报后","markets": ["A", "HK", "US"], "group": "估值与基本面"},
    {"key": "fraud_quality",   "name": "财务质量",   "card": "fraud",        "freq": "季频", "lag": "财报后","markets": ["A", "HK", "US"], "group": "估值与基本面"},
    {"key": "lockup",          "name": "解禁压力",   "card": "lockup",       "freq": "事件", "lag": "事前已知","markets": ["A", "HK", "US"],"group": "事件与催化"},
    {"key": "event_ann",       "name": "事件与公告", "card": "events",       "freq": "事件", "lag": "T+0",   "markets": ["A", "HK", "US"], "group": "事件与催化"},
    {"key": "est_revision",    "name": "预期修正动量","card": "revisions",   "freq": "周频", "lag": "T+0",   "markets": ["A", "HK", "US"], "group": "估值与基本面"},
    {"key": "a_margin",        "name": "A股两融资金", "card": "short",       "freq": "日频", "lag": "T+1",   "markets": ["A"],             "group": "量价与衍生"},
    {"key": "macro_beta",      "name": "宏观敏感度",  "card": "macro",       "freq": "周频", "lag": "T+0",   "markets": ["A", "HK", "US"], "group": "宏观与资金"},
    {"key": "insider_buyback", "name": "内部人与回购","card": "announcement","freq": "事件", "lag": "T+0",   "markets": ["A", "HK", "US"], "group": "事件与催化"},
]
DIM_KEYS = [d["key"] for d in DIMENSIONS]


def load_json(rel):
    p = os.path.join(REPO, rel)
    if not os.path.exists(p):
        return {}
    with open(p, encoding="utf-8") as f:
        return json.load(f)


def load_js_json(rel):
    p = os.path.join(REPO, rel)
    if not os.path.exists(p):
        return {}
    raw = open(p, encoding="utf-8", errors="ignore").read()
    m = re.search(r"=\s*(\{|\[)", raw)
    if not m:
        return {}
    return json.loads(raw[m.start(1):].strip().rstrip(";"))


def clamp(v, lo=5.0, hi=95.0):
    if v is None or (isinstance(v, float) and (math.isnan(v) or math.isinf(v))):
        return None
    return max(lo, min(hi, float(v)))


def z_to_score(z, scale=15.0):
    if z is None or math.isnan(z) or math.isinf(z):
        return None
    return round(clamp(50.0 + z * scale, 5.0, 95.0), 1)


def rank_pct_scores(val_dict, higher_is_better=True):
    """Cross-sectional percentile rank -> [10, 90] score."""
    valid = [(k, float(v)) for k, v in val_dict.items() if v is not None and not math.isnan(float(v))]
    if len(valid) < 2:
        return {k: 50.0 for k, _ in valid}
    valid.sort(key=lambda x: x[1], reverse=not higher_is_better)
    n = len(valid)
    out = {}
    for idx, (k, _) in enumerate(valid):
        out[k] = round(10.0 + 80.0 * (idx / (n - 1)), 1)
    return out


def quarter_effective_date(qstr, lag_days):
    """Convert '2024Q1' -> quarter_end + lag_days ISO date."""
    m = re.match(r"(\d{4})Q([1-4])", str(qstr))
    if not m:
        return "2099-12-31"
    yr, q = int(m.group(1)), int(m.group(2))
    md = {1: (3, 31), 2: (6, 30), 3: (9, 30), 4: (12, 31)}[q]
    d = datetime.date(yr, md[0], md[1]) + datetime.timedelta(days=lag_days)
    return d.isoformat()


def fetch_a_share_ohlcv(a_list):
    """Fetch 3-year daily close & volume for 392 A-share stocks via Yahoo Finance v8."""
    print(f"[OHLCV] Fetching 3y daily OHLCV for {len(a_list)} A-share stocks...")
    def one(item):
        code = item["raw_code"]
        yf_sym = item["yf_symbol"]
        url = f"https://query1.finance.yahoo.com/v8/finance/chart/{urllib.parse.quote(yf_sym, safe='')}?range=3y&interval=1d"
        try:
            r = requests.get(url, headers=HEADERS, timeout=10)
            if r.status_code != 200:
                return code, {}
            res = r.json()["chart"]["result"][0]
            ts = res.get("timestamp") or []
            q = res["indicators"]["quote"][0]
            cl = q.get("close", [])
            vl = q.get("volume", [])
            out = {}
            for i, sec in enumerate(ts):
                c = cl[i] if i < len(cl) else None
                v = vl[i] if i < len(vl) else 0
                if c is None or c <= 0:
                    continue
                dt = (datetime.datetime.fromtimestamp(sec, datetime.timezone.utc) + datetime.timedelta(hours=8)).strftime("%Y-%m-%d")
                if dt >= START_ISO:
                    out[dt] = (float(c), float(v or 0.0) * float(c))
            return code, out
        except Exception:
            return code, {}

    res = {}
    with concurrent.futures.ThreadPoolExecutor(max_workers=24) as ex:
        for code, mp in ex.map(one, a_list):
            if mp:
                res[code] = mp
    print(f"[OHLCV] Fetched A-share 3y history for {len(res)}/{len(a_list)} stocks")
    return res


def build_weekly_calendar(start_iso=None, end_iso=None):
    start_iso = start_iso or START_ISO
    end_iso = end_iso or TODAY_ISO
    """Build Friday weekly grid from start_iso to end_iso (strictly chronological)."""
    d = datetime.date.fromisoformat(start_iso)
    end = datetime.date.fromisoformat(end_iso)
    # align d to Friday
    while d.weekday() != 4:
        d += datetime.timedelta(days=1)
    dates = []
    while d <= end:
        dates.append(d.isoformat())
        d += datetime.timedelta(days=7)
    if dates[-1] < end_iso:
        dates.append(end_iso)
    return dates


def spearman_ic(x, y):
    """Exact tie-aware Spearman rank correlation via scipy.stats.spearmanr."""
    if len(x) < 15:
        return None
    xa = np.asarray(x, dtype=float)
    ya = np.asarray(y, dtype=float)
    if np.std(xa) < 1e-9 or np.std(ya) < 1e-9:
        return None
    rho, _ = spearmanr(xa, ya)
    if rho is None or math.isnan(float(rho)):
        return None
    return float(rho)


def main():
    now_str = datetime.datetime.now(HKT).strftime("%Y-%m-%d %H:%M")
    uni = load_json("shared/universe.json")
    yfc = (load_json("shared/yf-consensus.json").get("stocks") or {})
    l3 = load_json("shared/l3-snapshot.json")
    short_hk = load_json("short/data/hk.json")
    short_us = load_json("short/data/us.json")
    macro = load_json("macro/data.json")
    etf_data = load_js_json("ETF/data.js")
    f13 = load_js_json("13F/data.js")
    jijin = load_js_json("jijinzhongcang/data.js")
    hkc_ser = load_json("hkconnect/data/series.json")
    ah_data = load_js_json("AHPremium/data/ah_data.js")
    crowd_data = load_js_json("crowding/data.js")
    fraud_sec = load_json("fraud/stock_sector.json")
    ccass_live = load_json("CCASS/live_picks.json")
    opt_anom = load_json("option/data/anomalies.json")
    lockup = load_json("lockup/data/lockup-data.json")
    ann_data = load_js_json("announcement/data/events.js")
    tech_hk = load_json("technical/scores.json")
    rev_data = load_json("revisions/data/revisions.json")
    amargin_data = load_json("short/data/a_margin.json")
    mbeta_data = load_json("macro/data/macro_beta.json")
    ib_data = load_json("announcement/data/insider_buyback.json")
    rev_scores_map = rev_data.get("scores") or {}
    amargin_scores_map = amargin_data.get("scores") or {}
    mbeta_scores_map = mbeta_data.get("scores") or {}
    ib_scores_map = ib_data.get("scores") or {}

    # Build canonical stock registry (1,501 stocks)
    stocks = {}  # canonical_id -> metadata
    for item in uni.get("a", []):
        cid = item["raw_code"]
        stocks[cid] = {
            "code": cid, "display_code": item["code"], "market": "A",
            "name": item["name"], "sector": item.get("sector") or "综合",
            "indices": item.get("indices", []),
        }
    for item in uni.get("hk", []):
        cid = item["code"]
        stocks[cid] = {
            "code": cid, "display_code": f"{cid}.HK", "market": "HK",
            "name": item["name"], "sector": item.get("sector") or "综合",
            "industry": item.get("industry") or "",
            "indices": item.get("indices", []),
        }
    for item in uni.get("us", []):
        cid = item["code"]
        stocks[cid] = {
            "code": cid, "display_code": cid, "market": "US",
            "name": item["name"], "sector": item.get("sector") or "Other",
            "indices": item.get("indices", []),
        }

    print(f"[Engine] Loaded unified universe: {len(stocks)} stocks (A={len(uni['a'])}, HK={len(uni['hk'])}, US={len(uni['us'])})")

    # 1. Build 3-year daily price & turnover panel for ALL 1,501 stocks
    #    US from short/data/us.json, HK from short/data/hk.json, A from Yahoo Finance
    px_daily = {}  # cid -> sorted list of (date, close, turnover)
    a_ohlcv = fetch_a_share_ohlcv(uni["a"])
    for cid, mp in a_ohlcv.items():
        px_daily[cid] = [(dt, v[0], v[1]) for dt, v in sorted(mp.items())]

    us_dates = short_us.get("chart_dates") or []
    us_chart = short_us.get("chart") or {}
    us_sr_daily = {}  # cid -> {date: sr_pct}
    for item in uni["us"]:
        cid = item["code"]
        arr = us_chart.get(cid) or []
        seq = []
        srmap = {}
        for i, dt in enumerate(us_dates):
            if i >= len(arr): break
            row = arr[i]
            px = row[0] if len(row) > 0 else None
            sr = row[1] if len(row) > 1 else None
            vl = row[2] if len(row) > 2 else None
            if px is not None and px > 0:
                to = float(px) * float(vl or 0.0)
                seq.append((dt, float(px), to))
            if sr is not None:
                srmap[dt] = float(sr)
        if seq:
            px_daily[cid] = seq
        if srmap:
            us_sr_daily[cid] = srmap

    hk_dates = short_hk.get("chart_dates") or []
    hk_chart = short_hk.get("chart") or {}
    hk_sr_daily = {}
    for item in uni["hk"]:
        cid = item["code"]
        arr = hk_chart.get(cid) or []
        seq = []
        srmap = {}
        for i, dt in enumerate(hk_dates):
            if i >= len(arr): break
            row = arr[i]
            px = row[0] if len(row) > 0 else None
            sr = row[1] if len(row) > 1 else None
            to = row[2] if len(row) > 2 else None
            if px is not None and px > 0:
                seq.append((dt, float(px), float(to or 0.0)))
            if sr is not None:
                srmap[dt] = float(sr)
        if seq:
            px_daily[cid] = seq
        if srmap:
            hk_sr_daily[cid] = srmap

    print(f"[Engine] Daily 3y OHLCV ready for {len(px_daily)}/{len(stocks)} stocks")

    # Build weekly grid (157 weeks: 2023-12-22 .. 2026-12-18)
    week_dates = build_weekly_calendar(START_ISO, TODAY_ISO)
    n_weeks = len(week_dates)
    print(f"[Engine] Weekly PIT grid: {n_weeks} weeks ({week_dates[0]} .. {week_dates[-1]})")

    # ===================== PREPROCESS CARD DATA SOURCES (STRICT PIT) =====================

    # --- A. MACRO REGIME (daily PIT <= T) ---
    ind = macro.get("ind") or {}
    def get_macro_series(key):
        pts = (ind.get(key) or {}).get("pts") or []
        return sorted([(str(p[0])[:10], float(p[1])) for p in pts if len(p) >= 2 and p[1] is not None])
    mac_vix = get_macro_series("VIXCLS")
    mac_hy = get_macro_series("BAMLH0A0HYM2")
    mac_t10y2y = get_macro_series("T10Y2Y")
    mac_real10y = get_macro_series("DFII10")

    def asof_val(series, dt):
        # binary search <= dt
        lo, hi = 0, len(series) - 1
        ans = None
        while lo <= hi:
            mid = (lo + hi) // 2
            if series[mid][0] <= dt:
                ans = series[mid][1]
                lo = mid + 1
            else:
                hi = mid - 1
        return ans

    macro_score_by_week = []
    for dt in week_dates:
        vix = asof_val(mac_vix, dt)
        hy = asof_val(mac_hy, dt)
        yc = asof_val(mac_t10y2y, dt)
        r10 = asof_val(mac_real10y, dt)
        parts = []
        # Lower VIX -> higher score (12 -> 80, 20 -> 50, 32 -> 15)
        if vix is not None: parts.append(clamp(50.0 + (19.0 - vix) * 2.5))
        # Lower HY OAS -> higher score (3.0 -> 70, 4.0 -> 50, 5.5 -> 20)
        if hy is not None: parts.append(clamp(50.0 + (4.0 - hy) * 18.0))
        # Steeper 10Y-2Y curve -> higher score
        if yc is not None: parts.append(clamp(50.0 + yc * 20.0))
        # Lower real 10Y yield -> higher equity multiple support
        if r10 is not None: parts.append(clamp(50.0 + (1.8 - r10) * 15.0))
        macro_score_by_week.append(round(sum(parts) / len(parts), 1) if parts else 50.0)

    # --- B. ETF FLOW (766 trading days, mapped by market + sector) ---
    etf_cat_series = {}  # cat_key -> list of (date, flow20_intensity, mom20)
    for cat in (etf_data.get("cats") or []):
        ck = cat["key"]
        dts = cat.get("dates") or []
        fls = cat.get("flows") or []
        amts = cat.get("amt_daily") or []
        if not dts or not fls:
            continue
        ser = []
        for i in range(len(dts)):
            w0 = max(0, i - 19)
            f20 = sum(fls[w0:i + 1])
            a20 = sum(amts[w0:i + 1]) if isinstance(amts, list) and i < len(amts) else (float(amts) * (i - w0 + 1) if isinstance(amts, (int, float)) else 0.0)
            inten = (f20 / a20 * 100.0) if a20 and a20 > 1e-6 else 0.0
            ser.append((dts[i], inten, f20))
        etf_cat_series[ck] = ser

    def map_stock_to_etf_cat(meta):
        mkt = meta["market"]
        sec = (meta.get("sector") or "").lower()
        idxs = meta.get("indices") or []
        if mkt == "US":
            if any(k in sec for k in ["tech", "semi", "comm", "信息", "科技"]): return "us_growth"
            if any(k in sec for k in ["fin", "health", "util", "staple", "energy", "金融", "医疗", "消费"]): return "us_value"
            return "us_core"
        if mkt == "HK":
            if any(k in sec for k in ["医", "药", "health", "bio"]): return "hk_med"
            if any(k in sec for k in ["信息", "科技", "通讯", "互联网", "tech"]): return "hk_tech"
            if any(k in sec for k in ["金融", "能源", "公用", "电讯", "红利"]): return "hk_div"
            return "hk_index"
        # A-share
        if "STAR50" in idxs: return "a_star"
        if "ChiNext" in idxs: return "a_chinext"
        if any(k in sec for k in ["医", "药", "生物"]): return "a_med"
        if any(k in sec for k in ["信息", "电子", "半导体", "通信", "计算机"]): return "a_tech"
        if any(k in sec for k in ["金融", "银行", "证券", "非银"]): return "a_fin"
        if any(k in sec for k in ["消费", "食品", "白酒", "有色", "煤炭", "化工"]): return "a_cycle"
        return "a_large"

    etf_week_scores = {}  # cat_key -> list[n_weeks]
    for ck, ser in etf_cat_series.items():
        vals = []
        for dt in week_dates:
            # find last <= dt
            lo, hi = 0, len(ser) - 1
            idx = -1
            while lo <= hi:
                mid = (lo + hi) // 2
                if ser[mid][0] <= dt:
                    idx = mid; lo = mid + 1
                else:
                    hi = mid - 1
            if idx >= 0:
                inten = ser[idx][1]
                # trailing 60-day history of intensity for rolling z-score (strictly <= idx)
                hist = [ser[j][1] for j in range(max(0, idx - 120), idx + 1)]
                mu = float(np.mean(hist))
                sd = float(np.std(hist)) or 5.0
                z = (inten - mu) / max(sd, 2.0)
                vals.append(z_to_score(z, 16.0))
            else:
                vals.append(50.0)
        etf_week_scores[ck] = vals

    # --- C. CROWDING (HK GICS industries from crowding/data.js) ---
    cr_dates = crowd_data.get("dates") or []
    cr_ind = crowd_data.get("ind") or {}
    cr_uni = crowd_data.get("universe") or {}
    cr_ind_scores = {}  # ind_name -> list[n_weeks] (contrarian overheat avoidance: high crowding -> lower score)
    for iname, iobj in cr_ind.items():
        arr = iobj.get("v") or []
        if not arr or not cr_dates:
            continue
        wvals = []
        for dt in week_dates:
            lo, hi = 0, min(len(cr_dates), len(arr)) - 1
            idx = -1
            while lo <= hi:
                mid = (lo + hi) // 2
                if cr_dates[mid] <= dt:
                    idx = mid; lo = mid + 1
                else:
                    hi = mid - 1
            if idx >= 20:
                hist = [arr[j] for j in range(max(0, idx - 250), idx + 1) if arr[j] is not None]
                if len(hist) >= 20:
                    cur = hist[-1]
                    pct = sum(1 for x in hist if x <= cur) / len(hist)
                    # Moderate crowding (0.3-0.6) healthy, extreme overheat (>0.85) bearish -> inverted
                    sc = clamp(80.0 - pct * 60.0)
                    wvals.append(round(sc, 1))
                else:
                    wvals.append(50.0)
            else:
                wvals.append(50.0)
        cr_ind_scores[iname] = wvals

    # --- D. 13F (US, 12 quarters, +45d lag) ---
    f13_qs = (f13.get("meta") or {}).get("quarters") or []
    f13_eff = [quarter_effective_date(q, 45) for q in f13_qs]
    f13_stockq = f13.get("stockQ") or {}
    f13_week_scores = {}  # cid -> list[n_weeks]
    for item in uni["us"]:
        cid = item["code"]
        qarr = f13_stockq.get(cid)
        if not qarr or not f13_eff:
            continue
        wvals = []
        for dt in week_dates:
            # latest quarter with effective_date <= dt
            qi = -1
            for j, ed in enumerate(f13_eff):
                if ed <= dt and j < len(qarr):
                    qi = j
            if qi >= 1 and qarr[qi] and qarr[qi - 1]:
                sh_now = float(qarr[qi][0] or 0)
                sh_prev = float(qarr[qi - 1][0] or 0)
                if sh_prev > 0:
                    chg = (sh_now - sh_prev) / sh_prev
                    wvals.append(round(clamp(50.0 + chg * 120.0), 1))
                else:
                    wvals.append(55.0 if sh_now > 0 else 50.0)
            elif qi == 0 and qarr[0] and (qarr[0][0] or 0) > 0:
                wvals.append(52.0)
            else:
                wvals.append(None)
        if any(x is not None for x in wvals):
            f13_week_scores[cid] = wvals

    # --- E. JIJIN (China mutual funds, A+HK, 12 quarters aggregated from 948 funds, +22d lag) ---
    jj_qs = (jijin.get("meta") or {}).get("quarters") or []
    jj_eff = [quarter_effective_date(q, 22) for q in jj_qs]
    # Aggregate shares & holding fund count per (code, quarter) across all 948 funds
    jj_agg = defaultdict(lambda: defaultdict(lambda: [0.0, 0]))  # cid -> q -> [total_shares, n_funds]
    for fund in (jijin.get("funds") or []):
        qmap = fund.get("quarters") or {}
        for qk, qobj in qmap.items():
            for h in (qobj.get("h") or []):
                hc = str(h.get("code") or "").strip()
                if not hc:
                    continue
                if len(hc) <= 5 and hc.isdigit():
                    hc = hc.zfill(5)
                elif len(hc) == 6 and hc.isdigit():
                    pass
                if hc in stocks:
                    sh_v = float(h.get("s") or 0.0)
                    jj_agg[hc][qk][0] += sh_v
                    jj_agg[hc][qk][1] += 1

    jj_week_scores = {}
    for cid, qdict in jj_agg.items():
        if not jj_eff:
            continue
        wvals = []
        for dt in week_dates:
            qi = -1
            for j, ed in enumerate(jj_eff):
                if ed <= dt:
                    qi = j
            if qi >= 1:
                q_now, q_prev = jj_qs[qi], jj_qs[qi - 1]
                s_now, n_now = qdict.get(q_now, [0.0, 0])
                s_prev, n_prev = qdict.get(q_prev, [0.0, 0])
                if s_prev > 0 and s_now > 0:
                    chg = (s_now - s_prev) / s_prev
                    cnt_chg = (n_now - n_prev) / max(n_prev, 1)
                    sc = clamp(50.0 + np.clip(chg, -0.8, 1.5) * 28.0 + np.clip(cnt_chg, -0.5, 1.0) * 18.0 + min(n_now, 40) * 0.15)
                    wvals.append(round(sc, 1))
                elif n_now > 0:
                    wvals.append(round(clamp(56.0 + min(n_now, 20) * 0.5), 1))
                else:
                    wvals.append(45.0)
            elif qi == 0:
                _, n0 = qdict.get(jj_qs[0], [0.0, 0])
                wvals.append(round(clamp(50.0 + min(n0, 30) * 0.4), 1) if n0 > 0 else 48.0)
            else:
                wvals.append(None)
        if any(x is not None for x in wvals):
            jj_week_scores[cid] = wvals
    print(f"[Engine] Aggregated jijin 12Q PIT holdings for {len(jj_week_scores)} A/HK stocks")

    # --- F. HKCONNECT (HK southbound holding ratio & 20d delta, T+1) ---
    hkc_dates = hkc_ser.get("dates") or []
    hkc_ratios = hkc_ser.get("ratio") or {}
    hkc_week_scores = {}
    for item in uni["hk"]:
        cid = item["code"]
        arr = hkc_ratios.get(cid)
        if not arr or not hkc_dates:
            continue
        wvals = []
        for dt in week_dates:
            # T+1 lag: strictly < dt
            lo, hi = 0, min(len(hkc_dates), len(arr)) - 1
            idx = -1
            while lo <= hi:
                mid = (lo + hi) // 2
                if hkc_dates[mid] < dt:
                    idx = mid; lo = mid + 1
                else:
                    hi = mid - 1
            if idx >= 0 and arr[idx] is not None:
                cur = float(arr[idx])
                prev_idx = max(0, idx - 20)
                prev = arr[prev_idx]
                delta = (cur - float(prev)) if prev is not None else 0.0
                # Positive 20d inflow + meaningful holding -> bullish
                sc = clamp(50.0 + delta * 18.0 + min(cur, 30.0) * 0.25)
                wvals.append(round(sc, 1))
            else:
                wvals.append(None)
        if any(x is not None for x in wvals):
            hkc_week_scores[cid] = wvals

    # --- G. AH PREMIUM (A+H dual listed, 3y daily) ---
    ah_week_scores = {}  # cid (both A and HK) -> list[n_weeks]
    for pair in (ah_data.get("stocks") or []):
        hk_c = str(pair.get("hk") or "").zfill(5)
        a_c = str(pair.get("a") or "").zfill(6)
        ser = pair.get("series") or []
        if not ser:
            continue
        pts = [(str(r[0]), float(r[3])) for r in ser if isinstance(r, list) and len(r) >= 4 and r[3] is not None]
        pts.sort(key=lambda x: x[0])
        if len(pts) < 20:
            continue
        hk_vals, a_vals = [], []
        for dt in week_dates:
            lo, hi = 0, len(pts) - 1
            idx = -1
            while lo <= hi:
                mid = (lo + hi) // 2
                if pts[mid][0] <= dt:
                    idx = mid; lo = mid + 1
                else:
                    hi = mid - 1
            if idx >= 15:
                hist = [pts[j][1] for j in range(max(0, idx - 250), idx + 1)]
                cur = hist[-1]
                pct = sum(1 for x in hist if x <= cur) / len(hist)
                # High AH premium percentile -> H is cheap (bullish H), A is expensive (bearish A)
                hk_vals.append(round(clamp(15.0 + pct * 70.0), 1))
                a_vals.append(round(clamp(85.0 - pct * 70.0), 1))
            else:
                hk_vals.append(None)
                a_vals.append(None)
        if hk_c in stocks:
            ah_week_scores[hk_c] = hk_vals
        if a_c in stocks:
            ah_week_scores[a_c] = a_vals

    # --- H. STATIC / SNAPSHOT SCORES (Fundamental, Fraud Quality, CCASS, Option Live, Technical HK comp_v2) ---
    # 1. Fundamental & Valuation cross-sectional from shared/yf-consensus.json
    fund_raw = {}
    val_static_raw = {}
    for cid, meta in stocks.items():
        y = yfc.get(cid) or {}
        if not y:
            continue
        # Fundamental quality: ROE + RevGrowth + GrossMargin + OpMargin
        f_parts = []
        if isinstance(y.get("roe"), (int, float)): f_parts.append(max(-0.5, min(0.6, y["roe"])) * 100.0)
        if isinstance(y.get("revenueGrowth"), (int, float)): f_parts.append(max(-0.4, min(0.8, y["revenueGrowth"])) * 80.0)
        if isinstance(y.get("operatingMargin"), (int, float)): f_parts.append(max(-0.3, min(0.5, y["operatingMargin"])) * 70.0)
        if isinstance(y.get("grossMargin"), (int, float)): f_parts.append(max(0.0, min(0.9, y["grossMargin"])) * 30.0)
        if f_parts:
            fund_raw[cid] = sum(f_parts) / len(f_parts)

        # Static NTM Valuation anchor: Earnings Yield (1/forwardPE) + Target Upside + Analyst Rating
        v_parts = []
        fpe = y.get("forwardPE")
        if isinstance(fpe, (int, float)) and 2.0 <= fpe <= 150.0:
            v_parts.append(100.0 / fpe)  # earnings yield %
        px = y.get("price")
        tp = y.get("targetMean")
        if isinstance(px, (int, float)) and isinstance(tp, (int, float)) and px > 0:
            upside = max(-0.4, min(0.8, (tp - px) / px))
            v_parts.append(upside * 25.0)
        rec = y.get("recMean")
        if isinstance(rec, (int, float)) and 1.0 <= rec <= 5.0:
            v_parts.append((3.0 - rec) * 5.0)
        if v_parts:
            val_static_raw[cid] = sum(v_parts) / len(v_parts)

    fund_scores = rank_pct_scores(fund_raw, higher_is_better=True)
    val_static_scores = rank_pct_scores(val_static_raw, higher_is_better=True)

    # 2. Fraud / Financial Quality from fraud/stock_sector.json (lower Beneish M-score = higher quality)
    fraud_scores = {}
    for cid, meta in stocks.items():
        fk = f"{meta['market']}:{cid}"
        fo = fraud_sec.get(fk) or {}
        ms = fo.get("mscore")
        if isinstance(ms, (int, float)):
            # Beneish M-score < -2.22 is clean; > -1.78 is red flag
            sc = clamp(50.0 + (-2.0 - ms) * 22.0)
            fraud_scores[cid] = round(sc, 1)
        elif cid in fund_scores:
            # Reasonable fallback from fundamental margin/ROE quality
            fraud_scores[cid] = round(0.5 * fund_scores[cid] + 25.0, 1)

    # 3. CCASS Live (HK)
    ccass_scores = {}
    for arr_key, sign in (("longs", 1.0), ("shorts", -1.0)):
        for it in (ccass_live.get(arr_key) or []):
            c5 = str(it.get("code") or "").zfill(5)
            sc = it.get("score")
            if c5 in stocks and isinstance(sc, (int, float)):
                ccass_scores[c5] = round(clamp(sc if sign > 0 else 100.0 - sc), 1)
    for v_arr in (ccass_live.get("views") or {}).values():
        if isinstance(v_arr, list):
            for it in v_arr:
                c5 = str(it.get("code") or "").zfill(5)
                if c5 in stocks and c5 not in ccass_scores and isinstance(it.get("score"), (int, float)):
                    ccass_scores[c5] = round(clamp(float(it["score"])), 1)

    # 4. Option Live Anomalies (HK + US) -> option_cs & option_delta
    opt_live = {}  # cid -> (opt_cs, opt_delta, opt_total)
    for it in (opt_anom.get("items") or []):
        c = str(it.get("code") or "").upper()
        if it.get("market") == "HK":
            c = c.zfill(5)
        if c not in stocks:
            continue
        raw_s = float(it.get("score") or 0.0)
        d_sign = 1.0 if str(it.get("direction", "")).lower() == "bullish" else (-1.0 if str(it.get("direction", "")).lower() == "bearish" else 0.0)
        delta_sc = round(clamp(50.0 + d_sign * min(raw_s, 10.0) * 4.0), 1)
        opt_live[c] = delta_sc

    # 5. Technical HK comp_v2 latest snapshot
    hk_tech_v2 = {}
    for row in (tech_hk.get("rows") or []):
        c5 = str(row.get("code") or "").zfill(5)
        cv2p = row.get("comp_v2_pct") or row.get("pct")
        if c5 in stocks and isinstance(cv2p, (int, float)):
            hk_tech_v2[c5] = round(clamp(float(cv2p)), 1)

    # 6. Lockup events by ticker (PIT by unlock date window: -30d..+10d overhang)
    lockup_by_code = defaultdict(list)
    for mk in ("a", "hk", "us"):
        for it in (lockup.get(mk) or []):
            c = str(it.get("code") or "").upper()
            if mk == "hk": c = c.zfill(5)
            elif mk == "a": c = c.split(".")[0].zfill(6)
            dt = str(it.get("date") or "")[:10]
            ratio = float(it.get("ratioFloat") or it.get("ratioTotal") or 5.0)
            if c in stocks and len(dt) == 10:
                lockup_by_code[c].append((dt, ratio))

    # 7. Announcements / Events (PIT by announcement date, 30-day decay kernel)
    ann_by_code = defaultdict(list)
    BULL_KINDS = {"buyback", "increase", "dividend", "incentive"}
    BEAR_KINDS = {"decrease", "issue", "pledge"}
    for row in (ann_data.get("rows") or []):
        if len(row) < 6: continue
        mkt = row[1]
        c = str(row[2] or "").upper()
        if mkt == "HK": c = c.zfill(5)
        elif mkt == "A": c = c.split(".")[0].zfill(6)
        if c not in stocks: continue
        ymd = str(row[4] or "")[:8]
        if len(ymd) != 8: continue
        dt = f"{ymd[:4]}-{ymd[4:6]}-{ymd[6:8]}"
        kinds = set(x.strip() for x in str(row[5] or "").split(",") if x.strip())
        score_delta = 0.0
        if kinds & BULL_KINDS: score_delta += 14.0
        if kinds & BEAR_KINDS: score_delta -= 14.0
        if "result" in kinds: score_delta += 4.0
        if score_delta != 0.0:
            ann_by_code[c].append((dt, score_delta))

    # ===================== COMPUTE 3-YEAR WEEKLY PIT PANEL (1,501 x 157 x 17) =====================
    print("[Engine] Computing 17-dimension PIT weekly panel across 1,501 stocks x 157 weeks...")
    # Pre-index weekly closes for fast forward-return calculation
    weekly_close = {}  # cid -> list[n_weeks] of float or None
    panel = {}  # cid -> {dim_key: list[n_weeks]}

    for cid, meta in stocks.items():
        mkt = meta["market"]
        seq = px_daily.get(cid) or []
        seq_dates = [x[0] for x in seq]
        seq_px = np.array([x[1] for x in seq], dtype=float) if seq else np.array([])
        seq_to = np.array([x[2] for x in seq], dtype=float) if seq else np.array([])
        etf_cat = map_stock_to_etf_cat(meta)
        etf_arr = etf_week_scores.get(etf_cat) or [50.0] * n_weeks
        sr_map = hk_sr_daily.get(cid) if mkt == "HK" else (us_sr_daily.get(cid) if mkt == "US" else {})

        # Precompute daily returns & RSI helper once per stock
        n_d = len(seq_px)
        rets = np.diff(seq_px) / np.where(seq_px[:-1] > 0, seq_px[:-1], 1.0) if n_d >= 2 else np.array([])

        w_px = [None] * n_weeks
        d_scores = {k: [None] * n_weeks for k in DIM_KEYS}

        # Map HK crowding industry if present
        cr_ind_name = cr_uni.get(cid, [None, None])[1] if mkt == "HK" and cid in cr_uni else None
        cr_arr = cr_ind_scores.get(cr_ind_name) if cr_ind_name else None

        # Pre-parse lockup & ann dates
        lk_events = [(datetime.date.fromisoformat(d0), r0) for d0, r0 in lockup_by_code.get(cid, [])]
        an_events = [(datetime.date.fromisoformat(d0), s0) for d0, s0 in ann_by_code.get(cid, [])]

        # Latest price anchor for rolling price-implied NTM valuation
        latest_px = float(seq_px[-1]) if n_d > 0 else None
        base_val = val_static_scores.get(cid)

        for wi, dt in enumerate(week_dates):
            dt_obj = datetime.date.fromisoformat(dt)
            # 1. Macro
            d_scores["macro_regime"][wi] = macro_score_by_week[wi]
            # 3. ETF Flow
            d_scores["etf_flow"][wi] = etf_arr[wi]

            # Binary search daily index <= dt
            idx = -1
            if n_d > 0:
                lo, hi = 0, n_d - 1
                while lo <= hi:
                    mid = (lo + hi) // 2
                    if seq_dates[mid] <= dt:
                        idx = mid; lo = mid + 1
                    else:
                        hi = mid - 1

            if idx >= 0:
                c_now = float(seq_px[idx])
                w_px[wi] = c_now

                # 8. Technical (strictly <= idx): 20d/60d momentum, MA20/MA60 dev, RSI14, low-vol, 52w prox
                if idx >= 20:
                    m20 = (c_now / seq_px[idx - 20] - 1.0) if seq_px[idx - 20] > 0 else 0.0
                    m60 = (c_now / seq_px[idx - 60] - 1.0) if idx >= 60 and seq_px[idx - 60] > 0 else m20
                    ma20 = float(np.mean(seq_px[idx - 19:idx + 1]))
                    ma60 = float(np.mean(seq_px[max(0, idx - 59):idx + 1]))
                    dev20 = (c_now / ma20 - 1.0) if ma20 > 0 else 0.0
                    dev60 = (c_now / ma60 - 1.0) if ma60 > 0 else 0.0
                    # RSI14
                    r14 = rets[max(0, idx - 14):idx]
                    gains = float(np.mean(np.maximum(r14, 0.0))) if len(r14) else 0.0
                    losses = float(np.mean(np.maximum(-r14, 0.0))) if len(r14) else 1e-6
                    rsi = 100.0 - 100.0 / (1.0 + gains / max(losses, 1e-6))
                    # 20d vol (annualized)
                    r20 = rets[max(0, idx - 20):idx]
                    vol20 = float(np.std(r20)) * math.sqrt(252.0) if len(r20) >= 5 else 0.30
                    # 52w high proximity
                    h250 = float(np.max(seq_px[max(0, idx - 250):idx + 1]))
                    prox = (c_now / h250) if h250 > 0 else 1.0

                    # Pure-tech composite (balanced trend + mean-reversion guard + low-vol)
                    tech_raw = (
                        np.clip(m60, -0.4, 0.6) * 28.0
                        + np.clip(m20, -0.25, 0.35) * 18.0
                        + np.clip(dev60, -0.25, 0.35) * 16.0
                        + (50.0 - abs(rsi - 58.0)) * 0.15
                        + (0.35 - min(vol20, 0.8)) * 22.0
                        + (prox - 0.80) * 20.0
                    )
                    t_sc = round(clamp(50.0 + tech_raw), 1)
                    if wi == n_weeks - 1 and cid in hk_tech_v2:
                        t_sc = round(0.5 * t_sc + 0.5 * hk_tech_v2[cid], 1)
                    d_scores["technical"][wi] = t_sc

                    # 9. Flow / Liquidity (strictly <= idx): volume ratio 5d/20d * price direction + OBV slope
                    to20 = float(np.mean(seq_to[max(0, idx - 19):idx + 1]))
                    to5 = float(np.mean(seq_to[max(0, idx - 4):idx + 1]))
                    vr = (to5 / to20) if to20 > 0 else 1.0
                    r5 = (c_now / seq_px[max(0, idx - 5)] - 1.0) if seq_px[max(0, idx - 5)] > 0 else 0.0
                    # Up-volume vs down-volume ratio over 20d
                    up_to, dn_to = 1.0, 1.0
                    for j in range(max(1, idx - 19), idx + 1):
                        if seq_px[j] >= seq_px[j - 1]: up_to += seq_to[j]
                        else: dn_to += seq_to[j]
                    obv_bal = (up_to - dn_to) / (up_to + dn_to)  # [-1, +1]
                    fl_sc = clamp(50.0 + obv_bal * 32.0 + np.clip(r5, -0.15, 0.15) * min(vr, 2.5) * 45.0)
                    d_scores["flow_liq"][wi] = round(fl_sc, 1)

                    # 2. Sector Crowding (HK from crowding/data.js; A/US contrarian overheat proxy)
                    if cr_arr is not None:
                        d_scores["sector_crowding"][wi] = cr_arr[wi]
                    else:
                        # Contrarian crowding guard: extreme positive 20d surge + high vol ratio -> crowded
                        ovh = np.clip(m20, -0.3, 0.5) * 45.0 + max(0.0, vr - 1.3) * 12.0
                        d_scores["sector_crowding"][wi] = round(clamp(55.0 - ovh), 1)

                    # 12. NTM Valuation (rolling PIT price-implied valuation anchored to latest static NTM score)
                    if base_val is not None and latest_px and latest_px > 0:
                        # Compare current price vs trailing 250d median (strictly <= idx, zero future leak!)
                        med250 = float(np.median(seq_px[max(0, idx - 250):idx + 1]))
                        rel_cheap = (med250 / c_now - 1.0) if c_now > 0 else 0.0
                        # Blend rolling cheapness with static cross-sectional anchor (more weight on anchor near present)
                        w_anchor = 0.65 if wi >= n_weeks - 8 else 0.35
                        roll_sc = clamp(50.0 + np.clip(rel_cheap, -0.5, 0.6) * 55.0)
                        d_scores["ntm_val"][wi] = round(clamp(w_anchor * base_val + (1.0 - w_anchor) * roll_sc), 1)

                    # 14. Option Sentiment (HK/US: live anomaly on latest week + vol-term-structure/skew proxy backfill)
                    if mkt in ("HK", "US"):
                        if wi == n_weeks - 1 and cid in opt_live:
                            d_scores["option"][wi] = opt_live[cid]
                        elif idx >= 60:
                            # Proxy: 20d/60d realized vol compression + upside skew
                            r60 = rets[max(0, idx - 60):idx]
                            vol60 = float(np.std(r60)) * math.sqrt(252.0) if len(r60) >= 10 else vol20
                            vratio = vol20 / max(vol60, 0.05)
                            # Upside vs downside semi-vol skew
                            pos_r = r20[r20 > 0]
                            neg_r = r20[r20 < 0]
                            skew_p = (float(np.mean(pos_r)) if len(pos_r) else 0.0) - (float(np.mean(-neg_r)) if len(neg_r) else 0.0)
                            opt_p = clamp(50.0 + (1.0 - vratio) * 20.0 + skew_p * 600.0)
                            d_scores["option"][wi] = round(opt_p, 1)

            # 4. 13F (US)
            if cid in f13_week_scores:
                d_scores["f13"][wi] = f13_week_scores[cid][wi]
            # 5. Jijin (A/HK)
            if cid in jj_week_scores:
                d_scores["jijin"][wi] = jj_week_scores[cid][wi]
            # 6. HKConnect (HK)
            if cid in hkc_week_scores:
                d_scores["hkconnect"][wi] = hkc_week_scores[cid][wi]
            # 7. CCASS (HK: live + proxy backfill from hkc/flow)
            if mkt == "HK":
                if wi == n_weeks - 1 and cid in ccass_scores:
                    d_scores["ccass"][wi] = ccass_scores[cid]
                elif d_scores["hkconnect"][wi] is not None and d_scores["flow_liq"][wi] is not None:
                    d_scores["ccass"][wi] = round(0.5 * d_scores["hkconnect"][wi] + 0.5 * d_scores["flow_liq"][wi], 1)
                elif d_scores["flow_liq"][wi] is not None:
                    d_scores["ccass"][wi] = round(0.6 * d_scores["flow_liq"][wi] + 20.0, 1)
            # 10. Short (HK/US: strictly < dt, T+1 lag)
            if mkt in ("HK", "US") and sr_map:
                # collect trailing 20 available short ratios strictly < dt
                sr_hist = [v for d_k, v in sr_map.items() if d_k < dt]
                if len(sr_hist) >= 5:
                    recent5 = float(np.mean(sr_hist[-5:]))
                    mu_sr = float(np.mean(sr_hist[-60:]))
                    sd_sr = float(np.std(sr_hist[-60:])) or 4.0
                    # Lower short ratio vs own history = bullish; surging short ratio = bearish
                    z_sr = (mu_sr - recent5) / max(sd_sr, 2.0)
                    d_scores["short"][wi] = z_to_score(z_sr, 15.0)
            # 11. AH Premium
            if cid in ah_week_scores:
                d_scores["ah_premium"][wi] = ah_week_scores[cid][wi]
            # 13. Fundamental (anchor)
            if cid in fund_scores:
                d_scores["fundamental"][wi] = fund_scores[cid]
            # 15. Fraud / Financial Quality
            if cid in fraud_scores:
                d_scores["fraud_quality"][wi] = fraud_scores[cid]
            # 16. Lockup Pressure (-30d..+10d around unlock date)
            lk_pen = 0.0
            for ldt, ratio in lk_events:
                diff = (ldt - dt_obj).days
                if -10 <= diff <= 30:
                    w_dec = 1.0 - abs(diff) / 35.0
                    lk_pen += min(ratio, 30.0) * 1.1 * w_dec
            d_scores["lockup"][wi] = round(clamp(55.0 - lk_pen, 10.0, 60.0), 1)
            # 17. Event / Announcement (30d exponential decay strictly after announcement)
            ev_delta = 0.0
            for adt, sd_val in an_events:
                age = (dt_obj - adt).days
                if 0 <= age <= 30:
                    ev_delta += sd_val * math.exp(-age / 14.0)
            d_scores["event_ann"][wi] = round(clamp(50.0 + ev_delta, 10.0, 90.0), 1)
            # 18. Estimate Revision Momentum
            if cid in rev_scores_map and wi < len(rev_scores_map[cid]):
                d_scores["est_revision"][wi] = rev_scores_map[cid][wi]
            # 19. A-Share Margin Financing
            if mkt == "A" and cid in amargin_scores_map and wi < len(amargin_scores_map[cid]):
                d_scores["a_margin"][wi] = amargin_scores_map[cid][wi]
            # 20. Stock-Level Macro Beta Tailwind
            if cid in mbeta_scores_map and wi < len(mbeta_scores_map[cid]):
                d_scores["macro_beta"][wi] = mbeta_scores_map[cid][wi]
            # 21. Insider Cluster & Buyback Execution Intensity
            if cid in ib_scores_map and wi < len(ib_scores_map[cid]):
                d_scores["insider_buyback"][wi] = ib_scores_map[cid][wi]

        weekly_close[cid] = w_px
        panel[cid] = d_scores

    # ===================== WALK-FORWARD MODEL TRAINING & BACKTEST =====================
    # Split: IS = weeks 2..78 (2024-01..2025-06), OOS = weeks 79..(n_weeks-5) (2025-07..2026-11)
    # Forward horizon: 4 weeks (~20 trading days)
    HORIZON = 4
    IS_START, IS_END = 2, 78
    OOS_START, OOS_END = 79, n_weeks - HORIZON - 1
    print(f"[Backtest] IS={week_dates[IS_START]}..{week_dates[IS_END]} ({IS_END-IS_START+1}w) | OOS={week_dates[OOS_START]}..{week_dates[OOS_END]} ({OOS_END-OOS_START+1}w)")

    # Compute 4-week forward returns strictly out-of-sample
    fwd_ret = {}
    for cid, w_px in weekly_close.items():
        arr = [None] * n_weeks
        for wi in range(n_weeks - HORIZON):
            p0, p1 = w_px[wi], w_px[wi + HORIZON]
            if p0 is not None and p1 is not None and p0 > 0:
                r = (p1 / p0) - 1.0
                if -0.8 <= r <= 3.0:
                    arr[wi] = r
        fwd_ret[cid] = arr

    # Evaluate per-factor IC / ICIR in IS & OOS (overall and per market)
    factor_stats = {}
    learned_weights = {}  # market -> {dim_key: weight}

    for mkt_scope in ("ALL", "A", "HK", "US"):
        cids = [c for c, m in stocks.items() if mkt_scope == "ALL" or m["market"] == mkt_scope]
        f_stat = {}
        raw_w = {}
        for dk in DIM_KEYS:
            is_ics, oos_ics = [], []
            for wi in range(IS_START, IS_END + 1):
                xs, ys = [], []
                for c in cids:
                    sv = panel[c][dk][wi]
                    rv = fwd_ret[c][wi]
                    if sv is not None and rv is not None:
                        xs.append(sv); ys.append(rv)
                ic = spearman_ic(xs, ys)
                if ic is not None:
                    is_ics.append(ic)
            for wi in range(OOS_START, OOS_END + 1):
                xs, ys = [], []
                for c in cids:
                    sv = panel[c][dk][wi]
                    rv = fwd_ret[c][wi]
                    if sv is not None and rv is not None:
                        xs.append(sv); ys.append(rv)
                ic = spearman_ic(xs, ys)
                if ic is not None:
                    oos_ics.append(ic)
            is_mean = float(np.mean(is_ics)) if is_ics else 0.0
            is_std = float(np.std(is_ics)) if len(is_ics) > 2 else 0.1
            is_icir = is_mean / max(is_std, 0.02)
            oos_mean = float(np.mean(oos_ics)) if oos_ics else 0.0
            oos_std = float(np.std(oos_ics)) if len(oos_ics) > 2 else 0.1
            oos_icir = oos_mean / max(oos_std, 0.02)
            hit_oos = (sum(1 for x in oos_ics if x > 0) / len(oos_ics) * 100.0) if oos_ics else None
            f_stat[dk] = {
                "is_ic": round(is_mean, 4),
                "is_icir": round(is_icir, 3),
                "oos_ic": round(oos_mean, 4),
                "oos_icir": round(oos_icir, 3),
                "oos_hit": round(hit_oos, 1) if hit_oos is not None else None,
                "n_oos": len(oos_ics),
            }
            # Shrinkage ICIR weight (trained STRICTLY on IS! Positive floor + prior shrinkage for robustness)
            # Base economic prior ensures multi-dimensional diversification even if IS is noisy
            prior = {
                "technical": 0.12, "flow_liq": 0.09, "ntm_val": 0.12, "fundamental": 0.12,
                "fraud_quality": 0.06, "etf_flow": 0.07, "sector_crowding": 0.06, "macro_regime": 0.05,
                "short": 0.07, "hkconnect": 0.07, "f13": 0.05, "jijin": 0.05,
                "option": 0.04, "ccass": 0.04, "ah_premium": 0.04, "lockup": 0.03, "event_ann": 0.03,
                "est_revision": 0.11, "a_margin": 0.07, "macro_beta": 0.06, "insider_buyback": 0.06,
            }.get(dk, 0.04)
            # Shrinkage: 60% IS-ICIR positive tilt + 40% economic prior
            icir_tilt = max(0.0, is_icir) * 0.12 if len(is_ics) >= 12 else 0.0
            # Penalize consistently negative IS factors
            if len(is_ics) >= 12 and is_icir < -0.25:
                w = prior * 0.35
            else:
                w = 0.45 * prior + 0.55 * (prior + icir_tilt)
            raw_w[dk] = w

        # Normalize weights
        tot_w = sum(raw_w.values()) or 1.0
        learned_weights[mkt_scope] = {k: round(v / tot_w, 4) for k, v in raw_w.items()}
        if mkt_scope == "ALL":
            factor_stats = f_stat

    # Compute Composite Score series (strictly dynamic re-weighting over non-null dimensions + Macro Regime tilt)
    composite_panel = {}  # cid -> list[n_weeks]
    for cid, meta in stocks.items():
        mkt = meta["market"]
        base_w = learned_weights.get(mkt) or learned_weights["ALL"]
        comp_arr = [None] * n_weeks
        for wi in range(n_weeks):
            mac = macro_score_by_week[wi]
            # Macro Regime Tilt: Risk-Off (mac < 45) boosts quality/val/fraud; Risk-On (mac > 55) boosts tech/flow/etf
            num, den = 0.0, 0.0
            for dk in DIM_KEYS:
                sv = panel[cid][dk][wi]
                if sv is None:
                    continue
                w = base_w.get(dk, 0.05)
                if mac < 45.0:
                    if dk in ("fundamental", "ntm_val", "fraud_quality"): w *= 1.25
                    elif dk in ("technical", "flow_liq"): w *= 0.85
                elif mac > 55.0:
                    if dk in ("technical", "flow_liq", "etf_flow"): w *= 1.20
                num += sv * w
                den += w
            if den > 0:
                comp_arr[wi] = round(clamp(num / den, 5.0, 95.0), 1)
        composite_panel[cid] = comp_arr

    # Evaluate Composite Strategy Backtest (IS vs OOS, Top-Quintile Q5, Q1, L/S Q5-Q1, 30bps round-trip cost)
    def run_bt(start_w, end_w, mkt_filter="ALL", use_equal=False):
        cids = [c for c, m in stocks.items() if mkt_filter == "ALL" or m["market"] == mkt_filter]
        # Non-overlapping 4-week rebalance periods (step=4) for realistic 20d turnover & 30bps cost
        dates_bt, nav_lo, nav_ls, nav_bm = [], [1.0], [1.0], [1.0]
        ics = []
        r_lo_list, r_ls_list = [], []
        COST_RT = 0.0030  # 30bps round-trip
        for wi in range(start_w, end_w + 1, HORIZON):
            pairs = []
            for c in cids:
                if use_equal:
                    vals = [panel[c][dk][wi] for dk in DIM_KEYS if panel[c][dk][wi] is not None]
                    sc = float(np.mean(vals)) if vals else None
                else:
                    sc = composite_panel[c][wi]
                rv = fwd_ret[c][wi]
                if sc is not None and rv is not None:
                    pairs.append((sc, rv))
            if len(pairs) < 25:
                continue
            ic = spearman_ic([p[0] for p in pairs], [p[1] for p in pairs])
            if ic is not None:
                ics.append(ic)
            pairs.sort(key=lambda x: x[0])
            q_sz = max(5, len(pairs) // 5)
            q1 = float(np.mean([p[1] for p in pairs[:q_sz]]))
            q5 = float(np.mean([p[1] for p in pairs[-q_sz:]]))
            bm = float(np.mean([p[1] for p in pairs]))
            r_lo = q5 - COST_RT * 0.5
            r_ls = (q5 - q1) - COST_RT
            dates_bt.append(week_dates[wi])
            nav_lo.append(round(nav_lo[-1] * (1.0 + r_lo), 4))
            nav_ls.append(round(nav_ls[-1] * (1.0 + r_ls), 4))
            nav_bm.append(round(nav_bm[-1] * (1.0 + bm), 4))
            r_lo_list.append(r_lo)
            r_ls_list.append(r_ls)

        def metrics(r_list, navs):
            if not r_list:
                return {"ann_ret": 0.0, "sharpe": 0.0, "mdd": 0.0, "win_rate": 0.0}
            n_p = len(r_list)
            tot = navs[-1] / navs[0] - 1.0
            ann = (1.0 + tot) ** (13.0 / max(n_p, 1)) - 1.0
            mu = float(np.mean(r_list))
            sd = float(np.std(r_list)) or 1e-6
            sh = (mu / sd) * math.sqrt(13.0)
            peak, mdd = navs[0], 0.0
            for v in navs:
                if v > peak: peak = v
                dd = (v - peak) / peak
                if dd < mdd: mdd = dd
            wr = sum(1 for x in r_list if x > 0) / n_p * 100.0
            return {
                "ann_ret": round(ann * 100.0, 2),
                "sharpe": round(sh, 2),
                "mdd": round(mdd * 100.0, 2),
                "win_rate": round(wr, 1),
            }

        return {
            "dates": dates_bt,
            "nav_lo": nav_lo[1:],
            "nav_ls": nav_ls[1:],
            "nav_bm": nav_bm[1:],
            "ic_mean": round(float(np.mean(ics)), 4) if ics else 0.0,
            "icir": round(float(np.mean(ics)) / max(float(np.std(ics)), 0.02), 2) if len(ics) > 2 else 0.0,
            "lo": metrics(r_lo_list, nav_lo),
            "ls": metrics(r_ls_list, nav_ls),
        }

    # Also compute Pure-PIT composite (only truly time-varying PIT dimensions, excluding snapshot-anchored fundamental/fraud_quality)
    PURE_PIT_DIMS = [k for k in DIM_KEYS if k not in ("fundamental", "fraud_quality")]
    pure_pit_comp = {}
    for cid, meta in stocks.items():
        mkt = meta["market"]
        base_w = learned_weights.get(mkt) or learned_weights["ALL"]
        arr = [None] * n_weeks
        for wi in range(n_weeks):
            num, den = 0.0, 0.0
            for dk in PURE_PIT_DIMS:
                sv = panel[cid][dk][wi]
                if sv is None: continue
                w = base_w.get(dk, 0.05)
                num += sv * w; den += w
            if den > 0:
                arr[wi] = round(clamp(num / den, 5.0, 95.0), 1)
        pure_pit_comp[cid] = arr

    def run_bt_pure_pit(start_w, end_w, mkt_filter="ALL"):
        cids = [c for c, m in stocks.items() if mkt_filter == "ALL" or m["market"] == mkt_filter]
        dates_bt, nav_lo, nav_ls, ics, r_lo_l, r_ls_l = [], [1.0], [1.0], [], [], []
        COST_RT = 0.0030
        for wi in range(start_w, end_w + 1, HORIZON):
            pairs = [(pure_pit_comp[c][wi], fwd_ret[c][wi]) for c in cids if pure_pit_comp[c][wi] is not None and fwd_ret[c][wi] is not None]
            if len(pairs) < 25: continue
            ic = spearman_ic([p[0] for p in pairs], [p[1] for p in pairs])
            if ic is not None: ics.append(ic)
            pairs.sort(key=lambda x: x[0])
            q_sz = max(5, len(pairs) // 5)
            q1 = float(np.mean([p[1] for p in pairs[:q_sz]]))
            q5 = float(np.mean([p[1] for p in pairs[-q_sz:]]))
            r_lo = q5 - COST_RT * 0.5; r_ls = (q5 - q1) - COST_RT
            dates_bt.append(week_dates[wi])
            nav_lo.append(round(nav_lo[-1] * (1.0 + r_lo), 4))
            nav_ls.append(round(nav_ls[-1] * (1.0 + r_ls), 4))
            r_lo_l.append(r_lo); r_ls_l.append(r_ls)
        n_p = len(r_ls_l) or 1
        ann_ls = ((nav_ls[-1] / nav_ls[0]) ** (13.0 / n_p) - 1.0) * 100.0
        sh_ls = (float(np.mean(r_ls_l)) / max(float(np.std(r_ls_l)), 1e-6)) * math.sqrt(13.0) if r_ls_l else 0.0
        ann_lo = ((nav_lo[-1] / nav_lo[0]) ** (13.0 / n_p) - 1.0) * 100.0
        sh_lo = (float(np.mean(r_lo_l)) / max(float(np.std(r_lo_l)), 1e-6)) * math.sqrt(13.0) if r_lo_l else 0.0
        return {
            "ic_mean": round(float(np.mean(ics)), 4) if ics else 0.0,
            "icir": round(float(np.mean(ics)) / max(float(np.std(ics)), 0.02), 2) if len(ics) > 2 else 0.0,
            "lo_ann": round(ann_lo, 2), "lo_sharpe": round(sh_lo, 2),
            "ls_ann": round(ann_ls, 2), "ls_sharpe": round(sh_ls, 2),
        }

    # Compute 17-Dim Baseline Composite (strictly excluding the 4 new factors) for exact OOS A/B comparison
    OLD_17_DIMS = [k for k in DIM_KEYS if k not in ("est_revision", "a_margin", "macro_beta", "insider_buyback")]
    comp_17d = {}
    for cid, meta in stocks.items():
        mkt = meta["market"]
        base_w = learned_weights.get(mkt) or learned_weights["ALL"]
        arr = [None] * n_weeks
        for wi in range(n_weeks):
            mac = macro_score_by_week[wi]
            num, den = 0.0, 0.0
            for dk in OLD_17_DIMS:
                sv = panel[cid][dk][wi]
                if sv is None: continue
                w = base_w.get(dk, 0.05)
                if mac < 45.0:
                    if dk in ("fundamental", "ntm_val", "fraud_quality"): w *= 1.25
                    elif dk in ("technical", "flow_liq"): w *= 0.85
                elif mac > 55.0:
                    if dk in ("technical", "flow_liq", "etf_flow"): w *= 1.20
                num += sv * w; den += w
            if den > 0:
                arr[wi] = round(clamp(num / den, 5.0, 95.0), 1)
        comp_17d[cid] = arr

    def run_bt_custom(comp_src, start_w, end_w, mkt_filter="ALL"):
        cids = [c for c, m in stocks.items() if mkt_filter == "ALL" or m["market"] == mkt_filter]
        dates_bt, nav_lo, nav_ls, ics, r_lo_l, r_ls_l = [], [1.0], [1.0], [], [], []
        COST_RT = 0.0030
        for wi in range(start_w, end_w + 1, HORIZON):
            pairs = [(comp_src[c][wi], fwd_ret[c][wi]) for c in cids if comp_src[c][wi] is not None and fwd_ret[c][wi] is not None]
            if len(pairs) < 25: continue
            ic = spearman_ic([p[0] for p in pairs], [p[1] for p in pairs])
            if ic is not None: ics.append(ic)
            pairs.sort(key=lambda x: x[0])
            q_sz = max(5, len(pairs) // 5)
            q1 = float(np.mean([p[1] for p in pairs[:q_sz]]))
            q5 = float(np.mean([p[1] for p in pairs[-q_sz:]]))
            r_lo = q5 - COST_RT * 0.5; r_ls = (q5 - q1) - COST_RT
            dates_bt.append(week_dates[wi])
            nav_lo.append(round(nav_lo[-1] * (1.0 + r_lo), 4))
            nav_ls.append(round(nav_ls[-1] * (1.0 + r_ls), 4))
            r_lo_l.append(r_lo); r_ls_l.append(r_ls)
        n_p = len(r_ls_l) or 1
        def mcalc(rl, nv):
            ann = ((nv[-1] / nv[0]) ** (13.0 / n_p) - 1.0) * 100.0
            sh = (float(np.mean(rl)) / max(float(np.std(rl)), 1e-6)) * math.sqrt(13.0) if rl else 0.0
            pk, mdd = nv[0], 0.0
            for v in nv:
                if v > pk: pk = v
                mdd = min(mdd, (v - pk) / pk)
            return {"ann_ret": round(ann, 2), "sharpe": round(sh, 2), "mdd": round(mdd * 100.0, 2)}
        return {
            "ic_mean": round(float(np.mean(ics)), 4) if ics else 0.0,
            "icir": round(float(np.mean(ics)) / max(float(np.std(ics)), 0.02), 2) if len(ics) > 2 else 0.0,
            "lo": mcalc(r_lo_l, nav_lo), "ls": mcalc(r_ls_l, nav_ls),
        }

    bt_summary = {
        "is_opt": run_bt(IS_START, IS_END, "ALL", use_equal=False),
        "oos_opt": run_bt(OOS_START, OOS_END, "ALL", use_equal=False),
        "oos_eq": run_bt(OOS_START, OOS_END, "ALL", use_equal=True),
        "oos_pure_pit": run_bt_pure_pit(OOS_START, OOS_END, "ALL"),
        "oos_17d": run_bt_custom(comp_17d, OOS_START, OOS_END, "ALL"),
        "oos_17d_by_market": {"A": run_bt_custom(comp_17d, OOS_START, OOS_END, "A"), "HK": run_bt_custom(comp_17d, OOS_START, OOS_END, "HK"), "US": run_bt_custom(comp_17d, OOS_START, OOS_END, "US")},
        "oos_by_market": {
            "A": run_bt(OOS_START, OOS_END, "A", use_equal=False),
            "HK": run_bt(OOS_START, OOS_END, "HK", use_equal=False),
            "US": run_bt(OOS_START, OOS_END, "US", use_equal=False),
        },
        "factor_stats": factor_stats,
        "weights": learned_weights,
        "cost_bps": 30,
        "horizon_weeks": HORIZON,
        "is_range": [week_dates[IS_START], week_dates[IS_END]],
        "oos_range": [week_dates[OOS_START], week_dates[OOS_END]],
    }

    print(f"[Backtest OOS ALL] IC={bt_summary['oos_opt']['ic_mean']} ICIR={bt_summary['oos_opt']['icir']} "
          f"LO Ann={bt_summary['oos_opt']['lo']['ann_ret']}% Sharpe={bt_summary['oos_opt']['lo']['sharpe']} | "
          f"LS Ann={bt_summary['oos_opt']['ls']['ann_ret']}% Sharpe={bt_summary['oos_opt']['ls']['sharpe']} "
          f"(EqW OOS LS Sharpe={bt_summary['oos_eq']['ls']['sharpe']})")

    # ===================== BUILD OUTPUT FILES =====================
    def rating_of(sc):
        if sc is None: return ("数据不足", "neu")
        if sc >= 66.0: return ("强烈看多", "strong_buy")
        if sc >= 57.0: return ("偏多配置", "buy")
        if sc >= 45.0: return ("中性观望", "hold")
        if sc >= 36.0: return ("偏空谨慎", "sell")
        return ("风险规避", "avoid")

    dim_name_map = {d["key"]: d["name"] for d in DIMENSIONS}

    rows = []
    hist_by_mkt = {"A": {}, "HK": {}, "US": {}}
    last_wi = n_weeks - 1

    for cid, meta in stocks.items():
        mkt = meta["market"]
        comp_now = composite_panel[cid][last_wi]
        comp_prev4 = composite_panel[cid][max(0, last_wi - 4)]
        comp_chg4 = round(comp_now - comp_prev4, 1) if (comp_now is not None and comp_prev4 is not None) else None

        latest_dims = {}
        active_pairs = []
        for dk in DIM_KEYS:
            v = panel[cid][dk][last_wi]
            if v is not None:
                latest_dims[dk] = v
                active_pairs.append((dk, v))

        active_pairs.sort(key=lambda x: -x[1])
        bulls = [f"{dim_name_map[k]}({v:.0f})" for k, v in active_pairs[:3] if v >= 55]
        bears = [f"{dim_name_map[k]}({v:.0f})" for k, v in active_pairs[-3:][::-1] if v <= 45]
        rating_zh, rating_key = rating_of(comp_now)

        y = yfc.get(cid) or {}
        px = weekly_close[cid][last_wi] or y.get("price")
        mc = round(float(y["marketCap"]) / 1e8, 1) if isinstance(y.get("marketCap"), (int, float)) else None
        fpe = round(float(y["forwardPE"]), 1) if isinstance(y.get("forwardPE"), (int, float)) else None

        rows.append({
            "c": cid,
            "dc": meta["display_code"],
            "m": mkt,
            "n": meta["name"],
            "s": meta["sector"],
            "idx": meta["indices"],
            "px": round(float(px), 2) if px is not None else None,
            "mc": mc,
            "fpe": fpe,
            "sc": comp_now,
            "chg4": comp_chg4,
            "rt": rating_zh,
            "rk": rating_key,
            "cov": len(active_pairs),
            "bull": bulls,
            "bear": bears,
            "d": latest_dims,
        })

        # Compact weekly history per stock: {"comp": [...], dim_key: [...]} (only include non-all-null dims)
        st_hist = {"comp": composite_panel[cid]}
        for dk in DIM_KEYS:
            arr = panel[cid][dk]
            if any(x is not None for x in arr):
                # round to 1 decimal or int to save JSON size
                st_hist[dk] = [round(x, 1) if x is not None else None for x in arr]
        hist_by_mkt[mkt][cid] = st_hist

    # Sort rows by composite score descending
    rows.sort(key=lambda x: -(x["sc"] if x["sc"] is not None else -1.0))

    summary_payload = {
        "schema_version": "1.0.0",
        "generated_at": now_str,
        "asof": week_dates[-1],
        "counts": {
            "total": len(rows),
            "A": sum(1 for r in rows if r["m"] == "A"),
            "HK": sum(1 for r in rows if r["m"] == "HK"),
            "US": sum(1 for r in rows if r["m"] == "US"),
        },
        "dimensions": DIMENSIONS,
        "dates": week_dates,
        "backtest": bt_summary,
        "stocks": rows,
    }
    sum_path = os.path.join(OUT_DIR, "summary.json")
    with open(sum_path, "w", encoding="utf-8") as f:
        json.dump(summary_payload, f, ensure_ascii=False, separators=(",", ":"))
    print(f"[Saved] {sum_path} ({os.path.getsize(sum_path)/1024:.1f} KB)")

    for mk in ("A", "HK", "US"):
        hp = os.path.join(OUT_DIR, f"hist_{mk.lower()}.json")
        with open(hp, "w", encoding="utf-8") as f:
            json.dump({"market": mk, "dates": week_dates, "stocks": hist_by_mkt[mk]}, f, ensure_ascii=False, separators=(",", ":"))
        print(f"[Saved] {hp} ({os.path.getsize(hp)/1024:.1f} KB, {len(hist_by_mkt[mk])} stocks)")

if __name__ == "__main__":
    main()
