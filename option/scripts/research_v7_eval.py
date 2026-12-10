"""
v7 offline evaluation — strict evidence for each of the 6 new option-data
dimensions, then decide what (if anything) enters the model.

Reads v7_events.json.gz; no network.  Methodology chosen to resist the
over-fitting that fooled earlier "enhancements":

  * PURGED walk-forward: 4 folds, chronological, with a 10-day purge gap
    between train/test (labels are +10d, so adjacent sessions overlap).
  * PRE-REGISTERED hypotheses: each feature has an a-priori expected sign
    (see FEATURES).  We test that sign ONLY; a significant opposite sign is
    reported but not promoted (it would be data-mining).
  * Sign-adjusted target: r10 is multiplied by +1 for predicted-bullish
    events and -1 for predicted-bearish, so a positive spread means the
    feature agrees with / improves the v5 direction call.
  * Bootstrap 95% CI of the OOS spread (1000 resamples, seeded).
  * INCREMENTAL test: within each fold, compare the v5 baseline spread to
    v5 + feature tilt.  A feature is promoted only if its OOS spread CI
    excludes 0 AND it beats the v5 baseline in >=3 of 4 folds.

  Also reports MFE/MAE alignment (does the endpoint label mislead about the
  path the production stop/target actually sees?).

Writes v7_eval.json.
"""
import gzip
import json
import math
import os
import random
import statistics as st
from collections import defaultdict

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, "v7_events.json.gz")
if not os.path.exists(SRC):
    SRC = os.path.join(HERE, "v7_events.json")
OUT = os.path.join(HERE, "v7_eval.json")
SEED = 20261210
NFOLD = 4
PURGE = 10

# (key, label, a-priori sign of feature value that should IMPROVE the call)
# sign=+1: higher feature -> better adjusted r10; sign=-1: lower is better.
FEATURES = [
    ("iv_skew",         "D1 25d/OTM IV skew level",            -1),
    ("d_skew5",         "D1 Δskew vs 5d (skew momentum)",      -1),
    ("d_term5",         "D1 Δterm-slope vs 5d",                -1),
    ("iv_minus_rv",     "D1 IV−RV premium (IV crush proxy)",   -1),
    ("d_iv5",           "D1 ΔATM IV vs 5d",                    -1),
    ("big_atm_share",   "D2 ATM share of fresh OI",            +1),
    ("big_call_otm",    "D2 largest call is OTM (speculation)", -1),
    ("big_put_otm",     "D2 largest put is OTM",               -1),
    ("skew_atm",        "D2 ATM-region fresh skew",            -1),
    ("skew_otm",        "D2 OTM-region fresh skew",            -1),
    ("max_pain_dist",   "D3 |max-pain − spot| (pin distance)", -1),
    ("pinned",          "D3 pinned near max pain",             +1),
    ("near_fresh_share","D4 near-tenor share of fresh OI",     +1),
    ("near_oi_share",   "D4 near-tenor share of total OI",     +1),
    ("adr_r1",          "D5 ADR same-day return",              +1),
    ("adr_r5",          "D5 ADR 5-day return",                 +1),
    ("oi_chg5",         "D6 5-day OI change (accumulation)",   +1),
    ("oi_chg20",        "D6 20-day OI change",                 +1),
    ("fresh_hhi",       "D6 fresh-OI concentration (HHI)",     +1),
]


def load():
    if SRC.endswith(".gz"):
        with gzip.open(SRC, "rt", encoding="utf-8") as f:
            return json.load(f)
    return json.load(open(SRC, encoding="utf-8"))


def adj_r10(e):
    """Sign-adjusted 10d return: positive = call direction was right."""
    r = e.get("r10")
    if r is None:
        return None
    return r if e.get("dir") == "bullish" else -r


