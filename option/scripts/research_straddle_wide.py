"""
WIDE straddle/strangle research — relaxed version of research_straddle_exact.py.

The 01928 anchor (2026-12-09) is a textbook same-strike symmetric straddle:
expiry 2027-03-30, K=10.5, call +12000 / put +12000 (balance 1.00).

Relaxation requested by the user:
  * call and put STRIKES MAY DIFFER (strangle / wide straddle), as long as both
    are near the spot (|K/S - 1| <= BAND) and share the SAME expiry.
  * the two LEGS (change in OI) MAY DIFFER (balance < 1), as long as both are
    material (leg = min(doi) >= threshold) and point the same way (doi > 0).

For each stock-day and each expiry we take the near-ATM call with the largest
positive doi and the near-ATM put with the largest positive doi, pair them, and
keep the pair with the largest min-leg. Record c_strike/p_strike/strike_gap so
we can split same-strike straddles (gap~0) from different-strike strangles.

Persist ALL stock-days having such a pair so thresholds can be tuned offline.
Writes straddle_wide_events.json(.gz); read-only to production data.

Usage: python3.11 research_straddle_wide.py [DAYS] [STEP]
"""
import gzip
import json
import os
import sys
from collections import defaultdict
from datetime import datetime, timedelta

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build as B  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
DAYS = int(sys.argv[1]) if len(sys.argv) > 1 else 200
STEP = int(sys.argv[2]) if len(sys.argv) > 2 else 1
OUT = os.path.join(HERE, "straddle_wide_events.json")
BAND = 0.15
HZ = (1, 5, 10, 20)
vh = {"hk": {}, "us": {}}


def best_pair(rows, spot, asof):
    """Per expiry: largest-positive-doi near-ATM call paired with largest-positive-doi
    near-ATM put. Strikes may differ; legs may be unequal."""
    byexp = defaultdict(lambda: {"C": [], "P": []})
    for r in rows:
        dte = (datetime.strptime(r["exp"], "%Y-%m-%d").date() - asof).days
        if dte < 0:
            continue
        m = r["strike"] / spot if spot else 0
        if abs(m - 1) > BAND:
            continue
        doi = int(r.get("doi", 0) or 0)
        if doi <= 0:
            continue
        vol = int(r.get("vol", 0) or 0)
        last = float(r.get("last", 0) or 0)
        byexp[r["exp"]][r["cp"]].append((doi, vol, last, r["strike"], dte))
    cands = []
    for exp, cp in byexp.items():
        if not cp["C"] or not cp["P"]:
            continue
        c = max(cp["C"], key=lambda x: x[0])
        p = max(cp["P"], key=lambda x: x[0])
        cdoi, cvol, clast, ck, dte = c
        pdoi, pvol, plast, pk, _ = p
        leg = min(cdoi, pdoi)
        bal = leg / max(cdoi, pdoi)
        gap = abs(ck - pk) / spot if spot else 0.0
        cands.append({
            "exp": exp, "dte": dte,
            "c_strike": ck, "p_strike": pk, "strike": ck,
            "strike_gap": round(gap, 4),
            "c_doi": cdoi, "p_doi": pdoi, "leg": leg,
            "balance": round(bal, 4),
            "c_prem": cdoi * clast, "p_prem": pdoi * plast,
            "k_over_s": round(max(ck, pk) / spot, 4),
            "pair_vol": cvol + pvol,
        })
    if not cands:
        return None
    # largest min-leg; tie-break by more symmetric balance
    return max(cands, key=lambda x: (x["leg"], x["balance"]))


def chain_stats(rows):
    c_add = p_add = 0.0
    for r in rows:
        doi = int(r.get("doi", 0) or 0)
        if doi > 0:
            if r["cp"] == "C":
                c_add += doi
            else:
                p_add += doi
    fresh = c_add + p_add
    return {"fresh": fresh,
            "skew": round((p_add - c_add) / fresh, 4) if fresh else 0.0,
            "pcr_doi": round(p_add / c_add, 3) if c_add else (99.0 if p_add else 0.0)}


def forward(bars, idx):
    base = bars[idx]["c"]
    o = {}
    for h in HZ:
        j = idx + h
        o[f"r{h}"] = round((bars[j]["c"] / base - 1) * 100, 2) if j < len(bars) else None
    def mabs(a, b):
        vals = [abs(bars[j]["c"] / bars[j-1]["c"] - 1) for j in range(a, b)
                if 0 < j < len(bars) and bars[j-1]["c"]]
        return sum(vals) / len(vals) if vals else None
    pre = mabs(max(idx - 20, 1), idx)
    post = mabs(idx + 1, min(idx + 11, len(bars)))
    o["vol_amp"] = round(post / pre, 3) if pre and post else None
    return o


def collect():
    uni = json.load(open(os.path.join(B.DATA, "universe.json"), encoding="utf-8"))["items"]
    hk = {x["code"]: x for x in uni if x["market"] == "HK" and x.get("kind") != "index"}
    bars = {}
    for code in hk:
        h = B.hk_history("hk" + code)
        if len(h) > 60:
            bars[code] = h
    B.log("[straddle_wide] price histories:", len(bars))
    d = datetime.now(B.timezone(timedelta(hours=8))).date()
    dates = []
    for _ in range(DAYS):
        if d.weekday() < 5:
            dates.append(d)
        d -= timedelta(days=1)
    dates = sorted(dates[::STEP])
    B.log("[straddle_wide] sessions:", len(dates), dates[0], "->", dates[-1])

    recs, scanned, withpair = [], 0, 0
    for dd in dates:
        lines = B.fetch_hkex_report("dqe", dd.strftime("%y%m%d"))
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
            bp = best_pair(c["rows"], spot, dd)
            if not bp:
                continue
            withpair += 1
            cs = chain_stats(c["rows"])
            bv = B.base_volume(vh, "HK", sehk, tot_oi, day)
            rec = {"d": day, "code": sehk, "name": hk[sehk]["name"],
                   "spot": round(spot, 4), "tot_vol": tot_vol, "tot_oi": tot_oi,
                   "rvol": round(tot_vol / max(bv, 1), 3),
                   "pre5": round((base / hb[idx-5]["c"] - 1) * 100, 2),
                   "mom20": round((base / hb[idx-20]["c"] - 1) * 100, 2)}
            rec.update(bp)
            rec.update(cs)
            fw = forward(hb, idx)
            if fw:
                rec.update(fw)
            recs.append(rec)
        vh["hk"][day] = snap
        if scanned % 25 == 0:
            B.log("[straddle_wide] scanned", scanned, "recs", len(recs), "withpair", withpair)
    out = {"generated_at": datetime.now(B.timezone(timedelta(hours=8))).isoformat(),
           "days": DAYS, "step": STEP, "sessions": scanned, "band": BAND,
           "horizons": list(HZ),
           "note": "stock-days having >=1 same-expiry near-ATM call&put both positive doi pair (strikes may differ, legs may differ); best pair by min-leg kept",
           "events": recs}
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False)
    with open(OUT, "rb") as fin, gzip.open(OUT + ".gz", "wb") as fout:
        fout.write(fin.read())
    os.remove(OUT)
    B.log("[straddle_wide] wrote", len(recs), "records ->", OUT + ".gz")
    return out


if __name__ == "__main__":
    collect()
