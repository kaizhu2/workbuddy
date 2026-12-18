#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Compute 13F analytics embedded into data.js (100% aligned with jijinzhongcang methodology):
1) funds20  - Dual-percentile composite skill ranking (50% holding return pct + 50% rebalancing return pct,
              half-life 4 quarters, includes latest quarter-to-now AND exited positions, uses total-return adjclose
              and split-adjusted shares!)
2) buys20 / sells20 - Last quarter net split-adjusted share additions/reductions / shares_out_today (ETFs excluded,
              includes exited positions, total-return perfQ & perfSince!)
3) consensus - Buy resonance TOP 15, Sell resonance TOP 15, Divergence TOP 15
"""
import json, os, gzip, sys
from collections import defaultdict

BASE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, BASE)
import lib_sec

OUT = os.path.join(BASE, 'analytics.json')

raw = json.load(gzip.open(os.path.join(BASE, 'holdings_raw.json.gz'), 'rt', encoding='utf-8'))
cmap = json.load(gzip.open(os.path.join(BASE, 'cusip_map_named.json.gz'), 'rt', encoding='utf-8'))
ext = json.load(open(os.path.join(BASE, 'prices_ext.json'), encoding='utf-8'))
s = open(os.path.join(BASE, '..', 'data.js'), encoding='utf-8').read()
sdata = json.loads(s[len('window.F13_DATA='):-1])
meta = sdata['meta']
QLAB = meta['quarters']
QDATE = meta['qdates']
N = len(QLAB)
LAST = N - 1

TICK_META = sdata.get('tickers') or {}
ETF = {t for t, o in TICK_META.items() if o.get('etf')}


def canon(c):
    m = cmap.get(c) or {}
    t = (m.get('t') or c)
    return str(t).upper().replace('/', '.').replace('-', '.') if t else ''


def sf(t, i):
    pv = ext.get(t)
    if not pv:
        return 1.0
    arr = pv.get('sf')
    if arr and 0 <= i < len(arr) and arr[i] and arr[i] > 0:
        return float(arr[i])
    return 1.0


def close_px(i, t):
    """Split-adjusted close at quarter i (matches s_adj * close_px == v)."""
    pv = ext.get(t)
    if not pv:
        return None
    q = pv.get('q') or []
    return q[i] if 0 <= i < len(q) else None


def adj_px(i, t):
    """Total-return (split + dividend adjusted) close at quarter i (for exact return math)."""
    pv = ext.get(t)
    if not pv:
        return None
    aq = pv.get('adjq') or pv.get('q') or []
    return aq[i] if 0 <= i < len(aq) else None


def now_px(t):
    pv = ext.get(t)
    return pv.get('px') if pv else None


def ret_between(t, i0, is_now=False):
    """Total return from quarter i0 to i0+1 (or to today if is_now)."""
    if is_now:
        p0 = close_px(i0, t)
        p1 = now_px(t)
        # Prefer adj ratio if adjq[-1] and close[-1] align
        if p0 and p1 and p0 > 0:
            r = p1 / p0 - 1.0
            return r if -0.95 <= r <= 5.0 else None
        return None
    a0 = adj_px(i0, t)
    a1 = adj_px(i0 + 1, t)
    if a0 and a1 and a0 > 0:
        r = a1 / a0 - 1.0
        return r if -0.95 <= r <= 5.0 else None
    p0 = close_px(i0, t)
    p1 = close_px(i0 + 1, t)
    if p0 and p1 and p0 > 0:
        r = p1 / p0 - 1.0
        return r if -0.95 <= r <= 5.0 else None
    return None


# Price-consistency filter: compare 13F implied split-adjusted price (v / s_adj) vs close_px(LAST, t)
VALID = set()
stockAgg = sdata.get('stockAgg') or {}
for t, a in stockAgg.items():
    val, sh = a[0], a[1]
    pv = ext.get(t) or {}
    px, cur, mcap = close_px(LAST, t), pv.get('px'), pv.get('mcap')
    if not (sh > 0 and val > 0 and px and cur):
        continue
    imp = val / sh
    if not (0.80 <= imp / px <= 1.20):
        continue
    if mcap and mcap > 0 and sh > 0.75 * (mcap / cur):
        continue
    VALID.add(t)
print(f'VALID tickers: {len(VALID)} / {len(stockAgg)} | ETFs excluded: {len(ETF)}', flush=True)


def agg_adj(rows, qi):
    """ticker -> [market value, split-adjusted shares] (equity-only)."""
    d = {}
    for r in rows or []:
        if r.get('pc'):
            continue
        if lib_sec.is_debt_title(r.get('t', '')):
            continue
        t = canon(r['c'])
        if not t or t in ('CASH', 'CASHUSD'):
            continue
        v = float(r.get('v') or 0)
        s_raw = float(r.get('s') or 0)
        if v <= 0 or s_raw <= 0:
            continue
        s_a = s_raw * sf(t, qi)
        slot = d.get(t)
        if slot:
            slot[0] += v
            slot[1] += s_a
        else:
            d[t] = [v, s_a]
    return d


# ---------- 1) Fund Timing & Stock-Picking Skill (Dual-Percentile Composite, aligned with jijinzhongcang) ----------
HALF_LIFE = 4.0
HOLD_W = 0.5
TRADE_W = 0.5
MIN_Q = 6


def tw(i):
    return 0.5 ** ((LAST - i) / HALF_LIFE)


funds = []
for cik, f in raw.items():
    quarters = f.get('quarters', {})
    hn = ht = hd = 0.0
    hc = 1.0
    gross = 0.0
    nq = 0
    perq = []
    latest_v = 0.0

    for i in range(1, N):
        cr = quarters.get(QDATE[i])
        if not cr:
            continue
        pr = quarters.get(QDATE[i - 1])
        is_now = (i == LAST)
        cv = agg_adj(cr, i)
        pv = agg_adj(pr or [], i - 1)
        tot_v = sum(v for v, _ in cv.values())
        if is_now:
            latest_v = tot_v
        if tot_v <= 0:
            continue

        # A) Holding performance (value-weighted return of quarter-end portfolio in next verification period)
        hv = hret = 0.0
        for t, (val, sh) in cv.items():
            if t not in VALID or val <= 0:
                continue
            r = ret_between(t, i, is_now=is_now)
            if r is None:
                continue
            hret += val * r
            hv += val
        if hv <= 0 or hv < 0.35 * tot_v:
            continue
        hold_q = hret / hv

        # B) Rebalancing return: split-adjusted Δshares * p0 across BOTH current AND EXITED stocks!
        tn = td = 0.0
        for t in set(cv.keys()) | set(pv.keys()):
            if t not in VALID:
                continue
            dsh = cv.get(t, [0.0, 0.0])[1] - pv.get(t, [0.0, 0.0])[1]
            if abs(dsh) < 1e-3:
                continue
            p0 = close_px(i, t)
            r = ret_between(t, i, is_now=is_now)
            if not p0 or p0 <= 0 or r is None:
                continue
            dv = dsh * p0
            tn += dv * r
            td += abs(dv)
            gross += abs(dv)
        if td <= 0:
            continue
        trade_q = tn / td
        comp_q = HOLD_W * hold_q + TRADE_W * trade_q
        w = tw(i)
        hn += w * hold_q
        ht += w * trade_q
        hd += w
        nq += 1
        hc *= (1.0 + max(-0.95, comp_q)) ** w
        perq.append({
            'q': (QLAB[LAST] + '至今' if is_now else QLAB[i + 1]),
            'w': round(w, 3),
            'h': round(hold_q * 100.0, 2),
            't': round(trade_q * 100.0, 2),
            'c': round(comp_q * 100.0, 2),
            'now': is_now,
        })

    # Latest-quarter operation count (including exits)
    avail = [i for i in range(N) if quarters.get(QDATE[i])]
    nops = 0
    if len(avail) >= 2:
        ps_l = agg_adj(quarters.get(QDATE[avail[-2]]), avail[-2])
        cs_l = agg_adj(quarters.get(QDATE[avail[-1]]), avail[-1])
        nops = sum(1 for t in (set(cs_l.keys()) | set(ps_l.keys()))
                   if abs(cs_l.get(t, [0, 0])[1] - ps_l.get(t, [0, 0])[1]) > 1)
        if latest_v == 0:
            latest_v = sum(v for v, _ in cs_l.values())

    # Require >= 6 valid quarters and >= $100M AUM so tiny shells don't dominate TOP 20
    if nq >= MIN_Q and hd > 0 and latest_v >= 1e8:
        holdRet = hn / hd
        tradeRet = ht / hd
        comp_ret = hc - 1.0
        hit = sum(1 for q in perq if q['c'] > 0) / nq * 100.0
        funds.append({
            'id': f['id'],
            'name': f['name'],
            'source': f.get('source', ''),
            'scale': round(latest_v / 1e8, 1),   # 亿$
            'holdRet': round(holdRet * 100.0, 2),
            'tradeRet': round(tradeRet * 100.0, 2),
            'ret': round(comp_ret * 100.0, 2),
            'now_ret': perq[-1]['c'],
            'hit': round(hit, 1),
            'gross': round(gross, 0),
            'nq': nq,
            'nops': nops,
            'perq': perq,
        })


def pct_rank(vals):
    n = len(vals)
    order = sorted(range(n), key=lambda i: vals[i])
    out = [0.0] * n
    for rk, idx in enumerate(order):
        out[idx] = rk / (n - 1) * 100.0 if n > 1 else 50.0
    return out


if funds:
    hr = pct_rank([x['holdRet'] for x in funds])
    tr = pct_rank([x['tradeRet'] for x in funds])
    for x, a, b in zip(funds, hr, tr):
        x['hold_pct'] = round(a, 1)
        x['trade_pct'] = round(b, 1)
        x['score'] = round(HOLD_W * a + TRADE_W * b, 1)

funds.sort(key=lambda x: (-x.get('score', 0), -x['ret']))
funds20 = funds[:20]
for i, x in enumerate(funds20, 1):
    x['rank'] = i

# ---------- 2) High-Ratio Net Accumulation / Reduction (ETFs excluded, EXITED stocks included!) ----------
dshsum = defaultdict(float)
nfunds = defaultdict(int)
buy_n = defaultdict(int)
sell_n = defaultdict(int)
new_n = defaultdict(int)
exit_n = defaultdict(int)

for cik, f in raw.items():
    quarters = f.get('quarters', {})
    cr = quarters.get(QDATE[LAST])
    pr = quarters.get(QDATE[LAST - 1])
    if not cr or not pr:
        continue
    cs = agg_adj(cr, LAST)
    ps = agg_adj(pr, LAST - 1)
    for t in set(cs.keys()) | set(ps.keys()):
        c_val, c_sh = cs.get(t, [0.0, 0.0])
        p_val, p_sh = ps.get(t, [0.0, 0.0])
        # Track consensus counts across ALL non-ETF stocks
        if t not in ETF:
            if c_sh > 0 and p_sh == 0:
                buy_n[t] += 1
                new_n[t] += 1
            elif p_sh > 0 and c_sh == 0:
                sell_n[t] += 1
                exit_n[t] += 1
            elif c_sh > p_sh * 1.005:
                buy_n[t] += 1
            elif c_sh < p_sh * 0.995:
                sell_n[t] += 1

        if t not in VALID or t in ETF:
            continue
        dsh = c_sh - p_sh
        if abs(dsh) < 1e-3:
            continue
        # Implied split-adjusted price sanity check on both quarters
        ok = True
        for qi, vv, ss in ((LAST, c_val, c_sh), (LAST - 1, p_val, p_sh)):
            pq = close_px(qi, t)
            if not pq or ss <= 0:
                continue
            imp = vv / ss
            if imp > 0 and not (0.80 <= imp / pq <= 1.20):
                ok = False
                break
        if not ok:
            continue
        dshsum[t] += dsh
        nfunds[t] += 1


def ratio_rows(sign):
    rows = []
    for t, dsh in dshsum.items():
        if sign * dsh <= 0:
            continue
        pv = ext.get(t) or {}
        px0, px1, cur, mcap = close_px(LAST - 1, t), close_px(LAST, t), pv.get('px'), pv.get('mcap')
        if not (px0 and px1 and cur and mcap and cur > 0 and mcap > 0):
            continue
        shares_out = mcap / cur
        if shares_out <= 0:
            continue
        ratio = sign * dsh / shares_out * 100.0
        if ratio > 45.0:  # guard against stale mcap or corporate actions
            continue
        rQ = ret_between(t, LAST - 1, is_now=False)
        rS = ret_between(t, LAST, is_now=True)
        rows.append({
            't': t,
            'addShares': round(dsh, 0),
            'buy': round(dsh * px1, 0),
            'mcap': round(mcap, 0),
            'ratio': round(ratio, 3),
            'perfQ': round(rQ * 100.0, 2) if rQ is not None else None,
            'perfSince': round(rS * 100.0, 2) if rS is not None else None,
            'n': nfunds.get(t, 0),
        })
    rows.sort(key=lambda x: -x['ratio'])
    rows = rows[:20]
    for i, x in enumerate(rows, 1):
        x['rank'] = i
    return rows


buys20 = ratio_rows(1)
sells20 = ratio_rows(-1)

# ---------- 3) Institutional Consensus & Divergence ----------
def pack_cons(t):
    a = stockAgg.get(t) or [0, 0, 0, 0, 0, 0, 0]
    info = TICK_META.get(t) or {}
    return {
        't': t,
        'name': info.get('name', t),
        'sector': info.get('sector', '其他'),
        'cn': info.get('cn', 0),
        'buy': buy_n[t],
        'sell': sell_n[t],
        'new': new_n[t],
        'exit': exit_n[t],
        'net': buy_n[t] - sell_n[t],
        'v': round(a[0] / 1e8, 2),
    }

import re
all_ct = [t for t in (set(buy_n.keys()) | set(sell_n.keys()))
          if t in stockAgg and t not in ETF and re.match(r'^[A-Z]{1,5}(\.[A-Z0-9]{1,3})?$', t)]
buy_cons = sorted([pack_cons(t) for t in all_ct if buy_n[t] > sell_n[t]], key=lambda x: (-x['net'], -x['buy'], -x['v']))[:15]
sell_cons = sorted([pack_cons(t) for t in all_ct if sell_n[t] > buy_n[t]], key=lambda x: (x['net'], -x['sell'], -x['v']))[:15]
div_cons = sorted([pack_cons(t) for t in all_ct if buy_n[t] >= 10 and sell_n[t] >= 10],
                  key=lambda x: (-min(x['buy'], x['sell']), -(x['buy'] + x['sell'])))[:15]

pdates = [v['pxDate'] for v in ext.values() if v.get('pxDate')]
out = {
    'generated_at': meta['generated_at'],
    'priceDate': max(pdates) if pdates else '',
    'lastQ': QLAB[LAST],
    'prevQ': QLAB[LAST - 1],
    'funds20': funds20,
    'buys20': buys20,
    'sells20': sells20,
    'consensus': {'buyTop': buy_cons, 'sellTop': sell_cons, 'divTop': div_cons},
    'halfLife': HALF_LIFE,
    'holdW': HOLD_W,
    'tradeW': TRADE_W,
    'minQ': MIN_Q,
    'nEligible': len(funds),
}
json.dump(out, open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print(f'eligible={len(funds)} | funds20={len(funds20)} | buys20={len(buys20)} | sells20={len(sells20)} | priceDate={out["priceDate"]}', flush=True)
print('top5 funds:', [(x['name'][:26], x['score'], x['holdRet'], x['tradeRet'], x['now_ret']) for x in funds20[:5]], flush=True)
print('top5 buys:', [(x['t'], round(x['addShares']/1e4, 1), x['ratio'], x['perfQ'], x['perfSince']) for x in buys20[:5]], flush=True)
print('top5 sells:', [(x['t'], round(x['addShares']/1e4, 1), x['ratio'], x['perfQ'], x['perfSince']) for x in sells20[:5]], flush=True)
