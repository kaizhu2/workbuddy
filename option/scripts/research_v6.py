"""
v6 research — ONE HKEX replay, all features persisted to disk.

The point of this script is to pay the ~8-minute archive-download cost exactly
once. Every candidate session is scored with the v5 baseline AND a rich set of
v6 direction features computed purely from that session's own chain plus its
own trailing history (no look-ahead). The result is written to
scripts/v6_events.json, which research_v6_eval.py reads to run ALL experiments
offline (purged walk-forward, bootstrap, ablations, state/trailing/tiering).

v6 direction features (all knowable at the close of the signal day):
  * v5 skew            whole-chain fresh-OI skew (current production signal)
  * skew_otm           fresh-OI skew restricted to OTM 3-20% strikes
  * skew_atm           fresh-OI skew within +/-3% of spot
  * skew_near / far    fresh-OI skew for <=30d / >30d expiries
  * skew_quality       fresh-OI skew weighted by build efficiency |DOI|/volume
  * oi_concentration   HHI of |DOI| across contracts (few big bets vs diffuse)
  * skew_persist3      sign agreement of today's skew with the prior 3 sessions
  * skew_delta5        today's skew minus the 5-session mean (turning point)
  * chase              sign(dir) * sign(pre5): +1 = chasing an already-run move
  * mkt_state          HSI 20-day momentum bucket (bull/neutral/bear)
  * mkt_vol            HSI 20-day realised vol bucket (high/low)
  * atr_pct            stock 14-day ATR / close (for ATR-based stops)

Read-only: never touches production data.
"""
import json
import math
import os
import sys
from datetime import datetime, timedelta

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build as B  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = B.DATA
OUT = os.path.join(HERE, "v6_events.json")
STEP = 1          # consecutive sessions needed for persistence / turning point
HORIZONS = (1, 3, 5, 10)
PRE = 5
LOOKBACK_DAYS = 300


# ------------------------------------------------------------- skew helpers
def _fresh_skew(rows, spot=None, zone=None, max_dte=None, min_dte=None,
                asof=None, weight=None):
    """fresh-OI call/put skew, optionally filtered by moneyness zone / DTE and
    weighted by a per-contract build-efficiency factor.

    zone = None | 'otm' | 'atm'.  'otm' keeps OTM 3-20% contracts; 'atm' keeps
    |K/S-1| <= 3%.  weight='eff' multiplies each |DOI| by |DOI|/max(vol,1).
    Returns (skew, total_fresh) or (None, 0) when insufficient.
    """
    c_add = p_add = 0.0
    for r in rows:
        doi = int(r.get("doi", 0) or 0)
        if doi <= 0:
            continue
        if asof and max_dte is not None:
            dd = (datetime.strptime(r["exp"], "%Y-%m-%d").date() - asof).days
            if dd > max_dte or dd < (min_dte or 0):
                continue
        if zone and spot:
            m = r["strike"] / spot
            itm = (spot > r["strike"]) if r["cp"] == "C" else (spot < r["strike"])
            if zone == "otm":
                if itm or not (0.80 <= m <= 0.97 or 1.03 <= m <= 1.20):
                    continue
            elif zone == "atm":
                if abs(m - 1) > 0.03:
                    continue
        w = doi
        if weight == "eff":
            w = doi * (abs(doi) / max(int(r.get("vol", 0) or 0), 1))
        if r["cp"] == "C":
            c_add += w
        else:
            p_add += w
    fresh = c_add + p_add
    if fresh < 400:
        return None, 0
    return (c_add - p_add) / fresh, fresh


def _concentration(rows):
    """HHI of |DOI| across contracts; high = concentrated in a few bets."""
    vals = [abs(int(r.get("doi", 0) or 0)) for r in rows]
    tot = sum(vals)
    if tot <= 0:
        return None
    return round(sum((v / tot) ** 2 for v in vals), 4)


