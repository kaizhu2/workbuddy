"""
v6 OFFLINE evaluation — reads scripts/v6_events.json (produced once by
research_v6.py) and runs ALL five requested experiments without re-fetching
anything. Pure computation, deterministic, fast.

Experiments
-----------
1. Purged walk-forward + bootstrap CI on the v5 baseline signal.
2. Chase filter + OTM/ATM zone skews (drop signals chasing an already-run move).
3. Quality-weighted skew + multi-day persistence (upgrade the scalar signal).
4. Market-state conditional calibration + ATR-based stops (execution layer).
5. Skew turning point (delta5) + conviction-tiered sizing (execution layer).

Every signal produces a long/short spread: mean(r10 | predicted bullish) -
mean(r10 | predicted bearish). Positive = the signal works. We compare OOS
(out-of-sample, time-ordered) numbers, never in-sample, for decisions.

Read-only: writes scripts/v6_eval.json only.
"""
import json
import math
import os
import random
import sys
from datetime import datetime, timedelta, timezone

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build as B  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
EVENTS = os.path.join(HERE, "v6_events.json")
OUT = os.path.join(HERE, "v6_eval.json")
PURGE_DAYS = 10


def load():
    d = json.load(open(EVENTS, encoding="utf-8"))
    evs = [e for e in d["events"] if e.get("r10") is not None]
    evs.sort(key=lambda x: x["d"])
    return d, evs


# ------------------------------------------------------------- core metrics
def pred_dir(flow):
    """flow>0 (call-heavy OI) -> predicted bearish (contrarian v5)."""
    return "bearish" if flow > 0 else "bullish"


def spread(rows, key, filt=None, min_abs=0.0):
    """long/short r10 spread for a signal stored in r[key]."""
    picks = []
    for e in rows:
        v = e.get(key)
        if v is None:
            continue
        if filt and not filt(e):
            continue
        if abs(v) < min_abs:
            continue
        d = pred_dir(v)
        picks.append((d, e["r10"]))
    bull = [x for d, x in picks if d == "bullish"]
    bear = [x for d, x in picks if d == "bearish"]
    mb = sum(bull) / len(bull) if bull else 0.0
    ms = sum(bear) / len(bear) if bear else 0.0
    return {"n": len(picks), "bull_n": len(bull), "bear_n": len(bear),
            "bull_r10": round(mb, 2), "bear_r10": round(ms, 2),
            "spread": round(mb - ms, 2)}


def bootstrap_ci(vals_bull, vals_bear, n=2000, seed=42):
    """CI of (mean bull - mean bear) via paired bootstrap resampling."""
    rnd = random.Random(seed)
    if len(vals_bull) < 5 or len(vals_bear) < 5:
        return None
    diffs = []
    for _ in range(n):
        b = sum(rnd.choice(vals_bull) for _ in vals_bull) / len(vals_bull)
        s = sum(rnd.choice(vals_bear) for _ in vals_bear) / len(vals_bear)
        diffs.append(b - s)
    diffs.sort()
    return {"mean": round(sum(diffs) / n, 2),
            "lo": round(diffs[int(n * 0.025)], 2),
            "hi": round(diffs[int(n * 0.975)], 2)}


def vals_of(rows, key, filt=None):
    bull, bear = [], []
    for e in rows:
        v = e.get(key)
        if v is None or (filt and not filt(e)):
            continue
        (bull if pred_dir(v) == "bullish" else bear).append(e["r10"])
    return bull, bear


def purged_folds(evs, train_days=60, test_days=30):
    """Time-ordered rolling folds with a PURGE gap between train and test."""
    dates = sorted({e["d"] for e in evs})
    folds = []
    i = 0
    while i + train_days + PURGE_DAYS + test_days <= len(dates):
        tr_end = dates[i + train_days - 1]
        te_start = dates[i + train_days + PURGE_DAYS]
        te_end = dates[min(i + train_days + PURGE_DAYS + test_days - 1, len(dates) - 1)]
        tr = [e for e in evs if dates[i] <= e["d"] <= tr_end]
        te = [e for e in evs if te_start <= e["d"] <= te_end]
        if len(tr) >= 30 and len(te) >= 15:
            folds.append({"train_window": [dates[i], tr_end],
                          "test_window": [te_start, te_end], "train": tr, "test": te})
        i += test_days
    return folds


