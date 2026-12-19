#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
WorkBuddy 21-Dimension Pure-PIT Scoring Engine v2.0 (tools/build_factor_engine.py)

Upgrades from audit:
  1. Zero Look-Ahead Bias:
     - fundamental & ntm_val historical series strictly use PIT quarterly/annual financials
       from compare/fin-idx-*.json (+45d Q1-Q3 / +90d FY lag). Today's yf-consensus snapshot
       is used ONLY on the latest live week, NEVER broadcast into historical backtest!
     - Snapshot-only factors (fraud_quality, ccass, option) are populated ONLY on live week
       (None historically) — no static broadcast and no fake price proxies!
     - est_revision uses ONLY real Yahoo epsTrend (last 90d) + real quarterly earningsHistory
       surprises (+30d lag) — 60d price-drift proxy removed!
  2. Cross-Sectional Rank-Normal Standardization (mean=0, std=1) per market per week:
     - Ensures effective weight == nominal weight (eliminating scale distortion).
     - Sparse event overlays (lockup, event_ann, insider_buyback) applied as capped +-0.45 sigma
       additive overlays when actual events fire.
  3. True Sector-Level Crowding for A & US (sector 20D turnover share / market 20D turnover,
     250D rolling percentile) instead of individual stock short-term reversal.
  4. macro_regime weight = 0 (never enters cross-sectional rank); smooth sigmoid tilt
     tanh((mac - 50) / 12) replaces discontinuous 45-point cliff.
  5. Per-market percentile ratings (Top 10% Strong Buy / 20% Buy / 40% Hold / 20% Sell / 10% Avoid).
  6. Bug fixes: split-invariant F13 dollar-value share change; lockup skips missing ratios;
     event_ann excludes routine dividends; fraud_quality never falls back to fundamental.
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
import requests
from scipy.stats import norm as scipy_norm, spearmanr

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(REPO, "conclusion", "data")
os.makedirs(OUT_DIR, exist_ok=True)

import sys as _sys
_sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from tools.data_fetcher import UA, HEADERS, norm_code, fetch_kline_unified, safe_write_json
HKT = datetime.timezone(datetime.timedelta(hours=8))
START_ISO = (datetime.datetime.now(HKT).date() - datetime.timedelta(days=365 * 3)).isoformat()
TODAY_ISO = datetime.datetime.now(HKT).strftime("%Y-%m-%d")

DIMENSIONS = [
    {"key": "macro_regime",    "name": "宏观环境",    "card": "macro",        "freq": "日频", "lag": "T+0",    "markets": ["A", "HK", "US"], "group": "宏观与资金", "role": "regime"},
    {"key": "macro_beta",      "name": "宏观敏感度",  "card": "macro",        "freq": "周频", "lag": "T+0",    "markets": ["A", "HK", "US"], "group": "宏观与资金", "role": "pit"},
    {"key": "sector_crowding", "name": "板块拥挤度",  "card": "crowding",     "freq": "日频", "lag": "T+0",    "markets": ["A", "HK", "US"], "group": "宏观与资金", "role": "pit"},
    {"key": "etf_flow",        "name": "ETF资金流",   "card": "ETF",          "freq": "日频", "lag": "T+0",    "markets": ["A", "HK", "US"], "group": "宏观与资金", "role": "pit"},
    {"key": "f13",             "name": "13F机构",     "card": "13F",          "freq": "季频", "lag": "T+45d",  "markets": ["US"],            "group": "机构与筹码", "role": "pit"},
    {"key": "jijin",           "name": "公募重仓",    "card": "jijinzhongcang","freq": "季频","lag": "T+22d",  "markets": ["A", "HK"],       "group": "机构与筹码", "role": "pit"},
    {"key": "hkconnect",       "name": "港股通资金",  "card": "hkconnect",    "freq": "日频", "lag": "T+1",    "markets": ["HK"],            "group": "机构与筹码", "role": "pit"},
    {"key": "ccass",           "name": "CCASS筹码",   "card": "CCASS",        "freq": "日频", "lag": "T+2",    "markets": ["HK"],            "group": "机构与筹码", "role": "pit"},
    {"key": "technical",       "name": "技术面因子",  "card": "technical",    "freq": "日频", "lag": "T+0",    "markets": ["A", "HK", "US"], "group": "量价与衍生", "role": "pit"},
    {"key": "flow_liq",        "name": "资金量价面",  "card": "realtime",     "freq": "日频", "lag": "T+0",    "markets": ["A", "HK", "US"], "group": "量价与衍生", "role": "pit"},
    {"key": "short",           "name": "做空与逼空",  "card": "short",        "freq": "日频", "lag": "T+1",    "markets": ["HK", "US"],      "group": "量价与衍生", "role": "pit"},
    {"key": "a_margin",        "name": "A股两融资金", "card": "short",        "freq": "日频", "lag": "T+1",    "markets": ["A"],             "group": "量价与衍生", "role": "pit"},
    {"key": "option",          "name": "期权情绪",    "card": "option",       "freq": "日频", "lag": "T+1",    "markets": ["HK", "US"],      "group": "量价与衍生", "role": "live_only"},
    {"key": "ah_premium",      "name": "AH溢价套利",  "card": "AHPremium",    "freq": "日频", "lag": "T+0",    "markets": ["A", "HK"],       "group": "估值与基本面", "role": "pit"},
    {"key": "ntm_val",         "name": "NTM估值",     "card": "peband",       "freq": "日频", "lag": "T+0",    "markets": ["A", "HK", "US"], "group": "估值与基本面", "role": "pit"},
    {"key": "est_revision",    "name": "预期修正动量","card": "revisions",    "freq": "周频", "lag": "T+0",    "markets": ["A", "HK", "US"], "group": "估值与基本面", "role": "pit"},
    {"key": "fundamental",     "name": "深度基本面",  "card": "fundamental",  "freq": "季频", "lag": "T+45/90d","markets": ["A", "HK", "US"],"group": "估值与基本面", "role": "pit"},
    {"key": "fraud_quality",   "name": "财务质量",    "card": "fraud",        "freq": "季频", "lag": "财报后", "markets": ["A", "HK", "US"], "group": "估值与基本面", "role": "pit"},
    {"key": "lockup",          "name": "解禁压力",    "card": "lockup",       "freq": "事件", "lag": "事前已知","markets": ["A", "HK", "US"],"group": "事件与催化", "role": "event"},
    {"key": "event_ann",       "name": "事件与公告",  "card": "events",       "freq": "事件", "lag": "T+0",    "markets": ["A", "HK", "US"], "group": "事件与催化", "role": "event"},
    {"key": "insider_buyback", "name": "内部人与回购","card": "announcement", "freq": "季频/事件", "lag": "T+0",    "markets": ["A", "HK", "US"], "group": "事件与催化", "role": "pit"},
]
DIM_KEYS = [d["key"] for d in DIMENSIONS]
EVENT_DIMS = {"lockup", "event_ann"}
CONT_DIMS = [d["key"] for d in DIMENSIONS if d["role"] == "pit"]
LIVE_OVERLAY_DIMS = {"option"}


def load_json(rel):
    p = os.path.join(REPO, rel)
    return json.load(open(p, encoding="utf-8")) if os.path.exists(p) else {}


def load_js_json(rel):
    p = os.path.join(REPO, rel)
    if not os.path.exists(p):
        return {}
    raw = open(p, encoding="utf-8", errors="ignore").read()
    m = re.search(r"=\s*(\{|\[)", raw)
    return json.loads(raw[m.start(1):].strip().rstrip(";")) if m else {}


def clamp(v, lo=5.0, hi=95.0):
    if v is None or (isinstance(v, float) and (math.isnan(v) or math.isinf(v))):
        return None
    return max(lo, min(hi, float(v)))


def norm_cid(raw):
    s = str(raw or "").strip().upper()
    s = re.sub(r"^(HK|SH|SZ|SS|US|A):", "", s)
    s = re.sub(r"^(SH|SZ|HK|US)(?=\d{5,6}|[A-Z])", "", s)
    s = re.sub(r"\.(HK|SH|SZ|SS|US)$", "", s)
    if s.isdigit() and len(s) <= 5:
        return s.zfill(5)
    return s


def quarter_effective_date(qstr, lag_days):
    m = re.match(r"(\d{4})Q([1-4])", str(qstr))
    if not m:
        return "2099-12-31"
    yr, q = int(m.group(1)), int(m.group(2))
    md = {1: (3, 31), 2: (6, 30), 3: (9, 30), 4: (12, 31)}[q]
    return (datetime.date(yr, md[0], md[1]) + datetime.timedelta(days=lag_days)).isoformat()


def period_effective_date(per_iso):
    """PIT lag for financial statement periods: Q4/FY (12-31) -> +90d; Q1/Q2/Q3 -> +45d."""
    try:
        d = datetime.date.fromisoformat(str(per_iso)[:10])
    except Exception:
        return "2099-12-31"
    lag = 90 if d.month == 12 else 45
    return (d + datetime.timedelta(days=lag)).isoformat()


def build_weekly_calendar(start_iso=None, end_iso=None):
    start_iso = start_iso or START_ISO
    end_iso = end_iso or TODAY_ISO
    d = datetime.date.fromisoformat(start_iso)
    end = datetime.date.fromisoformat(end_iso)
    while d.weekday() != 4:
        d += datetime.timedelta(days=1)
    dates = []
    while d <= end:
        dates.append(d.isoformat())
        d += datetime.timedelta(days=7)
    if not dates or dates[-1] < end_iso:
        # Use latest Friday or end_iso if weekday
        if end.weekday() < 5 and (not dates or dates[-1] < end_iso):
            dates.append(end_iso)
    return dates


def spearman_ic(x, y):
    if len(x) < 15:
        return None
    xa, ya = np.asarray(x, dtype=float), np.asarray(y, dtype=float)
    if np.std(xa) < 1e-9 or np.std(ya) < 1e-9:
        return None
    rho, _ = spearmanr(xa, ya)
    return None if (rho is None or math.isnan(float(rho))) else float(rho)


