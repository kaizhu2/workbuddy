"""
IV surface / skew / term-structure / put-call ratio / dealer-gamma / walls / implied-move factors.

Pure functions shared by build.py (live snapshot), backtest.py and research.py
(historical replay).  Every function takes the *dict* row format used inside
the pipeline -- caller converts the packed chain arrays back with ``unpack``::

    {"exp": "2026-12-30", "strike": 100.0, "cp": "C"|"P",
     "last": float, "vol": int, "oi": int, "doi": int, "iv": float}

Design notes
------------
* **25-delta risk reversal & butterfly** are computed on the nearest eligible
  expiry (>= 3 DTE) with both a call and a put near +/-25 delta.
  ``rr = iv_put25 - iv_call25`` (positive = puts richer / bearish skew).
  ``bf = 0.5 * (iv_put25 + iv_call25) - iv_atm`` (smile curvature / tail risk).
* **Term structure** averages ATM Call and Put IV for each expiry (>= 5 DTE) to
  avoid bid-ask / parity noise; ``slope_30d`` is IV change per 30 calendar days.
* **IV surface** follows standard market convention: OTM Put IV for K < S,
  OTM Call IV for K >= S (averaging Call/Put right at ATM).
* **GEX** follows the industry-standard SqueezeMetrics 1%-move Dollar Gamma
  convention: dealers are assumed long calls (+1) and short puts (-1),
  ``gex = Σ sign × Γ × OI × mult × spot² × 0.01 / fx`` (in USD per 1% move).
  ``gamma_flip`` estimates the spot level where net GEX crosses zero.
* **Implied Move** estimates the expected move before the nearest eligible
  expiry (>= 3 DTE) from the ATM straddle: ``0.85 × (C_atm + P_atm) / spot``.
* **Call / Put Walls** identify the strikes with the largest Call OI and Put OI
  on the nearest expiry >= 5 DTE (falling back to nearest > 0 DTE).
"""
import math
from datetime import datetime

RISK_FREE_US = 0.04
RISK_FREE_HK = 0.035
FX_HKD = 7.8


# ---------------------------------------------------------------- utilities
def _npdf(x):
    return math.exp(-0.5 * x * x) / math.sqrt(2 * math.pi)


def _cdf(x):
    return 0.5 * (1 + math.erf(x / math.sqrt(2)))


def _rf(market):
    return RISK_FREE_HK if market == "HK" else RISK_FREE_US


def _fx(market):
    return FX_HKD if market == "HK" else 1.0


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


def implied_forward(er, spot, T, r):
    """Estimate implied forward F = K + exp(rT)*(C - P) from ATM pair to
    implicitly account for discrete dividends (important for high-yield HK stocks)."""
    if not (spot > 0 and T > 0 and er):
        return spot * math.exp(r * T)
    by_k = {}
    for x in er:
        px = x.get("last") or 0
        if x.get("bid", 0) > 0 and x.get("ask", 0) > 0:
            px = 0.5 * (x["bid"] + x["ask"])
        if px > 0:
            by_k.setdefault(x["strike"], {})[x["cp"]] = px
    pairs = [(abs(k / spot - 1.0), k, d["C"], d["P"])
             for k, d in by_k.items() if "C" in d and "P" in d and abs(k / spot - 1.0) <= 0.08]
    if not pairs:
        return spot * math.exp(r * T)
    pairs.sort()
    _, k, c_px, p_px = pairs[0]
    F = k + math.exp(r * T) * (c_px - p_px)
    # sanity bound: within +/-12% of spot
    if 0.88 * spot <= F <= 1.12 * spot:
        return F
    return spot * math.exp(r * T)


def bs_greeks(S, K, T, iv, cp, r=RISK_FREE_US, F=None):
    """Black-Scholes (or Black-76 via implied forward F) delta & gamma.
    Returns (delta, gamma) or None."""
    if not (S > 0 and K > 0 and T > 0 and iv > 0):
        return None
    v = iv
    sqrtT = math.sqrt(T)
    if F is not None and F > 0:
        # Black-76 style adjustment: q = r - ln(F/S)/T
        q = r - math.log(F / S) / T
        disc_q = math.exp(-q * T)
        d1 = (math.log(F / K) + 0.5 * v * v * T) / (v * sqrtT)
        gamma = disc_q * _npdf(d1) / (S * v * sqrtT)
        delta = disc_q * _cdf(d1) if cp == "C" else disc_q * (_cdf(d1) - 1.0)
        return delta, gamma
    d1 = (math.log(S / K) + (r + 0.5 * v * v) * T) / (v * sqrtT)
    gamma = _npdf(d1) / (S * v * sqrtT)
    delta = _cdf(d1) if cp == "C" else _cdf(d1) - 1.0
    return delta, gamma


