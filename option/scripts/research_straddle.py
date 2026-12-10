"""
Straddle/strangle (double-sided near-ATM build) research — ONE HKEX replay.

Question: the ATM straddle build seen on 01928 (Sands China) on 2026-12-08 —
call and put both adding OPEN INTEREST in a narrow strike band around spot on
the same expiry — how often has it happened in OTHER HK stocks historically,
and what happened to the price afterwards?

Design (no look-ahead):
  * Replay the last N HKEX stock-option daily reports (one zip per session).
  * For every mapped stock-day, group chain rows by expiry and compute, inside
    a near-ATM band (|K/S-1| <= BAND) on each expiry:
       c_add = sum(doi>0 for calls), p_add = sum(doi>0 for puts)
       c_vol / p_vol likewise, and the premium of freshly built OI.
  * Pick the "primary straddle expiry" = the expiry maximising min(c_add,p_add)
    (i.e. the most balanced double-sided build). Record its balance, size,
    skew, and the whole-chain PCR/ΔOI.
  * Join with front-adjusted daily bars (hkhist) for forward returns r1/r5/
    r10/r20, win flags, and a volatility-amplification measure (forward 10d
    mean |return| / trailing 20d mean |return|).

We persist ALL stock-days with their straddle features (not just hits) so the
definition/threshold can be tuned offline without re-downloading the archives.

Usage:
  python3.11 research_straddle.py [DAYS] [STEP] [OUT]
Defaults: DAYS=200 STEP=1 OUT=straddle_events.json
Read-only w.r.t. production data (only writes the OUT research file).
"""
import json
import math
import os
import sys
from datetime import datetime, timedelta

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build as B  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
DAYS = int(sys.argv[1]) if len(sys.argv) > 1 else 200
STEP = int(sys.argv[2]) if len(sys.argv) > 2 else 1
OUT = sys.argv[3] if len(sys.argv) > 3 else "straddle_events.json"
OUT = OUT if os.path.isabs(OUT) else os.path.join(HERE, OUT)
BAND = 0.10          # near-ATM band |K/S - 1|
HZ = (1, 5, 10, 20)  # forward horizons in trading days

# daily option-volume history accumulator, used only for the rvol feature
vh = {"hk": {}, "us": {}}


def _fresh_stats(rows, spot, asof):
    """Return the primary straddle-expiry build features for one stock-day."""
    byexp = {}
    for r in rows:
        dte = (datetime.strptime(r["exp"], "%Y-%m-%d").date() - asof).days
        if dte < 0:
            continue
        m = r["strike"] / spot if spot else 0
        if abs(m - 1) > BAND:
            continue
        e = byexp.setdefault(r["exp"], {"dte": dte, "c_add": 0.0, "p_add": 0.0,
                                        "c_vol": 0.0, "p_vol": 0.0, "c_prem": 0.0,
                                        "p_prem": 0.0, "n": 0})
        doi = int(r.get("doi", 0) or 0)
        vol = int(r.get("vol", 0) or 0)
        prem = max(doi, 0) * float(r.get("last", 0) or 0)
        e["n"] += 1
        if r["cp"] == "C":
            e["c_add"] += max(doi, 0)
            e["c_vol"] += vol
            e["c_prem"] += prem
        else:
            e["p_add"] += max(doi, 0)
            e["p_vol"] += vol
            e["p_prem"] += prem
    if not byexp:
        return None
    # primary expiry = most balanced meaningful double-sided build
    def key(e):
        return min(e["c_add"], e["p_add"]) - 0.15 * abs(e["c_add"] - e["p_add"])
    prim = max(byexp.values(), key=key)
    c_add, p_add = prim["c_add"], prim["p_add"]
    tot = c_add + p_add
    if tot <= 0:
        return None
    balance = min(c_add, p_add) / max(c_add, p_add)
    skew = (p_add - c_add) / tot  # >0 put-heavy, <0 call-heavy
    return {
        "strat_dte": prim["dte"],
        "strat_c_add": c_add, "strat_p_add": p_add,
        "strat_balance": round(balance, 4), "strat_skew": round(skew, 4),
        "strat_c_prem": prim["c_prem"], "strat_p_prem": prim["p_prem"],
        "strat_add": tot,
    }


def whole_chain_stats(rows):
    c_add = p_add = c_cut = p_cut = c_vol = p_vol = 0.0
    for r in rows:
        doi = int(r.get("doi", 0) or 0)
        vol = int(r.get("vol", 0) or 0)
        if doi > 0:
            if r["cp"] == "C":
                c_add += doi
            else:
                p_add += doi
        else:
            if r["cp"] == "C":
                c_cut += -doi
            else:
                p_cut += -doi
        if r["cp"] == "C":
            c_vol += vol
        else:
            p_vol += vol
    fresh = c_add + p_add
    skew = (p_add - c_add) / fresh if fresh else 0.0
    pcr_doi = p_add / c_add if c_add else (float("inf") if p_add else 0.0)
    return {
        "c_add": c_add, "p_add": p_add, "c_cut": c_cut, "p_cut": p_cut,
        "fresh": fresh, "skew": round(skew, 4),
        "pcr_doi": round(min(pcr_doi, 99), 4),
        "c_vol": c_vol, "p_vol": p_vol,
    }


