#!/usr/bin/env python3
"""Generate longshort/live_config.js and longshort/ledger.json seed from the current
offline snapshot data.js.  This is a ONE-TIME migration step:

  - live_config.js  : strategy *configuration* (pair pool / relationships,
                      factor-model weights from the training period, crowding
                      & fundamentals reference tables with explicit as-of
                      dates, frozen backtest evidence).  No daily data.
  - ledger.json     : the live trading ledger, seeded with the open positions
                      recorded in the snapshot so the web pipeline continues
                      the same book.
"""
import json, time

SRC = '/workspace/workbuddy/longshort/data.js'
OUT = '/workspace/workbuddy/longshort'

s = open(SRC).read()
D = json.loads(s[s.index('=')+1:].strip().rstrip(';'))

cfg = {
    '_comment': 'Strategy CONFIG only - all numbers (prices/factors/scores/signals) are computed in the browser from web-fetched data by live_engine.js. bt/lsfac.ic/combo & lofac.ic/combo/deploy are frozen research artifacts, as requested.',
    'version': 1,
    'built': D['asof'],
    'asof_bootstrap': D['asof'],
    'params': D['pos']['params'],
    'fname': D['fname'],
    'lsfac': {k: D['lsfac'][k] for k in ('factors', 'weights', 'sign', 'maxhold', 'fwd_h', 'entry_z')},
    'loFactors': D['lofac']['deploy']['factors'],
    'lsfac_research': D['lsfac'],
    'lofac_research': D['lofac'],
    'crowd_date': D['flow']['sfc_date'] if D.get('flow') else None,
    'crowd': {},
    'fund_date': D['asof'],
    'fund': {},
    'uni': {},
    'pool': {},
    'meta': D['meta'],
    'bt': D['bt'],
}

SC = D['shape']['scols']
IX = {k: i for i, k in enumerate(SC)}
CI = {k: i for i, k in enumerate(D['shape']['cols'])}

# ---- crowd (SFC short-interest reference, weekly, as-of crowd_date) ----
for st in (D.get('flow') or {}).get('stocks', []):
    cfg['crowd'][st['code']] = [st.get('si'), st.get('d2c'), st.get('nsf'),
                                st.get('sichg'), st.get('sb'), st.get('ok', True)]

# ---- fundamentals reference (as-of fund_date) ----
seen = {}
for sec in ('lonly',):
    for k, v in D['lonly'].items():
        if k.endswith('__meta') or not isinstance(v, list):
            continue
        for p in v:
            seen[p['code']] = p
for r in D['shape']['rows']:
    for leg in (r[CI['lg']], r[CI['sh']]):
        c = leg[IX['code']]
        seen.setdefault(c, {'code': c})
        g = seen[c]
        for f, col in (('pb', 'pb'), ('pe', 'pe'), ('roe', 'roe'), ('gm', 'gm'), ('dy', 'dy')):
            if g.get(f) is None and leg[IX[col]] is not None:
                g[f] = leg[IX[col]]
for c, g in seen.items():
    cfg['fund'][c] = [g.get('pe'), g.get('pb'), g.get('roe'), g.get('gm'), g.get('dy'),
                      g.get('pe_fwd'), g.get('pe_pct'), g.get('em'), g.get('dte')]

# ---- universe: [name, ind, sec, adv_ref, ln, sn, short_ok, sc_ref] ----
cfg['uni'] = D['universe']

# ---- pair pool: relationships only (first 10 fields of each entry, minus idx) ----
for c, p in D['pairs'].items():
    cfg['pool'][c] = {
        'long': [[e[1], e[2], e[3], e[4], e[5], e[6], e[7], e[8], e[9]] for e in p['long']],
        'short': [[e[1], e[2], e[3], e[4], e[5], e[6], e[7], e[8], e[9]] for e in p['short']],
        'lt': [[a[0], a[1]] for a in p.get('lt', [])],
        'st': [[a[0], a[1]] for a in p.get('st', [])],
    }

body = 'window.STOCK_CFG=' + json.dumps(cfg, ensure_ascii=False, separators=(',', ':')) + ';\n'
open(f'{OUT}/live_config.js', 'w').write(body)
print('live_config.js', len(body)//1024, 'KB')

# ---- ledger seed from snapshot open positions ----
COLS = D['pos']['cols']
trades = []
for r in D['pos']['rows']:
    t = {COLS[i]: r[i] for i in range(len(COLS))}
    trades.append(t)
ledger = {
    'version': 1,
    'seeded_from': 'snapshot ' + D['asof'],
    'start_date': D['pos']['start_date'],
    'first_batch': D['pos']['first_batch'],
    'n_batches': D['pos']['n_batches'],
    'last_update_date': D['pos']['asof'],
    'trades': trades,
    'curve': D['pos']['curve'],
    'ls_days': D['pos']['stats']['LS']['days'] or 1,
    'lo_days': D['pos']['stats']['LO']['days'] or 1,
}
lj = json.dumps(ledger, ensure_ascii=False, separators=(',', ':'))
open(f'{OUT}/ledger.json', 'w').write(lj)
print('ledger.json', len(lj)//1024, 'KB,', len(trades), 'trades')
