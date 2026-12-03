#!/usr/bin/env python3
"""
Systematic strategy library for FX & commodities.
=================================================
Pure python (no numpy) so the data build stays dependency-light.

Factors (all standard, all documented on the page):
  tsmom    — 12-1 月时间序列动量（Moskowitz-Ooi-Pedersen 2012）
  ma       — 50/200 双均线趋势
  donchian — 55 日通道突破（Turtle）
  value    — 3 年对数价格 z-score 均值回复（PPP / 估值）
  carry    — 利差（仅双边利率可得时启用）
  xs_mom   — 截面动量（多强空弱，月度调仓）

Conventions
  * signal decided at close t, position applied from t to t+1 (one-day lag)
  * position normalised so the *average* gross exposure equals the vol target
  * realised vol targeting on 60d window, leverage capped at 2x
  * per-turnover cost charged on every position change
"""
from __future__ import annotations

import math

TRADING_DAYS = 252


# --------------------------------------------------------------------------
def sma(xs, n):
    out, s = [], 0.0
    for i, v in enumerate(xs):
        s += v
        if i >= n:
            s -= xs[i - n]
        out.append(s / n if i >= n - 1 else None)
    return out


def rolling_std(xs, n):
    out = []
    for i in range(len(xs)):
        if i < n - 1:
            out.append(None)
            continue
        w = xs[i - n + 1:i + 1]
        m = sum(w) / n
        out.append(math.sqrt(sum((v - m) ** 2 for v in w) / (n - 1)))
    return out


def rolling_max(xs, n):
    return [None if i < n - 1 else max(xs[i - n + 1:i + 1]) for i in range(len(xs))]


def rolling_min(xs, n):
    return [None if i < n - 1 else min(xs[i - n + 1:i + 1]) for i in range(len(xs))]


def zscore(xs, n):
    m, s = sma(xs, n), rolling_std(xs, n)
    return [None if (m[i] is None or not s[i]) else (xs[i] - m[i]) / s[i] for i in range(len(xs))]


# --------------------------------------------------------------------------
# signals
# --------------------------------------------------------------------------
def sig_tsmom(px, look=252, skip=21):
    pos = [0.0] * len(px)
    for i in range(len(px)):
        if i < look:
            continue
        a, b = px[i - skip], px[i - look]
        if a > 0 and b > 0:
            pos[i] = 1.0 if a / b - 1 > 0 else -1.0
    return pos


def sig_ma(px, fast=50, slow=200):
    f, s = sma(px, fast), sma(px, slow)
    return [0.0 if (f[i] is None or s[i] is None) else (1.0 if f[i] > s[i] else -1.0) for i in range(len(px))]


def sig_donchian(px, n=55):
    hi, lo = rolling_max(px, n), rolling_min(px, n)
    pos, cur = [0.0] * len(px), 0.0
    for i in range(len(px)):
        if hi[i] is None:
            continue
        if px[i] >= hi[i]:
            cur = 1.0
        elif px[i] <= lo[i]:
            cur = -1.0
        pos[i] = cur
    return pos


def sig_value(px, n=756, cap=1.5):
    z = zscore([math.log(max(p, 1e-9)) for p in px], n)
    return [0.0 if v is None else max(-1.0, min(1.0, -v / cap)) for v in z]


def sig_carry(diff, cap=2.5):
    """diff: 本币短端 − 美元短端（pp）；做多高息货币。"""
    return [0.0 if v is None else max(-1.0, min(1.0, v / cap)) for v in diff]


# --------------------------------------------------------------------------
def backtest(px, pos, vol_target=0.10, cost_bp=2.0, max_lev=2.0, vol_look=60):
    n = len(px)
    rets = [0.0] + [px[i] / px[i - 1] - 1 for i in range(1, n)]
    rv = rolling_std(rets, vol_look)
    pnl, levs, turns = [], [], []
    prev_w, run_abs, cnt = 0.0, 0.0, 0
    for i in range(n):
        run_abs += abs(pos[i - 1]) if i else 0.0
        cnt += 1 if i else 0
        if i < vol_look + 1:
            pnl.append(0.0); levs.append(0.0); turns.append(0.0)
            continue
        vol = rv[i - 1] * math.sqrt(TRADING_DAYS)
        lev = 0.0 if not vol else min(max_lev, vol_target / vol)
        # 平均仓位归一化：让平均毛敞口等于波动率目标（用扩张均值，不含未来信息）
        norm = (run_abs / cnt) if cnt and run_abs > 0 else 1.0
        norm = max(0.35, min(1.0, norm))
        w = pos[i - 1] / norm * lev
        w = max(-max_lev * 1.5, min(max_lev * 1.5, w))
        pnl.append(w * rets[i] - abs(w - prev_w) * cost_bp / 1e4)
        levs.append(abs(w)); turns.append(abs(w - prev_w))
        prev_w = w
    return pnl, levs, turns


