"""Paper-trading ledger (多空模拟盘) for the options-flow radar.

The rules are deliberately simple and fully specified so that the ledger can be
reproduced from the anomaly log alone:

direction   the calibrated 10-day excess return of the signal's bucket decides the
            side (positive -> long, negative -> short).  Raw flow is not used as
            the sign directly because in this sample call-heavy flow is followed
            by *under*performance; the calibration already encodes that.
weight      conviction = |edge| * (0.55 + 0.45 * min(rvol, 5) / 5).  The day's
            budget is 24% of starting capital, split evenly between the two
            sides (a one-sided day is capped at 12%), 8% per name, 16% per group.
exit        stop -6%, target +8%, trailing stop 3% once +5% has been seen, time
            stop after 10 trading days, or an opposite signal on a later day.
cost        35 bp round trip on HK, 12 bp on US.

NAV is a fixed-notional attribution book:

    nav = start_nav * (1 + sum(weight_i * return_i))

so re-running a build never double counts a day and a missed build simply fills
forward.  Weights are fractions of the *starting* capital, not of the drifted
NAV -- this is a book of fixed notional lots, which is what the ledger models.
"""
import json
import os
from datetime import datetime, timedelta, timezone

CST = timezone(timedelta(hours=8))

POLICY = {
    "version": 3,
    "name": "反向校准 · 多空模拟盘 v3 (v8 权重35/20/10/35 + 质量门槛 + OOS回放)",
    "budget": 0.24,          # gross opened per day, fraction of starting capital
    "one_side_cap": 0.12,    # a day with signals on one side only
    "name_cap": 0.08,
    "group_cap": 0.16,
    "min_edge": 0.45,        # |calibrated 10-day excess| in % (HK), below this: no trade
    "min_edge_us": 0.25,     # |calibrated 10-day excess| in % (US, after us_shrink)
    "min_score": 6.0,        # core signal score floor (bypassed if oi_driven)
    "shrink": 0.65,          # same shrink the forecast uses
    "us_shrink": 0.55,       # no US history yet -> trust the HK bucket less
    "hold_days": 10,
    "stop": -0.06,
    "target": 0.08,
    "trail_start": 0.05,
    "trail_gap": 0.03,
    "max_open": 24,
    "cost": {"HK": 0.0035, "US": 0.0012},
}

SIDE_CN = {"long": "多", "short": "空"}


# ------------------------------------------------------------------ helpers
def _d(s):
    return datetime.strptime(s, "%Y-%m-%d").date()


def bdays(a, b):
    """Weekday count between two dates (holidays ignored, ~1 day drift max)."""
    if b <= a:
        return 0
    n, d = 0, a
    while d < b:
        d += timedelta(days=1)
        if d.weekday() < 5:
            n += 1
    return n


def edge_of(a, calib):
    """Calibrated 10-day excess return (%) of this signal's bucket."""
    bkt = (a.get("forecast") or {}).get("bucket")
    b = (calib.get("buckets") or {}).get(bkt) or {}
    ex = b.get("excess")
    if ex is None:
        return 0.0
    e = ex * POLICY["shrink"]
    if a.get("market") == "US":
        e *= POLICY["us_shrink"]
    return round(e, 2)


def _conv(edge, rvol):
    rv = min(max(rvol or 1.0, 1.0), 5.0)
    return abs(edge) * (0.55 + 0.45 * rv / 5.0)


def _alloc(items, budget, cap):
    """Split `budget` over `items` by conviction, honouring a per-name cap."""
    tot = sum(i["conv"] for i in items)
    if tot <= 0:
        return
    for i in items:
        i["w"] = budget * i["conv"] / tot
    for _ in range(5):
        over = [i for i in items if i["w"] > cap + 1e-9]
        if not over:
            break
        spare = 0.0
        for i in over:
            spare += i["w"] - cap
            i["w"] = cap
        rest = [i for i in items if i["w"] < cap - 1e-9]
        if not rest:
            break
        t2 = sum(i["conv"] for i in rest)
        if t2 <= 0:
            break
        for i in rest:
            i["w"] += spare * i["conv"] / t2


