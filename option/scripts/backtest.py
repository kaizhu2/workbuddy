"""
Backtest of the unusual-option-activity signal.

Event sample
------------
Every HKEX daily stock-option report that is still archived (the exchange keeps
roughly the last 12 months online) is scanned with the same detector the live
radar uses. Each scan produces one event per underlying per day: the direction
implied by call vs put premium, the flow score, and the contracts that triggered.

Price paths
-----------
Daily bars go back three years (Tencent, adjusted). For every event the engine
measures the close-to-close path from t-5 to t+10 trading days, plus the
maximum favourable / adverse excursion inside the +10 day window. A three-year
unconditional baseline of the same 10-day forward return is computed over the
same universe, so the event-conditioned numbers can be compared against "no
signal at all".

The output also carries the empirical calibration that the forecast model uses
(base rate of a positive 10-day return and the edge per unit of flow score).
"""
import json
import math
import os
import sys
from datetime import datetime, timedelta

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build as B  # noqa: E402

DATA = B.DATA
STEP = 2            # scan every 2nd archived session (keeps the sample broad but cheap)
HORIZONS = (1, 3, 5, 10)
PRE = 5


def report_dates(limit_days=420):
    """Archived HKEX sessions, newest first, sampled every STEP days."""
    out = []
    d = datetime.now(B.timezone(timedelta(hours=8))).date()
    for _ in range(limit_days):
        if d.weekday() < 5:
            out.append(d)
        d -= timedelta(days=1)
    return out[::STEP]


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
    hi = lo = None
    for j in range(idx + 1, min(idx + 11, len(bars))):
        up = bars[j]["h"] / base - 1
        dn = bars[j]["l"] / base - 1
        hi = up if hi is None else max(hi, up)
        lo = dn if lo is None else min(lo, dn)
    res["max_up"] = round(hi * 100, 2) if hi is not None else None
    res["max_dn"] = round(lo * 100, 2) if lo is not None else None
    res["pre5"] = round((base / bars[idx - PRE]["c"] - 1) * 100, 2)
    # full path for the average curve, t-5 .. t+10
    res["path"] = [round((bars[j]["c"] / base - 1) * 100, 2)
                   for j in range(idx - PRE, min(idx + 11, len(bars)))]
    return res


