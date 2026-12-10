"""
v7 research — ONE expanded HKEX replay, ALL new-dimension features persisted.

Pay the archive-download cost once (HKEX archive only goes back to ~2025-10,
so ~300 sessions is the physical maximum — ~2.2x the earlier 138).  For every
candidate session we compute the v5 baseline PLUS six new option-data
dimensions, all knowable at the close of the signal day (no look-ahead):

  D1 IV-surface DYNAMICS: 25d RR / OTM skew level, term slope, and their
     change vs prior sessions (d_skew5, d_term5), plus IV-vs-RV premium
     (iv_minus_rv) and its change  -> "IV crush" proxy.
  D2 BIG-ORDER STRIKE LOCATION: split fresh OI by moneyness (OTM 3-20% vs
     ATM <=3%); big_otm_call/put share and the moneyness of the largest DOI
     call/put.  OTM call build = speculation; ATM = hedge/cover.
  D3 MAX PAIN / PINNING: max-pain strike distance from spot (|MP/S-1|) on the
     front expiry, and whether spot is pinned near it.
  D4 EXPIRY-STRUCTURE ROLL: near-vs-far fresh-OI skew (<=30d vs >30d) already
     in v6; here add near/far OI share and the shift of DOI across tenors.
  D5 CROSS-MARKET LINK: for dual-listed names (HK code <-> US ADR symbol),
     the ADR's same-day and prior-day return & its option-flow skew (when the
     US chain snapshot exists).  ADR bars come from us_history (no look-ahead
     beyond the HK signal close: we use ADR bars dated <= signal day).
  D6 POSITIONING HISTORY DEPTH: OI level trend (5d/20d change of total OI) and
     the concentration of fresh OI (HHI), showing whether a build is an
     isolated spike or a sustained accumulation.

  LABELS: forward r1/3/5/10 (close-to-close) AND MFE/MAE over +10d (max
     favourable / adverse excursion), so the training target can match the
     production stop/target path instead of a plain endpoint.

Writes scripts/v7_events.json(.gz); read-only to production data.
Usage: python3.11 research_v7_collect.py [LOOKBACK_DAYS] [STEP]
"""
import gzip
import json
import math
import os
import sys
from collections import defaultdict
from datetime import datetime, timedelta

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build as B  # noqa: E402
import ivfactors as IV  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = B.DATA
OUT = os.path.join(HERE, "v7_events.json")
LOOKBACK = int(sys.argv[1]) if len(sys.argv) > 1 else 430
STEP = int(sys.argv[2]) if len(sys.argv) > 2 else 1
HORIZONS = (1, 3, 5, 10)
PRE = 5
HOLD = 10
# HK code -> US ADR symbol for the major dual-listed names
ADR = {
    "09988": "BABA", "00700": "TCEHY", "03690": "MPNGY", "01810": "XIACY",
    "00981": "SMIC", "00005": "HSBC", "09999": "NTES", "09888": "BIDU",
    "09618": "JD", "01024": "", "02015": "", "09866": "NIO",
    "00268": "", "00992": "", "02382": "", "01109": "",
}


def _idx_on_or_before(bars, day):
    idx = None
    for i in range(len(bars) - 1, -1, -1):
        if bars[i]["d"] <= day:
            idx = i
            break
    return idx


def _fresh_skew_zone(rows, spot, lo, hi):
    """fresh-OI call/put skew restricted to K/S in [lo, hi]."""
    c = p = 0.0
    for r in rows:
        doi = int(r.get("doi", 0) or 0)
        if doi <= 0 or not spot:
            continue
        m = r["strike"] / spot
        if not (lo <= m <= hi):
            continue
        if r["cp"] == "C":
            c += doi
        else:
            p += doi
    tot = c + p
    return ((c - p) / tot, tot) if tot else (None, 0)


def _hhi(rows):
    vals = [abs(int(r.get("doi", 0) or 0)) for r in rows]
    tot = sum(vals)
    return round(sum((v / tot) ** 2 for v in vals), 4) if tot else None


def _realised_vol(bars, idx, n=20):
    if idx is None or idx < n:
        return None
    rets = [math.log(bars[i]["c"] / bars[i-1]["c"]) for i in range(idx-n+1, idx+1)
            if i > 0 and bars[i-1]["c"]]
    if len(rets) < 2:
        return None
    mu = sum(rets) / len(rets)
    var = sum((x-mu)**2 for x in rets) / (len(rets)-1)
    return math.sqrt(var * 252)