def _atm_iv_for_exp(er, spot):
    """Average ATM Call and Put IV on a single expiry."""
    if not er or not spot:
        return None
    best_k = min({x["strike"] for x in er}, key=lambda k: abs(k / spot - 1.0))
    ivs = [x["iv"] for x in er if x["strike"] == best_k and (x.get("iv") or 0) > 0]
    return sum(ivs) / len(ivs) if ivs else None


# ------------------------------------------------------------ 25-delta skew & butterfly
def rr_bf_25d(rows, spot, asof, r=RISK_FREE_US, tol=0.15, min_dte=3):
    """25-delta risk reversal and butterfly on the nearest eligible expiry.

    Returns ``(rr, bf)`` where:
      - ``rr = iv_put25 - iv_call25`` (positive = put skew / bearish)
      - ``bf = 0.5 * (iv_put25 + iv_call25) - iv_atm`` (smile curvature / tail risk)
    """
    if not spot or not rows:
        return None, None
    exps = sorted({x["exp"] for x in rows if x.get("iv", 0) > 0})
    for exp in exps:
        dd = dte(exp, asof)
        if dd < min_dte:
            continue
        T = dd / 365.0
        er = [x for x in rows if x.get("exp") == exp and (x.get("iv") or 0) > 0]
        F = implied_forward(er, spot, T, r)
        calls, puts = [], []
        for x in er:
            g = bs_greeks(spot, x["strike"], T, x["iv"], x["cp"], r, F=F)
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
            rr = round(p[1] - c[1], 4)
            atm = _atm_iv_for_exp(er, spot)
            bf = round(0.5 * (p[1] + c[1]) - atm, 4) if atm else None
            return rr, bf
    return None, None


def rr_25d(rows, spot, asof, r=RISK_FREE_US, tol=0.15, min_dte=3):
    return rr_bf_25d(rows, spot, asof, r=r, tol=tol, min_dte=min_dte)[0]


def skew_otm(rows, spot, asof, band=0.10, min_dte=3):
    """Fallback skew: OTM put IV - OTM call IV at ~``band`` out of the money."""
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
def term_structure(rows, spot, asof, min_dte=5, r=RISK_FREE_US):
    """ATM IV term structure (averaging ATM Call & Put IV per expiry)."""
    if not spot or not rows:
        return None
    pts = []
    for exp in sorted({x["exp"] for x in rows if x.get("iv", 0) > 0}):
        dd = dte(exp, asof)
        if dd < min_dte:
            continue
        er = [x for x in rows if x.get("exp") == exp and x.get("iv", 0) > 0]
        atm_iv = _atm_iv_for_exp(er, spot)
        if atm_iv is None:
            continue
        pts.append((dd, round(atm_iv, 4), exp))
    if len(pts) < 2:
        return None
    near, far = pts[0], pts[-1]
    span = max(far[0] - near[0], 1)
    slope = (far[1] - near[1]) / span * 30.0
    return {"near_dte": near[0], "near_iv": near[1],
            "far_dte": far[0], "far_iv": far[1],
            "slope_30d": round(slope, 4),
            "curve": [[d, iv, e] for d, iv, e in pts]}


# ------------------------------------------------------------ implied move
def implied_move(rows, spot, asof, min_dte=3):
    """Expected move before the nearest eligible expiry (>= min_dte) from ATM straddle.

    Standard approximation: ``0.85 * (Call_ATM + Put_ATM) / spot``.
    Returns dict ``{pct, abs, exp, dte}`` or None.
    """
    if not spot or not rows:
        return None
    exps = sorted({x["exp"] for x in rows})
    for exp in exps:
        dd = dte(exp, asof)
        if dd < min_dte:
            continue
        er = [x for x in rows if x.get("exp") == exp]
        by_k = {}
        for x in er:
            px = x.get("last") or 0
            if x.get("bid", 0) > 0 and x.get("ask", 0) > 0:
                px = 0.5 * (x["bid"] + x["ask"])
            if px > 0:
                by_k.setdefault(x["strike"], {})[x["cp"]] = px
        pairs = [(abs(k / spot - 1.0), k, d["C"], d["P"])
                 for k, d in by_k.items() if "C" in d and "P" in d]
        if not pairs:
            continue
        pairs.sort()
        dist, _, c_px, p_px = pairs[0]
        if dist > 0.10:
            continue
        straddle = c_px + p_px
        mv_abs = 0.85 * straddle
        return {
            "pct": round(mv_abs / spot * 100.0, 2),
            "abs": round(mv_abs, 3),
            "exp": exp,
            "dte": dd,
        }
    return None