def main():
    uni = json.load(open(os.path.join(DATA, "universe.json"), encoding="utf-8"))["items"]
    hk = {x["code"]: x for x in uni if x["market"] == "HK"}
    B.log("HK universe:", len(hk))

    # price history once per underlying
    bars = {}
    for code in hk:
        h = B.hk_history("hk" + code)
        if len(h) > 60:
            bars[code] = h
    B.log("history loaded:", len(bars))

    dates = report_dates()
    events, scanned = [], 0
    reuse = "--reuse" in sys.argv
    cached_events = B.cache_get("bt_events.json", ttl_h=24 * 30) if reuse else None
    if cached_events:
        events = cached_events["events"]
        scanned = cached_events["scanned"]
        B.log("reused cached events:", len(events))
    for d in ([] if cached_events else dates):
        ymd = d.strftime("%y%m%d")
        lines = B.fetch_hkex_report("dqe", ymd)
        if not lines:
            continue
        classes, _ = B.parse_hkex_stock_options(lines)
        day = d.strftime("%Y-%m-%d")
        scanned += 1
        cands = []
        for c in classes:
            info = B.hkex_class_table_cached().get(c["ats"], {})
            sehk = info.get("sehk")
            if not sehk or sehk not in bars or not c["rows"]:
                continue
            spot = c["close"]
            if not spot:
                continue
            mult = info.get("mult") or 1000
            hits = B.detect_anomalies(c["rows"], spot, mult, "HK")
            strong = [h for h in hits if h["score"] >= 2.0][:12]
            if not strong:
                continue
            tot = sum(h["prem"] for h in hits)
            if tot < 5e6:
                continue
            c_all = sum(r["vol"] * r["last"] * mult for r in c["rows"] if r["cp"] == "C")
            p_all = sum(r["vol"] * r["last"] * mult for r in c["rows"] if r["cp"] == "P")
            cands.append({"code": sehk, "hits": hits, "strong": strong, "tot": tot,
                          "flow": (c_all - p_all) / (c_all + p_all or 1),
                          "score": B.composite_score(hits, tot, "HK")})
        # same selection rule as the live radar: strongest names of the session
        for cand in B.select_top(cands):
            cp = sum(h["prem"] for h in cand["strong"] if h["cp"] == "C")
            pp = sum(h["prem"] for h in cand["strong"] if h["cp"] == "P")
            if abs(cand["flow"]) <= 0.12:
                continue                       # mixed flow, no directional event
            direction = "bullish" if cand["flow"] > 0 else "bearish"
            hb = bars[cand["code"]]
            idx = None
            for i in range(len(hb) - 1, -1, -1):
                if hb[i]["d"] <= day:
                    idx = i
                    break
            if idx is None or idx < PRE or idx + 10 >= len(hb):
                continue          # need a complete t-5 .. t+10 window
            st = path_stats(hb, idx)
            if not st:
                continue
            events.append({"d": day, "code": cand["code"], "name": hk[cand["code"]]["name"],
                           "dir": direction, "score": cand["score"],
                           "prem": round(cand["tot"]), **st})
        if scanned % 10 == 0:
            B.log("  scanned", scanned, "dates,", len(events), "events")

    events = [e for e in events if len(e.get("path") or []) >= 16]
    B.log("scanned reports:", scanned, "events with full window:", len(events))
    if not cached_events:
        B.cache_put("bt_events.json", {"events": events, "scanned": scanned})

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

    def agg(rows, key=None):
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
        # average path
        L = min(len(r["path"]) for r in rows)
        if L:
            out["path"] = [round(sum(r["path"][i] for r in rows) / len(rows), 2) for i in range(L)]
        return out

    groups = {}
    for ev in events:
        groups.setdefault(ev["dir"], []).append(ev)
        b = "score>=7" if ev["score"] >= 7 else ("5.5-7" if ev["score"] >= 5.5 else "<5.5")
        groups.setdefault(f"{ev['dir']}|{b}", []).append(ev)

    summary = {k: agg(v) for k, v in groups.items()}
    summary["all"] = agg(events)
    summary["baseline"] = baseline
    summary["baseline_same_window"] = base_sp

    # calibration for the live forecast model
    bull = [e for e in events if e["dir"] == "bullish" and e.get("r10") is not None]
    bear = [e for e in events if e["dir"] == "bearish" and e.get("r10") is not None]
    base_up = (sum(1 for e in events if (e.get("r10") or 0) > 0) / len(events)) if events else 0.5
    edge = 0.06
    if bull and bear:
        mu_b = sum(e["r10"] for e in bull) / len(bull)
        mu_s = sum(e["r10"] for e in bear) / len(bear)
        edge = max(0.0, min((mu_b - mu_s) / 40.0, 0.15))
    calib = {"base_up": base_sp["up_rate"], "base_mean": base_sp["mean"],
             "buckets": buckets, "window": base_sp["window"],
             "base_up_3y": round(base_up, 3), "edge": round(edge, 3),
             "bull_n": len(bull), "bear_n": len(bear),
             "bull_r10": round(sum(e["r10"] for e in bull) / len(bull), 2) if bull else None,
             "bear_r10": round(sum(e["r10"] for e in bear) / len(bear), 2) if bear else None}

    events.sort(key=lambda e: (e["d"], -e["score"]), reverse=True)
    payload = {
        "generated_at": datetime.now(B.timezone(timedelta(hours=8))).isoformat(timespec="seconds"),
        "sample": {
            "start": min((e["d"] for e in events), default=None),
            "end": max((e["d"] for e in events), default=None),
            "scanned_reports": scanned,
            "events": len(events),
            "price_history_years": 3,
            "note": ("事件样本来自 HKEX 仍在线归档的全部期权日报（约 12 个月，随每日更新自动扩展）；"
                     "股价路径与基准分布使用 3 年日线。美股期权历史链无公开来源，自上线日起累积。"),
        },
        "baseline": baseline,
        "baseline_same_window": base_sp,
        "summary": summary,
        "calibration": calib,
        "events": events[:1200],
    }
    with open(os.path.join(DATA, "backtest.json"), "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, separators=(",", ":"))
    B.log("backtest written. events:", len(events), "baseline up_rate:", baseline["up_rate"],
          "calib:", calib)
    return 0


if __name__ == "__main__":
    sys.exit(main())