def _atr_pct(bars, idx, n=14):
    """ATR(n)/close using bars up to (not after) idx."""
    if idx < n:
        return None
    trs = []
    for i in range(idx - n + 1, idx + 1):
        h, l, pc = bars[i]["h"], bars[i]["l"], bars[i - 1]["c"]
        trs.append(max(h - l, abs(h - pc), abs(l - pc)))
    atr = sum(trs) / n
    c = bars[idx]["c"]
    return round(atr / c, 4) if c else None


def _mkt_state(hsi, day):
    """Return (momentum bucket, vol bucket) from HSI bars up to day."""
    idx = None
    for i in range(len(hsi) - 1, -1, -1):
        if hsi[i]["d"] <= day:
            idx = i
            break
    if idx is None or idx < 21:
        return None, None
    mom = hsi[idx]["c"] / hsi[idx - 20]["c"] - 1
    rets = [hsi[i]["c"] / hsi[i - 1]["c"] - 1 for i in range(idx - 19, idx + 1)]
    mu = sum(rets) / len(rets)
    vol = (sum((x - mu) ** 2 for x in rets) / len(rets)) ** 0.5
    state = "bull" if mom > 0.02 else "bear" if mom < -0.02 else "neutral"
    vstate = "high" if vol > 0.016 else "low"
    return state, vstate


def _sign(x):
    return 1 if x > 0 else -1 if x < 0 else 0


def event_features(rows, spot, mult, asof, hist):
    """All v6 direction features for one candidate session.

    `hist` is the list of (date, skew) for THIS code strictly before asof.
    """
    v5, _fresh = _fresh_skew(rows, spot)
    v5 = v5 if v5 is not None else 0.0
    otm, _ = _fresh_skew(rows, spot, zone="otm")
    atm, _ = _fresh_skew(rows, spot, zone="atm")
    near, _ = _fresh_skew(rows, spot, max_dte=30, min_dte=3, asof=asof)
    far, _ = _fresh_skew(rows, spot, min_dte=31, asof=asof)
    qual, _ = _fresh_skew(rows, spot, weight="eff")
    conc = _concentration(rows)

    persist, delta5 = None, None
    if hist:
        recent = [s for d, s in hist[-3:]]
        if len(recent) >= 2:
            persist = sum(1 for s in recent if _sign(s) == _sign(v5)) / len(recent)
        last5 = [s for d, s in hist[-5:]]
        if last5:
            delta5 = round(v5 - sum(last5) / len(last5), 4)
    return {
        "v5_skew": round(v5, 4),
        "skew_otm": round(otm, 4) if otm is not None else None,
        "skew_atm": round(atm, 4) if atm is not None else None,
        "skew_near": round(near, 4) if near is not None else None,
        "skew_far": round(far, 4) if far is not None else None,
        "skew_quality": round(qual, 4) if qual is not None else None,
        "oi_concentration": conc,
        "skew_persist3": persist,
        "skew_delta5": delta5,
    }


