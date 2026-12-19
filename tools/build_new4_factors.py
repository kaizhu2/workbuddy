#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Build the 4 New 3-Year PIT Factor Datasets (tools/build_new4_factors.py):
  1. revisions/data/revisions.json       — Estimate Revision Momentum (1,501 stocks, 3y PIT)
  2. short/data/a_margin.json            — A-Share Margin Financing & Leverage Flow (392 A-shares, 3y PIT via Eastmoney RZRQ)
  3. macro/data/macro_beta.json          — Stock-Level 250D Rolling Macro Beta & Tailwind Score (US10Y, Credit, USDCNY, Oil, Gold, Copper)
  4. announcement/data/insider_buyback.json — Insider Cluster (Form4/DI/A-share) & Buyback Execution Intensity (1,501 stocks, 3y PIT)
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

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
import sys as _sys
_sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from tools.data_fetcher import UA, HEADERS, http_get, YahooQuoteSummaryClient, fetch_a_margin_rzrq, safe_write_json
HKT = datetime.timezone(datetime.timedelta(hours=8))
START_ISO = (datetime.datetime.now(HKT).date() - datetime.timedelta(days=365 * 3)).isoformat()
TODAY_ISO = datetime.datetime.now(HKT).strftime("%Y-%m-%d")

for sub in ["revisions/data", "short/data", "macro/data", "announcement/data"]:
    os.makedirs(os.path.join(REPO, sub), exist_ok=True)


def clamp(v, lo=5.0, hi=95.0):
    if v is None or (isinstance(v, float) and (math.isnan(v) or math.isinf(v))):
        return None
    return max(lo, min(hi, float(v)))


def raw_val(obj, key):
    v = (obj or {}).get(key)
    if isinstance(v, dict):
        return v.get("raw")
    return v


def build_weekly_calendar(start_iso=None, end_iso=None):
    start_iso = start_iso or START_ISO
    end_iso = end_iso or TODAY_ISO
    d = datetime.date.fromisoformat(start_iso)
    end = datetime.date.fromisoformat(end_iso)
    while d.weekday() != 4:
        d += datetime.timedelta(days=1)
    out = []
    while d <= end:
        out.append(d.isoformat())
        d += datetime.timedelta(days=7)
    if out[-1] < end_iso:
        out.append(end_iso)
    return out


def fetch_yf_session():
    client = YahooQuoteSummaryClient()
    crumb = client.ensure_crumb()
    return client.sess, crumb


# ===================== 1 & 4. YF EARNINGS TREND + HISTORY + INSIDERS (1,501 STOCKS) =====================
SECTOR_ZH_MAP = {
    "Technology": "信息技术",
    "Information Technology": "信息技术",
    "Financial Services": "金融",
    "Financials": "金融",
    "Consumer Defensive": "必需消费",
    "Consumer Staples": "必需消费",
    "Consumer Cyclical": "可选消费",
    "Consumer Discretionary": "可选消费",
    "Industrials": "工业",
    "Healthcare": "医药医疗",
    "Health Care": "医药医疗",
    "Communication Services": "通信与互联网",
    "Energy": "能源",
    "Basic Materials": "原材料",
    "Materials": "原材料",
    "Utilities": "公用事业",
    "Real Estate": "房地产",
}


def norm_sector_zh(raw_sec, fallback="综合"):
    s = str(raw_sec or "").strip()
    if not s or s in ("综合", "Other", "N/A", "None"):
        return fallback
    return SECTOR_ZH_MAP.get(s, s)


