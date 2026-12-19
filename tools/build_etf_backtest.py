#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Build 3-Year Strict-PIT ETF Flow Backtest across A-Share, HK, and US (1,501 stocks).
Reads: ETF/data.js (21 ETF categories, 641-793 daily observations)
Outputs: ETF/data/backtest.json (for ETF/backtest.html & tools/build_factor_engine.py v4.1)

Unified Microstructure Mechanism ("Short-Term Flow Impulse (+) + Long-Term Crowding Mean-Reversion (-) + Stock Flow-Beta"):
  - Fixes A-share mapping bug (a_cycle -> a_cons) and maps all 18 equity/gold/BTC ETF categories
    (a_large, a_chinext, a_star, a_small, a_tech, a_div, a_fin, a_cons, a_med, cn_gold,
     hk_index, hk_tech, hk_div, hk_med, us_core, us_growth, us_value, us_smid, us_gold, us_btc).
  - A-Share: 0.40 z5_60 + 0.25 z20_120 - 0.20 i60 - 0.15 pos60
  - HK     : (0.50 i10 - 0.50 i120) * (1 + 0.35 * flow_corr_26w)
  - US     : (0.35 z5_60 + 0.35 accel_5_20 - 0.30 i60) * (1 + 0.35 * flow_corr_26w)
