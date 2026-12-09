"""
v6 STRATEGY — decisive OOS comparison using the SAME accounting as the live
paper book (fixed-notional attribution, nav = start*(1+sum(w*ret))).

Compares, on identical purged-OOS events:
  v5      : all signals, fixed 6/8 stops, equal weight
  v6a     : persist>=0.67 filter, fixed 6/8 stops, equal weight
  v6b     : persist>=0.67 filter, ATR 1.5/2.5 stops, equal weight
  v6c     : persist>=0.67 filter, ATR 1.5/2.5 stops, conviction tiering

Daily budget is fixed (0.12 of start NAV), split across that day's surviving
signals — so filtering concentrates风险 rather than shrinking exposure.
Costs 35bp round-trip (HK), same as production.

Read-only: writes scripts/v6_strategy.json.
"""
import json
import os
import sys
from collections import defaultdict
from datetime import datetime, timedelta, timezone

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build as B  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "v6_strategy.json")
COST = 0.0035
BUDGET = 0.12


def load_oos():
    d = json.load(open(os.path.join(HERE, "v6_events.json"), encoding="utf-8"))
    evs = [e for e in d["events"] if e.get("r10") is not None and e.get("v5_skew") is not None
           and len(e.get("path") or []) >= 16]
    evs.sort(key=lambda x: x["d"])
    dates = sorted({e["d"] for e in evs})
    seen, oos = set(), []
    i = 0
    while i + 60 + 10 + 30 <= len(dates):
        te_start, te_end = dates[i + 70], dates[min(i + 99, len(dates) - 1)]
        for e in evs:
            if te_start <= e["d"] <= te_end and id(e) not in seen:
                oos.append(e); seen.add(id(e))
        i += 30
    return oos


def pred(flow):
    return "bearish" if flow > 0 else "bullish"


PERSIST = lambda e: (e.get("skew_persist3") or 0) >= 0.67


def exit_ret(e, mode):
    """Single-trade return from the event path (t-5..t+10, entry at idx5)."""
    path = e["path"]
    sgn = 1 if pred(e["v5_skew"]) == "bullish" else -1
    atr = e.get("atr_pct") or 0.02
    if mode == "fixed":
        stop, target = -6.0, 8.0
    else:
        stop, target = -1.5 * atr * 100, 2.5 * atr * 100
    peak = 0.0
    for i in range(6, len(path)):
        r = path[i] * sgn
        peak = max(peak, r)
        if r <= stop:
            return (stop - COST * 100) / 100
        if r >= target:
            return (target - COST * 100) / 100
        if peak >= 5 and peak - r >= 3:
            return (r - COST * 100) / 100
    return (path[15] * sgn - COST * 100) / 100


def run(oos, filt, mode, tier):
    byday = defaultdict(list)
    for e in oos:
        if filt(e):
            byday[e["d"]].append(e)
    pnl = 0.0
    trades = 0
    for day, es in sorted(byday.items()):
        ws = []
        for e in es:
            w = BUDGET / len(es)
            if tier:
                conf = abs(e["v5_skew"]) * (0.5 + (e.get("skew_persist3") or 0))
                w = BUDGET * conf
            ws.append((w, exit_ret(e, mode)))
        # cap total gross at BUDGET
        tot = sum(w for w, _ in ws)
        if tot > BUDGET:
            ws = [(w * BUDGET / tot, r) for w, r in ws]
        for w, r in ws:
            pnl += w * r
            trades += 1
    nav = 100 * (1 + pnl)
    return {"nav": round(nav, 2), "ret_pct": round(nav - 100, 2), "trades": trades}


def main():
    oos = load_oos()
    out = {"generated_at": datetime.now(B.timezone(timedelta(hours=8))).isoformat(timespec="seconds"),
           "oos_events": len(oos), "oos_window": [oos[0]["d"], oos[-1]["d"]],
           "budget_per_day": BUDGET, "cost_rt": COST,
           "strategies": {
               "v5_all_fixed": run(oos, lambda e: True, "fixed", False),
               "v6a_persist_fixed": run(oos, PERSIST, "fixed", False),
               "v6b_persist_atr": run(oos, PERSIST, "atr", False),
               "v6c_persist_atr_tier": run(oos, PERSIST, "atr", True),
           }}
    s = out["strategies"]
    out["best"] = max(s, key=lambda k: s[k]["ret_pct"])
    out["v6_beats_v5"] = all(s[k]["ret_pct"] > s["v5_all_fixed"]["ret_pct"]
                             for k in ("v6a_persist_fixed", "v6b_persist_atr"))
    print(json.dumps(out, ensure_ascii=False, indent=1))
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
    return 0


if __name__ == "__main__":
    sys.exit(main())
