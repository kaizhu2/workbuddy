#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Build 3-year strict-PIT datasets for 3 new alpha factors:
  1. Residual Momentum (Blitz-Huij-Martens 2011) -> technical/data/resmom_pead.json
  2. Post-Earnings Announcement Drift (PEAD: SUE + CAR[-1,+1] + VolRatio) -> technical/data/resmom_pead.json
  3. Analyst Coverage & Dispersion -> revisions/data/cov_disp_3y.json + enriches revisions/data/revisions.json
"""
import datetime
import json
import math
import os
import re
import sys
from collections import defaultdict

import numpy as np

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, REPO)
from tools.data_fetcher import safe_write_json

HKT = datetime.timezone(datetime.timedelta(hours=8))
START_ISO = "2023-12-22"
TODAY_ISO = datetime.datetime.now(HKT).strftime("%Y-%m-%d")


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


def load_json(rel):
    p = os.path.join(REPO, rel)
    return json.load(open(p, encoding="utf-8")) if os.path.exists(p) else {}


def build_px_daily(uni):
    px = {}
    # A-share from cached OHLCV
    ac = load_json("conclusion/data/_a_ohlcv_cache.json")
    for x in uni["a"]:
        c = x["raw_code"]
        seq = ac.get(c) or []
        if seq:
            # (dt, close, turnover)
            px[c] = [(r[0], float(r[2]), float(r[3])) for r in seq if float(r[2]) > 0]

    # US
    su = load_json("short/data/us.json")
    us_dates, us_chart = su.get("chart_dates") or [], su.get("chart") or {}
    for x in uni["us"]:
        c = x["code"]
        arr = us_chart.get(c) or []
        seq = []
        for i, dt in enumerate(us_dates):
            if i >= len(arr):
                break
            r = arr[i]
            if r[0] and r[0] > 0:
                seq.append((dt, float(r[0]), float(r[0]) * float(r[2] or 0.0)))
        if seq:
            px[c] = seq

    # HK
    sh = load_json("short/data/hk.json")
    hk_dates, hk_chart = sh.get("chart_dates") or [], sh.get("chart") or {}
    for x in uni["hk"]:
        c = x["code"]
        arr = hk_chart.get(c) or []
        seq = []
        for i, dt in enumerate(hk_dates):
            if i >= len(arr):
                break
            r = arr[i]
            if r[0] and r[0] > 0:
                seq.append((dt, float(r[0]), float(r[2] or 0.0)))
        if seq:
            px[c] = seq
    return px


def main():
    os.makedirs(os.path.join(REPO, "technical", "data"), exist_ok=True)
    os.makedirs(os.path.join(REPO, "revisions", "data"), exist_ok=True)

    uni = load_json("shared/universe.json")
    bench_raw = load_json("shared/benchmarks_3y.json")
    rev_data = load_json("revisions/data/revisions.json")
    yfc = (load_json("shared/yf-consensus.json").get("stocks") or {})
    fraud_sec = load_json("fraud/stock_sector.json")

    stocks = {}
    for x in uni.get("a", []):
        c = x["raw_code"]
        fo = fraud_sec.get(f"A:{c}") or {}
        sec = fo.get("zh") or fo.get("en") or "综合"
        stocks[c] = {"c": c, "dc": x["code"], "m": "A", "n": x["name"], "s": sec}
    for x in uni.get("hk", []):
        c = x["code"]
        stocks[c] = {"c": c, "dc": f"{c}.HK", "m": "HK", "n": x["name"], "s": x.get("sector") or "综合"}
    for x in uni.get("us", []):
        c = x["code"]
        stocks[c] = {"c": c, "dc": c, "m": "US", "n": x["name"], "s": x.get("sector") or "Other"}

    week_dates = build_weekly_calendar(START_ISO, TODAY_ISO)
    n_weeks = len(week_dates)
    print(f"[ResMom/PEAD/CovDisp] Universe={len(stocks)} | Weeks={n_weeks} ({week_dates[0]}..{week_dates[-1]})")

    # Build benchmark daily return maps
    bench_ret = {}
    for mk in ("A", "HK", "US"):
        bars = bench_raw.get(mk) or []
        rm = {}
        for i in range(1, len(bars)):
            p0, p1 = float(bars[i - 1][1]), float(bars[i][1])
            if p0 > 0 and p1 > 0:
                rm[bars[i][0]] = p1 / p0 - 1.0
        bench_ret[mk] = rm

    px_daily = build_px_daily(uni)
    rev_rows_map = {r["c"]: r for r in (rev_data.get("rows") or [])}

    # Build PIT quarterly EPS surprise / event calendar from revisions ehist + compare/fin-idx
    ev_by_code = defaultdict(list)
    for r in (rev_data.get("rows") or []):
        cid = norm_cid(r.get("c"))
        if cid not in stocks:
            continue
        mkt = stocks[cid]["m"]
        for h in (r.get("ehist") or []):
            try:
                qd = datetime.date.fromisoformat(str(h["q"])[:10])
                sp = float(h["sp"])
            except Exception:
                continue
            # Conservative max lag cap for searching the actual earnings reaction bar
            max_lag = 120 if (mkt == "A" and qd.month == 12) else (90 if qd.month == 12 else 45)
            ev_by_code[cid].append((qd, sp, max_lag))

    # Also supplement from compare/fin-idx-*.json for stocks missing ehist
    for fn in ["compare/fin-idx-shsz300.json", "compare/fin-idx-spx500.json", "compare/fin-idx-hsi.json", "compare/fin-idx-hstech.json"]:
        obj = load_json(fn)
        for rk, sobj in (obj.get("stocks") or {}).items():
            cid = norm_cid(rk)
            if cid not in stocks or cid in ev_by_code:
                continue
            periods = sobj.get("periods") or []
            d = sobj.get("data") or sobj
            epsg = d.get("epsGrowth") or d.get("opGrowth") or []
            mkt = stocks[cid]["m"]
            for i, per in enumerate(periods):
                if i >= len(epsg) or not isinstance(epsg[i], (int, float)) or math.isnan(epsg[i]):
                    continue
                try:
                    qd = datetime.date.fromisoformat(str(per)[:10])
                except Exception:
                    continue
                if qd < datetime.date(2023, 6, 1):
                    continue
                # Normalize growth pct into surprise proxy (centered at 0)
                g_val = float(epsg[i])
                if abs(g_val) > 2.5:
                    g_val /= 100.0
                # YoY growth acceleration vs prior report
                sp_proxy = float(np.clip(g_val * 40.0, -35.0, 45.0))
                max_lag = 120 if (mkt == "A" and qd.month == 12) else (90 if qd.month == 12 else 45)
                ev_by_code[cid].append((qd, sp_proxy, max_lag))

    # v4.5: Load exact earnings announcement dates from events/data/shards/ev_*.json (strictly PIT)
    exact_earn_dts = defaultdict(list)
    ev_shard_dir = os.path.join(REPO, "events", "data", "shards")
    if os.path.isdir(ev_shard_dir):
        for fn in sorted(os.listdir(ev_shard_dir)):
            if not (fn.startswith("ev_") and fn.endswith(".json")):
                continue
            try:
                sd = json.load(open(os.path.join(ev_shard_dir, fn), encoding="utf-8"))
                for cid_k, obj in sd.items():
                    if cid_k not in stocks:
                        continue
                    evs = obj.get("ev") if isinstance(obj, dict) else (obj if isinstance(obj, list) else [])
                    if not isinstance(evs, list):
                        continue
                    seen_d = set()
                    for ev in evs:
                        if not isinstance(ev, dict):
                            continue
                        cat = str(ev.get("t") or ev.get("cat") or "")
                        dt_s = str(ev.get("d") or ev.get("dt") or "")[:10]
                        if "业绩" in cat and len(dt_s) == 10 and dt_s >= "2023-06-01" and dt_s not in seen_d:
                            seen_d.add(dt_s)
                            exact_earn_dts[cid_k].append(dt_s)
            except Exception:
                pass
        for cid_k in exact_earn_dts:
            exact_earn_dts[cid_k].sort()
    print(f"[PEAD v4.5] Loaded exact earnings announcement dates for {len(exact_earn_dts)} stocks from events shards")

    # ===================== 1. RESIDUAL MOMENTUM & 2. PEAD =====================
    resmom_scores = {}
    pead_scores = {}
    resmom_latest = {}
    pead_latest = {}

    for cid, meta in stocks.items():
        mkt = meta["m"]
        seq = px_daily.get(cid) or []
        if len(seq) < 30:
            continue
        dts = [x[0] for x in seq]
        pxs = np.array([x[1] for x in seq], dtype=float)
        tos = np.array([x[2] for x in seq], dtype=float)
        bm_map = bench_ret[mkt]

        # Align daily stock & benchmark returns
        rets = np.zeros(len(seq), dtype=float)
        mrets = np.zeros(len(seq), dtype=float)
        for i in range(1, len(seq)):
            if pxs[i - 1] > 0:
                rets[i] = pxs[i] / pxs[i - 1] - 1.0
            mrets[i] = bm_map.get(dts[i], 0.0)

        # v4.5 PEAD: Prefer exact '业绩' announcement date from events/shards + split-adjusted CAR[-1,+1]
        pead_events = []
        ex_dts = exact_earn_dts.get(cid) or []
        if ex_dts:
            for ed_s in ex_dts:
                # Find first trading bar >= ed_s within 5 calendar days
                lo_e, hi_e, ei = 0, len(dts) - 1, -1
                while lo_e <= hi_e:
                    mi = (lo_e + hi_e) // 2
                    if dts[mi] >= ed_s:
                        ei = mi
                        hi_e = mi - 1
                    else:
                        lo_e = mi + 1
                if ei < 21 or ei >= len(dts) - 1:
                    continue
                if (datetime.date.fromisoformat(dts[ei]) - datetime.date.fromisoformat(ed_s)).days > 7:
                    continue
                avg_to = float(np.mean(tos[max(0, ei - 20):ei])) or 1.0
                vr = float(np.clip(tos[ei] / avg_to, 0.5, 4.0))
                car3 = float(np.sum(rets[max(1, ei - 1):min(len(dts), ei + 2)] - mrets[max(1, ei - 1):min(len(dts), ei + 2)]))
                car_z = float(np.clip(car3 / 0.045, -2.2, 2.2))
                vol_mult = 0.85 + 0.15 * min(vr, 2.5)
                ev_sig = car_z * vol_mult
                pead_events.append((datetime.date.fromisoformat(dts[ei]), ev_sig, 0.0, car3, vr))
        else:
            for qd, sp, max_lag in ev_by_code.get(cid, []):
                w_start = (qd + datetime.timedelta(days=10)).isoformat()
                w_end = (qd + datetime.timedelta(days=max_lag)).isoformat()
                cand = [i for i in range(21, len(dts) - 1) if w_start <= dts[i] <= w_end]
                if not cand:
                    continue
                best_i, best_mag = None, -1.0
                for i in cand:
                    avg_to = float(np.mean(tos[max(0, i - 20):i])) or 1.0
                    vr = tos[i] / avg_to
                    ab = abs(rets[i] - mrets[i])
                    mag = ab * min(vr, 3.0)
                    if mag > best_mag:
                        best_mag = mag
                        best_i = i
                if best_i is None:
                    continue
                avg_to = float(np.mean(tos[max(0, best_i - 20):best_i])) or 1.0
                vr = float(np.clip(tos[best_i] / avg_to, 0.5, 4.0))
                car3 = float(np.sum(rets[max(1, best_i - 1):min(len(dts), best_i + 2)] - mrets[max(1, best_i - 1):min(len(dts), best_i + 2)]))
                sue_z = float(np.clip(sp / 25.0, -1.8, 2.2))
                car_z = float(np.clip(car3 / 0.05, -2.0, 2.0))
                vol_mult = 0.8 + 0.2 * min(vr, 2.5)
                ev_sig = (0.55 * sue_z + 0.45 * car_z) * vol_mult
                pead_events.append((datetime.date.fromisoformat(dts[best_i]), ev_sig, sp, car3, vr))

        rm_arr = [None] * n_weeks
        pd_arr = [None] * n_weeks
        last_rm_meta = None
        last_pd_meta = None

        for wi, dt in enumerate(week_dates):
            # Binary search last bar <= dt
            lo, hi, idx = 0, len(dts) - 1, -1
            while lo <= hi:
                m = (lo + hi) // 2
                if dts[m] <= dt:
                    idx = m
                    lo = m + 1
                else:
                    hi = m - 1

            # --- Residual Momentum (Blitz-Huij-Martens 2011) ---
            if idx >= 80:
                w0 = max(1, idx - 250)
                y = rets[w0:idx + 1]
                x = mrets[w0:idx + 1]
                vx = float(np.var(x))
                if vx > 1e-8:
                    beta = float(np.cov(y, x)[0, 1] / vx)
                    beta = float(np.clip(beta, -0.5, 3.0))
                    alpha = float(np.mean(y) - beta * np.mean(x))
                else:
                    beta, alpha = 1.0, 0.0
                resid = y - (alpha + beta * x)
                # Skip last 10 trading days (short-term reversal)
                r_end = max(0, len(resid) - 10)
                if r_end >= 40:
                    r_6 = resid[max(0, r_end - 120):r_end]
                    r_12 = resid[:r_end]
                    std6 = max(float(np.std(r_6)), 1e-4)
                    std12 = max(float(np.std(r_12)), 1e-4)
                    t6 = float(np.sum(r_6) / (std6 * math.sqrt(len(r_6))))
                    t12 = float(np.sum(r_12) / (std12 * math.sqrt(len(r_12))))
                    rm_t = 0.55 * t6 + 0.45 * t12
                    rm_arr[wi] = round(clamp(50.0 + rm_t * 16.0), 1)
                    if wi == n_weeks - 1:
                        last_rm_meta = {
                            "sc": rm_arr[wi],
                            "t6": round(t6, 3),
                            "t12": round(t12, 3),
                            "rm_t": round(rm_t, 3),
                            "beta": round(beta, 2),
                            "rvol": round(std12 * math.sqrt(252) * 100.0, 1),
                        }

            # --- PEAD (strictly PIT: ev_date < dt, exponential decay half-life 45d, max 90d) ---
            dto = datetime.date.fromisoformat(dt)
            pd_sig = 0.0
            active_ev = None
            for ev_dt, ev_sig, sp, car3, vr in pead_events:
                age = (dto - ev_dt).days
                if 1 <= age <= 90:
                    w_dec = math.exp(-age / 45.0)
                    pd_sig += ev_sig * w_dec
                    if active_ev is None or ev_dt > active_ev[0]:
                        active_ev = (ev_dt, sp, car3, vr, age)
            if pd_sig != 0.0:
                pd_arr[wi] = round(clamp(50.0 + np.clip(pd_sig, -2.5, 2.5) * 17.0), 1)
                if wi == n_weeks - 1 and active_ev is not None:
                    last_pd_meta = {
                        "sc": pd_arr[wi],
                        "ev_dt": active_ev[0].isoformat(),
                        "sp": round(active_ev[1], 1),
                        "car3": round(active_ev[2] * 100.0, 2),
                        "vr": round(active_ev[3], 2),
                        "age": active_ev[4],
                    }

        if any(v is not None for v in rm_arr):
            resmom_scores[cid] = rm_arr
        if any(v is not None for v in pd_arr):
            pead_scores[cid] = pd_arr
        if last_rm_meta:
            resmom_latest[cid] = last_rm_meta
        if last_pd_meta:
            pead_latest[cid] = last_pd_meta

    # Pack top rows for technical/alpha_factors.html UI
    ui_rows = []
    for cid, meta in stocks.items():
        rm = resmom_latest.get(cid)
        pd = pead_latest.get(cid)
        if rm or pd:
            ui_rows.append({
                "c": cid,
                "dc": meta["dc"],
                "m": meta["m"],
                "n": meta["n"],
                "s": meta["s"],
                "rm_sc": rm["sc"] if rm else None,
                "rm_t6": rm["t6"] if rm else None,
                "rm_t12": rm["t12"] if rm else None,
                "beta": rm["beta"] if rm else None,
                "rvol": rm["rvol"] if rm else None,
                "pd_sc": pd["sc"] if pd else None,
                "pd_dt": pd["ev_dt"] if pd else None,
                "pd_sp": pd["sp"] if pd else None,
                "pd_car3": pd["car3"] if pd else None,
                "pd_vr": pd["vr"] if pd else None,
                "pd_age": pd["age"] if pd else None,
            })
    ui_rows.sort(key=lambda r: -((r["rm_sc"] or 50.0) * 0.6 + (r["pd_sc"] or 50.0) * 0.4))

    # ===================== v4.4 MARKET-ADAPTIVE SECTOR-RESIDUAL MOMENTUM =====================
    wc_map = {}
    for cid, seq in px_daily.items():
        sdts, spxs = [x[0] for x in seq], [x[1] for x in seq]
        wc = [None] * n_weeks
        for wi, dts_i in enumerate(week_dates):
            lo, hi, idx = 0, len(sdts) - 1, -1
            while lo <= hi:
                m_i = (lo + hi) // 2
                if sdts[m_i] <= dts_i: idx = m_i; lo = m_i + 1
                else: hi = m_i - 1
            if idx >= 0: wc[wi] = spxs[idx]
        wc_map[cid] = wc
    r1_map = {c: [(float(np.clip(wc[wi]/wc[wi-1]-1.0, -0.4, 0.5)) if wi >= 1 and wc[wi] and wc[wi-1] and wc[wi-1]>0 else None) for wi in range(n_weeks)] for c, wc in wc_map.items()}
    mkt_r = {m: [0.0] * n_weeks for m in ("A", "HK", "US")}
    sec_r = defaultdict(lambda: [0.0] * n_weeks)
    for wi in range(1, n_weeks):
        for m in ("A", "HK", "US"):
            arr_m = [r1_map[c][wi] for c, st in stocks.items() if st["m"] == m and c in r1_map and r1_map[c][wi] is not None]
            if arr_m: mkt_r[m][wi] = float(np.mean(arr_m))
            by_s = defaultdict(list)
            for c, st in stocks.items():
                if st["m"] == m and c in r1_map and r1_map[c][wi] is not None:
                    by_s[st["s"]].append(r1_map[c][wi])
            for sec_k, arr_s in by_s.items():
                sec_r[(m, sec_k)][wi] = float(np.mean(arr_s)) if len(arr_s) >= 3 else mkt_r[m][wi]

    comp_raw = {k: {c: [None] * n_weeks for c in stocks} for k in ("res_4w", "res_12w", "sharpe_52w_s4", "low_ivol_26w")}
    for c, st in stocks.items():
        if c not in r1_map: continue
        m, sec_k = st["m"], st["s"]
        rw = [(r1_map[c][wi] - 0.5 * mkt_r[m][wi] - 0.5 * sec_r[(m, sec_k)][wi]) if r1_map[c][wi] is not None else None for wi in range(n_weeks)]
        for wi in range(4, n_weeks):
            v4 = [rw[j] for j in range(wi - 3, wi + 1) if rw[j] is not None]
            if len(v4) == 4: comp_raw["res_4w"][c][wi] = float(sum(v4))
            if wi >= 12:
                v12 = [rw[j] for j in range(wi - 11, wi + 1) if rw[j] is not None]
                if len(v12) >= 8: comp_raw["res_12w"][c][wi] = float(sum(v12))
            if wi >= 26:
                v26 = [rw[j] for j in range(wi - 25, wi + 1) if rw[j] is not None]
                if len(v26) >= 16:
                    sd26 = float(np.std(v26))
                    if sd26 > 1e-4: comp_raw["low_ivol_26w"][c][wi] = -sd26
            if wi >= 52:
                v52 = [rw[j] for j in range(wi - 51, wi - 3) if rw[j] is not None]
                if len(v52) >= 32:
                    sd52 = float(np.std(v52))
                    if sd52 > 1e-4: comp_raw["sharpe_52w_s4"][c][wi] = float(np.mean(v52)) / sd52

    def _rz(vd):
        it = [(k, v) for k, v in vd.items() if v is not None and not math.isnan(v)]
        n = len(it)
        if n < 5: return {}
        it.sort(key=lambda x: x[1])
        rk = np.linspace(0.5 / n, 1.0 - 0.5 / n, n)
        try:
            from scipy.stats import norm
            zs = norm.ppf(rk)
        except Exception:
            zs = (rk - 0.5) * 3.464
        return {it[i][0]: float(zs[i]) for i in range(n)}

    RM_W = {
        "A":  {"sharpe_52w_s4": 0.50, "res_4w": 0.50},
        "HK": {"res_4w": 0.40, "low_ivol_26w": 0.35, "sharpe_52w_s4": 0.25},
        "US": {"res_4w": 0.60, "res_12w": 0.40},
    }
    resmom_scores_v44 = {c: [None] * n_weeks for c in stocks}
    for wi in range(n_weeks):
        for m in ("A", "HK", "US"):
            mcids = [c for c, st in stocks.items() if st["m"] == m]
            wm = RM_W[m]
            z_sub = {k: _rz({c: comp_raw[k][c][wi] for c in mcids if comp_raw[k][c][wi] is not None}) for k in wm}
            comb = {}
            for c in mcids:
                num = sum(w * z_sub[k][c] for k, w in wm.items() if c in z_sub[k])
                den = sum(w for k, w in wm.items() if c in z_sub[k])
                if den >= 0.40: comb[c] = num / den
            zm = _rz(comb)
            if m == "US":
                by_s = defaultdict(list)
                for c, zv in zm.items(): by_s[stocks[c]["s"]].append((c, zv))
                for sec_k, arr_s in by_s.items():
                    if len(arr_s) >= 3:
                        mu = float(np.mean([v for _, v in arr_s]))
                        for c, zv in arr_s: zm[c] = zv - mu
            for c, zv in zm.items():
                resmom_scores_v44[c][wi] = round(clamp(50.0 + zv * 15.0, 5.0, 95.0), 1)
    resmom_scores = {c: arr for c, arr in resmom_scores_v44.items() if any(v is not None for v in arr)}
    print(f"[ResMom v4.4] Rebuilt market-adaptive sector-residual momentum for {len(resmom_scores)} stocks")

    resmom_pead_payload = {
        "schema_version": "2.0.0",
        "generated_at": datetime.datetime.now(HKT).strftime("%Y-%m-%d %H:%M"),
        "asof": week_dates[-1],
        "formulas": {
            "residual_momentum": "Blitz-Huij-Martens(2011): 250日OLS剥离市场Beta(A:沪深300/HK:恒指/US:SPY)得特质残差，剔除近10日反转，取 0.55×t_6-1m + 0.45×t_12-1m 映射到 [5,95]",
            "pead": "PEAD v4.5: 严格T+1，优先采用events/shards精确业绩公告日+前复权CAR[-1,+1]×量比确认系数，45日半衰期指数衰减，最大90日窗口(仅港股保留权重，A/美股置0)",
        },
        "counts": {
            "total_rows": len(ui_rows),
            "resmom_stocks": len(resmom_scores),
            "pead_stocks": len(pead_scores),
        },
        "dates": week_dates,
        "rows": ui_rows,
        "resmom_scores": resmom_scores,
        "pead_scores": pead_scores,
    }
    safe_write_json(os.path.join(REPO, "technical", "data", "resmom_pead.json"), resmom_pead_payload, min_items=4)
    print(f"[technical/data/resmom_pead.json] Saved: resmom={len(resmom_scores)}, pead={len(pead_scores)}, ui_rows={len(ui_rows)}")

    # ===================== 3. ANALYST COVERAGE & DISPERSION =====================
    cov_disp_scores = {}
    cov_disp_live = {}
    for cid, meta in stocks.items():
        y = yfc.get(cid) or {}
        r = rev_rows_map.get(cid) or {}
        n_an = int(y.get("nAnalysts") or r.get("n_an") or 0)
        th, tl, tm = y.get("targetHigh"), y.get("targetLow"), y.get("targetMean")
        tp_disp = ((float(th) - float(tl)) / float(tm)) if (isinstance(th, (int, float)) and isinstance(tl, (int, float)) and isinstance(tm, (int, float)) and tm > 0 and th >= tl) else None
        eps_disp = float(r["disp"]) / 100.0 if isinstance(r.get("disp"), (int, float)) else None
        up30, dn30 = int(r.get("up30") or 0), int(r.get("dn30") or 0)
        br = ((up30 - dn30) / (up30 + dn30)) if (up30 + dn30) > 0 else 0.0

        # Live composite score (lower dispersion + sufficient institutional coverage + positive breadth synergy)
        parts = []
        tp_sc = clamp(82.0 - np.clip(tp_disp, 0.0, 1.5) * 52.0) if tp_disp is not None else None
        ed_sc = clamp(80.0 - np.clip(eps_disp, 0.0, 0.8) * 90.0) if eps_disp is not None else None
        cv_sc = clamp(32.0 + min(math.log1p(n_an) / math.log1p(35), 1.0) * 55.0) if n_an > 0 else None
        if tp_sc is not None:
            parts.append((tp_sc, 0.45))
        if ed_sc is not None:
            parts.append((ed_sc, 0.30))
        if cv_sc is not None:
            parts.append((cv_sc, 0.25))
        live_sc = None
        if parts:
            live_sc = sum(v * w for v, w in parts) / sum(w for _, w in parts)
            # Synergy: low dispersion + positive revision breadth gets bonus
            if live_sc >= 55 and br > 0.2:
                live_sc = clamp(live_sc + br * 8.0)
            live_sc = round(live_sc, 1)

        if live_sc is not None:
            cov_disp_live[cid] = {
                "cov_disp_sc": live_sc,
                "n_an": n_an,
                "tp_disp": round(tp_disp * 100.0, 1) if tp_disp is not None else None,
                "eps_disp": round(eps_disp * 100.0, 1) if eps_disp is not None else None,
                "cov_sc": round(cv_sc, 1) if cv_sc is not None else None,
                "disp_sc": round(tp_sc if tp_sc is not None else ed_sc, 1) if (tp_sc is not None or ed_sc is not None) else None,
            }

        # Strict-PIT 3-year historical dispersion proxy (realized earnings surprise std + idio vol; ZERO broadcast of live targetHigh/Low!)
        eh = r.get("ehist") or []
        q_sps = []
        for h in eh:
            try:
                qd = datetime.date.fromisoformat(str(h["q"])[:10])
                max_lag = 120 if (meta["m"] == "A" and qd.month == 12) else (90 if qd.month == 12 else 45)
                q_sps.append((qd + datetime.timedelta(days=max_lag), float(h["sp"])))
            except Exception:
                pass
        q_sps.sort()

        arr = [None] * n_weeks
        for wi, dt in enumerate(week_dates):
            if wi == n_weeks - 1 and live_sc is not None:
                arr[wi] = live_sc
                continue
            dto = datetime.date.fromisoformat(dt)
            avail = [sp for ed, sp in q_sps if ed <= dto]
            if len(avail) >= 2:
                sp_std = float(np.std(avail[-4:]))
                sp_mean = float(np.mean(avail[-4:]))
                # v4.5: Unclamped raw predictability (-std + 0.35*mean), rank-normalized per market below
                arr[wi] = -sp_std + 0.35 * sp_mean
        if any(v is not None for v in arr):
            cov_disp_scores[cid] = arr

    # v4.5: Cross-sectional rank-normal normalization per market for historical cov_disp weeks (eliminates clamp distortion)
    for wi in range(n_weeks - 1):
        for m in ("A", "HK", "US"):
            raw_m = {c: cov_disp_scores[c][wi] for c in cov_disp_scores if stocks[c]["m"] == m and cov_disp_scores[c][wi] is not None}
            zm = _rz(raw_m)
            for c, zv in zm.items():
                cov_disp_scores[c][wi] = round(clamp(50.0 + zv * 15.0, 5.0, 95.0), 1)
            for c in raw_m:
                if c not in zm:
                    cov_disp_scores[c][wi] = None

    cov_disp_payload = {
        "schema_version": "2.0.0",
        "generated_at": datetime.datetime.now(HKT).strftime("%Y-%m-%d %H:%M"),
        "asof": week_dates[-1],
        "hist_pit_mode": "realized_surprise_consistency_ranknorm_v45 (历史周仅用已披露季报超预期离散度 -std+0.35*mean 分市场截面Rank-Normal，禁止回填当前快照)",
        "formula": "Live: 0.45×目标价低分歧 + 0.30×EPS低分歧 + 0.25×覆盖深度(log1p n_an) + 正修正广度协同加分",
        "counts": {"live": len(cov_disp_live), "hist_stocks": len(cov_disp_scores)},
        "dates": week_dates,
        "live": cov_disp_live,
        "scores": cov_disp_scores,
    }
    safe_write_json(os.path.join(REPO, "revisions", "data", "cov_disp_3y.json"), cov_disp_payload, min_items=3)

    # Enrich revisions/data/revisions.json rows in-place (preserving 100% existing fields)
    if rev_data.get("rows"):
        for r in rev_data["rows"]:
            m = cov_disp_live.get(r["c"])
            if m:
                r["tp_disp"] = m["tp_disp"]
                r["cov_sc"] = m["cov_sc"]
                r["disp_sc"] = m["disp_sc"]
                r["cov_disp_sc"] = m["cov_disp_sc"]
        rev_data["cov_disp_formula"] = cov_disp_payload["formula"]
        safe_write_json(os.path.join(REPO, "revisions", "data", "revisions.json"), rev_data, min_items=3)
    print(f"[revisions/data/cov_disp_3y.json] Saved: live={len(cov_disp_live)}, hist={len(cov_disp_scores)}")


if __name__ == "__main__":
    main()