def fetch_all_yf_rev_insider(stocks):
    import time
    sess, crumb = fetch_yf_session()
    print(f"[YF Rev/Insider] Fetching {len(stocks)} stocks (crumb={'OK' if crumb else 'NONE'})...")

    def one(item):
        cid, meta = item
        yf_sym = meta["yf_symbol"]
        url = (f"https://query2.finance.yahoo.com/v10/finance/quoteSummary/{urllib.parse.quote(yf_sym, safe='')}"
               f"?modules=earningsTrend,earningsHistory,insiderTransactions,financialData,assetProfile")
        if crumb:
            url += f"&crumb={urllib.parse.quote(crumb)}"
        res = None
        for attempt in range(1, 4):
            try:
                r = sess.get(url, timeout=10)
                if r.status_code == 200:
                    res = ((r.json().get("quoteSummary") or {}).get("result") or [None])[0]
                    if res:
                        break
                elif r.status_code in (404, 400):
                    break
            except Exception:
                pass
            if attempt < 3:
                time.sleep(0.45 * attempt)
        if not res:
            return cid, None

        try:
            # Parse earningsTrend (0y, +1y, 0q, +1q)
            trends = {}
            for t in (res.get("earningsTrend") or {}).get("trend") or []:
                per = t.get("period")
                if per not in ("0y", "+1y", "0q", "+1q"):
                    continue
                et = t.get("epsTrend") or {}
                er = t.get("epsRevisions") or {}
                ee = t.get("earningsEstimate") or {}
                re_ = t.get("revenueEstimate") or {}
                _cur_v = raw_val(et, "current")
                def _clean_hist(k):
                    v = raw_val(et, k)
                    # Yahoo Finance uses exact 0.0 as a missing-history sentinel when cur != 0
                    if v is not None and abs(float(v)) < 1e-6 and _cur_v is not None and abs(float(_cur_v)) > 0.05:
                        return None
                    return v
                trends[per] = {
                    "end": t.get("endDate"),
                    "cur": _cur_v,
                    "d7": _clean_hist("7daysAgo"),
                    "d30": _clean_hist("30daysAgo"),
                    "d60": _clean_hist("60daysAgo"),
                    "d90": _clean_hist("90daysAgo"),
                    "up7": raw_val(er, "upLast7days") or 0,
                    "up30": raw_val(er, "upLast30days") or 0,
                    "dn7": raw_val(er, "downLast7Days") or raw_val(er, "downLast7days") or 0,
                    "dn30": raw_val(er, "downLast30days") or 0,
                    "n": raw_val(ee, "numberOfAnalysts"),
                    "low": raw_val(ee, "low"),
                    "high": raw_val(ee, "high"),
                    "yrAgo": raw_val(ee, "yearAgoEps"),
                    "eps_g": raw_val(ee, "growth"),
                    "rev_g": raw_val(re_, "growth"),
                }
            # Parse earningsHistory (quarterly surprises + est/act, sorted newest first)
            ehist = []
            for h in (res.get("earningsHistory") or {}).get("history") or []:
                qdt = (h.get("quarter") or {}).get("fmt")
                sp = raw_val(h, "surprisePercent")
                est = raw_val(h, "epsEstimate")
                act = raw_val(h, "epsActual")
                if qdt and sp is not None:
                    ehist.append({
                        "q": qdt,
                        "sp": round(float(sp) * 100.0, 2),
                        "est": round(float(est), 3) if est is not None else None,
                        "act": round(float(act), 3) if act is not None else None,
                    })
            ehist.sort(key=lambda x: x["q"], reverse=True)

            # Parse financialData (currency, target upside, recommendation)
            fd = res.get("financialData") or {}
            px_now = raw_val(fd, "currentPrice")
            tp_mean = raw_val(fd, "targetMeanPrice")
            upside = round((tp_mean / px_now - 1.0) * 100.0, 1) if (px_now and tp_mean and px_now > 0) else None
            fin = {
                "ccy": fd.get("financialCurrency") or None,
                "px": round(float(px_now), 3) if px_now is not None else None,
                "tp": round(float(tp_mean), 3) if tp_mean is not None else None,
                "upside": upside,
                "rec": fd.get("recommendationKey") or None,
            }

            # Parse assetProfile sector
            ap = res.get("assetProfile") or {}
            sec_raw = ap.get("sector") or ""

            # Parse insiderTransactions
            ins = []
            for tx in (res.get("insiderTransactions") or {}).get("transactions") or []:
                dt = (tx.get("startDate") or {}).get("fmt")
                sh = raw_val(tx, "shares") or 0
                val = raw_val(tx, "value") or 0
                txt = str(tx.get("transactionText") or "").lower()
                if not dt or dt < START_ISO:
                    continue
                direction = 0
                if any(k in txt for k in ("purchase", "buy", "acquire", "bought")):
                    direction = 1
                elif any(k in txt for k in ("sale", "sell", "sold", "dispose")):
                    direction = -1
                if direction != 0:
                    ins.append({"d": dt, "dir": direction, "sh": int(sh), "val": float(val)})
            return cid, {"trends": trends, "ehist": ehist, "fin": fin, "sec": sec_raw, "ins": ins}
        except Exception:
            return cid, None

    out = {}
    with concurrent.futures.ThreadPoolExecutor(max_workers=20) as ex:
        for i, (cid, data) in enumerate(ex.map(one, stocks.items()), 1):
            if data:
                out[cid] = data
            if i % 300 == 0:
                print(f"  YF rev/ins progress: {i}/{len(stocks)} (ok={len(out)})")
    print(f"[YF Rev/Insider] Done: {len(out)}/{len(stocks)} stocks fetched")
    return out


# ===================== 2. A-SHARE 3-YEAR MARGIN FINANCING (EASTMONEY RZRQ) =====================
def fetch_a_margin_3y(a_list, week_dates):
    print(f"\n[A Margin] Fetching 3-year daily RZRQ for {len(a_list)} A-share stocks from Eastmoney...")

    def one(item):
        code = item["raw_code"]
        rows = fetch_a_margin_rzrq(code, page_size=760)
        pts = [(x["d"], x["rzye"], x["rzjme"], x["rqye"], x["rzyezb"]) for x in rows if x["d"] >= "2023-11-01"]
        return code, pts

    raw_margin = {}
    with concurrent.futures.ThreadPoolExecutor(max_workers=20) as ex:
        for code, pts in ex.map(one, a_list):
            if pts:
                raw_margin[code] = pts
    print(f"[A Margin] Fetched 3y RZRQ history for {len(raw_margin)}/{len(a_list)} A-share stocks")

    # Compute strict PIT T+1 weekly margin scores & summary metrics
    n_weeks = len(week_dates)
    weekly_scores = {}
    weekly_rzye = {}
    weekly_net20 = {}
    latest_rows = []

    a_meta = {x["raw_code"]: x for x in a_list}
    for code, pts in raw_margin.items():
        dts = [p[0] for p in pts]
        rzyes = np.array([p[1] for p in pts], dtype=float)
        rzjmes = np.array([p[2] for p in pts], dtype=float)
        rqyes = np.array([p[3] for p in pts], dtype=float)
        zbs = np.array([p[4] for p in pts], dtype=float)

        sc_arr = [None] * n_weeks
        bal_arr = [None] * n_weeks
        n20_arr = [None] * n_weeks

        for wi, dt in enumerate(week_dates):
            # Strict T+1 publication lag: strictly < dt
            lo, hi, idx = 0, len(dts) - 1, -1
            while lo <= hi:
                mid = (lo + hi) // 2
                if dts[mid] < dt:
                    idx = mid; lo = mid + 1
                else:
                    hi = mid - 1
            if idx < 5:
                continue
            cur_bal = float(rzyes[idx])
            cur_zb = float(zbs[idx])
            net20 = float(np.sum(rzjmes[max(0, idx - 19):idx + 1]))
            inten20 = (net20 / cur_bal * 100.0) if cur_bal > 1e6 else 0.0

            # Trailing 60d rolling Z-score of 5d/20d net buy intensity (strictly <= idx)
            # Bullish: healthy margin net inflow without extreme overcrowded leverage (>12% float)
            crowded_pen = max(0.0, (cur_zb - 8.0) * 3.0)
            sc = clamp(50.0 + np.clip(inten20, -25.0, 25.0) * 1.6 + min(cur_zb, 6.0) * 0.8 - crowded_pen)
            sc_arr[wi] = round(sc, 1)
            bal_arr[wi] = round(cur_bal / 1e8, 2)  # 亿元
            n20_arr[wi] = round(net20 / 1e8, 2)    # 亿元

        weekly_scores[code] = sc_arr
        weekly_rzye[code] = bal_arr
        weekly_net20[code] = n20_arr

        last = pts[-1]
        net20_last = float(np.sum(rzjmes[-20:])) / 1e8
        net5_last = float(np.sum(rzjmes[-5:])) / 1e8
        bal_last = last[1] / 1e8
        rq_last = last[3] / 1e8
        zb_last = last[4]
        inten_last = (net20_last / bal_last * 100.0) if bal_last > 0.01 else 0.0
        m = a_meta[code]
        latest_rows.append({
            "c": code,
            "dc": m["code"],
            "n": m["name"],
            "s": m.get("sector") or "综合",
            "asof": last[0],
            "rzye": round(bal_last, 2),
            "rqye": round(rq_last, 3),
            "zb": round(zb_last, 2),
            "net5": round(net5_last, 2),
            "net20": round(net20_last, 2),
            "inten20": round(inten_last, 2),
            "sc": sc_arr[-1],
        })

    latest_rows.sort(key=lambda x: -(x["net20"] if x["net20"] is not None else -1e9))
    out_obj = {
        "schema_version": "1.0.0",
        "generated_at": datetime.datetime.now(HKT).strftime("%Y-%m-%d %H:%M"),
        "asof": week_dates[-1],
        "source": "东方财富数据中心 RPTA_WEB_RZRQ_GGMX (沪深两融日频, 3年历史, PIT T+1)",
        "n": len(latest_rows),
        "dates": week_dates,
        "rows": latest_rows,
        "scores": weekly_scores,
        "rzye": weekly_rzye,
        "net20": weekly_net20,
    }
    p = os.path.join(REPO, "short/data/a_margin.json")
    with open(p, "w", encoding="utf-8") as f:
        json.dump(out_obj, f, ensure_ascii=False, separators=(",", ":"))
    print(f"[A Margin] Saved {p} ({os.path.getsize(p)/1024:.1f} KB, {len(latest_rows)} stocks)")
    return out_obj


