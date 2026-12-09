"""
IV surface / skew / term-structure / put-call ratio / dealer-gamma factors.

Pure functions shared by build.py (live snapshot), backtest.py and research.py
(historical replay).  Every function takes the *dict* row format used inside
the pipeline -- caller converts the packed chain arrays back with ``unpack``::

    {"exp": "2026-12-30", "strike": 100.0, "cp": "C"|"P",
     "last": float, "vol": int, "oi": int, "doi": int, "iv": float}

Design notes
------------
* **25-delta risk reversal** is computed on the nearest eligible expiry
  (>= 3 DTE) with both a call and a put near +/-25 delta.  ``rr = iv_put25 -
  iv_call25``; positive means puts are richer (bearish skew).  Delta comes
  from Black-Scholes using the contract's own IV, so no external delta feed
  is needed.
* **Term structure** is the ATM IV of each expiry; the reported slope is
  per-30-days so it is comparable across underlyings with different expiry
  ladders.  Positive = upward sloping (contango).
* **Put-call ratio** is reported for volume and open interest; the delta
  variant (|delta|-weighted OI) is also exported because raw PCR is distorted
  by far-OTM lottery tickets.
* **GEX** follows the industry-standard SqueezeMetrics convention: dealers
  are assumed short calls and long puts (the counterparty of客户买 call / 卖
  put).  ``gex = Σ sign × Γ × OI × mult × spot`` with sign = -1 for calls and
  +1 for puts.  Gamma is the BS gamma from the contract's own IV.  This is a
  *model estimate*, not observable dealer positioning -- both the page and
  the docs label it 近似/推算.
* All functions degrade gracefully (return 0/None) on missing/invalid data so
  they can be called on every scanned session without special-casing.
"""
import math
from datetime import date, datetime

RISK_FREE = 0.04


# ---------------------------------------------------------------- utilities
def _npdf(x):
    return math.exp(-0.5 * x * x) / math.sqrt(2 * math.pi)


def _cdf(x):
    return 0.5 * (1 + math.erf(x / math.sqrt(2)))


def dte(exp, asof):
    """Calendar days to expiry. asof may be date or 'YYYY-MM-DD'."""
    if isinstance(asof, str):
        asof = datetime.strptime(asof, "%Y-%m-%d").date()
    if isinstance(exp, str):
        exp = datetime.strptime(exp, "%Y-%m-%d").date()
    return (exp - asof).days


def unpack(ch):
    """Packed chain object -> list of dict rows (inverse of chain_pack)."""
    exps = ch.get("expiries") or []
    out = []
    for r in ch.get("rows") or []:
        try:
            exp = exps[r[0]]
        except (IndexError, TypeError):
            continue
        out.append({"exp": exp, "strike": r[1], "cp": "C" if r[2] == 0 else "P",
                    "last": r[3], "vol": r[4], "oi": r[5], "doi": r[6], "iv": r[7]})
    return out


def bs_greeks(S, K, T, iv, cp, r=RISK_FREE):
    """Black-Scholes delta & gamma. Returns (delta, gamma) or None."""
    if not (S > 0 and K > 0 and T > 0 and iv > 0):
        return None
    v = iv
    sqrtT = math.sqrt(T)
    d1 = (math.log(S / K) + (r + 0.5 * v * v) * T) / (v * sqrtT)
    d2 = d1 - v * sqrtT
    gamma = _npdf(d1) / (S * v * sqrtT)
    delta = _cdf(d1) if cp == "C" else _cdf(d1) - 1.0
    return delta, gamma


# ------------------------------------------------------------ 25-delta skew
def rr_25d(rows, spot, asof, r=RISK_FREE, tol=0.15, min_dte=3):
    """25-delta risk reversal on the nearest eligible expiry.

    Returns ``iv_put25 - iv_call25`` (positive = put skew / bearish), or None
    when no expiry has a call and a put within ``tol`` of +/-0.25 delta.
    """
    if not spot or not rows:
        return None
    exps = sorted({x["exp"] for x in rows if x.get("iv", 0) > 0})
    for exp in exps:
        dd = dte(exp, asof)
        if dd < min_dte:
            continue
        T = dd / 365.0
        calls, puts = [], []
        for x in rows:
            if x.get("exp") != exp or not (x.get("iv", 0) > 0):
                continue
            g = bs_greeks(spot, x["strike"], T, x["iv"], x["cp"], r)
            if not g:
                continue
            delta = g[0]
            if x["cp"] == "C" and 0 < delta < 0.5:
                calls.append((abs(delta - 0.25), x["iv"]))
            elif x["cp"] == "P" and -0.5 < delta < 0:
                puts.append((abs(delta + 0.25), x["iv"]))
        if not calls or not puts:
            continue
        c = min(calls)
        p = min(puts)
        if c[0] <= tol and p[0] <= tol:
            return round(p[1] - c[1], 4)
    return None