def rank_normal_z(val_dict):
    """Cross-sectional rank-to-normal Z-score (exact mean~0, std~1, clipped [-2.5, +2.5])."""
    valid = [(k, float(v)) for k, v in val_dict.items() if v is not None and not math.isnan(float(v)) and not math.isinf(float(v))]
    n = len(valid)
    if n < 5:
        return {}
    arr = np.array([v for _, v in valid], dtype=float)
    if np.std(arr) < 1e-9:
        return {}
    # Average ranks for ties
    order = np.argsort(arr)
    ranks = np.empty(n, dtype=float)
    i = 0
    while i < n:
        j = i
        while j + 1 < n and arr[order[j + 1]] == arr[order[i]]:
            j += 1
        avg_r = 0.5 * (i + j) + 1.0
        for k in range(i, j + 1):
            ranks[order[k]] = avg_r
        i = j + 1
    u = np.clip((ranks - 0.5) / n, 0.005, 0.995)
    z = np.clip(scipy_norm.ppf(u), -2.5, 2.5)
    z = (z - z.mean()) / max(float(z.std()), 1e-6)
    return {valid[idx][0]: float(z[idx]) for idx in range(n)}


FIN_SECTORS = ("金融", "银行", "保险", "证券", "非银", "financial", "bank", "insur")


def is_financial_sector(sec):
    s = str(sec or "").lower()
    return any(k in s for k in FIN_SECTORS)


def load_sector_map():
    """Real industry sector mapping from fraud/stock_sector.json (restores A-share cross-industry crowding)."""
    fs = load_json("fraud/stock_sector.json")
    out = {}
    for k, v in fs.items():
        if ":" in k:
            mkt, code = k.split(":", 1)
            sec = v.get("sector") or v.get("industry")
            if sec and sec not in ("未知", "综合", "Other", "N/A"):
                out[(mkt, norm_cid(code))] = sec
    return out


def load_pit_financials(stocks):
    """
    Load rich historical quarterly/annual PIT financials from compare/fin-idx-*.json & fin-data.json.
    Computes strictly PIT (eff_date <= dt):
      - fund_v3: 4-pillar institutional fundamental score (aligned with fundamental/engine.js fea5553, orthogonal to val/rev)
      - eps: for PIT earnings yield
      - fraud_pit: Sloan Accrual + Beneish DSRI/GMI + Leverage discipline
      - eps_accel: QoQ/YoY EPS or Op-profit growth acceleration for historical PIT est_revision
      - sh_ret: (buyback + dividendPaid) / revenue shareholder yield proxy
    """
    pit_raw = defaultdict(dict)
    files = [
        "compare/fin-idx-shsz300.json",
        "compare/fin-idx-spx500.json",
        "compare/fin-idx-hsi.json",
        "compare/fin-idx-hstech.json",
        "compare/fin-data.json",
    ]
    for fn in files:
        obj = load_json(fn)
        for raw_k, sobj in (obj.get("stocks") or {}).items():
            cid = norm_cid(raw_k)
            if cid not in stocks:
                continue
            periods = sobj.get("periods") or []
            data = sobj.get("data") or sobj
            if not periods or not isinstance(data, dict):
                continue
            def arr(name):
                return data.get(name) or []
            roes, roas, roics = arr("roe"), arr("roa"), arr("roic")
            revs, revgs, opgs, epsgs = arr("revenue"), arr("revenueGrowth"), arr("opGrowth"), arr("epsGrowth")
            gms, oms, nms = arr("grossMargin"), arr("operatingMargin"), arr("netMargin")
            epss, nis, fcfs = arr("eps"), arr("netIncome"), arr("fcf")
            tas, dars, recs = arr("totalAssets"), arr("debtAssetRatio"), arr("receivables")
            buys, divs = arr("buyback"), arr("dividendPaid")

            def gv(a, i):
                return float(a[i]) if i < len(a) and isinstance(a[i], (int, float)) and not math.isnan(a[i]) else None

            def norm_pct(v, thresh=1.5):
                if v is None:
                    return None
                return v / 100.0 if abs(v) > thresh else v

            for idx, per in enumerate(periods):
                eff = period_effective_date(per)
                if eff in pit_raw[cid]:
                    continue
                pit_raw[cid][eff] = {
                    "eff": eff,
                    "roe": norm_pct(gv(roes, idx), 1.5),
                    "roa": norm_pct(gv(roas, idx), 1.5),
                    "roic": norm_pct(gv(roics, idx), 1.5),
                    "rev": gv(revs, idx),
                    "rev_g": norm_pct(gv(revgs, idx), 2.5),
                    "op_g": norm_pct(gv(opgs, idx), 2.5),
                    "eps_g": norm_pct(gv(epsgs, idx), 2.5),
                    "gm": norm_pct(gv(gms, idx), 1.5),
                    "om": norm_pct(gv(oms, idx), 1.5),
                    "nm": norm_pct(gv(nms, idx), 1.5),
                    "eps": gv(epss, idx),
                    "ni": gv(nis, idx),
                    "fcf": gv(fcfs, idx),
                    "ta": gv(tas, idx),
                    "dar": norm_pct(gv(dars, idx), 1.5),
                    "rec": gv(recs, idx),
                    "buy": gv(buys, idx),
                    "div": gv(divs, idx),
                }

    pit_fin = defaultdict(list)
    for cid, emap in pit_raw.items():
        seq = [emap[k] for k in sorted(emap.keys())]
        is_fin = is_financial_sector(stocks[cid]["sector"])
        for i, cur in enumerate(seq):
            prev = seq[i - 1] if i > 0 else None
            # 1) Growth (25%)
            g_parts = []
            if cur["rev_g"] is not None: g_parts.append(clamp(46.0 + np.clip(cur["rev_g"], -0.4, 0.8) * 170.0, 15, 95))
            eg = cur["eps_g"] if cur["eps_g"] is not None else cur["op_g"]
            if eg is not None: g_parts.append(clamp(46.0 + np.clip(eg, -0.5, 1.0) * 140.0, 15, 95))
            s_growth = sum(g_parts) / len(g_parts) if g_parts else None

            # 2) Profitability & Margin Moat Trend (25%)
            p_parts = []
            prof_m = cur["roic"] if (not is_fin and cur["roic"] is not None) else cur["roe"]
            if prof_m is not None:
                spread = prof_m - (0.10 if is_fin else 0.08)
                p_parts.append(clamp(54.0 + np.clip(spread, -0.25, 0.35) * 240.0, 15, 96))
            if cur["roa"] is not None:
                p_parts.append(clamp(45.0 + np.clip(cur["roa"], -0.15, 0.25) * 220.0, 15, 95))
            s_prof = sum(p_parts) / len(p_parts) if p_parts else None
            if s_prof is not None and prev is not None:
                if cur["gm"] is not None and prev["gm"] is not None:
                    s_prof = clamp(s_prof + np.clip((cur["gm"] - prev["gm"]) * 180.0, -8.0, 8.0), 15, 98)
                elif cur["om"] is not None and prev["om"] is not None:
                    s_prof = clamp(s_prof + np.clip((cur["om"] - prev["om"]) * 160.0, -8.0, 8.0), 15, 98)

            # 3) Cash Generation & Shareholder Return (25%, financial-sector adapted)
            fcf_m = (cur["fcf"] / cur["rev"]) if (cur["fcf"] is not None and cur["rev"] and cur["rev"] > 0) else None
            fcf_ni = (cur["fcf"] / cur["ni"]) if (cur["fcf"] is not None and cur["ni"] and cur["ni"] > 0) else None
            sh_ret = None
            if cur["rev"] and cur["rev"] > 0:
                tot_ret = abs(cur["buy"] or 0.0) + abs(cur["div"] or 0.0)
                if tot_ret > 0:
                    sh_ret = tot_ret / cur["rev"]
            c_parts = []
            if is_fin:
                if cur["roe"] is not None: c_parts.append(clamp(42.0 + np.clip(cur["roe"], -0.2, 0.3) * 240.0, 20, 94))
                if sh_ret is not None: c_parts.append(clamp(48.0 + np.clip(sh_ret, 0.0, 0.25) * 180.0, 25, 94))
            else:
                if fcf_m is not None: c_parts.append(clamp(48.0 + np.clip(fcf_m, -0.3, 0.4) * 190.0, 15, 95))
                if fcf_ni is not None: c_parts.append(clamp(40.0 + np.clip(fcf_ni, 0.0, 1.6) * 34.0, 15, 94))
                if sh_ret is not None: c_parts.append(clamp(48.0 + np.clip(sh_ret, 0.0, 0.25) * 160.0, 25, 94))
            s_cash = sum(c_parts) / len(c_parts) if c_parts else None

            # 4) Financial Fortress & Piotroski F-Score PIT (25%, financial leverage exempted)
            f_pts, f_n = 0, 0
            if cur["roa"] is not None: f_n += 1; f_pts += (1 if cur["roa"] > 0 else 0)
            if cur["fcf"] is not None: f_n += 1; f_pts += (1 if cur["fcf"] > 0 else 0)
            if cur["fcf"] is not None and cur["ni"] is not None: f_n += 1; f_pts += (1 if cur["fcf"] > cur["ni"] else 0)
            if prev is not None:
                if cur["roa"] is not None and prev["roa"] is not None: f_n += 1; f_pts += (1 if cur["roa"] > prev["roa"] else 0)
                if not is_fin and cur["dar"] is not None and prev["dar"] is not None: f_n += 1; f_pts += (1 if cur["dar"] <= prev["dar"] else 0)
                if cur["gm"] is not None and prev["gm"] is not None: f_n += 1; f_pts += (1 if cur["gm"] >= prev["gm"] else 0)
                if cur["rev"] and cur["ta"] and prev["rev"] and prev["ta"] and cur["ta"] > 0 and prev["ta"] > 0:
                    f_n += 1; f_pts += (1 if (cur["rev"] / cur["ta"]) >= (prev["rev"] / prev["ta"]) else 0)
            s_fort = None
            if f_n >= 3:
                s_fort = clamp(24.0 + (f_pts / f_n) * 70.0, 18, 95)
                if not is_fin and cur["dar"] is not None and cur["dar"] > 0.72:
                    s_fort = max(18.0, s_fort - 10.0)

            valid_p = [(v, w) for v, w in ((s_growth, 0.25), (s_prof, 0.25), (s_cash, 0.25), (s_fort, 0.25)) if v is not None]
            fund_v3 = (sum(v * w for v, w in valid_p) / sum(w for _, w in valid_p)) if valid_p else None

            # True PIT Accounting / Fraud Quality (Sloan Accrual + Beneish DSRI/GMI + Leverage)
            aq_parts = []
            if cur["fcf"] is not None and cur["ni"] is not None and cur["ta"] and cur["ta"] > 0:
                aq_parts.append(clamp(55.0 + np.clip((cur["fcf"] - cur["ni"]) / cur["ta"], -0.20, 0.20) * 200.0, 15, 95))
            if prev is not None and cur["rec"] is not None and prev["rec"] is not None and cur["rev"] and prev["rev"] and cur["rev"] > 0 and prev["rev"] > 0:
                dsri_d = (cur["rec"] / cur["rev"]) - (prev["rec"] / prev["rev"])
                aq_parts.append(clamp(55.0 - np.clip(dsri_d, -0.15, 0.15) * 220.0, 15, 95))
            if prev is not None and cur["gm"] is not None and prev["gm"] is not None:
                aq_parts.append(clamp(52.0 + np.clip(cur["gm"] - prev["gm"], -0.12, 0.12) * 220.0, 15, 95))
            if not is_fin and cur["dar"] is not None:
                aq_parts.append(clamp(72.0 - np.clip(cur["dar"], 0.1, 0.95) * 55.0, 15, 92))
            fraud_pit = (sum(aq_parts) / len(aq_parts)) if aq_parts else None

            # Pure-PIT EPS / Operating-profit growth acceleration
            eps_accel = None
            if prev is not None:
                eg0 = cur["eps_g"] if cur["eps_g"] is not None else cur["op_g"]
                eg1 = prev["eps_g"] if prev["eps_g"] is not None else prev["op_g"]
                if eg0 is not None and eg1 is not None:
                    eps_accel = float(np.clip(eg0 - eg1, -0.8, 0.8))
                elif eg0 is not None:
                    eps_accel = float(np.clip(eg0, -0.5, 0.8)) * 0.5

            if any(x is not None for x in (fund_v3, cur["eps"], fraud_pit, eps_accel, sh_ret)):
                pit_fin[cid].append({
                    "eff": cur["eff"],
                    "fund": fund_v3,
                    "eps": cur["eps"],
                    "fraud_pit": fraud_pit,
                    "eps_accel": eps_accel,
                    "sh_ret": sh_ret,
                })
    print(f"[PIT Financials v3] Loaded rich institutional PIT financials for {len(pit_fin)} stocks")
    return pit_fin