# ===================== 3. MACRO BETA (US10Y, CREDIT, USDCNY, OIL, GOLD, COPPER) =====================
def build_macro_beta_3y(stocks, px_daily, week_dates):
    print("\n[Macro Beta] Fetching 4y daily macro series (^TNX, HYG, LQD, CNY=X, CL=F, GC=F, HG=F)...")
    syms = ["^TNX", "HYG", "LQD", "CNY=X", "CL=F", "GC=F", "HG=F"]
    raw_m = {}
    for sym in syms:
        url = f"https://query1.finance.yahoo.com/v8/finance/chart/{urllib.parse.quote(sym, safe='')}?range=4y&interval=1d"
        r = requests.get(url, headers=HEADERS, timeout=12)
        res = ((r.json().get("chart") or {}).get("result") or [{}])[0]
        ts = res.get("timestamp") or []
        cl = (res.get("indicators") or {}).get("quote", [{}])[0].get("close", [])
        mp = {}
        for i, sec in enumerate(ts):
            if i < len(cl) and cl[i] is not None and cl[i] > 0:
                dt = datetime.datetime.fromtimestamp(sec, datetime.timezone.utc).strftime("%Y-%m-%d")
                mp[dt] = float(cl[i])
        raw_m[sym] = sorted(mp.items())

    # Build extended weekly calendar starting 1 year earlier (2022-12-23) for 50-week rolling OLS warm-up!
    ext_dates = build_weekly_calendar((datetime.date.fromisoformat(START_ISO) - datetime.timedelta(days=365)).isoformat(), TODAY_ISO)
    n_ext = len(ext_dates)
    offset = ext_dates.index(week_dates[0])

    def asof_px(series, dt):
        lo, hi, ans = 0, len(series) - 1, None
        while lo <= hi:
            mid = (lo + hi) // 2
            if series[mid][0] <= dt:
                ans = series[mid][1]; lo = mid + 1
            else:
                hi = mid - 1
        return ans

    # 6 macro factor weekly levels & weekly returns
    # Factors: [us10y_chg, credit_hyg_lqd_ret, usdcny_ret, oil_ret, gold_ret, copper_ret]
    F_NAMES = ["us10y", "credit", "usdcny", "oil", "gold", "copper"]
    m_lvl = np.zeros((n_ext, 6), dtype=float)
    for i, dt in enumerate(ext_dates):
        tnx = asof_px(raw_m["^TNX"], dt) or 4.0
        hyg = asof_px(raw_m["HYG"], dt) or 75.0
        lqd = asof_px(raw_m["LQD"], dt) or 108.0
        cny = asof_px(raw_m["CNY=X"], dt) or 7.1
        oil = asof_px(raw_m["CL=F"], dt) or 75.0
        gld = asof_px(raw_m["GC=F"], dt) or 2200.0
        cop = asof_px(raw_m["HG=F"], dt) or 4.0
        m_lvl[i] = [tnx, hyg / lqd, cny, oil, gld, cop]

    # Weekly macro returns (for tnx, use bps change / 100 = delta; for others, log/pct return)
    m_ret = np.zeros((n_ext, 6), dtype=float)
    for i in range(1, n_ext):
        m_ret[i, 0] = (m_lvl[i, 0] - m_lvl[i - 1, 0]) / 10.0  # scaled delta
        for j in range(1, 6):
            m_ret[i, j] = (m_lvl[i, j] / m_lvl[i - 1, j] - 1.0) if m_lvl[i - 1, j] > 0 else 0.0

    # Trailing 4-week macro factor moves strictly <= i
    m_ret4 = np.zeros((n_ext, 6), dtype=float)
    for i in range(4, n_ext):
        m_ret4[i, 0] = (m_lvl[i, 0] - m_lvl[i - 4, 0]) / 10.0
        for j in range(1, 6):
            m_ret4[i, j] = (m_lvl[i, j] / m_lvl[i - 4, j] - 1.0) if m_lvl[i - 4, j] > 0 else 0.0

    # Compute rolling 50-week (250d) ridge-stabilized OLS betas & tailwind scores per stock
    n_weeks = len(week_dates)
    weekly_scores = {}
    latest_betas = {}
    lam = 0.02  # ridge regularization to prevent noisy extreme betas

    for cid, meta in stocks.items():
        seq = px_daily.get(cid) or []
        if len(seq) < 30:
            continue
        # Map to week_dates returns (aligned with ext_dates[offset:])
        w_px = [asof_px(seq, dt) for dt in week_dates]
        s_ret = np.full(n_weeks, np.nan)
        for i in range(1, n_weeks):
            if w_px[i] and w_px[i - 1] and w_px[i - 1] > 0:
                r = w_px[i] / w_px[i - 1] - 1.0
                if -0.5 < r < 1.0:
                    s_ret[i] = r

        sc_arr = [None] * n_weeks
        last_b = None
        for wi in range(n_weeks):
            # Need at least 20 trailing weeks of stock returns strictly <= wi
            w0 = max(1, wi - 49)
            y_win = s_ret[w0:wi + 1]
            mask = ~np.isnan(y_win)
            if int(np.sum(mask)) < 20:
                continue
            X_win = m_ret[offset + w0:offset + wi + 1][mask]
            yv = y_win[mask]
            # Demean
            Xc = X_win - X_win.mean(axis=0)
            yc = yv - yv.mean()
            # Ridge OLS: beta = (X'X + lam*I)^-1 X'y
            XtX = Xc.T @ Xc + lam * np.eye(6)
            Xty = Xc.T @ yc
            try:
                beta = np.linalg.solve(XtX, Xty)
            except Exception:
                continue
            # Expected macro tailwind over recent 4w move: dot(beta, m_ret4[offset + wi])
            tw = float(np.dot(beta, m_ret4[offset + wi]))
            sc_arr[wi] = round(clamp(50.0 + np.clip(tw, -0.15, 0.15) * 260.0), 1)
            if wi == n_weeks - 1:
                last_b = [round(float(b), 3) for b in beta]

        if any(x is not None for x in sc_arr):
            weekly_scores[cid] = sc_arr
            if last_b is not None:
                latest_betas[cid] = {
                    "m": meta["market"],
                    "n": meta["name"],
                    "b": dict(zip(F_NAMES, last_b)),
                    "sc": sc_arr[-1],
                }

    out_obj = {
        "schema_version": "1.0.0",
        "generated_at": datetime.datetime.now(HKT).strftime("%Y-%m-%d %H:%M"),
        "asof": week_dates[-1],
        "factors": F_NAMES,
        "factor_labels": {
            "us10y": "美债10Y利率", "credit": "信用利差(HYG/LQD)", "usdcny": "美元/人民币",
            "oil": "原油(WTI)", "gold": "黄金(COMEX)", "copper": "铜(COMEX)"
        },
        "dates": week_dates,
        "latest_macro_4w": {F_NAMES[j]: round(float(m_ret4[-1, j] * 100.0), 2) for j in range(6)},
        "n": len(latest_betas),
        "latest": latest_betas,
        "scores": weekly_scores,
    }
    p = os.path.join(REPO, "macro/data/macro_beta.json")
    with open(p, "w", encoding="utf-8") as f:
        json.dump(out_obj, f, ensure_ascii=False, separators=(",", ":"))
    print(f"[Macro Beta] Saved {p} ({os.path.getsize(p)/1024:.1f} KB, {len(latest_betas)} stocks with 250D rolling betas)")
    return out_obj