def plan(items, calib):
    """Turn one session's anomalies into weighted long/short orders."""
    P = POLICY
    orders = []
    for a in items:
        if a.get("kind") not in (None, "stock"):
            continue
        edge = edge_of(a, calib)
        o = {"id": a["id"], "code": a["code"], "name": a["name"],
             "market": a["market"], "group": a.get("group"),
             "px": a.get("price"), "score": a.get("score"), "rvol": a.get("rvol"),
             "flow": (a.get("forecast") or {}).get("flow"),
             "flow_label": (a.get("forecast") or {}).get("flow_label"),
             "edge": edge, "side": "long" if edge > 0 else "short",
             "conv": 0.0, "w": 0.0, "skip": None}
        thr = P.get("min_edge_us", P["min_edge"]) if a.get("market") == "US" else P["min_edge"]
        is_core = (a.get("score") or 0) >= P.get("min_score", 6.0) or bool(a.get("oi_driven"))
        if not is_core:
            o["skip"] = "评分低于核心门槛"
        elif abs(edge) < thr:
            o["skip"] = "边际不足"
        orders.append(o)

    live = [o for o in orders if not o["skip"]]
    for o in live:
        o["conv"] = _conv(o["edge"], o["rvol"])

    longs = [o for o in live if o["side"] == "long"]
    shorts = [o for o in live if o["side"] == "short"]
    if longs and shorts:
        per_side = P["budget"] / 2.0
    else:
        per_side = min(P["budget"] / 2.0, P["one_side_cap"])
    # a name may never take more than half of its own side's budget, otherwise a
    # lone signal on one side would swallow the whole leg
    side_cap = min(P["name_cap"], per_side * 0.5)
    if longs:
        _alloc(longs, per_side, side_cap)
    if shorts:
        _alloc(shorts, per_side, side_cap)

    # per-group cap, applied after the name cap
    for g in {o.get("group") for o in live}:
        grp = [o for o in live if o.get("group") == g]
        gross = sum(o["w"] for o in grp)
        if gross > P["group_cap"] + 1e-9:
            k = P["group_cap"] / gross
            for o in grp:
                o["w"] *= k

    for o in orders:
        o["w"] = round(o["w"], 4)
        o["conv"] = round(o["conv"], 3)
    return orders


def exit_reason(ret, peak, days):
    P = POLICY
    if ret <= P["stop"]:
        return "止损"
    if ret >= P["target"]:
        return "止盈"
    if peak >= P["trail_start"] and peak - ret >= P["trail_gap"]:
        return "移动止盈"
    if days >= P["hold_days"]:
        return "到期"
    return None


def _nav(led):
    base = led.get("start_nav") or 100.0
    pnl = float(led.get("archived_pnl") or 0.0)
    pnl += sum(c["w"] * c["ret"] for c in led["closed"])
    pnl += sum(p["w"] * p["ret"] for p in led["positions"])
    return base * (1.0 + pnl)


def _mark(led, day):
    nav = _nav(led)
    prev = led["nav"][-1]["nav"] if led["nav"] and led["nav"][-1]["d"] != day else (
        led["nav"][-2]["nav"] if len(led["nav"]) > 1 else led.get("start_nav", 100.0))
    pt = {"d": day, "nav": round(nav, 2),
          "ret": round((nav / (led.get("start_nav") or 100.0) - 1) * 100, 2),
          "day": round((nav / prev - 1) * 100, 2) if prev else 0.0,
          "open": len(led["positions"]),
          "long": sum(1 for p in led["positions"] if p["side"] == "long"),
          "short": sum(1 for p in led["positions"] if p["side"] == "short"),
          "gross": round(sum(p["w"] for p in led["positions"]) * 100, 1),
          "net": round(sum(p["w"] * (1 if p["side"] == "long" else -1)
                           for p in led["positions"]) * 100, 1)}
    if led["nav"] and led["nav"][-1]["d"] == day:
        led["nav"][-1] = pt
    else:
        led["nav"].append(pt)
    return pt


