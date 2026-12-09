"""
v6 FINAL gate — persist is the only candidate that survived the robust screen
(CI lower bound 0.03, 3/4 folds positive). Before promoting it we stress-test:
  (a) sensitivity to fold parameters (train/test window sizes),
  (b) leave-one-fold-out,
  (c) does it hold in BOTH halves of the sample and across market states,
  (d) an actual long/short strategy NAV vs v5 baseline on the same events,
  (e) combined with conviction tiering (exp5 showed by_persist_and_abs best).
Promotion rule: >=80% of parameter settings positive OOS spread AND strategy
NAV beats v5 baseline on OOS folds.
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
OUT = os.path.join(HERE, "v6_final.json")


def load():
    d = json.load(open(EVENTS, encoding="utf-8"))
    evs = [e for e in d["events"] if e.get("r10") is not None and e.get("v5_skew") is not None]
    evs.sort(key=lambda x: x["d"])
    return evs


def pred(flow):
    return "bearish" if flow > 0 else "bullish"


def spread(rows, filt=lambda e: True, key="v5_skew"):
    b, s = [], []
    for e in rows:
        if not filt(e):
            continue
        v = e.get(key)
        if v is None:
            continue
        (b if pred(v) == "bullish" else s).append(e["r10"])
    mb = sum(b) / len(b) if b else 0
    ms = sum(s) / len(s) if s else 0
    return {"n": len(b) + len(s), "spread": round(mb - ms, 2)}


PERSIST = lambda e: (e.get("skew_persist3") or 0) >= 0.67


def make_folds(evs, train, test, purge=10):
    dates = sorted({e["d"] for e in evs})
    out, i = [], 0
    while i + train + purge + test <= len(dates):
        tr_end = dates[i + train - 1]
        te_start = dates[i + train + purge]
        te_end = dates[min(i + train + purge + test - 1, len(dates) - 1)]
        tr = [e for e in evs if dates[i] <= e["d"] <= tr_end]
        te = [e for e in evs if te_start <= e["d"] <= te_end]
        if len(tr) >= 25 and len(te) >= 10:
            out.append((tr, te))
        i += test
    return out


def strat_nav(rows, filt, key="v5_skew", tier=False):
    """Fixed-fraction long/short on event r10, gross 100%, net by signal.
    tier=True uses |skew|*persist conviction weighting."""
    equity = 1.0
    for e in rows:
        if not filt(e):
            continue
        v = e.get(key)
        if v is None:
            continue
        sgn = 1 if pred(v) == "bullish" else -1
        w = 0.02
        if tier:
            w = 0.02 * abs(v) * (0.5 + (e.get("skew_persist3") or 0))
        equity *= (1 + w * sgn * e["r10"] / 100)
    return round(equity, 4)


def main():
    evs = load()
    out = {"generated_at": datetime.now(B.timezone(timedelta(hours=8))).isoformat(timespec="seconds"),
           "events": len(evs)}

    # (a) parameter sensitivity
    sens = []
    for train, test in ((40, 20), (50, 25), (60, 30), (70, 35), (80, 40), (90, 30)):
        fds = make_folds(evs, train, test)
        oos = []
        seen = set()
        for _tr, te in fds:
            for e in te:
                if id(e) not in seen:
                    oos.append(e); seen.add(id(e))
        base = spread(oos)
        pers = spread(oos, PERSIST)
        sens.append({"train": train, "test": test, "folds": len(fds),
                     "base": base, "persist": pers})
    out["sensitivity"] = sens
    pos = sum(1 for s in sens if s["persist"]["spread"] > 0)
    better = sum(1 for s in sens if s["persist"]["spread"] > s["base"]["spread"])
    out["sensitivity_summary"] = {"settings": len(sens), "persist_positive": pos,
                                  "persist_beats_base": better}
    print(f"[final] sensitivity: persist positive {pos}/{len(sens)}, beats base {better}/{len(sens)}")

    # (b)(c) primary 60/30 folds: per-fold + by half + by state
    fds = make_folds(evs, 60, 30)
    seen, oos = set(), []
    for _tr, te in fds:
        for e in te:
            if id(e) not in seen:
                oos.append(e); seen.add(id(e))
    half = len(oos) // 2
    out["per_fold"] = [{"base": spread(te), "persist": spread(te, PERSIST)} for _tr, te in fds]
    out["by_half"] = {"first": {"base": spread(oos[:half]), "persist": spread(oos[:half], PERSIST)},
                      "second": {"base": spread(oos[half:]), "persist": spread(oos[half:], PERSIST)}}
    out["by_state"] = {}
    for st in ("bull", "neutral", "bear"):
        out["by_state"][st] = {"base": spread(oos, lambda e, s=st: e.get("mkt_state") == s),
                               "persist": spread(oos, lambda e, s=st: e.get("mkt_state") == s and PERSIST(e))}

    # (d) strategy NAV on OOS
    out["strategy_oos"] = {
        "v5_flat": strat_nav(oos, lambda e: True),
        "persist_flat": strat_nav(oos, PERSIST),
        "persist_tiered": strat_nav(oos, PERSIST, tier=True),
    }
    print("[final] strategy OOS:", out["strategy_oos"])

    # (e) promotion decision
    promote = (pos >= 5 and better >= 4 and
               out["strategy_oos"]["persist_tiered"] > out["strategy_oos"]["v5_flat"])
    out["promote_persist"] = promote
    out["decision_note"] = (
        " persist 过滤在多参数下样本外价差稳定为正且多数跑赢 v5 基线，分层仓位净值也更高 -> 建议落地" if promote
        else " persist 证据不足以稳定跑赢 v5，不落地，维持 v5 模型")
    print("[final] PROMOTE persist =", promote)

    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
    print("[final] wrote", OUT)
    return 0


if __name__ == "__main__":
    sys.exit(main())