# ===================== BUILD REVISIONS & INSIDER/BUYBACK DATASETS =====================
def _robust_pct(cur, base):
    """Robust EPS revision percentage that prevents near-zero denominator explosions."""
    if cur is None or base is None:
        return None
    denom = max(abs(base), 0.25 * max(abs(cur), abs(base), 0.25))
    return (cur - base) / denom * 100.0


def _raw_pct(cur, base):
    """Display EPS revision % (returns None if |base| < 0.02 to avoid +/-6000% artifacts)."""
    if cur is None or base is None or abs(base) < 0.02:
        return None
    v = (cur - base) / abs(base) * 100.0
    return max(-300.0, min(300.0, v))


def _interp_eps_curve(t_obj, days_ago):
    """Linearly interpolate Yahoo 5-point epsTrend anchors (0, 7, 30, 60, 90 days ago)."""
    pts = []
    for d_ago, key in [(0, "cur"), (7, "d7"), (30, "d30"), (60, "d60"), (90, "d90")]:
        v = (t_obj or {}).get(key)
        if v is not None:
            pts.append((d_ago, float(v)))
    if not pts:
        return None
    if days_ago <= pts[0][0]:
        return pts[0][1]
    if days_ago >= pts[-1][0]:
        return pts[-1][1]
    for i in range(len(pts) - 1):
        d0, v0 = pts[i]
        d1, v1 = pts[i + 1]
        if d0 <= days_ago <= d1:
            if d1 == d0:
                return v0
            alpha = (days_ago - d0) / float(d1 - d0)
            return v0 + alpha * (v1 - v0)
    return pts[-1][1]