# ------------------------------------------------------------------- replay
def _wf_calib(matured, bear_tilt=1.5):
    """Build v8 calibration strictly from matured past events (zero look-ahead)."""
    bull = [e for e in matured if e["dir"] == "bullish" and e.get("r10") is not None]
    bear = [e for e in matured if e["dir"] == "bearish" and e.get("r10") is not None]
    if len(bull) < 10 or len(bear) < 10:
        return None
    mu_b = sum(e["r10"] for e in bull) / len(bull)
    mu_s = sum(e["r10"] for e in bear) / len(bear)
    spr = mu_b - mu_s
    rb = {}
    for b in ("<5.5", "5.5-7", ">=7"):
        rb[f"bullish|{b}"] = {"n": len(bull), "excess": round(spr / 2, 2)}
        rb[f"bearish|{b}"] = {"n": len(bear), "excess": round(-spr / 2 * bear_tilt, 2)}
    return {"buckets": rb}


def replay(events, calib, start_nav=100.0, walk_forward=True):
    """Replay the same rules over the backtest event sample.
    When walk_forward=True (default), recalibrates strictly from matured past
    events (d <= day - 14d) so the curve is genuinely out-of-sample."""
    evs = [e for e in events if e.get("path") and len(e["path"]) >= 16]
    if not evs:
        return {"nav": [], "stats": {}, "trades": 0, "mode": "walk_forward_oos" if walk_forward else "in_sample"}
    evs_sorted = sorted(evs, key=lambda x: x["d"])
    by_day = {}
    for e in evs:
        by_day.setdefault(e["d"], []).append(e)

    first, last = min(by_day), max(by_day)
    cal, d = [], _d(first)
    end = _d(last) + timedelta(days=16)
    while d <= end:
        if d.weekday() < 5:
            cal.append(d.isoformat())
        d += timedelta(days=1)

    led = {"start_nav": start_nav, "positions": [], "closed": [], "nav": []}
    P = POLICY
    for day in cal:
        dd = _d(day)
        # --- mark open positions, apply exits
        still = []
        for p in led["positions"]:
            k = min(bdays(_d(p["open"]), dd), P["hold_days"])
            r = p["path"][5 + k] * (1 if p["side"] == "long" else -1) / 100.0
            p["ret"] = round(r, 4)
            p["peak"] = max(p.get("peak", 0.0), r)
            p["days"] = k
            p["last"] = round(p["entry"] * (1 + r), 3)
            why = exit_reason(r, p["peak"], k)
            if why:
                _close(led, p, day, why)
            else:
                still.append(p)
        led["positions"] = still

        # --- new signals (batched per day to match live step() caps & conviction sizing)
        day_evs = by_day.get(day, [])
        if day_evs:
            ev_by_id = {}
            batch = []
            for e in day_evs:
                eid = "X_" + e["code"]
                ev_by_id[eid] = e
                batch.append({"id": eid, "code": e["code"], "name": e["name"],
                              "market": "HK", "group": "cn", "price": None,
                              "score": e["score"], "rvol": e["rvol"],
                              "oi_driven": bool(e.get("oi_driven")),
                              "forecast": {"bucket": ("bullish" if e["dir"] == "bullish"
                                                      else "bearish") + "|" + (
                                  ">=7" if e["score"] >= 7 else
                                  "5.5-7" if e["score"] >= 5.5 else "<5.5"),
                                  "flow": 1 if e["dir"] == "bullish" else -1,
                                  "flow_label": "看涨" if e["dir"] == "bullish" else "看跌"}})
            if walk_forward:
                cutoff = (dd - timedelta(days=15)).isoformat()
                matured = [x for x in evs_sorted if x["d"] <= cutoff]
                day_calib = _wf_calib(matured)
            else:
                day_calib = calib
            orders = plan(batch, day_calib) if day_calib else []
            for o in orders:
                if o["skip"] or o["w"] <= 0:
                    continue
                e = ev_by_id[o["id"]]
                _reverse(led, o, day)
                if any(p["id"] == o["id"] for p in led["positions"]):
                    continue
                if len(led["positions"]) >= P["max_open"]:
                    continue
                led["positions"].append({
                    "id": o["id"], "code": o["code"], "name": o["name"], "market": "HK",
                    "group": o["group"], "side": o["side"], "w": o["w"],
                    "entry": round(e["path"][5] + 100, 3), "open": day, "last": 100.0,
                    "ret": 0.0, "peak": 0.0, "days": 0, "edge": o["edge"],
                    "score": o["score"], "rvol": o["rvol"], "path": e["path"],
                })
        _mark(led, day)

    # drop the flat tail after the last position closed
    while len(led["nav"]) > 2 and led["nav"][-1]["open"] == 0 and led["nav"][-2]["open"] == 0:
        led["nav"].pop()
    st = _stats(led)
    nav = led["nav"]
    peak, mdd = nav[0]["nav"] if nav else 100.0, 0.0
    for p in nav:
        peak = max(peak, p["nav"])
        mdd = min(mdd, p["nav"] / peak - 1)
    st["max_dd"] = round(mdd * 100, 2)
    return {"nav": nav, "stats": st, "trades": st.get("trades", 0), "mode": "walk_forward_oos" if walk_forward else "in_sample"}