"""
import datetime as dt
import json, math, os, sys
from collections import defaultdict
import numpy as np

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, REPO)
import tools.build_factor_engine as fe
def map_etf_v2(meta):
    mkt = meta["market"]
    sec = (meta.get("sector") or "").lower()
    name = (meta.get("name") or "").lower()
    code = meta["code"]
    idxs = set(meta.get("indices") or [])

    if mkt == "US":
        if code in ("COIN", "MSTR", "MARA", "RIOT", "CLSK", "HOOD", "SQ", "XYZ") or "crypto" in name or "bitcoin" in name:
            return "us_btc"
        if code in ("NEM", "GOLD", "AEM", "FNV", "WPM", "RGLD", "AU", "KGC", "GFI") or "gold" in name:
            return "us_gold"
        if any(k in sec for k in ("tech", "semi", "comm", "internet", "software")):
            return "us_growth"
        if any(k in sec for k in ("fin", "health", "util", "staple", "energy", "real estate")):
            return "us_value"
        if meta.get("mcap_rank_pct", 0.5) < 0.30:
            return "us_smid"
        return "us_core"

    if mkt == "HK":
        if any(k in name for k in ("黄金", "金矿", "紫金", "招金", "灵宝", "赤峰", "山金")):
            return "cn_gold"
        if any(k in sec for k in ("医", "药", "health", "bio", "生物")):
            return "hk_med"
        if any(k in sec for k in ("信息", "科技", "通讯", "互联网", "tech", "软件", "半导体", "电子")):
            return "hk_tech"
        if any(k in sec for k in ("金融", "银行", "保险", "能源", "公用", "电讯", "红利", "煤炭", "石油")):
            return "hk_div"
        return "hk_index"

    # A-share (fixed a_cons, added cn_gold, a_div, a_small!)
    if any(k in name for k in ("黄金", "金矿", "紫金", "山金", "中金黄金", "赤峰", "银泰")):
        return "cn_gold"
    if "STAR50" in idxs or code.startswith("688"):
        return "a_star"
    if "ChiNext" in idxs or code.startswith("300") or code.startswith("301"):
        return "a_chinext"
    if any(k in sec for k in ("医", "药", "生物")):
        return "a_med"
    if any(k in sec for k in ("信息", "电子", "半导体", "通信", "计算机", "科技", "传媒")):
        return "a_tech"
    if any(k in sec for k in ("金融", "银行", "证券", "非银", "保险")):
        return "a_fin"
    if any(k in sec for k in ("公用", "电力", "煤炭", "石油", "交通", "铁路", "高速", "港口", "水电")):
        return "a_div"
    if any(k in sec for k in ("消费", "食品", "白酒", "家电", "零售", "有色", "化工", "材料", "能源", "钢铁", "汽车", "农林")):
        return "a_cons"
    if meta.get("mcap_rank_pct", 0.5) < 0.35:
        return "a_small"
    return "a_large"


def build_cat_features(etf_data, week_dates):
    """Extract strict-PIT (dts <= week_date) daily-aggregated ETF flow features per category."""
    n_w = len(week_dates)
    feats = defaultdict(lambda: {})  # feat_name -> {cat_key: [n_w]}

    for cat in (etf_data.get("cats") or []):
        ck = cat["key"]
        dts = cat.get("dates") or []
        fls = [float(x or 0.0) for x in (cat.get("flows") or [])]
        amt_d = cat.get("amt_daily")
        if not dts or not fls:
            continue
        # Daily intensity = flow / amt_daily (or raw flow if amt_daily missing)
        if isinstance(amt_d, list) and len(amt_d) == len(fls):
            amts = [max(float(a or 0.0), 1e-6) for a in amt_d]
        elif isinstance(amt_d, (int, float)) and amt_d > 1e-6:
            amts = [float(amt_d)] * len(fls)
        else:
            sd = max(float(np.std(fls)), 1e-6)
            amts = [sd] * len(fls)

        n_d = len(dts)
        # Precompute rolling windows
        def rsum(arr, w):
            out = [0.0] * len(arr)
            s = 0.0
            for i, v in enumerate(arr):
                s += v
                if i >= w: s -= arr[i - w]
                out[i] = s
            return out

        f5, f10, f20, f60, f120 = rsum(fls, 5), rsum(fls, 10), rsum(fls, 20), rsum(fls, 60), rsum(fls, 120)
        a5, a10, a20, a60, a120 = rsum(amts, 5), rsum(amts, 10), rsum(amts, 20), rsum(amts, 60), rsum(amts, 120)
        i5 = [f5[i] / a5[i] * 100.0 for i in range(n_d)]
        i10 = [f10[i] / a10[i] * 100.0 for i in range(n_d)]
        i20 = [f20[i] / a20[i] * 100.0 for i in range(n_d)]
        i60 = [f60[i] / a60[i] * 100.0 for i in range(n_d)]
        i120 = [f120[i] / a120[i] * 100.0 for i in range(n_d)]
        pos20 = rsum([1.0 if x > 0 else 0.0 for x in fls], 20)
        pos60 = rsum([1.0 if x > 0 else 0.0 for x in fls], 60)

        fdict = {k: [None] * n_w for k in (
            "i5", "i10", "i20", "i60", "i120",
            "accel_5_20", "accel_20_60", "pos20", "pos60",
            "z20_120", "z60_250", "z5_60",
        )}
        for wi, dt in enumerate(week_dates):
            lo, hi, idx = 0, n_d - 1, -1
            while lo <= hi:
                m = (lo + hi) // 2
                if dts[m] <= dt: idx = m; lo = m + 1
                else: hi = m - 1
            if idx < 10:
                continue
            fdict["i5"][wi] = i5[idx]
            fdict["i10"][wi] = i10[idx]
            fdict["i20"][wi] = i20[idx]
            if idx >= 40: fdict["i60"][wi] = i60[idx]
            if idx >= 80: fdict["i120"][wi] = i120[idx]
            fdict["accel_5_20"][wi] = i5[idx] - i20[idx]
            if idx >= 40: fdict["accel_20_60"][wi] = i20[idx] - i60[idx]
            fdict["pos20"][wi] = pos20[idx] / 20.0
            if idx >= 40: fdict["pos60"][wi] = pos60[idx] / 60.0
            h120 = i20[max(0, idx - 120):idx + 1]
            if len(h120) >= 20:
                fdict["z20_120"][wi] = (h120[-1] - float(np.mean(h120))) / max(float(np.std(h120)), 0.5)
            h60 = i5[max(0, idx - 60):idx + 1]
            if len(h60) >= 15:
                fdict["z5_60"][wi] = (h60[-1] - float(np.mean(h60))) / max(float(np.std(h60)), 0.5)
            h250 = i60[max(0, idx - 250):idx + 1]
            if len(h250) >= 40:
                fdict["z60_250"][wi] = (h250[-1] - float(np.mean(h250))) / max(float(np.std(h250)), 0.5)
        for k, arr in fdict.items():
            feats[k][ck] = arr
    return feats

OUT_PATH = os.path.join(REPO, "ETF", "data", "backtest.json")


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


def main():
    uni = fe.load_json("shared/universe.json")
    short_hk = fe.load_json("short/data/hk.json")
    short_us = fe.load_json("short/data/us.json")
    sec_map = fe.load_sector_map()
    etf_data = fe.load_js_json("ETF/data.js")
    summ = fe.load_json("conclusion/data/summary.json")
    week_dates = summ["dates"]
    n_weeks = len(week_dates)
    IS_START, IS_END = 2, 78
    OOS_START, OOS_END = 79, n_weeks - 5

    stocks = {}
    for x in uni["a"]:
        stocks[x["raw_code"]] = {"code": x["raw_code"], "name": x.get("name", x["raw_code"]), "market": "A", "sector": sec_map.get(("A", x["raw_code"])) or "综合", "indices": x.get("indices") or [], "mcap": float(x.get("mcap") or 0)}
    for x in uni["hk"]:
        stocks[x["code"]] = {"code": x["code"], "name": x.get("name", x["code"]), "market": "HK", "sector": x.get("sector") or "综合", "indices": x.get("indices") or [], "mcap": float(x.get("mcap") or 0)}
    for x in uni["us"]:
        stocks[x["code"]] = {"code": x["code"], "name": x.get("name", x["code"]), "market": "US", "sector": x.get("sector") or "Other", "indices": x.get("indices") or [], "mcap": float(x.get("mcap") or 0)}

    for mkt in ("A", "HK", "US"):
        mc = sorted([c for c, m in stocks.items() if m["market"] == mkt], key=lambda c: stocks[c]["mcap"])
        for i, c in enumerate(mc):
            stocks[c]["mcap_rank_pct"] = i / max(1, len(mc) - 1)
            stocks[c]["etf_cat"] = map_etf_v2(stocks[c])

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
    ret1 = {c: [(wc[wi]/wc[wi-1]-1.0 if wi >= 1 and wc[wi] and wc[wi-1] and wc[wi-1]>0 else None) for wi in range(n_weeks)] for c, wc in weekly_close.items()}

    feats = build_cat_features(etf_data, week_dates)
    fkeys = ("i5", "i10", "i20", "i60", "i120", "accel_5_20", "accel_20_60", "pos20", "pos60", "z5_60", "z20_120", "z60_250")
    z_f = {k: {c: [None] * n_weeks for c in stocks} for k in fkeys}
    for wi in range(n_weeks):
        for mkt in ("A", "HK", "US"):
            mcids = [c for c, m in stocks.items() if m["market"] == mkt]
            for k in fkeys:
                raw_m = {}
                for c in mcids:
                    arr = feats[k].get(stocks[c]["etf_cat"])
                    if arr and arr[wi] is not None:
                        raw_m[c] = arr[wi]
                for c, zv in fe.rank_normal_z(raw_m).items():
                    z_f[k][c][wi] = zv

    # Rolling 26W stock-level correlation with mapped ETF's 5d flow intensity
    flow_corr = {c: [None] * n_weeks for c in stocks}
    for c, m in stocks.items():
        if c not in ret1: continue
        f_arr = feats["i5"].get(m["etf_cat"])
        if not f_arr: continue
        r_arr = ret1[c]
        for wi in range(26, n_weeks):
            xs, ys = [], []
            for j in range(wi - 25, wi + 1):
                if r_arr[j] is not None and f_arr[j] is not None:
                    xs.append(f_arr[j]); ys.append(r_arr[j])
            if len(xs) >= 14 and np.std(xs) > 1e-6 and np.std(ys) > 1e-6:
                flow_corr[c][wi] = float(np.corrcoef(xs, ys)[0, 1])

    def build_panel(specs_by_mkt):
        pnl = {c: [None] * n_weeks for c in stocks}
        for wi in range(n_weeks):
            for mkt in ("A", "HK", "US"):
                wm, use_beta = specs_by_mkt[mkt]
                mcids = [c for c, m in stocks.items() if m["market"] == mkt]
                comb = {}
                for c in mcids:
                    num, den = 0.0, 0.0
                    for k, wt in wm.items():
                        v = z_f[k][c][wi]
                        if v is not None:
                            num += wt * v
                            den += abs(wt)
                    if den >= 0.40:
                        bv = num / den
                        if use_beta:
                            fc = flow_corr[c][wi]
                            mult = 1.0 + 0.35 * np.clip(fc, -0.8, 0.8) if fc is not None else 1.0
                            comb[c] = bv * mult
                        else:
                            comb[c] = bv
                for c, zv in fe.rank_normal_z(comb).items():
                    pnl[c][wi] = round(fe.clamp(50.0 + zv * 15.0, 5.0, 95.0), 1)
        return pnl

    # Old baseline from hist_a/hk/us
    old_pnl = {c: [None] * n_weeks for c in stocks}
    for fn in ("conclusion/data/hist_a.json", "conclusion/data/hist_hk.json", "conclusion/data/hist_us.json"):
        h = fe.load_json(fn)["stocks"]
        for c, so in h.items():
            if c in old_pnl and "etf_flow" in so:
                arr = so["etf_flow"]
                for wi in range(min(n_weeks, len(arr))):
                    if arr[wi] is not None: old_pnl[c][wi] = float(arr[wi])

    V41_SPECS = {
        "A":  ({"z5_60": 0.40, "z20_120": 0.25, "i60": -0.20, "pos60": -0.15}, False),
        "HK": ({"i10": 0.50, "i120": -0.50}, True),
        "US": ({"z5_60": 0.35, "accel_5_20": 0.35, "i60": -0.30}, True),
    }
    CAT_ONLY_SPECS = {
        "A":  ({"z5_60": 0.40, "z20_120": 0.25, "i60": -0.20, "pos60": -0.15}, False),
        "HK": ({"i10": 0.50, "i120": -0.50}, False),
        "US": ({"z5_60": 0.35, "accel_5_20": 0.35, "i60": -0.30}, False),
    }
    SHORT_ONLY_SPECS = {
        "A":  ({"z5_60": 1.0}, False),
        "HK": ({"i10": 1.0}, False),
        "US": ({"z5_60": 0.50, "accel_5_20": 0.50}, False),
    }
    ANTI_CROWD_SPECS = {
        "A":  ({"i60": -0.50, "pos60": -0.50}, False),
        "HK": ({"i120": -1.0}, False),
        "US": ({"i60": -1.0}, False),
    }

    strat_defs = [
        ("etf_v41",      "v4.1 短脉冲顺势+长拥挤反转+Beta（推荐）", V41_SPECS),
        ("etf_cat_only", "纯品类多周期版（无个股Beta加权）",         CAT_ONLY_SPECS),
        ("etf_short",    "仅短期资金流脉冲（5d/10d 顺势）",          SHORT_ONLY_SPECS),
        ("etf_anticrowd","仅长期资金流拥挤反转（60d/120d 逆向）",    ANTI_CROWD_SPECS),
        ("old_etf",      "原 24 维 20 日单一顺势版（旧映射）",       None),
    ]

    print("[ETF BT] Evaluating 5 ETF flow strategies across 1,501 stocks (4W, 30bps)...")
    panels = {}
    strategies = {}
    for skey, sname, sp in strat_defs:
        pnl = old_pnl if sp is None else build_panel(sp)
        panels[skey] = pnl
        res_m = {}
        for mkt in ("ALL", "A", "HK", "US"):
            cids = [c for c, m in stocks.items() if (mkt == "ALL" or m["market"] == mkt)]
            sub_p = {c: pnl[c] for c in cids}
            sub_s = {c: stocks[c] for c in cids}
            bi = fe.eval_bt_slice(sub_p, fwd4, sub_s, week_dates, IS_START, IS_END, 4, mkt)
            bo = fe.eval_bt_slice(sub_p, fwd4, sub_s, week_dates, OOS_START, OOS_END, 4, mkt)
            bf = fe.eval_bt_slice(sub_p, fwd4, sub_s, week_dates, IS_START, OOS_END, 4, mkt)
            res_m[mkt] = {
                "is":   {"ic": bi["ic_mean"], "icir": bi["icir"], "lo": bi["lo"]["ann_ret"], "ls": bi["ls"]["ann_ret"], "sharpe": bi["ls"]["sharpe"], "mdd": bi["ls"]["mdd"]},
                "oos":  {"ic": bo["ic_mean"], "icir": bo["icir"], "lo": bo["lo"]["ann_ret"], "lo_sh": bo["lo"]["sharpe"], "ls": bo["ls"]["ann_ret"], "sharpe": bo["ls"]["sharpe"], "mdd": bo["ls"]["mdd"], "win": bo["ls"]["win_rate"]},
                "full": {"ic": bf["ic_mean"], "icir": bf["icir"], "lo": bf["lo"]["ann_ret"], "ls": bf["ls"]["ann_ret"], "sharpe": bf["ls"]["sharpe"]},
            }
        strategies[skey] = {"name": sname, "metrics": res_m}
        print(
            f"  {skey:14s} | ALL OOS IC={res_m['ALL']['oos']['ic']:+.4f}({res_m['ALL']['oos']['icir']:+.2f}) LS={res_m['ALL']['oos']['ls']:+5.1f}%(Sh {res_m['ALL']['oos']['sharpe']:+.2f}) | "
            f"A={res_m['A']['oos']['ic']:+.4f}/{res_m['A']['oos']['ls']:+5.1f}% | "
            f"HK={res_m['HK']['oos']['ic']:+.4f}/{res_m['HK']['oos']['ls']:+5.1f}% | "
            f"US={res_m['US']['oos']['ic']:+.4f}/{res_m['US']['oos']['ls']:+5.1f}%"
        )

    win_pnl = panels["etf_v41"]
    equity_curves = {m: compute_equity_curve(win_pnl, fwd4, stocks, week_dates, OOS_START, OOS_END, m, 30.0) for m in ("ALL", "A", "HK", "US")}

    # Category monitor table (latest week)
    last_wi = n_weeks - 1
    cat_meta = {c["key"]: c for c in (etf_data.get("cats") or [])}
    cat_counts = defaultdict(int)
    cat_avg_sc = defaultdict(list)
    for c, m in stocks.items():
        ck = m["etf_cat"]
        cat_counts[ck] += 1
        if win_pnl[c][last_wi] is not None:
            cat_avg_sc[ck].append(win_pnl[c][last_wi])

    categories = []
    for ck, cm in cat_meta.items():
        if ck not in cat_counts:
            continue
        gv = lambda fk: round(feats[fk][ck][last_wi], 2) if (ck in feats[fk] and feats[fk][ck][last_wi] is not None) else None
        sc_avg = round(float(np.mean(cat_avg_sc[ck])), 1) if cat_avg_sc[ck] else None
        categories.append({
            "key": ck, "name": cm.get("short") or cm.get("name") or ck,
            "mkt": cm.get("mkt") or "", "n_stocks": cat_counts[ck],
            "i5": gv("i5"), "i10": gv("i10"), "i20": gv("i20"), "i60": gv("i60"), "i120": gv("i120"),
            "z5_60": gv("z5_60"), "accel_5_20": gv("accel_5_20"),
            "pos60": round(feats["pos60"][ck][last_wi] * 100.0, 1) if (ck in feats["pos60"] and feats["pos60"][ck][last_wi] is not None) else None,
            "score": sc_avg,
        })
    categories.sort(key=lambda x: -(x["score"] or 0.0))

    # Latest Top 10 & Bottom 5 picks per market
    picks = {}
    for mkt in ("A", "HK", "US"):
        rows = []
        for c, m in stocks.items():
            if m["market"] != mkt or win_pnl[c][last_wi] is None:
                continue
            ck = m["etf_cat"]
            rows.append({
                "code": c, "name": m["name"], "sector": m["sector"],
                "etf_cat": (cat_meta.get(ck) or {}).get("short") or ck,
                "score": win_pnl[c][last_wi],
                "z5_60": round(feats["z5_60"][ck][last_wi], 2) if (ck in feats["z5_60"] and feats["z5_60"][ck][last_wi] is not None) else None,
                "i60": round(feats["i60"][ck][last_wi], 2) if (ck in feats["i60"] and feats["i60"][ck][last_wi] is not None) else None,
                "flow_corr": round(flow_corr[c][last_wi], 2) if flow_corr[c][last_wi] is not None else None,
            })
        rows.sort(key=lambda x: -x["score"])
        picks[mkt] = {"top": rows[:10], "bottom": list(reversed(rows[-5:])) if len(rows) >= 5 else []}

    compact_scores = {c: arr for c, arr in win_pnl.items() if any(v is not None for v in arr)}
    out = {
        "schema_version": "4.1.0",
        "updated_at": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "as_of": week_dates[-1],
        "window": {
            "is": [week_dates[IS_START], week_dates[IS_END]],
            "oos": [week_dates[OOS_START], week_dates[OOS_END]],
            "horizon_weeks": 4,
            "cost_bps": 30,
        },
        "formulas": {
            "A":  "短脉冲顺势 + 长拥挤反转（修复 a_cons/a_div/a_small/cn_gold 映射）：0.40×z5_60 + 0.25×z20_120 − 0.20×i60 − 0.15×pos60",
            "HK": "10日资金脉冲 − 120日长拥挤反转 + 个股26周资金流敏感度加权：(0.50×i10 − 0.50×i120) × (1 + 0.35×flow_corr_26w)",
            "US": "5日资金脉冲 + 资金流加速度 − 60日长拥挤反转 + 个股敏感度加权（新增 us_smid/us_gold/us_btc）：(0.35×z5_60 + 0.35×accel_5_20 − 0.30×i60) × (1 + 0.35×flow_corr_26w)",
        },
        "dates": week_dates,
        "categories": categories,
        "strategies": strategies,
        "equity_curves": equity_curves,
        "picks": picks,
        "scores": compact_scores,
    }
    os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)
    with open(OUT_PATH, "w", encoding="utf-8") as f:
        json.dump(sanitize(out), f, ensure_ascii=False, separators=(",", ":"))
    print(f"[ETF BT] Wrote {OUT_PATH} ({os.path.getsize(OUT_PATH)/1024:.1f} KB, {len(compact_scores)} stocks)")


if __name__ == "__main__":
    main()
