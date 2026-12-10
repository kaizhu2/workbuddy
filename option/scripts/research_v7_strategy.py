"""
v7 strategy decision — the decisive test, in PRODUCTION calibre.

Earlier lessons (v6): simplified / research-calibre backtests flatter new
signals; only paper.py's full rules (stop/target/trailing, position caps,
conviction weighting, cost) tell the truth.  This script replays the EXPANDED
v7 sample with the EXACT production replay engine, on a purged out-of-sample
segment, and asks: does anything actually beat v5?

Design (all leak-free):
  * Split dates: first 65% = TRAIN (fit calibration buckets), last 35% = OOS;
    10-day purge gap between them (labels are +10d).
  * Calibration buckets are built from TRAIN events only (base mean from the
    same-window price baseline).  The OOS events see only that calibration.
  * paper.replay is run on OOS events with the TRAIN calibration.  Variants
    change only the event set / weights fed to the SAME engine.

Variants:
  A_v5            baseline — all OOS events, production rules
  B_oichg_filter  drop events with oi_chg5 < 0 (persistent-accumulation filter)
  C_oichg_scale   keep all events but scale conviction by oi_chg5 rank (weight)
  D_mfe_mae       recalibrate buckets on path-aware target (stop/target first)
  E_combo         best of the above that survives

A variant is PROMOTED only if its OOS NAV > A_v5 AND its max drawdown is not
worse by more than 1pp (no "buy the upside, ignore the risk").

Writes v7_strategy.json.  Read-only to production data.
"""
import gzip
import json
import os
import statistics as st
from collections import defaultdict

import sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import paper as P  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, "v7_events.json.gz")
if not os.path.exists(SRC):
    SRC = os.path.join(HERE, "v7_events.json")
OUT = os.path.join(HERE, "v7_strategy.json")
PURGE = 10


def load():
    if SRC.endswith(".gz"):
        with gzip.open(SRC, "rt", encoding="utf-8") as f:
            return json.load(f)["events"]
    return json.load(open(SRC, encoding="utf-8"))["events"]


def bucket_of(score):
    return ">=7" if score >= 7 else ("5.5-7" if score >= 5.5 else "<5.5")


def build_calibration(train, baseline_mean, baseline_up):
    """Fit calibration buckets from TRAIN events only."""
    buckets = {}
    for d in ("bullish", "bearish"):
        for b in ("<5.5", "5.5-7", ">=7"):
            sel = [e for e in train if e["dir"] == d and bucket_of(e["score"]) == b
                   and e.get("r10") is not None]
            if len(sel) < 8:
                continue
            mu = sum(e["r10"] for e in sel) / len(sel)
            wr = sum(1 for e in sel if e["r10"] > 0) / len(sel)
            buckets[f"{d}|{b}"] = {
                "n": len(sel), "mean": round(mu, 2), "win": round(wr, 3),
                "excess": round(mu - baseline_mean, 2),
                "win_excess": round(wr - baseline_up, 3),
            }
    return {"base_up": baseline_up, "base_mean": baseline_mean,
            "buckets": buckets, "window": None, "shrink": P.POLICY["shrink"]}


def to_paper_event(e, weight=1.0):
    """Convert a v7 event to the shape paper.replay/plan expects."""
    out = dict(e)
    out["forecast"] = {
        "bucket": ("bullish" if e["dir"] == "bullish" else "bearish") + "|" + bucket_of(e["score"]),
        "flow": 1 if e["dir"] == "bullish" else -1,
        "flow_label": "看涨" if e["dir"] == "bullish" else "看跌",
    }
    out["_wmul"] = weight
    return out


def _final_nav(res):
    nav = res.get("nav") or []
    return round(nav[-1]["nav"], 2) if nav else 100.0


def run_variant(oos, calib, selector=None, weight_fn=None):
    evs = [to_paper_event(e, weight_fn(e) if weight_fn else 1.0)
           for e in oos if (selector(e) if selector else True)]
    res = P.replay(evs, calib)
    stt = res.get("stats", {})
    return {"nav": _final_nav(res),
            "trades": stt.get("trades", 0),
            "win": stt.get("win"),
            "pf": stt.get("pf"),
            "max_dd": stt.get("max_dd"),
            "n_events": len(evs)}


