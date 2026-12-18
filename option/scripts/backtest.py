"""
Backtest of the unusual-option-activity signal.

Event sample
------------
Every HKEX daily stock-option report that is still archived (the exchange keeps
roughly the last 12 months online) is scanned with the same detector the live
radar uses.  Reports are replayed in chronological order so that each session is
scored against a *trailing* volume baseline (median of that name's own previous
20 sessions) -- no look-ahead.

The old detector is replayed on the same sessions as a control, so the page can
show whether the upgrade (relative volume, expiry-day filter, lower premium
floors) actually improved the hit rate.

Price paths
-----------
Daily bars go back three years (Tencent, adjusted).  For every event the engine
measures the close-to-close path from t-5 to t+10 trading days, plus the
maximum favourable / adverse excursion inside the +10 day window.  A three-year
unconditional baseline of the same 10-day forward return is computed over the
same universe, so the event-conditioned numbers can be compared against "no
signal at all".
"""
import json
import math
import os
import sys
from datetime import datetime, timedelta

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build as B  # noqa: E402
import paper as P  # noqa: E402
import ivfactors as F  # noqa: E402

DATA = B.DATA
STEP = 2            # scan every 2nd archived session (keeps the sample broad but cheap)
HORIZONS = (1, 3, 5, 10)
PRE = 5


def report_dates(limit_days=420):
    """Archived HKEX sessions, oldest first, sampled every STEP days."""
    out = []
    d = datetime.now(B.timezone(timedelta(hours=8))).date()
    for _ in range(limit_days):
        if d.weekday() < 5:
            out.append(d)
        d -= timedelta(days=1)
    return sorted(out[::STEP])


def path_stats(bars, idx):
    """Forward/backward returns around bars[idx]."""
    res = {}
    if idx < PRE:
        return None
    base = bars[idx]["c"]
    if not base:
        return None
    for h in HORIZONS:
        j = idx + h
        res[f"r{h}"] = round((bars[j]["c"] / base - 1) * 100, 2) if j < len(bars) else None
    # Next-day open entry return (removes post-close report look-ahead bias)
    if idx + 1 < len(bars) and idx + 10 < len(bars) and bars[idx + 1].get("o"):
        res["r10_open"] = round((bars[idx + 10]["c"] / bars[idx + 1]["o"] - 1) * 100, 2)
    hi = lo = None
    for j in range(idx + 1, min(idx + 11, len(bars))):
        up = bars[j]["h"] / base - 1
        dn = bars[j]["l"] / base - 1
        hi = up if hi is None else max(hi, up)
        lo = dn if lo is None else min(lo, dn)
    res["max_up"] = round(hi * 100, 2) if hi is not None else None
    res["max_dn"] = round(lo * 100, 2) if lo is not None else None
    res["pre5"] = round((base / bars[idx - PRE]["c"] - 1) * 100, 2)
    res["path"] = [round((bars[j]["c"] / base - 1) * 100, 2)
                   for j in range(idx - PRE, min(idx + 11, len(bars)))]
    return res


def eligible_flow(rows, spot, asof, mult):
    """Call / put premium from contracts that survive the expiry and deep-ITM
    filters -- the same definition the live forecast uses."""
    c = p = 0.0
    for r in rows:
        dte = (datetime.strptime(r["exp"], "%Y-%m-%d").date() - asof).days
        if dte < 3:
            continue
        money = r["strike"] / spot if spot else 1
        itm = (spot > r["strike"]) if r["cp"] == "C" else (spot < r["strike"])
        if itm and abs(money - 1) > 0.12:
            continue
        prem = r["vol"] * r["last"] * mult
        if r["cp"] == "C":
            c += prem
        else:
            p += prem
    return c, p


def agg(rows):
    if not rows:
        return None
    out = {"n": len(rows)}
    for h in HORIZONS:
        v = [r[f"r{h}"] for r in rows if r.get(f"r{h}") is not None]
        if v:
            out[f"avg_r{h}"] = round(sum(v) / len(v), 2)
            out[f"win_r{h}"] = round(sum(1 for x in v if x > 0) / len(v), 3)
    for k in ("max_up", "max_dn", "pre5"):
        v = [r[k] for r in rows if r.get(k) is not None]
        if v:
            out["avg_" + k] = round(sum(v) / len(v), 2)
    L = min(len(r["path"]) for r in rows)
    if L:
        out["path"] = [round(sum(r["path"][i] for r in rows) / len(rows), 2) for i in range(L)]
    return out


