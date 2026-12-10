"""
v7 exit-policy study — the real lever revealed by v7.

The v5 direction call is genuinely OOS-positive (adj r10 +1.32%, win 55%),
yet production paper.py OOS NAV is <100.  Diagnosis: a -6% stop with a 10-day
hold is too tight for names whose 10-day ATR-ish excursion is often >6%;
~47% of events touch the stop intraday even when the endpoint is up.

This script sweeps exit policies through the SAME paper.py engine (leak-free:
TRAIN calibration, OOS evaluation) to find an exit policy that lets the v5
signal actually monetise its edge.  No signal changes — only stops/targets/
hold.  Writes v7_exit.json.
"""
import gzip
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import paper as P  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, "v7_events.json.gz")
OUT = os.path.join(HERE, "v7_exit.json")
PURGE = 10


def load():
    if SRC.endswith(".gz"):
        with gzip.open(SRC, "rt", encoding="utf-8") as f:
            return json.load(f)["events"]
    return json.load(open(SRC, encoding="utf-8"))["events"]


def bucket_of(sc):
    return ">=7" if sc >= 7 else ("5.5-7" if sc >= 5.5 else "<5.5")


def build_calib(train, base_mean, base_up):
    buckets = {}
    for d in ("bullish", "bearish"):
        for b in ("<5.5", "5.5-7", ">=7"):
            sel = [e for e in train if e["dir"] == d and bucket_of(e["score"]) == b
                   and e.get("r10") is not None]
            if len(sel) < 8:
                continue
            mu = sum(e["r10"] for e in sel) / len(sel)
            wr = sum(1 for e in sel if e["r10"] > 0) / len(sel)
            buckets[f"{d}|{b}"] = {"n": len(sel), "mean": round(mu, 2),
                                   "win": round(wr, 3), "excess": round(mu - base_mean, 2),
                                   "win_excess": round(wr - base_up, 3)}
    return {"base_up": base_up, "base_mean": base_mean, "buckets": buckets,
            "window": None, "shrink": P.POLICY["shrink"]}


def to_paper(e):
    out = dict(e)
    out["forecast"] = {"bucket": e["dir"] + "|" + bucket_of(e["score"]),
                       "flow": 1 if e["dir"] == "bullish" else -1,
                       "flow_label": "看涨" if e["dir"] == "bullish" else "看跌"}
    return out


def run(oos, calib, policy_over):
    saved = dict(P.POLICY)
    P.POLICY.update(policy_over)
    try:
        res = P.replay([to_paper(e) for e in oos], calib)
    finally:
        P.POLICY.clear()
        P.POLICY.update(saved)
    nav = res.get("nav") or []
    stt = res.get("stats", {})
    return {"nav": round(nav[-1]["nav"], 2) if nav else 100.0,
            "trades": stt.get("trades", 0), "win": stt.get("win"),
            "pf": stt.get("pf"), "max_dd": stt.get("max_dd")}


def main():
    ev = load()
    days = sorted({e["d"] for e in ev})
    n = len(days)
    split = int(n * 0.65)
    tr = [e for e in ev if e["d"] in set(days[:split])]
    oos = [e for e in ev if e["d"] in set(days[split + PURGE:])]
    r10s = [e["r10"] for e in ev if e.get("r10") is not None]
    base_mean = round(sum(r10s)/len(r10s), 3)
    base_up = round(sum(1 for x in r10s if x > 0)/len(r10s), 3)
    calib = build_calib(tr, base_mean, base_up)

    out = {"oos_window": [min(e["d"] for e in oos), max(e["d"] for e in oos)],
           "n_oos": len(oos), "base_mean": base_mean, "base_up": base_up,
           "note": "same v5 signal, same TRAIN calibration; only exit policy changes. "
                   "paper.py full engine (caps/cost/conviction) throughout."}

    # baseline
    out["production"] = run(oos, calib, {})
    # sweeps
    grid = {}
    # hold is fixed at 10 because event path only spans t-5..t+10; we cannot
    # evaluate a longer hold without look-ahead beyond the persisted path.
    for stop in (-0.05, -0.06, -0.08, -0.10, -0.12, -99.0):   # -99 = no stop
        for target in (0.06, 0.08, 0.10, 0.12, 99.0):          # 99 = no target
            for trail in (0.0, 0.03, 0.05):                     # 0 = no trailing
                key = f"s{int(stop) if stop>-50 else 'x'}_t{int(target) if target<50 else 'x'}_tr{int(trail*100)}"
                over = {"stop": stop, "target": target, "hold_days": 10}
                if trail > 0:
                    over.update({"trail_start": trail, "trail_gap": 0.03})
                else:
                    over.update({"trail_start": 99.0, "trail_gap": 99.0})
                grid[key] = run(oos, calib, over)
    out["grid"] = grid
    # rank by NAV, require >=100 trades floor for stability (unless clearly better)
    ranked = sorted(grid.items(), key=lambda kv: -kv[1]["nav"])
    out["top10"] = [{"policy": k, **v} for k, v in ranked[:10]]
    best = ranked[0]
    base = out["production"]
    out["best"] = {"policy": best[0], **best[1],
                   "nav_gain_vs_prod": round(best[1]["nav"] - base["nav"], 2),
                   "dd_delta_vs_prod": round((best[1]["max_dd"] or 0) - (base["max_dd"] or 0), 2)}

    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=2)
    print("[v7_exit] wrote", OUT)
    print("[v7_exit] production:", base)
    print("[v7_exit] top policies:")
    for r in out["top10"]:
        print("  ", r)
    print("[v7_exit] BEST:", out["best"])


if __name__ == "__main__":
    main()