# ------------------------------------------------------------ call / put walls
def oi_walls(rows, spot, asof, min_dte=5):
    """Call Wall (largest Call OI strike) and Put Wall (largest Put OI strike)
    on the nearest expiry >= min_dte (falling back to nearest > 0 DTE)."""
    if not rows:
        return None
    exps = sorted({x["exp"] for x in rows if (x.get("oi") or 0) > 0})
    target = [e for e in exps if dte(e, asof) >= min_dte]
    if not target:
        target = [e for e in exps if dte(e, asof) > 0]
    if not target:
        return None
    exp = target[0]
    calls = [x for x in rows if x["exp"] == exp and x["cp"] == "C" and (x.get("oi") or 0) > 0]
    puts = [x for x in rows if x["exp"] == exp and x["cp"] == "P" and (x.get("oi") or 0) > 0]
    cw = max(calls, key=lambda x: x["oi"]) if calls else None
    pw = max(puts, key=lambda x: x["oi"]) if puts else None
    if not cw and not pw:
        return None
    return {
        "exp": exp,
        "dte": dte(exp, asof),
        "call_wall": cw["strike"] if cw else None,
        "call_wall_oi": int(cw["oi"]) if cw else 0,
        "put_wall": pw["strike"] if pw else None,
        "put_wall_oi": int(pw["oi"]) if pw else 0,
    }


# ------------------------------------------------------------ put-call ratio
def put_call_ratio(rows, use_doi=False, delta_weighted=False, spot=None,
                   asof=None, r=RISK_FREE_US, min_dte=3):
    """Put/call ratio.  Returns dict with vol, oi and (optionally) delta OI."""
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


# ------------------------------------------------------------ dealer gamma & flip
def _net_gex_at(rows, S_eval, asof, mult, r, fx, min_dte=1):
    total = 0.0
    for x in rows:
        iv = x.get("iv", 0) or 0
        oi = x.get("oi", 0) or 0
        if not (iv > 0 and oi > 0):
            continue
        dd = dte(x["exp"], asof)
        if dd < min_dte:
            continue
        g = bs_greeks(S_eval, x["strike"], dd / 365.0, iv, x["cp"], r)
        if not g:
            continue
        sign = 1.0 if x["cp"] == "C" else -1.0
        total += sign * g[1] * oi * mult * (S_eval * S_eval) * 0.01 / fx
    return total


def gamma_exposure(rows, spot, asof, mult=100, r=RISK_FREE_US, min_dte=1,
                   market="US", compute_flip=True):
    """Model-estimated dealer gamma exposure (GEX) in USD per 1% spot move.

    Follows the SqueezeMetrics convention: dealers are assumed long calls (+1)
    and short puts (-1).
      ``gex = Σ sign × Γ × OI × mult × spot² × 0.01 / fx``
    Positive GEX -> dealers are long gamma (dampening / mean-reverting);
    Negative GEX -> dealers are short gamma (trend-amplifying / higher vol).
    """
    if not spot or not rows:
        return None
    fx = _fx(market)
    total = call_g = put_g = 0.0
    tot_oi = 0
    by_exp = {}
    by_strike = {}
    n = 0
    # precompute active rows for flip calculation
    active = []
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
        sign = 1.0 if x["cp"] == "C" else -1.0
        contrib = sign * gamma * oi * mult * (spot * spot) * 0.01 / fx
        total += contrib
        if x["cp"] == "C":
            call_g += contrib
        else:
            put_g += contrib
        tot_oi += oi
        by_exp[x["exp"]] = by_exp.get(x["exp"], 0.0) + contrib
        by_strike[x["strike"]] = by_strike.get(x["strike"], 0.0) + contrib
        active.append(x)
        n += 1
    if not n:
        return None

    # Zero-Gamma / Gamma Flip level: scan +/-20% around spot in 17 steps, refine crossing
    flip = None
    if compute_flip and len(active) >= 4:
        grid = [spot * (0.80 + 0.025 * i) for i in range(17)]
        vals = [_net_gex_at(active, s_ev, asof, mult, r, fx, min_dte) for s_ev in grid]
        best_cross = None
        for i in range(len(grid) - 1):
            v0, v1 = vals[i], vals[i + 1]
            if v0 == 0:
                cand = grid[i]
            elif (v0 < 0 < v1) or (v0 > 0 > v1):
                cand = grid[i] + (grid[i + 1] - grid[i]) * abs(v0) / (abs(v0) + abs(v1))
            else:
                continue
            if best_cross is None or abs(cand - spot) < abs(best_cross - spot):
                best_cross = cand
        if best_cross is not None:
            flip = round(best_cross, 2)

    return {"gex": round(total, 2),
            "call_gex": round(call_g, 2), "put_gex": round(put_g, 2),
            "gex_per_oi": round(total / tot_oi, 4) if tot_oi else None,
            "gamma_flip": flip,
            "contracts": n,
            "by_expiry": {k: round(v, 2) for k, v in sorted(by_exp.items())},
            "by_strike": [[k, round(v, 2)] for k, v in sorted(by_strike.items())]}