def summarize(events, base_sp):
    groups = {}
    for ev in events:
        groups.setdefault(ev["dir"], []).append(ev)
        b = "score>=7" if ev["score"] >= 7 else ("5.5-7" if ev["score"] >= 5.5 else "<5.5")
        groups.setdefault(f"{ev['dir']}|{b}", []).append(ev)
    summary = {k: agg(v) for k, v in groups.items()}
    summary["all"] = agg(events)
    summary["baseline_same_window"] = base_sp

    def bucket_of(sc):
        return ">=7" if sc >= 7 else ("5.5-7" if sc >= 5.5 else "<5.5")

    buckets = {}
    for d in ("bullish", "bearish"):
        for b in ("<5.5", "5.5-7", ">=7"):
            sel = [e for e in events if e["dir"] == d and bucket_of(e["score"]) == b
                   and e.get("r10") is not None]
            if len(sel) < 8:
                continue
            mu = sum(e["r10"] for e in sel) / len(sel)
            wr = sum(1 for e in sel if e["r10"] > 0) / len(sel)
            buckets[f"{d}|{b}"] = {
                "n": len(sel), "mean": round(mu, 2), "win": round(wr, 3),
                "excess": round(mu - base_sp["mean"], 2),
                "win_excess": round(wr - base_sp["up_rate"], 3),
            }
    return summary, buckets