# ------------------------------------------------------------------ exp 1
def exp1_purged_bootstrap(evs):
    """Is the v5 signal real? Purged WF + bootstrap CI on the full OOS sample."""
    folds = purged_folds(evs)
    per_fold = []
    for f in folds:
        per_fold.append({"train_window": f["train_window"], "test_window": f["test_window"],
                         "train": spread(f["train"], "v5_skew"),
                         "test": spread(f["test"], "v5_skew")})
    # pooled OOS: union of all test folds (each event appears in at most one fold)
    seen, oos = set(), []
    for f in folds:
        for e in f["test"]:
            if id(e) not in seen:
                oos.append(e)
                seen.add(id(e))
    oos_bull, oos_bear = vals_of(oos, "v5_skew")
    ci = bootstrap_ci(oos_bull, oos_bear)
    return {"folds": len(folds), "per_fold": per_fold,
            "oos_pooled": spread(oos, "v5_skew"), "bootstrap_ci": ci,
            "verdict": ("significant positive" if ci and ci["lo"] > 0 else
                        "significant negative" if ci and ci["hi"] < 0 else
                        "not significant (CI spans 0)")}


# ------------------------------------------------------------------ exp 2
def exp2_chase_zone(evs):
    """Chase filter + OTM/ATM zone skews."""
    # time-ordered 70/30 split for a clean OOS read
    split = int(len(evs) * 0.7)
    tr, te = evs[:split], evs[split:]
    out = {"train_n": len(tr), "test_n": len(te)}

    # 2a: chase buckets — is chasing an already-run move toxic?
    out["chase_buckets"] = {}
    for label, filt in (
        ("all", lambda e: True),
        ("chase_plus", lambda e: e.get("chase") == 1),
        ("chase_minus", lambda e: e.get("chase") == -1),
        ("big_chase", lambda e: e.get("chase") == 1 and abs(e.get("pre5", 0)) > 2),
    ):
        out["chase_buckets"][label] = spread(te, "v5_skew", filt)

    # 2b: filter out big chases and see if OOS spread improves
    no_chase = lambda e: not (e.get("chase") == 1 and abs(e.get("pre5", 0)) > 2)
    out["v5_all"] = spread(te, "v5_skew")
    out["v5_no_big_chase"] = spread(te, "v5_skew", no_chase)

    # 2c: zone skews as standalone direction signals
    out["zones"] = {}
    for k in ("v5_skew", "skew_otm", "skew_atm", "skew_near", "skew_far"):
        out["zones"][k] = {"train": spread(tr, k), "test": spread(te, k)}
    return out


# ------------------------------------------------------------------ exp 3
def exp3_quality_persist(evs):
    """Quality-weighted skew + persistence filter."""
    split = int(len(evs) * 0.7)
    tr, te = evs[:split], evs[split:]
    out = {"train_n": len(tr), "test_n": len(te)}

    # 3a: quality-weighted skew as direction signal
    out["quality_signal"] = {"train": spread(tr, "skew_quality"),
                             "test": spread(te, "skew_quality")}

    # 3b: persistence as a CONFIRMATION filter on v5 (high agreement = stronger)
    out["persist_filter"] = {}
    for name, filt in (
        ("all", lambda e: True),
        ("persist>=0.67", lambda e: (e.get("skew_persist3") or 0) >= 0.67),
        ("persist==1", lambda e: (e.get("skew_persist3") or 0) >= 0.99),
        ("persist<0.67", lambda e: (e.get("skew_persist3") or 0) < 0.67),
    ):
        out["persist_filter"][name] = spread(te, "v5_skew", filt)

    # 3c: concentration — are concentrated bets more informative?
    out["concentration"] = {}
    for name, filt in (
        ("low_hhi", lambda e: (e.get("oi_concentration") or 0) < 0.1),
        ("high_hhi", lambda e: (e.get("oi_concentration") or 0) >= 0.1),
    ):
        out["concentration"][name] = spread(te, "v5_skew", filt)
    return out