def forward(bars, idx):
    base = bars[idx]["c"]
    if not base:
        return None
    out = {}
    for h in HZ:
        j = idx + h
        out[f"r{h}"] = round((bars[j]["c"] / base - 1) * 100, 2) if j < len(bars) else None
    # volatility amplification: forward 10d mean |ret| vs trailing 20d mean |ret|
    def mabs(a, b):
        vals = [abs(bars[j]["c"] / bars[j - 1]["c"] - 1) for j in range(a, b)
                if j > 0 and j < len(bars) and bars[j - 1]["c"]]
        return sum(vals) / len(vals) if vals else None
    pre = mabs(max(idx - 20, 1), idx)
    post = mabs(idx + 1, min(idx + 11, len(bars)))
    out["vol_amp"] = round(post / pre, 3) if pre and post else None
    return out


def collect():
    uni = json.load(open(os.path.join(B.DATA, "universe.json"), encoding="utf-8"))["items"]
    hk = {x["code"]: x for x in uni if x["market"] == "HK" and x.get("kind") != "index"}
    bars = {}
    for code in hk:
        h = B.hk_history("hk" + code)
        if len(h) > 60:
            bars[code] = h
    B.log("[straddle] price histories:", len(bars))

    d = datetime.now(B.timezone(timedelta(hours=8))).date()
    dates = []
    for _ in range(DAYS):
        if d.weekday() < 5:
            dates.append(d)
        d -= timedelta(days=1)
    dates = sorted(dates[::STEP])
    B.log("[straddle] sessions to scan:", len(dates), dates[0], "->", dates[-1])

    recs, scanned = [], 0
    for dd in dates:
        ymd = dd.strftime("%y%m%d")
        lines = B.fetch_hkex_report("dqe", ymd)
        if not lines:
            continue
        classes, summary = B.parse_hkex_stock_options(lines)
        day = dd.strftime("%Y-%m-%d")
        scanned += 1
        snap = {}
        for c in classes:
            info = B.hkex_class_table_cached().get(c["ats"], {})
            sehk = info.get("sehk")
            if not sehk or sehk not in bars or not c["rows"]:
                continue
            spot = c["close"]
            if not spot:
                continue
            sm = summary.get(c["ats"], {})
            tot_oi = sm.get("oi") or sum(r["oi"] for r in c["rows"])
            tot_vol = sm.get("vol") or sum(r["vol"] for r in c["rows"])
            snap[sehk] = tot_vol
            if tot_oi <= 0:
                continue
            hb = bars[sehk]
            idx = None
            for i in range(len(hb) - 1, -1, -1):
                if hb[i]["d"] <= day:
                    idx = i
                    break
            if idx is None or idx < 25 or idx + max(HZ) >= len(hb):
                continue
            base = hb[idx]["c"]
            if not base:
                continue
            fs = _fresh_stats(c["rows"], spot, dd)
            if not fs:
                continue
            ws = whole_chain_stats(c["rows"])
            bv = B.base_volume(vh, "HK", sehk, tot_oi, day)
            rvol = tot_vol / max(bv, 1)
            oi_n = B.oi_signal({"fresh": ws["fresh"], "skew": ws["skew"]}, bv)
            rec = {
                "d": day, "code": sehk, "name": hk[sehk]["name"],
                "spot": round(spot, 4), "tot_vol": tot_vol, "tot_oi": tot_oi,
                "rvol": round(rvol, 3), "oi_n": round(oi_n, 3),
                "pre5": round((base / hb[idx - 5]["c"] - 1) * 100, 2),
                "mom20": round((base / hb[idx - 20]["c"] - 1) * 100, 2),
            }
            rec.update(fs)
            rec.update(ws)
            fw = forward(hb, idx)
            if fw:
                rec.update(fw)
            recs.append(rec)
        vh["hk"][day] = snap
        if scanned % 25 == 0:
            B.log("[straddle] scanned", scanned, "sessions, recs", len(recs))

    out = {
        "generated_at": datetime.now(B.timezone(timedelta(hours=8))).isoformat(),
        "days": DAYS, "step": STEP, "sessions": scanned,
        "band": BAND, "horizons": list(HZ),
        "note": "all mapped HK stock-days with near-ATM straddle-build features + forward returns; no look-ahead",
        "events": recs,
    }
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False)
    # keep a compressed copy for the repo, drop the bulky plain file
    import gzip
    with open(OUT, "rb") as fin, gzip.open(OUT + ".gz", "wb") as fout:
        fout.write(fin.read())
    os.remove(OUT)
    B.log("[straddle] wrote", len(recs), "records to", OUT + ".gz")
    return out


if __name__ == "__main__":
    collect()