def skew_otm(rows, spot, asof, band=0.10, min_dte=3):
    """Fallback skew: OTM put IV - OTM call IV at ~``band`` out of the money.

    Cheaper than delta-based RR and always available when the strike ladder is
    too coarse for a 25-delta contract.  Uses the nearest eligible expiry.
    """
    if not spot or not rows:
        return None
    exps = sorted({x["exp"] for x in rows if x.get("iv", 0) > 0})
    for exp in exps:
        if dte(exp, asof) < min_dte:
            continue
        er = [x for x in rows if x.get("exp") == exp and x.get("iv", 0) > 0]
        c = [x for x in er if x["cp"] == "C" and x["strike"] > spot]
        p = [x for x in er if x["cp"] == "P" and x["strike"] < spot]
        if not c or not p:
            continue
        cs = min(c, key=lambda x: abs(x["strike"] / spot - (1 + band)))
        ps = min(p, key=lambda x: abs(x["strike"] / spot - (1 - band)))
        return round(ps["iv"] - cs["iv"], 4)
    return None


# ------------------------------------------------------------ term structure
def term_structure(rows, spot, asof, min_dte=5, r=RISK_FREE):
    """ATM IV term structure.

    Returns dict with near/far ATM IV, ``slope_30d`` (IV change per 30
    calendar days) and the full ``curve`` of (dte, iv) points, or None.
    """
    if not spot or not rows:
        return None
    pts = []
    for exp in sorted({x["exp"] for x in rows if x.get("iv", 0) > 0}):
        dd = dte(exp, asof)
        if dd < min_dte:
            continue
        er = [x for x in rows if x.get("exp") == exp and x.get("iv", 0) > 0]
        if not er:
            continue
        atm = min(er, key=lambda x: abs(x["strike"] / spot - 1))
        pts.append((dd, round(atm["iv"], 4), exp))
    if len(pts) < 2:
        return None
    near, far = pts[0], pts[-1]
    span = max(far[0] - near[0], 1)
    slope = (far[1] - near[1]) / span * 30.0
    return {"near_dte": near[0], "near_iv": near[1],
            "far_dte": far[0], "far_iv": far[1],
            "slope_30d": round(slope, 4),
            "curve": [[d, iv] for d, iv, _ in pts]}


# ------------------------------------------------------------ put-call ratio
def put_call_ratio(rows, use_doi=False, delta_weighted=False, spot=None,
                   asof=None, r=RISK_FREE, min_dte=3):
    """Put/call ratio.  Returns dict with vol, oi and (optionally) delta OI.

    ``delta_weighted`` scales each side's OI by |delta| (BS delta at the
    contract's own IV) to reduce the distortion from far-OTM tickets.
    """
    cv = pv = co = po = 0.0
    cd = pd = 0.0
    for x in rows:
        dd = dte(x["exp"], asof) if asof else 999
        if asof and dd < min_dte:
            continue
        cp = x["cp"]
        vol = x.get("vol", 0) or 0
        oi = x.get("oi", 0) or 0
        doi = x.get("doi", 0) or 0
        if cp == "C":
            cv += vol
            co += oi
            cd += doi
        else:
            pv += vol
            po += oi
            pd += doi
    out = {"call_vol": cv, "put_vol": pv,
           "pcr_vol": round(pv / cv, 3) if cv else None,
           "call_oi": co, "put_oi": po,
           "pcr_oi": round(po / co, 3) if co else None}
    if use_doi:
        out["pcr_doi"] = round(pd / cd, 3) if cd else None
    if delta_weighted and spot and asof:
        wco = wpo = 0.0
        for x in rows:
            dd = dte(x["exp"], asof)
            if dd < min_dte:
                continue
            g = bs_greeks(spot, x["strike"], dd / 365.0, x.get("iv", 0), x["cp"], r)
            if not g:
                continue
            w = abs(g[0]) * (x.get("oi", 0) or 0)
            if x["cp"] == "C":
                wco += w
            else:
                wpo += w
        out["pcr_oi_delta"] = round(wpo / wco, 3) if wco else None
    return out


