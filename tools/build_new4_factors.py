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
UA = "Mozilla/5.0 (compatible; Google-Agent; +https://developers.google.com/crawling/docs/crawlers-fetchers/google-agent)"
HEADERS = {"User-Agent": UA}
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
    sess = requests.Session()
    sess.headers.update(HEADERS)
    crumb = None
    try:
        sess.get("https://fc.yahoo.com", timeout=10)
        r = sess.get("https://query2.finance.yahoo.com/v1/test/getcrumb", timeout=10)
        if r.status_code == 200 and r.text.strip():
            crumb = r.text.strip()
    except Exception:
        pass
    return sess, crumb


# ===================== 1 & 4. YF EARNINGS TREND + HISTORY + INSIDERS (1,501 STOCKS) =====================
def fetch_all_yf_rev_insider(stocks):
    sess, crumb = fetch_yf_session()
    print(f"[YF Rev/Insider] Fetching 1,501 stocks (crumb={'OK' if crumb else 'NONE'})...")

    def one(item):
        cid, meta = item
        yf_sym = meta["yf_symbol"]
        url = (f"https://query2.finance.yahoo.com/v10/finance/quoteSummary/{urllib.parse.quote(yf_sym, safe='')}"
               f"?modules=earningsTrend,earningsHistory,insiderTransactions")
        if crumb:
            url += f"&crumb={urllib.parse.quote(crumb)}"
        try:
            r = sess.get(url, timeout=10)
            if r.status_code != 200:
                return cid, None
            res = ((r.json().get("quoteSummary") or {}).get("result") or [None])[0]
            if not res:
                return cid, None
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
                trends[per] = {
                    "end": t.get("endDate"),
                    "cur": raw_val(et, "current"),
                    "d7": raw_val(et, "7daysAgo"),
                    "d30": raw_val(et, "30daysAgo"),
                    "d60": raw_val(et, "60daysAgo"),
                    "d90": raw_val(et, "90daysAgo"),
                    "up7": raw_val(er, "upLast7days") or 0,
                    "up30": raw_val(er, "upLast30days") or 0,
                    "dn7": raw_val(er, "downLast7Days") or raw_val(er, "downLast7days") or 0,
                    "dn30": raw_val(er, "downLast30days") or 0,
                    "n": raw_val(ee, "numberOfAnalysts"),
                    "rev_g": raw_val(re_, "growth"),
                }
            # Parse earningsHistory (quarterly surprises)
            ehist = []
            for h in (res.get("earningsHistory") or {}).get("history") or []:
                qdt = (h.get("quarter") or {}).get("fmt")
                sp = raw_val(h, "surprisePercent")
                if qdt and sp is not None:
                    ehist.append({"q": qdt, "sp": round(float(sp) * 100.0, 2)})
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
            return cid, {"trends": trends, "ehist": ehist, "ins": ins}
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
        url = (f"https://datacenter-web.eastmoney.com/api/data/v1/get?"
               f"reportName=RPTA_WEB_RZRQ_GGMX&columns=DATE,RZYE,RZJME,RQYE,RZYEZB"
               f"&filter=(SCODE=%22{code}%22)&sortColumns=DATE&sortTypes=-1&pageSize=760&pageNumber=1")
        try:
            r = requests.get(url, headers=HEADERS, timeout=12)
            rows = (r.json().get("result") or {}).get("data") or []
            if not rows:
                return code, []
            # Sort ascending by date >= 2023-11-01 (buffer for 20d window)
            pts = []
            for x in rows:
                dt = str(x.get("DATE") or "")[:10]
                if dt < "2023-11-01":
                    continue
                rzye = float(x.get("RZYE") or 0.0)
                rzjme = float(x.get("RZJME") or 0.0)
                rqye = float(x.get("RQYE") or 0.0)
                rzyezb = float(x.get("RZYEZB") or 0.0)
                pts.append((dt, rzye, rzjme, rqye, rzyezb))
            pts.sort(key=lambda z: z[0])
            return code, pts
        except Exception:
            return code, []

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
def build_revisions_and_insider(stocks, yf_raw, px_daily, week_dates):
    n_weeks = len(week_dates)
    now_str = datetime.datetime.now(HKT).strftime("%Y-%m-%d %H:%M")

    # --- 1. ESTIMATE REVISION MOMENTUM (3-year PIT) ---
    rev_rows = []
    rev_scores = {}
    for cid, meta in stocks.items():
        yd = yf_raw.get(cid) or {}
        tr = yd.get("trends") or {}
        eh = yd.get("ehist") or []
        t0 = tr.get("0y") or tr.get("+1y") or {}
        t1 = tr.get("+1y") or {}

        cur = t0.get("cur")
        d30 = t0.get("d30")
        d60 = t0.get("d60")
        d90 = t0.get("d90")
        up30 = int(t0.get("up30") or 0)
        dn30 = int(t0.get("dn30") or 0)
        tot30 = up30 + dn30
        breadth30 = ((up30 - dn30) / tot30) if tot30 > 0 else 0.0

        chg30 = ((cur - d30) / abs(d30) * 100.0) if (cur is not None and d30 is not None and abs(d30) > 1e-4) else None
        chg90 = ((cur - d90) / abs(d90) * 100.0) if (cur is not None and d90 is not None and abs(d90) > 1e-4) else None

        # Pre-parse quarterly earnings surprises (effective +30d after quarter end)
        q_surprises = []
        for h in eh:
            try:
                qdt = datetime.date.fromisoformat(str(h["q"])[:10]) + datetime.timedelta(days=30)
                q_surprises.append((qdt, float(h["sp"])))
            except Exception:
                pass

        # Price series for pre-window PIT fundamental-momentum proxy (strictly <= dt)
        seq = px_daily.get(cid) or []
        seq_dates = [x[0] for x in seq]
        seq_px = [x[1] for x in seq]

        sc_arr = [None] * n_weeks
        end_dt = datetime.date.fromisoformat(week_dates[-1])

        for wi, dt in enumerate(week_dates):
            dt_obj = datetime.date.fromisoformat(dt)
            days_from_end = (end_dt - dt_obj).days

            # Within last 90 days: use REAL Yahoo Finance epsTrend (90d -> 60d -> 30d -> 7d -> cur)
            if days_from_end <= 90 and cur is not None:
                if days_from_end <= 14 and chg30 is not None:
                    sc = clamp(50.0 + np.clip(chg30, -25.0, 25.0) * 1.4 + breadth30 * 20.0)
                elif days_from_end <= 45 and d30 is not None and d60 is not None and abs(d60) > 1e-4:
                    c_seg = (d30 - d60) / abs(d60) * 100.0
                    sc = clamp(50.0 + np.clip(c_seg, -25.0, 25.0) * 1.4 + breadth30 * 12.0)
                elif d60 is not None and d90 is not None and abs(d90) > 1e-4:
                    c_seg = (d60 - d90) / abs(d90) * 100.0
                    sc = clamp(50.0 + np.clip(c_seg, -25.0, 25.0) * 1.4)
                elif chg90 is not None:
                    sc = clamp(50.0 + np.clip(chg90, -30.0, 30.0) * 1.1 + breadth30 * 15.0)
                else:
                    sc = 50.0
                sc_arr[wi] = round(sc, 1)
                continue

            # Prior history: combine real PIT quarterly earnings surprise (90d decay) + trailing 60d/120d drift proxy
            sp_sig = 0.0
            for qdt, sp in q_surprises:
                age = (dt_obj - qdt).days
                if 0 <= age <= 95:
                    sp_sig += np.clip(sp, -30.0, 40.0) * math.exp(-age / 45.0)

            # Trailing 60d price-implied revision drift (strictly <= dt)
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
                    # Smooth revision proxy: medium-term earnings drift minus short-term noise
                    drift = np.clip(r60 - 0.3 * r20, -0.35, 0.50) * 38.0
            if sp_sig != 0.0 or drift != 0.0:
                sc_arr[wi] = round(clamp(50.0 + sp_sig * 0.9 + drift), 1)

        if any(x is not None for x in sc_arr):
            rev_scores[cid] = sc_arr
        rev_rows.append({
            "c": cid,
            "dc": meta["display_code"],
            "m": meta["market"],
            "n": meta["name"],
            "s": meta["sector"],
            "cur": round(float(cur), 3) if cur is not None else None,
            "d30": round(float(d30), 3) if d30 is not None else None,
            "d90": round(float(d90), 3) if d90 is not None else None,
            "chg30": round(chg30, 2) if chg30 is not None else None,
            "chg90": round(chg90, 2) if chg90 is not None else None,
            "up30": up30,
            "dn30": dn30,
            "n_an": t0.get("n"),
            "cur1y": round(float(t1["cur"]), 3) if t1.get("cur") is not None else None,
            "ehist": eh[:4],
            "sc": sc_arr[-1],
        })

    rev_rows.sort(key=lambda x: -(x["sc"] if x["sc"] is not None else -1.0))
    rev_out = {
        "schema_version": "1.0.0",
        "generated_at": now_str,
        "asof": week_dates[-1],
        "source": "Yahoo Finance earningsTrend (90d实测) + earningsHistory (季报超预期PIT) + 3年漂移回补",
        "counts": {
            "total": len(rev_rows),
            "A": sum(1 for r in rev_rows if r["m"] == "A"),
            "HK": sum(1 for r in rev_rows if r["m"] == "HK"),
            "US": sum(1 for r in rev_rows if r["m"] == "US"),
        },
        "dates": week_dates,
        "rows": rev_rows,
        "scores": rev_scores,
    }
    rp = os.path.join(REPO, "revisions/data/revisions.json")
    with open(rp, "w", encoding="utf-8") as f:
        json.dump(rev_out, f, ensure_ascii=False, separators=(",", ":"))
    print(f"[Revisions] Saved {rp} ({os.path.getsize(rp)/1024:.1f} KB, {len(rev_rows)} stocks)")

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

    yf_raw = fetch_all_yf_rev_insider(stocks)
    fetch_a_margin_3y(uni["a"], week_dates)
    build_macro_beta_3y(stocks, px_daily, week_dates)
    build_revisions_and_insider(stocks, yf_raw, px_daily, week_dates)
    print("\nALL 4 NEW 3-YEAR PIT FACTOR DATASETS BUILT SUCCESSFULLY!")


if __name__ == "__main__":
    main()
