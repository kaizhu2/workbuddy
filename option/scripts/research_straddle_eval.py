"""
Offline evaluation of straddle replay events. No network, no re-download.

Reads straddle_events.json (all mapped HK stock-days with near-ATM double-sided
build features + forward returns) and answers:

  1. How often does the 01928-style ATM straddle build occur in OTHER stocks?
  2. What happened to the price afterwards — direction win-rate, mean return,
     and volatility amplification (the thing a straddle buyer actually bets on)?
  3. Sensitivity across thresholds, and a baseline comparison (all stock-days).

Definition of a "straddle build" event (tunable):
  * strat_balance >= BAL       (both call & put sides actually built)
  * strat_add >= ADD           (enough fresh OI to be a real position)
  * abs(whole-chain skew) <= SKEW   (direction-neutral, not a one-sided bet)
Optional stricter variants layered on top.

Writes scripts/straddle_eval.json (read-only w.r.t. production data).
"""
import gzip
import json
import math
import os
import statistics as st
from collections import defaultdict

HERE = os.path.dirname(os.path.abspath(__file__))
# Prefer the on-disk .gz (raw events are 7.5 MB; kept compressed in the repo),
# fall back to the plain JSON produced by a fresh replay.
SRC = os.path.join(HERE, "straddle_events.json.gz")
if not os.path.exists(SRC):
    SRC = os.path.join(HERE, "straddle_events.json")
OUT = os.path.join(HERE, "straddle_eval.json")


def load():
    if SRC.endswith(".gz"):
        with gzip.open(SRC, "rt", encoding="utf-8") as f:
            return json.load(f)["events"]
    return json.load(open(SRC, encoding="utf-8"))["events"]


def pct(x):
    return None if x is None else round(x, 2)


def summarize(rows, label):
    n = len(rows)
    if not n:
        return {"label": label, "n": 0}
    o = {"label": label, "n": n,
         "codes": len({r["code"] for r in rows}),
         "dates": len({r["d"] for r in rows})}
    for h in (1, 5, 10, 20):
        vals = [r[f"r{h}"] for r in rows if r.get(f"r{h}") is not None]
        if vals:
            o[f"r{h}_mean"] = pct(st.mean(vals))
            o[f"r{h}_med"] = pct(st.median(vals))
            o[f"r{h}_win"] = pct(100 * sum(1 for v in vals if v > 0) / len(vals))
            o[f"r{h}_abs"] = pct(st.mean(abs(v) for v in vals))
    amps = [r["vol_amp"] for r in rows if r.get("vol_amp") is not None]
    if amps:
        o["vol_amp_mean"] = pct(st.mean(amps))
        o["vol_amp_med"] = pct(st.median(amps))
        o["vol_amp_up"] = pct(100 * sum(1 for a in amps if a > 1) / len(amps))
    return o


def is_straddle(r, bal, add, skew):
    return (r["strat_balance"] >= bal and r["strat_add"] >= add
            and abs(r["skew"]) <= skew)