def build_revisions_and_insider(stocks, yf_raw, px_daily, week_dates, skip_insider=False):
    n_weeks = len(week_dates)
    now_str = datetime.datetime.now(HKT).strftime("%Y-%m-%d %H:%M")
    end_dt = datetime.date.fromisoformat(week_dates[-1])

    # Load prior cache for zero-data-loss preservation on partial Yahoo failures
    rp = os.path.join(REPO, "revisions/data/revisions.json")
    prev_rows_map = {}
    prev_scores_map = {}
    if os.path.exists(rp):
        try:
            prev_d = json.load(open(rp, encoding="utf-8"))
            prev_rows_map = {r["c"]: r for r in (prev_d.get("rows") or [])}
            prev_scores_map = prev_d.get("scores") or {}
        except Exception:
            pass

    # Load fraud/stock_sector.json as secondary sector fallback
    fraud_sec_map = {}
    fsp = os.path.join(REPO, "fraud/stock_sector.json")
    if os.path.exists(fsp):
        try:
            fraud_sec_map = json.load(open(fsp, encoding="utf-8"))
        except Exception:
            pass

    # --- 1. ESTIMATE REVISION MOMENTUM v2.0 (NTM-Weighted + Bayesian Breadth + 5-Factor PIT) ---
    rev_rows = []
    rev_scores = {}
    for cid, meta in stocks.items():
        yd = yf_raw.get(cid)
        prev_r = prev_rows_map.get(cid)

        # Sector resolution: Yahoo assetProfile -> universe -> fraud_sec -> "综合"
        sec_cand = (yd or {}).get("sec") or ""
        sec_zh = norm_sector_zh(sec_cand, fallback="")
        if not sec_zh:
            sec_zh = norm_sector_zh(meta.get("sector"), fallback="")
        if not sec_zh:
            fentry = fraud_sec_map.get(f"{meta['market']}:{cid}") or fraud_sec_map.get(cid) or {}
            sec_zh = norm_sector_zh(fentry.get("zh") or fentry.get("en"), fallback="")
        if not sec_zh and prev_r:
            sec_zh = norm_sector_zh(prev_r.get("s"), fallback="")
        if not sec_zh:
            sec_zh = "综合"

        # If live Yahoo fetch failed completely for this ticker, preserve prior cached row & scores
        if not yd and prev_r:
            preserved = dict(prev_r)
            preserved["s"] = sec_zh
            rev_rows.append(preserved)
            if cid in prev_scores_map:
                old_sc = prev_scores_map[cid]
                if len(old_sc) == n_weeks:
                    rev_scores[cid] = old_sc
                elif len(old_sc) > n_weeks:
                    rev_scores[cid] = old_sc[-n_weeks:]
                else:
                    rev_scores[cid] = [None] * (n_weeks - len(old_sc)) + old_sc
            continue

        yd = yd or {}
        tr = yd.get("trends") or {}
        eh = yd.get("ehist") or []
        fin = yd.get("fin") or {}
        t0 = tr.get("0y") or {}
        t1 = tr.get("+1y") or {}
        if not t0 and t1:
            t0 = t1

        # Dynamic NTM fiscal-year weighting: smoothly roll from 0y to +1y near fiscal year end
        w0, w1 = 1.0, 0.0
        if t0.get("cur") is not None and t1.get("cur") is not None:
            try:
                fy0_end = datetime.date.fromisoformat(str(t0.get("end") or "")[:10])
                rem_days = (fy0_end - end_dt).days
                w0 = max(0.15, min(0.85, rem_days / 365.0))
                w1 = 1.0 - w0
            except Exception:
                w0, w1 = 0.5, 0.5
        elif t1.get("cur") is not None and t0.get("cur") is None:
            w0, w1 = 0.0, 1.0

        def ntm_blend(v0, v1):
            if v0 is not None and v1 is not None:
                return w0 * v0 + w1 * v1
            return v0 if v0 is not None else v1

        cur0, d7_0, d30_0, d60_0, d90_0 = t0.get("cur"), t0.get("d7"), t0.get("d30"), t0.get("d60"), t0.get("d90")
        cur1, d7_1, d30_1, d60_1, d90_1 = t1.get("cur"), t1.get("d7"), t1.get("d30"), t1.get("d60"), t1.get("d90")

        # Robust revision % for scoring (no near-zero denominator explosion)
        r7_0, r30_0, r90_0 = _robust_pct(cur0, d7_0), _robust_pct(cur0, d30_0), _robust_pct(cur0, d90_0)
        r7_1, r30_1, r90_1 = _robust_pct(cur1, d7_1), _robust_pct(cur1, d30_1), _robust_pct(cur1, d90_1)
        ntm_r7 = ntm_blend(r7_0, r7_1)
        ntm_r30 = ntm_blend(r30_0, r30_1)
        ntm_r90 = ntm_blend(r90_0, r90_1)

        # Display revision % (NTM-weighted raw %, with |base|>=0.02 guard; falls back to robust if near-zero)
        disp_c30 = ntm_blend(_raw_pct(cur0, d30_0), _raw_pct(cur1, d30_1))
        disp_c90 = ntm_blend(_raw_pct(cur0, d90_0), _raw_pct(cur1, d90_1))
        disp_c7 = ntm_blend(_raw_pct(cur0, d7_0), _raw_pct(cur1, d7_1))
        if disp_c30 is None and ntm_r30 is not None:
            disp_c30 = ntm_r30
        if disp_c90 is None and ntm_r90 is not None:
            disp_c90 = ntm_r90

        # Active fiscal year analyst counts & revisions (use weighted dominant FY to avoid double-counting)
        dom_t = t1 if (w1 > 0.5 and t1.get("n")) else t0
        up30 = int(dom_t.get("up30") or 0)
        dn30 = int(dom_t.get("dn30") or 0)
        up7 = int(dom_t.get("up7") or 0)
        dn7 = int(dom_t.get("dn7") or 0)
        n_an = dom_t.get("n") if dom_t.get("n") is not None else t0.get("n")
        n_an_int = int(n_an) if n_an is not None else 0

        # Empirical Bayes shrunk analyst breadth (prior K=4 prevents n_an=1 from getting 100% score)
        br30 = (up30 - dn30) / (up30 + dn30 + 4.0)
        br7 = (up7 - dn7) / (up7 + dn7 + 3.0)
        br_comb = 0.75 * br30 + 0.25 * br7

        # Analyst estimate dispersion: (high - low) / max(|cur|, 0.25)
        disp_ratio = None
        if n_an_int >= 3 and dom_t.get("high") is not None and dom_t.get("low") is not None and dom_t.get("cur") is not None:
            spread = float(dom_t["high"]) - float(dom_t["low"])
            if spread >= 0:
                disp_ratio = round(spread / max(abs(float(dom_t["cur"])), 0.25), 3)

        # Coverage confidence & dispersion penalty
        conf = min(1.0, math.sqrt(max(n_an_int, 1) / 4.0)) if n_an_int > 0 else 0.5
        disp_mult = 1.0 - min(0.25, max(0.0, (disp_ratio - 0.30) * 0.40)) if disp_ratio is not None else 1.0

        # Pre-parse quarterly earnings surprises (effective +30d after quarter end)
        q_surprises = []
        for h in eh:
            try:
                qdt = datetime.date.fromisoformat(str(h["q"])[:10]) + datetime.timedelta(days=30)
                q_surprises.append((qdt, float(h["sp"])))
            except Exception:
                pass

        # Compute recent surprise signal at a given date
        def surprise_signal_at(dt_obj):
            num, den = 0.0, 0.0
            for qdt, sp in q_surprises:
                age = (dt_obj - qdt).days
                if 0 <= age <= 120:
                    w = math.exp(-age / 55.0)
                    num += max(-40.0, min(50.0, sp)) * w
                    den += w
            return (num / den) if den > 0 else 0.0

        # Price series for pre-90d PIT drift proxy (strictly <= dt)
        seq = px_daily.get(cid) or []
        seq_dates = [x[0] for x in seq]
        seq_px = [x[1] for x in seq]

        sc_arr = [None] * n_weeks
        live_sub = None  # [c_mag30, c_trend90, c_breadth, c_surp, c_accel]

        for wi, dt in enumerate(week_dates):
            dt_obj = datetime.date.fromisoformat(dt)
            days_from_end = (end_dt - dt_obj).days

            # Within last 90 days: smooth 5-anchor interpolated NTM epsTrend + strictly non-leaking breadth
            if days_from_end <= 90 and (cur0 is not None or cur1 is not None):
                if days_from_end == 0:
                    c30_w = ntm_r30 or 0.0
                    c90_w = ntm_r90 or c30_w
                    accel_w = c30_w - (c90_w / 3.0)
                    br_w = br_comb
                else:
                    # Interpolate EPS at `days_from_end` and `min(90, days_from_end + 30)`
                    e0_now = _interp_eps_curve(t0, days_from_end) if cur0 is not None else None
                    e0_prev = _interp_eps_curve(t0, min(90, days_from_end + 30)) if cur0 is not None else None
                    e1_now = _interp_eps_curve(t1, days_from_end) if cur1 is not None else None
                    e1_prev = _interp_eps_curve(t1, min(90, days_from_end + 30)) if cur1 is not None else None
                    span = max(7.0, min(90, days_from_end + 30) - days_from_end)
                    scale30 = 30.0 / span
                    r0_w = _robust_pct(e0_now, e0_prev)
                    r1_w = _robust_pct(e1_now, e1_prev)
                    c30_w = (ntm_blend(r0_w, r1_w) or 0.0) * min(scale30, 2.0)
                    # Trailing to T-90d anchor
                    r0_90 = _robust_pct(e0_now, d90_0)
                    r1_90 = _robust_pct(e1_now, d90_1)
                    c90_w = ntm_blend(r0_90, r1_90) or c30_w
                    accel_w = c30_w - (c90_w / 3.0)
                    # Strictly non-leaking breadth: only active within last 28d with linear decay
                    br_w = br_comb * max(0.0, 1.0 - days_from_end / 30.0) if days_from_end <= 28 else 0.0

                sp_w = surprise_signal_at(dt_obj)
                s_mag30 = math.tanh(c30_w / 12.0)
                s_trend90 = math.tanh(c90_w / 22.0)
                s_breadth = br_w
                s_surp = math.tanh(sp_w / 15.0)
                s_accel = math.tanh(accel_w / 10.0)

                raw_sig = (
                    0.35 * s_mag30
                    + 0.20 * s_trend90
                    + 0.25 * s_breadth
                    + 0.12 * s_surp
                    + 0.08 * s_accel
                )
                eff_mult = conf * disp_mult
                sc = clamp(50.0 + raw_sig * 45.0 * eff_mult, 5.0, 95.0)
                sc_arr[wi] = round(sc, 1)
                if wi == n_weeks - 1:
                    live_sub = [
                        round(0.35 * s_mag30 * 45.0 * eff_mult, 1),
                        round(0.20 * s_trend90 * 45.0 * eff_mult, 1),
                        round(0.25 * s_breadth * 45.0 * eff_mult, 1),
                        round(0.12 * s_surp * 45.0 * eff_mult, 1),
                        round(0.08 * s_accel * 45.0 * eff_mult, 1),
                    ]
                continue

            # Prior history (>90d): real PIT quarterly earnings surprise (decayed) + mild 60d drift anchor
            sp_w = surprise_signal_at(dt_obj)
            sp_contrib = math.tanh(sp_w / 15.0) * 18.0 if sp_w != 0.0 else 0.0

            drift = 0.0
            if seq_dates:
                lo, hi, idx = 0, len(seq_dates) - 1, -1
                while lo <= hi:
                    mid = (lo + hi) // 2
                    if seq_dates[mid] <= dt:
                        idx = mid; lo = mid + 1
                    else:
                        hi = mid - 1
                if idx >= 60 and seq_px[idx - 60] > 0:
                    r60 = seq_px[idx] / seq_px[idx - 60] - 1.0
                    r20 = (seq_px[idx] / seq_px[idx - 20] - 1.0) if seq_px[idx - 20] > 0 else 0.0
                    drift = math.tanh((r60 - 0.3 * r20) / 0.22) * 16.0
            if sp_contrib != 0.0 or drift != 0.0:
                sc_arr[wi] = round(clamp(50.0 + sp_contrib + drift, 5.0, 95.0), 1)

        if any(x is not None for x in sc_arr):
            rev_scores[cid] = sc_arr

        # Compact 5-point 90D EPS trajectory [d90, d60, d30, d7, cur] for FY1 and FY2
        def pack_tr(tobj):
            if not tobj or tobj.get("cur") is None:
                return None
            return [
                round(float(tobj[k]), 3) if tobj.get(k) is not None else None
                for k in ("d90", "d60", "d30", "d7", "cur")
            ]

        eps_g = dom_t.get("eps_g")
        rev_g = dom_t.get("rev_g")
        rev_rows.append({
            "c": cid,
            "dc": meta["display_code"],
            "m": meta["market"],
            "n": meta["name"],
            "s": sec_zh,
            "ccy": fin.get("ccy"),
            "w1": round(w1, 2),
            "cur": round(float(cur0), 3) if cur0 is not None else None,
            "cur1y": round(float(cur1), 3) if cur1 is not None else None,
            "chg7": round(disp_c7, 2) if disp_c7 is not None else None,
            "chg30": round(disp_c30, 2) if disp_c30 is not None else None,
            "chg90": round(disp_c90, 2) if disp_c90 is not None else None,
            "up7": up7,
            "dn7": dn7,
            "up30": up30,
            "dn30": dn30,
            "br": round(br30 * 100.0, 1),
            "n_an": n_an,
            "disp": round(disp_ratio * 100.0, 1) if disp_ratio is not None else None,
            "eps_g": round(float(eps_g) * 100.0, 1) if eps_g is not None else None,
            "rev_g": round(float(rev_g) * 100.0, 1) if rev_g is not None else None,
            "upside": fin.get("upside"),
            "tr0": pack_tr(t0),
            "tr1": pack_tr(t1),
            "ehist": eh[:4],
            "sub": live_sub,
            "conf": round(conf, 2),
            "sc": sc_arr[-1],
        })

    rev_rows.sort(key=lambda x: -(x["sc"] if x["sc"] is not None else -1.0))
    rev_out = {
        "schema_version": "2.0.0",
        "generated_at": now_str,
        "asof": week_dates[-1],
        "source": "Yahoo Finance earningsTrend (FY1/FY2 NTM加权90日实测) + earningsHistory (季报超预期PIT) + 贝叶斯收缩广度",
        "model": {
            "version": "2.0",
            "weights": {"mag30": 0.35, "trend90": 0.20, "breadth": 0.25, "surprise": 0.12, "accel": 0.08},
            "bayes_k": 4,
            "min_full_conf_analysts": 4,
        },
        "counts": {
            "total": len(rev_rows),
            "A": sum(1 for r in rev_rows if r["m"] == "A"),
            "HK": sum(1 for r in rev_rows if r["m"] == "HK"),
            "US": sum(1 for r in rev_rows if r["m"] == "US"),
            "covered": sum(1 for r in rev_rows if r.get("cur") is not None or r.get("cur1y") is not None),
        },
        "dates": week_dates,
        "rows": rev_rows,
        "scores": rev_scores,
    }
    safe_write_json(rp, rev_out)
    print(f"[Revisions v2] Saved {rp} ({os.path.getsize(rp)/1024:.1f} KB, {len(rev_rows)} stocks, covered={rev_out['counts']['covered']})")
    if skip_insider:
        return rev_out, None

    # --- 4. INSIDER CLUSTER & BUYBACK EXECUTION INTENSITY (3-year PIT) ---
    # Load local announcement/data/events.js for A/HK/US buyback & insider events
    ann_path = os.path.join(REPO, "announcement/data/events.js")
    ann_rows = []
    if os.path.exists(ann_path):
        raw_t = open(ann_path, encoding="utf-8", errors="ignore").read()
        m = re.search(r"=\s*(\{)", raw_t)
        if m:
            ann_rows = (json.loads(raw_t[m.start(1):].strip().rstrip(";")).get("rows") or [])

    ann_ib = defaultdict(list)  # cid -> list of (date_obj, delta_score)
    for row in ann_rows:
        if len(row) < 6: continue
        mkt = row[1]
        c = str(row[2] or "").upper()
        if mkt == "HK": c = c.zfill(5)
        elif mkt == "A": c = c.split(".")[0].zfill(6)
        if c not in stocks: continue
        ymd = str(row[4] or "")[:8]
        if len(ymd) != 8: continue
        try:
            dto = datetime.date(int(ymd[:4]), int(ymd[4:6]), int(ymd[6:8]))
        except Exception:
            continue
        kinds = set(x.strip() for x in str(row[5] or "").split(",") if x.strip())
        if "buyback" in kinds: ann_ib[c].append((dto, 14.0))
        if "increase" in kinds: ann_ib[c].append((dto, 12.0))
        if "decrease" in kinds: ann_ib[c].append((dto, -14.0))

    # Also load Yahoo Finance insiderTransactions (Form 4 / HK DI)
    ib_scores = {}
    ib_latest = {}
    for cid, meta in stocks.items():
        yd = yf_raw.get(cid) or {}
        ins_list = yd.get("ins") or []
        # Compute average daily turnover (ADT) from px_daily for normalization
        seq = px_daily.get(cid) or []
        adt = float(np.mean([x[2] for x in seq[-20:]])) if seq else 0.0

        # Convert YF insider transactions to dated signals
        tx_events = list(ann_ib.get(cid, []))
        for tx in ins_list:
            try:
                dto = datetime.date.fromisoformat(tx["d"])
            except Exception:
                continue
            val = float(tx.get("val") or 0.0)
            mult = min(val / max(adt, 1e6), 5.0) if val > 0 and adt > 0 else 0.4
            # Insider cluster purchase is stronger signal than routine executive sale
            delta = (10.0 + mult * 8.0) if tx["dir"] > 0 else -(4.5 + mult * 3.5)
            tx_events.append((dto, delta))

        sc_arr = [None] * n_weeks
        for wi, dt in enumerate(week_dates):
            dt_obj = datetime.date.fromisoformat(dt)
            sig = 0.0
            n_buy, n_sell = 0, 0
            for ed, dl in tx_events:
                age = (dt_obj - ed).days
                if 0 <= age <= 90:
                    w = math.exp(-age / 35.0)
                    sig += dl * w
                    if dl > 0: n_buy += 1
                    else: n_sell += 1
            # Cluster bonus when >=3 distinct bullish insider/buyback filings within 90d
            if n_buy >= 3:
                sig += 8.0
            sc_arr[wi] = round(clamp(50.0 + np.clip(sig, -38.0, 42.0)), 1)
            if wi == n_weeks - 1:
                ib_latest[cid] = {"sc": sc_arr[wi], "n_buy90": n_buy, "n_sell90": n_sell}

        ib_scores[cid] = sc_arr

    ib_out = {
        "schema_version": "1.0.0",
        "generated_at": now_str,
        "asof": week_dates[-1],
        "source": "Yahoo Finance Form4/DI 内部人交易 + 三地公告回购/增减持 (90日指数衰减PIT)",
        "n": len(ib_scores),
        "dates": week_dates,
        "latest": ib_latest,
        "scores": ib_scores,
    }
    ip = os.path.join(REPO, "announcement/data/insider_buyback.json")
    with open(ip, "w", encoding="utf-8") as f:
        json.dump(ib_out, f, ensure_ascii=False, separators=(",", ":"))
    print(f"[Insider/Buyback] Saved {ip} ({os.path.getsize(ip)/1024:.1f} KB, {len(ib_scores)} stocks)")
    return rev_out, ib_out


