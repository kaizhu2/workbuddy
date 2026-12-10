"""
Offline evaluation of WIDE straddle/strangle replay.

Reads straddle_wide_events.json(.gz); no network. Answers:
  * how often (other HK stocks) is there a same-expiry, near-ATM call+put
    simultaneous OI build, when strikes may differ and legs may be unequal?
  * forward price action with same-day matched control (remove market effect)
  * split by strike_gap: same-strike straddle (gap~0) vs different-strike
    strangle (gap>0) — did relaxing the definition change the conclusion?
  * sensitivity across balance / leg thresholds

Writes straddle_wide_eval.json.
"""
import gzip
import json
import os
import statistics as st
from collections import defaultdict

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, "straddle_wide_events.json.gz")
if not os.path.exists(SRC):
    SRC = os.path.join(HERE, "straddle_wide_events.json")
OUT = os.path.join(HERE, "straddle_wide_eval.json")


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
            o[f"r{h}_win"] = pct(100 * sum(1 for x in v if x > 0) / len(v))
            o[f"r{h}_abs"] = pct(st.mean(abs(x) for x in v))
    a = [r["vol_amp"] for r in rows if r.get("vol_amp")]
    if a:
        o["vol_amp_mean"] = pct(st.mean(a))
        o["vol_amp_up"] = pct(100 * sum(1 for x in a if x > 1) / len(a))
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
                diffs[h].append(st.mean(a) - st.mean(b))
        for h in (5, 10):
            a = [abs(r[f"r{h}"]) for r in g["s"] if r.get(f"r{h}") is not None]
            b = [abs(r[f"r{h}"]) for r in g["n"] if r.get(f"r{h}") is not None]
            if a and b:
                absd[h].append(st.mean(a) - st.mean(b))
        a = [r["vol_amp"] for r in g["s"] if r.get("vol_amp")]
        b = [r["vol_amp"] for r in g["n"] if r.get("vol_amp")]
        if a and b:
            vad.append(st.mean(a) - st.mean(b))
    o = {"paired_days": pd}
    for h in (1, 5, 10, 20):
        o[f"r{h}_excess"] = pct(st.mean(diffs[h])) if diffs[h] else None
        o[f"r{h}_excess_pos"] = pct(100 * sum(1 for x in diffs[h] if x > 0) / len(diffs[h])) if diffs[h] else None
    for h in (5, 10):
        o[f"r{h}_abs_excess"] = pct(st.mean(absd[h])) if absd[h] else None
    o["vol_amp_excess"] = pct(st.mean(vad)) if vad else None
    return o


def main():
    ev = load()
    out = {"total_stock_days_with_pair": len(ev)}
    out["baseline"] = summarize(ev, "所有存在配对(放宽)的股票-日")

    # primary relaxed definition: balance>=0.4, leg>=500, near ATM
    BAL, LEG, KS = 0.40, 500, 0.15
    def qual(r):
        return r["balance"] >= BAL and r["leg"] >= LEG and abs(r["k_over_s"] - 1) <= KS
    hits = [r for r in ev if qual(r)]
    others = [r for r in hits if r["code"] != "01928"]
    out["definition"] = {"balance>=": BAL, "leg>=": LEG, "|K/S-1|<=": KS}
    out["wide_all"] = summarize(hits, "放宽配对跨式/宽跨式(全部)")
    out["wide_others"] = summarize(others, "放宽配对跨式/宽跨式(其他股票)")
    out["matched_others"] = matched(ev, lambda r: qual(r) and r["code"] != "01928")

    # split by strike gap: same-strike straddle vs different-strike strangle
    def gapclass(r):
        g = r.get("strike_gap", 0)
        if g < 0.01:
            return "same_strike"
        if g < 0.05:
            return "near_strike"
        return "wide_strangle"
    gap_out = {}
    for gc in ("same_strike", "near_strike", "wide_strangle"):
        sub = [r for r in others if gapclass(r) == gc]
        gap_out[gc] = {
            "summary": summarize(sub, gc),
            "matched": matched(ev, lambda r: qual(r) and r["code"] != "01928" and gapclass(r) == gc),
        }
    out["by_strike_gap"] = gap_out

    # sensitivity across balance x leg
    sens = []
    for bal in (0.3, 0.5, 0.7, 0.9):
        for leg in (200, 500, 1000, 5000, 10000):
            h = [r for r in ev if r["balance"] >= bal and r["leg"] >= leg and r["code"] != "01928"]
            s = summarize(h, "")
            sens.append({"bal": bal, "leg": leg, "n": s["n"], "codes": s.get("codes", 0),
                         "r10_mean": s.get("r10_mean"), "r10_abs": s.get("r10_abs"),
                         "r10_win": s.get("r10_win"), "vol_amp": s.get("vol_amp_mean")})
    out["sensitivity"] = sens

    # largest relaxed pairs among others (closest analog to 01928's +12000/+12000)
    ex = sorted(others, key=lambda r: -r["leg"])[:20]
    out["examples"] = [{"d": r["d"], "code": r["code"], "name": r["name"],
                        "exp": r["exp"], "c_strike": r["c_strike"], "p_strike": r["p_strike"],
                        "strike_gap": r["strike_gap"], "leg": r["leg"],
                        "c_doi": r["c_doi"], "p_doi": r["p_doi"],
                        "balance": r["balance"], "k_over_s": r["k_over_s"],
                        "skew": r["skew"], "rvol": r["rvol"],
                        "r5": r.get("r5"), "r10": r.get("r10"), "r20": r.get("r20"),
                        "vol_amp": r.get("vol_amp")} for r in ex]

    # 01928 own history under relaxed definition
    s = [r for r in ev if r["code"] == "01928" and qual(r)]
    out["sands_history"] = {"n": len(s),
        "events": [{"d": r["d"], "spot": r["spot"], "exp": r["exp"],
                    "c_strike": r["c_strike"], "p_strike": r["p_strike"],
                    "strike_gap": r["strike_gap"], "leg": r["leg"], "balance": r["balance"],
                    "r5": r.get("r5"), "r10": r.get("r10"), "r20": r.get("r20"),
                    "vol_amp": r.get("vol_amp")} for r in s]}

    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=2)
    print("[eval_wide] wrote", OUT)
    print("[eval_wide] stock-days with pair:", out["total_stock_days_with_pair"])
    print("[eval_wide] wide others n:", out["wide_others"]["n"], "codes:", out["wide_others"].get("codes"))
    print("[eval_wide] matched:", out["matched_others"])
    for gc, g in gap_out.items():
        sm = g["summary"]
        print(f"[eval_wide]   {gc}: n={sm['n']} codes={sm.get('codes')} "
              f"r10_mean={sm.get('r10_mean')} r10_abs={sm.get('r10_abs')} "
              f"excess_r10={g['matched'].get('r10_excess')} excess_abs={g['matched'].get('r10_abs_excess')}")
    print("[eval_wide] 01928 history n:", out["sands_history"]["n"])


if __name__ == "__main__":
    main()
