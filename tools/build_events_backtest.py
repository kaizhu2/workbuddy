#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Build 3-Year Strict-PIT 4-Pillar Event-Driven Factor Backtest across A-Share, HK, and US.
Reads: events/data/shards/ev_*.json (495k+ events across 28 event types)
Outputs: events/data/backtest.json (for events/backtest.html & tools/build_factor_engine.py v4.0)

4-Pillar Event Architecture (with per-subtype exponential decay + log-frequency damping):
  - P1 Earnings Catalyst     : 业绩预告正面/负面, 业绩高增/下滑 (A/HK; US high-growth only)
  - P2 Supply & Dilution     : 配售股票, 发行CB, 老股东/基石解禁(HK), 合股, 入通兑现(HK), 公开债(A)
  - P3 Capital Return/Insider: 回购/宣布回购计划, 大股东增持, 大股东减持(HK), 特别股息(HK), 高送转(A)/反向合股(HK/US), 股权激励
  - P4 Index & Corp Action   : 指数宣布纳入/剔除(A), IPO次新(HK), 增持他司/控制权变更(A)
"""
import datetime as dt
import glob, json, math, os, re, sys
from collections import defaultdict
import numpy as np
from scipy.stats import spearmanr

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, REPO)
import tools.build_factor_engine as fe

OUT_PATH = os.path.join(REPO, "events", "data", "backtest.json")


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


def classify_event(ev):
    t = str(ev.get("t") or "").strip()
    st = str(ev.get("st") or "").strip()
    desc = str(ev.get("desc") or "").strip()
    txt = f"{st} {desc}"
    if t == "业绩预告/盈喜盈警":
        if any(w in txt for w in ("预增", "扭亏", "略增", "续盈", "正面", "盈喜", "大幅增长", "增长")):
            return "业绩预告_正面"
        if any(w in txt for w in ("预减", "首亏", "续亏", "略减", "亏损", "盈警", "下降", "减少", "负面")):
            return "业绩预告_负面"
        return "业绩预告_中性"
    if t == "业绩":
        m = re.search(r"净利同比([+-]?\d+(?:\.\d+)?)%", desc)
        if m:
            g = float(m.group(1))
            if g >= 20.0: return "业绩_高增(>=20%)"
            if g >= 0.0: return "业绩_正增(0~20%)"
            if g <= -20.0: return "业绩_大降(<=-20%)"
            return "业绩_微降(-20~0%)"
        if any(w in txt for w in ("亏", "降", "减")):
            return "业绩_微降(-20~0%)"
        return "业绩_其他"
    if t == "合股拆股":
        if "合股" in txt or "并股" in txt or "反向" in txt:
            return "合股"
        return "拆股/送转"
    if t == "股权激励/员工持股":
        if any(w in txt for w in ("注销", "终止", "回购注销")):
            return "股权激励_注销终止"
        return "股权激励_授予草案"
    return t


def pit_lag_days(t, mkt):
    if t in ("大股东增持", "大股东减持"):
        return 3 if mkt == "US" else (4 if mkt == "HK" else 1)
    if t in ("老股东解禁", "IPO基石解禁", "指数-真实纳入", "指数-正式剔除", "派发特别股息", "派息"):
        return 0
    return 1


def event_spec(mkt, sub):
    # P1: Earnings Catalyst
    if sub == "业绩预告_正面":      return ("P1", +1.4, 28, 60)
    if sub == "业绩预告_负面":      return ("P1", -1.6, 28, 60)
    if sub == "业绩_高增(>=20%)":  return ("P1", +0.7 if mkt != "US" else +0.5, 35, 75)
    if sub == "业绩_大降(<=-20%)": return ("P1", -0.7 if mkt == "A" else (-0.3 if mkt == "HK" else 0.0), 35, 75)
    if sub == "业绩_微降(-20~0%)": return ("P1", -0.6 if mkt == "A" else 0.0, 28, 60)

    # P2: Supply / Dilution / Overhang
    if sub == "配售股票":          return ("P2", -1.8, 35, 75)
    if sub == "发行CB":            return ("P2", -1.3, 35, 75)
    if sub == "老股东解禁":        return ("P2", -1.3 if mkt == "HK" else 0.0, 28, 60)
    if sub == "IPO基石解禁":       return ("P2", -1.1 if mkt == "HK" else -0.4, 28, 60)
    if sub == "合股":              return ("P2", -2.0, 45, 90)
    if sub == "入通":              return ("P2", -1.0 if mkt == "HK" else 0.0, 28, 60)
    if sub == "发行公开债":        return ("P2", -0.5 if mkt == "A" else 0.0, 28, 60)

    # P3: Capital Return & Insider Alignment
    if sub == "宣布回购计划":      return ("P3", +1.0 if mkt == "A" else +0.3, 45, 90)
    if sub == "回购":              return ("P3", +0.6 if mkt == "US" else (+0.5 if mkt == "HK" else 0.0), 35, 75)
    if sub == "大股东增持":        return ("P3", +0.6 if mkt in ("A", "US") else +0.3, 35, 75)
    if sub == "大股东减持":        return ("P3", -0.8 if mkt == "HK" else 0.0, 35, 75)
    if sub == "派发特别股息":      return ("P3", +1.0 if mkt == "HK" else 0.0, 28, 60)
    if sub == "拆股/送转":         return ("P3", +1.5 if mkt == "A" else -1.8, 35, 75)
    if sub == "股权激励_授予草案": return ("P3", +0.5, 45, 90)
    if sub == "派息":              return ("P3", -0.25 if mkt == "US" else 0.0, 28, 60)

    # P4: Index & Corporate Action
    if sub == "指数-宣布纳入":     return ("P4", +1.3, 21, 45)
    if sub == "指数-真实纳入":     return ("P4", -0.6, 21, 45)
    if sub == "指数-宣布剔除":     return ("P4", -1.3, 28, 60)
    if sub == "指数-正式剔除":     return ("P4", -1.5, 28, 60)
    if sub == "IPO":               return ("P4", +1.1 if mkt == "HK" else 0.0, 35, 75)
    if sub == "增持其他公司":      return ("P4", +1.0 if mkt == "A" else -0.4, 35, 75)
    if sub == "控制权变更":        return ("P4", -1.0 if mkt == "A" else 0.0, 35, 75)
    return None


def eval_active_event_bt(pnl, fwd4, stocks, week_dates, start_wi, end_wi, mkt_filter, thresh=53.0, cost_bps=30.0):
    cids = [c for c, m in stocks.items() if (mkt_filter == "ALL" or m["market"] == mkt_filter)]
    cost = cost_bps / 10000.0
    lo_rs, sh_rs, ls_rs, ew_rs, ics, act_cnts = [], [], [], [], [], []
    dates_out = [week_dates[start_wi]]
    lo_nav, ls_nav, ew_nav = [1.0], [1.0], [1.0]
    for wi in range(start_wi, end_wi + 1, 4):
        pairs = [(pnl[c][wi], fwd4[c][wi]) for c in cids if pnl[c][wi] is not None and c in fwd4 and fwd4[c][wi] is not None]
        if len(pairs) < 10:
            continue
        act = [(s, r) for s, r in pairs if abs(s - 50.0) >= 0.5]
        act_cnts.append(len(act))
        if len(act) >= 8:
            vals_s = [s for s, _ in act]
            if max(vals_s) > min(vals_s):
                ic = spearmanr(vals_s, [r for _, r in act]).statistic
                if not math.isnan(ic):
                    ics.append(float(ic))
        ew_r = float(np.mean([r for _, r in pairs]))
        ew_rs.append(ew_r)
        longs = [r for s, r in pairs if s >= thresh]
        shorts = [r for s, r in pairs if s <= (100.0 - thresh)]
        lo_r = (float(np.mean(longs)) - cost * 0.5) if len(longs) >= 2 else ew_r
        if len(longs) >= 2:
            lo_rs.append(lo_r)
        if len(longs) >= 2 and len(shorts) >= 2:
            ls_r = float(np.mean(longs)) - float(np.mean(shorts)) - cost
            ls_rs.append(ls_r)
            sh_rs.append(float(np.mean(shorts)))
        else:
            ls_r = 0.0
        lo_nav.append(round(lo_nav[-1] * (1.0 + lo_r), 4))
        ls_nav.append(round(ls_nav[-1] * (1.0 + ls_r), 4))
        ew_nav.append(round(ew_nav[-1] * (1.0 + ew_r), 4))
        dates_out.append(week_dates[min(len(week_dates) - 1, wi + 4)])

    ann = lambda rs: (float(np.prod([1.0 + x for x in rs]) ** (13.0 / len(rs)) - 1.0) * 100.0) if rs else 0.0
    sh = lambda rs: (float(np.mean(rs)) / float(np.std(rs)) * math.sqrt(13.0)) if len(rs) > 2 and np.std(rs) > 0 else 0.0
    def mdd(rs):
        if not rs: return 0.0
        nav = np.cumprod([1.0 + x for x in rs])
        pk = np.maximum.accumulate(nav)
        return float(np.min(nav / pk - 1.0)) * 100.0
    ic_m = float(np.mean(ics)) if ics else 0.0
    icir = (ic_m / float(np.std(ics))) if len(ics) > 2 and np.std(ics) > 0 else 0.0
    win = (sum(1 for x in ls_rs if x > 0) / len(ls_rs) * 100.0) if ls_rs else 0.0
    return {
        "n_act": round(float(np.mean(act_cnts)), 1) if act_cnts else 0.0,
        "ic": round(ic_m, 4),
        "icir": round(icir, 2),
        "lo": round(ann(lo_rs), 1),
        "lo_sh": round(sh(lo_rs), 2),
        "ls": round(ann(ls_rs), 1),
        "sharpe": round(sh(ls_rs), 2),
        "mdd": round(mdd(ls_rs), 1),
        "win": round(win, 1),
        "curve": {"dates": dates_out, "lo": lo_nav, "ls": ls_nav, "ew": ew_nav},
    }


def main():
    uni = fe.load_json("shared/universe.json")
    short_hk = fe.load_json("short/data/hk.json")
    short_us = fe.load_json("short/data/us.json")
    sec_map = fe.load_sector_map()
    summ = fe.load_json("conclusion/data/summary.json")
    week_dates = summ["dates"]
    wd_objs = [dt.date.fromisoformat(d) for d in week_dates]
    n_weeks = len(week_dates)
    IS_START, IS_END = 2, 78
    OOS_START, OOS_END = 79, n_weeks - 5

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

    mkt_ew = {m: [None] * n_weeks for m in ("A", "HK", "US")}
    for wi in range(n_weeks):
        for m in ("A", "HK", "US"):
            rs = [fwd4[c][wi] for c, st in stocks.items() if st["market"] == m and c in fwd4 and fwd4[c][wi] is not None]
            if rs: mkt_ew[m][wi] = float(np.mean(rs))

    print("[Events BT] Scanning events/data/shards/ev_*.json for 1,501 universe stocks...")
    stock_evs = defaultdict(list)
    ev_by_sub_mkt = defaultdict(list)
    total_evs = 0
    for p in sorted(glob.glob(os.path.join(REPO, "events/data/shards/ev_*.json"))):
        sh = json.load(open(p, encoding="utf-8"))
        for rk, sobj in sh.items():
            cid = fe.norm_cid(rk)
            if cid not in stocks: continue
            mkt = stocks[cid]["market"]
            seen_day = set()
            for e in (sobj.get("ev") or []):
                ds = str(e.get("d") or "")[:10]
                if len(ds) != 10 or ds < "2023-08-01": continue
                sub = classify_event(e)
                try:
                    d0 = dt.date.fromisoformat(ds)
                except Exception:
                    continue
                eff = d0 + dt.timedelta(days=pit_lag_days(str(e.get("t") or ""), mkt))
                ev_by_sub_mkt[(mkt, sub)].append((cid, eff))
                total_evs += 1
                sp = event_spec(mkt, sub)
                if not sp or sp[1] == 0.0: continue
                if (ds, sub) in seen_day: continue
                seen_day.add((ds, sub))
                stock_evs[cid].append((eff, sp[0], sp[1], sp[2], sp[3], sub, ds))

    # 1. Single-event audit table for UI
    single_events = {"A": [], "HK": [], "US": []}
    for (mkt, sub), evs in sorted(ev_by_sub_mkt.items()):
        if len(evs) < 15: continue
        is_r, oos_r, seen = [], [], set()
        for cid, eff in evs:
            lo, hi, wi = 0, n_weeks - 1, -1
            while lo <= hi:
                m = (lo + hi) // 2
                if wd_objs[m] >= eff: wi = m; hi = m - 1
                else: lo = m + 1
            if wi < 0 or (wd_objs[wi] - eff).days > 14 or (cid, wi) in seen:
                continue
            seen.add((cid, wi))
            r = fwd4[cid][wi] if cid in fwd4 else None
            bm = mkt_ew[mkt][wi]
            if r is None or bm is None: continue
            ex = (r - bm) * 100.0
            if IS_START <= wi <= IS_END: is_r.append(ex)
            elif OOS_START <= wi <= OOS_END: oos_r.append(ex)
        if len(is_r) + len(oos_r) < 15: continue
        im = float(np.mean(is_r)) if is_r else 0.0
        it = (im / (float(np.std(is_r)) / math.sqrt(len(is_r)))) if len(is_r) > 2 and np.std(is_r) > 0 else 0.0
        om = float(np.mean(oos_r)) if oos_r else 0.0
        ot = (om / (float(np.std(oos_r)) / math.sqrt(len(oos_r)))) if len(oos_r) > 2 and np.std(oos_r) > 0 else 0.0
        oh = (sum(1 for x in oos_r if x > 0) / len(oos_r) * 100.0) if oos_r else 0.0
        sp = event_spec(mkt, sub)
        single_events[mkt].append({
            "event": sub,
            "pillar": sp[0] if sp else "未纳入",
            "dir": ("+" if sp and sp[1] > 0 else ("-" if sp and sp[1] < 0 else "0")),
            "weight": sp[1] if sp else 0.0,
            "is_n": len(is_r), "is_ex": round(im, 2), "is_t": round(it, 2),
            "oos_n": len(oos_r), "oos_ex": round(om, 2), "oos_t": round(ot, 2), "hit": round(oh, 1),
        })
    for m in single_events:
        single_events[m].sort(key=lambda x: -abs(x["oos_t"]))

    # 2. Per-pillar decayed scores
    pillars = ("P1", "P2", "P3", "P4")
    p_raw = {pk: {c: [0.0] * n_weeks for c in stocks} for pk in pillars}
    for cid, evs in stock_evs.items():
        for wi, dto in enumerate(wd_objs):
            by_sub = defaultdict(float)
            sub_wt = {}
            for eff, pk, wt, hl, mage, sub, _ in evs:
                age = (dto - eff).days
                if 0 <= age <= mage:
                    by_sub[(pk, sub)] += math.exp(-age * math.log(2.0) / hl)
                    sub_wt[(pk, sub)] = wt
            for (pk, sub), acc in by_sub.items():
                p_raw[pk][cid][wi] += sub_wt[(pk, sub)] * math.log1p(acc * 1.718)

    # v4.4 Unified Deduplication: fold strict-PIT announcement/data/insider_buyback.json (Form4 +3d / HK DI +4d / Buyback yield) into P3
    ib_path = os.path.join(REPO, "announcement", "data", "insider_buyback.json")
    if os.path.exists(ib_path):
        ib_obj = fe.load_json("announcement/data/insider_buyback.json")
        ib_dates = ib_obj.get("dates") or []
        ib_dmap = {d: i for i, d in enumerate(ib_dates)}
        ib_sc = ib_obj.get("scores") or {}
        ib_w_by_m = {"HK": 0.65, "US": 0.35, "A": 0.25}
        n_ib = 0
        for cid, m in stocks.items():
            arr = ib_sc.get(cid)
            if not arr: continue
            wm_ib = ib_w_by_m.get(m["market"], 0.25)
            hit = False
            for wi, dts_i in enumerate(week_dates):
                ii = ib_dmap.get(dts_i)
                if ii is not None and ii < len(arr) and arr[ii] is not None:
                    z_ib = (float(arr[ii]) - 50.0) / 15.0
                    if abs(z_ib) > 0.05:
                        p_raw["P3"][cid][wi] += wm_ib * z_ib
                        hit = True
            if hit: n_ib += 1
        print(f"[Events BT v4.4] Folded insider_buyback.json (Form4/DI/Buyback) into P3 for {n_ib} stocks (complete deduplication)")

    def make_panel(w_map, scale=18.0):
        pnl = {c: [50.0] * n_weeks for c in stocks}
        for c in stocks:
            for wi in range(n_weeks):
                v = sum(w_map[pk] * p_raw[pk][c][wi] for pk in w_map)
                if abs(v) > 1e-6:
                    pnl[c][wi] = round(fe.clamp(50.0 + 40.0 * math.tanh(v / (40.0 / scale)), 5.0, 95.0), 1)
        return pnl

    old_pnl = {c: [50.0] * n_weeks for c in stocks}
    strat_defs = [
        ("event_4p",    "v4.0 四支柱事件拼接模型（推荐）", {"P1": 0.9, "P2": 1.4, "P3": 0.8, "P4": 1.0}),
        ("event_eq4p",  "四支柱等权拼接版",                {"P1": 1.0, "P2": 1.0, "P3": 1.0, "P4": 1.0}),
        ("p1_earnings", "仅支柱1：业绩预告与盈利催化",     {"P1": 1.0}),
        ("p2_supply",   "仅支柱2：供给与融资排雷",         {"P2": 1.0}),
        ("p3_capret",   "仅支柱3：资本回报与内部人",       {"P3": 1.0}),
        ("p4_index_ma", "仅支柱4：指数调样与公司行动",     {"P4": 1.0}),
        ("old_ann",     "原 24 维公告关键词版（无3年历史）", None),
    ]

    panels = {}
    strategies = {}
    equity_curves = {}
    for skey, sname, wm in strat_defs:
        pnl = old_pnl if wm is None else make_panel(wm)
        panels[skey] = pnl
        res_m = {}
        for mkt in ("ALL", "A", "HK", "US"):
            bi = eval_active_event_bt(pnl, fwd4, stocks, week_dates, IS_START, IS_END, mkt)
            bo = eval_active_event_bt(pnl, fwd4, stocks, week_dates, OOS_START, OOS_END, mkt)
            bf = eval_active_event_bt(pnl, fwd4, stocks, week_dates, IS_START, OOS_END, mkt)
            if skey == "event_4p":
                equity_curves[mkt] = bo["curve"]
            res_m[mkt] = {
                "n_act": bo["n_act"],
                "is":   {k: bi[k] for k in ("ic", "icir", "lo", "ls", "sharpe", "mdd", "win")},
                "oos":  {k: bo[k] for k in ("ic", "icir", "lo", "lo_sh", "ls", "sharpe", "mdd", "win")},
                "full": {k: bf[k] for k in ("ic", "icir", "lo", "ls", "sharpe")},
            }
        strategies[skey] = {"name": sname, "metrics": res_m}
        print(
            f"  {skey:12s} | ALL OOS IC={res_m['ALL']['oos']['ic']:+.4f}({res_m['ALL']['oos']['icir']:+.2f}) LS={res_m['ALL']['oos']['ls']:+5.1f}%(Sh {res_m['ALL']['oos']['sharpe']:+.2f}) | "
            f"A={res_m['A']['oos']['ic']:+.4f}/{res_m['A']['oos']['ls']:+5.1f}% | "
            f"HK={res_m['HK']['oos']['ic']:+.4f}/{res_m['HK']['oos']['ls']:+5.1f}%(Sh {res_m['HK']['oos']['sharpe']:+.2f}) | "
            f"US={res_m['US']['oos']['ic']:+.4f}/{res_m['US']['oos']['ls']:+5.1f}%"
        )

    # 3. Latest Top 10 Positive Catalysts & Bottom 10 Negative Red-Flag picks per market
    win_pnl = panels["event_4p"]
    last_wi = n_weeks - 1
    last_dto = wd_objs[last_wi]
    picks = {}
    for mkt in ("A", "HK", "US"):
        rows = []
        for c, m in stocks.items():
            if m["market"] != mkt: continue
            sc = win_pnl[c][last_wi]
            if abs(sc - 50.0) < 0.5: continue
            recent = []
            for eff, pk, wt, hl, mage, sub, ds in stock_evs.get(c, []):
                age = (last_dto - eff).days
                if 0 <= age <= mage:
                    recent.append((ds, sub, pk, wt))
            recent.sort(reverse=True)
            tags = []
            seen_t = set()
            for ds, sub, pk, wt in recent:
                if sub not in seen_t:
                    seen_t.add(sub)
                    tags.append(f"{sub}({ds[5:]})")
                if len(tags) >= 3: break
            rows.append({
                "code": c, "name": m["name"], "sector": m["sector"],
                "score": sc,
                "p1": round(p_raw["P1"][c][last_wi], 2),
                "p2": round(p_raw["P2"][c][last_wi], 2),
                "p3": round(p_raw["P3"][c][last_wi], 2),
                "p4": round(p_raw["P4"][c][last_wi], 2),
                "events": " · ".join(tags) if tags else "—",
            })
        rows.sort(key=lambda x: -x["score"])
        picks[mkt] = {
            "top": [r for r in rows if r["score"] > 50.0][:10],
            "bottom": [r for r in reversed(rows) if r["score"] < 50.0][:10],
        }

    # Compact weekly PIT scores (only stocks with at least one non-50 score)
    compact_scores = {}
    for c, arr in win_pnl.items():
        if any(abs(v - 50.0) >= 0.5 for v in arr):
            compact_scores[c] = arr

    out = {
        "schema_version": "4.4.0",
        "updated_at": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "as_of": week_dates[-1],
        "total_events_scanned": total_evs,
        "pit_lags": {"insider_A": "+1d", "insider_HK": "+4d", "insider_US": "+3d", "scheduled": "+0d", "announcement": "+1d"},
        "window": {
            "is": [week_dates[IS_START], week_dates[IS_END]],
            "oos": [week_dates[OOS_START], week_dates[OOS_END]],
            "horizon_weeks": 4,
            "cost_bps": 30,
        },
        "formulas": {
            "P1": "业绩与盈利催化（权重 0.9，半衰期 28~35d）：业绩预告正面(+) / 负面(-)、业绩高增>=20%(+) / 下滑(-，A/HK)",
            "P2": "供给与融资排雷（权重 1.4，半衰期 28~45d）：配售股票(-)、发行CB(-)、老股东/基石解禁(-，HK)、合股(-)、入通后兑现(-，HK)、公开债(-，A)",
            "P3": "资本回报与内部人（权重 0.8，已彻底合并三地 insider_buyback：港股 DI / 美股 Form 4 / 现金流回购回报率 + 公告回购/增减持/特别股息/高送转/股权激励）",
            "P4": "指数调样与公司行动（权重 1.0，半衰期 21~35d）：指数宣布纳入(+)/剔除(-，A)、IPO次新动量(+，HK)、增持他司(+，A)、控制权变更(-，A)",
            "blend": "同日同事件去重 → 指数时间衰减 → 对数频次压缩 log(1+1.718×Σdecay) 防高频回购刷分 → 四支柱加权后经 tanh 映射至 [5, 95]（无事件=50）",
        },
        "dates": week_dates,
        "single_events": single_events,
        "strategies": strategies,
        "equity_curves": equity_curves,
        "picks": picks,
        "scores": compact_scores,
    }

    os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)
    with open(OUT_PATH, "w", encoding="utf-8") as f:
        json.dump(sanitize(out), f, ensure_ascii=False, separators=(",", ":"))
    print(f"[Events BT] Wrote {OUT_PATH} ({os.path.getsize(OUT_PATH)/1024:.1f} KB, {len(compact_scores)} stocks with PIT event history)")


if __name__ == "__main__":
    main()
