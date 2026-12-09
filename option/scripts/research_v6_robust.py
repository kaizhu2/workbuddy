"""
v6 ROBUSTNESS gate — the candidate improvements found in v6_eval.py were
identified on a single 70/30 test split, which can itself overfit. This script
re-tests each candidate under PURGED walk-forward with bootstrap CIs, and
evaluates a combined v6 signal. Only improvements that (a) have CI lower bound
> 0 on pooled OOS and (b) keep a positive spread in >=3 of 4 folds are promoted.

Candidates:
  - base        : v5 skew, all events
  - no_chase    : drop chase=+1 & |pre5|>2
  - persist     : keep skew_persist3>=0.67
  - high_hhi    : keep oi_concentration>=0.1
  - chase_agree : keep chase=-1 (contrarian vs prior move)
  - d5_agree    : keep sign(delta5)==sign(v5_skew)
  - combo       : no_chase AND persist>=0.67   (intersection)
  - combo2      : chase=-1 AND d5_agree

Read-only: writes scripts/v6_robust.json.
"""
import json
import os
import random
import sys
from datetime import datetime, timedelta, timezone

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build as B  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
EVENTS = os.path.join(HERE, "v6_events.json")
OUT = os.path.join(HERE, "v6_robust.json")
PURGE = 10


def load():
    d = json.load(open(EVENTS, encoding="utf-8"))
    evs = [e for e in d["events"] if e.get("r10") is not None and e.get("v5_skew") is not None]
    evs.sort(key=lambda x: x["d"])
    return evs


def pred_dir(flow):
    return "bearish" if flow > 0 else "bullish"


FILTERS = {
    "base": lambda e: True,
    "no_chase": lambda e: not (e.get("chase") == 1 and abs(e.get("pre5", 0)) > 2),
    "persist": lambda e: (e.get("skew_persist3") or 0) >= 0.67,
    "high_hhi": lambda e: (e.get("oi_concentration") or 0) >= 0.1,
    "chase_contrarian": lambda e: e.get("chase") == -1,
    "d5_agree": lambda e: e.get("skew_delta5") is not None and
                          ((e["v5_skew"] > 0) == (e["skew_delta5"] > 0)),
    "combo": lambda e: (not (e.get("chase") == 1 and abs(e.get("pre5", 0)) > 2)) and
                       ((e.get("skew_persist3") or 0) >= 0.67),
    "combo2": lambda e: e.get("chase") == -1 and e.get("skew_delta5") is not None and
                        ((e["v5_skew"] > 0) == (e["skew_delta5"] > 0)),
    "combo3": lambda e: (e.get("oi_concentration") or 0) >= 0.1 and
                        (e.get("chase") == -1),
}


def spread(rows, filt, key="v5_skew"):
    bull, bear = [], []
    for e in rows:
        if not filt(e):
            continue
        v = e.get(key)
        if v is None:
            continue
        (bull if pred_dir(v) == "bullish" else bear).append(e["r10"])
    mb = sum(bull) / len(bull) if bull else 0
    ms = sum(bear) / len(bear) if bear else 0
    return bull, bear, {"n": len(bull) + len(bear), "spread": round(mb - ms, 2),
                        "bull_n": len(bull), "bear_n": len(bear)}


def bootstrap(bull, bear, n=3000, seed=7):
    rnd = random.Random(seed)
    if len(bull) < 8 or len(bear) < 8:
        return None
    diffs = []
    for _ in range(n):
        b = sum(rnd.choice(bull) for _ in bull) / len(bull)
        s = sum(rnd.choice(bear) for _ in bear) / len(bear)
        diffs.append(b - s)
    diffs.sort()
    return {"mean": round(sum(diffs) / n, 2),
            "lo": round(diffs[int(n * 0.025)], 2),
            "hi": round(diffs[int(n * 0.975)], 2),
            "p_pos": round(sum(1 for x in diffs if x > 0) / n, 3)}


def folds(evs, train=60, test=30):
    dates = sorted({e["d"] for e in evs})
    out, i = [], 0
    while i + train + PURGE + test <= len(dates):
        tr_end = dates[i + train - 1]
        te_start = dates[i + train + PURGE]
        te_end = dates[min(i + train + PURGE + test - 1, len(dates) - 1)]
        tr = [e for e in evs if dates[i] <= e["d"] <= tr_end]
        te = [e for e in evs if te_start <= e["d"] <= te_end]
        if len(tr) >= 30 and len(te) >= 10:
            out.append((tr, te, [dates[i], tr_end], [te_start, te_end]))
        i += test
    return out


def main():
    evs = load()
    fds = folds(evs)
    print(f"[robust] events={len(evs)} folds={len(fds)}")
    out = {"generated_at": datetime.now(B.timezone(timedelta(hours=8))).isoformat(timespec="seconds"),
           "events": len(evs), "folds": len(fds), "purge": PURGE, "candidates": {}}
    for name, filt in FILTERS.items():
        per_fold = []
        for tr, te, tw, ew in fds:
            _b, _s, r = spread(te, filt)
            per_fold.append(r["spread"])
        # pooled OOS across folds (dedup by id)
        seen, oos = set(), []
        for _tr, te, _tw, _ew in fds:
            for e in te:
                if id(e) not in seen:
                    oos.append(e); seen.add(id(e))
        bull, bear, r = spread(oos, filt)
        ci = bootstrap(bull, bear)
        pos_folds = sum(1 for x in per_fold if x > 0)
        promoted = bool(ci and ci["lo"] > 0 and pos_folds >= 3)
        out["candidates"][name] = {"oos": r, "per_fold": per_fold,
                                   "positive_folds": pos_folds, "bootstrap": ci,
                                   "promoted": promoted}
        print(f"[robust] {name:16s} oos={r['spread']:+.2f} folds={per_fold} "
              f"CI={ci['lo'] if ci else None}..{ci['hi'] if ci else None} "
              f"PROMOTE={promoted}")
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
    print("[robust] wrote", OUT)
    return 0


if __name__ == "__main__":
    sys.exit(main())