def _close(led, p, day, why):
    cost = POLICY["cost"].get(p["market"], 0.002)
    p["ret"] = round(p["ret"] - cost, 4)
    p["exit"] = day
    p["why"] = why
    led["closed"].append({k: p.get(k) for k in
                          ("id", "code", "name", "market", "group", "side", "w", "entry",
                           "open", "last", "ret", "peak", "days", "edge", "score", "rvol",
                           "exit", "why")})
    if len(led["closed"]) > 400:
        dropped = led["closed"][:-400]
        led["archived_pnl"] = round(float(led.get("archived_pnl") or 0.0) + sum(c["w"] * c["ret"] for c in dropped), 6)
        del led["closed"][:-400]


def _reverse(led, o, day):
    for p in list(led["positions"]):
        if p["id"] == o["id"] and p["side"] != o["side"]:
            led["positions"].remove(p)
            _close(led, p, day, "反向")


def _stats(led):
    c = led["closed"]
    if not c:
        return {"trades": 0}
    wins = [x for x in c if x["ret"] > 0]
    losses = [x for x in c if x["ret"] <= 0]
    gp = sum(x["w"] * x["ret"] for x in wins)
    gl = -sum(x["w"] * x["ret"] for x in losses)
    return {
        "trades": len(c),
        "win": round(len(wins) / len(c), 3),
        "avg": round(sum(x["ret"] for x in c) / len(c) * 100, 2),
        "avg_win": round(sum(x["ret"] for x in wins) / len(wins) * 100, 2) if wins else 0.0,
        "avg_loss": round(sum(x["ret"] for x in losses) / len(losses) * 100, 2) if losses else 0.0,
        "pf": round(gp / gl, 2) if gl > 0 else None,
        "days": round(sum(x["days"] for x in c) / len(c), 1),
        "long_pnl": round(sum(x["w"] * x["ret"] for x in c if x["side"] == "long") * 100, 2),
        "short_pnl": round(sum(x["w"] * x["ret"] for x in c if x["side"] == "short") * 100, 2),
        "long_n": sum(1 for x in c if x["side"] == "long"),
        "short_n": sum(1 for x in c if x["side"] == "short"),
    }


