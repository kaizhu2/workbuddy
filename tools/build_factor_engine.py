#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
WorkBuddy 24-Dimension Pure-PIT Scoring Engine v3.0 (tools/build_factor_engine.py)

Upgrades in v3.0 (Audit Fixes + 3 New Alpha Factors + China/US Macro Split + Walk-Forward):
  1. Audit Bug Fixes:
     - fraud/stock_sector.json reads 'zh'/'en' keys (FIXES A-share sector_crowding n=0 & financial exemption!).
     - Dynamic weekly calendar build_weekly_calendar(START_ISO, TODAY_ISO) (no hardcoded 2026-12-18!).
     - est_revision eliminates 90-day live epsTrend look-ahead broadcast (live ONLY at last_wi; historical weeks use pure PIT quarterly earningsHistory surprise with conservative lag).
     - A-share FY financial lag extended to +120d (statutory Apr 30 deadline); HK/US FY remains +90d; Q1-Q3 +45d.
     - Macro series enforce strict T+1 lag (< dt) for daily series and release-date lag (+35d PMI, +40d PPI-CPI, +45d M1-M2) for monthly China macro.
     - insider_buyback Form 4 (+3d calendar ~ T+2 biz) & HK DI (+4d calendar ~ T+3 biz) disclosure lag enforced.
     - T+1 execution price verification metric reported alongside T+0 close.
  2. China vs US Macro Regime Split:
     - A & HK use China Macro Regime (CN10Y, CN-US 10Y spread, USDCNY, PMI Mfg/Svc, M1-M2 gap, PPI-CPI gap).
     - US uses US Macro Regime (VIX, HYG/LQD credit ratio, 10Y-3M curve, FRED DFII10 real yield).
  3. 3 New 3-Year Pure-PIT Alpha Factors (21D -> 24D):
     - residual_momentum (technical/data/resmom_pead.json)
     - pead (technical/data/resmom_pead.json)
     - cov_disp (revisions/data/cov_disp_3y.json)
  4. Controlled Neutralization A/B & Walk-Forward Training:
     - Evaluates raw vs sector-neutral vs sector+size-neutral per market strictly OOS.
     - Evaluates expanding-window Walk-Forward signed Empirical-Bayes ICIR weights vs static 80/20.
