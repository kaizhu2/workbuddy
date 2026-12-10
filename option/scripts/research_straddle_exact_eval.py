"""
Offline evaluation of EXACT straddle replay (same-expiry same-strike call/put
both adding OI). Reads straddle_exact_events.json.gz; no network.

01928 anchor (2026-12-09): exp 2027-03-30, K=10.5, call +12000 / put +12000,
balance 1.00, near-ATM (K/S 1.028), chain skew -0.015 — a textbook symmetric
cross-strike straddle build.

Answers: how often in OTHER stocks, and forward price action (direction win
rate, mean/abs return, volatility amplification) with a same-day matched
control. Writes straddle_exact_eval.json.
"""
import gzip
import json
import os
import statistics as st
from collections import defaultdict

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, "straddle_exact_events.json.gz")
if not os.path.exists(SRC):
    SRC = os.path.join(HERE, "straddle_exact_events.json")
OUT = os.path.join(HERE, "straddle_exact_eval.json")


def load():
    if SRC.endswith(".gz"):
        with gzip.open(SRC, "rt", encoding="utf-8") as f:
            return json.load(f)["events"]
    return json.load(open(SRC, encoding="utf-8"))["events"]


def pct(x):
    return None if x is None else round(x, 2)


def summarize(rows, label):
    n = len(rows)
    o = {"label": label, "n": n}
    if not n:
        return o
    o["codes"] = len({r["code"] for r in rows})
    o["dates"] = len({r["d"] for r in rows})
    for h in (1, 5, 10, 20):
        v = [r[f"r{h}"] for r in rows if r.get(f"r{h}") is not None]
        if v:
            o[f"r{h}_mean"] = pct(st.mean(v))
            o[f"r{h}_win"] = pct(100*sum(1 for x in v if x > 0)/len(v))
            o[f"r{h}_abs"] = pct(st.mean(abs(x) for x in v))
    a = [r["vol_amp"] for r in rows if r.get("vol_amp")]
    if a:
        o["vol_amp_mean"] = pct(st.mean(a))
        o["vol_amp_up"] = pct(100*sum(1 for x in a if x > 1)/len(a))
    return o


def matched(ev, qual):
    byday = defaultdict(lambda: {"s": [], "n": []})
    for r in ev:
        (byday[r["d"]]["s"] if qual(r) else byday[r["d"]]["n"]).append(r)
    diffs = {h: [] for h in (1, 5, 10, 20)}
    absd = {h: [] for h in (5, 10)}
    vad = []
    pd = 0
    for day, g in byday.items():
        if not g["s"] or not g["n"]:
            continue
        pd += 1
        for h in (1, 5, 10, 20):
            a = [r[f"r{h}"] for r in g["s"] if r.get(f"r{h}") is not None]
            b = [r[f"r{h}"] for r in g["n"] if r.get(f"r{h}") is not None]
            if a and b:
                diffs[h].append(st.mean(a)-st.mean(b))
        for h in (5, 10):
            a = [abs(r[f"r{h}"]) for r in g["s"] if r.get(f"r{h}") is not None]
            b = [abs(r[f"r{h}"]) for r in g["n"] if r.get(f"r{h}") is not None]
            if a and b:
                absd[h].append(st.mean(a)-st.mean(b))
        a = [r["vol_amp"] for r in g["s"] if r.get("vol_amp")]
        b = [r["vol_amp"] for r in g["n"] if r.get("vol_amp")]
        if a and b:
            vad.append(st.mean(a)-st.mean(b))
    o = {"paired_days": pd}
    for h in (1, 5, 10, 20):
        o[f"r{h}_excess"] = pct(st.mean(diffs[h])) if diffs[h] else None
        o[f"r{h}_excess_pos"] = pct(100*sum(1 for x in diffs[h] if x > 0)/len(diffs[h])) if diffs[h] else None
    for h in (5, 10):
        o[f"r{h}_abs_excess"] = pct(st.mean(absd[h])) if absd[h] else None
    o["vol_amp_excess"] = pct(st.mean(vad)) if vad else None
    return o


def main():
    ev = load()
    out = {"total_stock_days_with_pair": len(ev)}
    out["baseline"] = summarize(ev, "所有存在配对跨式的股票-日")

    # 01928 signature: balance 1.0, leg 12000, K/S 1.028, chain skew -0.015
    # primary: symmetric (bal>=0.9) + material legs (>=500) + near ATM
    BAL, LEG, KS = 0.90, 500, 0.12
    def qual(r):
        return r["balance"] >= BAL and r["leg"] >= LEG and abs(r["k_over_s"]-1) <= KS
    hits = [r for r in ev if qual(r)]
    others = [r for r in hits if r["code"] != "01928"]
    out["definition"] = {"balance>=": BAL, "leg>=": LEG, "|K/S-1|<=": KS}
    out["symmetric_all"] = summarize(hits, "对称配对跨式(全部)")
    out["symmetric_others"] = summarize(others, "对称配对跨式(其他股票)")
    out["matched_others"] = matched(ev, lambda r: qual(r) and r["code"] != "01928")

    # sensitivity
    sens = []
    for bal in (0.7, 0.9, 1.0):
        for leg in (200, 500, 1000, 5000, 10000):
            h = [r for r in ev if r["balance"] >= bal and r["leg"] >= leg and r["code"] != "01928"]
            s = summarize(h, "")
            sens.append({"bal": bal, "leg": leg, "n": s["n"], "codes": s.get("codes", 0),
                         "r10_mean": s.get("r10_mean"), "r10_abs": s.get("r10_abs"),
                         "r10_win": s.get("r10_win"), "vol_amp": s.get("vol_amp_mean")})
    out["sensitivity"] = sens

    # largest symmetric straddles among others (closest analog to 01928's +12000/+12000)
    ex = sorted(others, key=lambda r: -r["leg"])[:20]
    out["examples"] = [{"d": r["d"], "code": r["code"], "name": r["name"],
                        "exp": r["exp"], "strike": r["strike"], "leg": r["leg"],
                        "balance": r["balance"], "k_over_s": r["k_over_s"],
                        "skew": r["skew"], "rvol": r["rvol"],
                        "r5": r.get("r5"), "r10": r.get("r10"), "r20": r.get("r20"),
                        "vol_amp": r.get("vol_amp")} for r in ex]

    # 01928 own history of symmetric pair straddles
    s = [r for r in ev if r["code"] == "01928" and qual(r)]
    out["sands_history"] = {"n": len(s),
        "events": [{"d": r["d"], "spot": r["spot"], "exp": r["exp"], "strike": r["strike"],
                    "leg": r["leg"], "balance": r["balance"],
                    "r5": r.get("r5"), "r10": r.get("r10"), "r20": r.get("r20"),
                    "vol_amp": r.get("vol_amp")} for r in s]}

    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=2)
    print("[eval_exact] wrote", OUT)
    print("[eval_exact] stock-days with pair:", out["total_stock_days_with_pair"])
    print("[eval_exact] symmetric others n:", out["symmetric_others"]["n"],
          "codes:", out["symmetric_others"].get("codes"))
    print("[eval_exact] matched:", out["matched_others"])
    print("[eval_exact] 01928 history n:", out["sands_history"]["n"])


if __name__ == "__main__":
    main()