# ------------------------------------------------------------ IV surface
def iv_surface(rows, spot, asof, max_exp=6, lo=0.70, hi=1.30, step=0.05,
               min_dte=3):
    """Grid of IV by expiry × moneyness (K/S) for a heat-map display.

    Uses standard OTM convention: Put IV for K < S, Call IV for K >= S,
    and averages Call/Put right around ATM.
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
            c_cells, p_cells = {}, {}
            for x in rows:
                if x.get("exp") != exp or not (x.get("iv", 0) > 0):
                    continue
                k = x["strike"] / spot
                b = min(buckets, key=lambda y: abs(y - k))
                if abs(b - k) > step * 0.6:
                    continue
                if x["cp"] == "C":
                    c_cells[b] = x["iv"]
                else:
                    p_cells[b] = x["iv"]
            ivs = []
            for b in buckets:
                cv, pv = c_cells.get(b), p_cells.get(b)
                if abs(b - 1.0) <= 0.015 and cv and pv:
                    v = 0.5 * (cv + pv)
                elif b < 1.0:
                    v = pv if pv is not None else cv
                else:
                    v = cv if cv is not None else pv
                ivs.append(round(v, 4) if v is not None else None)
            exps.append({"exp": exp, "dte": dd, "ivs": ivs})
        if len(exps) >= max_exp:
            break
    return {"moneyness": buckets, "expiries": exps}


# ------------------------------------------------------------ combined
def snapshot(rows, spot, asof, mult=100, market="US", compute_flip=True):
    """All scalar factors in one pass."""
    r = _rf(market)
    rr, bf = rr_bf_25d(rows, spot, asof, r=r)
    if rr is None:
        rr = skew_otm(rows, spot, asof)
    pcr = put_call_ratio(rows, use_doi=True, delta_weighted=True,
                         spot=spot, asof=asof, r=r)
    ts = term_structure(rows, spot, asof, r=r)
    gex = gamma_exposure(rows, spot, asof, mult=mult, r=r, market=market,
                         compute_flip=compute_flip)
    im = implied_move(rows, spot, asof)
    wl = oi_walls(rows, spot, asof)
    return {
        "iv_skew_25d": rr,
        "bf_25d": bf,
        "term_slope": ts["slope_30d"] if ts else None,
        "term_near_iv": ts["near_iv"] if ts else None,
        "term_far_iv": ts["far_iv"] if ts else None,
        "term_curve": ts["curve"] if ts else None,
        "pcr_vol": pcr.get("pcr_vol"),
        "pcr_oi": pcr.get("pcr_oi"),
        "pcr_doi": pcr.get("pcr_doi"),
        "pcr_oi_delta": pcr.get("pcr_oi_delta"),
        "gex": gex["gex"] if gex else None,
        "gex_per_oi": gex["gex_per_oi"] if gex else None,
        "gex_call": gex["call_gex"] if gex else None,
        "gex_put": gex["put_gex"] if gex else None,
        "gamma_flip": gex["gamma_flip"] if gex else None,
        "implied_move_pct": im["pct"] if im else None,
        "implied_move_exp": im["exp"] if im else None,
        "implied_move_dte": im["dte"] if im else None,
        "call_wall": wl["call_wall"] if wl else None,
        "call_wall_oi": wl["call_wall_oi"] if wl else None,
        "put_wall": wl["put_wall"] if wl else None,
        "put_wall_oi": wl["put_wall_oi"] if wl else None,
        "wall_exp": wl["exp"] if wl else None,
    }
