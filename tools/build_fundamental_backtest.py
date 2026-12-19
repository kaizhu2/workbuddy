#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Build 3-Year Pure-PIT Deep Fundamental Backtest across A-Share, HK, and US.
Outputs: fundamental/data/backtest.json

Upgraded v3.8 Multi-Pillar Orthogonal Fundamental Composites (strict den >= 0.50 coverage gate,
PIT lag: A-share FY +120d, HK/US FY +90d, Q1-Q3 +45d):
  - A-Share (6-Pillar):  op_ta (0.25) + ebitda_ta (0.20) + asset_turn (0.20) + op_g (0.15) + rev_g (0.10) + d_rec_ctrl (0.10)
  - HK      (6-Pillar):  cma (0.30) + d_gm (0.15) + inv_ctrl (0.15) + low_lev (0.15) + d_rec_ctrl (0.15) + op_ta (0.10)
  - US      (5-Pillar SN): cma (0.35) + pay_rev (0.20) + d_rec_ctrl (0.15) + d_gm (0.15) + d_pay_rev (0.15) [sector-neutral]
"""
import datetime as dt
import json
import math
import os
import sys
from collections import defaultdict
import numpy as np

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, REPO)
import tools.build_factor_engine as fe

OUT_PATH = os.path.join(REPO, "fundamental", "data", "backtest.json")

MULTI_SPECS = {
    "A":  ("cs", {"op_ta": 0.25, "ebitda_ta": 0.20, "asset_turn": 0.20, "op_g": 0.15, "rev_g": 0.10, "d_rec_ctrl": 0.10}),
    "HK": ("cs", {"cma": 0.30, "d_gm": 0.15, "inv_ctrl": 0.15, "low_lev": 0.15, "d_rec_ctrl": 0.15, "op_ta": 0.10}),
    "US": ("sn", {"cma": 0.35, "pay_rev": 0.20, "d_rec_ctrl": 0.15, "d_gm": 0.15, "d_pay_rev": 0.15}),
}

V37_SPECS = {
    "A":  ("cs", {"op_ta": 0.70, "rev_g": 0.30}),
    "HK": ("cs", {"cma": 0.50, "d_gm": 0.30, "op_ta": 0.20}),
    "US": ("sn", {"cma": 0.65, "d_gm": 0.35}),
}

ORIG_SPECS = {
    "A":  ("cs", {"roe": 0.30, "om": 0.25, "rev_g": 0.25, "low_lev": 0.20}),
    "HK": ("cs", {"roe": 0.30, "om": 0.25, "rev_g": 0.25, "low_lev": 0.20}),
    "US": ("sn", {"roe": 0.30, "om": 0.25, "rev_g": 0.25, "low_lev": 0.20}),
}


def sanitize(obj):
    if isinstance(obj, float):
        return None if (math.isnan(obj) or math.isinf(obj)) else round(obj, 4)
    if isinstance(obj, (np.floating,)):
        v = float(obj)
        return None if (math.isnan(v) or math.isinf(v)) else round(v, 4)
    if isinstance(obj, (np.integer,)):
        return int(obj)
    if isinstance(obj, dict):
        return {k: sanitize(v) for k, v in obj.items()}
    if isinstance(obj, list):
        return [sanitize(v) for v in obj]
    return obj


def build_pit_factors(stocks, week_dates):
    n_weeks = len(week_dates)
    pit_raw = defaultdict(dict)
    for fn in [
        "compare/fin-idx-shsz300.json",
        "compare/fin-idx-spx500.json",
        "compare/fin-idx-hsi.json",
        "compare/fin-idx-hstech.json",
        "compare/fin-data.json",
    ]:
        p = os.path.join(REPO, fn)
        if not os.path.exists(p):
            continue
        obj = fe.load_json(fn)
        for rk, sobj in (obj.get("stocks") or {}).items():
            cid = fe.norm_cid(rk)
            if cid not in stocks:
                continue
            mkt = stocks[cid]["market"]
            periods = sobj.get("periods") or []
            d = sobj.get("data") or sobj
            if not periods or not isinstance(d, dict):
                continue
            gv = lambda nm, i: (
                float(d[nm][i])
                if nm in d and i < len(d[nm]) and isinstance(d[nm][i], (int, float)) and not math.isnan(d[nm][i])
                else None
            )
            npct = lambda v, th=1.8: None if v is None else (v / 100.0 if abs(v) > th else v)
            for i, per in enumerate(periods):
                eff = fe.period_effective_date(per, market=mkt)
                if eff in pit_raw[cid]:
                    continue
                pit_raw[cid][eff] = {
                    "eff": eff,
                    "period": str(per),
                    "rev": gv("revenue", i),
                    "op": gv("operatingIncome", i),
                    "ebitda": gv("ebitda", i),
                    "ta": gv("totalAssets", i),
                    "rec": gv("receivables", i),
                    "inv": gv("inventory", i),
                    "pay": gv("payables", i),
                    "gm": npct(gv("grossMargin", i), 1.5),
                    "om": npct(gv("operatingMargin", i), 1.5),
                    "roe": npct(gv("roe", i), 1.5),
                    "roa": npct(gv("roa", i), 1.5),
                    "dar": npct(gv("debtAssetRatio", i), 1.5),
                    "rev_g": npct(gv("revenueGrowth", i), 2.5),
                    "op_g": npct(gv("opGrowth", i), 2.5),
                    "eps_g": npct(gv("epsGrowth", i), 2.5),
                }

    fkeys = [
        "op_ta", "ebitda_ta", "asset_turn", "cma", "low_lev",
        "d_gm", "inv_ctrl", "d_rec_ctrl", "pay_rev", "d_pay_rev",
        "op_g", "rev_g", "roe", "om",
    ]
    pit_f = defaultdict(list)
    for cid, emap in pit_raw.items():
        seq = [emap[k] for k in sorted(emap.keys())]
        for i, cur in enumerate(seq):
            prev = seq[i - 1] if i > 0 else None
            prev_y = seq[max(0, i - 4)] if i >= 2 else prev
            r = {"eff": cur["eff"], "period": cur["period"]}
            ta, rev = cur["ta"], cur["rev"]
            if ta and ta > 0:
                if cur["op"] is not None:
                    r["op_ta"] = float(np.clip(cur["op"] / ta, -0.5, 0.8))
                if cur["ebitda"] is not None:
                    r["ebitda_ta"] = float(np.clip(cur["ebitda"] / ta, -0.5, 1.0))
                if rev is not None and rev > 0:
                    r["asset_turn"] = float(np.clip(rev / ta, 0.0, 4.0))
                if prev_y and prev_y["ta"] and prev_y["ta"] > 0:
                    r["cma"] = -float(np.clip(ta / prev_y["ta"] - 1.0, -0.5, 1.5))
            if rev and rev > 0 and cur["pay"] is not None:
                r["pay_rev"] = float(np.clip(cur["pay"] / rev, 0.0, 1.5))
            if cur["roe"] is not None:
                r["roe"] = float(np.clip(cur["roe"], -0.5, 0.8))
            elif cur["roa"] is not None:
                r["roe"] = float(np.clip(cur["roa"] * 2.0, -0.5, 0.8))
            if cur["om"] is not None:
                r["om"] = float(np.clip(cur["om"], -0.5, 0.7))
            if cur["dar"] is not None:
                r["low_lev"] = -float(np.clip(cur["dar"], 0.0, 1.0))
            if cur["rev_g"] is not None:
                r["rev_g"] = float(np.clip(cur["rev_g"], -0.5, 1.2))
            og = cur["op_g"] if cur["op_g"] is not None else cur["eps_g"]
            if og is not None:
                r["op_g"] = float(np.clip(og, -0.6, 1.5))
            if prev:
                if cur["gm"] is not None and prev["gm"] is not None:
                    r["d_gm"] = float(np.clip(cur["gm"] - prev["gm"], -0.25, 0.25))
                if rev and rev > 0 and prev["rev"] and prev["rev"] > 0:
                    if cur["rec"] is not None and prev["rec"] is not None:
                        r["d_rec_ctrl"] = -float(np.clip(cur["rec"] / rev - prev["rec"] / prev["rev"], -0.5, 0.5))
                    if cur["inv"] is not None and prev["inv"] is not None:
                        r["inv_ctrl"] = -float(np.clip(cur["inv"] / rev - prev["inv"] / prev["rev"], -0.5, 0.5))
                    if cur["pay"] is not None and prev["pay"] is not None:
                        r["d_pay_rev"] = float(np.clip(cur["pay"] / rev - prev["pay"] / prev["rev"], -0.5, 0.5))
            pit_f[cid].append(r)

    raw = {k: {c: [None] * n_weeks for c in stocks} for k in fkeys}
    latest_meta = {}
    for c, fl in pit_f.items():
        if fl:
            latest_meta[c] = fl[-1]
        for wi, dts in enumerate(week_dates):
            lo, hi, pfi = 0, len(fl) - 1, -1
            while lo <= hi:
                m = (lo + hi) // 2
                if fl[m]["eff"] <= dts:
                    pfi = m
                    lo = m + 1
                else:
                    hi = m - 1
            if pfi >= 0:
                for k in fkeys:
                    if k in fl[pfi]:
                        raw[k][c][wi] = fl[pfi][k]
    return fkeys, raw, latest_meta


def build_strategy_panel(specs_by_mkt, z_cs, z_sn, stocks, n_weeks, min_den=0.50):
    pnl = {c: [None] * n_weeks for c in stocks}
    for wi in range(n_weeks):
        for mkt in ("A", "HK", "US"):
            mode, weights = specs_by_mkt[mkt]
            z_src = z_sn if mode == "sn" else z_cs
            mcids = [c for c, m in stocks.items() if m["market"] == mkt]
            comb = {}
            for c in mcids:
                num, den = 0.0, 0.0
                for k, w in weights.items():
                    v = z_src[k][c][wi]
                    if v is not None:
                        num += w * v
                        den += abs(w)
                if den >= min_den:
                    comb[c] = num / den
            zm = fe.rank_normal_z(comb)
            for c, zv in zm.items():
                pnl[c][wi] = round(fe.clamp(50.0 + zv * 15.0, 5.0, 95.0), 1)
    return pnl


def compute_equity_curve(pnl, fwd4, stocks, week_dates, start_wi, end_wi, mkt_filter, cost_bps=30.0):
    cids = [c for c, m in stocks.items() if (mkt_filter == "ALL" or m["market"] == mkt_filter)]
    dates_out = []
    lo_nav, ls_nav, ew_nav = [1.0], [1.0], [1.0]
    cost = cost_bps / 10000.0
    step = 4
    first_dt = week_dates[start_wi]
    dates_out.append(first_dt)
    for wi in range(start_wi, end_wi + 1, step):
        pairs = [(pnl[c][wi], fwd4[c][wi]) for c in cids if pnl[c][wi] is not None and fwd4[c][wi] is not None]
        if len(pairs) < 10:
            continue
        pairs.sort(key=lambda x: x[0])
        k = max(2, int(round(len(pairs) * 0.20)))
        bot_r = float(np.mean([r for _, r in pairs[:k]]))
        top_r = float(np.mean([r for _, r in pairs[-k:]]))
        ew_r = float(np.mean([r for _, r in pairs]))
        lo_r = top_r - cost * 0.5
        ls_r = (top_r - bot_r) - cost
        lo_nav.append(round(lo_nav[-1] * (1.0 + lo_r), 4))
        ls_nav.append(round(ls_nav[-1] * (1.0 + ls_r), 4))
        ew_nav.append(round(ew_nav[-1] * (1.0 + ew_r), 4))
        dates_out.append(week_dates[min(len(week_dates) - 1, wi + step)])
    return {"dates": dates_out, "lo": lo_nav, "ls": ls_nav, "ew": ew_nav}


def main():
    uni = fe.load_json("shared/universe.json")
    short_hk = fe.load_json("short/data/hk.json")
    short_us = fe.load_json("short/data/us.json")
    sec_map = fe.load_sector_map()
    summ = fe.load_json("conclusion/data/summary.json")
    week_dates = summ["dates"]
    n_weeks = len(week_dates)
    IS_START, IS_END = 2, 78
    OOS_START, OOS_END = 79, n_weeks - 5

    stocks = {}
    for x in uni["a"]:
        stocks[x["raw_code"]] = {"code": x["raw_code"], "name": x.get("name", x["raw_code"]), "market": "A", "sector": sec_map.get(("A", x["raw_code"])) or "综合"}
    for x in uni["hk"]:
        stocks[x["code"]] = {"code": x["code"], "name": x.get("name", x["code"]), "market": "HK", "sector": x.get("sector") or "综合"}
    for x in uni["us"]:
        stocks[x["code"]] = {"code": x["code"], "name": x.get("name", x["code"]), "market": "US", "sector": x.get("sector") or "Other"}

    px_daily = fe.load_a_share_ohlcv(uni["a"])
    for mkt, sh_obj in (("US", short_us), ("HK", short_hk)):
        dts, ch = sh_obj.get("chart_dates") or [], sh_obj.get("chart") or {}
        for x in uni[mkt.lower()]:
            c, arr, seq = x["code"], ch.get(x["code"]) or [], []
            for i, dts_i in enumerate(dts):
                if i >= len(arr):
                    break
                r = arr[i]
                if r[0] and r[0] > 0:
                    seq.append((dts_i, float(r[0]), 0.0))
            if seq:
                px_daily[c] = seq

    weekly_close = {}
    for cid, seq in px_daily.items():
        dts, pxs = [x[0] for x in seq], [x[1] for x in seq]
        wc = [None] * n_weeks
        for wi, dts_i in enumerate(week_dates):
            lo, hi, idx = 0, len(dts) - 1, -1
            while lo <= hi:
                m = (lo + hi) // 2
                if dts[m] <= dts_i:
                    idx = m
                    lo = m + 1
                else:
                    hi = m - 1
            if idx >= 0:
                wc[wi] = pxs[idx]
        weekly_close[cid] = wc

    fwd4 = {}
    for c, wc in weekly_close.items():
        arr = [None] * n_weeks
        for wi in range(n_weeks - 4):
            if wc[wi] and wc[wi + 4] and wc[wi] > 0:
                r = wc[wi + 4] / wc[wi] - 1.0
                if -0.75 <= r <= 2.5:
                    arr[wi] = r
        fwd4[c] = arr

    print("[Fundamental BT] Building pure-PIT fundamental factors across 1,501 stocks...")
    fkeys, raw, latest_meta = build_pit_factors(stocks, week_dates)

    z_cs = {k: {c: [None] * n_weeks for c in stocks} for k in fkeys}
    z_sn = {k: {c: [None] * n_weeks for c in stocks} for k in fkeys}
    for wi in range(n_weeks):
        for mkt in ("A", "HK", "US"):
            mcids = [c for c, m in stocks.items() if m["market"] == mkt]
            for k in fkeys:
                zm = fe.rank_normal_z({c: raw[k][c][wi] for c in mcids if raw[k][c][wi] is not None})
                for c, zv in zm.items():
                    z_cs[k][c][wi] = zv
                zn = fe.neutralize_z(zm, stocks, {}, "sector")
                for c, zv in zn.items():
                    z_sn[k][c][wi] = zv

    strat_defs = [
        ("multi_pillar", "新多因子深度基本面 (v3.8 推荐)", MULTI_SPECS, 0.50),
        ("v37_core",     "v3.7 精简 2-3 因子版",            V37_SPECS,   0.01),
        ("orig_v3",      "原 4 支柱静态版 (ROE/OM/RevG/Lev)", ORIG_SPECS,  0.30),
        ("cma_only",     "单一 CMA 保守资产增长",            {"A": ("cs", {"cma": 1.0}), "HK": ("cs", {"cma": 1.0}), "US": ("sn", {"cma": 1.0})}, 0.50),
        ("op_ta_only",   "单一 OP/TA 营业盈利效率",          {"A": ("cs", {"op_ta": 1.0}), "HK": ("cs", {"op_ta": 1.0}), "US": ("sn", {"op_ta": 1.0})}, 0.50),
    ]

    panels = {}
    results = {}
    for skey, sname, specs, mden in strat_defs:
        pnl = build_strategy_panel(specs, z_cs, z_sn, stocks, n_weeks, min_den=mden)
        panels[skey] = pnl
        res_m = {}
        for mkt in ("ALL", "A", "HK", "US"):
            cids = [c for c, m in stocks.items() if (mkt == "ALL" or m["market"] == mkt)]
            sub_pnl = {c: pnl[c] for c in cids}
            sub_stk = {c: stocks[c] for c in cids}
            bi = fe.eval_bt_slice(sub_pnl, fwd4, sub_stk, week_dates, IS_START, IS_END, 4, mkt)
            bo = fe.eval_bt_slice(sub_pnl, fwd4, sub_stk, week_dates, OOS_START, OOS_END, 4, mkt)
            bf = fe.eval_bt_slice(sub_pnl, fwd4, sub_stk, week_dates, IS_START, OOS_END, 4, mkt)
            cov = float(np.mean([sum(1 for c in cids if pnl[c][wi] is not None) / max(1, len(cids)) * 100 for wi in range(OOS_START, OOS_END + 1)]))
            res_m[mkt] = {
                "cov_pct": round(cov, 1),
                "is":  {"ic": bi["ic_mean"], "icir": bi["icir"], "lo": bi["lo"]["ann_ret"], "ls": bi["ls"]["ann_ret"], "sharpe": bi["ls"]["sharpe"], "mdd": bi["ls"]["mdd"]},
                "oos": {"ic": bo["ic_mean"], "icir": bo["icir"], "lo": bo["lo"]["ann_ret"], "lo_sh": bo["lo"]["sharpe"], "ls": bo["ls"]["ann_ret"], "sharpe": bo["ls"]["sharpe"], "mdd": bo["ls"]["mdd"], "win": bo["ls"]["win_rate"]},
                "full":{"ic": bf["ic_mean"], "icir": bf["icir"], "lo": bf["lo"]["ann_ret"], "ls": bf["ls"]["ann_ret"], "sharpe": bf["ls"]["sharpe"]},
            }
        results[skey] = {"name": sname, "metrics": res_m}
        print(
            f"  {skey:13s} | ALL OOS IC={res_m['ALL']['oos']['ic']:+.4f} LS={res_m['ALL']['oos']['ls']:+5.1f}%(Sh {res_m['ALL']['oos']['sharpe']:+.2f}) | "
            f"A={res_m['A']['oos']['ic']:+.4f}/{res_m['A']['oos']['ls']:+5.1f}% | "
            f"HK={res_m['HK']['oos']['ic']:+.4f}/{res_m['HK']['oos']['ls']:+5.1f}% | "
            f"US={res_m['US']['oos']['ic']:+.4f}/{res_m['US']['oos']['ls']:+5.1f}%"
        )

    win_pnl = panels["multi_pillar"]
    equity_curves = {}
    for mkt in ("ALL", "A", "HK", "US"):
        equity_curves[mkt] = compute_equity_curve(win_pnl, fwd4, stocks, week_dates, OOS_START, OOS_END, mkt, cost_bps=30.0)

    # Latest Top 10 & Bottom 5 picks per market
    last_wi = n_weeks - 1
    picks = {}
    for mkt in ("A", "HK", "US"):
        rows = []
        for c, m in stocks.items():
            if m["market"] != mkt:
                continue
            sc = win_pnl[c][last_wi]
            if sc is None:
                continue
            lm = latest_meta.get(c) or {}
            rows.append({
                "code": c,
                "name": m["name"],
                "sector": m["sector"],
                "score": sc,
                "period": lm.get("period") or "—",
                "op_ta": round(lm["op_ta"] * 100, 1) if "op_ta" in lm else None,
                "asset_turn": round(lm["asset_turn"], 2) if "asset_turn" in lm else None,
                "cma": round(-lm["cma"] * 100, 1) if "cma" in lm else None,  # display as Asset Growth YoY %
                "d_gm": round(lm["d_gm"] * 100, 1) if "d_gm" in lm else None,
                "d_rec_ctrl": round(lm["d_rec_ctrl"] * 100, 1) if "d_rec_ctrl" in lm else None,
                "pay_rev": round(lm["pay_rev"] * 100, 1) if "pay_rev" in lm else None,
                "low_lev": round(-lm["low_lev"] * 100, 1) if "low_lev" in lm else None,  # display as Debt/Assets %
                "op_g": round(lm["op_g"] * 100, 1) if "op_g" in lm else None,
            })
        rows.sort(key=lambda x: -x["score"])
        picks[mkt] = {"top": rows[:10], "bottom": list(reversed(rows[-5:])) if len(rows) >= 5 else []}

    # Compact weekly PIT scores for build_factor_engine.py consumption
    compact_scores = {}
    for c, arr in win_pnl.items():
        if any(v is not None for v in arr):
            compact_scores[c] = arr

    out = {
        "schema_version": "3.8.0",
        "updated_at": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "as_of": week_dates[-1],
        "pit_lags": {"A_FY": "+120d", "HK_US_FY": "+90d", "Q1_Q3": "+45d", "min_weight_coverage": 0.50},
        "window": {
            "is": [week_dates[IS_START], week_dates[IS_END]],
            "oos": [week_dates[OOS_START], week_dates[OOS_END]],
            "horizon_weeks": 4,
            "cost_bps": 30,
        },
        "formulas": {
            "A":  "6 因子质量效率成长组合（横截面）：OP/TA(25%) + EBITDA/TA(20%) + 资产周转率(20%) + 营业利润增速(15%) + 营收增速(10%) + 应收占比改善(10%)，严格要求核心权重覆盖≥50%",
            "HK": "6 因子资本纪律+营运质量组合（横截面）：CMA资产保守增长(30%) + 毛利率边际变化(15%) + 存货周转改善(15%) + 低资产负债率(15%) + 应收占比改善(15%) + OP/TA(10%)，严格要求权重覆盖≥50%",
            "US": "5 因子资本纪律+供应链浮存组合（行业中性）：CMA资产保守增长(35%) + 应付账款/营收议价能力(20%) + 应收占比改善(15%) + 毛利率边际变化(15%) + 应付占比边际提升(15%)，行业中性化且覆盖≥50%",
        },
        "dates": week_dates,
        "strategies": results,
        "equity_curves": equity_curves,
        "picks": picks,
        "scores": compact_scores,
    }

    os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)
    with open(OUT_PATH, "w", encoding="utf-8") as f:
        json.dump(sanitize(out), f, ensure_ascii=False, separators=(",", ":"))
    sz = os.path.getsize(OUT_PATH) / 1024.0
    print(f"[Fundamental BT] Wrote {OUT_PATH} ({sz:.1f} KB, {len(compact_scores)} stocks with PIT history)")


if __name__ == "__main__":
    main()