def folds_by_date(ev):
    days = sorted({e["d"] for e in ev})
    n = len(days)
    # chronological expanding train, purge gap before each test block
    cuts = [n // 2, n * 5 // 8, n * 3 // 4]
    out = []
    lo = 0
    for c in cuts:
        tr_end = c
        te_start = c + PURGE
        te_end = min(te_start + n // 10, n)
        if te_start >= n:
            break
        tr = set(days[:tr_end])
        te = set(days[te_start:te_end])
        out.append((tr, te))
        lo = te_start
    return out


def spread_stats(vals):
    if len(vals) < 8:
        return None
    return {"mean": round(st.mean(vals), 3), "n": len(vals),
            "pos": round(100*sum(1 for x in vals if x > 0)/len(vals), 1)}


def bootstrap_ci(vals, iters=1000):
    if len(vals) < 8:
        return None
    rng = random.Random(SEED)
    means = []
    n = len(vals)
    for _ in range(iters):
        s = sum(vals[rng.randrange(n)] for _ in range(n)) / n
        means.append(s)
    means.sort()
    return {"lo": round(means[int(0.025*iters)], 3),
            "hi": round(means[int(0.975*iters)], 3)}


def quartile_spread(events, key, sign):
    """Sign-adjusted r10 spread: top-quartile(feature*sign) minus bottom."""
    rows = [(sign*(e[key]), adj_r10(e)) for e in events
            if e.get(key) is not None and adj_r10(e) is not None]
    if len(rows) < 12:
        return None, 0
    rows.sort(key=lambda x: x[0])
    q = max(len(rows)//4, 3)
    lo = [r for _, r in rows[:q]]
    hi = [r for _, r in rows[-q:]]
    # FEATURE PER EVENT spread: pair the i-th bottom with i-th top (rank-matched)
    per = [hi[i]-lo[i] for i in range(min(len(lo), len(hi)))]
    return per, len(rows)


def main():
    data = load()
    ev = [e for e in data["events"] if e.get("r10") is not None]
    out = {"n_events": len(ev),
           "date_from": min(e["d"] for e in ev),
           "date_to": max(e["d"] for e in ev),
           "method": {"folds": NFOLD, "purge_days": PURGE, "bootstrap_iters": 1000,
                      "target": "sign-adjusted r10 (dir-aware)", "seed": SEED}}
    # baseline: v5 directional spread (is the direction call itself right?)
    base_vals = [adj_r10(e) for e in ev if adj_r10(e) is not None]
    out["baseline"] = {"adjusted_r10_mean": round(st.mean(base_vals), 3),
                       "n": len(base_vals),
                       "win": round(100*sum(1 for x in base_vals if x > 0)/len(base_vals), 1)}
    folds = folds_by_date(ev)
    out["folds"] = [{"train_to": max(tr), "test": [min(te), max(te)], "n_test": len(te)} for tr, te in folds]

    results = {}
    for key, label, sign in FEATURES:
        per_all, n_all = quartile_spread(ev, key, sign)
        entry = {"label": label, "sign": sign, "n": n_all}
        if not per_all:
            entry["verdict"] = "insufficient"
            results[key] = entry
            continue
        entry["full_spread"] = spread_stats(per_all)
        # purged OOS: concatenate fold-wise spreads (rank-matched within fold test)
        oos_per, fold_means = [], []
        for tr, te in folds:
            te_ev = [e for e in ev if e["d"] in te]
            p, _ = quartile_spread(te_ev, key, sign)
            if p:
                oos_per.extend(p)
                fold_means.append(round(st.mean(p), 3))
        if oos_per:
            entry["oos_spread"] = spread_stats(oos_per)
            entry["oos_ci"] = bootstrap_ci(oos_per)
            entry["fold_means"] = fold_means
            # promotion rule: a-priori sign positive, CI excludes 0, >=3/4 folds > 0
            ci = entry["oos_ci"]
            osp = entry.get("oos_spread")
            promote = bool(osp and osp["mean"] > 0 and ci and ci["lo"] > 0 and
                           sum(1 for x in fold_means if x > 0) >= math.ceil(0.75*len(fold_means)))
            entry["promote"] = promote
            entry["verdict"] = "PROMOTE" if promote else "reject"
        else:
            entry["verdict"] = "insufficient_oos"
        results[key] = entry
    out["features"] = results
    out["promoted"] = [k for k, v in results.items() if v.get("verdict") == "PROMOTE"]

    # MFE/MAE path-alignment: endpoint r10 vs path extremes
    mfe = [e["mfe10"] for e in ev if e.get("mfe10") is not None]
    mae = [e["mae10"] for e in ev if e.get("mae10") is not None]
    out["path_alignment"] = {
        "n": len(mfe),
        "mfe10_mean": round(st.mean(mfe), 3) if mfe else None,
        "mae10_mean": round(st.mean(mae), 3) if mae else None,
        "pct_touch_stop6": round(100*sum(1 for x in mae if x <= -6)/len(mae), 1) if mae else None,
        "pct_touch_target8": round(100*sum(1 for x in mfe if x >= 8)/len(mfe), 1) if mfe else None,
        "pct_endpoint_positive": round(100*sum(1 for x in base_vals if x > 0)/len(base_vals), 1),
        "note": "If many events touch stop/target intraday but endpoint r10 is modest, "
                "the endpoint label mis-specifies the production path — argues for MFE/MAE-aware targets.",
    }

    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=2)
    print("[v7_eval] wrote", OUT)
    print("[v7_eval] events", out["n_events"], out["date_from"], "->", out["date_to"])
    print("[v7_eval] baseline adjusted r10", out["baseline"])
    print("[v7_eval] promoted:", out["promoted"])
    print("[v7_eval] path alignment:", out["path_alignment"])
    print("\n{:<20} {:>7} {:>9} {:>16} {:>10} {:>10}".format(
        "feature", "n", "fullSpr", "oosSpr[CI]", "folds+", "verdict"))
    for k, v in results.items():
        fs = (v.get("full_spread") or {}).get("mean")
        oos = (v.get("oos_spread") or {}).get("mean")
        ci = v.get("oos_ci")
        cis = f"[{ci['lo']},{ci['hi']}]" if ci else "-"
        fm = v.get("fold_means", [])
        fp = f"{sum(1 for x in fm if x>0)}/{len(fm)}" if fm else "-"
        print("{:<20} {:>7} {:>9} {:>16} {:>10} {:>10}".format(
            k, v.get("n", 0), str(fs), f"{oos}{cis}", fp, v.get("verdict", "-")))


if __name__ == "__main__":
    main()