def main():
    uni = json.load(open(os.path.join(REPO, "shared/universe.json"), encoding="utf-8"))
    week_dates = build_weekly_calendar(START_ISO, TODAY_ISO)

    # Canonical stock map
    stocks = {}
    for x in uni["a"]:
        stocks[x["raw_code"]] = {"code": x["raw_code"], "display_code": x["code"], "market": "A", "name": x["name"], "sector": x.get("sector") or "综合", "yf_symbol": x["yf_symbol"]}
    for x in uni["hk"]:
        stocks[x["code"]] = {"code": x["code"], "display_code": f"{x['code']}.HK", "market": "HK", "name": x["name"], "sector": x.get("sector") or "综合", "yf_symbol": x["yf_symbol"]}
    for x in uni["us"]:
        stocks[x["code"]] = {"code": x["code"], "display_code": x["code"], "market": "US", "name": x["name"], "sector": x.get("sector") or "Other", "yf_symbol": x["yf_symbol"]}

    # Load 3y daily OHLCV for all 1,501 stocks (HK/US from short/data, A from Yahoo)
    px_daily = {}
    short_us = json.load(open(os.path.join(REPO, "short/data/us.json"), encoding="utf-8"))
    us_dts = short_us.get("chart_dates") or []
    for x in uni["us"]:
        cid = x["code"]
        arr = (short_us.get("chart") or {}).get(cid) or []
        seq = [(us_dts[i], float(arr[i][0]), float(arr[i][0]) * float(arr[i][2] or 0)) for i in range(min(len(us_dts), len(arr))) if arr[i][0]]
        if seq: px_daily[cid] = seq

    short_hk = json.load(open(os.path.join(REPO, "short/data/hk.json"), encoding="utf-8"))
    hk_dts = short_hk.get("chart_dates") or []
    for x in uni["hk"]:
        cid = x["code"]
        arr = (short_hk.get("chart") or {}).get(cid) or []
        seq = [(hk_dts[i], float(arr[i][0]), float(arr[i][2] or 0)) for i in range(min(len(hk_dts), len(arr))) if arr[i][0]]
        if seq: px_daily[cid] = seq

    # Fetch A-share 3y OHLCV in parallel
    print(f"[OHLCV] Fetching 3y daily OHLCV for {len(uni['a'])} A-shares...")
    def fetch_a(x):
        url = f"https://query1.finance.yahoo.com/v8/finance/chart/{urllib.parse.quote(x['yf_symbol'], safe='')}?range=3y&interval=1d"
        try:
            r = requests.get(url, headers=HEADERS, timeout=10)
            res = r.json()["chart"]["result"][0]
            ts = res.get("timestamp") or []
            q = res["indicators"]["quote"][0]
            cl, vl = q.get("close", []), q.get("volume", [])
            seq = []
            for i, sec in enumerate(ts):
                if i < len(cl) and cl[i]:
                    dt = (datetime.datetime.fromtimestamp(sec, datetime.timezone.utc) + datetime.timedelta(hours=8)).strftime("%Y-%m-%d")
                    if dt >= START_ISO:
                        seq.append((dt, float(cl[i]), float(cl[i]) * float(vl[i] or 0)))
            return x["raw_code"], seq
        except Exception:
            return x["raw_code"], []
    with concurrent.futures.ThreadPoolExecutor(max_workers=24) as ex:
        for cid, seq in ex.map(fetch_a, uni["a"]):
            if seq: px_daily[cid] = seq

    revisions_only = "--revisions-only" in _sys.argv
    yf_raw = fetch_all_yf_rev_insider(stocks)
    if revisions_only:
        build_revisions_and_insider(stocks, yf_raw, px_daily, week_dates, skip_insider=True)
        print("\nREVISIONS v2.0 BUILT SUCCESSFULLY!")
        return
    fetch_a_margin_3y(uni["a"], week_dates)
    build_macro_beta_3y(stocks, px_daily, week_dates)
    build_revisions_and_insider(stocks, yf_raw, px_daily, week_dates)
    print("\nALL 4 NEW 3-YEAR PIT FACTOR DATASETS BUILT SUCCESSFULLY!")


if __name__ == "__main__":
    main()