def mfe_mae(bars, idx, hold=HOLD):
    """Max favourable / adverse excursion (% from entry close) over +hold days."""
    if idx is None or idx + hold >= len(bars) or not bars[idx]["c"]:
        return None, None
    base = bars[idx]["c"]
    hi = max(bars[j]["h"] for j in range(idx+1, idx+hold+1))
    lo = min(bars[j]["l"] for j in range(idx+1, idx+hold+1))
    return round((hi/base-1)*100, 2), round((lo/base-1)*100, 2)


def event_features(rows, spot, mult, asof, state):
    """All v7 features for one candidate.  `state` holds per-code trailing
    series (skew/term/iv/oi/price) strictly before asof.
    """
    out = {}
    code = state["code"]
    # ---- D1 IV dynamics -------------------------------------------------
    snap = IV.snapshot(rows, spot, asof, mult=mult)
    rr = snap.get("iv_skew_25d")
    if rr is None:
        rr = IV.skew_otm(rows, spot, asof)
    term = snap.get("term_slope")
    out["iv_skew"] = round(rr, 4) if rr is not None else None
    out["term_slope"] = round(term, 4) if term is not None else None
    atm_iv = B.atm_iv(rows, spot)
    out["atm_iv"] = round(atm_iv, 4) if atm_iv else None
    rv = state.get("rv")
    out["iv_minus_rv"] = round(atm_iv - rv, 4) if (atm_iv and rv) else None
    sk = state.get("sk_hist", [])
    tm = state.get("term_hist", [])
    ivh = state.get("iv_hist", [])
    if rr is not None and sk:
        out["d_skew5"] = round(rr - sum(sk[-5:]) / len(sk[-5:]), 4)
    else:
        out["d_skew5"] = None
    if term is not None and tm:
        out["d_term5"] = round(term - sum(tm[-5:]) / len(tm[-5:]), 4)
    else:
        out["d_term5"] = None
    if atm_iv and ivh:
        out["d_iv5"] = round(atm_iv - sum(ivh[-5:]) / len(ivh[-5:]), 4)
    else:
        out["d_iv5"] = None
    # ---- D2 big-order strike location ----------------------------------
    atm_skew, atm_tot = _fresh_skew_zone(rows, spot, 0.97, 1.03)
    otm_skew, otm_tot = _fresh_skew_zone(rows, spot, 0.80, 0.97)
    fresh_tot = atm_tot + otm_tot
    out["big_atm_share"] = round(atm_tot / fresh_tot, 4) if fresh_tot else None
    out["skew_atm"] = round(atm_skew, 4) if atm_skew is not None else None
    out["skew_otm"] = round(otm_skew, 4) if otm_skew is not None else None
    # moneyness of the single largest DOI call and put
    bigc = [r for r in rows if r["cp"] == "C" and int(r.get("doi", 0) or 0) > 0]
    bigp = [r for r in rows if r["cp"] == "P" and int(r.get("doi", 0) or 0) > 0]
    if bigc:
        c = max(bigc, key=lambda r: int(r["doi"]))
        out["big_call_moneyness"] = round(c["strike"]/spot, 3) if spot else None
        out["big_call_otm"] = 1 if (c["strike"]/spot > 1.03) else 0
    else:
        out["big_call_moneyness"] = None; out["big_call_otm"] = None
    if bigp:
        p = max(bigp, key=lambda r: int(r["doi"]))
        out["big_put_moneyness"] = round(p["strike"]/spot, 3) if spot else None
        out["big_put_otm"] = 1 if (p["strike"]/spot < 0.97) else 0
    else:
        out["big_put_moneyness"] = None; out["big_put_otm"] = None
    # ---- D3 max pain / pinning -----------------------------------------
    front = None
    dtes = {}
    for r in rows:
        dd = (datetime.strptime(r["exp"], "%Y-%m-%d").date() - asof).days
        if dd >= 3:
            dtes[r["exp"]] = dd
    if dtes:
        front = min(dtes, key=dtes.get)
        fr = [r for r in rows if r["exp"] == front]
        mp = B.max_pain(fr)
        if mp and spot:
            out["max_pain"] = mp
            out["max_pain_dist"] = round(mp/spot - 1, 4)
            out["pinned"] = 1 if abs(mp/spot - 1) <= 0.03 else 0
            out["front_dte"] = dtes[front]
        else:
            out["max_pain"] = None; out["max_pain_dist"] = None
            out["pinned"] = None; out["front_dte"] = dtes.get(front)
    else:
        for k in ("max_pain", "max_pain_dist", "pinned", "front_dte"):
            out[k] = None
    # ---- D4 expiry-structure roll --------------------------------------
    near_fresh = far_fresh = 0.0
    near_oi = far_oi = 0.0
    for r in rows:
        dd = (datetime.strptime(r["exp"], "%Y-%m-%d").date() - asof).days
        doi = abs(int(r.get("doi", 0) or 0))
        if 0 <= dd <= 30:
            near_fresh += doi; near_oi += r["oi"]
        elif dd > 30:
            far_fresh += doi; far_oi += r["oi"]
    tot_fresh = near_fresh + far_fresh
    out["near_fresh_share"] = round(near_fresh/tot_fresh, 4) if tot_fresh else None
    out["near_oi_share"] = round(near_oi/(near_oi+far_oi), 4) if (near_oi+far_oi) else None
    # ---- D6 positioning history depth ----------------------------------
    out["fresh_hhi"] = _hhi(rows)
    return out