def main():
    ev = load()
    out = {"generated_from": "straddle_events.json", "total_stock_days": len(ev)}

    # baseline = all stock-days
    out["baseline_all"] = summarize(ev, "全样本基线（全部股票-交易日）")

    # 01928 signature (from today's data): bal 0.392, add 277, chain skew 0.064
    # Primary definition: double-sided, meaningful size, direction-neutral.
    BAL, ADD, SKEW = 0.30, 150, 0.30
    hits = [r for r in ev if is_straddle(r, BAL, ADD, SKEW)]
    others = [r for r in hits if r["code"] != "01928"]
    out["definition"] = {"strat_balance>=": BAL, "strat_add>=": ADD,
                         "abs(skew)<=": SKEW}
    out["straddle_all"] = summarize(hits, "straddle形态（全部股票）")
    out["straddle_others"] = summarize(others, "straddle形态（其他股票，排除01928）")

    # threshold sensitivity
    sens = []
    for bal in (0.25, 0.30, 0.40, 0.50):
        for add in (100, 150, 250):
            for skew in (0.20, 0.30, 0.50):
                h = [r for r in ev if is_straddle(r, bal, add, skew) and r["code"] != "01928"]
                s = summarize(h, "")
                sens.append({"bal": bal, "add": add, "skew": skew,
                             "n": s["n"], "codes": s.get("codes", 0),
                             "r5_mean": s.get("r5_mean"), "r5_abs": s.get("r5_abs"),
                             "r10_mean": s.get("r10_mean"), "r10_abs": s.get("r10_abs"),
                             "vol_amp_mean": s.get("vol_amp_mean")})
    out["sensitivity"] = sens

    # same-day matched event study: within each session compare straddle vs
    # non-straddle stock-days, stripping out market-wide drift.
    byday = defaultdict(lambda: {"s": [], "n": []})
    for r in ev:
        (byday[r["d"]]["s"] if is_straddle(r, BAL, ADD, SKEW) else byday[r["d"]]["n"]).append(r)
    diffs = {h: [] for h in (1, 5, 10, 20)}
    absdiff = {h: [] for h in (5, 10)}
    vadiff = []
    paired = 0
    for day, g in byday.items():
        if not g["s"] or not g["n"]:
            continue
        paired += 1
        for h in (1, 5, 10, 20):
            a = [r[f"r{h}"] for r in g["s"] if r.get(f"r{h}") is not None]
            b = [r[f"r{h}"] for r in g["n"] if r.get(f"r{h}") is not None]
            if a and b:
                diffs[h].append(st.mean(a) - st.mean(b))
        for h in (5, 10):
            a = [abs(r[f"r{h}"]) for r in g["s"] if r.get(f"r{h}") is not None]
            b = [abs(r[f"r{h}"]) for r in g["n"] if r.get(f"r{h}") is not None]
            if a and b:
                absdiff[h].append(st.mean(a) - st.mean(b))
        a = [r["vol_amp"] for r in g["s"] if r.get("vol_amp")]
        b = [r["vol_amp"] for r in g["n"] if r.get("vol_amp")]
        if a and b:
            vadiff.append(st.mean(a) - st.mean(b))
    matched = {"label": "同日匹配(straddle−非straddle)", "paired_days": paired}
    for h in (1, 5, 10, 20):
        v = diffs[h]
        matched[f"r{h}_excess"] = pct(st.mean(v))
        matched[f"r{h}_excess_pos"] = pct(100 * sum(1 for x in v if x > 0) / len(v)) if v else None
    for h in (5, 10):
        v = absdiff[h]
        matched[f"r{h}_abs_excess"] = pct(st.mean(v))
        matched[f"r{h}_abs_excess_pos"] = pct(100 * sum(1 for x in v if x > 0) / len(v)) if v else None
    matched["vol_amp_excess"] = pct(st.mean(vadiff))
    matched["vol_amp_excess_pos"] = pct(100 * sum(1 for x in vadiff if x > 0) / len(vadiff)) if vadiff else None
    out["same_day_matched"] = matched

    # distribution of outcomes for the primary definition (others)
    for h in (5, 10):
        vals = sorted(r[f"r{h}"] for r in others if r.get(f"r{h}") is not None)
        if vals:
            def q(p):
                return pct(vals[min(int(p * len(vals)), len(vals) - 1)])
            out[f"r{h}_dist_others"] = {"p05": q(0.05), "p25": q(0.25),
                                        "p50": q(0.50), "p75": q(0.75), "p95": q(0.95)}

    # 01928's own historical straddle occurrences
    s1928 = [r for r in ev if r["code"] == "01928" and is_straddle(r, BAL, ADD, SKEW)]
    out["sands_1928_history"] = {
        "n": len(s1928),
        "events": [{"d": r["d"], "spot": r["spot"], "bal": r["strat_balance"],
                    "add": int(r["strat_add"]), "skew": r["skew"],
                    "r5": r.get("r5"), "r10": r.get("r10"), "r20": r.get("r20"),
                    "vol_amp": r.get("vol_amp")} for r in s1928],
    }

    # top examples among others (largest, most balanced)
    ex = sorted(others, key=lambda r: -(r["strat_add"] * r["strat_balance"]))[:20]
    out["examples"] = [{"d": r["d"], "code": r["code"], "name": r["name"],
                        "bal": r["strat_balance"], "add": int(r["strat_add"]),
                        "skew": r["skew"], "rvol": r["rvol"],
                        "r5": r.get("r5"), "r10": r.get("r10"), "r20": r.get("r20"),
                        "vol_amp": r.get("vol_amp")} for r in ex]

    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=2)
    print("[eval] wrote", OUT)
    print("[eval] baseline n:", out["baseline_all"]["n"])
    print("[eval] straddle others n:", out["straddle_others"]["n"],
          "codes:", out["straddle_others"].get("codes"))
    print("[eval] straddle others r10 abs:", out["straddle_others"].get("r10_abs"),
          "vol_amp:", out["straddle_others"].get("vol_amp_mean"))
    print("[eval] 01928 history n:", out["sands_1928_history"]["n"])


if __name__ == "__main__":
    main()