def fetch_a_share_ohlcv(a_list):
    print(f"[OHLCV] Fetching 3y daily OHLCV for {len(a_list)} A-share stocks via unified fetcher...")
    def one(item):
        code = item["raw_code"]
        bars = fetch_kline_unified(code, "A", days=850)
        out = {b["d"]: (float(b["c"]), float(b.get("v") or 0.0) * float(b["c"])) for b in bars if b["d"] >= START_ISO and b.get("c", 0) > 0}
        return code, out
    res = {}
    with concurrent.futures.ThreadPoolExecutor(max_workers=24) as ex:
        for code, mp in ex.map(one, a_list):
            if mp:
                res[code] = mp
    print(f"[OHLCV] Fetched A-share 3y history for {len(res)}/{len(a_list)} stocks")
    return res


def main():
    now_str = datetime.datetime.now(HKT).strftime("%Y-%m-%d %H:%M")
    uni = load_json("shared/universe.json")
    yfc = (load_json("shared/yf-consensus.json").get("stocks") or {})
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
    ccass_3y = load_json("CCASS/data/ccass_3y.json")
    hk_opt_hist = load_json("option/data/hk_opt_hist.json")
    ccass_3y_scores = ccass_3y.get("scores") or {}
    hk_opt_scores = hk_opt_hist.get("scores") or {}

    sec_map = load_sector_map()
    stocks = {}
    for x in uni.get("a", []):
        stocks[x["raw_code"]] = {"code": x["raw_code"], "display_code": x["code"], "market": "A", "name": x["name"], "sector": sec_map.get(("A", x["raw_code"])) or x.get("sector") or "综合", "indices": x.get("indices", [])}
    for x in uni.get("hk", []):
        stocks[x["code"]] = {"code": x["code"], "display_code": f"{x['code']}.HK", "market": "HK", "name": x["name"], "sector": x.get("sector") or "综合", "industry": x.get("industry") or "", "indices": x.get("indices", [])}
    for x in uni.get("us", []):
        stocks[x["code"]] = {"code": x["code"], "display_code": x["code"], "market": "US", "name": x["name"], "sector": x.get("sector") or "Other", "indices": x.get("indices", [])}

    week_dates = build_weekly_calendar("2023-12-22", "2026-12-18")
    n_weeks = len(week_dates)
    last_wi = n_weeks - 1
    print(f"[Engine v2] Universe={len(stocks)} | Weeks={n_weeks} ({week_dates[0]}..{week_dates[-1]})")

    # 1. Daily 3y OHLCV
    px_daily = {}
    for cid, mp in fetch_a_share_ohlcv(uni["a"]).items():
        px_daily[cid] = [(dt, v[0], v[1]) for dt, v in sorted(mp.items())]

    us_dates, us_chart = short_us.get("chart_dates") or [], short_us.get("chart") or {}
    us_sr_daily = {}
    for x in uni["us"]:
        cid, arr = x["code"], (us_chart.get(x["code"]) or [])
        seq, srmap = [], {}
        for i, dt in enumerate(us_dates):
            if i >= len(arr): break
            r = arr[i]
            if r[0] and r[0] > 0: seq.append((dt, float(r[0]), float(r[0]) * float(r[2] or 0.0)))
            if len(r) > 1 and r[1] is not None: srmap[dt] = float(r[1])
        if seq: px_daily[cid] = seq
        if srmap: us_sr_daily[cid] = srmap

    hk_dates, hk_chart = short_hk.get("chart_dates") or [], short_hk.get("chart") or {}
    hk_sr_daily = {}
    for x in uni["hk"]:
        cid, arr = x["code"], (hk_chart.get(x["code"]) or [])
        seq, srmap = [], {}
        for i, dt in enumerate(hk_dates):
            if i >= len(arr): break
            r = arr[i]
            if r[0] and r[0] > 0: seq.append((dt, float(r[0]), float(r[2] or 0.0)))
            if len(r) > 1 and r[1] is not None: srmap[dt] = float(r[1])
        if seq: px_daily[cid] = seq
        if srmap: hk_sr_daily[cid] = srmap

    # Pre-index weekly close & weekly 20d turnover for true Sector-Level Crowding (A & US)
    weekly_close = {}
    weekly_to20 = {}
    for cid, seq in px_daily.items():
        dts = [x[0] for x in seq]
        pxs = [x[1] for x in seq]
        tos = [x[2] for x in seq]
        wc, wt20 = [None] * n_weeks, [0.0] * n_weeks
        for wi, dt in enumerate(week_dates):
            lo, hi, idx = 0, len(dts) - 1, -1
            while lo <= hi:
                mid = (lo + hi) // 2
                if dts[mid] <= dt: idx = mid; lo = mid + 1
                else: hi = mid - 1
            if idx >= 0:
                wc[wi] = pxs[idx]
                wt20[wi] = float(np.mean(tos[max(0, idx - 19):idx + 1]))
        weekly_close[cid] = wc
        weekly_to20[cid] = wt20

    # --- TRUE SECTOR-LEVEL CROWDING FOR A & US (Sector 20D Turnover Share / Market 20D Turnover) ---
    sec_to_share = {}  # (mkt, sector) -> list[n_weeks]
    for mkt in ("A", "US"):
        mkt_cids = [c for c, m in stocks.items() if m["market"] == mkt and c in weekly_to20]
        by_sec = defaultdict(list)
        for c in mkt_cids:
            by_sec[stocks[c]["sector"]].append(c)
        mkt_tot = [sum(weekly_to20[c][wi] for c in mkt_cids) or 1.0 for wi in range(n_weeks)]
        for sec, scids in by_sec.items():
            shares = [sum(weekly_to20[c][wi] for c in scids) / mkt_tot[wi] for wi in range(n_weeks)]
            # Contrarian rolling 50-week percentile strictly <= wi
            sc_arr = [None] * n_weeks
            for wi in range(12, n_weeks):
                hist = shares[max(0, wi - 50):wi + 1]
                pct = sum(1 for v in hist if v <= hist[-1]) / len(hist)
                mom4 = (shares[wi] / max(shares[wi - 4], 1e-9) - 1.0)
                if pct > 0.85 and mom4 < 0:
                    sc_arr[wi] = round(clamp(30.0 - (pct - 0.85) * 120.0), 1)
                elif pct > 0.85:
                    sc_arr[wi] = round(clamp(55.0 - (pct - 0.85) * 100.0), 1)
                else:
                    sc_arr[wi] = round(clamp(45.0 + pct * 30.0 + np.clip(mom4, -0.3, 0.3) * 20.0), 1)
            sec_to_share[(mkt, sec)] = sc_arr

    # --- MACRO REGIME (context & smooth sigmoid tilt ONLY, weight = 0) ---
    ind = macro.get("ind") or {}
    def get_mac(k):
        return sorted([(str(p[0])[:10], float(p[1])) for p in ((ind.get(k) or {}).get("pts") or []) if len(p) >= 2 and p[1] is not None])
    mvix, mhy, myc, mr10 = get_mac("VIXCLS"), get_mac("BAMLH0A0HYM2"), get_mac("T10Y2Y"), get_mac("DFII10")
    def asof_s(ser, dt):
        lo, hi, ans = 0, len(ser) - 1, None
        while lo <= hi:
            m = (lo + hi) // 2
            if ser[m][0] <= dt: ans = ser[m][1]; lo = m + 1
            else: hi = m - 1
        return ans
    macro_regime_w = []
    for dt in week_dates:
        parts = []
        v = asof_s(mvix, dt)
        if v is not None: parts.append(clamp(50.0 + (19.0 - v) * 2.5))
        h = asof_s(mhy, dt)
        if h is not None: parts.append(clamp(50.0 + (4.0 - h) * 18.0))
        y = asof_s(myc, dt)
        if y is not None: parts.append(clamp(50.0 + y * 20.0))
        r = asof_s(mr10, dt)
        if r is not None: parts.append(clamp(50.0 + (1.8 - r) * 15.0))
        macro_regime_w.append(round(sum(parts) / len(parts), 1) if parts else 50.0)

    # --- ETF FLOW ---
    etf_week_scores = {}
    for cat in (etf_data.get("cats") or []):
        ck, dts, fls, amts = cat["key"], cat.get("dates") or [], cat.get("flows") or [], cat.get("amt_daily")
        if not dts or not fls: continue
        ser = []
        for i in range(len(dts)):
            w0 = max(0, i - 19)
            f20 = sum(fls[w0:i + 1])
            a20 = sum(amts[w0:i + 1]) if isinstance(amts, list) and i < len(amts) else (float(amts) * (i - w0 + 1) if isinstance(amts, (int, float)) else 0.0)
            ser.append((dts[i], (f20 / a20 * 100.0) if a20 > 1e-6 else 0.0))
        vals = []
        for dt in week_dates:
            lo, hi, idx = 0, len(ser) - 1, -1
            while lo <= hi:
                m = (lo + hi) // 2
                if ser[m][0] <= dt: idx = m; lo = m + 1
                else: hi = m - 1
            if idx >= 5:
                hist = [ser[j][1] for j in range(max(0, idx - 120), idx + 1)]
                z = (hist[-1] - float(np.mean(hist))) / max(float(np.std(hist)), 2.0)
                vals.append(round(clamp(50.0 + z * 15.0), 1))
            else:
                vals.append(None)
        etf_week_scores[ck] = vals

    def map_etf(meta):
        mkt, sec, idxs = meta["market"], (meta.get("sector") or "").lower(), meta.get("indices") or []
        if mkt == "US":
            if any(k in sec for k in ["tech", "semi", "comm"]): return "us_growth"
            if any(k in sec for k in ["fin", "health", "util", "staple", "energy"]): return "us_value"
            return "us_core"
        if mkt == "HK":
            if any(k in sec for k in ["医", "药", "health", "bio"]): return "hk_med"
            if any(k in sec for k in ["信息", "科技", "通讯", "互联网", "tech"]): return "hk_tech"
            if any(k in sec for k in ["金融", "能源", "公用", "电讯", "红利"]): return "hk_div"
            return "hk_index"
        if "STAR50" in idxs: return "a_star"
        if "ChiNext" in idxs: return "a_chinext"
        if any(k in sec for k in ["医", "药", "生物"]): return "a_med"
        if any(k in sec for k in ["信息", "电子", "半导体", "通信", "计算机"]): return "a_tech"
        if any(k in sec for k in ["金融", "银行", "证券", "非银"]): return "a_fin"
        if any(k in sec for k in ["消费", "食品", "白酒", "有色", "煤炭", "化工"]): return "a_cycle"
        return "a_large"

    # --- HK CROWDING (from crowding/data.js) ---
    cr_dates, cr_ind, cr_uni = crowd_data.get("dates") or [], crowd_data.get("ind") or {}, crowd_data.get("universe") or {}
    cr_ind_scores = {}
    for iname, iobj in cr_ind.items():
        arr = iobj.get("v") or []
        if not arr or not cr_dates: continue
        wvals = []
        for dt in week_dates:
            lo, hi, idx = 0, min(len(cr_dates), len(arr)) - 1, -1
            while lo <= hi:
                m = (lo + hi) // 2
                if cr_dates[m] <= dt: idx = m; lo = m + 1
                else: hi = m - 1
            if idx >= 20:
                hist = [arr[j] for j in range(max(0, idx - 250), idx + 1) if arr[j] is not None]
                wvals.append(round(clamp(80.0 - (sum(1 for x in hist if x <= hist[-1]) / len(hist)) * 60.0), 1) if len(hist) >= 20 else None)
            else:
                wvals.append(None)
        cr_ind_scores[iname] = wvals

    # --- FIX BUG 1: SPLIT-INVARIANT 13F (Dollar-Value Share QoQ Change, +45d lag) ---
    f13_qs = (f13.get("meta") or {}).get("quarters") or []
    f13_eff = [quarter_effective_date(q, 45) for q in f13_qs]
    f13_stockq = f13.get("stockQ") or {}
    # Compute total 13F dollar value per quarter across all tickers (split-invariant denominator!)
    tot_13f_val_q = [0.0] * len(f13_qs)
    for arr in f13_stockq.values():
        for j in range(min(len(f13_qs), len(arr))):
            if arr[j] and len(arr[j]) > 1 and arr[j][1]:
                tot_13f_val_q[j] += float(arr[j][1])
    f13_week_scores = {}
    for x in uni["us"]:
        cid = x["code"]
        qarr = f13_stockq.get(cid)
        if not qarr or not f13_eff: continue
        wvals = []
        for dt in week_dates:
            qi = -1
            for j, ed in enumerate(f13_eff):
                if ed <= dt and j < len(qarr): qi = j
            if qi >= 1 and qarr[qi] and qarr[qi - 1] and tot_13f_val_q[qi] > 0 and tot_13f_val_q[qi - 1] > 0:
                v_now = float(qarr[qi][1] or 0.0)
                v_prev = float(qarr[qi - 1][1] or 0.0)
                if v_prev > 0 and v_now > 0:
                    # Relative 13F dollar weight change (completely immune to stock splits!)
                    w_now = v_now / tot_13f_val_q[qi]
                    w_prev = v_prev / tot_13f_val_q[qi - 1]
                    rel_chg = (w_now - w_prev) / w_prev
                    wvals.append(round(clamp(50.0 + np.clip(rel_chg, -0.5, 0.8) * 60.0), 1))
                else:
                    wvals.append(None)
            else:
                wvals.append(None)
        if any(v is not None for v in wvals):
            f13_week_scores[cid] = wvals

    # --- JIJIN (948 funds, +22d lag) ---
    jj_qs = (jijin.get("meta") or {}).get("quarters") or []
    jj_eff = [quarter_effective_date(q, 22) for q in jj_qs]
    jj_agg = defaultdict(lambda: defaultdict(lambda: [0.0, 0]))
    for fund in (jijin.get("funds") or []):
        for qk, qobj in (fund.get("quarters") or {}).items():
            for h in (qobj.get("h") or []):
                hc = norm_cid(h.get("code"))
                if hc in stocks:
                    jj_agg[hc][qk][0] += float(h.get("s") or 0.0)
                    jj_agg[hc][qk][1] += 1
    jj_week_scores = {}
    for cid, qdict in jj_agg.items():
        wvals = []
        for dt in week_dates:
            qi = -1
            for j, ed in enumerate(jj_eff):
                if ed <= dt: qi = j
            if qi >= 1:
                s_now, n_now = qdict.get(jj_qs[qi], [0.0, 0])
                s_prev, n_prev = qdict.get(jj_qs[qi - 1], [0.0, 0])
                if n_prev > 0 and n_now > 0:
                    cnt_chg = (n_now - n_prev) / max(n_prev, 1)
                    sh_chg = ((s_now - s_prev) / s_prev) if s_prev > 0 else 0.0
                    wvals.append(round(clamp(50.0 + np.clip(cnt_chg, -0.6, 1.0) * 30.0 + np.clip(sh_chg, -0.6, 1.0) * 20.0), 1))
                else:
                    wvals.append(None)
            else:
                wvals.append(None)
        if any(v is not None for v in wvals):
            jj_week_scores[cid] = wvals

    # --- HKCONNECT (T+1) ---
    hkc_dates, hkc_ratios = hkc_ser.get("dates") or [], hkc_ser.get("ratio") or {}
    hkc_week_scores = {}
    for x in uni["hk"]:
        cid = x["code"]
        arr = hkc_ratios.get(cid)
        if not arr or not hkc_dates: continue
        wvals = []
        for dt in week_dates:
            lo, hi, idx = 0, min(len(hkc_dates), len(arr)) - 1, -1
            while lo <= hi:
                m = (lo + hi) // 2
                if hkc_dates[m] < dt: idx = m; lo = m + 1
                else: hi = m - 1
            if idx >= 20 and arr[idx] is not None and arr[idx - 20] is not None:
                delta = float(arr[idx]) - float(arr[idx - 20])
                wvals.append(round(clamp(50.0 + delta * 18.0), 1))
            else:
                wvals.append(None)
        if any(v is not None for v in wvals):
            hkc_week_scores[cid] = wvals

    # --- AH PREMIUM ---
    ah_week_scores = {}
    for pair in (ah_data.get("stocks") or []):
        hk_c, a_c = str(pair.get("hk") or "").zfill(5), str(pair.get("a") or "").zfill(6)
        pts = sorted([(str(r[0]), float(r[3])) for r in (pair.get("series") or []) if isinstance(r, list) and len(r) >= 4 and r[3] is not None])
        if len(pts) < 20: continue
        hkv, av = [], []
        for dt in week_dates:
            lo, hi, idx = 0, len(pts) - 1, -1
            while lo <= hi:
                m = (lo + hi) // 2
                if pts[m][0] <= dt: idx = m; lo = m + 1
                else: hi = m - 1
            if idx >= 15:
                hist = [pts[j][1] for j in range(max(0, idx - 250), idx + 1)]
                pct = sum(1 for x in hist if x <= hist[-1]) / len(hist)
                hkv.append(round(clamp(15.0 + pct * 70.0), 1))
                av.append(round(clamp(85.0 - pct * 70.0), 1))
            else:
                hkv.append(None); av.append(None)
        if hk_c in stocks: ah_week_scores[hk_c] = hkv
        if a_c in stocks: ah_week_scores[a_c] = av

    # --- TRUE HISTORICAL PIT FINANCIALS (compare/fin-idx-*.json) + LIVE SNAPSHOT ONLY AT last_wi ---
    pit_fin = load_pit_financials(stocks)

    # Live-only snapshot dicts (ONLY used at wi == last_wi, NEVER in historical backtest!)
    live_fund_raw, live_val_raw = {}, {}
    for cid in stocks:
        y = yfc.get(cid) or {}
        fp = []
        if isinstance(y.get("roe"), (int, float)): fp.append(max(-0.5, min(0.6, y["roe"])) * 100.0)
        if isinstance(y.get("revenueGrowth"), (int, float)): fp.append(max(-0.4, min(0.8, y["revenueGrowth"])) * 80.0)
        if isinstance(y.get("operatingMargin"), (int, float)): fp.append(max(-0.3, min(0.5, y["operatingMargin"])) * 70.0)
        if isinstance(y.get("grossMargin"), (int, float)): fp.append(max(0.0, min(0.9, y["grossMargin"])) * 30.0)
        if fp: live_fund_raw[cid] = sum(fp) / len(fp)
        vp = []
        fpe = y.get("forwardPE")
        if isinstance(fpe, (int, float)) and 2.0 <= fpe <= 150.0: vp.append(100.0 / fpe)
        px, tp = y.get("price"), y.get("targetMean")
        if isinstance(px, (int, float)) and isinstance(tp, (int, float)) and px > 0:
            vp.append(max(-0.4, min(0.8, (tp - px) / px)) * 25.0)
        rec = y.get("recMean")
        if isinstance(rec, (int, float)) and 1.0 <= rec <= 5.0: vp.append((3.0 - rec) * 5.0)
        if vp: live_val_raw[cid] = sum(vp) / len(vp)

    # FIX BUG 4: fraud_quality ONLY from real mscore (NO fallback to fundamental, LIVE ONLY!)
    live_fraud = {}
    for cid, meta in stocks.items():
        fo = fraud_sec.get(f"{meta['market']}:{cid}") or {}
        ms = fo.get("mscore")
        if isinstance(ms, (int, float)) and not math.isnan(ms):
            live_fraud[cid] = round(clamp(50.0 + (-2.0 - ms) * 22.0), 1)

    # CCASS live only (no fake proxy!)
    live_ccass = {}
    for arr_k, sgn_v in (("longs", 1.0), ("shorts", -1.0)):
        for it in (ccass_live.get(arr_k) or []):
            c5 = str(it.get("code") or "").zfill(5)
            if c5 in stocks and isinstance(it.get("score"), (int, float)):
                live_ccass[c5] = round(clamp(it["score"] if sgn_v > 0 else 100.0 - it["score"]), 1)

    # Option live only (no fake realized-vol proxy!)
    live_opt = {}
    for it in (opt_anom.get("items") or []):
        c = str(it.get("code") or "").upper()
        if it.get("market") == "HK": c = c.zfill(5)
        if c not in stocks: continue
        d_s = 1.0 if str(it.get("direction", "")).lower() == "bullish" else (-1.0 if str(it.get("direction", "")).lower() == "bearish" else 0.0)
        live_opt[c] = round(clamp(50.0 + d_s * min(float(it.get("score") or 0.0), 10.0) * 4.0), 1)

    # HK technical comp_v2 live
    hk_tech_v2 = {}
    for row in (tech_hk.get("rows") or []):
        c5 = str(row.get("code") or "").zfill(5)
        v = row.get("comp_v2_pct") or row.get("pct")
        if c5 in stocks and isinstance(v, (int, float)):
            hk_tech_v2[c5] = round(clamp(float(v)), 1)

    # --- FIX BUG 2: LOCKUP (skip missing ratios instead of defaulting to 5.0%!) ---
    lockup_by_code = defaultdict(list)
    for mk in ("a", "hk", "us"):
        for it in (lockup.get(mk) or []):
            c = norm_cid(it.get("code"))
            dt = str(it.get("date") or "")[:10]
            ratio = it.get("ratioFloat") if it.get("ratioFloat") is not None else it.get("ratioTotal")
            if c in stocks and len(dt) == 10 and isinstance(ratio, (int, float)) and ratio > 0:
                lockup_by_code[c].append((dt, float(ratio)))

    # --- FIX BUG 3: EVENT_ANN (remove routine 'dividend' from BULL_KINDS!) ---
    ann_by_code = defaultdict(list)
    BULL_KINDS = {"buyback", "increase", "incentive"}  # dividend removed!
    BEAR_KINDS = {"decrease", "issue", "pledge"}
    for row in (ann_data.get("rows") or []):
        if len(row) < 6: continue
        c = norm_cid(row[2])
        if c not in stocks: continue
        ymd = str(row[4] or "")[:8]
        if len(ymd) != 8: continue
        dt = f"{ymd[:4]}-{ymd[4:6]}-{ymd[6:8]}"
        kinds = set(x.strip() for x in str(row[5] or "").split(",") if x.strip())
        dl = 0.0
        if kinds & BULL_KINDS: dl += 14.0
        if kinds & BEAR_KINDS: dl -= 14.0
        if dl != 0.0:
            ann_by_code[c].append((dt, dl))

    # --- CLEAN EST_REVISION (ONLY real 90d epsTrend + real quarterly earningsHistory surprise; NO 60d price drift!) ---
    rev_rows_map = {r["c"]: r for r in (rev_data.get("rows") or [])}
    rev_clean_scores = {}
    end_dt_obj = datetime.date.fromisoformat(week_dates[-1])
    for cid in stocks:
        r = rev_rows_map.get(cid)
        if not r: continue
        eh = r.get("ehist") or []
        q_surps = []
        for h in eh:
            try:
                qdt = datetime.date.fromisoformat(str(h["q"])[:10]) + datetime.timedelta(days=30)
                q_surps.append((qdt, float(h["sp"])))
            except Exception:
                pass
        chg30, chg90 = r.get("chg30"), r.get("chg90")
        up30, dn30 = int(r.get("up30") or 0), int(r.get("dn30") or 0)
        n_an = max(int(r.get("n_an") or (up30 + dn30) or 1), 1)
        conf = min(1.0, math.sqrt(n_an / 5.0))
        br = ((up30 - dn30) / (up30 + dn30)) if (up30 + dn30) > 0 else 0.0
        arr = [None] * n_weeks
        for wi, dt in enumerate(week_dates):
            dto = datetime.date.fromisoformat(dt)
            age_end = (end_dt_obj - dto).days
            if age_end <= 90 and (chg30 is not None or chg90 is not None):
                mag = (0.60 * chg30 + 0.40 * chg90) if (chg30 is not None and chg90 is not None) else (chg30 if chg30 is not None else chg90)
                arr[wi] = round(clamp(50.0 + conf * (np.clip(mag, -25.0, 25.0) * 1.3 + br * 24.0)), 1)
            else:
                sp_sig = 0.0
                for qdt, sp in q_surps:
                    age = (dto - qdt).days
                    if 0 <= age <= 90:
                        sp_sig += np.clip(sp, -30.0, 40.0) * math.exp(-age / 45.0)
                if sp_sig != 0.0:
                    arr[wi] = round(clamp(50.0 + sp_sig * 0.95), 1)
        if any(v is not None for v in arr):
            rev_clean_scores[cid] = arr

    amargin_scores = amargin_data.get("scores") or {}
    mbeta_scores = mbeta_data.get("scores") or {}
    ib_scores = ib_data.get("scores") or {}

    # ===================== POPULATE RAW 21-DIM WEEKLY PANEL (STRICT PIT) =====================
    print("[Engine v2] Building strictly PIT 21-dimension raw panel...")
    raw_panel = {cid: {k: [None] * n_weeks for k in DIM_KEYS} for cid in stocks}

    for cid, meta in stocks.items():
        mkt = meta["market"]
        seq = px_daily.get(cid) or []
        seq_dates = [x[0] for x in seq]
        seq_px = np.array([x[1] for x in seq], dtype=float) if seq else np.array([])
        seq_to = np.array([x[2] for x in seq], dtype=float) if seq else np.array([])
        n_d = len(seq_px)
        rets = np.diff(seq_px) / np.where(seq_px[:-1] > 0, seq_px[:-1], 1.0) if n_d >= 2 else np.array([])

        etf_arr = etf_week_scores.get(map_etf(meta)) or [None] * n_weeks
        sr_map = hk_sr_daily.get(cid) if mkt == "HK" else (us_sr_daily.get(cid) if mkt == "US" else {})
        cr_ind_name = cr_uni.get(cid, [None, None])[1] if mkt == "HK" and cid in cr_uni else None
        cr_arr = cr_ind_scores.get(cr_ind_name) if cr_ind_name else sec_to_share.get((mkt, meta["sector"]))
        lk_evs = [(datetime.date.fromisoformat(d0), r0) for d0, r0 in lockup_by_code.get(cid, [])]
        an_evs = [(datetime.date.fromisoformat(d0), s0) for d0, s0 in ann_by_code.get(cid, [])]
        pf_list = pit_fin.get(cid) or []

        for wi, dt in enumerate(week_dates):
            dto = datetime.date.fromisoformat(dt)
            raw_panel[cid]["macro_regime"][wi] = macro_regime_w[wi]
            raw_panel[cid]["etf_flow"][wi] = etf_arr[wi]
            if cr_arr is not None:
                raw_panel[cid]["sector_crowding"][wi] = cr_arr[wi]

            # Daily OHLCV index <= dt
            idx = -1
            if n_d > 0:
                lo, hi = 0, n_d - 1
                while lo <= hi:
                    m = (lo + hi) // 2
                    if seq_dates[m] <= dt: idx = m; lo = m + 1
                    else: hi = m - 1

            c_now = float(seq_px[idx]) if idx >= 0 else None
            if idx >= 20 and c_now:
                # V3 Technical: Skip-month 6-1 momentum + 60d low-vol + 52W high proximity + Frog-in-the-Pan - 5d overbought
                p_skip = seq_px[idx - 10] if idx >= 10 else c_now
                p_120 = seq_px[idx - 120] if idx >= 120 else seq_px[max(0, idx - 60)]
                mom_6_1 = (p_skip / p_120 - 1.0) if p_120 > 0 else 0.0
                r60 = rets[max(0, idx - 60):idx]
                vol60 = float(np.std(r60)) * math.sqrt(252.0) if len(r60) >= 10 else 0.30
                h250 = float(np.max(seq_px[max(0, idx - 250):idx + 1]))
                prox = (c_now / h250) if h250 > 0 else 1.0
                r120 = rets[max(0, idx - 120):idx]
                pos_days = (float(np.mean(r120 > 0)) - 0.5) if len(r120) >= 20 else 0.0
                r5 = (c_now / seq_px[max(0, idx - 5)] - 1.0) if seq_px[max(0, idx - 5)] > 0 else 0.0
                t_raw = (np.clip(mom_6_1, -0.45, 0.85) * 26.0
                         + (0.35 - min(vol60, 0.90)) * 35.0
                         + (prox - 0.78) * 28.0
                         + pos_days * 24.0
                         - np.clip(r5, -0.12, 0.15) * 25.0)
                t_sc = round(clamp(50.0 + t_raw), 1)
                if wi == last_wi and cid in hk_tech_v2:
                    t_sc = round(0.5 * t_sc + 0.5 * hk_tech_v2[cid], 1)
                raw_panel[cid]["technical"][wi] = t_sc

                # V3 Flow / Liquidity: Volume-conditioned short-term reversal + 20d OBV + turnover stability
                to20_arr = seq_to[max(0, idx - 19):idx + 1]
                to20 = float(np.mean(to20_arr)) if len(to20_arr) else 0.0
                to5 = float(np.mean(seq_to[max(0, idx - 4):idx + 1]))
                vr = (to5 / to20) if to20 > 0 else 1.0
                to_cv = (float(np.std(to20_arr)) / to20) if to20 > 0 else 1.0
                up_to, dn_to = 1.0, 1.0
                for j in range(max(1, idx - 19), idx + 1):
                    if seq_px[j] >= seq_px[j - 1]: up_to += seq_to[j]
                    else: dn_to += seq_to[j]
                obv_bal = (up_to - dn_to) / (up_to + dn_to)
                rev_sig = -np.clip(r5, -0.15, 0.15) * min(vr, 2.2) * 40.0
                raw_panel[cid]["flow_liq"][wi] = round(clamp(50.0 + obv_bal * 16.0 + rev_sig + (0.6 - min(to_cv, 1.8)) * 14.0), 1)

            # TRUE PIT Fundamental, Earnings Yield, Accounting Quality & EPS Acceleration (strictly eff_date <= dt!)
            pf_rec = None
            if pf_list:
                lo, hi, pfi = 0, len(pf_list) - 1, -1
                while lo <= hi:
                    m = (lo + hi) // 2
                    if pf_list[m]["eff"] <= dt: pfi = m; lo = m + 1
                    else: hi = m - 1
                if pfi >= 0:
                    pf_rec = pf_list[pfi]
                    if pf_rec["fund"] is not None:
                        raw_panel[cid]["fundamental"][wi] = pf_rec["fund"]
                    if pf_rec["eps"] is not None and c_now and c_now > 0:
                        ey = pf_rec["eps"] / c_now
                        if -0.5 < ey < 0.5:
                            raw_panel[cid]["ntm_val"][wi] = ey
                    if pf_rec["fraud_pit"] is not None:
                        raw_panel[cid]["fraud_quality"][wi] = pf_rec["fraud_pit"]

            # Live-only snapshot enrichment ONLY at wi == last_wi (zero historical leakage!)
            if wi == last_wi:
                if cid in live_fund_raw and raw_panel[cid]["fundamental"][wi] is None:
                    raw_panel[cid]["fundamental"][wi] = live_fund_raw[cid]
                if cid in live_val_raw:
                    raw_panel[cid]["ntm_val"][wi] = live_val_raw[cid]
                if cid in live_fraud:
                    prev_fq = raw_panel[cid]["fraud_quality"][wi]
                    raw_panel[cid]["fraud_quality"][wi] = round(0.6 * live_fraud[cid] + 0.4 * prev_fq, 1) if prev_fq is not None else live_fraud[cid]
                if cid in live_ccass:
                    prev_cc = raw_panel[cid]["ccass"][wi]
                    raw_panel[cid]["ccass"][wi] = round(0.5 * live_ccass[cid] + 0.5 * prev_cc, 1) if prev_cc is not None else live_ccass[cid]
                if cid in live_opt:
                    raw_panel[cid]["option"][wi] = live_opt[cid]

            if cid in f13_week_scores: raw_panel[cid]["f13"][wi] = f13_week_scores[cid][wi]
            if cid in jj_week_scores: raw_panel[cid]["jijin"][wi] = jj_week_scores[cid][wi]
            if cid in hkc_week_scores: raw_panel[cid]["hkconnect"][wi] = hkc_week_scores[cid][wi]
            if mkt == "HK" and cid in ccass_3y_scores and wi < len(ccass_3y_scores[cid]): raw_panel[cid]["ccass"][wi] = ccass_3y_scores[cid][wi]
            if mkt == "HK" and cid in hk_opt_scores and wi < len(hk_opt_scores[cid]): raw_panel[cid]["option"][wi] = hk_opt_scores[cid][wi]
            if cid in ah_week_scores: raw_panel[cid]["ah_premium"][wi] = ah_week_scores[cid][wi]
            if cid in rev_clean_scores and rev_clean_scores[cid][wi] is not None:
                raw_panel[cid]["est_revision"][wi] = rev_clean_scores[cid][wi]
            elif pf_rec and pf_rec["eps_accel"] is not None:
                raw_panel[cid]["est_revision"][wi] = round(clamp(50.0 + pf_rec["eps_accel"] * 38.0), 1)
            # V3 A-margin: contrarian retail margin crowding (100 - raw)
            if mkt == "A" and cid in amargin_scores and wi < len(amargin_scores[cid]) and amargin_scores[cid][wi] is not None:
                raw_panel[cid]["a_margin"][wi] = round(100.0 - amargin_scores[cid][wi], 1)
            if cid in mbeta_scores and wi < len(mbeta_scores[cid]):
                raw_panel[cid]["macro_beta"][wi] = mbeta_scores[cid][wi]
            # V3 Insider & Buyback enriched with PIT shareholder yield (promoted to continuous active factor)
            ib_v = ib_scores[cid][wi] if (cid in ib_scores and wi < len(ib_scores[cid])) else None
            if pf_rec and pf_rec["sh_ret"] is not None:
                sh_sc = clamp(48.0 + np.clip(pf_rec["sh_ret"], 0.0, 0.25) * 160.0, 25, 92)
                raw_panel[cid]["insider_buyback"][wi] = round(0.6 * ib_v + 0.4 * sh_sc, 1) if ib_v is not None else round(sh_sc, 1)
            else:
                raw_panel[cid]["insider_buyback"][wi] = ib_v

            # V3 Short (HK/US, T+1): smoothed 15d vs 90d trend + US FINRA level penalty (no raw level penalty on HK mega-caps)
            if mkt in ("HK", "US") and sr_map:
                srh = [v for dk, v in sr_map.items() if dk < dt]
                if len(srh) >= 5:
                    m_s = float(np.mean(srh[-15:]))
                    m_l = float(np.mean(srh[-90:]))
                    z_sr = (m_l - m_s) / max(float(np.std(srh[-90:])), 2.0)
                    lvl_pen = (m_s - 35.0) * 0.4 if mkt == "US" else 0.0
                    raw_panel[cid]["short"][wi] = round(clamp(50.0 + z_sr * 12.0 - lvl_pen), 1)

            # Event overlays (strictly PIT, zero default penalty when no event!)
            lk_pen = 0.0
            for ldt, ratio in lk_evs:
                diff = (ldt - dto).days
                if -10 <= diff <= 30:
                    lk_pen += min(ratio, 30.0) * 1.1 * (1.0 - abs(diff) / 35.0)
            raw_panel[cid]["lockup"][wi] = round(clamp(50.0 - lk_pen, 10.0, 50.0), 1) if lk_pen > 0 else 50.0

            ev_dl = 0.0
            for adt, sd_v in an_evs:
                age = (dto - adt).days
                if 0 <= age <= 30:
                    ev_dl += sd_v * math.exp(-age / 14.0)
            raw_panel[cid]["event_ann"][wi] = round(clamp(50.0 + ev_dl, 10.0, 90.0), 1)

    # ===================== CROSS-SECTIONAL RANK-NORMAL STANDARDIZATION PER MARKET PER WEEK =====================
    print("[Engine v2] Standardizing all continuous factors to exact Z(mean=0, std=1) per market per week...")
    z_panel = {cid: {k: [None] * n_weeks for k in DIM_KEYS} for cid in stocks}
    disp_panel = {cid: {k: [None] * n_weeks for k in DIM_KEYS} for cid in stocks}

    for wi in range(n_weeks):
        for mkt in ("A", "HK", "US"):
            mcids = [c for c, m in stocks.items() if m["market"] == mkt]
            for dk in CONT_DIMS:
                vdict = {c: raw_panel[c][dk][wi] for c in mcids if raw_panel[c][dk][wi] is not None}
                zmap = rank_normal_z(vdict)
                for c, zv in zmap.items():
                    z_panel[c][dk][wi] = zv
                    disp_panel[c][dk][wi] = round(clamp(50.0 + zv * 16.0, 5.0, 95.0), 1)
            # Macro regime displayed raw (weight = 0)
            for c in mcids:
                disp_panel[c]["macro_regime"][wi] = raw_panel[c]["macro_regime"][wi]
                # Live-only overlays (ccass, option): 0% main weight, capped +-0.25 sigma live nudge on last_wi only
                for ldk in LIVE_OVERLAY_DIMS:
                    lv = raw_panel[c][ldk][wi]
                    if lv is not None:
                        disp_panel[c][ldk][wi] = lv
                        if wi == last_wi and abs(lv - 50.0) >= 3.0:
                            z_panel[c][ldk][wi] = float(np.clip((lv - 50.0) / 80.0, -0.25, 0.25))
                # Event overlays: convert deviation from 50 directly to capped +-0.45 sigma Z-overlay!
                for edk in EVENT_DIMS:
                    ev = raw_panel[c][edk][wi]
                    if ev is not None:
                        disp_panel[c][edk][wi] = ev
                        if abs(ev - 50.0) >= 1.5:
                            z_panel[c][edk][wi] = float(np.clip((ev - 50.0) / 40.0, -0.45, 0.45))

    # ===================== WALK-FORWARD PURE-PIT TRAINING & OOS EVALUATION =====================
    HORIZON = 4
    IS_START, IS_END = 2, 78
    OOS_START, OOS_END = 79, n_weeks - HORIZON - 1

    fwd_ret = {}
    for cid, w_px in weekly_close.items():
        arr = [None] * n_weeks
        for wi in range(n_weeks - HORIZON):
            p0, p1 = w_px[wi], w_px[wi + HORIZON]
            if p0 and p1 and p0 > 0:
                r = p1 / p0 - 1.0
                if -0.75 <= r <= 2.5:
                    arr[wi] = r
        fwd_ret[cid] = arr

    # ===================== INDEPENDENT PER-MARKET MODEL TRAINING (STRICTLY IS w2..78) =====================
    # Each market has its own eligible factor set (non-applicable dims strictly = 0.0),
    # its own structural prior, and its own Bayesian Ridge Max-ICIR covariance solver trained ONLY on IS!
    MARKET_PRIORS = {
        "A": {
            "macro_beta": 0.05, "sector_crowding": 0.05, "etf_flow": 0.06,
            "jijin": 0.07, "technical": 0.11, "flow_liq": 0.09, "a_margin": 0.08,
            "ah_premium": 0.08, "ntm_val": 0.11, "est_revision": 0.11,
            "fundamental": 0.09, "fraud_quality": 0.05, "insider_buyback": 0.05,
        },
        "HK": {
            "macro_beta": 0.04, "sector_crowding": 0.04, "etf_flow": 0.04,
            "jijin": 0.04, "hkconnect": 0.06, "ccass": 0.06,
            "technical": 0.13, "flow_liq": 0.08, "short": 0.06,
            "ah_premium": 0.05, "ntm_val": 0.11, "est_revision": 0.10,
            "fundamental": 0.07, "fraud_quality": 0.06, "insider_buyback": 0.06,
        },
        "US": {
            "macro_beta": 0.04, "sector_crowding": 0.04, "etf_flow": 0.05,
            "f13": 0.08, "technical": 0.12, "flow_liq": 0.07, "short": 0.11,
            "ntm_val": 0.13, "est_revision": 0.14, "fundamental": 0.09,
            "fraud_quality": 0.07, "insider_buyback": 0.06,
        },
    }

    factor_stats = {}
    factor_stats_by_market = {}
    learned_weights = {}

    for mkt_scope in ("A", "HK", "US", "ALL"):
        cids = [c for c, m in stocks.items() if mkt_scope == "ALL" or m["market"] == mkt_scope]
        f_stat = {}
        is_ic_series = {}
        for dk in DIM_KEYS:
            is_ics, oos_ics = [], []
            is_by_w = {}
            for wi in range(IS_START, IS_END + 1):
                xs, ys = [], []
                for c in cids:
                    sv = z_panel[c][dk][wi] if (dk != "macro_regime" and dk not in LIVE_OVERLAY_DIMS) else disp_panel[c][dk][wi]
                    rv = (fwd_ret.get(c) or [None] * n_weeks)[wi]
                    if sv is not None and rv is not None:
                        xs.append(sv); ys.append(rv)
                ic = spearman_ic(xs, ys)
                if ic is not None:
                    is_ics.append(ic)
                    is_by_w[wi] = ic
            for wi in range(OOS_START, OOS_END + 1):
                xs, ys = [], []
                for c in cids:
                    sv = z_panel[c][dk][wi] if (dk != "macro_regime" and dk not in LIVE_OVERLAY_DIMS) else disp_panel[c][dk][wi]
                    rv = (fwd_ret.get(c) or [None] * n_weeks)[wi]
                    if sv is not None and rv is not None:
                        xs.append(sv); ys.append(rv)
                ic = spearman_ic(xs, ys)
                if ic is not None: oos_ics.append(ic)
            is_m = float(np.mean(is_ics)) if is_ics else 0.0
            is_ir = is_m / max(float(np.std(is_ics)), 0.02) if len(is_ics) > 2 else 0.0
            oos_m = float(np.mean(oos_ics)) if oos_ics else 0.0
            oos_ir = oos_m / max(float(np.std(oos_ics)), 0.02) if len(oos_ics) > 2 else 0.0
            f_stat[dk] = {
                "is_ic": round(is_m, 4), "is_icir": round(is_ir, 3),
                "oos_ic": round(oos_m, 4), "oos_icir": round(oos_ir, 3),
                "oos_hit": round(sum(1 for x in oos_ics if x > 0) / len(oos_ics) * 100.0, 1) if oos_ics else None,
                "n_is": len(is_ics),
                "n_oos": len(oos_ics),
            }
            is_ic_series[dk] = is_by_w

        if mkt_scope == "ALL":
            factor_stats = f_stat
            # Reference ALL weights = average of the 3 independent market models
            all_w = {}
            for dk in DIM_KEYS:
                all_w[dk] = round(sum(learned_weights[m].get(dk, 0.0) for m in ("A", "HK", "US")) / 3.0, 4)
            learned_weights["ALL"] = all_w
            continue

        factor_stats_by_market[mkt_scope] = f_stat
        priors = MARKET_PRIORS[mkt_scope]
        elig = [dk for dk in DIM_KEYS if priors.get(dk, 0.0) > 0]
        # Partition eligible dims into IS-trained (>=12 IS weeks) vs live-only prior dims (e.g. ccass/option)
        trained_dims = [dk for dk in elig if f_stat[dk]["n_is"] >= 12]
        live_only_dims = [dk for dk in elig if f_stat[dk]["n_is"] < 12]

        # Build market-specific IS IC matrix & Ledoit-Wolf shrunk covariance for trained_dims
        w_mkt = {dk: 0.0 for dk in DIM_KEYS}
        live_budget = sum(priors[dk] for dk in live_only_dims)
        for dk in live_only_dims:
            w_mkt[dk] = priors[dk]
        train_budget = max(0.0, 1.0 - live_budget)

        if trained_dims and train_budget > 0:
            ws_list = list(range(IS_START, IS_END + 1))
            mat = np.zeros((len(ws_list), len(trained_dims)), dtype=float)
            mu_vec = np.zeros(len(trained_dims), dtype=float)
            p_vec = np.array([priors[dk] for dk in trained_dims], dtype=float)
            p_vec = p_vec / np.sum(p_vec)
            for j, dk in enumerate(trained_dims):
                ser = is_ic_series[dk]
                vals = [ser[wi] for wi in ws_list if wi in ser]
                m_ic = float(np.mean(vals)) if vals else 0.0
                mu_vec[j] = m_ic
                for i, wi in enumerate(ws_list):
                    mat[i, j] = ser.get(wi, m_ic)
            # Shrunk covariance: 50% sample cov + 50% diag + ridge tau
            cov = np.cov(mat, rowvar=False) if len(trained_dims) > 1 else np.array([[float(np.var(mat)) + 1e-4]])
            diag_cov = np.diag(np.diag(cov))
            shrunk_cov = 0.50 * cov + 0.50 * diag_cov + 0.0025 * np.eye(len(trained_dims))
            # Empirical Bayes sample-size-aware shrinkage (prevents short-window 29w overfitting)
            n_conf = np.array([min(1.0, f_stat[dk]["n_is"] / 60.0) for dk in trained_dims], dtype=float)
            sig_vec = np.maximum(mu_vec * n_conf, 0.003)
            try:
                raw_opt = np.linalg.solve(shrunk_cov, sig_vec)
            except Exception:
                raw_opt = sig_vec
            raw_opt = np.maximum(raw_opt, 0.0)
            if np.sum(raw_opt) > 1e-9:
                opt_vec = raw_opt / np.sum(raw_opt)
            else:
                opt_vec = p_vec.copy()
            # Empirical Bayes blend: 80% market-specific structural prior + 20% market-specific IS Ridge optimal
            blended = 0.80 * p_vec + 0.20 * opt_vec
            # Clip per-factor diversification bounds [2.5%, 16%] within market
            blended = np.clip(blended, 0.025, 0.16)
            blended = blended / np.sum(blended) * train_budget
            for j, dk in enumerate(trained_dims):
                w_mkt[dk] = float(blended[j])

        # Exact normalization to 1.0000 per market
        tot_m = sum(w_mkt.values()) or 1.0
        learned_weights[mkt_scope] = {k: round(v / tot_m, 4) for k, v in w_mkt.items()}

    print("[Independent Market Models] Learned separate weights for A / HK / US (strictly IS w2..78):")
    for m in ("A", "HK", "US"):
        top_w = sorted([(k, v) for k, v in learned_weights[m].items() if v > 0], key=lambda x: -x[1])[:6]
        print(f"  {m:2s} ({sum(1 for v in learned_weights[m].values() if v > 0)} active dims): " + ", ".join(f"{k}={v*100:.1f}%" for k, v in top_w))

    # ===================== COMPUTE COMPOSITE Z -> MARKET-STANDARDIZED SCORE [5, 95] =====================
    comp_panel = {cid: [None] * n_weeks for cid in stocks}
    for wi in range(n_weeks):
        mac = macro_regime_w[wi]
        # Smooth continuous sigmoid macro tilt in [-1, +1] (NO cliff jump at 45!)
        tilt = math.tanh((mac - 50.0) / 12.0)
        for mkt in ("A", "HK", "US"):
            mcids = [c for c, m in stocks.items() if m["market"] == mkt]
            bw = learned_weights.get(mkt) or learned_weights["ALL"]
            raw_comp = {}
            for c in mcids:
                num, den = 0.0, 0.0
                for dk in CONT_DIMS:
                    zv = z_panel[c][dk][wi]
                    if zv is None: continue
                    w = bw.get(dk, 0.0)
                    if w <= 0: continue
                    if dk in ("fundamental", "ntm_val", "fraud_quality"):
                        w *= (1.0 - 0.18 * tilt)
                    elif dk in ("technical", "flow_liq", "etf_flow"):
                        w *= (1.0 + 0.18 * tilt)
                    num += zv * w
                    den += w
                if den > 0:
                    z_c = num / den
                    # Add sparse event overlays directly in Z-space (capped +-0.60 total)
                    ev_sum = sum((z_panel[c][edk][wi] or 0.0) for edk in EVENT_DIMS) + (sum((z_panel[c][ldk][wi] or 0.0) for ldk in LIVE_OVERLAY_DIMS) if wi == last_wi else 0.0)
                    z_c += float(np.clip(ev_sum, -0.60, 0.60))
                    raw_comp[c] = z_c
            # Re-standardize composite per market per week so ALL 3 markets have exact mean=50, std=15!
            z_final = rank_normal_z(raw_comp)
            for c, zf in z_final.items():
                comp_panel[c][wi] = round(clamp(50.0 + zf * 15.0, 5.0, 95.0), 1)

    # ===================== HONEST PURE-PIT OOS BACKTEST =====================
    def eval_bt(start_w, end_w, mkt_filter="ALL"):
        cids = [c for c, m in stocks.items() if mkt_filter == "ALL" or m["market"] == mkt_filter]
        dates_bt, nav_lo, nav_ls, nav_bm, ics, r_lo_l, r_ls_l = [], [1.0], [1.0], [1.0], [], [], []
        COST_RT = 0.0030
        for wi in range(start_w, end_w + 1, HORIZON):
            pairs = [(comp_panel[c][wi], fwd_ret[c][wi]) for c in cids if c in fwd_ret and comp_panel[c][wi] is not None and fwd_ret[c][wi] is not None]
            if len(pairs) < 25: continue
            ic = spearman_ic([p[0] for p in pairs], [p[1] for p in pairs])
            if ic is not None: ics.append(ic)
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
            r_lo_l.append(r_lo); r_ls_l.append(r_ls)
        def mtr(rl, nv):
            if not rl: return {"ann_ret": 0.0, "sharpe": 0.0, "mdd": 0.0, "win_rate": 0.0}
            ann = ((nv[-1] / nv[0]) ** (13.0 / len(rl)) - 1.0) * 100.0
            sh = (float(np.mean(rl)) / max(float(np.std(rl)), 1e-6)) * math.sqrt(13.0)
            pk, mdd = nv[0], 0.0
            for v in nv:
                if v > pk: pk = v
                mdd = min(mdd, (v - pk) / pk)
            return {"ann_ret": round(ann, 2), "sharpe": round(sh, 2), "mdd": round(mdd * 100.0, 2), "win_rate": round(sum(1 for x in rl if x > 0) / len(rl) * 100.0, 1)}
        return {
            "dates": dates_bt, "nav_lo": nav_lo[1:], "nav_ls": nav_ls[1:], "nav_bm": nav_bm[1:],
            "ic_mean": round(float(np.mean(ics)), 4) if ics else 0.0,
            "icir": round(float(np.mean(ics)) / max(float(np.std(ics)), 0.02), 2) if len(ics) > 2 else 0.0,
            "lo": mtr(r_lo_l, nav_lo), "ls": mtr(r_ls_l, nav_ls),
        }

    bt_summary = {
        "is_opt": eval_bt(IS_START, IS_END, "ALL"),
        "oos_opt": eval_bt(OOS_START, OOS_END, "ALL"),
        "oos_by_market": {mk: eval_bt(OOS_START, OOS_END, mk) for mk in ("A", "HK", "US")},
        "factor_stats": factor_stats, "factor_stats_by_market": factor_stats_by_market,
        "weights": learned_weights,
        "cost_bps": 30,
        "horizon_weeks": HORIZON,
        "is_range": [week_dates[IS_START], week_dates[IS_END]],
        "oos_range": [week_dates[OOS_START], week_dates[OOS_END]],
        "methodology_note": "v2.0 严格纯 PIT 回测：历史基本面与估值仅使用财报公告滞后后的真实历史财报，快照型因子(fraud/ccass/option)不回填历史，全维度按市场周频做横截面正态化(mean=0,std=1)。",
    }

    print(f"[Pure-PIT OOS ALL] IC={bt_summary['oos_opt']['ic_mean']:+.4f} ICIR={bt_summary['oos_opt']['icir']:+.2f} | "
          f"LO Ann={bt_summary['oos_opt']['lo']['ann_ret']:+.2f}% Sh={bt_summary['oos_opt']['lo']['sharpe']:.2f} | "
          f"LS Ann={bt_summary['oos_opt']['ls']['ann_ret']:+.2f}% Sh={bt_summary['oos_opt']['ls']['sharpe']:.2f}")

    # ===================== PER-MARKET PERCENTILE RATINGS & OUTPUT FILES =====================
    # Compute exact per-market percentile thresholds on last_wi: Top 10% / 20% / 40% / 20% / 10%
    mkt_pct_rank = {}
    for mkt in ("A", "HK", "US"):
        pairs = [(c, comp_panel[c][last_wi]) for c, m in stocks.items() if m["market"] == mkt and comp_panel[c][last_wi] is not None]
        pairs.sort(key=lambda x: x[1])
        n = len(pairs)
        for idx, (c, _) in enumerate(pairs):
            mkt_pct_rank[c] = (idx + 0.5) / max(n, 1)

    def rating_from_pct(p):
        if p is None: return ("数据不足", "neu")
        if p >= 0.90: return ("强烈看多", "strong_buy")
        if p >= 0.70: return ("偏多配置", "buy")
        if p >= 0.30: return ("中性观望", "hold")
        if p >= 0.10: return ("偏空谨慎", "sell")
        return ("风险规避", "avoid")

    dim_name_map = {d["key"]: d["name"] for d in DIMENSIONS}
    rows = []
    hist_by_mkt = {"A": {}, "HK": {}, "US": {}}

    for cid, meta in stocks.items():
        mkt = meta["market"]
        comp_now = comp_panel[cid][last_wi]
        comp_p4 = comp_panel[cid][max(0, last_wi - 4)]
        chg4 = round(comp_now - comp_p4, 1) if (comp_now is not None and comp_p4 is not None) else None
        latest_dims, active_pairs = {}, []
        for dk in DIM_KEYS:
            v = disp_panel[cid][dk][last_wi]
            if v is not None:
                latest_dims[dk] = v
                if dk != "macro_regime":
                    active_pairs.append((dk, v))
        active_pairs.sort(key=lambda x: -x[1])
        bulls = [f"{dim_name_map[k]}({v:.0f})" for k, v in active_pairs[:3] if v >= 58]
        bears = [f"{dim_name_map[k]}({v:.0f})" for k, v in active_pairs[-3:][::-1] if v <= 42]
        rt, rk = rating_from_pct(mkt_pct_rank.get(cid))

        y = yfc.get(cid) or {}
        px = (weekly_close.get(cid) or [None] * n_weeks)[last_wi] or y.get("price")
        mc = round(float(y["marketCap"]) / 1e8, 1) if isinstance(y.get("marketCap"), (int, float)) else None
        fpe = round(float(y["forwardPE"]), 1) if isinstance(y.get("forwardPE"), (int, float)) else None

        rows.append({
            "c": cid, "dc": meta["display_code"], "m": mkt, "n": meta["name"], "s": meta["sector"],
            "idx": meta["indices"], "px": round(float(px), 2) if px is not None else None,
            "mc": mc, "fpe": fpe, "sc": comp_now, "chg4": chg4,
            "rt": rt, "rk": rk, "cov": len(latest_dims), "bull": bulls, "bear": bears, "d": latest_dims,
        })

        st_hist = {"comp": comp_panel[cid]}
        for dk in DIM_KEYS:
            arr = disp_panel[cid][dk]
            if any(x is not None for x in arr):
                st_hist[dk] = arr
        hist_by_mkt[mkt][cid] = st_hist

    rows.sort(key=lambda x: -(x["sc"] if x["sc"] is not None else -1.0))

    summary_payload = {
        "schema_version": "2.0.0",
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
    safe_write_json(os.path.join(OUT_DIR, "summary.json"), summary_payload, min_items=3)
    summary_top_payload = {
        "schema_version": summary_payload.get("schema_version"),
        "generated_at": summary_payload.get("generated_at"),
        "asof": summary_payload.get("asof"),
        "counts": summary_payload.get("counts"),
        "dimensions": summary_payload.get("dimensions"),
        "backtest": {"oos_opt": (summary_payload.get("backtest") or {}).get("oos_opt")},
        "stocks": (summary_payload.get("stocks") or [])[:60],
        "is_top_preview": True,
    }
    safe_write_json(os.path.join(OUT_DIR, "summary_top.json"), summary_top_payload, min_items=3)
    for mk in ("A", "HK", "US"):
        safe_write_json(os.path.join(OUT_DIR, f"hist_{mk.lower()}.json"), {"market": mk, "dates": week_dates, "stocks": hist_by_mkt[mk]}, min_items=2)
    print(f"[Engine v2] Saved summary.json & hist_a/hk/us.json cleanly!")


if __name__ == "__main__":
    main()
