#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Multi-Horizon (1W / 2W / 4W) 21-Dimension Long-Only & Long-Short Backtester
+ Live Long-Only / Long-Short / Sector-Pair Trade Recommendation Engine.

Outputs:
  - conclusion/data/backtest_full.json  (1W, 2W, 4W OOS Gross/Net LO & LS, actual turnover, Q1-Q5 monotonicity)
  - conclusion/data/trades.json         (Live LO Top-20, LS 15v15, and Same-Sector Pair recommendations by market)
"""
import concurrent.futures
import datetime
import json
import math
import os
import urllib.parse
from collections import defaultdict

import numpy as np
import requests
from scipy.stats import spearmanr

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(REPO, "conclusion", "data")
import sys as _sys
_sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from tools.data_fetcher import UA, HEADERS, safe_write_json
HKT = datetime.timezone(datetime.timedelta(hours=8))
START_ISO = (datetime.datetime.now(HKT).date() - datetime.timedelta(days=365 * 3)).isoformat()
TODAY_ISO = datetime.datetime.now(HKT).strftime("%Y-%m-%d")


def load_json(rel):
    p = os.path.join(REPO, rel)
    return json.load(open(p, encoding="utf-8")) if os.path.exists(p) else {}


def asof_px(seq, dt):
    lo, hi, ans = 0, len(seq) - 1, None
    while lo <= hi:
        mid = (lo + hi) // 2
        if seq[mid][0] <= dt:
            ans = seq[mid][1]
            lo = mid + 1
        else:
            hi = mid - 1
    return ans


def sp_ic(xs, ys):
    if len(xs) < 15:
        return None
    xa, ya = np.asarray(xs, dtype=float), np.asarray(ys, dtype=float)
    if np.std(xa) < 1e-9 or np.std(ya) < 1e-9:
        return None
    r, _ = spearmanr(xa, ya)
    return None if (r is None or math.isnan(float(r))) else float(r)


def calc_metrics(r_list, navs, periods_per_year):
    if not r_list:
        return {"ann_ret": 0.0, "cum_ret": 0.0, "sharpe": 0.0, "mdd": 0.0, "win_rate": 0.0, "vol": 0.0}
    n_p = len(r_list)
    cum = navs[-1] / navs[0] - 1.0
    ann = (1.0 + cum) ** (periods_per_year / max(n_p, 1)) - 1.0 if cum > -0.99 else -0.99
    mu = float(np.mean(r_list))
    sd = float(np.std(r_list))
    ann_vol = sd * math.sqrt(periods_per_year)
    sh = (mu / max(sd, 1e-6)) * math.sqrt(periods_per_year)
    peak, mdd = navs[0], 0.0
    for v in navs:
        if v > peak:
            peak = v
        dd = (v - peak) / peak
        if dd < mdd:
            mdd = dd
    wr = sum(1 for x in r_list if x > 0) / n_p * 100.0
    return {
        "ann_ret": round(ann * 100.0, 2),
        "cum_ret": round(cum * 100.0, 2),
        "sharpe": round(sh, 2),
        "mdd": round(mdd * 100.0, 2),
        "win_rate": round(wr, 1),
        "vol": round(ann_vol * 100.0, 2),
    }


def main():
    summ = load_json("conclusion/data/summary.json")
    uni = load_json("shared/universe.json")
    short_hk = load_json("short/data/hk.json")
    short_us = load_json("short/data/us.json")

    week_dates = summ["dates"]
    n_weeks = len(week_dates)
    stocks_list = summ["stocks"]
    stock_meta = {r["c"]: r for r in stocks_list}

    # Load 24-dim weekly composite scores AND ed85b7d split-adjusted weekly px from hist_a/hk/us.json
    comp_21d = {}
    weekly_px_hist = {}
    dim_cov_3y = {"A": defaultdict(set), "HK": defaultdict(set), "US": defaultdict(set)}
    for mk in ("a", "hk", "us"):
        mk_u = mk.upper()
        h = load_json(f"conclusion/data/hist_{mk}.json")
        for cid, obj in (h.get("stocks") or {}).items():
            if obj.get("comp"):
                comp_21d[cid] = obj["comp"]
            if obj.get("px"):
                weekly_px_hist[cid] = obj["px"]
            for dk, arr in obj.items():
                if dk in ("comp", "px") or not isinstance(arr, list):
                    continue
                for wi, v in enumerate(arr):
                    if v is not None:
                        dim_cov_3y[mk_u][dk].add(wi)

    # Build 3y daily closes for all 1,501 stocks
    px_daily = {}
    us_dts = short_us.get("chart_dates") or []
    for x in uni["us"]:
        cid = x["code"]
        arr = (short_us.get("chart") or {}).get(cid) or []
        seq = [(us_dts[i], float(arr[i][0])) for i in range(min(len(us_dts), len(arr))) if arr[i][0]]
        if seq:
            px_daily[cid] = seq

    hk_dts = short_hk.get("chart_dates") or []
    for x in uni["hk"]:
        cid = x["code"]
        arr = (short_hk.get("chart") or {}).get(cid) or []
        seq = [(hk_dts[i], float(arr[i][0])) for i in range(min(len(hk_dts), len(arr))) if arr[i][0]]
        if seq:
            px_daily[cid] = seq

    a_cache_p = os.path.join(OUT_DIR, "_a_ohlcv_cache.json")
    if os.path.exists(a_cache_p):
        ac = json.load(open(a_cache_p, encoding="utf-8"))
        for cid, seq in ac.items():
            s2 = [(r[0], float(r[2])) for r in seq if len(r) >= 3 and float(r[2]) > 0]
            if s2:
                px_daily[cid] = s2
        print(f"[OHLCV] Loaded cached forward-adjusted 3y A-share closes for {len(ac)} stocks")
    else:
        print(f"[OHLCV] Fetching 3y daily closes for {len(uni['a'])} A-share stocks...")
        def fetch_a(x):
            url = f"https://query1.finance.yahoo.com/v8/finance/chart/{urllib.parse.quote(x['yf_symbol'], safe='')}?range=3y&interval=1d"
            try:
                r = requests.get(url, headers=HEADERS, timeout=10)
                res = r.json()["chart"]["result"][0]
                ts = res.get("timestamp") or []
                cl = res["indicators"]["quote"][0].get("close", [])
                seq = []
                for i, sec in enumerate(ts):
                    if i < len(cl) and cl[i] and cl[i] > 0:
                        dt = (datetime.datetime.fromtimestamp(sec, datetime.timezone.utc) + datetime.timedelta(hours=8)).strftime("%Y-%m-%d")
                        if dt >= START_ISO:
                            seq.append((dt, float(cl[i])))
                return x["raw_code"], seq
            except Exception:
                return x["raw_code"], []
        with concurrent.futures.ThreadPoolExecutor(max_workers=24) as ex:
            for cid, seq in ex.map(fetch_a, uni["a"]):
                if seq:
                    px_daily[cid] = seq

    # Pre-index weekly closes (preferring ed85b7d split-adjusted hist_*.json px!) & trailing 20d annualized volatility
    weekly_px = {}
    ann_vol_20d = {}
    for cid in set(list(px_daily.keys()) + list(weekly_px_hist.keys())):
        if cid in weekly_px_hist and len(weekly_px_hist[cid]) == n_weeks:
            weekly_px[cid] = weekly_px_hist[cid]
        elif cid in px_daily:
            weekly_px[cid] = [asof_px(px_daily[cid], dt) for dt in week_dates]
        seq = px_daily.get(cid) or []
        if len(seq) >= 22:
            closes = np.array([x[1] for x in seq[-22:]], dtype=float)
            rets = np.diff(closes) / closes[:-1]
            ann_vol_20d[cid] = round(float(np.std(rets)) * math.sqrt(252.0) * 100.0, 1)

    # ===================== MULTI-HORIZON BACKTEST (1W / 2W / 4W) =====================
    # Strictly OOS window: start at week 79 (2025-06-27) .. n_weeks - 1 - H
    OOS_START = 79
    IS_START, IS_END = 2, 78
    COST_RT = 0.0030     # 30 bps round-trip transaction cost per 100% turnover
    BORROW_YR = 0.0150   # 150 bps/year short-leg borrow cost

    def run_horizon(H, mkt_filter="ALL", start_w=OOS_START, end_w=None, top_n=None):
        if end_w is None:
            end_w = n_weeks - H - 1
        cids = [c for c, m in stock_meta.items() if (mkt_filter == "ALL" or m["m"] == mkt_filter) and c in comp_21d and c in weekly_px]
        ppy = 52.0 / H
        borrow_per_p = BORROW_YR / ppy

        dates_bt = []
        nav_lo_net, nav_lo_gross = [1.0], [1.0]
        nav_ls_net, nav_ls_gross = [1.0], [1.0]
        nav_q1, nav_bm = [1.0], [1.0]
        r_lo_net, r_lo_gross = [], []
        r_ls_net, r_ls_gross = [], []
        r_bm_list = []
        ics = []
        q_rets = [[] for _ in range(5)]
        to_lo_list, to_ls_list = [], []
        prev_longs, prev_shorts = set(), set()

        for wi in range(start_w, end_w + 1, H):
            pairs = []
            for c in cids:
                sc = comp_21d[c][wi]
                p0, p1 = weekly_px[c][wi], weekly_px[c][wi + H]
                if sc is not None and p0 and p1 and p0 > 0:
                    ret = p1 / p0 - 1.0
                    if -0.75 <= ret <= 2.5:
                        pairs.append((c, sc, ret))
            if len(pairs) < 25:
                continue
            ic = sp_ic([x[1] for x in pairs], [x[2] for x in pairs])
            if ic is not None:
                ics.append(ic)
            pairs.sort(key=lambda x: x[1])
            n = len(pairs)
            q_sz = max(5, n // 5)
            # Quintiles Q1..Q5
            for qi in range(5):
                a = int(qi * n / 5)
                b = int((qi + 1) * n / 5)
                q_rets[qi].append(float(np.mean([x[2] for x in pairs[a:b]])))

            sel_sz = min(top_n, n // 3) if top_n else q_sz
            short_slice = pairs[:sel_sz]
            long_slice = pairs[-sel_sz:]
            cur_longs = set(x[0] for x in long_slice)
            cur_shorts = set(x[0] for x in short_slice)

            # Exact single-side turnover (0..1)
            to_l = (len(cur_longs - prev_longs) / len(cur_longs)) if prev_longs else 1.0
            to_s = (len(cur_shorts - prev_shorts) / len(cur_shorts)) if prev_shorts else 1.0
            to_lo_list.append(to_l)
            to_ls_list.append(0.5 * (to_l + to_s))
            prev_longs, prev_shorts = cur_longs, cur_shorts

            rl_g = float(np.mean([x[2] for x in long_slice]))
            rs_g = float(np.mean([x[2] for x in short_slice]))
            bm_r = float(np.mean([x[2] for x in pairs]))

            # Net returns using ACTUAL turnover * 30bps round-trip + borrow cost on short leg
            cost_lo = to_l * COST_RT
            cost_ls = (to_l + to_s) * COST_RT + borrow_per_p
            rl_n = rl_g - cost_lo
            ls_g = rl_g - rs_g
            ls_n = ls_g - cost_ls

            dates_bt.append(week_dates[wi])
            nav_lo_gross.append(round(nav_lo_gross[-1] * (1.0 + rl_g), 4))
            nav_lo_net.append(round(nav_lo_net[-1] * (1.0 + rl_n), 4))
            nav_ls_gross.append(round(nav_ls_gross[-1] * (1.0 + ls_g), 4))
            nav_ls_net.append(round(nav_ls_net[-1] * (1.0 + ls_n), 4))
            nav_q1.append(round(nav_q1[-1] * (1.0 + rs_g), 4))
            nav_bm.append(round(nav_bm[-1] * (1.0 + bm_r), 4))

            r_lo_gross.append(rl_g); r_lo_net.append(rl_n)
            r_ls_gross.append(ls_g); r_ls_net.append(ls_n)
            r_bm_list.append(bm_r)

        q_ann = []
        for qi in range(5):
            if q_rets[qi]:
                nv = 1.0
                for r in q_rets[qi]:
                    nv *= (1.0 + r)
                ann_q = ((nv ** (ppy / len(q_rets[qi]))) - 1.0) * 100.0
                q_ann.append(round(ann_q, 2))
            else:
                q_ann.append(0.0)

        avg_to_lo = float(np.mean(to_lo_list)) * 100.0 if to_lo_list else 0.0
        avg_to_ls = float(np.mean(to_ls_list)) * 100.0 if to_ls_list else 0.0

        return {
            "horizon_weeks": H,
            "periods": len(dates_bt),
            "dates": dates_bt,
            "ic_mean": round(float(np.mean(ics)), 4) if ics else 0.0,
            "icir": round(float(np.mean(ics)) / max(float(np.std(ics)), 0.015), 2) if len(ics) > 2 else 0.0,
            "ic_hit": round(sum(1 for x in ics if x > 0) / max(len(ics), 1) * 100.0, 1),
            "avg_turnover_lo_pct": round(avg_to_lo, 1),
            "ann_turnover_lo_x": round(avg_to_lo / 100.0 * ppy, 1),
            "avg_turnover_ls_pct": round(avg_to_ls, 1),
            "ann_turnover_ls_x": round(avg_to_ls / 100.0 * ppy, 1),
            "quintiles_ann": q_ann,  # [Q1, Q2, Q3, Q4, Q5]
            "lo_gross": calc_metrics(r_lo_gross, nav_lo_gross, ppy),
            "lo_net": calc_metrics(r_lo_net, nav_lo_net, ppy),
            "ls_gross": calc_metrics(r_ls_gross, nav_ls_gross, ppy),
            "ls_net": calc_metrics(r_ls_net, nav_ls_net, ppy),
            "bm": calc_metrics(r_bm_list, nav_bm, ppy),
            "curves": {
                "lo_net": nav_lo_net[1:],
                "lo_gross": nav_lo_gross[1:],
                "ls_net": nav_ls_net[1:],
                "ls_gross": nav_ls_gross[1:],
                "q1": nav_q1[1:],
                "bm": nav_bm[1:],
            },
        }

    horizons_3y, horizons_oos, horizons_is = {}, {}, {}
    for H in (1, 2, 4):
        hk_key = f"{H}W"
        horizons_3y[hk_key] = {
            "ALL": run_horizon(H, "ALL", start_w=IS_START),
            "A": run_horizon(H, "A", start_w=IS_START),
            "HK": run_horizon(H, "HK", start_w=IS_START),
            "US": run_horizon(H, "US", start_w=IS_START),
            "TOP20_ALL": run_horizon(H, "ALL", start_w=IS_START, top_n=20),
        }
        horizons_oos[hk_key] = {
            "ALL": run_horizon(H, "ALL", start_w=OOS_START),
            "A": run_horizon(H, "A", start_w=OOS_START),
            "HK": run_horizon(H, "HK", start_w=OOS_START),
            "US": run_horizon(H, "US", start_w=OOS_START),
            "TOP20_ALL": run_horizon(H, "ALL", start_w=OOS_START, top_n=20),
        }
        horizons_is[hk_key] = {
            "ALL": run_horizon(H, "ALL", start_w=IS_START, end_w=IS_END),
            "A": run_horizon(H, "A", start_w=IS_START, end_w=IS_END),
            "HK": run_horizon(H, "HK", start_w=IS_START, end_w=IS_END),
            "US": run_horizon(H, "US", start_w=IS_START, end_w=IS_END),
            "TOP20_ALL": run_horizon(H, "ALL", start_w=IS_START, end_w=IS_END, top_n=20),
        }
        a3 = horizons_3y[hk_key]["ALL"]
        ao = horizons_oos[hk_key]["ALL"]
        print(f"[3Y  {hk_key} ALL] IC={a3['ic_mean']:+.4f} ICIR={a3['icir']:+.2f} | "
              f"LO Net={a3['lo_net']['ann_ret']:+6.2f}% (Sh {a3['lo_net']['sharpe']:.2f}) | "
              f"LS Net={a3['ls_net']['ann_ret']:+6.2f}% (Sh {a3['ls_net']['sharpe']:.2f}) | Q1..Q5={a3['quintiles_ann']}")
        print(f"[OOS {hk_key} ALL] IC={ao['ic_mean']:+.4f} ICIR={ao['icir']:+.2f} | "
              f"LO Net={ao['lo_net']['ann_ret']:+6.2f}% (Sh {ao['lo_net']['sharpe']:.2f}) | "
              f"LS Net={ao['ls_net']['ann_ret']:+6.2f}% (Sh {ao['ls_net']['sharpe']:.2f}) | Q1..Q5={ao['quintiles_ann']}")

    cov_summary = {}
    for dm in summ["dimensions"]:
        dk = dm["key"]
        cov_summary[dk] = {}
        for mk_u in ("A", "HK", "US"):
            ws = sorted(dim_cov_3y[mk_u].get(dk) or [])
            cov_summary[dk][mk_u] = {
                "weeks": len(ws),
                "total": n_weeks,
                "start": week_dates[ws[0]] if ws else None,
                "end": week_dates[ws[-1]] if ws else None,
            }

    bt_full = {
        "schema_version": "2.0.0",
        "generated_at": datetime.datetime.now(HKT).strftime("%Y-%m-%d %H:%M"),
        "asof": week_dates[-1],
        "full_range": [week_dates[IS_START], week_dates[-2]],
        "is_range": [week_dates[IS_START], week_dates[IS_END]],
        "oos_range": [week_dates[OOS_START], week_dates[-2]],
        "oos_split_date": week_dates[OOS_START],
        "cost_model": "双边交易成本 30bps × 真实换手率 + 空头腿年化融券费 150bps",
        "horizons": horizons_3y,
        "horizons_3y": horizons_3y,
        "horizons_oos": horizons_oos,
        "horizons_is": horizons_is,
        "coverage_3y": cov_summary,
        "summary_17d_vs_21d": {
            "oos_17d": summ["backtest"].get("oos_17d"),
            "oos_21d": summ["backtest"].get("oos_opt"),
            "oos_eq": summ["backtest"].get("oos_eq"),
        },
        "dimensions": summ["dimensions"],
        "factor_stats": summ["backtest"]["factor_stats"],
        "factor_stats_by_market": summ["backtest"].get("factor_stats_by_market") or {},
        "weights": summ["backtest"]["weights"],
    }
    bt_path = os.path.join(OUT_DIR, "backtest_full.json")
    safe_write_json(bt_path, bt_full, min_items=2)
    print(f"[Saved] {bt_path} ({os.path.getsize(bt_path)/1024:.1f} KB)")

    # ===================== LIVE LONG-ONLY & LONG-SHORT TRADE RECOMMENDATIONS =====================
    # Short-leg borrow metadata for HK & US
    hk_si_pct = {}
    hk_shares = short_hk.get("shares") or {}
    for c, v in (short_hk.get("si_last") or {}).items():
        sh = v.get("sh") if isinstance(v, dict) else v
        tot = hk_shares.get(c)
        if sh and tot and float(tot) > 0:
            hk_si_pct[c] = round(float(sh) / float(tot) * 100.0, 2)

    def build_trades_for_market(mkt_filter, n_lo=15, n_ls=12):
        pool = [r for r in stocks_list if (mkt_filter == "ALL" or r["m"] == mkt_filter) and r.get("sc") is not None]
        # 1. Long-Only Candidates: quality & risk filters (cov >= 10, fraud_quality >= 35, lockup >= 40)
        lo_cands = []
        for r in pool:
            d = r.get("d") or {}
            if r.get("cov", 0) < 10:
                continue
            if (d.get("fraud_quality") or 50) < 35:
                continue
            if (d.get("lockup") or 55) < 40:
                continue
            lo_cands.append(r)
        lo_cands.sort(key=lambda x: -x["sc"])

        # Apply sector diversity cap (max 30% of picks in one sector)
        sec_cnt = defaultdict(int)
        max_per_sec = max(3, int(n_lo * 0.30))
        lo_picks = []
        for r in lo_cands:
            sec = r.get("s") or "综合"
            if sec_cnt[sec] >= max_per_sec:
                continue
            sec_cnt[sec] += 1
            lo_picks.append(r)
            if len(lo_picks) >= n_lo:
                break

        # Inverse-volatility * excess-conviction weighting
        raw_ws = []
        for r in lo_picks:
            vol = max(15.0, min(80.0, ann_vol_20d.get(r["c"], 32.0)))
            conv = max(1.0, (r["sc"] - 50.0))
            raw_ws.append(conv / vol)
        tot_w = sum(raw_ws) or 1.0
        # Enforce 10% max single-stock cap (iterative normalize)
        norm_ws = [w / tot_w for w in raw_ws]
        for _ in range(5):
            norm_ws = [min(0.10, w) for w in norm_ws]
            s_w = sum(norm_ws) or 1.0
            norm_ws = [w / s_w for w in norm_ws]
        raw_ws = norm_ws
        tot_w = 1.0
        lo_out = []
        for r, rw in zip(lo_picks, raw_ws):
            vol = ann_vol_20d.get(r["c"], 32.0)
            px = r.get("px")
            stop_px = round(px * (1.0 - min(0.15, max(0.06, vol / 100.0 * 0.35))), 2) if px else None
            lo_out.append({
                "c": r["c"], "dc": r["dc"], "m": r["m"], "n": r["n"], "s": r["s"],
                "sc": r["sc"], "chg4": r.get("chg4"), "rt": r["rt"], "cov": r["cov"],
                "px": px, "fpe": r.get("fpe"), "vol20": vol,
                "wt": round(rw / tot_w * 100.0, 2),
                "stop_px": stop_px,
                "bull": r.get("bull") or [],
                "rev": (r.get("d") or {}).get("est_revision"),
                "tech": (r.get("d") or {}).get("technical"),
                "fund": (r.get("d") or {}).get("fundamental"),
            })

        # 2. Long-Short Portfolio (Long Top n_ls vs Short Bottom n_ls, dollar neutral 100% L / 100% S)
        ls_longs = lo_out[:n_ls]
        # Re-normalize long leg to 100%
        l_tot = sum(x["wt"] for x in ls_longs) or 1.0
        for x in ls_longs:
            x = dict(x)

        ls_long_out = [dict(x, leg_wt=round(x["wt"] / l_tot * 100.0, 2)) for x in ls_longs]

        # Short leg: lowest 21D score with cov >= 9
        sh_cands = [r for r in pool if r.get("cov", 0) >= 9]
        sh_cands.sort(key=lambda x: x["sc"])
        sh_sec = defaultdict(int)
        sh_picks = []
        for r in sh_cands:
            sec = r.get("s") or "综合"
            if sh_sec[sec] >= max(3, int(n_ls * 0.30)):
                continue
            sh_sec[sec] += 1
            sh_picks.append(r)
            if len(sh_picks) >= n_ls:
                break

        sh_raw_w = [max(1.0, 50.0 - r["sc"]) / max(15.0, min(80.0, ann_vol_20d.get(r["c"], 35.0))) for r in sh_picks]
        sh_tot = sum(sh_raw_w) or 1.0
        ls_short_out = []
        for r, rw in zip(sh_picks, sh_raw_w):
            vol = ann_vol_20d.get(r["c"], 35.0)
            note = "融券/低配规避候选" if r["m"] == "A" else (
                f"SI {hk_si_pct[r['c']]}%" if r["c"] in hk_si_pct else "可融券/期权对冲"
            )
            ls_short_out.append({
                "c": r["c"], "dc": r["dc"], "m": r["m"], "n": r["n"], "s": r["s"],
                "sc": r["sc"], "chg4": r.get("chg4"), "rt": r["rt"], "cov": r["cov"],
                "px": r.get("px"), "fpe": r.get("fpe"), "vol20": vol,
                "leg_wt": round(rw / sh_tot * 100.0, 2),
                "bear": r.get("bear") or [],
                "rev": (r.get("d") or {}).get("est_revision"),
                "short_note": note,
            })

        # 3. Same-Sector Market-Neutral Pairs (Top Long vs Bottom Short in identical sector & market)
        by_ms = defaultdict(list)
        for r in pool:
            if r.get("cov", 0) >= 10:
                by_ms[(r["m"], r.get("s") or "综合")].append(r)
        pairs_out = []
        for (mk, sec), arr in by_ms.items():
            if len(arr) < 4:
                continue
            arr.sort(key=lambda x: -x["sc"])
            L, S = arr[0], arr[-1]
            spread = round(L["sc"] - S["sc"], 1)
            if spread >= 14.0:
                pairs_out.append({
                    "m": mk, "s": sec, "spread": spread,
                    "long": {"c": L["c"], "dc": L["dc"], "n": L["n"], "sc": L["sc"], "px": L.get("px"), "bull": (L.get("bull") or [])[:2]},
                    "short": {"c": S["c"], "dc": S["dc"], "n": S["n"], "sc": S["sc"], "px": S.get("px"), "bear": (S.get("bear") or [])[:2]},
                })
        pairs_out.sort(key=lambda x: -x["spread"])

        # 4. Ex-Ante Portfolio Risk Model (60d daily return covariance -> Portfolio Vol, 95% 4W VaR, Eff-N, Top-3 Sectors)
        def calc_ex_ante_risk(legs):
            if not legs:
                return {"ann_vol": 0.0, "var95_4w": 0.0, "eff_n": 0.0, "top_sectors": []}
            # Build 60-day aligned return matrix from px_daily
            r_vecs, w_vec = [], []
            sec_w = defaultdict(float)
            for item, sgn in legs:
                c = item["c"]
                wt = float(item.get("leg_wt", item.get("wt", 0.0))) / 100.0 * sgn
                sec_w[item.get("s") or "综合"] += abs(wt)
                seq = px_daily.get(c) or []
                if len(seq) >= 25:
                    pxs = np.array([x[1] for x in seq[-61:]], dtype=float)
                    rets = np.diff(pxs) / np.where(pxs[:-1] > 0, pxs[:-1], 1.0)
                    rets = np.clip(rets, -0.25, 0.25)
                    if len(rets) < 60:
                        rets = np.pad(rets, (60 - len(rets), 0), mode="constant")
                    r_vecs.append(rets[-60:])
                    w_vec.append(wt)
            if len(r_vecs) >= 2:
                mat = np.vstack(r_vecs)
                wv = np.array(w_vec, dtype=float)
                port_r = wv @ mat
                ann_v = float(np.std(port_r)) * math.sqrt(252.0) * 100.0
            else:
                ann_v = 20.0
            var95_4w = round(1.645 * ann_v / math.sqrt(13.0), 2)
            abs_ws = [float(item.get("leg_wt", item.get("wt", 0.0))) / 100.0 for item, _ in legs]
            hhi = sum(x * x for x in abs_ws)
            eff_n = round(1.0 / hhi, 1) if hhi > 1e-6 else 0.0
            tot_abs = sum(sec_w.values()) or 1.0
            top_sec = [{"s": k, "wt": round(v / tot_abs * 100.0, 1)} for k, v in sorted(sec_w.items(), key=lambda kv: -kv[1])[:3]]
            return {"ann_vol": round(ann_v, 1), "var95_4w": var95_4w, "eff_n": eff_n, "top_sectors": top_sec}

        lo_risk = calc_ex_ante_risk([(x, 1.0) for x in lo_out])
        ls_risk = calc_ex_ante_risk([(x, 1.0) for x in ls_long_out] + [(x, -1.0) for x in ls_short_out])

        avg_l_sc = round(float(np.mean([x["sc"] for x in ls_long_out])), 1) if ls_long_out else 0.0
        avg_s_sc = round(float(np.mean([x["sc"] for x in ls_short_out])), 1) if ls_short_out else 0.0
        return {
            "lo_avg_score": round(float(np.mean([x["sc"] for x in lo_out])), 1) if lo_out else 0.0,
            "ls_long_avg": avg_l_sc,
            "ls_short_avg": avg_s_sc,
            "ls_spread": round(avg_l_sc - avg_s_sc, 1),
            "risk_model": {"lo": lo_risk, "ls": ls_risk},
            "long_only": lo_out,
            "ls_long": ls_long_out,
            "ls_short": ls_short_out,
            "sector_pairs": pairs_out[:12],
        }

    trades_out = {
        "schema_version": "1.0.0",
        "generated_at": datetime.datetime.now(HKT).strftime("%Y-%m-%d %H:%M"),
        "asof": week_dates[-1],
        "recommended_horizon": "4周（净夏普最高，换手成本最低；短周期可选2周）",
        "markets": {
            "ALL": build_trades_for_market("ALL", n_lo=24, n_ls=15),
            "A": build_trades_for_market("A", n_lo=15, n_ls=12),
            "HK": build_trades_for_market("HK", n_lo=15, n_ls=12),
            "US": build_trades_for_market("US", n_lo=15, n_ls=12),
        },
    }
    tr_path = os.path.join(OUT_DIR, "trades.json")
    safe_write_json(tr_path, trades_out, min_items=2)
    print(f"[Saved] {tr_path} ({os.path.getsize(tr_path)/1024:.1f} KB)")


if __name__ == "__main__":
    main()