def stats(pnl, levs=None, turns=None):
    n = len(pnl)
    if n < 30:
        return None
    eq, peak, mdd = 1.0, 1.0, 0.0
    for r in pnl:
        eq *= 1 + r
        peak = max(peak, eq)
        mdd = min(mdd, eq / peak - 1)
    yrs = n / TRADING_DAYS
    cagr = (eq ** (1 / yrs) - 1) if yrs > 0 and eq > 0 else -1
    mu = sum(pnl) / n
    sd = math.sqrt(sum((r - mu) ** 2 for r in pnl) / (n - 1)) if n > 1 else 0
    vol = sd * math.sqrt(TRADING_DAYS)
    sharpe = (mu * TRADING_DAYS) / vol if vol else 0
    dn = [r for r in pnl if r < 0]
    dsd = math.sqrt(sum(r * r for r in dn) / len(dn)) * math.sqrt(TRADING_DAYS) if dn else 0
    m, cur = [], 1.0
    for i, r in enumerate(pnl):
        cur *= 1 + r
        if (i + 1) % 21 == 0:
            m.append(cur - 1); cur = 1.0
    hit = sum(1 for v in m if v > 0) / len(m) * 100 if m else 0
    return {
        "days": n,
        "cagr": round(cagr * 100, 2),
        "vol": round(vol * 100, 2),
        "sharpe": round(sharpe, 2),
        "sortino": round((mu * TRADING_DAYS) / dsd, 2) if dsd else None,
        "maxdd": round(mdd * 100, 2),
        "calmar": round((cagr * 100) / abs(mdd * 100), 2) if mdd else None,
        "total": round((eq - 1) * 100, 1),
        "hit": round(hit, 1),
        "turnover": round(sum(turns or []) / max(1, yrs), 1),
        "exposure": round(sum(levs or []) / n * 100, 0),
    }


def equity(pnl, step=5):
    v, out = 1.0, []
    for i, r in enumerate(pnl):
        v *= 1 + r
        if i % step == 0:
            out.append(round(v, 4))
    return out


def run(px, kind, cost_bp=2.0, vol_target=0.10, extra=None, weights=None):
    if kind == "tsmom":
        pos = sig_tsmom(px)
    elif kind == "ma":
        pos = sig_ma(px)
    elif kind == "donchian":
        pos = sig_donchian(px)
    elif kind == "value":
        pos = sig_value(px)
    elif kind == "carry":
        if not extra:
            return None, None
        pos = sig_carry(extra)
    elif kind == "combo":
        parts = [(sig_tsmom(px), 0.35), (sig_ma(px), 0.25), (sig_value(px), 0.15)]
        if extra:
            parts.append((sig_carry(extra), 0.25))
        tot = sum(w for _, w in parts)
        pos = [sum(p[i] * w for p, w in parts) / tot for i in range(len(px))]
    else:
        return None, None
    pnl, levs, turns = backtest(px, pos, vol_target=vol_target, cost_bp=cost_bp)
    return stats(pnl, levs, turns), pnl


def buy_hold(px):
    rets = [0.0] + [px[i] / px[i - 1] - 1 for i in range(1, len(px))]
    return stats(rets)


def xs_momentum(panel, look=63, top=3, vol_target=0.10, cost_bp=3.0, rebal=21):
    """Long the top-`top` momentum assets, short the bottom-`top`, monthly rebalance."""
    keys = [k for k, v in panel.items() if len(v) > look + 120]
    if len(keys) < top * 2:
        return None, None
    maps = {k: dict(panel[k]) for k in keys}
    dates = sorted(set.intersection(*[set(maps[k]) for k in keys]))
    if len(dates) < look + 120:
        return None, None
    rets = {k: [0.0] + [maps[k][dates[i]] / maps[k][dates[i - 1]] - 1 for i in range(1, len(dates))] for k in keys}
    w, pnl, turns, prev = {}, [], [], {}
    for i in range(len(dates)):
        if i >= look and (i - look) % rebal == 0:
            scored = []
            for k in keys:
                a, b = maps[k][dates[i - look]], maps[k][dates[i]]
                if a and b:
                    scored.append((b / a - 1, k))
            scored.sort()
            if len(scored) >= top * 2:
                w = {}
                for _, k in scored[-top:]:
                    w[k] = 1.0 / top
                for _, k in scored[:top]:
                    w[k] = -1.0 / top
        r = sum(w.get(k, 0.0) * rets[k][i] for k in keys)
        turn = sum(abs(w.get(k, 0) - prev.get(k, 0)) for k in set(list(w) + list(prev)))
        pnl.append(r - (turn * cost_bp / 1e4 if turn else 0))
        turns.append(turn)
        prev = dict(w)
    # vol targeting on the portfolio series
    rv = rolling_std(pnl, 60)
    out = []
    for i, r in enumerate(pnl):
        if i < 61 or not rv[i - 1]:
            out.append(0.0)
            continue
        lev = min(2.0, vol_target / (rv[i - 1] * math.sqrt(TRADING_DAYS)))
        out.append(r * lev)
    return stats(out, levs=[1] * len(out), turns=turns), out


def weekly(pairs, maxpts=180):
    if not pairs:
        return []
    step = max(1, len(pairs) // maxpts)
    out = list(pairs[::step])
    if out[-1] != pairs[-1]:
        out.append(pairs[-1])
    return [[d, round(v, 6)] for d, v in out]
