#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Build 3-year strict-PIT Valuation Backtest for peband/ -> peband/data/backtest.json:
  - Compares Original E/P, Upgraded Valuation (with PS/PB fallback for unprofitable stocks),
    Own-History PE-Band (52W/Exp), Pure 1/PS, and Pure 1/PB across A / HK / US.
  - Emits weekly PIT upgraded valuation scores (`scores`) for direct consumption by 24D engine v3.5!
  - Emits OOS 4W non-overlapping equity curves & latest Top-10 Undervalued / Top-5 Expensive picks per market.
"""
import datetime, json, math, os, sys
from collections import defaultdict
import numpy as np
from scipy.stats import spearmanr

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, REPO)
import tools.build_factor_engine as fe
from tools.data_fetcher import safe_write_json

HKT = datetime.timezone(datetime.timedelta(hours=8))


def main():
    uni = fe.load_json("shared/universe.json")
    yfc = (fe.load_json("shared/yf-consensus.json").get("stocks") or {})
    short_hk = fe.load_json("short/data/hk.json")
    short_us = fe.load_json("short/data/us.json")
    sec_map = fe.load_sector_map()
    summ = fe.load_json("conclusion/data/summary.json")
    week_dates = summ["dates"]
    n_weeks, IS_START, IS_END, OOS_START, OOS_END = len(week_dates), 2, 78, 79, len(week_dates) - 5

    stocks = {}
    for x in uni["a"]: stocks[x["raw_code"]] = {"code": x["raw_code"], "dc": x["code"], "n": x["name"], "market": "A", "sector": sec_map.get(("A", x["raw_code"])) or "综合"}
    for x in uni["hk"]: stocks[x["code"]] = {"code": x["code"], "dc": f"{x['code']}.HK", "n": x["name"], "market": "HK", "sector": x.get("sector") or "综合"}
    for x in uni["us"]: stocks[x["code"]] = {"code": x["code"], "dc": x["code"], "n": x["name"], "market": "US", "sector": x.get("sector") or "Other"}

    px_daily = fe.load_a_share_ohlcv(uni["a"])
    for mkt, sh_obj in (("US", short_us), ("HK", short_hk)):
        dts, ch = sh_obj.get("chart_dates") or [], sh_obj.get("chart") or {}
        for x in uni[mkt.lower()]:
            c, arr, seq = x["code"], ch.get(x["code"]) or [], []
            for i, dt in enumerate(dts):
                if i >= len(arr): break
                r = arr[i]
                if r[0] and r[0] > 0: seq.append((dt, float(r[0]), 0.0))
            if seq: px_daily[c] = seq

    weekly_close = {}
    for cid, seq in px_daily.items():
        dts, pxs = [x[0] for x in seq], [x[1] for x in seq]
        wc = [None] * n_weeks
        for wi, dt in enumerate(week_dates):
            lo, hi, idx = 0, len(dts) - 1, -1
            while lo <= hi:
                m = (lo + hi) // 2
                if dts[m] <= dt: idx = m; lo = m + 1
                else: hi = m - 1
            if idx >= 0: wc[wi] = pxs[idx]
        weekly_close[cid] = wc
    fwd4 = {c: [(wc[wi+4]/wc[wi]-1.0 if wc[wi] and wc[wi+4] and wc[wi]>0 and -0.75 <= wc[wi+4]/wc[wi]-1.0 <= 2.5 else None) for wi in range(n_weeks-4)] + [None]*4 for c, wc in weekly_close.items()}

    # Load PIT quarterly financials
    pit_raw = defaultdict(dict)
    for fn in ["compare/fin-idx-shsz300.json", "compare/fin-idx-spx500.json", "compare/fin-idx-hsi.json", "compare/fin-idx-hstech.json", "compare/fin-data.json"]:
        obj = fe.load_json(fn)
        for rk, sobj in (obj.get("stocks") or {}).items():
            cid = fe.norm_cid(rk)
            if cid not in stocks: continue
            mkt = stocks[cid]["market"]
            periods = sobj.get("periods") or []
            d = sobj.get("data") or sobj
            if not periods or not isinstance(d, dict): continue
            gv = lambda nm, i: (float(d[nm][i]) if nm in d and i < len(d[nm]) and isinstance(d[nm][i], (int, float)) and not math.isnan(d[nm][i]) else None)
            npct = lambda v, th=2.0: None if v is None else (v / 100.0 if abs(v) > th else v)
            for i, per in enumerate(periods):
                eff = fe.period_effective_date(per, market=mkt)
                if eff in pit_raw[cid]: continue
                ta, tl = gv("totalAssets", i), gv("totalLiabilities", i)
                pit_raw[cid][eff] = {
                    "eff": eff, "eps": gv("eps", i), "rev": gv("revenue", i), "fcf": gv("fcf", i),
                    "eq": (ta - tl) if (ta is not None and tl is not None) else None,
                    "eps_g": npct(gv("epsGrowth", i), 2.5), "rev_g": npct(gv("revenueGrowth", i), 2.5),
                }
    pit_fin = {c: [m[k] for k in sorted(m.keys())] for c, m in pit_raw.items()}

    shares_now = {}
    for c in stocks:
        y = yfc.get(c) or {}
        mc, px = y.get("marketCap"), (weekly_close.get(c) or [None] * n_weeks)[-1] or y.get("price")
        if isinstance(mc, (int, float)) and mc > 0 and px and px > 0:
            shares_now[c] = float(mc) / float(px)

    # Extract atomic PIT valuation metrics
    raw_ep = {c: [None] * n_weeks for c in stocks}
    raw_ntm = {c: [None] * n_weeks for c in stocks}
    raw_bp = {c: [None] * n_weeks for c in stocks}
    raw_sp = {c: [None] * n_weeks for c in stocks}
    raw_fcf = {c: [None] * n_weeks for c in stocks}
    raw_g = {c: [None] * n_weeks for c in stocks}
    raw_band_exp = {c: [None] * n_weeks for c in stocks}
    raw_band_52 = {c: [None] * n_weeks for c in stocks}
    is_unprof = {c: [False] * n_weeks for c in stocks}

    for cid, meta in stocks.items():
        pf_list = pit_fin.get(cid) or []
        wc = weekly_close.get(cid) or [None] * n_weeks
        sh_n = shares_now.get(cid)
        if not pf_list: continue
        ep_hist = [None] * n_weeks
        for wi, dt in enumerate(week_dates):
            px = wc[wi]
            if not px or px <= 0: continue
            lo, hi, pfi = 0, len(pf_list) - 1, -1
            while lo <= hi:
                m = (lo + hi) // 2
                if pf_list[m]["eff"] <= dt: pfi = m; lo = m + 1
                else: hi = m - 1
            if pfi < 0: continue
            rec = pf_list[pfi]
            mcap = (sh_n * px) if sh_n else None
            eps = rec["eps"]
            g = rec["eps_g"] if rec["eps_g"] is not None else rec["rev_g"]
            if g is not None: raw_g[cid][wi] = float(np.clip(g, -0.5, 1.0))
            g_c = float(np.clip(g or 0.0, -0.35, 0.55))
            if eps is not None:
                if eps <= 0: is_unprof[cid][wi] = True
                ey = eps / px
                if -0.5 < ey < 0.5:
                    raw_ep[cid][wi] = ey
                    ep_hist[wi] = ey
                    if eps > 0: raw_ntm[cid][wi] = ey * (1.0 + g_c)
            if mcap and mcap > 0:
                if rec["eq"] is not None and rec["eq"] > 0 and 0.01 < rec["eq"] / mcap < 10.0:
                    raw_bp[cid][wi] = rec["eq"] / mcap
                if rec["rev"] is not None and rec["rev"] > 0 and 0.005 < rec["rev"] / mcap < 30.0:
                    raw_sp[cid][wi] = rec["rev"] / mcap
                if rec["fcf"] is not None and -0.5 < rec["fcf"] / mcap < 0.5:
                    raw_fcf[cid][wi] = rec["fcf"] / mcap
            if ep_hist[wi] is not None:
                h_exp = [x for x in ep_hist[:wi + 1] if x is not None]
                h_52 = [x for x in ep_hist[max(0, wi - 52):wi + 1] if x is not None]
                if len(h_exp) >= 8 and float(np.std(h_exp)) > 1e-5:
                    raw_band_exp[cid][wi] = float(np.clip((ep_hist[wi] - float(np.mean(h_exp))) / float(np.std(h_exp)), -3.0, 3.0))
                if len(h_52) >= 8 and float(np.std(h_52)) > 1e-5:
                    raw_band_52[cid][wi] = float(np.clip((ep_hist[wi] - float(np.mean(h_52))) / float(np.std(h_52)), -3.0, 3.0))

    # Build upgraded valuation score per market + comparison benchmarks
    models = ("orig_ep", "upgraded", "band_52w", "pure_sp", "pure_bp")
    panels = {mk_m: {c: [None] * n_weeks for c in stocks} for mk_m in models}

    for wi in range(n_weeks):
        for mkt in ("A", "HK", "US"):
            mcids = [c for c, m in stocks.items() if m["market"] == mkt]
            def std_m(rd):
                zm = fe.rank_normal_z({c: rd[c][wi] for c in mcids if rd[c][wi] is not None})
                return fe.neutralize_z(zm, stocks, {}, "sector") if mkt == "US" else zm

            z_ep = std_m(raw_ep)
            z_ntm = std_m(raw_ntm)  # profitable only!
            z_bp = std_m(raw_bp)
            z_sp = std_m(raw_sp)
            z_fcf = std_m(raw_fcf)
            z_g = std_m(raw_g)
            z_bexp = std_m(raw_band_exp)
            z_b52 = std_m(raw_band_52)

            # Unprofitable fallback: NTM E/P for profitable; PB (HK/US) or PS (A) with -0.35 sigma penalty for unprofitable!
            z_ntm_fb = {}
            for c in mcids:
                if c in z_ntm:
                    z_ntm_fb[c] = z_ntm[c]
                else:
                    fb = z_sp.get(c) if mkt == "A" else z_bp.get(c)
                    if fb is None: fb = z_bp.get(c) if mkt == "A" else z_sp.get(c)
                    if fb is not None: z_ntm_fb[c] = fb - 0.35
            z_ntm_fb = fe.rank_normal_z(z_ntm_fb)
            if mkt == "US": z_ntm_fb = fe.neutralize_z(z_ntm_fb, stocks, {}, "sector")

            # Market-specific upgraded valuation
            rc_up = {}
            for c in mcids:
                num, den = 0.0, 0.0
                if mkt == "US":
                    # US (sector-neutral): 35% NTM_EP(PB fallback) + 35% (1/PS) + 30% (1/PB)
                    for zd, w in ((z_ntm_fb, 0.35), (z_sp, 0.35), (z_bp, 0.30)):
                        if c in zd: num += w * zd[c]; den += w
                elif mkt == "HK":
                    # HK: 55% E/P + 45% NTM_EP(PB fallback)
                    for zd, w in ((z_ep, 0.55), (z_ntm_fb, 0.45)):
                        if c in zd: num += w * zd[c]; den += w
                else:
                    # A-share: 45% GARP(0.65*NTM_EP_PSfb + 0.35*Growth) + 30% FCF/P + 25% Own-History Expanding Band
                    if c in z_ntm_fb:
                        garp = 0.65 * z_ntm_fb[c] + (0.35 * z_g[c] if c in z_g else 0.0)
                        num += 0.45 * garp; den += 0.45
                    if c in z_fcf: num += 0.30 * z_fcf[c]; den += 0.30
                    if c in z_bexp: num += 0.25 * z_bexp[c]; den += 0.25
                if den > 0: rc_up[c] = num / den
            z_up = fe.rank_normal_z(rc_up)
            if mkt == "US": z_up = fe.neutralize_z(z_up, stocks, {}, "sector")

            for name, zd in [("orig_ep", z_ep), ("upgraded", z_up), ("band_52w", z_b52), ("pure_sp", z_sp), ("pure_bp", z_bp)]:
                for c, zv in zd.items():
                    panels[name][c][wi] = round(fe.clamp(50.0 + zv * 15.0, 5.0, 95.0), 1)

    # Evaluate all models per market & global
    bt_out = {"by_market": {}, "global": {}}
    print("================ PEBAND UPGRADED VALUATION BACKTEST (OOS 4W, 30bps) ================")
    for mk in ("A", "HK", "US"):
        bt_out["by_market"][mk] = {}
        print(f"\n--- {mk} ---")
        for mname in models:
            bi = fe.eval_bt_slice(panels[mname], fwd4, stocks, week_dates, IS_START, IS_END, 4, mk)
            bo = fe.eval_bt_slice(panels[mname], fwd4, stocks, week_dates, OOS_START, OOS_END, 4, mk)
            bt_out["by_market"][mk][mname] = {"is": bi, "oos": bo}
            print(f"  {mname:10s} | IS IC={bi['ic_mean']:+.4f}({bi['icir']:+.2f}) LS={bi['ls']['ann_ret']:+6.1f}% | "
                  f"OOS IC={bo['ic_mean']:+.4f}({bo['icir']:+.2f}) LO={bo['lo']['ann_ret']:+6.1f}% LS={bo['ls']['ann_ret']:+6.1f}%(Sh {bo['ls']['sharpe']:+.2f},MDD {bo['ls']['mdd']:5.1f}%)")
    for mname in models:
        bo = fe.eval_bt_slice(panels[mname], fwd4, stocks, week_dates, OOS_START, OOS_END, 4, "ALL")
        bt_out["global"][mname] = {"oos": bo}
        print(f"  ALL {mname:8s} | OOS IC={bo['ic_mean']:+.4f}({bo['icir']:+.2f}) LO={bo['lo']['ann_ret']:+6.1f}% LS={bo['ls']['ann_ret']:+6.1f}%(Sh {bo['ls']['sharpe']:+.2f},MDD {bo['ls']['mdd']:5.1f}%)")

    # Latest picks per market (Top 10 Undervalued & Bottom 5 Expensive)
    last_wi = n_weeks - 1
    picks = {}
    for mk in ("A", "HK", "US"):
        mcids = [c for c, m in stocks.items() if m["market"] == mk and panels["upgraded"][c][last_wi] is not None]
        ranked = sorted([(panels["upgraded"][c][last_wi], c) for c in mcids], key=lambda x: -x[0])
        def pack(sc, c):
            y = yfc.get(c) or {}
            fpe = round(float(y["forwardPE"]), 1) if isinstance(y.get("forwardPE"), (int, float)) and 0 < y["forwardPE"] < 300 else None
            pb = round(float(y["priceToBook"]), 2) if isinstance(y.get("priceToBook"), (int, float)) and 0 < y["priceToBook"] < 100 else None
            ps = round(float(y["priceToSales"]), 2) if isinstance(y.get("priceToSales"), (int, float)) and 0 < y["priceToSales"] < 100 else None
            mode = ("PS/PB替代" if is_unprof[c][last_wi] else "NTM PE主锚")
            return {"c": c, "dc": stocks[c]["dc"], "n": stocks[c]["n"], "s": stocks[c]["sector"], "sc": sc, "fpe": fpe, "pb": pb, "ps": ps, "mode": mode}
        picks[mk] = {"cheap": [pack(sc, c) for sc, c in ranked[:10]], "expensive": [pack(sc, c) for sc, c in ranked[-5:][::-1]]}

    # Test impact inside 24D v3.4 composite!
    hist_all = {}
    for mk in ("A", "HK", "US"): hist_all.update(fe.load_json(f"conclusion/data/hist_{mk.lower()}.json")["stocks"])
    cn_mac, us_mac = fe.build_china_us_macro_regimes(week_dates)
    w_base = summ["backtest"]["weights"]
    print("\n================ IMPACT INSIDE 24D v3.4 COMPOSITE (OOS 4W, 30bps) ================")
    for label, use_new in [("v3.4 Baseline (old E/P)", False), ("v3.4 + Upgraded Valuation (PS/PB fallback)", True)]:
        comp = {c: [None] * n_weeks for c in stocks}
        for wi in range(n_weeks):
            for mkt in ("A", "HK", "US"):
                mcids = [c for c, m in stocks.items() if m["market"] == mkt]
                mac = us_mac[wi] if mkt == "US" else cn_mac[wi]
                tilt = math.tanh((mac - 50.0) / 14.0)
                bw = w_base[mkt]
                rc = {}
                for c in mcids:
                    sh = hist_all.get(c) or {}
                    num, den = 0.0, 0.0
                    for dk in fe.CONT_DIMS:
                        w = bw.get(dk, 0.0)
                        if w <= 0: continue
                        if use_new and dk == "ntm_val":
                            v = panels["upgraded"][c][wi]
                            zv = ((v - 50.0) / 15.0) if v is not None else None
                        else:
                            arr = sh.get(dk)
                            v = arr[wi] if (arr and wi < len(arr)) else None
                            zv = ((v - 50.0) / 16.0) if v is not None else None
                        if zv is None: continue
                        if dk in ("fundamental", "ntm_val", "fraud_quality"): w *= (1.0 - 0.14 * tilt)
                        elif dk in ("technical", "residual_momentum", "flow_liq", "etf_flow"): w *= (1.0 + 0.14 * tilt)
                        num += zv * w; den += w
                    if den > 0: rc[c] = num / den
                for c, zv in fe.rank_normal_z(rc).items(): comp[c][wi] = round(fe.clamp(50.0 + zv * 15.0, 5.0, 95.0), 1)
        print(f"\n[{label}]")
        for mk in ("A", "HK", "US", "ALL"):
            bt = fe.eval_bt_slice(comp, fwd4, stocks, week_dates, OOS_START, OOS_END, 4, mk)
            print(f"  {mk:3s} | IC={bt['ic_mean']:+.4f}({bt['icir']:+.2f}) | LO={bt['lo']['ann_ret']:+6.2f}%(Sh {bt['lo']['sharpe']:.2f}) | LS={bt['ls']['ann_ret']:+6.2f}%(Sh {bt['ls']['sharpe']:.2f},MDD {bt['ls']['mdd']:5.1f}%)")

    payload = {
        "schema_version": "1.0.0",
        "generated_at": datetime.datetime.now(HKT).strftime("%Y-%m-%d %H:%M"),
        "asof": week_dates[-1],
        "is_range": [week_dates[IS_START], week_dates[IS_END]],
        "oos_range": [week_dates[OOS_START], week_dates[OOS_END]],
        "formulas": {
            "US": "行业中性：35% NTM E/P（未盈利股用 1/PB 替代并扣 0.35σ 盈利折价）+ 35% 1/PS + 30% 1/PB",
            "HK": "55% 静态 E/P + 45% NTM E/P（未盈利股用 1/PB 替代并扣 0.35σ 盈利折价）",
            "A": "45% GARP（65% NTM E/P[未盈利股 1/PS 替代] + 35% 盈利增速）+ 30% FCF/P + 25% 全历史自身 PE-Band 分位",
        },
        "backtest": bt_out,
        "picks": picks,
        "dates": week_dates,
        "scores": {c: panels["upgraded"][c] for c in stocks if any(v is not None for v in panels["upgraded"][c])},
    }
    out_p = os.path.join(REPO, "peband", "data", "backtest.json")
    safe_write_json(out_p, payload, min_items=4)
    print(f"\n[peband/data/backtest.json] Saved ({os.path.getsize(out_p)/1024:.1f} KB, {len(payload['scores'])} stocks)")


if __name__ == "__main__":
    main()