def collect():
    uni = json.load(open(os.path.join(DATA, "universe.json"), encoding="utf-8"))["items"]
    hk = {x["code"]: x for x in uni if x["market"] == "HK" and x.get("kind") != "index"}
    bars = {}
    for code in hk:
        h = B.hk_history("hk" + code)
        if len(h) > 60:
            bars[code] = h
    hsi = B.hk_history("hkHSI")
    B.log("[v6] history loaded:", len(bars), "hsi bars:", len(hsi))

    d = datetime.now(B.timezone(timedelta(hours=8))).date()
    dates = []
    for _ in range(LOOKBACK_DAYS):
        if d.weekday() < 5:
            dates.append(d)
        d -= timedelta(days=1)
    dates = sorted(dates[::STEP])

    skew_hist = {}     # code -> [(date, v5_skew)]
    recs = []
    vh = {"hk": {}, "us": {}}
    scanned = 0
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
            oi_n = B.oi_signal(oi, bv)
            oidrv = bool(oi_n >= 0.45 and oi["fresh"] >= 4000)
            hits = B.detect_anomalies(c["rows"], spot, mult, "HK", dd, bv, oi=oi, use_oi=True)
            strong = [h for h in hits if h["score"] >= 2.0][:12]
            qual_ok = len(strong) >= 1 if oidrv else (len(strong) >= 2 and (len(strong) >= 3 or rvol >= 3.5))
            # compute v5 skew and update history for EVERY class (even non-candidates)
            base_skew = oi.get("skew", 0.0) or 0.0
            skew_hist.setdefault(sehk, []).append((day, base_skew))
            if len(skew_hist[sehk]) > 30:
                skew_hist[sehk] = skew_hist[sehk][-30:]
            if not qual_ok:
                continue
            tot = sum(r["vol"] * r["last"] * mult for r in c["rows"])
            usd = tot / B.FX_HKD
            vol_ok = oidrv or rvol >= 1.8 or (usd >= 2.5e7 and rvol >= 1.2)
            floor = 0.0 if oidrv else 8e5
            if not (vol_ok and tot >= floor):
                continue
            hb = bars[sehk]
            idx = None
            for i in range(len(hb) - 1, -1, -1):
                if hb[i]["d"] <= day:
                    idx = i
                    break
            if idx is None or idx < PRE or idx + 10 >= len(hb):
                continue
            base = hb[idx]["c"]
            if not base:
                continue
            feats = event_features(c["rows"], spot, mult, dd, skew_hist.get(sehk, [])[:-1])
            # direction per v5 convention: flow>0 -> bearish (contrarian)
            direction = "bearish" if base_skew > 0 else "bullish"
            pre5 = round((base / hb[idx - PRE]["c"] - 1) * 100, 2)
            chase = _sign(1 if direction == "bullish" else -1) * _sign(pre5)
            mstate, vstate = _mkt_state(hsi, day)
            rec = {
                "d": day, "code": sehk, "name": hk[sehk]["name"],
                "dir": direction, "pre5": pre5, "chase": chase,
                "score": round(B.composite_score(hits, tot, "HK", rvol, oi=oi, base_vol=bv), 2),
                "rvol": round(rvol, 2), "oi_n": round(oi_n, 3),
                "oi_driven": oidrv, "fresh": oi["fresh"],
                "inten_n": min(sum(h["score"] for h in strong[:5]) / len(strong[:5]) / 3.2, 1.0) if strong else 0,
                "prem_n": min(math.log10(1 + usd / 1e6) / 2.5, 1.0),
                "mkt_state": mstate, "mkt_vol": vstate,
                "atr_pct": _atr_pct(hb, idx),
                "path": [round((hb[j]["c"] / base - 1) * 100, 2)
                         for j in range(idx - PRE, min(idx + 11, len(hb)))],
            }
            for hz in HORIZONS:
                rec[f"r{hz}"] = round((hb[idx + hz]["c"] / base - 1) * 100, 2)
            rec.update(feats)
            cands.append(rec)
        vh["hk"][day] = snap
        cands.sort(key=lambda x: -(0.25 * x["inten_n"] + 0.16 * min(math.log2(max(x["rvol"], 1)) / 3, 1) +
                                   0.14 * x["prem_n"] + 0.45 * x["oi_n"]))
        recs.extend(cands[:8])
        if scanned % 25 == 0:
            B.log("[v6] scanned", scanned, "dates,", len(recs), "events")

    payload = {"generated_at": datetime.now(B.timezone(timedelta(hours=8))).isoformat(timespec="seconds"),
               "step": STEP, "scanned_dates": scanned, "events": recs,
               "note": ("HKEX 归档单次回放；v5/v6 方向特征仅用当日链与自身历史，无未来函数；"
                        "mkt_state/vol 来自 HSI 截至当日 bars；atr_pct 来自个股截至当日 bars。")}
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, separators=(",", ":"))
    B.log("[v6] wrote", OUT, "events:", len(recs), "scanned:", scanned)
    return 0


if __name__ == "__main__":
    sys.exit(collect())