# ------------------------------------------------------------------ exp 4
def exp4_state_atr(evs):
    """Market-state conditional calibration + ATR-based stops."""
    split = int(len(evs) * 0.7)
    tr, te = evs[:split], evs[split:]
    out = {"train_n": len(tr), "test_n": len(te)}

    # 4a: does signal work differently by market state?
    out["by_mkt_state"] = {}
    for st in ("bull", "neutral", "bear"):
        out["by_mkt_state"][st] = spread(te, "v5_skew", lambda e, s=st: e.get("mkt_state") == s)
    out["by_mkt_vol"] = {}
    for vt in ("low", "high"):
        out["by_mkt_vol"][vt] = spread(te, "v5_skew", lambda e, v=vt: e.get("mkt_vol") == v)

    # 4b: ATR-based stop/target on the actual event path.
    # path is t-5..t+10 (16 points); entry at index 5, forward returns from idx 6.
    def simulated_return(e, stop_k, target_k):
        path = e.get("path") or []
        if len(path) < 16:
            return None
        atr = e.get("atr_pct") or 0.02
        stop = -stop_k * atr * 100      # in percent
        target = target_k * atr * 100
        sgn = 1 if pred_dir(e.get("v5_skew", 0)) == "bullish" else -1
        peak = 0.0
        for i in range(6, len(path)):
            r = path[i] * sgn
            peak = max(peak, r)
            if r <= stop:
                return stop
            if r >= target:
                return target
            if peak >= 0.05 and peak - r >= 0.03:   # trailing as in production
                return r
        return path[15] * sgn

    out["exit_rules"] = {}
    for name, sk, tk in (("fixed_6_8", None, None), ("atr_1.5_2.5", 1.5, 2.5),
                         ("atr_2.0_3.0", 2.0, 3.0)):
        rets = []
        for e in te:
            if sk is None:
                path = e.get("path") or []
                if len(path) < 16:
                    continue
                sgn = 1 if pred_dir(e.get("v5_skew", 0)) == "bullish" else -1
                r = None
                peak = 0.0
                for i in range(6, len(path)):
                    rr = path[i] * sgn
                    peak = max(peak, rr)
                    if rr <= -6: r = -6; break
                    if rr >= 8: r = 8; break
                    if peak >= 5 and peak - rr >= 3: r = rr; break
                if r is None:
                    r = path[15] * sgn
                rets.append(r)
            else:
                x = simulated_return(e, sk, tk)
                if x is not None:
                    rets.append(x)
        out["exit_rules"][name] = {"n": len(rets),
                                   "avg_exit_pct": round(sum(rets) / len(rets), 2) if rets else None}
    return out


# ------------------------------------------------------------------ exp 5
def exp5_turning_tiered(evs):
    """Skew turning point (delta5) + conviction-tiered sizing."""
    split = int(len(evs) * 0.7)
    tr, te = evs[:split], evs[split:]
    out = {"train_n": len(tr), "test_n": len(te)}

    # 5a: delta5 as direction signal and as a filter on v5
    out["delta5_signal"] = {"train": spread(tr, "skew_delta5"),
                            "test": spread(te, "skew_delta5")}
    out["delta5_filter"] = {
        "agree": spread(te, "v5_skew",
                        lambda e: e.get("skew_delta5") is not None and
                        _same_sign(e["v5_skew"], e["skew_delta5"])),
        "disagree": spread(te, "v5_skew",
                           lambda e: e.get("skew_delta5") is not None and
                           not _same_sign(e["v5_skew"], e["skew_delta5"])),
    }

    # 5b: conviction tiers — weight r10 by |skew| and |delta5|, compare to flat
    def weighted_mean(rows, weight_fn):
        num = den = 0.0
        for e in rows:
            v = e.get("v5_skew")
            if v is None:
                continue
            w = weight_fn(e)
            sgn = 1 if pred_dir(v) == "bullish" else -1
            num += w * sgn * e["r10"]
            den += w
        return round(num / den, 2) if den else None

    out["tiered"] = {
        "flat_allsignals": weighted_mean(te, lambda e: 1.0),
        "by_abs_skew": weighted_mean(te, lambda e: abs(e.get("v5_skew", 0))),
        "by_abs_skew_and_delta": weighted_mean(
            te, lambda e: abs(e.get("v5_skew", 0)) *
            (1 + min(abs(e.get("skew_delta5") or 0), 0.5))),
        "by_persist_and_abs": weighted_mean(
            te, lambda e: abs(e.get("v5_skew", 0)) *
            (0.5 + (e.get("skew_persist3") or 0))),
    }
    return out


def _same_sign(a, b):
    return (a > 0 and b > 0) or (a < 0 and b < 0)


def main():
    meta, evs = load()
    print(f"[v6-eval] events={len(evs)} dates={min(e['d'] for e in evs)}..{max(e['d'] for e in evs)}")
    out = {"generated_at": datetime.now(B.timezone(timedelta(hours=8))).isoformat(timespec="seconds"),
           "source_events": len(evs), "source_window": [evs[0]["d"], evs[-1]["d"]],
           "purge_days": PURGE_DAYS}
    out["exp1_purged_bootstrap"] = exp1_purged_bootstrap(evs)
    print("[v6-eval] exp1 done:", out["exp1_purged_bootstrap"]["verdict"])
    out["exp2_chase_zone"] = exp2_chase_zone(evs)
    print("[v6-eval] exp2 done")
    out["exp3_quality_persist"] = exp3_quality_persist(evs)
    print("[v6-eval] exp3 done")
    out["exp4_state_atr"] = exp4_state_atr(evs)
    print("[v6-eval] exp4 done")
    out["exp5_turning_tiered"] = exp5_turning_tiered(evs)
    print("[v6-eval] exp5 done")
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
    print("[v6-eval] wrote", OUT)
    return 0


if __name__ == "__main__":
    sys.exit(main())