# ------------------------------------------------------------ dealer gamma
def gamma_exposure(rows, spot, asof, mult=100, r=RISK_FREE, min_dte=1):
    """Model-estimated dealer gamma exposure (GEX).

    Convention: dealers are short calls and long puts (the customer's
    counterparty when客户买 call / 卖 put).  ``sign = -1`` for calls, ``+1`` for
    puts; ``gex = Σ sign × Γ × OI × mult × spot`` in USD-equivalent gamma.
    ``gex_per_oi`` normalises by total OI for cross-name comparison.  A
    negative GEX implies dealers are short gamma (trend-amplifying), a
    positive GEX implies long gamma (mean-reverting).  This is a *proxy* from
    public option-chain data, not real dealer positioning.
    """
    if not spot or not rows:
        return None
    total = call_g = put_g = 0.0
    tot_oi = 0
    by_exp = {}
    n = 0
    for x in rows:
        iv = x.get("iv", 0) or 0
        oi = x.get("oi", 0) or 0
        if not (iv > 0 and oi > 0):
            continue
        dd = dte(x["exp"], asof)
        if dd < min_dte:
            continue
        g = bs_greeks(spot, x["strike"], dd / 365.0, iv, x["cp"], r)
        if not g:
            continue
        gamma = g[1]
        contrib = (-1 if x["cp"] == "C" else 1) * gamma * oi * mult * spot
        total += contrib
        if x["cp"] == "C":
            call_g += contrib
        else:
            put_g += contrib
        tot_oi += oi
        by_exp[x["exp"]] = by_exp.get(x["exp"], 0.0) + contrib
        n += 1
    if not n:
        return None
    return {"gex": round(total, 2),
            "call_gex": round(call_g, 2), "put_gex": round(put_g, 2),
            "gex_per_oi": round(total / tot_oi, 6) if tot_oi else None,
            "contracts": n,
            "by_expiry": {k: round(v, 2) for k, v in sorted(by_exp.items())}}


# ------------------------------------------------------------ IV surface
def iv_surface(rows, spot, asof, max_exp=6, lo=0.70, hi=1.30, step=0.05,
               min_dte=3):
    """Grid of IV by expiry × moneyness (K/S) for a heat-map display.

    Returns ``{"moneyness": [...], "expiries": [{"exp","dte","ivs":[...]}]}``
    where each ``ivs`` cell is IV or None.  Only the first ``max_exp``
    eligible expiries are kept.
    """
    if not spot or not rows:
        return {"moneyness": [], "expiries": []}
    buckets = []
    m = lo
    while m <= hi + 1e-9:
        buckets.append(round(m, 2))
        m += step
    exps = []
    for exp in sorted({x["exp"] for x in rows if x.get("iv", 0) > 0}):
        dd = dte(exp, asof)
        if dd >= min_dte:
            # prefer call IV, fall back to put IV for the same strike bucket
            cells = {}
            for x in rows:
                if x.get("exp") != exp or not (x.get("iv", 0) > 0):
                    continue
                k = x["strike"] / spot
                b = min(buckets, key=lambda y: abs(y - k))
                if abs(b - k) > step * 0.6:
                    continue
                if x["cp"] == "C" or b not in cells:
                    cells[b] = x["iv"]
            exps.append({"exp": exp, "dte": dd,
                         "ivs": [round(cells[b], 4) if b in cells else None
                                 for b in buckets]})
        if len(exps) >= max_exp:
            break
    return {"moneyness": buckets, "expiries": exps}


# ------------------------------------------------------------ combined
def snapshot(rows, spot, asof, mult=100):
    """All scalar factors in one pass (cheap enough for every event)."""
    rr = rr_25d(rows, spot, asof)
    if rr is None:
        rr = skew_otm(rows, spot, asof)
    pcr = put_call_ratio(rows, use_doi=True, delta_weighted=True,
                         spot=spot, asof=asof)
    ts = term_structure(rows, spot, asof)
    gex = gamma_exposure(rows, spot, asof, mult=mult)
    return {
        "iv_skew_25d": rr,
        "term_slope": ts["slope_30d"] if ts else None,
        "term_near_iv": ts["near_iv"] if ts else None,
        "term_far_iv": ts["far_iv"] if ts else None,
        "pcr_vol": pcr.get("pcr_vol"),
        "pcr_oi": pcr.get("pcr_oi"),
        "pcr_doi": pcr.get("pcr_doi"),
        "pcr_oi_delta": pcr.get("pcr_oi_delta"),
        "gex": gex["gex"] if gex else None,
        "gex_per_oi": gex["gex_per_oi"] if gex else None,
        "gex_call": gex["call_gex"] if gex else None,
        "gex_put": gex["put_gex"] if gex else None,
    }