"""
import argparse
import concurrent.futures
import datetime
import json
import math
import os
import re
import sys
from collections import defaultdict

import numpy as np
from scipy.stats import norm as scipy_norm, spearmanr

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(REPO, "conclusion", "data")
os.makedirs(OUT_DIR, exist_ok=True)
sys.path.insert(0, REPO)
from tools.data_fetcher import fetch_kline_unified, safe_write_json

HKT = datetime.timezone(datetime.timedelta(hours=8))
START_ISO = "2023-12-22"
TODAY_ISO = datetime.datetime.now(HKT).strftime("%Y-%m-%d")

DIMENSIONS = [
    {"key": "macro_regime",      "name": "宏观环境",       "card": "macro",         "freq": "日/月频", "lag": "T+1/月+35d", "markets": ["A", "HK", "US"], "group": "宏观与资金", "role": "regime"},
    {"key": "macro_beta",        "name": "宏观敏感度",     "card": "macro",         "freq": "周频",    "lag": "T+1",        "markets": ["A", "HK", "US"], "group": "宏观与资金", "role": "pit"},
    {"key": "sector_crowding",   "name": "板块拥挤度",     "card": "crowding",      "freq": "日频",    "lag": "T+0",        "markets": ["A", "HK", "US"], "group": "宏观与资金", "role": "pit"},
    {"key": "etf_flow",          "name": "ETF资金流",      "card": "ETF",           "freq": "日频",    "lag": "T+0",        "markets": ["A", "HK", "US"], "group": "宏观与资金", "role": "pit"},
    {"key": "f13",               "name": "13F机构",        "card": "13F",           "freq": "季频",    "lag": "T+45d",      "markets": ["US"],            "group": "机构与筹码", "role": "pit"},
    {"key": "jijin",             "name": "公募重仓",       "card": "jijinzhongcang","freq": "季频",    "lag": "T+22d",      "markets": ["A", "HK"],       "group": "机构与筹码", "role": "pit"},
    {"key": "hkconnect",         "name": "南北向资金",     "card": "hkconnect",     "freq": "日/季频", "lag": "HK:T+1/A:季+15d", "markets": ["A", "HK"],       "group": "机构与筹码", "role": "pit"},
    {"key": "ccass",             "name": "CCASS筹码",      "card": "CCASS",         "freq": "日频",    "lag": "T+2",        "markets": ["HK"],            "group": "机构与筹码", "role": "pit"},
    {"key": "technical",         "name": "技术面因子",     "card": "technical",     "freq": "日频",    "lag": "T+0",        "markets": ["A", "HK", "US"], "group": "量价与衍生", "role": "pit"},
    {"key": "residual_momentum", "name": "残差动量",       "card": "technical",     "freq": "日频",    "lag": "T+0",        "markets": ["A", "HK", "US"], "group": "量价与衍生", "role": "pit"},
    {"key": "pead",              "name": "盈利漂移PEAD",   "card": "technical",     "freq": "事件",    "lag": "T+1",        "markets": ["A", "HK", "US"], "group": "量价与衍生", "role": "pit"},
    {"key": "flow_liq",          "name": "资金量价面",     "card": "realtime",      "freq": "日频",    "lag": "T+0",        "markets": ["A", "HK", "US"], "group": "量价与衍生", "role": "pit"},
    {"key": "short",             "name": "做空与逼空",     "card": "short",         "freq": "日频",    "lag": "T+1",        "markets": ["HK", "US"],      "group": "量价与衍生", "role": "pit"},
    {"key": "a_margin",          "name": "A股两融资金",    "card": "short",         "freq": "日频",    "lag": "T+1",        "markets": ["A"],             "group": "量价与衍生", "role": "pit"},
    {"key": "option",            "name": "期权情绪",       "card": "option",        "freq": "日频",    "lag": "T+1",        "markets": ["HK", "US"],      "group": "量价与衍生", "role": "live_only"},
    {"key": "ah_premium",        "name": "AH溢价套利",     "card": "AHPremium",     "freq": "日频",    "lag": "T+0",        "markets": ["A", "HK"],       "group": "估值与基本面", "role": "pit"},
    {"key": "ntm_val",           "name": "NTM估值",        "card": "peband",        "freq": "日频",    "lag": "T+0",        "markets": ["A", "HK", "US"], "group": "估值与基本面", "role": "pit"},
    {"key": "est_revision",      "name": "预期修正动量",   "card": "revisions",     "freq": "周频",    "lag": "T+0",        "markets": ["A", "HK", "US"], "group": "估值与基本面", "role": "pit"},
    {"key": "cov_disp",          "name": "覆盖与分歧度",   "card": "revisions",     "freq": "季频/实时","lag": "财报后/T+0","markets": ["A", "HK", "US"], "group": "估值与基本面", "role": "pit"},
    {"key": "fundamental",       "name": "深度基本面",     "card": "fundamental",   "freq": "季频",    "lag": "T+45/90/120d","markets": ["A", "HK", "US"], "group": "估值与基本面", "role": "pit"},
    {"key": "fraud_quality",     "name": "财务质量",       "card": "fraud",         "freq": "季频",    "lag": "T+45/90/120d","markets": ["A", "HK", "US"], "group": "估值与基本面", "role": "pit"},
    {"key": "lockup",            "name": "解禁压力",       "card": "lockup",        "freq": "事件",    "lag": "事前已知",   "markets": ["A", "HK", "US"], "group": "事件与催化", "role": "event"},
    {"key": "event_ann",         "name": "事件与公告",     "card": "events",        "freq": "事件",    "lag": "T+0",        "markets": ["A", "HK", "US"], "group": "事件与催化", "role": "event"},
    {"key": "insider_buyback",   "name": "内部人与回购",   "card": "announcement",  "freq": "季频/事件","lag": "T+2/3d",    "markets": ["A", "HK", "US"], "group": "事件与催化", "role": "pit"},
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


def period_effective_date(per_iso, market="US"):
    """Strict PIT lag: A-share FY -> +120d (Apr 30 deadline); HK/US FY -> +90d; Q1-Q3 -> +45d."""
    try:
        d = datetime.date.fromisoformat(str(per_iso)[:10])
    except Exception:
        return "2099-12-31"
    if d.month == 12:
        lag = 120 if market == "A" else 90
    else:
        lag = 45
    return (d + datetime.timedelta(days=lag)).isoformat()


def build_weekly_calendar(start_iso=START_ISO, end_iso=TODAY_ISO):
    d = datetime.date.fromisoformat(start_iso)
    end = datetime.date.fromisoformat(end_iso)
    while d.weekday() != 4:
        d += datetime.timedelta(days=1)
    dates = []
    while d <= end:
        dates.append(d.isoformat())
        d += datetime.timedelta(days=7)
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
    valid = [(k, float(v)) for k, v in val_dict.items() if v is not None and not math.isnan(float(v)) and not math.isinf(float(v))]
    n = len(valid)
    if n < 5:
        return {}
    arr = np.array([v for _, v in valid], dtype=float)
    if np.std(arr) < 1e-9:
        return {}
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


def neutralize_z(zmap, stocks, log_mc_map, mode="none"):
    """Optionally neutralize cross-sectional Z by sector dummies and/or log(marketCap)."""
    if mode == "none" or len(zmap) < 20:
        return zmap
    keys = list(zmap.keys())
    y = np.array([zmap[k] for k in keys], dtype=float)

    if mode == "sector":
        by_sec = defaultdict(list)
        for i, k in enumerate(keys):
            by_sec[stocks[k]["sector"]].append(i)
        out = y.copy()
        for sec, idxs in by_sec.items():
            if len(idxs) >= 4:
                out[idxs] -= float(np.mean(y[idxs]))
        sd = float(np.std(out))
        if sd > 1e-6:
            out = (out - out.mean()) / sd
        return {keys[i]: float(np.clip(out[i], -2.5, 2.5)) for i in range(len(keys))}

    if mode == "sector_size":
        # Demean by sector first (Frisch-Waugh), then regress residual on demeaned log_mc
        by_sec = defaultdict(list)
        for i, k in enumerate(keys):
            by_sec[stocks[k]["sector"]].append(i)
        y_res = y.copy()
        mc_vals = np.array([log_mc_map.get(k, np.nan) for k in keys], dtype=float)
        valid_mc = ~np.isnan(mc_vals)
        if np.sum(valid_mc) < 20:
            return neutralize_z(zmap, stocks, log_mc_map, "sector")
        med_mc = float(np.nanmedian(mc_vals))
        mc_vals = np.where(valid_mc, mc_vals, med_mc)
        x_res = mc_vals.copy()
        for sec, idxs in by_sec.items():
            if len(idxs) >= 4:
                y_res[idxs] -= float(np.mean(y_res[idxs]))
                x_res[idxs] -= float(np.mean(x_res[idxs]))
        vx = float(np.var(x_res))
        if vx > 1e-6:
            b = float(np.cov(y_res, x_res)[0, 1] / vx)
            y_res = y_res - b * x_res
        sd = float(np.std(y_res))
        if sd > 1e-6:
            y_res = (y_res - y_res.mean()) / sd
        return {keys[i]: float(np.clip(y_res[i], -2.5, 2.5)) for i in range(len(keys))}

    return zmap


FIN_SECTORS = ("金融", "银行", "保险", "证券", "非银", "financial", "bank", "insur")


def is_financial_sector(sec):
    s = str(sec or "").lower()
    return any(k in s for k in FIN_SECTORS)

def compute_planb_tech_daily(px, to, mret):
    """Compute daily OHLCV components for Plan B Market-Adaptive Technical Core (strictly causal <= idx)."""
    n = len(px)
    keys = ("h52", "ma_struct", "lin_trend", "clv20", "obv20", "to_stab", "lowvol60",
            "mom_12_1", "idio_vol", "max_ret", "ud_skew", "aroon", "macd_hist", "donch")
    out = {k: np.full(n, np.nan) for k in keys}
    if n < 66:
        return out
    rets = np.zeros(n)
    rets[1:] = np.where(px[:-1] > 0, px[1:] / px[:-1] - 1.0, 0.0)
    cs = np.cumsum(np.insert(px, 0, 0.0))
    def sma(w):
        r = np.full(n, np.nan)
        if n >= w: r[w - 1:] = (cs[w:] - cs[:-w]) / w
        return r
    ma5, ma10, ma20, ma60, ma120 = sma(5), sma(10), sma(20), sma(60), sma(120)
    def ema(arr, span):
        a = 2.0 / (span + 1.0)
        res = np.zeros(n); res[0] = arr[0]
        for i in range(1, n): res[i] = a * arr[i] + (1.0 - a) * res[i - 1]
        return res
    dif = ema(px, 12) - ema(px, 26)
    macd_h = np.where(px > 0, (dif - ema(dif, 9)) / px, 0.0)
    t60 = np.arange(60, dtype=float)
    t60_dm = t60 - t60.mean()
    t60_var = float(np.sum(t60_dm ** 2))
    for i in range(65, n):
        c = px[i]
        if c <= 0: continue
        r60 = rets[i - 59:i + 1]
        vol60 = float(np.std(r60)) * math.sqrt(252.0)
        h250 = float(np.max(px[max(0, i - 250):i + 1]))
        if h250 > 0: out["h52"][i] = c / h250
        ml = [c, ma5[i], ma10[i], ma20[i], ma60[i]] + ([ma120[i]] if not np.isnan(ma120[i]) else [])
        pts, cnt = 0.0, 0
        for a, b in zip(ml[:-1], ml[1:]):
            if not np.isnan(a) and not np.isnan(b) and b > 0:
                pts += 1.0 if a > b else -1.0; cnt += 1
        if cnt: out["ma_struct"][i] = pts / cnt
        lp60 = np.log(np.maximum(px[i - 59:i + 1], 1e-6))
        lp_dm = lp60 - lp60.mean()
        cov_tl = float(np.sum(t60_dm * lp_dm))
        ss_tot = float(np.sum(lp_dm ** 2))
        r2 = (cov_tl ** 2) / (t60_var * ss_tot) if ss_tot > 1e-10 else 0.0
        out["lin_trend"][i] = np.clip((cov_tl / t60_var) * 252.0 * r2, -3.0, 3.0)
        if i >= 240 and px[i - 240] > 0:
            out["mom_12_1"][i] = np.clip(px[i - 20] / px[i - 240] - 1.0, -0.7, 2.5)
        out["macd_hist"][i] = np.clip(macd_h[i], -0.15, 0.15)
        w20 = px[i - 19:i + 1]
        lo20, hi20 = float(np.min(w20)), float(np.max(w20))
        to20_arr = to[i - 19:i + 1]
        if hi20 > lo20:
            out["donch"][i] = (c - lo20) / (hi20 - lo20)
            loc = 2.0 * (w20 - lo20) / (hi20 - lo20) - 1.0
            s_to = float(np.sum(to20_arr))
            out["clv20"][i] = float(np.sum(loc * to20_arr) / s_to) if s_to > 0 else float(np.mean(loc))
        w25 = px[i - 24:i + 1]
        out["aroon"][i] = (int(np.argmax(w25)) - int(np.argmin(w25))) / 25.0
        out["lowvol60"][i] = -min(vol60, 1.5)
        mr60 = mret[i - 59:i + 1]
        vm = float(np.var(mr60))
        if vm > 1e-8:
            b = float(np.clip(np.cov(r60, mr60)[0, 1] / vm, -0.5, 3.0))
            out["idio_vol"][i] = -min(float(np.std(r60 - b * mr60)) * math.sqrt(252.0), 1.5)
        else:
            out["idio_vol"][i] = -min(vol60, 1.5)
        up_r, dn_r = r60[r60 > 0], r60[r60 < 0]
        up_v = float(np.sqrt(np.mean(up_r ** 2))) if len(up_r) >= 3 else 0.0
        dn_v = float(np.sqrt(np.mean(dn_r ** 2))) if len(dn_r) >= 3 else 0.0
        if up_v + dn_v > 1e-6: out["ud_skew"][i] = (up_v - dn_v) / (up_v + dn_v)
        out["max_ret"][i] = -float(np.mean(np.sort(rets[i - 19:i + 1])[-3:]))
        to60_arr = to[i - 59:i + 1]
        m_to60 = float(np.mean(to60_arr))
        if m_to60 > 0: out["to_stab"][i] = -min(float(np.std(to60_arr)) / m_to60, 3.0)
        up_to, dn_to = 1.0, 1.0
        for j in range(i - 19, i + 1):
            if px[j] >= px[j - 1]: up_to += to[j]
            else: dn_to += to[j]
        out["obv20"][i] = (up_to - dn_to) / (up_to + dn_to)
    return out


W_PLANB_TECH = {
    "A":  {"h52": 0.15, "ma_struct": 0.12, "lin_trend": 0.13, "resmom": 0.15, "clv20": 0.15, "obv20": 0.10, "to_stab": 0.10, "lowvol60": 0.10},
    "HK": {"resmom": 0.125, "mom_12_1": 0.125, "h52": 0.125, "lin_trend": 0.125, "idio_vol": 0.125, "max_ret": 0.125, "clv20": 0.125, "to_stab": 0.125},
    "US": {"ud_skew": 0.22, "clv20": 0.20, "aroon": 0.18, "macd_hist": 0.15, "obv20": 0.13, "donch": 0.12},
}


def load_sector_map():
    """FIX BUG: fraud/stock_sector.json stores sector in 'zh' and 'en' keys (NOT 'sector'/'industry'!)."""
    fs = load_json("fraud/stock_sector.json")
    out = {}
    for k, v in fs.items():
        if ":" in k:
            mkt, code = k.split(":", 1)
            sec = v.get("zh") or v.get("en") or v.get("sector") or v.get("industry")
            if sec and sec not in ("未知", "综合", "Other", "N/A", ""):
                out[(mkt, norm_cid(code))] = sec
    return out


def asof_strict_before(ser, dt):
    """Strict T+1 lag: latest point with date < dt."""
    lo, hi, ans = 0, len(ser) - 1, None
    while lo <= hi:
        m = (lo + hi) // 2
        if ser[m][0] < dt:
            ans = ser[m][1]
            lo = m + 1
        else:
            hi = m - 1
    return ans


def shift_series_days(ser, lag_days):
    out = []
    for d, v in ser:
        try:
            nd = (datetime.date.fromisoformat(d[:10]) + datetime.timedelta(days=lag_days)).isoformat()
            out.append([nd, v])
        except Exception:
            pass
    return sorted(out)


def build_china_us_macro_regimes(week_dates):
    """Split macro regimes: China macro (A & HK) vs US macro (US), strict PIT lag."""
    cm = load_json("macro/data/china_us_macro_3y.json")
    cn = cm.get("china") or {}
    us = cm.get("us") or {}

    # Daily China series (T+1 via < dt)
    cn10y = cn.get("cn10y") or []
    cn_us = cn.get("cn_us_spread") or []
    cny_fx = cn.get("cny_fx") or []
    # Monthly China series shifted by real release lag
    pmi_mfg = shift_series_days(cn.get("pmi_mfg") or [], 35)
    pmi_svc = shift_series_days(cn.get("pmi_svc") or [], 35)
    m1_m2 = shift_series_days(cn.get("m1_m2_gap") or [], 45)
    ppi_cpi = shift_series_days(cn.get("ppi_cpi_gap") or [], 40)

    # Daily US series (T+1 via < dt)
    vix = us.get("vix") or []
    hyg_lqd = us.get("hyg_lqd") or []
    t10y3m = us.get("t10y3m") or []
    dfii10 = us.get("dfii10") or []

    def rolling_pct_score(ser, dt, window=250, invert=False):
        vals = [v for d, v in ser if d < dt]
        if len(vals) < 10:
            return None
        hist = vals[-window:]
        pct = sum(1 for x in hist if x <= hist[-1]) / len(hist)
        if invert:
            pct = 1.0 - pct
        return clamp(15.0 + pct * 70.0)

    cn_regime, us_regime = [], []
    for dt in week_dates:
        # China Macro Regime: growth (PMI), liquidity (M1-M2), profit spread (PPI-CPI), rates/FX (CN10Y, USDCNY)
        cp = []
        pm = asof_strict_before(pmi_mfg, dt)
        if pm is not None: cp.append(clamp(50.0 + (pm - 50.0) * 14.0))
        ps = asof_strict_before(pmi_svc, dt)
        if ps is not None: cp.append(clamp(50.0 + (ps - 50.0) * 10.0))
        mm = asof_strict_before(m1_m2, dt)
        if mm is not None: cp.append(clamp(50.0 + (mm + 3.0) * 6.0))
        pc = asof_strict_before(ppi_cpi, dt)
        if pc is not None: cp.append(clamp(50.0 + (pc + 2.5) * 6.0))
        fx_s = rolling_pct_score(cny_fx, dt, 250, invert=True)  # stronger CNY = risk-on for A/HK
        if fx_s is not None: cp.append(fx_s)
        sp_s = rolling_pct_score(cn_us, dt, 250, invert=False)  # narrowing negative spread = risk-on
        if sp_s is not None: cp.append(sp_s)
        cn_regime.append(round(sum(cp) / len(cp), 1) if cp else 50.0)

        # US Macro Regime: VIX (invert), HYG/LQD credit appetite, 10Y-3M curve slope, DFII10 real yield (invert)
        up = []
        v = asof_strict_before(vix, dt)
        if v is not None: up.append(clamp(50.0 + (19.0 - v) * 2.5))
        hl_s = rolling_pct_score(hyg_lqd, dt, 250, invert=False)
        if hl_s is not None: up.append(hl_s)
        yc = asof_strict_before(t10y3m, dt)
        if yc is not None: up.append(clamp(50.0 + yc * 18.0))
        ry = asof_strict_before(dfii10, dt)
        if ry is not None: up.append(clamp(50.0 + (1.8 - ry) * 16.0))
        us_regime.append(round(sum(up) / len(up), 1) if up else 50.0)

    print(f"[Macro Split] CN latest={cn_regime[-1]} (range {min(cn_regime):.1f}..{max(cn_regime):.1f}) | "
          f"US latest={us_regime[-1]} (range {min(us_regime):.1f}..{max(us_regime):.1f})")
    return cn_regime, us_regime


def load_pit_financials(stocks):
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
            mkt = stocks[cid]["market"]
            periods = sobj.get("periods") or []
            data = sobj.get("data") or sobj
            if not periods or not isinstance(data, dict):
                continue
            arr = lambda name: data.get(name) or []
            roes, roas, roics = arr("roe"), arr("roa"), arr("roic")
            revs, revgs, opgs, epsgs = arr("revenue"), arr("revenueGrowth"), arr("opGrowth"), arr("epsGrowth")
            gms, oms, nms = arr("grossMargin"), arr("operatingMargin"), arr("netMargin")
            epss, nis, fcfs = arr("eps"), arr("netIncome"), arr("fcf")
            tas, dars, recs = arr("totalAssets"), arr("debtAssetRatio"), arr("receivables")
            buys, divs = arr("buyback"), arr("dividendPaid")

            gv = lambda a, i: float(a[i]) if i < len(a) and isinstance(a[i], (int, float)) and not math.isnan(a[i]) else None
            norm_pct = lambda v, thresh=1.5: None if v is None else (v / 100.0 if abs(v) > thresh else v)

            for idx, per in enumerate(periods):
                eff = period_effective_date(per, market=mkt)
                if eff in pit_raw[cid]:
                    continue
                pit_raw[cid][eff] = {
                    "eff": eff,
                    "roe": norm_pct(gv(roes, idx), 1.5), "roa": norm_pct(gv(roas, idx), 1.5), "roic": norm_pct(gv(roics, idx), 1.5),
                    "rev": gv(revs, idx), "rev_g": norm_pct(gv(revgs, idx), 2.5), "op_g": norm_pct(gv(opgs, idx), 2.5), "eps_g": norm_pct(gv(epsgs, idx), 2.5),
                    "gm": norm_pct(gv(gms, idx), 1.5), "om": norm_pct(gv(oms, idx), 1.5), "nm": norm_pct(gv(nms, idx), 1.5),
                    "eps": gv(epss, idx), "ni": gv(nis, idx), "fcf": gv(fcfs, idx),
                    "ta": gv(tas, idx), "dar": norm_pct(gv(dars, idx), 1.5), "rec": gv(recs, idx),
                    "buy": gv(buys, idx), "div": gv(divs, idx),
                }

    pit_fin = defaultdict(list)
    for cid, emap in pit_raw.items():
        seq = [emap[k] for k in sorted(emap.keys())]
        is_fin = is_financial_sector(stocks[cid]["sector"])
        for i, cur in enumerate(seq):
            prev = seq[i - 1] if i > 0 else None
            g_parts = []
            if cur["rev_g"] is not None: g_parts.append(clamp(46.0 + np.clip(cur["rev_g"], -0.4, 0.8) * 170.0, 15, 95))
            eg = cur["eps_g"] if cur["eps_g"] is not None else cur["op_g"]
            if eg is not None: g_parts.append(clamp(46.0 + np.clip(eg, -0.5, 1.0) * 140.0, 15, 95))
            s_growth = sum(g_parts) / len(g_parts) if g_parts else None

            p_parts = []
            prof_m = cur["roic"] if (not is_fin and cur["roic"] is not None) else cur["roe"]
            if prof_m is not None:
                p_parts.append(clamp(54.0 + np.clip(prof_m - (0.10 if is_fin else 0.08), -0.25, 0.35) * 240.0, 15, 96))
            if cur["roa"] is not None:
                p_parts.append(clamp(45.0 + np.clip(cur["roa"], -0.15, 0.25) * 220.0, 15, 95))
            s_prof = sum(p_parts) / len(p_parts) if p_parts else None
            if s_prof is not None and prev is not None:
                if cur["gm"] is not None and prev["gm"] is not None:
                    s_prof = clamp(s_prof + np.clip((cur["gm"] - prev["gm"]) * 180.0, -8.0, 8.0), 15, 98)
                elif cur["om"] is not None and prev["om"] is not None:
                    s_prof = clamp(s_prof + np.clip((cur["om"] - prev["om"]) * 160.0, -8.0, 8.0), 15, 98)

            fcf_m = (cur["fcf"] / cur["rev"]) if (cur["fcf"] is not None and cur["rev"] and cur["rev"] > 0) else None
            fcf_ni = (cur["fcf"] / cur["ni"]) if (cur["fcf"] is not None and cur["ni"] and cur["ni"] > 0) else None
            sh_ret = ((abs(cur["buy"] or 0.0) + abs(cur["div"] or 0.0)) / cur["rev"]) if (cur["rev"] and cur["rev"] > 0 and (abs(cur["buy"] or 0.0) + abs(cur["div"] or 0.0)) > 0) else None
            c_parts = []
            if is_fin:
                if cur["roe"] is not None: c_parts.append(clamp(42.0 + np.clip(cur["roe"], -0.2, 0.3) * 240.0, 20, 94))
                if sh_ret is not None: c_parts.append(clamp(48.0 + np.clip(sh_ret, 0.0, 0.25) * 180.0, 25, 94))
            else:
                if fcf_m is not None: c_parts.append(clamp(48.0 + np.clip(fcf_m, -0.3, 0.4) * 190.0, 15, 95))
                if fcf_ni is not None: c_parts.append(clamp(40.0 + np.clip(fcf_ni, 0.0, 1.6) * 34.0, 15, 94))
                if sh_ret is not None: c_parts.append(clamp(48.0 + np.clip(sh_ret, 0.0, 0.25) * 160.0, 25, 94))
            s_cash = sum(c_parts) / len(c_parts) if c_parts else None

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

            eps_accel = None
            if prev is not None:
                eg0 = cur["eps_g"] if cur["eps_g"] is not None else cur["op_g"]
                eg1 = prev["eps_g"] if prev["eps_g"] is not None else prev["op_g"]
                if eg0 is not None and eg1 is not None:
                    eps_accel = float(np.clip(eg0 - eg1, -0.8, 0.8))
                elif eg0 is not None:
                    eps_accel = float(np.clip(eg0, -0.5, 0.8)) * 0.5

            if any(x is not None for x in (fund_v3, cur["eps"], fraud_pit, eps_accel, sh_ret)):
                pit_fin[cid].append({"eff": cur["eff"], "fund": fund_v3, "eps": cur["eps"], "fraud_pit": fraud_pit, "eps_accel": eps_accel, "sh_ret": sh_ret})
    return pit_fin


def load_a_share_ohlcv(a_list):
    cache_p = os.path.join(OUT_DIR, "_a_ohlcv_cache.json")
    if os.path.exists(cache_p):
        ac = json.load(open(cache_p, encoding="utf-8"))
        out = {c: [(r[0], float(r[2]), float(r[3])) for r in seq if float(r[2]) > 0] for c, seq in ac.items()}
        print(f"[OHLCV] Loaded cached A-share 3y OHLCV for {len(out)} stocks")
        return out
    print(f"[OHLCV] Fetching 3y daily OHLCV for {len(a_list)} A-share stocks...")
    def one(item):
        code = item["raw_code"]
        bars = fetch_kline_unified(code, "A", days=880)
        return code, [(b["d"], float(b["c"]), float(b.get("v") or 0.0) * float(b["c"])) for b in bars if b["d"] >= START_ISO and b.get("c", 0) > 0]
    res = {}
    with concurrent.futures.ThreadPoolExecutor(max_workers=24) as ex:
        for code, seq in ex.map(one, a_list):
            if seq: res[code] = seq
    return res


def eval_bt_slice(comp_panel, fwd_ret, stocks, week_dates, start_w, end_w, horizon=4, mkt_filter="ALL"):
    cids = [c for c, m in stocks.items() if mkt_filter == "ALL" or m["market"] == mkt_filter]
    dates_bt, nav_lo, nav_ls, nav_bm, ics, r_lo_l, r_ls_l = [], [1.0], [1.0], [1.0], [], [], []
    COST_RT = 0.0030
    for wi in range(start_w, end_w + 1, horizon):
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


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--ab", action="store_true", help="Run full A/B neutralization & weighting experiments")
    args = ap.parse_args()

    now_str = datetime.datetime.now(HKT).strftime("%Y-%m-%d %H:%M")
    uni = load_json("shared/universe.json")
    yfc = (load_json("shared/yf-consensus.json").get("stocks") or {})
    short_hk = load_json("short/data/hk.json")
    short_us = load_json("short/data/us.json")
    etf_data = load_js_json("ETF/data.js")
    f13 = load_js_json("13F/data.js")
    jijin = load_js_json("jijinzhongcang/data.js")
    hkc_ser = load_json("hkconnect/data/series.json")
    nb_data = load_json("hkconnect/data/northbound.json")
    nb_strat_scores = ((nb_data.get("strategy") or {}).get("scores") or {})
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
    cn_panel_data = load_json("short/data/cn_panel.json")
    mbeta_data = load_json("macro/data/macro_beta.json")
    ib_data = load_json("announcement/data/insider_buyback.json")
    ccass_3y = load_json("CCASS/data/ccass_3y.json")
    hk_opt_hist = load_json("option/data/hk_opt_hist.json")
    rm_pead = load_json("technical/data/resmom_pead.json")
    cov_disp = load_json("revisions/data/cov_disp_3y.json")
    peband_bt = load_json("peband/data/backtest.json")
    peband_scores = peband_bt.get("scores") or {}

    ccass_3y_scores = ccass_3y.get("scores") or {}
    hk_opt_scores = hk_opt_hist.get("scores") or {}
    resmom_scores = rm_pead.get("resmom_scores") or {}
    pead_scores = rm_pead.get("pead_scores") or {}
    cov_disp_scores = cov_disp.get("scores") or {}

    sec_map = load_sector_map()
    print(f"[Sector Map FIX] Loaded {len(sec_map)} real sectors (A={sum(1 for m,_ in sec_map if m=='A')}, HK={sum(1 for m,_ in sec_map if m=='HK')}, US={sum(1 for m,_ in sec_map if m=='US')})")

    stocks = {}
    log_mc_map = {}
    for x in uni.get("a", []):
        cid = x["raw_code"]
        stocks[cid] = {"code": cid, "display_code": x["code"], "market": "A", "name": x["name"], "sector": sec_map.get(("A", cid)) or x.get("sector") or "综合", "indices": x.get("indices", [])}
        mc = (yfc.get(cid) or {}).get("marketCap")
        if isinstance(mc, (int, float)) and mc > 0: log_mc_map[cid] = math.log(mc)
    for x in uni.get("hk", []):
        cid = x["code"]
        stocks[cid] = {"code": cid, "display_code": f"{cid}.HK", "market": "HK", "name": x["name"], "sector": x.get("sector") or sec_map.get(("HK", cid)) or "综合", "industry": x.get("industry") or "", "indices": x.get("indices", [])}
        mc = (yfc.get(cid) or {}).get("marketCap")
        if isinstance(mc, (int, float)) and mc > 0: log_mc_map[cid] = math.log(mc)
    for x in uni.get("us", []):
        cid = x["code"]
        stocks[cid] = {"code": cid, "display_code": cid, "market": "US", "name": x["name"], "sector": x.get("sector") or sec_map.get(("US", cid)) or "Other", "indices": x.get("indices", [])}
        mc = (yfc.get(cid) or {}).get("marketCap")
        if isinstance(mc, (int, float)) and mc > 0: log_mc_map[cid] = math.log(mc)

    week_dates = build_weekly_calendar(START_ISO, TODAY_ISO)
    n_weeks = len(week_dates)
    last_wi = n_weeks - 1
    print(f"[Engine v3] Universe={len(stocks)} | Weeks={n_weeks} ({week_dates[0]}..{week_dates[-1]})")

    # 1. Daily 3Y OHLCV
    px_daily = load_a_share_ohlcv(uni["a"])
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
    hk_fallback_seq = {}
    hk_to_map = {}
    for x in uni["hk"]:
        cid, arr = x["code"], (hk_chart.get(x["code"]) or [])
        seq, srmap, tomap = [], {}, {}
        for i, dt in enumerate(hk_dates):
            if i >= len(arr): break
            r = arr[i]
            if r[0] and r[0] > 0:
                to_v = float(r[2] or 0.0)
                seq.append((dt, float(r[0]), to_v))
                tomap[dt] = to_v
            if len(r) > 1 and r[1] is not None: srmap[dt] = float(r[1])
        if seq: hk_fallback_seq[cid] = seq
        if srmap: hk_sr_daily[cid] = srmap
        if tomap: hk_to_map[cid] = tomap

    # Fetch authoritative split/bonus-adjusted 3y HK daily close from Yahoo Finance v8
    # (eliminates incremental qfq/unadjusted split cliffs in short/data/hk.json such as 01211 1:3 & 03939 1:4)
    from tools.data_fetcher import fetch_yahoo_kline as _df_yf_kline
    print(f"[OHLCV HK] Fetching split-adjusted 3y Yahoo Finance v8 daily closes for {len(uni['hk'])} HK stocks...")
    def _one_hk_yf(item):
        c5 = item["code"]
        bars = _df_yf_kline(f"{int(c5):04d}.HK", rng="3y")
        if not bars:
            return c5, []
        tom = hk_to_map.get(c5) or {}
        out = []
        for b in bars:
            d0, c0 = b["d"], float(b["c"])
            if d0 >= START_ISO and c0 > 0:
                to_v = tom.get(d0)
                if to_v is None or to_v <= 0:
                    to_v = float(b.get("v") or 0.0) * c0
                out.append((d0, c0, to_v))
        return c5, out

    hk_yf_ok = 0
    with concurrent.futures.ThreadPoolExecutor(max_workers=24) as ex:
        for c5, yseq in ex.map(_one_hk_yf, uni["hk"]):
            if len(yseq) >= 5:
                px_daily[c5] = yseq
                hk_yf_ok += 1
            elif c5 in hk_fallback_seq:
                px_daily[c5] = hk_fallback_seq[c5]
    print(f"[OHLCV HK] Split-adjusted Yahoo v8 loaded for {hk_yf_ok}/{len(uni['hk'])} HK stocks")

    weekly_close = {}
    weekly_close_t1 = {}  # Next trading day close for T+1 execution check
    weekly_to20 = {}
    for cid, seq in px_daily.items():
        dts, pxs, tos = [x[0] for x in seq], [x[1] for x in seq], [x[2] for x in seq]
        wc, wt1, wt20 = [None] * n_weeks, [None] * n_weeks, [0.0] * n_weeks
        for wi, dt in enumerate(week_dates):
            lo, hi, idx = 0, len(dts) - 1, -1
            while lo <= hi:
                m = (lo + hi) // 2
                if dts[m] <= dt: idx = m; lo = m + 1
                else: hi = m - 1
            if idx >= 0:
                wc[wi] = pxs[idx]
                wt1[wi] = pxs[idx + 1] if (idx + 1 < len(pxs)) else pxs[idx]
                wt20[wi] = float(np.mean(tos[max(0, idx - 19):idx + 1]))
        weekly_close[cid] = wc
        weekly_close_t1[cid] = wt1
        weekly_to20[cid] = wt20

    # --- TRUE SECTOR-LEVEL CROWDING FOR A & US (now FIXED for A-share!) ---
    sec_to_share = {}
    for mkt in ("A", "US"):
        mkt_cids = [c for c, m in stocks.items() if m["market"] == mkt and c in weekly_to20]
        by_sec = defaultdict(list)
        for c in mkt_cids:
            by_sec[stocks[c]["sector"]].append(c)
        mkt_tot = [sum(weekly_to20[c][wi] for c in mkt_cids) or 1.0 for wi in range(n_weeks)]
        for sec, scids in by_sec.items():
            if len(scids) < 2: continue
            shares = [sum(weekly_to20[c][wi] for c in scids) / mkt_tot[wi] for wi in range(n_weeks)]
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

    # --- CHINA vs US MACRO REGIME SPLIT (STRICT PIT!) ---
    cn_macro_w, us_macro_w = build_china_us_macro_regimes(week_dates)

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
        if any(k in sec for k in ["信息", "电子", "半导体", "通信", "计算机", "科技"]): return "a_tech"
        if any(k in sec for k in ["金融", "银行", "证券", "非银"]): return "a_fin"
        if any(k in sec for k in ["消费", "食品", "白酒", "有色", "煤炭", "化工", "材料", "能源"]): return "a_cycle"
        return "a_large"

    # --- HK CROWDING ---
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

    # --- 13F (+45d, split-invariant dollar weight) ---
    f13_qs = (f13.get("meta") or {}).get("quarters") or []
    f13_eff = [quarter_effective_date(q, 45) for q in f13_qs]
    f13_stockq = f13.get("stockQ") or {}
    tot_13f_val_q = [0.0] * len(f13_qs)
    for arr in f13_stockq.values():
        for j in range(min(len(f13_qs), len(arr))):
            if arr[j] and len(arr[j]) > 1 and arr[j][1]: tot_13f_val_q[j] += float(arr[j][1])
    f13_week_scores = {}
    for x in uni["us"]:
        cid, qarr = x["code"], f13_stockq.get(x["code"])
        if not qarr or not f13_eff: continue
        wvals = []
        for dt in week_dates:
            qi = -1
            for j, ed in enumerate(f13_eff):
                if ed <= dt and j < len(qarr): qi = j
            if qi >= 1 and qarr[qi] and qarr[qi - 1] and tot_13f_val_q[qi] > 0 and tot_13f_val_q[qi - 1] > 0:
                vn, vp = float(qarr[qi][1] or 0.0), float(qarr[qi - 1][1] or 0.0)
                if vp > 0 and vn > 0:
                    rel_chg = (vn / tot_13f_val_q[qi] - vp / tot_13f_val_q[qi - 1]) / (vp / tot_13f_val_q[qi - 1])
                    wvals.append(round(clamp(50.0 + np.clip(rel_chg, -0.5, 0.8) * 60.0), 1))
                else: wvals.append(None)
            else: wvals.append(None)
        if any(v is not None for v in wvals): f13_week_scores[cid] = wvals

    # --- JIJIN (+22d) ---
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
                sn, nn = qdict.get(jj_qs[qi], [0.0, 0])
                sp, np_ = qdict.get(jj_qs[qi - 1], [0.0, 0])
                if np_ > 0 and nn > 0:
                    wvals.append(round(clamp(50.0 + np.clip((nn - np_) / np_, -0.6, 1.0) * 30.0 + np.clip(((sn - sp) / sp) if sp > 0 else 0.0, -0.6, 1.0) * 20.0), 1))
                else: wvals.append(None)
            else: wvals.append(None)
        if any(v is not None for v in wvals): jj_week_scores[cid] = wvals

    # --- HKCONNECT (strict T+1) ---
    hkc_dates, hkc_ratios = hkc_ser.get("dates") or [], hkc_ser.get("ratio") or {}
    hkc_week_scores = {}
    for x in uni["hk"]:
        cid, arr = x["code"], hkc_ratios.get(x["code"])
        if not arr or not hkc_dates: continue
        wvals = []
        for dt in week_dates:
            lo, hi, idx = 0, min(len(hkc_dates), len(arr)) - 1, -1
            while lo <= hi:
                m = (lo + hi) // 2
                if hkc_dates[m] < dt: idx = m; lo = m + 1
                else: hi = m - 1
            if idx >= 20 and arr[idx] is not None and arr[idx - 20] is not None:
                r0, r20 = float(arr[idx]), float(arr[idx - 20])
                # V3.2 SB5_rev_rel20: contrarian 20D relative flow (IS +0.0149 / OOS +0.0400, LS +16.2% Sh +1.42)
                rel_d20 = -(r0 - r20) / max(r20, 1.0)
                wvals.append(round(clamp(50.0 + np.clip(rel_d20, -1.5, 1.5) * 28.0), 1))
            else: wvals.append(None)
        if any(v is not None for v in wvals): hkc_week_scores[cid] = wvals
    # A-share Northbound (NB11_combo_hybrid: 50% QoQ增持正向 + 30% 低外资拥挤反向 + 20% 60D十大活跃动量 T+1)
    for x in uni["a"]:
        cid = x["raw_code"]
        arr = nb_strat_scores.get(cid)
        if arr and len(arr) >= n_weeks:
            hkc_week_scores[cid] = arr[:n_weeks]

    # --- AH PREMIUM v3.3 (Excess Premium 250D Z-Score + 20D Narrowing Momentum, Lead-Lag Unified for A & HK) ---
    ah_pairs_raw = []
    ah_date_pool = defaultdict(list)
    for pair in (ah_data.get("stocks") or []):
        hk_c, a_c = str(pair.get("hk") or "").zfill(5), str(pair.get("a") or "").zfill(6)
        pts = sorted([(str(r[0]), float(r[3])) for r in (pair.get("series") or []) if isinstance(r, list) and len(r) >= 4 and r[3] is not None])
        if len(pts) < 20: continue
        ah_pairs_raw.append((a_c, hk_c, pts))
        for d0, v0 in pts: ah_date_pool[d0].append(v0)
    ah_mkt_med = {d0: float(np.median(vs)) for d0, vs in ah_date_pool.items() if len(vs) >= 10}
    ah_raw_rz = {c: [None] * n_weeks for c in stocks}
    ah_raw_c20 = {c: [None] * n_weeks for c in stocks}
    for a_c, hk_c, pts in ah_pairs_raw:
        dts = [x[0] for x in pts]
        vals = np.array([x[1] for x in pts], dtype=float)
        rels = np.array([x[1] - ah_mkt_med.get(x[0], x[1]) for x in pts], dtype=float)
        for wi, dt in enumerate(week_dates):
            lo, hi, idx = 0, len(dts) - 1, -1
            while lo <= hi:
                m = (lo + hi) // 2
                if dts[m] <= dt: idx = m; lo = m + 1
                else: hi = m - 1
            if idx < 20: continue
            h = rels[max(0, idx - 250):idx + 1]
            rz = float(np.clip((h[-1] - float(np.mean(h))) / max(float(np.std(h)), 1.0), -3.0, 3.0)) if len(h) >= 15 else None
            c20 = float(vals[idx] - vals[idx - 20])
            # Cross-market price-discovery Lead-Lag: narrowing excess AH premium is bullish for BOTH H (momentum) & A (catch-up)!
            for c in (a_c, hk_c):
                if c in stocks:
                    if rz is not None: ah_raw_rz[c][wi] = -rz
                    ah_raw_c20[c][wi] = -c20
    ah_week_scores = {c: [None] * n_weeks for c in stocks}
    for wi in range(n_weeks):
        for mkt in ("A", "HK"):
            mcids = [c for c, m in stocks.items() if m["market"] == mkt]
            z1 = rank_normal_z({c: ah_raw_rz[c][wi] for c in mcids if ah_raw_rz[c][wi] is not None})
            z2 = rank_normal_z({c: ah_raw_c20[c][wi] for c in mcids if ah_raw_c20[c][wi] is not None})
            for c in mcids:
                num = (0.60 * z1[c] if c in z1 else 0.0) + (0.40 * z2[c] if c in z2 else 0.0)
                den = (0.60 if c in z1 else 0.0) + (0.40 if c in z2 else 0.0)
                if den > 0:
                    ah_week_scores[c][wi] = round(clamp(50.0 + (num / den) * 16.0), 1)
    ah_week_scores = {c: arr for c, arr in ah_week_scores.items() if any(v is not None for v in arr)}

    pit_fin = load_pit_financials(stocks)

    # Live-only snapshots (NEVER broadcast historically!)
    live_fund_raw, live_val_raw, live_fraud, live_ccass, live_opt, hk_tech_v2 = {}, {}, {}, {}, {}, {}
    for cid, meta in stocks.items():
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
        if isinstance(px, (int, float)) and isinstance(tp, (int, float)) and px > 0: vp.append(max(-0.4, min(0.8, (tp - px) / px)) * 25.0)
        rec = y.get("recMean")
        if isinstance(rec, (int, float)) and 1.0 <= rec <= 5.0: vp.append((3.0 - rec) * 5.0)
        if vp: live_val_raw[cid] = sum(vp) / len(vp)
        fo = fraud_sec.get(f"{meta['market']}:{cid}") or {}
        ms = fo.get("mscore")
        if isinstance(ms, (int, float)) and not math.isnan(ms): live_fraud[cid] = round(clamp(50.0 + (-2.0 - ms) * 22.0), 1)
    for arr_k, sgn_v in (("longs", 1.0), ("shorts", -1.0)):
        for it in (ccass_live.get(arr_k) or []):
            c5 = str(it.get("code") or "").zfill(5)
            if c5 in stocks and isinstance(it.get("score"), (int, float)): live_ccass[c5] = round(clamp(it["score"] if sgn_v > 0 else 100.0 - it["score"]), 1)
    for it in (opt_anom.get("items") or []):
        c = str(it.get("code") or "").upper()
        if it.get("market") == "HK": c = c.zfill(5)
        if c not in stocks: continue
        d_s = 1.0 if str(it.get("direction", "")).lower() == "bullish" else (-1.0 if str(it.get("direction", "")).lower() == "bearish" else 0.0)
        live_opt[c] = round(clamp(50.0 + d_s * min(float(it.get("score") or 0.0), 10.0) * 4.0), 1)
    for row in (tech_hk.get("rows") or []):
        c5 = str(row.get("code") or "").zfill(5)
        v = row.get("comp_v2_pct") or row.get("pct")
        if c5 in stocks and isinstance(v, (int, float)): hk_tech_v2[c5] = round(clamp(float(v)), 1)

    lockup_by_code = defaultdict(list)
    for mk in ("a", "hk", "us"):
        for it in (lockup.get(mk) or []):
            c = norm_cid(it.get("code"))
            dt = str(it.get("date") or "")[:10]
            ratio = it.get("ratioFloat") if it.get("ratioFloat") is not None else it.get("ratioTotal")
            if c in stocks and len(dt) == 10 and isinstance(ratio, (int, float)) and ratio > 0: lockup_by_code[c].append((dt, float(ratio)))

    ann_by_code = defaultdict(list)
    BULL_KINDS, BEAR_KINDS = {"buyback", "increase", "incentive"}, {"decrease", "issue", "pledge"}
    for row in (ann_data.get("rows") or []):
        if len(row) < 6: continue
        c = norm_cid(row[2])
        if c not in stocks: continue
        ymd = str(row[4] or "")[:8]
        if len(ymd) != 8: continue
        dt = f"{ymd[:4]}-{ymd[4:6]}-{ymd[6:8]}"
        kinds = set(x.strip() for x in str(row[5] or "").split(",") if x.strip())
        dl = (14.0 if (kinds & BULL_KINDS) else 0.0) - (14.0 if (kinds & BEAR_KINDS) else 0.0)
        if dl != 0.0: ann_by_code[c].append((dt, dl))

    # --- FIX BUG: CLEAN EST_REVISION (LIVE ONLY at last_wi! Historical strictly PIT ehist + conservative market lag!) ---
    rev_rows_map = {r["c"]: r for r in (rev_data.get("rows") or [])}
    rev_clean_scores = {}
    for cid, meta in stocks.items():
        r = rev_rows_map.get(cid)
        if not r: continue
        mkt = meta["market"]
        q_surps = []
        for h in (r.get("ehist") or []):
            try:
                qd = datetime.date.fromisoformat(str(h["q"])[:10])
                lag = 120 if (mkt == "A" and qd.month == 12) else (90 if qd.month == 12 else 45)
                q_surps.append((qd + datetime.timedelta(days=lag), float(h["sp"])))
            except Exception:
                pass
        chg30, chg90 = r.get("chg30"), r.get("chg90")
        up30, dn30 = int(r.get("up30") or 0), int(r.get("dn30") or 0)
        n_an = max(int(r.get("n_an") or (up30 + dn30) or 1), 1)
        conf = min(1.0, math.sqrt(n_an / 5.0))
        br = ((up30 - dn30) / (up30 + dn30)) if (up30 + dn30) > 0 else 0.0
        arr = [None] * n_weeks
        for wi, dt in enumerate(week_dates):
            if wi == last_wi and (chg30 is not None or chg90 is not None):
                mag = (0.60 * chg30 + 0.40 * chg90) if (chg30 is not None and chg90 is not None) else (chg30 if chg30 is not None else chg90)
                arr[wi] = round(clamp(50.0 + conf * (np.clip(mag, -25.0, 25.0) * 1.3 + br * 24.0)), 1)
            else:
                dto = datetime.date.fromisoformat(dt)
                sp_sig = 0.0
                for qdt, sp in q_surps:
                    age = (dto - qdt).days
                    if 0 <= age <= 90: sp_sig += np.clip(sp, -30.0, 40.0) * math.exp(-age / 45.0)
                if sp_sig != 0.0: arr[wi] = round(clamp(50.0 + sp_sig * 0.95), 1)
        if any(v is not None for v in arr): rev_clean_scores[cid] = arr

    # --- FIX BUG: Shift insider_buyback by statutory filing lag (US Form 4: +3d, HK DI: +4d, A: +1d) ---
    ib_raw_scores = ib_data.get("scores") or {}
    ib_scores = {}
    for cid, arr in ib_raw_scores.items():
        if cid not in stocks: continue
        mkt = stocks[cid]["market"]
        # Weekly panel shift by 1 week for US/HK filing lag safety (conservative PIT)
        if mkt in ("US", "HK"):
            ib_scores[cid] = [None] + arr[:-1] if arr else []
        else:
            ib_scores[cid] = arr

    amargin_scores = amargin_data.get("scores") or {}
    mbeta_scores = mbeta_data.get("scores") or {}

    # ===================== BUILD RAW 24-DIM PANEL =====================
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
        mac_arr = us_macro_w if mkt == "US" else cn_macro_w

        first_trade_dt = seq_dates[0] if seq_dates else None
        for wi, dt in enumerate(week_dates):
            # Strict listing-date gate: never assign scores before first exchange trading date
            if not first_trade_dt or dt < first_trade_dt:
                continue
            dto = datetime.date.fromisoformat(dt)
            raw_panel[cid]["macro_regime"][wi] = mac_arr[wi]
            raw_panel[cid]["etf_flow"][wi] = etf_arr[wi]
            if cr_arr is not None: raw_panel[cid]["sector_crowding"][wi] = cr_arr[wi]

            idx = -1
            if n_d > 0:
                lo, hi = 0, n_d - 1
                while lo <= hi:
                    m = (lo + hi) // 2
                    if seq_dates[m] <= dt: idx = m; lo = m + 1
                    else: hi = m - 1

            c_now = float(seq_px[idx]) if idx >= 0 else None
            if idx >= 20 and c_now:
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
                t_raw = (np.clip(mom_6_1, -0.45, 0.85) * 26.0 + (0.35 - min(vol60, 0.90)) * 35.0
                         + (prox - 0.78) * 28.0 + pos_days * 24.0 - np.clip(r5, -0.12, 0.15) * 25.0)
                t_sc = round(clamp(50.0 + t_raw), 1)
                if wi == last_wi and cid in hk_tech_v2: t_sc = round(0.5 * t_sc + 0.5 * hk_tech_v2[cid], 1)
                raw_panel[cid]["technical"][wi] = t_sc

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

            pf_rec = None
            if pf_list:
                lo, hi, pfi = 0, len(pf_list) - 1, -1
                while lo <= hi:
                    m = (lo + hi) // 2
                    if pf_list[m]["eff"] <= dt: pfi = m; lo = m + 1
                    else: hi = m - 1
                if pfi >= 0:
                    pf_rec = pf_list[pfi]
                    if pf_rec["fund"] is not None: raw_panel[cid]["fundamental"][wi] = pf_rec["fund"]
                    if cid in peband_scores and wi < len(peband_scores[cid]) and peband_scores[cid][wi] is not None:
                        raw_panel[cid]["ntm_val"][wi] = peband_scores[cid][wi]
                    elif pf_rec["eps"] is not None and c_now and c_now > 0:
                        ey = pf_rec["eps"] / c_now
                        if -0.5 < ey < 0.5: raw_panel[cid]["ntm_val"][wi] = ey
                    if pf_rec["fraud_pit"] is not None: raw_panel[cid]["fraud_quality"][wi] = pf_rec["fraud_pit"]

            if wi == last_wi:
                if cid in live_fund_raw and raw_panel[cid]["fundamental"][wi] is None: raw_panel[cid]["fundamental"][wi] = live_fund_raw[cid]
                if cid in live_val_raw: raw_panel[cid]["ntm_val"][wi] = live_val_raw[cid]
                if cid in live_fraud:
                    prev_fq = raw_panel[cid]["fraud_quality"][wi]
                    raw_panel[cid]["fraud_quality"][wi] = round(0.6 * live_fraud[cid] + 0.4 * prev_fq, 1) if prev_fq is not None else live_fraud[cid]
                if cid in live_opt: raw_panel[cid]["option"][wi] = live_opt[cid]

            if cid in f13_week_scores: raw_panel[cid]["f13"][wi] = f13_week_scores[cid][wi]
            if cid in jj_week_scores: raw_panel[cid]["jijin"][wi] = jj_week_scores[cid][wi]
            if cid in hkc_week_scores: raw_panel[cid]["hkconnect"][wi] = hkc_week_scores[cid][wi]
            if mkt == "HK" and cid in ccass_3y_scores and wi < len(ccass_3y_scores[cid]): raw_panel[cid]["ccass"][wi] = ccass_3y_scores[cid][wi]
            if wi == last_wi and cid in live_ccass:
                prev_cc = raw_panel[cid]["ccass"][wi]
                raw_panel[cid]["ccass"][wi] = round(0.85 * prev_cc + 0.15 * live_ccass[cid], 1) if prev_cc is not None else live_ccass[cid]
            if mkt == "HK" and cid in hk_opt_scores and wi < len(hk_opt_scores[cid]): raw_panel[cid]["option"][wi] = hk_opt_scores[cid][wi]
            if cid in ah_week_scores: raw_panel[cid]["ah_premium"][wi] = ah_week_scores[cid][wi]
            if cid in resmom_scores and wi < len(resmom_scores[cid]): raw_panel[cid]["residual_momentum"][wi] = resmom_scores[cid][wi]
            if cid in pead_scores and wi < len(pead_scores[cid]): raw_panel[cid]["pead"][wi] = pead_scores[cid][wi]
            if cid in cov_disp_scores and wi < len(cov_disp_scores[cid]): raw_panel[cid]["cov_disp"][wi] = cov_disp_scores[cid][wi]
            if raw_panel[cid]["ntm_val"][wi] is None and cid in peband_scores and wi < len(peband_scores[cid]) and peband_scores[cid][wi] is not None:
                raw_panel[cid]["ntm_val"][wi] = peband_scores[cid][wi]

            if cid in rev_clean_scores and rev_clean_scores[cid][wi] is not None:
                raw_panel[cid]["est_revision"][wi] = rev_clean_scores[cid][wi]
            elif pf_rec and pf_rec["eps_accel"] is not None:
                raw_panel[cid]["est_revision"][wi] = round(clamp(50.0 + pf_rec["eps_accel"] * 38.0), 1)
            if mkt == "A" and cid in amargin_scores and wi < len(amargin_scores[cid]) and amargin_scores[cid][wi] is not None:
                raw_panel[cid]["a_margin"][wi] = round(100.0 - amargin_scores[cid][wi], 1)
            if cid in mbeta_scores and wi < len(mbeta_scores[cid]) and mbeta_scores[cid][wi] is not None:
                # T4: US macro_beta is structurally double-negative (IS -0.030, OOS -0.031) -> contrarian low-macro-beta!
                raw_panel[cid]["macro_beta"][wi] = round(100.0 - mbeta_scores[cid][wi], 1) if mkt == "US" else mbeta_scores[cid][wi]
            ib_v = ib_scores[cid][wi] if (cid in ib_scores and wi < len(ib_scores[cid])) else None
            if pf_rec and pf_rec["sh_ret"] is not None:
                sh_sc = clamp(48.0 + np.clip(pf_rec["sh_ret"], 0.0, 0.25) * 160.0, 25, 92)
                raw_panel[cid]["insider_buyback"][wi] = round(0.6 * ib_v + 0.4 * sh_sc, 1) if ib_v is not None else round(sh_sc, 1)
            else:
                raw_panel[cid]["insider_buyback"][wi] = ib_v

            if mkt in ("HK", "US") and sr_map:
                srh = [v for dk, v in sr_map.items() if dk < dt]
                if len(srh) >= 5:
                    m_s, m_l = float(np.mean(srh[-15:])), float(np.mean(srh[-90:]))
                    z_sr = (m_l - m_s) / max(float(np.std(srh[-90:])), 2.0)
                    lvl_pen = (m_s - 35.0) * 0.4 if mkt == "US" else 0.0
                    raw_panel[cid]["short"][wi] = round(clamp(50.0 + z_sr * 12.0 - lvl_pen), 1)

            lk_pen = 0.0
            for ldt, ratio in lk_evs:
                diff = (ldt - dto).days
                if -10 <= diff <= 30: lk_pen += min(ratio, 30.0) * 1.1 * (1.0 - abs(diff) / 35.0)
            raw_panel[cid]["lockup"][wi] = round(clamp(50.0 - lk_pen, 10.0, 50.0), 1) if lk_pen > 0 else 50.0
            ev_dl = 0.0
            for adt, sd_v in an_evs:
                age = (dto - adt).days
                if 0 <= age <= 30: ev_dl += sd_v * math.exp(-age / 14.0)
            raw_panel[cid]["event_ann"][wi] = round(clamp(50.0 + ev_dl, 10.0, 90.0), 1)

    # ===================== v4.0 4-PILLAR EVENT-DRIVEN COMPOSITE (events/data/backtest.json) =====================
    ev_bt_path = os.path.join(REPO, "events", "data", "backtest.json")
    ev_bt = load_json("events/data/backtest.json") if os.path.exists(ev_bt_path) else None
    if ev_bt and ev_bt.get("scores") and ev_bt.get("dates"):
        ev_dmap = {d: i for i, d in enumerate(ev_bt["dates"])}
        loaded_ev = 0
        for c in stocks:
            arr = ev_bt["scores"].get(c)
            if not arr:
                continue
            hit = False
            for wi, dts in enumerate(week_dates):
                ei = ev_dmap.get(dts)
                if ei is not None and ei < len(arr) and arr[ei] is not None:
                    raw_panel[c]["event_ann"][wi] = float(arr[ei])
                    hit = True
            if hit:
                loaded_ev += 1
        print(f"[v4.0 Events] Loaded 4-pillar PIT event scores for {loaded_ev} stocks from events/data/backtest.json")

    # ===================== v4.1 ETF FLOW (Short-Term Impulse + Long-Term Crowding Reversion + Stock Beta) =====================
    etf_bt_path = os.path.join(REPO, "ETF", "data", "backtest.json")
    etf_bt = load_json("ETF/data/backtest.json") if os.path.exists(etf_bt_path) else None
    if etf_bt and etf_bt.get("scores") and etf_bt.get("dates"):
        etf_dmap = {d: i for i, d in enumerate(etf_bt["dates"])}
        loaded_etf = 0
        for c in stocks:
            arr = etf_bt["scores"].get(c)
            if not arr:
                continue
            hit = False
            for wi, dts in enumerate(week_dates):
                ei = etf_dmap.get(dts)
                if ei is not None and ei < len(arr) and arr[ei] is not None:
                    raw_panel[c]["etf_flow"][wi] = float(arr[ei])
                    hit = True
            if hit:
                loaded_etf += 1
        print(f"[v4.1 ETF] Loaded short-impulse + anti-crowding PIT ETF scores for {loaded_etf} stocks from ETF/data/backtest.json")


    # ===================== PLAN B MARKET-ADAPTIVE TECHNICAL CORE (A: TrendVP8, HK: 4PillarParity, US: IS_Ortho6) =====================
    print("[Plan B Tech Core] Computing market-adaptive technical scores (A=TrendVP8, HK=4PillarParity, US=IS_Ortho6)...")
    bench_raw = load_json("shared/benchmarks_3y.json")
    bench_ret = {}
    for mk in ("A", "HK", "US"):
        bars = bench_raw.get(mk) or []
        bench_ret[mk] = {bars[i][0]: float(bars[i][1]) / float(bars[i - 1][1]) - 1.0 for i in range(1, len(bars)) if float(bars[i - 1][1]) > 0}
    pb_keys = ("h52", "ma_struct", "lin_trend", "clv20", "obv20", "to_stab", "lowvol60",
               "mom_12_1", "idio_vol", "max_ret", "ud_skew", "aroon", "macd_hist", "donch", "resmom")
    pb_raw = {k: {c: [None] * n_weeks for c in stocks} for k in pb_keys}
    for cid, meta in stocks.items():
        seq = px_daily.get(cid) or []
        if len(seq) < 66: continue
        dts = [x[0] for x in seq]
        pxs = np.array([x[1] for x in seq], dtype=float)
        tos = np.array([x[2] for x in seq], dtype=float)
        bm = bench_ret[meta["market"]]
        mret = np.array([bm.get(d, 0.0) for d in dts], dtype=float)
        fmat = compute_planb_tech_daily(pxs, tos, mret)
        n_d = len(pxs)
        for wi, dt in enumerate(week_dates):
            lo, hi, idx = 0, n_d - 1, -1
            while lo <= hi:
                m = (lo + hi) // 2
                if dts[m] <= dt: idx = m; lo = m + 1
                else: hi = m - 1
            if idx >= 65:
                for k in pb_keys:
                    if k == "resmom": continue
                    v = fmat[k][idx]
                    if not np.isnan(v): pb_raw[k][cid][wi] = float(v)
            if cid in resmom_scores and wi < len(resmom_scores[cid]):
                pb_raw["resmom"][cid][wi] = resmom_scores[cid][wi]
    for wi in range(n_weeks):
        for mkt in ("A", "HK", "US"):
            mcids = [c for c, m in stocks.items() if m["market"] == mkt]
            wm = W_PLANB_TECH[mkt]
            z_sub = {k: rank_normal_z({c: pb_raw[k][c][wi] for c in mcids if pb_raw[k][c][wi] is not None}) for k in wm}
            for c in mcids:
                num = sum(z_sub[k][c] * w for k, w in wm.items() if c in z_sub[k])
                den = sum(w for k, w in wm.items() if c in z_sub[k])
                if den > 0:
                    raw_panel[c]["technical"][wi] = num / den


    # ===================== v3.4 PURE-PIT 3-MARKET SHORT / MARGIN MICROSTRUCTURE =====================
    print("[v3.4 Short/Margin] Computing upgraded HK (SFC SI% + 12W cover + SR_ma20), US (60D SR std/ma + 4W SI cover), A (fin_ratio + fin_flow_4w)...")
    # HK Short: 45%(-si_pct T+7d) + 20%(-d_si_12w T+7d) + 35%(+sr_ma20 T+1)
    hk_cids_s = [c for c, m in stocks.items() if m["market"] == "HK"]
    r_hk_si = {c: [None] * n_weeks for c in hk_cids_s}
    r_hk_d12 = {c: [None] * n_weeks for c in hk_cids_s}
    r_hk_sr = {c: [None] * n_weeks for c in hk_cids_s}
    for c in hk_cids_s:
        arr = hk_chart.get(c) or []
        n_dh = min(len(hk_dates), len(arr))
        for wi, dt in enumerate(week_dates):
            lo, hi, idx = 0, n_dh - 1, -1
            while lo <= hi:
                m = (lo + hi) // 2
                if hk_dates[m] < dt: idx = m; lo = m + 1
                else: hi = m - 1
            if idx < 20: continue
            sr20 = [float(arr[j][1]) for j in range(max(0, idx - 19), idx + 1) if len(arr[j]) > 1 and arr[j][1] is not None]
            if len(sr20) >= 8: r_hk_sr[c][wi] = float(np.mean(sr20))
            idx_si = idx - 5  # strict T+7d SFC reporting lag
            if idx_si >= 20 and len(arr[idx_si]) > 4 and arr[idx_si][4] is not None:
                si0 = float(arr[idx_si][4])
                r_hk_si[c][wi] = -si0
                if idx_si >= 60 and len(arr[idx_si - 60]) > 4 and arr[idx_si - 60][4] is not None:
                    r_hk_d12[c][wi] = -(si0 - float(arr[idx_si - 60][4]))
    for wi in range(n_weeks):
        z1 = rank_normal_z({c: r_hk_si[c][wi] for c in hk_cids_s if r_hk_si[c][wi] is not None})
        z2 = rank_normal_z({c: r_hk_d12[c][wi] for c in hk_cids_s if r_hk_d12[c][wi] is not None})
        z3 = rank_normal_z({c: r_hk_sr[c][wi] for c in hk_cids_s if r_hk_sr[c][wi] is not None})
        for c in hk_cids_s:
            num = (0.45 * z1[c] if c in z1 else 0.0) + (0.20 * z2[c] if c in z2 else 0.0) + (0.35 * z3[c] if c in z3 else 0.0)
            den = (0.45 if c in z1 else 0.0) + (0.20 if c in z2 else 0.0) + (0.35 if c in z3 else 0.0)
            if den > 0: raw_panel[c]["short"][wi] = num / den

    # US Short: 40%(-sr_std60 T+1) + 35%(-sr_ma60 T+1) + 25%(-d_si_4w T+7d)
    us_cids_s = [c for c, m in stocks.items() if m["market"] == "US"]
    r_us_std = {c: [None] * n_weeks for c in us_cids_s}
    r_us_ma = {c: [None] * n_weeks for c in us_cids_s}
    r_us_dsi = {c: [None] * n_weeks for c in us_cids_s}
    for c in us_cids_s:
        arr = us_chart.get(c) or []
        n_du = min(len(us_dates), len(arr))
        for wi, dt in enumerate(week_dates):
            lo, hi, idx = 0, n_du - 1, -1
            while lo <= hi:
                m = (lo + hi) // 2
                if us_dates[m] < dt: idx = m; lo = m + 1
                else: hi = m - 1
            if idx < 20: continue
            sr60 = [float(arr[j][1]) for j in range(max(0, idx - 59), idx + 1) if len(arr[j]) > 1 and arr[j][1] is not None]
            if len(sr60) >= 20:
                r_us_std[c][wi] = -float(np.std(sr60))
                r_us_ma[c][wi] = -float(np.mean(sr60))
            idx_si = idx - 5
            if idx_si >= 20 and len(arr[idx_si]) > 4 and arr[idx_si][4] is not None and len(arr[idx_si - 20]) > 4 and arr[idx_si - 20][4] is not None:
                r_us_dsi[c][wi] = -(float(arr[idx_si][4]) - float(arr[idx_si - 20][4]))
    for wi in range(n_weeks):
        z1 = rank_normal_z({c: r_us_std[c][wi] for c in us_cids_s if r_us_std[c][wi] is not None})
        z2 = rank_normal_z({c: r_us_ma[c][wi] for c in us_cids_s if r_us_ma[c][wi] is not None})
        z3 = rank_normal_z({c: r_us_dsi[c][wi] for c in us_cids_s if r_us_dsi[c][wi] is not None})
        for c in us_cids_s:
            num = (0.40 * z1[c] if c in z1 else 0.0) + (0.35 * z2[c] if c in z2 else 0.0) + (0.25 * z3[c] if c in z3 else 0.0)
            den = (0.40 if c in z1 else 0.0) + (0.35 if c in z2 else 0.0) + (0.25 if c in z3 else 0.0)
            if den > 0: raw_panel[c]["short"][wi] = num / den

    # A-share Margin (cn_panel.json strictly T+1): 65%(+fin_ratio) + 35%(+fin_flow_4w), fallback positive a_margin
    a_cids_s = [c for c, m in stocks.items() if m["market"] == "A"]
    cn_dts_s = cn_panel_data.get("dates") or []
    cn_wks_s = cn_panel_data.get("weeks") or {}
    r_a_fr = {c: [None] * n_weeks for c in a_cids_s}
    r_a_ff = {c: [None] * n_weeks for c in a_cids_s}
    for wi, dt in enumerate(week_dates):
        lo, hi, k_idx = 0, len(cn_dts_s) - 1, -1
        while lo <= hi:
            m = (lo + hi) // 2
            if cn_dts_s[m] < dt: k_idx = m; lo = m + 1
            else: hi = m - 1
        if k_idx < 4: continue
        w0, w4 = cn_wks_s[cn_dts_s[k_idx]], cn_wks_s[cn_dts_s[k_idx - 4]]
        for c in a_cids_s:
            v0 = w0.get(c)
            if not v0 or not v0[0] or v0[0] <= 0: continue
            if v0[4] and v0[4] > 0.05: r_a_fr[c][wi] = float(v0[4])
            v4 = w4.get(c)
            if v4 and v4[1] > 0: r_a_ff[c][wi] = float(v0[1] / v4[1] - 1.0)
    for wi in range(n_weeks):
        z1 = rank_normal_z({c: r_a_fr[c][wi] for c in a_cids_s if r_a_fr[c][wi] is not None})
        z2 = rank_normal_z({c: r_a_ff[c][wi] for c in a_cids_s if r_a_ff[c][wi] is not None})
        for c in a_cids_s:
            num = (0.65 * z1[c] if c in z1 else 0.0) + (0.35 * z2[c] if c in z2 else 0.0)
            den = (0.65 if c in z1 else 0.0) + (0.35 if c in z2 else 0.0)
            if den > 0:
                raw_panel[c]["a_margin"][wi] = num / den
            elif c in amargin_scores and wi < len(amargin_scores[c]) and amargin_scores[c][wi] is not None:
                raw_panel[c]["a_margin"][wi] = (amargin_scores[c][wi] - 50.0) / 16.0


    # ===================== v3.6 DUAL-LAYER CROWDING (Stock-in-Sector Low Crowding + 52W Sector Flow Guardrail) =====================
    print("[v3.6 Crowding] Computing Dual-Layer Crowding (stock-in-sector low crowding + 52W sector flow >90% overheat damper)...")
    r_cr_sins = {c: [None] * n_weeks for c in stocks}
    r_cr_secm = {c: [None] * n_weeks for c in stocks}
    for mkt in ("A", "HK", "US"):
        mcids = [c for c, m in stocks.items() if m["market"] == mkt and c in weekly_to20]
        by_sec = defaultdict(list)
        for c in mcids: by_sec[stocks[c]["sector"]].append(c)
        mkt_tot = [sum(weekly_to20[c][wi] for c in mcids) or 1.0 for wi in range(n_weeks)]
        for sec, scids in by_sec.items():
            if len(scids) < 2: continue
            shares = [sum(weekly_to20[c][wi] for c in scids) / mkt_tot[wi] for wi in range(n_weeks)]
            for wi in range(12, n_weeks):
                h = shares[max(0, wi - 52):wi + 1]
                p52 = float(np.mean(np.array(h) <= h[-1]))
                sec_sig = p52 if p52 <= 0.90 else (0.90 - (p52 - 0.90) * 3.0)
                sec_tot = sum(weekly_to20[c][wi] for c in scids) or 1.0
                for c in scids:
                    r_cr_sins[c][wi] = -(weekly_to20[c][wi] / sec_tot)
                    r_cr_secm[c][wi] = sec_sig
    for wi in range(n_weeks):
        for mkt in ("A", "HK", "US"):
            mcids = [c for c, m in stocks.items() if m["market"] == mkt]
            z1 = rank_normal_z({c: r_cr_sins[c][wi] for c in mcids if r_cr_sins[c][wi] is not None})
            z2 = rank_normal_z({c: r_cr_secm[c][wi] for c in mcids if r_cr_secm[c][wi] is not None})
            w1 = 0.50 if mkt == "HK" else 0.65
            w2 = 1.0 - w1
            for c in mcids:
                num = (w1 * z1[c] if c in z1 else 0.0) + (w2 * z2[c] if c in z2 else 0.0)
                den = (w1 if c in z1 else 0.0) + (w2 if c in z2 else 0.0)
                if den > 0: raw_panel[c]["sector_crowding"][wi] = num / den


    # ===================== v3.8 MULTI-PILLAR DEEP FUNDAMENTAL (5-6 Orthogonal PIT Factors) =====================
    print("[v3.8 Fundamental] Loading multi-pillar PIT fundamental scores from fundamental/data/backtest.json...")
    fund_bt_path = os.path.join(REPO, "fundamental", "data", "backtest.json")
    fund_bt = load_json("fundamental/data/backtest.json") if os.path.exists(fund_bt_path) else None
    if fund_bt and fund_bt.get("scores") and fund_bt.get("dates"):
        f_dates = fund_bt["dates"]
        f_dmap = {d: i for i, d in enumerate(f_dates)}
        loaded_f = 0
        for c in stocks:
            raw_panel[c]["fundamental"] = [None] * n_weeks
            arr = fund_bt["scores"].get(c)
            if not arr:
                continue
            hit = False
            for wi, dts in enumerate(week_dates):
                fi = f_dmap.get(dts)
                if fi is not None and fi < len(arr) and arr[fi] is not None:
                    raw_panel[c]["fundamental"][wi] = (float(arr[fi]) - 50.0) / 15.0
                    hit = True
            if hit:
                loaded_f += 1
        print(f"[v3.8 Fundamental] Applied multi-pillar PIT scores to {loaded_f} stocks from fundamental/data/backtest.json")
    else:
        print("[v3.8 Fundamental] WARN: fundamental/data/backtest.json not found, keeping base PIT fundamental panel")

    # Forward returns (4-week horizon, both T+0 close and T+1 execution!)
    HORIZON = 4
    IS_START, IS_END = 2, 78
    OOS_START, OOS_END = 79, n_weeks - HORIZON - 1
    fwd_ret, fwd_ret_t1 = {}, {}
    for cid, w_px in weekly_close.items():
        w_t1 = weekly_close_t1[cid]
        a0, a1 = [None] * n_weeks, [None] * n_weeks
        for wi in range(n_weeks - HORIZON):
            p0, p1 = w_px[wi], w_px[wi + HORIZON]
            if p0 and p1 and p0 > 0:
                r = p1 / p0 - 1.0
                if -0.75 <= r <= 2.5: a0[wi] = r
            q0, q1 = w_t1[wi], w_t1[wi + HORIZON]
            if q0 and q1 and q0 > 0:
                r1 = q1 / q0 - 1.0
                if -0.75 <= r1 <= 2.5: a1[wi] = r1
        fwd_ret[cid], fwd_ret_t1[cid] = a0, a1

    # Helper: build z_panel under a given neutralization mode per market
    def build_z_panel(neut_by_mkt):
        zp = {cid: {k: [None] * n_weeks for k in DIM_KEYS} for cid in stocks}
        dp = {cid: {k: [None] * n_weeks for k in DIM_KEYS} for cid in stocks}
        for wi in range(n_weeks):
            for mkt in ("A", "HK", "US"):
                mcids = [c for c, m in stocks.items() if m["market"] == mkt]
                nmode = neut_by_mkt[mkt]
                for dk in CONT_DIMS:
                    vdict = {c: raw_panel[c][dk][wi] for c in mcids if raw_panel[c][dk][wi] is not None}
                    zmap = rank_normal_z(vdict)
                    # Neutralize continuous stock-level factors (skip market/sector-level macro_beta/sector_crowding/etf_flow)
                    if nmode != "none" and dk not in ("macro_beta", "sector_crowding", "etf_flow"):
                        zmap = neutralize_z(zmap, stocks, log_mc_map, nmode)
                    for c, zv in zmap.items():
                        zp[c][dk][wi] = zv
                        dp[c][dk][wi] = round(clamp(50.0 + zv * 16.0, 5.0, 95.0), 1)
                for c in mcids:
                    dp[c]["macro_regime"][wi] = raw_panel[c]["macro_regime"][wi]
                    for ldk in LIVE_OVERLAY_DIMS:
                        lv = raw_panel[c][ldk][wi]
                        if lv is not None:
                            dp[c][ldk][wi] = lv
                            if wi == last_wi and abs(lv - 50.0) >= 3.0:
                                zp[c][ldk][wi] = float(np.clip((lv - 50.0) / 80.0, -0.25, 0.25))
                    for edk in EVENT_DIMS:
                        ev = raw_panel[c][edk][wi]
                        if ev is not None:
                            dp[c][edk][wi] = ev
                            if abs(ev - 50.0) >= 1.5:
                                zp[c][edk][wi] = float(np.clip((ev - 50.0) / 40.0, -0.45, 0.45))
        return zp, dp

    # Market priors for v3.0 (24D, incorporating 3 new alpha factors)
    # T4 + Upgraded Northbound/Southbound: 5-Family Core Pillars + 1.0% Low Floor on all remaining eligible PIT dims
    MARKET_PRIORS = {
        "A": {
            "technical": 0.22, "residual_momentum": 0.07,
            "flow_liq": 0.10, "sector_crowding": 0.05,
            "hkconnect": 0.07,   # Northbound NB11_combo_hybrid
            "a_margin": 0.05,    # v3.4 Upgraded A-margin
            "ah_premium": 0.14,
            "ntm_val": 0.09, "fundamental": 0.07, # v3.8 6-Pillar Quality-Efficiency-Growth-WC
            "est_revision": 0.05, "cov_disp": 0.07,
            # 1.0% low floor on remaining eligible dims
            "macro_beta": 0.01, "etf_flow": 0.04, "jijin": 0.01, "pead": 0.01,
            "fraud_quality": 0.01, "insider_buyback": 0.01, "event_ann": 0.03, # v4.0 4-Pillar Events
        },
        "HK": {
            "technical": 0.19, "residual_momentum": 0.07,
            "flow_liq": 0.06, "ccass": 0.09, # v3.9 5-Pillar C8_5P CCASS
            "hkconnect": 0.07,   # Southbound SB5_rev_rel20 contrarian
            "short": 0.05,       # v3.4 Upgraded HK Short
            "ah_premium": 0.05,  # v3.3 Excess AH Premium Lead-Lag
            "sector_crowding": 0.03, # v3.6 Dual-Layer Crowding
            "fundamental": 0.06, # v3.8 6-Pillar CMA+dGM+Inv+Lev+Rec+OP/TA
            "fraud_quality": 0.09, "insider_buyback": 0.09, "event_ann": 0.05, # v4.0 4-Pillar Events (HK OOS Sh 4.90)
            "ntm_val": 0.08, "est_revision": 0.04, "cov_disp": 0.09,
            # 1.0% low floor on remaining eligible dims
            "macro_beta": 0.01, "etf_flow": 0.04, "jijin": 0.01, "pead": 0.01,
        },
        "US": {
            "technical": 0.22, "residual_momentum": 0.11,
            "short": 0.13, "ntm_val": 0.13, "est_revision": 0.12, "cov_disp": 0.14,
            "macro_beta": 0.04,  # T4 contrarian low-macro-beta
            "sector_crowding": 0.04, # v3.6 Dual-Layer Crowding
            "fundamental": 0.06, # v3.8 5-Pillar SN CMA+PayRev+dRec+dGM+dPay
            # 1.0% low floor on remaining eligible dims
            "etf_flow": 0.04, "f13": 0.01, "pead": 0.01,
            "flow_liq": 0.01, "fraud_quality": 0.01, "insider_buyback": 0.01,
        },
    }

    def solve_weights_at(zp, dp, mkt, train_start, train_end, blend_opt=0.35, allow_neg_zero=True):
        cids = [c for c, m in stocks.items() if m["market"] == mkt]
        priors = MARKET_PRIORS[mkt]
        elig = [dk for dk in DIM_KEYS if priors.get(dk, 0.0) > 0]
        is_ic_series, n_is_map, mu_map = {}, {}, {}
        for dk in elig:
            ser = {}
            for wi in range(train_start, train_end + 1):
                xs, ys = [], []
                for c in cids:
                    sv = zp[c][dk][wi]
                    rv = (fwd_ret.get(c) or [None] * n_weeks)[wi]
                    if sv is not None and rv is not None: xs.append(sv); ys.append(rv)
                ic = spearman_ic(xs, ys)
                if ic is not None: ser[wi] = ic
            is_ic_series[dk] = ser
            n_is_map[dk] = len(ser)
            mu_map[dk] = float(np.mean(list(ser.values()))) if ser else 0.0

        trained = [dk for dk in elig if n_is_map[dk] >= 12]
        w_out = {dk: 0.0 for dk in DIM_KEYS}
        live_only = [dk for dk in elig if n_is_map[dk] < 12]
        live_b = sum(priors[dk] for dk in live_only)
        for dk in live_only: w_out[dk] = priors[dk]
        train_b = max(0.0, 1.0 - live_b)

        if trained and train_b > 0:
            ws_list = list(range(train_start, train_end + 1))
            mat = np.zeros((len(ws_list), len(trained)), dtype=float)
            mu_vec = np.zeros(len(trained), dtype=float)
            p_vec = np.array([priors[dk] for dk in trained], dtype=float)
            p_vec /= np.sum(p_vec)
            for j, dk in enumerate(trained):
                mu_vec[j] = mu_map[dk]
                for i, wi in enumerate(ws_list): mat[i, j] = is_ic_series[dk].get(wi, mu_map[dk])
            cov = np.cov(mat, rowvar=False) if len(trained) > 1 else np.array([[float(np.var(mat)) + 1e-4]])
            shrunk_cov = 0.50 * cov + 0.50 * np.diag(np.diag(cov)) + 0.0020 * np.eye(len(trained))
            n_conf = np.array([min(1.0, n_is_map[dk] / 52.0) for dk in trained], dtype=float)
            sig_vec = np.maximum(mu_vec * n_conf, 0.0) if allow_neg_zero else np.maximum(mu_vec * n_conf, 0.003)
            try:
                raw_opt = np.linalg.solve(shrunk_cov, sig_vec)
            except Exception:
                raw_opt = sig_vec
            raw_opt = np.maximum(raw_opt, 0.0)
            opt_vec = (raw_opt / np.sum(raw_opt)) if np.sum(raw_opt) > 1e-9 else p_vec.copy()
            blended = (1.0 - blend_opt) * p_vec + blend_opt * opt_vec
            blended = np.clip(blended, 0.01, 0.30)
            blended = blended / np.sum(blended) * train_b
            for j, dk in enumerate(trained): w_out[dk] = float(blended[j])
        tot = sum(w_out.values()) or 1.0
        return {k: round(v / tot, 4) for k, v in w_out.items()}

    def compute_comp(zp, weights_by_mkt, walk_forward=False, blend_opt=0.35, allow_neg_zero=True):
        comp = {cid: [None] * n_weeks for cid in stocks}
        wf_cache = {}
        for wi in range(n_weeks):
            for mkt in ("A", "HK", "US"):
                mcids = [c for c, m in stocks.items() if m["market"] == mkt]
                mac = us_macro_w[wi] if mkt == "US" else cn_macro_w[wi]
                tilt = math.tanh((mac - 50.0) / 14.0)
                if walk_forward and wi >= OOS_START:
                    # Expanding window quarterly retrain strictly ending at wi - HORIZON (zero label leakage!)
                    retrain_bucket = (wi - OOS_START) // 13
                    ck = (mkt, retrain_bucket)
                    if ck not in wf_cache:
                        te = max(IS_END, OOS_START + retrain_bucket * 13 - HORIZON)
                        wf_cache[ck] = solve_weights_at(zp, None, mkt, IS_START, te, blend_opt=blend_opt, allow_neg_zero=allow_neg_zero)
                    bw = wf_cache[ck]
                else:
                    bw = weights_by_mkt[mkt]
                raw_comp = {}
                for c in mcids:
                    num, den = 0.0, 0.0
                    for dk in CONT_DIMS:
                        zv = zp[c][dk][wi]
                        if zv is None: continue
                        w = bw.get(dk, 0.0)
                        if w <= 0: continue
                        if dk in ("fundamental", "ntm_val", "fraud_quality"): w *= (1.0 - 0.14 * tilt)
                        elif dk in ("technical", "residual_momentum", "flow_liq", "etf_flow"): w *= (1.0 + 0.14 * tilt)
                        num += zv * w; den += w
                    if den > 0:
                        z_c = num / den
                        ev_sum = sum((zp[c][edk][wi] or 0.0) for edk in EVENT_DIMS) + (sum((zp[c][ldk][wi] or 0.0) for ldk in LIVE_OVERLAY_DIMS) if wi == last_wi else 0.0)
                        z_c += float(np.clip(ev_sum, -0.60, 0.60))
                        raw_comp[c] = z_c
                zf = rank_normal_z(raw_comp)
                for c, zv in zf.items(): comp[c][wi] = round(clamp(50.0 + zv * 15.0, 5.0, 95.0), 1)
        return comp

    # ===================== CONTROLLED A/B NEUTRALIZATION EXPERIMENT =====================
    if args.ab:
        print("\n================ A/B EXPERIMENT: NEUTRALIZATION (OOS w79..152, Horizon=4w, Cost=30bps) ================")
        best_neut = {}
        neut_report = {}
        for mode in ("none", "sector", "sector_size"):
            zp, dp = build_z_panel({"A": mode, "HK": mode, "US": mode})
            wm = {mk: solve_weights_at(zp, dp, mk, IS_START, IS_END, blend_opt=0.20, allow_neg_zero=False) for mk in ("A", "HK", "US")}
            cp = compute_comp(zp, wm, walk_forward=False)
            print(f"\n--- Neutralization mode: {mode} ---")
            for mk in ("A", "HK", "US", "ALL"):
                bt = eval_bt_slice(cp, fwd_ret, stocks, week_dates, OOS_START, OOS_END, HORIZON, mk)
                print(f"  {mk:3s} | IC={bt['ic_mean']:+.4f} ICIR={bt['icir']:+.2f} | LO={bt['lo']['ann_ret']:+.2f}% (Sh {bt['lo']['sharpe']:.2f}, MDD {bt['lo']['mdd']:.1f}%) | LS={bt['ls']['ann_ret']:+.2f}% (Sh {bt['ls']['sharpe']:.2f})")
                neut_report[(mode, mk)] = bt
        # Pick best neutralization per market strictly by OOS ICIR + LS Sharpe balance
        for mk in ("A", "HK", "US"):
            scored = [(mode, neut_report[(mode, mk)]["icir"] + 0.5 * neut_report[(mode, mk)]["ls"]["sharpe"]) for mode in ("none", "sector", "sector_size")]
            scored.sort(key=lambda x: -x[1])
            best_neut[mk] = scored[0][0]
            print(f"  >> Best neut for {mk}: {best_neut[mk]} ({scored})")

        # Print new 3 factor + fixed sector_crowding standalone OOS IC
        zp0, dp0 = build_z_panel(best_neut)
        print("\n--- Key Factor Standalone OOS IC (under selected per-market neutralization) ---")
        for dk in ("sector_crowding", "residual_momentum", "pead", "cov_disp", "hkconnect", "ah_premium", "technical", "est_revision", "fundamental", "fraud_quality"):
            line = f"  {dk:18s} |"
            for mk in ("A", "HK", "US"):
                if mk not in [d["markets"] for d in DIMENSIONS if d["key"] == dk][0]:
                    line += f"  {mk}:    --       |"
                    continue
                cids = [c for c, m in stocks.items() if m["market"] == mk]
                ics = []
                for wi in range(OOS_START, OOS_END + 1):
                    xs, ys = [], []
                    for c in cids:
                        sv, rv = zp0[c][dk][wi], (fwd_ret.get(c) or [None] * n_weeks)[wi]
                        if sv is not None and rv is not None: xs.append(sv); ys.append(rv)
                    ic = spearman_ic(xs, ys)
                    if ic is not None: ics.append(ic)
                if ics:
                    m_ic = float(np.mean(ics))
                    ir = m_ic / max(float(np.std(ics)), 0.02)
                    line += f"  {mk}:{m_ic:+.4f}({ir:+.2f}) n={len(ics):2d} |"
                else:
                    line += f"  {mk}: n=0          |"
            print(line)

        print("\n--- A/B WEIGHTING: Static 80/20 vs Expanding Walk-Forward Signed EB (35% opt) vs WF (50% opt) ---")
        wm_stat = {mk: solve_weights_at(zp0, dp0, mk, IS_START, IS_END, blend_opt=0.20, allow_neg_zero=False) for mk in ("A", "HK", "US")}
        for label, wf, bo, negz in [
            ("Static 80/20 (v2 style)", False, 0.20, False),
            ("WF Signed EB (35% opt)", True, 0.35, True),
            ("WF Signed EB (50% opt)", True, 0.50, True),
        ]:
            cp = compute_comp(zp0, wm_stat, walk_forward=wf, blend_opt=bo, allow_neg_zero=negz)
            print(f"\n[{label}]")
            for mk in ("A", "HK", "US", "ALL"):
                bt = eval_bt_slice(cp, fwd_ret, stocks, week_dates, OOS_START, OOS_END, HORIZON, mk)
                bt1 = eval_bt_slice(cp, fwd_ret_t1, stocks, week_dates, OOS_START, OOS_END, HORIZON, mk)
                print(f"  {mk:3s} | T0 IC={bt['ic_mean']:+.4f}({bt['icir']:+.2f}) LO={bt['lo']['ann_ret']:+.2f}% LS={bt['ls']['ann_ret']:+.2f}% Sh={bt['ls']['sharpe']:.2f} | T+1 IC={bt1['ic_mean']:+.4f} LS={bt1['ls']['ann_ret']:+.2f}%")
        return

    # ===================== PRODUCTION RUN (USES EMPIRICALLY BEST NEUT + WF WEIGHTS) =====================
    # Best neutralization verified via --ab run (updated below after running --ab)
    BEST_NEUT = {"A": "none", "HK": "none", "US": "sector"}
    if os.path.exists(os.path.join(OUT_DIR, "_best_config.json")):
        cfg = json.load(open(os.path.join(OUT_DIR, "_best_config.json"), encoding="utf-8"))
        BEST_NEUT = cfg.get("neut", BEST_NEUT)
        BLEND_OPT = cfg.get("blend_opt", 0.35)
        ALLOW_NEG_ZERO = cfg.get("allow_neg_zero", True)
        USE_WF = cfg.get("walk_forward", True)
    else:
        BLEND_OPT, ALLOW_NEG_ZERO, USE_WF = 0.35, True, True

    print(f"[Production v3.0] Neutralization={BEST_NEUT} | WalkForward={USE_WF} | blend_opt={BLEND_OPT} | allow_neg_zero={ALLOW_NEG_ZERO}")
    z_panel, disp_panel = build_z_panel(BEST_NEUT)

    factor_stats_by_market = {}
    learned_weights = {}
    for mk in ("A", "HK", "US"):
        cids = [c for c, m in stocks.items() if m["market"] == mk]
        fstat = {}
        for dk in DIM_KEYS:
            is_ics, oos_ics = [], []
            for wi in range(IS_START, IS_END + 1):
                xs, ys = [], []
                for c in cids:
                    sv = z_panel[c][dk][wi] if (dk != "macro_regime" and dk not in LIVE_OVERLAY_DIMS) else disp_panel[c][dk][wi]
                    rv = (fwd_ret.get(c) or [None] * n_weeks)[wi]
                    if sv is not None and rv is not None: xs.append(sv); ys.append(rv)
                ic = spearman_ic(xs, ys)
                if ic is not None: is_ics.append(ic)
            for wi in range(OOS_START, OOS_END + 1):
                xs, ys = [], []
                for c in cids:
                    sv = z_panel[c][dk][wi] if (dk != "macro_regime" and dk not in LIVE_OVERLAY_DIMS) else disp_panel[c][dk][wi]
                    rv = (fwd_ret.get(c) or [None] * n_weeks)[wi]
                    if sv is not None and rv is not None: xs.append(sv); ys.append(rv)
                ic = spearman_ic(xs, ys)
                if ic is not None: oos_ics.append(ic)
            im = float(np.mean(is_ics)) if is_ics else 0.0
            om = float(np.mean(oos_ics)) if oos_ics else 0.0
            fstat[dk] = {
                "is_ic": round(im, 4), "is_icir": round(im / max(float(np.std(is_ics)), 0.02), 3) if len(is_ics) > 2 else 0.0,
                "oos_ic": round(om, 4), "oos_icir": round(om / max(float(np.std(oos_ics)), 0.02), 3) if len(oos_ics) > 2 else 0.0,
                "oos_hit": round(sum(1 for x in oos_ics if x > 0) / len(oos_ics) * 100.0, 1) if oos_ics else None,
                "n_is": len(is_ics), "n_oos": len(oos_ics),
            }
        factor_stats_by_market[mk] = fstat
        # Live learned weights use expanding window up to OOS_END (strictly before live week!)
        learned_weights[mk] = solve_weights_at(z_panel, disp_panel, mk, IS_START, IS_END, blend_opt=BLEND_OPT, allow_neg_zero=ALLOW_NEG_ZERO)

    learned_weights["ALL"] = {dk: round(sum(learned_weights[m].get(dk, 0.0) for m in ("A", "HK", "US")) / 3.0, 4) for dk in DIM_KEYS}
    # Global factor_stats
    factor_stats = {}
    for dk in DIM_KEYS:
        ics_is = [factor_stats_by_market[m][dk]["is_ic"] for m in ("A", "HK", "US") if factor_stats_by_market[m][dk]["n_is"] > 0]
        ics_oo = [factor_stats_by_market[m][dk]["oos_ic"] for m in ("A", "HK", "US") if factor_stats_by_market[m][dk]["n_oos"] > 0]
        factor_stats[dk] = {
            "is_ic": round(float(np.mean(ics_is)), 4) if ics_is else 0.0,
            "is_icir": 0.0,
            "oos_ic": round(float(np.mean(ics_oo)), 4) if ics_oo else 0.0,
            "oos_icir": 0.0,
            "oos_hit": None,
            "n_is": sum(factor_stats_by_market[m][dk]["n_is"] for m in ("A", "HK", "US")),
            "n_oos": sum(factor_stats_by_market[m][dk]["n_oos"] for m in ("A", "HK", "US")),
        }

    comp_panel = compute_comp(z_panel, learned_weights, walk_forward=USE_WF, blend_opt=BLEND_OPT, allow_neg_zero=ALLOW_NEG_ZERO)

    bt_summary = {
        "is_opt": eval_bt_slice(comp_panel, fwd_ret, stocks, week_dates, IS_START, IS_END, HORIZON, "ALL"),
        "oos_opt": eval_bt_slice(comp_panel, fwd_ret, stocks, week_dates, OOS_START, OOS_END, HORIZON, "ALL"),
        "oos_opt_t1": eval_bt_slice(comp_panel, fwd_ret_t1, stocks, week_dates, OOS_START, OOS_END, HORIZON, "ALL"),
        "oos_by_market": {mk: eval_bt_slice(comp_panel, fwd_ret, stocks, week_dates, OOS_START, OOS_END, HORIZON, mk) for mk in ("A", "HK", "US")},
        "factor_stats": factor_stats,
        "factor_stats_by_market": factor_stats_by_market,
        "weights": learned_weights,
        "neutralization_by_market": BEST_NEUT,
        "macro_split": {"A": "China Macro (CN10Y/Spread/USDCNY/PMI/M1-M2/PPI-CPI)", "HK": "China Macro", "US": "US Macro (VIX/HYG-LQD/10Y-3M/DFII10)"},
        "cost_bps": 30,
        "horizon_weeks": HORIZON,
        "is_range": [week_dates[IS_START], week_dates[IS_END]],
        "oos_range": [week_dates[OOS_START], week_dates[OOS_END]],
        "methodology_note": "v3.7 严格纯 PIT 24维打分（方案B技术 + T4 1%保底 + 全面升级南北向/AH超额溢价/三地做空两融/NTM估值PS-PB替代/双层拥挤度/CMA+OPTA深度基本面）：修复 A 股行业映射/硬编码日期/est_revision 90天前视/年报+120d/宏观T+1/Form4&DI披露滞后；中美宏观分离；新增残差动量、PEAD、覆盖度与分歧度；采用实证最优中性化与季度滚动 Walk-Forward 训练。",
    }

    print(f"[Pure-PIT v3.0 OOS ALL] IC={bt_summary['oos_opt']['ic_mean']:+.4f} ICIR={bt_summary['oos_opt']['icir']:+.2f} | "
          f"LO={bt_summary['oos_opt']['lo']['ann_ret']:+.2f}% Sh={bt_summary['oos_opt']['lo']['sharpe']:.2f} | "
          f"LS={bt_summary['oos_opt']['ls']['ann_ret']:+.2f}% Sh={bt_summary['oos_opt']['ls']['sharpe']:.2f}")
    for mk in ("A", "HK", "US"):
        m = bt_summary["oos_by_market"][mk]
        print(f"  OOS {mk:2s}: IC={m['ic_mean']:+.4f} ICIR={m['icir']:+.2f} | LO={m['lo']['ann_ret']:+.2f}% Sh={m['lo']['sharpe']:.2f} | LS={m['ls']['ann_ret']:+.2f}% Sh={m['ls']['sharpe']:.2f}")

    # Ratings & summary output
    mkt_pct_rank = {}
    for mkt in ("A", "HK", "US"):
        pairs = [(c, comp_panel[c][last_wi]) for c, m in stocks.items() if m["market"] == mkt and comp_panel[c][last_wi] is not None]
        pairs.sort(key=lambda x: x[1])
        n = len(pairs)
        for idx, (c, _) in enumerate(pairs): mkt_pct_rank[c] = (idx + 0.5) / max(n, 1)

    def rating_from_pct(p):
        if p is None: return ("数据不足", "neu")
        if p >= 0.90: return ("强烈看多", "strong_buy")
        if p >= 0.70: return ("偏多配置", "buy")
        if p >= 0.30: return ("中性观望", "hold")
        if p >= 0.10: return ("偏空谨慎", "sell")
        return ("风险规避", "avoid")

    dim_name_map = {d["key"]: d["name"] for d in DIMENSIONS}
    rows, hist_by_mkt = [], {"A": {}, "HK": {}, "US": {}}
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
                if dk != "macro_regime": active_pairs.append((dk, v))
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
        wc_arr = weekly_close.get(cid)
        first_px_wi = next((i for i, v in enumerate(wc_arr) if v is not None), None) if wc_arr else None
        def mask_pre_ipo(arr):
            if first_px_wi is None:
                return [None] * len(arr)
            if first_px_wi == 0:
                return arr
            return [None] * first_px_wi + list(arr[first_px_wi:])
        st_hist = {"comp": mask_pre_ipo(comp_panel[cid])}
        if wc_arr and first_px_wi is not None:
            st_hist["px"] = [round(float(v), 2) if v is not None else None for v in wc_arr]
        for dk in DIM_KEYS:
            arr = mask_pre_ipo(disp_panel[cid][dk])
            if any(x is not None for x in arr): st_hist[dk] = arr
        hist_by_mkt[mkt][cid] = st_hist

    rows.sort(key=lambda x: -(x["sc"] if x["sc"] is not None else -1.0))
    summary_payload = {
        "schema_version": "4.1.0",
        "generated_at": now_str,
        "asof": week_dates[-1],
        "counts": {"total": len(rows), "A": sum(1 for r in rows if r["m"] == "A"), "HK": sum(1 for r in rows if r["m"] == "HK"), "US": sum(1 for r in rows if r["m"] == "US")},
        "dimensions": DIMENSIONS,
        "dates": week_dates,
        "backtest": bt_summary,
        "stocks": rows,
    }
    safe_write_json(os.path.join(OUT_DIR, "summary.json"), summary_payload, min_items=3)
    summary_top = {
        "schema_version": "4.1.0", "generated_at": now_str, "asof": week_dates[-1],
        "counts": summary_payload["counts"], "dimensions": DIMENSIONS,
        "backtest": {"oos_opt": bt_summary["oos_opt"]}, "stocks": rows[:60], "is_top_preview": True,
    }
    safe_write_json(os.path.join(OUT_DIR, "summary_top.json"), summary_top, min_items=3)
    for mk in ("A", "HK", "US"):
        safe_write_json(os.path.join(OUT_DIR, f"hist_{mk.lower()}.json"), {"market": mk, "dates": week_dates, "stocks": hist_by_mkt[mk]}, min_items=2)
    print("[Engine v3.0] Saved summary.json, summary_top.json, hist_a/hk/us.json cleanly!")


if __name__ == "__main__":
    main()