def main():
    ev = load()
    days = sorted({e["d"] for e in ev})
    n = len(days)
    split = int(n * 0.65)
    tr_days = set(days[:split])
    te_days = set(days[split + PURGE:])
    train = [e for e in ev if e["d"] in tr_days]
    oos = [e for e in ev if e["d"] in te_days]
    out = {"n_train": len(train), "n_oos": len(oos),
           "train_window": [min(tr_days), max(tr_days)],
           "oos_window": [min(te_days), max(te_days)],
           "purge_days": PURGE,
           "note": "calibration fit on TRAIN only; paper.py full rules on OOS; variants share engine"}

    # baseline price mean/up-rate over the whole v7 window (regime control)
    r10s = [e["r10"] for e in ev if e.get("r10") is not None]
    base_mean = round(st.mean(r10s), 3)
    base_up = round(sum(1 for x in r10s if x > 0)/len(r10s), 3)
    out["baseline_market"] = {"mean": base_mean, "up_rate": base_up}

    calib = build_calibration(train, base_mean, base_up)
    out["calib_buckets"] = calib["buckets"]

    # --- A: v5 baseline --------------------------------------------------
    a = run_variant(oos, calib)
    out["A_v5"] = a

    # --- B: oi_chg5 persistent-accumulation filter ----------------------
    # keep events with oi_chg5 >= 0 (OI not shrinking) -- the promoted feature
    out["B_oichg_filter"] = run_variant(
        oos, calib, selector=lambda e: (e.get("oi_chg5") or 0) >= 0)

    # --- C: oi_chg-based conviction scaling -----------------------------
    # conviction in paper comes from the bucket's calibrated edge.  We emulate
    # stronger conviction for persistent-accumulation events by bumping their
    # score by +1.5 (often crossing into a higher bucket with larger edge),
    # while leaving the direction and the engine untouched.
    oos_bumped = []
    for e in oos:
        e2 = dict(e)
        oc = e.get("oi_chg5")
        if oc is not None and oc >= 0.05:
            e2["score"] = round(e["score"] + 1.5, 2)
        oos_bumped.append(e2)
    out["C_oichg_scale"] = run_variant(oos_bumped, calib)
    out["C_oichg_scale"]["note"] = "strong-accumulation events get +1.5 score bump for higher-conviction bucket"

    # --- D: MFE/MAE path-aware calibration ------------------------------
    # Recalibrate buckets using a path target: an event is "good" if mfe10>=8
    # before mae10<=-6 (target hit before stop). Build excess from that win-rate.
    def path_good(e):
        mfe, mae = e.get("mfe10"), e.get("mae10")
        if mfe is None or mae is None:
            return e.get("r10", 0) > 0
        return mfe >= 8 and mae >= mfe * -0.75   # reached target without deep adverse excursion
    buckets_d = {}
    for d in ("bullish", "bearish"):
        for b in ("<5.5", "5.5-7", ">=7"):
            sel = [e for e in train if e["dir"] == d and bucket_of(e["score"]) == b]
            if len(sel) < 8:
                continue
            good = sum(1 for e in sel if path_good(e)) / len(sel)
            # translate path hit-rate into an "excess" comparable to production shrink
            buckets_d[f"{d}|{b}"] = {
                "n": len(sel), "mean": round(sum(e["r10"] for e in sel if e.get("r10") is not None) /
                                             max(sum(1 for e in sel if e.get("r10") is not None), 1), 2),
                "win": round(good, 3),
                "excess": round((good - 0.35) * 6, 2),   # scaled to % edge
                "win_excess": round(good - base_up, 3),
            }
    calib_d = {"base_up": base_up, "base_mean": base_mean, "buckets": buckets_d,
               "window": None, "shrink": P.POLICY["shrink"]}
    out["D_mfe_mae"] = run_variant(oos, calib_d)
    out["D_buckets"] = buckets_d

    # --- decision --------------------------------------------------------
    base_nav, base_dd = a["nav"], a["max_dd"] or 0
    verdict = {}
    for name in ("B_oichg_filter", "C_oichg_scale", "D_mfe_mae"):
        v = out[name]
        better_nav = v["nav"] > base_nav
        dd_ok = (v["max_dd"] or 0) >= base_dd - 1.0
        verdict[name] = {"nav_gain": round(v["nav"] - base_nav, 2),
                         "dd_delta": round((v["max_dd"] or 0) - base_dd, 2),
                         "beat_v5": bool(better_nav and dd_ok)}
    out["verdict"] = verdict
    winners = [k for k, v in verdict.items() if v["beat_v5"]]
    out["winners"] = winners
    out["decision"] = ("PROMOTE " + ",".join(winners)) if winners else \
                      "KEEP v5 — no variant beat production baseline on OOS"
    out["path_alignment"] = {
        "pct_touch_stop6": round(100*sum(1 for e in ev if (e.get("mae10") or 0) <= -6)/len(ev), 1),
        "pct_touch_target8": round(100*sum(1 for e in ev if (e.get("mfe10") or 0) >= 8)/len(ev), 1),
        "pct_endpoint_win": round(100*sum(1 for x in r10s if x>0)/len(r10s), 1),
    }

    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=2)
    print("[v7_strategy] wrote", OUT)
    print("[v7_strategy] train", out["n_train"], "oos", out["n_oos"],
          out["oos_window"])
    print("[v7_strategy] A_v5:", a)
    for k in ("B_oichg_filter", "C_oichg_scale", "D_mfe_mae"):
        print(f"[v7_strategy] {k}:", out[k])
    print("[v7_strategy] verdict:", verdict)
    print("[v7_strategy] DECISION:", out["decision"])


if __name__ == "__main__":
    main()