# --------------------------------------------------------------------- live
def load(path):
    try:
        with open(path, encoding="utf-8") as f:
            led = json.load(f)
        for k in ("positions", "closed", "nav", "signals"):
            led.setdefault(k, [])
        led.setdefault("start_nav", 100.0)
        return led
    except Exception:                                             # noqa: BLE001
        return None


def save(path, led):
    with open(path, "w", encoding="utf-8") as f:
        json.dump(led, f, ensure_ascii=False, separators=(",", ":"))


def step(led, anomalies, chains, day, calib):
    """Advance the ledger to `day`.  Idempotent: re-running the same day only
    re-marks, never opens a second copy of the same trade."""
    P = POLICY
    dd = _d(day)
    orders = plan(anomalies, calib)
    by_id = {o["id"]: o for o in orders}

    # 1. mark to market on the latest close
    for p in led["positions"]:
        px = (chains.get(p["id"]) or {}).get("price") or p.get("last") or p["entry"]
        sgn = 1 if p["side"] == "long" else -1
        p["last"] = round(px, 3)
        p["ret"] = round((px / p["entry"] - 1) * sgn, 4)
        p["peak"] = round(max(p.get("peak", 0.0), p["ret"]), 4)
        p["days"] = bdays(_d(p["open"]), dd)

    # 2. opposite signal on a name already held -> close it first
    for p in list(led["positions"]):
        o = by_id.get(p["id"])
        if o and not o["skip"] and o["side"] != p["side"]:
            led["positions"].remove(p)
            _close(led, p, day, "反向")

    # 3. exits
    still = []
    for p in led["positions"]:
        why = exit_reason(p["ret"], p["peak"], p["days"])
        if why:
            _close(led, p, day, why)
        else:
            still.append(p)
    led["positions"] = still

    # 4. opens (once per day).  A name that was opened in the last two sessions is
    # skipped, which also stops stale data (HK and US sessions rarely land on the
    # same date) from booking the same signal twice.
    last = led.setdefault("last", {})
    opened = {p["open"] for p in led["positions"]} | {c["open"] for c in led["closed"][-40:]}
    if day not in opened:
        for o in orders:
            if o["skip"] or o["w"] <= 0:
                continue
            if any(p["id"] == o["id"] for p in led["positions"]):
                continue
            if o["id"] in last and bdays(_d(last[o["id"]]), dd) < 2:
                continue
            if len(led["positions"]) >= P["max_open"]:
                break
            led["positions"].append({
                "id": o["id"], "code": o["code"], "name": o["name"], "market": o["market"],
                "group": o["group"], "side": o["side"], "w": o["w"],
                "entry": o["px"], "open": day, "last": o["px"], "ret": 0.0, "peak": 0.0,
                "days": 0, "edge": o["edge"], "score": o["score"], "rvol": o["rvol"],
                "flow": o["flow"], "flow_label": o["flow_label"],
            })
            last[o["id"]] = day

    # 5. signal log (one row per name per day)
    led["signals"] = [s for s in led["signals"] if s["d"] != day]
    for o in orders:
        led["signals"].append({"d": day, "code": o["code"], "name": o["name"],
                               "market": o["market"], "group": o["group"],
                               "side": o["side"], "edge": o["edge"], "w": o["w"],
                               "skip": o["skip"], "score": o["score"]})
    led["signals"].sort(key=lambda s: (s["d"], -abs(s["edge"])))
    if len(led["signals"]) > 600:
        led["signals"] = led["signals"][-600:]

    # 6. one NAV point per day
    pt = _mark(led, day)
    led["updated"] = datetime.now(CST).isoformat(timespec="seconds")
    led["policy"] = {k: v for k, v in P.items()}
    st = _stats(led)
    nav = led["nav"]
    peak, mdd = nav[0]["nav"], 0.0
    for x in nav:
        peak = max(peak, x["nav"])
        mdd = min(mdd, x["nav"] / peak - 1)
    st["max_dd"] = round(mdd * 100, 2)
    led["stats"] = st
    led["today"] = pt
    return led
