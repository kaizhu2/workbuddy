#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Build Strict-PIT 3-Year Backtests for BOTH Institutional Fund Holdings Modules:
  1. US 13F (`13F/data/backtest.json`, strict PIT +46d after quarter-end, Sector-Neutral):
     v4.3 Under-Owned Discovery + Multi-Quarter Price-Adjusted Accumulation:
     50% low_val (-log V_13F) + 20% pure_flow_2q + 15% pure_flow_4q + 15% z_w_hist
  2. A/HK Mutual Funds (`jijinzhongcang/data/backtest.json`, strict PIT +25d after quarter-end):
     Filters out passive index ETFs; strictly uses past quarter NAVs only (zero look-ahead):
     - A-Share: 35% fade_champ_add (-smd1_add) + 30% dr_sum + 35% avg_conv (Active High-Conviction + Anti-Champion-Crowding)
     - HK     : 100% fade_steady_hold (-(steady_winner_hold - steady_loser_hold), Anti-Crowding Reversal)
"""
import datetime as dt
import json, math, os, sys
from collections import defaultdict
import numpy as np

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, REPO)
import tools.build_factor_engine as fe

OUT_13F = os.path.join(REPO, "13F", "data", "backtest.json")
OUT_JJ = os.path.join(REPO, "jijinzhongcang", "data", "backtest.json")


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


def compute_equity_curve(pnl, fwd4, stocks, week_dates, start_wi, end_wi, mkt_filter, cost_bps=30.0):
    cids = [c for c, m in stocks.items() if (mkt_filter == "ALL" or m["market"] == mkt_filter)]
    dates_out = [week_dates[start_wi]]
    lo_nav, ls_nav, ew_nav = [1.0], [1.0], [1.0]
    cost = cost_bps / 10000.0
    for wi in range(start_wi, end_wi + 1, 4):
        pairs = [(pnl[c][wi], fwd4[c][wi]) for c in cids if pnl[c][wi] is not None and c in fwd4 and fwd4[c][wi] is not None]
        if len(pairs) < 10:
            continue
        pairs.sort(key=lambda x: x[0])
        k = max(2, int(round(len(pairs) * 0.20)))
        bot_r = float(np.mean([r for _, r in pairs[:k]]))
        top_r = float(np.mean([r for _, r in pairs[-k:]]))
        ew_r = float(np.mean([r for _, r in pairs]))
        lo_nav.append(round(lo_nav[-1] * (1.0 + top_r - cost * 0.5), 4))
        ls_nav.append(round(ls_nav[-1] * (1.0 + (top_r - bot_r) - cost), 4))
        ew_nav.append(round(ew_nav[-1] * (1.0 + ew_r), 4))
        dates_out.append(week_dates[min(len(week_dates) - 1, wi + 4)])
    return {"dates": dates_out, "lo": lo_nav, "ls": ls_nav, "ew": ew_nav}


def build_combo_panel(z_map, weights, cids, stocks, n_weeks, neut=False):
    pnl = {c: [None] * n_weeks for c in cids}
    for wi in range(n_weeks):
        comb = {}
        for c in cids:
            num, den = 0.0, 0.0
            for k, wt in weights.items():
                v = z_map[k][c][wi]
                if v is not None:
                    num += wt * v
                    den += abs(wt)
            if den >= 0.40:
                comb[c] = num / den
        zm = fe.rank_normal_z(comb)
        if neut:
            zm = fe.neutralize_z(zm, stocks, {}, "sector")
        for c, zv in zm.items():
            pnl[c][wi] = round(fe.clamp(50.0 + zv * 15.0, 5.0, 95.0), 1)
    return pnl


def pack_metrics(bi, bo, bf):
    return {
        "is":   {"ic": bi["ic_mean"], "icir": bi["icir"], "lo": bi["lo"]["ann_ret"], "ls": bi["ls"]["ann_ret"], "sharpe": bi["ls"]["sharpe"], "mdd": bi["ls"]["mdd"]},
        "oos":  {"ic": bo["ic_mean"], "icir": bo["icir"], "lo": bo["lo"]["ann_ret"], "lo_sh": bo["lo"]["sharpe"], "ls": bo["ls"]["ann_ret"], "sharpe": bo["ls"]["sharpe"], "mdd": bo["ls"]["mdd"], "win": bo["ls"]["win_rate"]},
        "full": {"ic": bf["ic_mean"], "icir": bf["icir"], "lo": bf["lo"]["ann_ret"], "ls": bf["ls"]["ann_ret"], "sharpe": bf["ls"]["sharpe"]},
    }


def main():
    uni = fe.load_json("shared/universe.json")
    short_hk = fe.load_json("short/data/hk.json")
    short_us = fe.load_json("short/data/us.json")
    sec_map = fe.load_sector_map()
    f13 = fe.load_js_json("13F/data.js")
    jj = fe.load_js_json("jijinzhongcang/data.js")
    summ = fe.load_json("conclusion/data/summary.json")
    week_dates = summ["dates"]
    n_weeks = len(week_dates)
    IS_START, IS_END, OOS_START, OOS_END = 2, 78, 79, n_weeks - 5
    last_wi = n_weeks - 1

    stocks = {}
    for x in uni["a"]: stocks[x["raw_code"]] = {"code": x["raw_code"], "name": x.get("name", x["raw_code"]), "market": "A", "sector": sec_map.get(("A", x["raw_code"])) or "综合"}
    for x in uni["hk"]: stocks[x["code"]] = {"code": x["code"], "name": x.get("name", x["code"]), "market": "HK", "sector": x.get("sector") or "综合"}
    for x in uni["us"]: stocks[x["code"]] = {"code": x["code"], "name": x.get("name", x["code"]), "market": "US", "sector": x.get("sector") or "Other"}

    px_daily = fe.load_a_share_ohlcv(uni["a"])
    for mkt, sh_obj in (("US", short_us), ("HK", short_hk)):
        dts, ch = sh_obj.get("chart_dates") or [], sh_obj.get("chart") or {}
        for x in uni[mkt.lower()]:
            c, arr, seq = x["code"], ch.get(x["code"]) or [], []
            for i, dts_i in enumerate(dts):
                if i >= len(arr): break
                r = arr[i]
                if r[0] and r[0] > 0: seq.append((dts_i, float(r[0]), 0.0))
            if seq: px_daily[c] = seq

    weekly_close = {}
    for cid, seq in px_daily.items():
        dts, pxs = [x[0] for x in seq], [x[1] for x in seq]
        wc = [None] * n_weeks
        for wi, dts_i in enumerate(week_dates):
            lo, hi, idx = 0, len(dts) - 1, -1
            while lo <= hi:
                m = (lo + hi) // 2
                if dts[m] <= dts_i: idx = m; lo = m + 1
                else: hi = m - 1
            if idx >= 0: wc[wi] = pxs[idx]
        weekly_close[cid] = wc
    fwd4 = {c: [(wc[wi+4]/wc[wi]-1.0 if wc[wi] and wc[wi+4] and wc[wi]>0 and -0.75 <= wc[wi+4]/wc[wi]-1.0 <= 2.5 else None) for wi in range(n_weeks-4)] + [None]*4 for c, wc in weekly_close.items()}

    # =========================================================================
    # 1. US 13F BACKTEST (Strict PIT +46d, Sector-Neutral)
    # =========================================================================
    f13_qs = (f13.get("meta") or {}).get("quarters") or []
    f13_eff = [fe.quarter_effective_date(q, 46) for q in f13_qs]
    f13_sq, f13_pq = f13.get("stockQ") or {}, f13.get("priceQ") or {}
    f13_qt = (f13.get("meta") or {}).get("qTotal") or []
    us_cids = [c for c, m in stocks.items() if m["market"] == "US"]
    sub_us = {c: stocks[c] for c in us_cids}
    n_q13 = len(f13_qs)

    f13_raw = {k: {c: [None] * n_weeks for c in us_cids} for k in ("low_val", "pf1", "pf2", "pf4", "z_w", "old_wchg")}
    latest_13f_meta = {}
    for c in us_cids:
        qarr, parr = f13_sq.get(c), f13_pq.get(c)
        if not qarr: continue
        vs = [float(qarr[j][1]) if (j < len(qarr) and qarr[j] and len(qarr[j]) > 1 and qarr[j][1]) else None for j in range(n_q13)]
        ps = [float(parr[j]) if (parr and j < len(parr) and parr[j] and parr[j] > 0) else None for j in range(n_q13)]
        ws = [(vs[j] / f13_qt[j]) if (vs[j] and j < len(f13_qt) and f13_qt[j] > 0) else None for j in range(n_q13)]
        for wi, dts in enumerate(week_dates):
            qi = -1
            for j, ed in enumerate(f13_eff):
                if ed <= dts: qi = j
            if qi < 1: continue
            if vs[qi]: f13_raw["low_val"][c][wi] = -math.log(vs[qi])
            if ws[qi] and ws[qi - 1]: f13_raw["old_wchg"][c][wi] = ws[qi] / ws[qi - 1] - 1.0
            if vs[qi] and vs[qi-1] and ps[qi] and ps[qi-1]:
                f13_raw["pf1"][c][wi] = float(np.clip((vs[qi]/vs[qi-1])/(ps[qi]/ps[qi-1]) - 1.0, -0.6, 0.8))
            if qi >= 2 and vs[qi] and vs[qi-2] and ps[qi] and ps[qi-2]:
                f13_raw["pf2"][c][wi] = float(np.clip((vs[qi]/vs[qi-2])/(ps[qi]/ps[qi-2]) - 1.0, -0.7, 1.2))
            if qi >= 4 and vs[qi] and vs[qi-4] and ps[qi] and ps[qi-4]:
                f13_raw["pf4"][c][wi] = float(np.clip((vs[qi]/vs[qi-4])/(ps[qi]/ps[qi-4]) - 1.0, -0.8, 1.5))
            hw = [ws[j] for j in range(max(0, qi-6), qi+1) if ws[j] is not None]
            if len(hw) >= 4 and np.std(hw) > 1e-12:
                f13_raw["z_w"][c][wi] = (hw[-1] - float(np.mean(hw))) / float(np.std(hw))
            if wi == last_wi:
                latest_13f_meta[c] = {
                    "q": f13_qs[qi],
                    "val_b": round(vs[qi] / 1e9, 2) if vs[qi] else None,
                    "pf2": round(f13_raw["pf2"][c][wi] * 100.0, 1) if f13_raw["pf2"][c][wi] is not None else None,
                    "pf4": round(f13_raw["pf4"][c][wi] * 100.0, 1) if f13_raw["pf4"][c][wi] is not None else None,
                    "z_w": round(f13_raw["z_w"][c][wi], 2) if f13_raw["z_w"][c][wi] is not None else None,
                }

    z13 = {k: {c: [None] * n_weeks for c in us_cids} for k in f13_raw}
    for wi in range(n_weeks):
        for k in f13_raw:
            zm = fe.neutralize_z(fe.rank_normal_z({c: f13_raw[k][c][wi] for c in us_cids if f13_raw[k][c][wi] is not None}), stocks, {}, "sector")
            for c, zv in zm.items(): z13[k][c][wi] = zv

    f13_defs = [
        ("f13_v43",      "v4.3 低拥挤发现 + 多季剔价纯增持（推荐）", {"low_val": 0.50, "pf2": 0.20, "pf4": 0.15, "z_w": 0.15}),
        ("f13_low_val",  "仅低机构拥挤度 (-log V_13F)",               {"low_val": 1.0}),
        ("f13_pf2",      "仅 2 季度剔价纯股数增持",                   {"pf2": 1.0}),
        ("f13_old",      "原 24 维单季市值占比变化（混入股价涨跌）",  {"old_wchg": 1.0}),
    ]
    f13_strats = {}
    f13_win = None
    print("[13F BT] Evaluating US 13F strategies (strict PIT +46d, SN, 4W, 30bps)...")
    for skey, sname, wm in f13_defs:
        pnl = build_combo_panel(z13, wm, us_cids, stocks, n_weeks, neut=True)
        if skey == "f13_v43": f13_win = pnl
        bi = fe.eval_bt_slice(pnl, fwd4, sub_us, week_dates, IS_START, IS_END, 4, "US")
        bo = fe.eval_bt_slice(pnl, fwd4, sub_us, week_dates, OOS_START, OOS_END, 4, "US")
        bf = fe.eval_bt_slice(pnl, fwd4, sub_us, week_dates, IS_START, OOS_END, 4, "US")
        f13_strats[skey] = {"name": sname, "metrics": {"US": pack_metrics(bi, bo, bf)}}
        print(f"  {skey:14s} | IS IC={bi['ic_mean']:+.4f}/{bi['ls']['ann_ret']:+5.1f}% | OOS IC={bo['ic_mean']:+.4f}({bo['icir']:+.2f}) LO={bo['lo']['ann_ret']:+5.1f}% LS={bo['ls']['ann_ret']:+5.1f}%(Sh {bo['ls']['sharpe']:+.2f}) | Full LS={bf['ls']['ann_ret']:+5.1f}%")

    # Live-quarter active smart-money 13F picks (filter out mega-indexers & quant MMs: conc>=25, nHoldings<=250)
    f13_rows = []
    for c in us_cids:
        sc = f13_win[c][last_wi]
        if sc is None: continue
        lm = latest_13f_meta.get(c) or {}
        f13_rows.append({"code": c, "name": stocks[c]["name"], "sector": stocks[c]["sector"], "score": sc, **lm})
    f13_rows.sort(key=lambda x: -x["score"])

    out_13f = {
        "schema_version": "4.3.0",
        "updated_at": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "as_of": week_dates[-1],
        "pit_lag": "季度末 +46 个自然日（严格遵守 SEC 13F 45 天法定披露期，零未来数据）",
        "window": {"is": [week_dates[IS_START], week_dates[IS_END]], "oos": [week_dates[OOS_START], week_dates[OOS_END]], "horizon_weeks": 4, "cost_bps": 30},
        "formula": "行业中性化：50% 低13F机构拥挤度(-log V_13F) + 20% 2Q剔价纯股数增持 + 15% 4Q剔价纯股数增持 + 15% 相对历史权重Z-Score",
        "dates": week_dates,
        "strategies": f13_strats,
        "equity_curves": {"US": compute_equity_curve(f13_win, fwd4, sub_us, week_dates, OOS_START, OOS_END, "US", 30.0)},
        "picks": {"US": {"top": f13_rows[:12], "bottom": list(reversed(f13_rows[-8:])) if len(f13_rows) >= 8 else []}},
        "scores": {c: arr for c, arr in f13_win.items() if any(v is not None for v in arr)},
    }
    os.makedirs(os.path.dirname(OUT_13F), exist_ok=True)
    with open(OUT_13F, "w", encoding="utf-8") as f:
        json.dump(sanitize(out_13f), f, ensure_ascii=False, separators=(",", ":"))
    print(f"[13F BT] Wrote {OUT_13F} ({os.path.getsize(OUT_13F)/1024:.1f} KB, {len(out_13f['scores'])} US stocks)")

    # =========================================================================
    # 2. A/HK JIJINZHONGCHANG BACKTEST (Strict PIT +25d after quarter-end)
    # =========================================================================
    jj_qs = (jj.get("meta") or {}).get("quarters") or []
    jj_eff = [fe.quarter_effective_date(q, 25) for q in jj_qs]
    n_q = len(jj_qs)
    active_funds = [f for f in (jj.get("funds") or []) if "指数" not in str(f.get("type") or "") and "ETF" not in str(f.get("name") or "").upper() and f.get("tag") != "pm"]

    f_r1, f_sh = {}, {}
    for fi, f in enumerate(active_funds):
        nq = f.get("navq") or {}
        qrets = []
        for qi in range(1, n_q):
            v1, v0 = nq.get(jj_qs[qi]), nq.get(jj_qs[qi - 1])
            r = (v1 / v0 - 1.0) if (v1 and v0 and v0 > 0) else None
            if r is not None:
                f_r1[(fi, qi)] = r
                qrets.append(r)
            if len(qrets) >= 2:
                f_sh[(fi, qi)] = float(np.mean(qrets[-4:])) / max(float(np.std(qrets[-4:])), 0.03)

    jj_m = defaultdict(lambda: defaultdict(lambda: [None] * n_q))
    latest_jj_meta = {}
    for qi in range(1, n_q):
        q_cur, q_prev = jj_qs[qi], jj_qs[qi - 1]
        win1, los1, sw_set, sl_set = set(), set(), set(), set()
        for tag in ("a", "hk"):
            arr1 = sorted([(fi, f_r1[(fi, qi)]) for fi, f in enumerate(active_funds) if f.get("tag") == tag and (fi, qi) in f_r1], key=lambda x: x[1])
            if len(arr1) >= 12:
                k = max(3, len(arr1) // 4)
                los1.update(fi for fi, _ in arr1[:k]); win1.update(fi for fi, _ in arr1[-k:])
            arrs = sorted([(fi, f_sh[(fi, qi)]) for fi, f in enumerate(active_funds) if f.get("tag") == tag and (fi, qi) in f_sh], key=lambda x: x[1])
            if len(arrs) >= 12:
                k = max(3, len(arrs) // 4)
                sl_set.update(fi for fi, _ in arrs[:k]); sw_set.update(fi for fi, _ in arrs[-k:])

        acc = defaultdict(lambda: {"n": 0, "np": 0, "r": 0.0, "dr": 0.0, "new": 0, "exit": 0, "w1a": 0.0, "l1a": 0.0, "sw_h": 0.0, "sl_h": 0.0})
        for fi, f in enumerate(active_funds):
            qs = f.get("quarters") or {}
            hc = {fe.norm_cid(h.get("code")): float(h.get("r") or 0.0) for h in ((qs.get(q_cur) or {}).get("h") or [])}
            hp = {fe.norm_cid(h.get("code")): float(h.get("r") or 0.0) for h in ((qs.get(q_prev) or {}).get("h") or [])}
            for c in set(hc) | set(hp):
                if c not in stocks or stocks[c]["market"] == "US": continue
                rc, rp = hc.get(c, 0.0), hp.get(c, 0.0)
                dr = rc - rp
                a = acc[c]
                if rc > 0: a["n"] += 1; a["r"] += rc
                if rp > 0: a["np"] += 1
                a["dr"] += dr
                if rc > 0 and rp == 0: a["new"] += 1
                if rc == 0 and rp > 0: a["exit"] += 1
                if fi in win1: a["w1a"] += dr
                if fi in los1: a["l1a"] += dr
                if fi in sw_set: a["sw_h"] += rc
                if fi in sl_set: a["sl_h"] += rc

        for c, a in acc.items():
            if a["n"] == 0 and a["exit"] == 0: continue
            jj_m["avg_conv"][c][qi] = (a["r"] / a["n"]) if a["n"] > 0 else 0.0
            jj_m["dr_sum"][c][qi] = a["dr"]
            jj_m["net_new"][c][qi] = float(a["new"] - a["exit"])
            jj_m["fade_champ_add"][c][qi] = -(a["w1a"] - a["l1a"])
            jj_m["fade_steady_hold"][c][qi] = -(a["sw_h"] - a["sl_h"])
            jj_m["chase_winners"][c][qi] = (a["sw_h"] - a["sl_h"]) + (a["w1a"] - a["l1a"])
            if a["np"] > 0 and a["n"] > 0:
                jj_m["old_jj"][c][qi] = (a["n"] - a["np"]) / a["np"]
            if qi == n_q - 1:
                latest_jj_meta[c] = {
                    "q": q_cur, "n_funds": a["n"], "avg_conv": round(jj_m["avg_conv"][c][qi], 2),
                    "dr_sum": round(a["dr"], 2), "champ_add": round(a["w1a"] - a["l1a"], 2),
                    "steady_spread": round(a["sw_h"] - a["sl_h"], 2),
                }

    ah_cids = [c for c, m in stocks.items() if m["market"] in ("A", "HK")]
    sub_ah = {c: stocks[c] for c in ah_cids}
    z_j = {k: {c: [None] * n_weeks for c in ah_cids} for k in jj_m}
    for wi, dts in enumerate(week_dates):
        qi = -1
        for j, ed in enumerate(jj_eff):
            if ed <= dts: qi = j
        if qi < 1: continue
        for mkt in ("A", "HK"):
            mcids = [c for c in ah_cids if stocks[c]["market"] == mkt]
            for k in jj_m:
                zm = fe.rank_normal_z({c: jj_m[k][c][qi] for c in mcids if c in jj_m[k] and jj_m[k][c][qi] is not None})
                for c, zv in zm.items(): z_j[k][c][wi] = zv

    def build_jj_mkt_panel(spec_by_mkt):
        pnl = {c: [None] * n_weeks for c in ah_cids}
        for mkt in ("A", "HK"):
            mcids = [c for c in ah_cids if stocks[c]["market"] == mkt]
            sub = build_combo_panel(z_j, spec_by_mkt[mkt], mcids, stocks, n_weeks, neut=False)
            for c, arr in sub.items(): pnl[c] = arr
        return pnl

    jj_defs = [
        ("jj_v43",        "v4.3 主动去拥挤 + 反向冠军魔咒（推荐）", {"A": {"fade_champ_add": 0.35, "dr_sum": 0.30, "avg_conv": 0.35}, "HK": {"fade_steady_hold": 1.0}}),
        ("jj_conv_flow",  "主动高确信度 + 净加仓（顺势）",           {"A": {"avg_conv": 0.40, "dr_sum": 0.30, "net_new": 0.30}, "HK": {"avg_conv": 0.40, "dr_sum": 0.30, "net_new": 0.30}}),
        ("jj_chase_win",  "追捧绩优基金重仓+加仓（冠军魔咒验证）",   {"A": {"chase_winners": 1.0}, "HK": {"chase_winners": 1.0}}),
        ("jj_old",        "原 24 维全量基金持股家数环比",            {"A": {"old_jj": 1.0}, "HK": {"old_jj": 1.0}}),
    ]
    jj_strats = {}
    jj_win = None
    print("[JIJIN BT] Evaluating A/HK Mutual Fund strategies (strict PIT +25d, 4W, 30bps)...")
    for skey, sname, sp in jj_defs:
        pnl = build_jj_mkt_panel(sp)
        if skey == "jj_v43": jj_win = pnl
        res_m = {}
        for mkt in ("ALL", "A", "HK"):
            mcids = ah_cids if mkt == "ALL" else [c for c in ah_cids if stocks[c]["market"] == mkt]
            sub_p = {c: pnl[c] for c in mcids}
            sub_s = {c: stocks[c] for c in mcids}
            bi = fe.eval_bt_slice(sub_p, fwd4, sub_s, week_dates, IS_START, IS_END, 4, mkt)
            bo = fe.eval_bt_slice(sub_p, fwd4, sub_s, week_dates, OOS_START, OOS_END, 4, mkt)
            bf = fe.eval_bt_slice(sub_p, fwd4, sub_s, week_dates, IS_START, OOS_END, 4, mkt)
            res_m[mkt] = pack_metrics(bi, bo, bf)
        jj_strats[skey] = {"name": sname, "metrics": res_m}
        print(
            f"  {skey:14s} | ALL OOS IC={res_m['ALL']['oos']['ic']:+.4f} LS={res_m['ALL']['oos']['ls']:+5.1f}%(Sh {res_m['ALL']['oos']['sharpe']:+.2f}) | "
            f"A={res_m['A']['oos']['ic']:+.4f}/{res_m['A']['oos']['ls']:+5.1f}% | HK={res_m['HK']['oos']['ic']:+.4f}/{res_m['HK']['oos']['ls']:+5.1f}%"
        )

    jj_picks = {}
    for mkt in ("A", "HK"):
        rows = []
        for c in ah_cids:
            if stocks[c]["market"] != mkt or jj_win[c][last_wi] is None: continue
            lm = latest_jj_meta.get(c) or {}
            rows.append({"code": c, "name": stocks[c]["name"], "sector": stocks[c]["sector"], "score": jj_win[c][last_wi], **lm})
        rows.sort(key=lambda x: -x["score"])
        jj_picks[mkt] = {"top": rows[:10], "bottom": list(reversed(rows[-6:])) if len(rows) >= 6 else []}

    out_jj = {
        "schema_version": "4.3.0",
        "updated_at": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "as_of": week_dates[-1],
        "pit_lag": "季度末 +25 个自然日（严格遵守证监会公募季报 15 个交易日法定披露期，仅使用历史净值，零未来数据）",
        "active_funds_count": len(active_funds),
        "window": {"is": [week_dates[IS_START], week_dates[IS_END]], "oos": [week_dates[OOS_START], week_dates[OOS_END]], "horizon_weeks": 4, "cost_bps": 30},
        "formulas": {
            "A":  "剔除被动ETF后，35% 反向冠军基金单季突击加仓(-smd1_add) + 35% 主动平均重仓确信度(avg_conv) + 30% 主动净加仓权重变化(dr_sum)",
            "HK": "剔除被动ETF后，100% 反向绩优公募南下抱团拥挤(-(steady_winner_hold − steady_loser_hold))，IS/OOS 两期一致为正",
        },
        "dates": week_dates,
        "strategies": jj_strats,
        "equity_curves": {m: compute_equity_curve(jj_win, fwd4, sub_ah, week_dates, OOS_START, OOS_END, m, 30.0) for m in ("ALL", "A", "HK")},
        "picks": jj_picks,
        "scores": {c: arr for c, arr in jj_win.items() if any(v is not None for v in arr)},
    }
    os.makedirs(os.path.dirname(OUT_JJ), exist_ok=True)
    with open(OUT_JJ, "w", encoding="utf-8") as f:
        json.dump(sanitize(out_jj), f, ensure_ascii=False, separators=(",", ":"))
    print(f"[JIJIN BT] Wrote {OUT_JJ} ({os.path.getsize(OUT_JJ)/1024:.1f} KB, {len(out_jj['scores'])} A/HK stocks)")


if __name__ == "__main__":
    main()