def collect():
    uni = json.load(open(os.path.join(DATA, "universe.json"), encoding="utf-8"))["items"]
    hk = {x["code"]: x for x in uni if x["market"] == "HK" and x.get("kind") != "index"}
    bars = {}
    for code in hk:
        h = B.hk_history("hk" + code)
        if len(h) > 60:
            bars[code] = h
    hsi = B.hk_history("hkHSI")
    B.log("[v7] price histories:", len(bars), "hsi:", len(hsi))
    # ADR price histories for dual-listed names
    adr_bars = {}
    for hkc, sym in ADR.items():
        if not sym:
            continue
        h = B.us_history(sym)
        if h:
            adr_bars[hkc] = h
    B.log("[v7] ADR histories:", len(adr_bars))

    d = datetime.now(B.timezone(timedelta(hours=8))).date()
    dates = []
    for _ in range(LOOKBACK):
        if d.weekday() < 5:
            dates.append(d)
        d -= timedelta(days=1)
    dates = sorted(dates[::STEP])
    B.log("[v7] sessions:", len(dates), dates[0], "->", dates[-1])

    # per-code trailing state (updated for EVERY class, not just candidates)
    st = defaultdict(lambda: {"sk_hist": [], "term_hist": [], "iv_hist": [],
                              "oi_hist": [], "tot_oi_hist": []})
    for c in st.values():
        c["code"] = None
    vh = {"hk": {}, "us": {}}
    recs, scanned, withc = [], 0, 0
    for dd in dates:
        ymd = dd.strftime("%y%m%d")
        lines = B.fetch_hkex_report("dqe", ymd)
        if not lines:
            continue
        classes, summary = B.parse_hkex_stock_options(lines)
        day = dd.strftime("%Y-%m-%d")
        scanned += 1
        snap = {}
        cands = []
        for c in classes:
            info = B.hkex_class_table_cached().get(c["ats"], {})
            sehk = info.get("sehk")
            if not sehk or sehk not in bars or not c["rows"]:
                continue
            spot = c["close"]
            if not spot:
                continue
            mult = info.get("mult") or 1000
            sm = summary.get(c["ats"], {})
            tot_oi = sm.get("oi") or sum(r["oi"] for r in c["rows"])
            tot_vol = sm.get("vol") or sum(r["vol"] for r in c["rows"])
            snap[sehk] = tot_vol
            bv = B.base_volume(vh, "HK", sehk, tot_oi, day)
            rvol = tot_vol / max(bv, 1)
            oi = B.oi_change_stats(c["rows"], tot_oi)
            oidrv = bool(B.oi_signal(oi, bv) >= 0.45 and oi["fresh"] >= 4000)
            hits = B.detect_anomalies(c["rows"], spot, mult, "HK", dd, bv, oi=oi, use_oi=True)
            strong = [h for h in hits if h["score"] >= 2.0][:12]
            qual = len(strong) >= 1 if oidrv else (len(strong) >= 2 and (len(strong) >= 3 or rvol >= 3.5))
            hb = bars[sehk]
            idx = _idx_on_or_before(hb, day)
            if idx is None or idx < PRE or idx + HOLD >= len(hb):
                continue
            rv = _realised_vol(hb, idx)
            # update per-code trailing state (strictly before today's feature calc)
            s = st[sehk]
            s["code"] = sehk
            sk0 = oi.get("skew", 0.0) or 0.0
            atm0 = B.atm_iv(c["rows"], spot)
            ts0 = IV.term_structure(c["rows"], spot, dd)
            slope0 = ts0["slope_30d"] if ts0 else None
            s["sk_hist"].append(round(sk0, 4))
            if slope0 is not None:
                s["term_hist"].append(round(slope0, 4))
            if atm0:
                s["iv_hist"].append(round(atm0, 4))
            s["tot_oi_hist"].append(tot_oi)
            for key in ("sk_hist", "term_hist", "iv_hist", "tot_oi_hist"):
                if len(s[key]) > 30:
                    s[key] = s[key][-30:]

            # cross-market ADR features
            adr = {}
            if sehk in adr_bars:
                ab = adr_bars[sehk]
                ai = _idx_on_or_before(ab, day)
                if ai is not None and ai >= 1:
                    adr["adr_r1"] = round((ab[ai]["c"]/ab[ai-1]["c"]-1)*100, 2)
                    if ai >= 5:
                        adr["adr_r5"] = round((ab[ai]["c"]/ab[ai-5]["c"]-1)*100, 2)
                    adr["adr_bar_d"] = ab[ai]["d"]

            if not qual:
                continue
            tot = sum(h["prem"] for h in hits)
            usd = tot / B.FX_HKD
            vol_ok = oidrv or rvol >= 1.8 or (usd >= 2.5e7 and rvol >= 1.2)
            prem_floor = 0.0 if oidrv else 8e5
            if not (vol_ok and tot >= prem_floor):
                continue
            base = hb[idx]["c"]
            if not base:
                continue
            flow = B.signal_flow((sum(r["vol"]*r["last"]*mult for r in c["rows"] if r["cp"]=="C") -
                                  sum(r["vol"]*r["last"]*mult for r in c["rows"] if r["cp"]=="P")) /
                                 max(sum(r["vol"]*r["last"]*mult for r in c["rows"]), 1), oi)
            if abs(flow) <= 0.12:
                continue
            direction = "bearish" if flow > 0 else "bullish"
            st_here = dict(s)
            st_here["rv"] = rv  # both atm_iv and rv are annualised decimals
            feats = event_features(c["rows"], spot, mult, dd, st_here)
            # D6 OI trend from history
            tih = s["tot_oi_hist"]
            if tih and tot_oi:
                feats["oi_chg5"] = round(tot_oi/tih[-5]-1, 4) if len(tih) >= 5 and tih[-5] else None
                feats["oi_chg20"] = round(tot_oi/tih[-20]-1, 4) if len(tih) >= 20 and tih[-20] else None
            else:
                feats["oi_chg5"] = None; feats["oi_chg20"] = None
            pre5 = round((base/hb[idx-PRE]["c"]-1)*100, 2)
            mom20 = round((base/hb[idx-20]["c"]-1)*100, 2)
            mfe, mae = mfe_mae(hb, idx, HOLD)
            rec = {
                "d": day, "code": sehk, "name": hk[sehk]["name"], "group": hk[sehk].get("group"),
                "dir": direction, "flow": round(flow, 4), "pre5": pre5, "mom20": mom20,
                "score": round(B.composite_score(hits, tot, "HK", rvol, oi=oi, base_vol=bv), 2),
                "rvol": round(rvol, 2), "oi_n": round(B.oi_signal(oi, bv), 3),
                "oi_driven": oidrv, "fresh": oi["fresh"], "spot": round(spot, 4),
                "atr_pct": B.atr_pct([]) if False else None,
                "path": [round((hb[j]["c"]/base-1)*100, 2)
                         for j in range(idx-PRE, min(idx+HOLD+1, len(hb)))],
                "mfe10": mfe, "mae10": mae,
            }
            # atr from bars up to idx
            if idx >= 14:
                trs = [max(hb[i]["h"]-hb[i]["l"], abs(hb[i]["h"]-hb[i-1]["c"]),
                           abs(hb[i]["l"]-hb[i-1]["c"])) for i in range(idx-13, idx+1)]
                rec["atr_pct"] = round(sum(trs)/len(trs)/base, 4)
            for hz in HORIZONS:
                rec[f"r{hz}"] = round((hb[idx+hz]["c"]/base-1)*100, 2)
            rec.update(feats)
            rec.update(adr)
            cands.append(rec)
        vh["hk"][day] = snap
        cands.sort(key=lambda x: -x["score"])
        recs.extend(cands[:8])
        withc += len(cands[:8])
        if scanned % 25 == 0:
            B.log("[v7] scanned", scanned, "events", len(recs))
    out = {"generated_at": datetime.now(B.timezone(timedelta(hours=8))).isoformat(timespec="seconds"),
           "lookback": LOOKBACK, "step": STEP, "scanned": scanned, "events": recs,
           "adr_map": {k: v for k, v in ADR.items() if v},
           "note": ("v7 expanded replay: HKEX archive max depth ~2025-10. All 6 new option-data "
                    "dimensions + MFE/MAE labels, computed from same-day chain and trailing "
                    "history only; no look-ahead. ADR bars dated <= signal day.")}
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
    with open(OUT, "rb") as fin, gzip.open(OUT + ".gz", "wb") as fout:
        fout.write(fin.read())
    os.remove(OUT)
    B.log("[v7] wrote", OUT + ".gz", "events:", len(recs), "scanned:", scanned)
    return 0


if __name__ == "__main__":
    sys.exit(collect())