def main():
    uni = json.load(open(os.path.join(DATA, "universe.json"), encoding="utf-8"))["items"]
    hk = {x["code"]: x for x in uni if x["market"] == "HK"}
    B.log("HK universe:", len(hk))

    bars = {}
    for code in hk:
        h = B.hk_history("hk" + code)
        if len(h) > 60:
            bars[code] = h
    B.log("history loaded:", len(bars))

    dates = report_dates()
    events, legacy_events = [], []
    vh = {"hk": {}, "us": {}}
    skewhist = {}      # code -> [prior sessions' v5 skew]; for persistence
    scanned = 0

    for d in dates:
        ymd = d.strftime("%y%m%d")
        lines = B.fetch_hkex_report("dqe", ymd)
        if not lines:
            continue
        classes, summary = B.parse_hkex_stock_options(lines)
        day = d.strftime("%Y-%m-%d")
        scanned += 1
        cands, legacy_cands = [], []
        snap = {}

        for c in classes:
            info = B.hkex_class_table_cached().get(c["ats"], {})
            sehk = info.get("sehk")
            if not sehk or sehk not in bars or not c["rows"]:
                continue
            spot = c["close"]
            if not spot:
                continue
            mult = info.get("mult") or 1000
            sm = summary.get(c["ats"], {})
            tot_oi = sm.get("oi") or sum(r["oi"] for r in c["rows"])
            tot_vol = sm.get("vol") or sum(r["vol"] for r in c["rows"])
            snap[sehk] = tot_vol
            bv = B.base_volume(vh, "HK", sehk, tot_oi, day)
            rvol = tot_vol / max(bv, 1)

            oi = B.oi_change_stats(c["rows"], tot_oi)
            # record today's skew for ALL classes (not just candidates) so the
            # persistence feature sees a continuous history; append after the
            # event is constructed, so here we snapshot the PRIOR sessions.
            prev_skews = list(skewhist.get(sehk, []))
            skewhist.setdefault(sehk, []).append(round(oi.get("skew", 0.0) or 0.0, 4))
            if len(skewhist[sehk]) > 30:
                del skewhist[sehk][:-30]
            oi_n = B.oi_signal(oi, bv)
            oi_driven = bool(oi_n >= 0.45 and oi["fresh"] >= 4000)
            hits = B.detect_anomalies(c["rows"], spot, mult, "HK", d, bv,
                                      oi=oi, use_oi=True)
            strong = [h for h in hits if h["score"] >= 2.0][:12]
            qual = (len(strong) >= 1) if oi_driven else (
                len(strong) >= 2 and (len(strong) >= 3 or rvol >= 3.5))
            if qual:
                tot = sum(h["prem"] for h in hits)
                usd = tot / B.FX_HKD
                vol_ok = oi_driven or rvol >= 1.8 or (usd >= 2.5e7 and rvol >= 1.2)
                prem_floor = 0.0 if oi_driven else 8e5
                if vol_ok and tot >= prem_floor:
                    c_all, p_all = eligible_flow(c["rows"], spot, d, mult)
                    prem_flow = (c_all - p_all) / (c_all + p_all or 1)
                    cands.append({"code": sehk, "hits": hits, "strong": strong, "tot": tot,
                                  "flow": B.signal_flow(prem_flow, oi),
                                  "score": B.composite_score(hits, tot, "HK", rvol,
                                                             oi=oi, base_vol=bv),
                                  "rvol": round(rvol, 2), "base": round(bv),
                                  "oi_n": round(oi_n, 3), "oi_driven": oi_driven,
                                  "rows": c["rows"], "spot": spot, "mult": mult,
                                  "prev_skews": prev_skews, "v5_skew": oi.get("skew", 0.0) or 0.0})

            lhits = B.detect_anomalies_legacy(c["rows"], spot, mult, "HK")
            lstrong = [h for h in lhits if h["score"] >= 2.0][:12]
            if lstrong:
                ltot = sum(h["prem"] for h in lhits)
                if ltot >= 5e6:
                    c_all = sum(r["vol"] * r["last"] * mult for r in c["rows"] if r["cp"] == "C")
                    p_all = sum(r["vol"] * r["last"] * mult for r in c["rows"] if r["cp"] == "P")
                    legacy_cands.append({"code": sehk, "hits": lhits, "strong": lstrong,
                                         "tot": ltot,
                                         "flow": (c_all - p_all) / (c_all + p_all or 1),
                                         "score": B.composite_score_legacy(lhits, ltot, "HK")})

        for cand in B.select_top(cands):
            if abs(cand["flow"]) <= 0.12:
                continue                       # mixed flow, no directional event
            # Walk-forward backtest showed option flow is a CONTRARIAN signal:
            # call-heavy (flow>0) sessions were followed by underperformance.
            # `dir` is the PREDICTED 10-day direction (the reverse of the raw
            # flow), so the summary/calibration and the live radar all speak
            # the same language.  Raw flow is still retained in `flow_raw`.
            direction = "bearish" if cand["flow"] > 0 else "bullish"
            hb = bars[cand["code"]]
            idx = None
            for i in range(len(hb) - 1, -1, -1):
                if hb[i]["d"] <= day:
                    idx = i
                    break
            if idx is None or idx < PRE or idx + 10 >= len(hb):
                continue
            st = path_stats(hb, idx)
            if not st:
                continue
            # IV-surface factors from the same archived session. These are
            # computed from HKEX-published IV / volume / OI, so they replicate
            # what a live snapshot would have shown on that date -- no
            # look-ahead.  US has no archived chain, so factors live only in
            # the current universe snapshot, not in this event sample.
            fac = F.snapshot(cand["rows"], cand["spot"], d, mult=cand["mult"], market="HK", compute_flip=False)
            pers = B.persistence(cand.get("prev_skews", []), cand.get("v5_skew", 0.0))
            atr = B.atr_pct(hb[:idx + 1], 20) if idx else None
            events.append({"d": day, "code": cand["code"], "name": hk[cand["code"]]["name"],
                           "dir": direction,
                           "flow_raw": ("bullish" if cand["flow"] > 0 else "bearish"),
                           "score": cand["score"], "rvol": cand["rvol"],
                           "prem": round(cand["tot"]), "oi_n": cand.get("oi_n", 0),
                           "oi_driven": cand.get("oi_driven", False),
                           "skew_persist3": pers, "atr_pct": round(atr, 4) if atr else None,
                           "factors": fac, **st})

        for cand in B.select_top(legacy_cands):
            if abs(cand["flow"]) <= 0.12:
                continue
            direction = "bearish" if cand["flow"] > 0 else "bullish"
            hb = bars[cand["code"]]
            idx = None
            for i in range(len(hb) - 1, -1, -1):
                if hb[i]["d"] <= day:
                    idx = i
                    break
            if idx is None or idx < PRE or idx + 10 >= len(hb):
                continue
            st = path_stats(hb, idx)
            if not st:
                continue
            legacy_events.append({"d": day, "code": cand["code"], "name": hk[cand["code"]]["name"],
                                  "dir": direction, "score": cand["score"],
                                  "prem": round(cand["tot"]), **st})

        # record the session only after it has been scored
        vh["hk"][day] = snap
        if scanned % 10 == 0:
            B.log("  scanned", scanned, "dates,", len(events), "events")

    events = [e for e in events if len(e.get("path") or []) >= 16]
    legacy_events = [e for e in legacy_events if len(e.get("path") or []) >= 16]
    B.log("scanned reports:", scanned, "new events:", len(events),
          "legacy events:", len(legacy_events))

    # ---- 3-year unconditional baseline
    base_rets = []
    for code, hb in bars.items():
        for i in range(PRE, len(hb) - 10):
            r = (hb[i + 10]["c"] / hb[i]["c"] - 1) * 100
            if -90 < r < 200:
                base_rets.append(r)
    base_rets.sort()
    n = len(base_rets)
    baseline = {
        "n": n,
        "mean": round(sum(base_rets) / n, 3) if n else 0,
        "median": round(base_rets[n // 2], 3) if n else 0,
        "up_rate": round(sum(1 for r in base_rets if r > 0) / n, 3) if n else 0.5,
    }

    # ---- same-window baseline (control for the market regime)
    win_lo = min((e["d"] for e in events), default="2025-01-01")
    win_hi = max((e["d"] for e in events), default="2026-12-31")
    sp = []
    for code, hb in bars.items():
        for i in range(len(hb) - 10):
            if win_lo <= hb[i]["d"] <= win_hi:
                r = (hb[i + 10]["c"] / hb[i]["c"] - 1) * 100
                if -90 < r < 200:
                    sp.append(r)
    sp.sort()
    base_sp = {
        "n": len(sp),
        "mean": round(sum(sp) / len(sp), 3) if sp else 0.0,
        "median": round(sp[len(sp) // 2], 3) if sp else 0.0,
        "up_rate": round(sum(1 for r in sp if r > 0) / len(sp), 3) if sp else 0.5,
        "window": [win_lo, win_hi],
    }

    summary, buckets = summarize(events, base_sp)
    legacy_summary, _ = summarize(legacy_events, base_sp)

    bull = [e for e in events if e["dir"] == "bullish" and e.get("r10") is not None]
    bear = [e for e in events if e["dir"] == "bearish" and e.get("r10") is not None]
    edge = 0.06
    if bull and bear:
        mu_b = sum(e["r10"] for e in bull) / len(bull)
        mu_s = sum(e["r10"] for e in bear) / len(bear)
        edge = max(0.0, min((mu_b - mu_s) / 40.0, 0.15))
    calib_legacy = {"base_up": base_sp["up_rate"], "base_mean": base_sp["mean"],
             "buckets": buckets, "window": base_sp["window"],
             "edge": round(edge, 3), "bull_n": len(bull), "bear_n": len(bear),
             "bull_r10": round(sum(e["r10"] for e in bull) / len(bull), 2) if bull else None,
             "bear_r10": round(sum(e["r10"] for e in bear) / len(bear), 2) if bear else None}

    # ---- v7 robust calibration -----------------------------------------
    # v7 walk-forward (two independent event sets, monthly refit) found the
    # per-bucket `excess` calibration flips sign on bullish buckets out of
    # sample, while the bearish side (the genuinely predictive contrarian
    # direction) was under-weighted.  A GLOBAL directional spread with a
    # moderate bearish tilt is more robust:
    #   456-event monthly WF: bucket 94.9 -> spread+tilt 111.0
    #   1863-event monthly WF: bucket 81.4 -> spread+tilt 135.4
    # We keep the same `buckets` schema (so build.py/forecast need no change)
    # but set excess from the global spread; `win` keeps the real side win-rate.
    BEAR_TILT = 1.5
    calib = dict(calib_legacy)
    if bull and bear:
        mu_b = sum(e["r10"] for e in bull) / len(bull)
        mu_s = sum(e["r10"] for e in bear) / len(bear)
        spr = mu_b - mu_s
        win_b = sum(1 for e in bull if e["r10"] > 0) / len(bull)
        win_s = sum(1 for e in bear if e["r10"] > 0) / len(bear)
        rb = {}
        for b in ("<5.5", "5.5-7", ">=7"):
            rb[f"bullish|{b}"] = {"n": len(bull), "mean": round(mu_b, 2),
                                  "win": round(win_b, 3),
                                  "excess": round(spr / 2, 2),
                                  "win_excess": round(win_b - base_sp["up_rate"], 3)}
            rb[f"bearish|{b}"] = {"n": len(bear), "mean": round(mu_s, 2),
                                  "win": round(win_s, 3),
                                  "excess": round(-spr / 2 * BEAR_TILT, 2),
                                  "win_excess": round(win_s - base_sp["up_rate"], 3)}
        calib["buckets"] = rb
        calib["method"] = "v7_global_spread_bearish_tilt"
        calib["bear_tilt"] = BEAR_TILT
        calib["direction_spread"] = round(spr, 3)
    else:
        calib["method"] = "bucket_excess_fallback"

    def brief(evs, sm):
        a, b, s = sm.get("all") or {}, sm.get("bullish") or {}, sm.get("bearish") or {}
        return {
            "events": len(evs),
            "avg_r10": a.get("avg_r10"),
            "win_r10": a.get("win_r10"),
            "bull_n": b.get("n", 0), "bull_r10": b.get("avg_r10"),
            "bear_n": s.get("n", 0), "bear_r10": s.get("avg_r10"),
            "spread": round((b.get("avg_r10") or 0) - (s.get("avg_r10") or 0), 2),
        }

    comparison = {"new": brief(events, summary), "old": brief(legacy_events, legacy_summary)}
    oi_events = [e for e in events if e.get("oi_driven")]
    if oi_events:
        oi_summary, _ = summarize(oi_events, base_sp)
        comparison["oi_driven"] = brief(oi_events, oi_summary)

    events.sort(key=lambda e: (e["d"], -e["score"]), reverse=True)
    payload = {
        "generated_at": datetime.now(B.timezone(timedelta(hours=8))).isoformat(timespec="seconds"),
        "version": 5,
        "sample": {
            "start": min((e["d"] for e in events), default=None),
            "end": max((e["d"] for e in events), default=None),
            "scanned_reports": scanned,
            "events": len(events),
            "price_history_years": 3,
            "note": ("事件样本来自 HKEX 仍在线归档的全部期权日报（约 12 个月），按时间顺序回放，"
                     "每日使用该标的此前 20 个交易日的成交量中位数作为基准，无未来函数。"
                     "v5（分市场训练 + 反向信号）：期权资金流是反向指标（call-heavy 之后跑输），"
                     "事件的 dir 字段为预测方向=资金流的反向，flow_raw 保留原始资金流。"
                     "港股评分权重 强度40/相对放量20/名义额15/ΔOI25（walk-forward 网格搜索 OOS 价差 +3.65%），"
                     "美股无历史期权链仍用 v4 的 25/16/14/45；方向融合 100% 来自 ΔOI 多空偏斜。"
                     "港股 ΔOI 取港交所每日报告的 CHANGE IN OI，美股由上一交易日 OI 快照逐合约相减得到。"),
        },
        "baseline": baseline,
        "baseline_same_window": base_sp,
        "summary": summary,
        "legacy_summary": legacy_summary,
        "comparison": comparison,
        "calibration": calib,
        "calibration_legacy": calib_legacy,
        "paper": P.replay(events, calib),
        "v7_note": ("v7 校准升级：全局方向价差 + 空头倾斜(1.5x) 替代逐 bucket 的 excess 校准。"
                    "逐月 walk-forward（只用过去数据重训）两套事件集均验证稳健版胜出："
                    "456事件 94.9→111.0、1863事件 81.4→135.4；原 bucket 校准在样本外 bullish "
                    "bucket 符号翻转导致亏损。6 大新期权维度经 purged+bootstrap 严格检验，"
                    "仅持仓历史深度(oi_chg5/20)在研究口径稳健，其余未获显著增量，故不进入信号。"),
        "events": events[:1200],
    }
    with open(os.path.join(DATA, "backtest.json"), "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, separators=(",", ":"))

    # ---- seed / extend the live relative-volume baseline
    old = B.load_volhist()
    old.setdefault("hk", {}).update(vh["hk"])
    B.save_volhist(old)

    B.log("backtest written. events:", len(events), "baseline up_rate:", baseline["up_rate"],
          "comparison:", comparison)
    return 0


if __name__ == "__main__":
    sys.exit(main())
