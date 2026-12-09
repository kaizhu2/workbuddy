"""
v6 FINAL DECISION — use the PRODUCTION paper.py replay rules on purged-OOS
events to decide what to actually ship. The earlier strategy script used a
simplified accounting; production has daily budgets, name/group caps, reverse
closes and max_open. This script removes that ambiguity.

For identical purged-OOS event sets we run paper.replay with:
  A: v5 policy (no persist filter, fixed stops)
  B: persist filter only
  C: ATR stops only
  D: persist + ATR (full v6)
and compare NAV / win / PF / max-DD exactly as the live book computes them.

Read-only: writes scripts/v6_decision.json.
"""
import copy
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import paper as P  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))


def load_oos():
    d = json.load(open(os.path.join(HERE, "v6_events.json"), encoding="utf-8"))
    evs = [e for e in d["events"] if e.get("r10") is not None and len(e.get("path") or []) >= 16]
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


def as_paper_event(e):
    """Map a v6 event to the minimal shape paper.replay needs."""
    return {"d": e["d"], "code": e["code"], "name": e["name"], "dir": e["dir"],
            "score": e["score"], "rvol": e["rvol"], "path": e["path"],
            "skew_persist3": e.get("skew_persist3"), "atr_pct": e.get("atr_pct")}


def run(evs, calib, overrides):
    saved = copy.deepcopy(P.POLICY)
    P.POLICY.update(overrides)
    try:
        res = P.replay(evs, calib)
        st = res["stats"]
        nav = res["nav"]
        return {"nav": nav[-1]["nav"] if nav else 100.0,
                "trades": st.get("trades", 0), "win": st.get("win"),
                "pf": st.get("pf"), "max_dd": st.get("max_dd")}
    finally:
        P.POLICY.clear()
        P.POLICY.update(saved)


def main():
    evs = load_oos()
    calib = json.load(open(os.path.join(HERE, "..", "data", "backtest.json"), encoding="utf-8"))["calibration"]
    evs = [as_paper_event(e) for e in evs]
    out = {"oos_events": len(evs), "window": [evs[0]["d"], evs[-1]["d"]], "variants": {}}
    variants = {
        "A_v5": {"min_persist": 0, "use_atr_stop": False},
        "B_persist_only": {"min_persist": 0.67, "use_atr_stop": False},
        "C_atr_only": {"min_persist": 0, "use_atr_stop": True},
        "D_persist_atr": {"min_persist": 0.67, "use_atr_stop": True},
    }
    for name, ov in variants.items():
        r = run(evs, calib, ov)
        out["variants"][name] = r
        print(f"[decision] {name:16s} nav={r['nav']:7.2f} trades={r['trades']:4d} "
              f"win={r['win']} pf={r['pf']} dd={r['max_dd']}")
    base = out["variants"]["A_v5"]["nav"]
    out["beat_v5"] = {k: v["nav"] > base for k, v in out["variants"].items() if k != "A_v5"}
    best = max(out["variants"], key=lambda k: out["variants"][k]["nav"])
    out["best"] = best
    print("[decision] best =", best, " beat_v5 =", out["beat_v5"])
    with open(os.path.join(HERE, "v6_decision.json"), "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
    return 0


if __name__ == "__main__":
    sys.exit(main())
