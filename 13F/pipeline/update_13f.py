#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""13F incremental updater (used by GitHub Actions update-13f.yml):
1) Detect new 13F-HR / 13F-HR/A filings per fund via SEC EDGAR submissions (handling entity continuity & amendments);
2) Parse & merge equity-only holdings (excluding Put/Call options & PRN bonds) + auto-fix 1000x unit errors;
3) ALWAYS refresh latest Yahoo Finance split-adjusted prices, total-return adjclose, split factors sf, quoteType,
   and Nasdaq MarketCap for active tickers (so '季末至今' & split adjustments NEVER go stale even between filing seasons!);
4) Two-pass rebuild of data.js with embedded analytics;
5) Write update_report.json for the front-end dialog.
"""
import json, gzip, os, sys, re, datetime, concurrent.futures, subprocess, shutil, statistics
from collections import defaultdict

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import lib_sec, fetch_px

TOOL = os.path.abspath(os.path.join(HERE, '..'))
RAWGZ = os.path.join(HERE, 'holdings_raw.json.gz')
REPORT = os.path.join(TOOL, 'update_report.json')
NOW = datetime.datetime.now().strftime('%Y-%m-%d %H:%M')


def load_raw():
    return json.load(gzip.open(RAWGZ, 'rt', encoding='utf-8'))


def save_raw(raw):
    tmp = RAWGZ + '.tmp'
    with gzip.open(tmp, 'wt', encoding='utf-8', compresslevel=6) as f:
        json.dump(raw, f, ensure_ascii=False, separators=(',', ':'))
    os.replace(tmp, RAWGZ)


def canon_map():
    return json.load(gzip.open(os.path.join(HERE, 'cusip_map_named.json.gz'), 'rt', encoding='utf-8'))


def main():
    raw = load_raw()
    cmap = canon_map()
    pre_quarters = sorted({q for _, f in raw.items() for q in f.get('quarters', {})})
    old_window = pre_quarters[-12:]
    min_q = old_window[-2] if len(old_window) >= 2 else '2025-12-31'
    print('funds in raw:', len(raw), '| window:', old_window[0], '..', old_window[-1], flush=True)

    # ---- 1) detect new filings or amendments per fund ----
    def detect(cik, fr):
        have_q = set(fr.get('quarters', {}))
        last_date = fr.get('date', '')
        out = {}
        constituent_ciks = lib_sec.ENTITY_CIKS.get(str(cik), [str(cik)])
        by_q = defaultdict(list)
        for cc in constituent_ciks:
            for grp in lib_sec.pick_filings(int(cc), fresh=True, min_quarter=min_q):
                by_q[grp['quarter']].extend(grp['filings'])
        for q, fls in by_q.items():
            max_fd = max(x['filed'] for x in fls)
            if q not in have_q or max_fd > last_date:
                fls_sorted = sorted(fls, key=lambda x: (x['filed'], 0 if x['form'] == '13F-HR' else 1, x['acc']))
                out[q] = {'quarter': q, 'filings': fls_sorted, 'filed': max_fd}
        return cik, out

    newq = {}
    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as ex:
        futs = {ex.submit(detect, cik, fr): cik for cik, fr in raw.items()}
        for i, fut in enumerate(concurrent.futures.as_completed(futs), 1):
            cik = futs[fut]
            try:
                _, nd = fut.result()
                for q, fl in nd.items():
                    newq.setdefault(cik, {})[q] = fl
            except Exception as e:
                print('detect ERR', cik, e, flush=True)
            if i % 60 == 0:
                print('checked', i, '/', len(raw), 'funds', flush=True)

    print('funds with new filings/amendments:', len(newq), flush=True)

    # ---- 2) parse & merge new filings ----
    updated = []
    if newq:
        def parse_one(cik, q, fl):
            # Group by constituent CIK so each sub-entity merges its own amendments, then combine
            by_cc = defaultdict(list)
            for x in fl['filings']:
                by_cc[x.get('cik', int(cik))].append(x)
            combined = []
            for cc, lst in by_cc.items():
                combined.extend(lib_sec.parse_filing(cc, {'filings': lst}))
            # Aggregate by CUSIP
            agg = {}
            for r in combined:
                c = r['c']
                slot = agg.get(c)
                if slot:
                    slot['v'] += r['v']
                    slot['s'] += r['s']
                else:
                    agg[c] = dict(r)
            rows = sorted(agg.values(), key=lambda x: -x['v'])
            return cik, q, rows, fl['filed']

        with concurrent.futures.ThreadPoolExecutor(max_workers=6) as ex:
            futs = [ex.submit(parse_one, cik, q, fl) for cik, qs in newq.items() for q, fl in qs.items()]
            for fut in concurrent.futures.as_completed(futs):
                cik, q, rows, filed = fut.result()
                if rows:
                    fr = raw[cik]
                    fr['quarters'][q] = rows
                    fr['date'] = max(fr.get('date', ''), filed)
                    updated.append({
                        'id': fr.get('id', ''), 'name': fr.get('name', ''),
                        'cik': cik, 'period': q,
                        'qlabel': f'{q[:4]}Q{(int(q[5:7]) - 1) // 3 + 1}',
                        'filingDate': filed,
                    })
        updated.sort(key=lambda x: (x['period'], x['name']))
        print('parsed quarters merged:', len(updated), flush=True)

    # ---- 3) Refresh Yahoo Finance split-adjusted prices, splits & Nasdaq mcap ----
    allq = sorted({q for _, f in raw.items() for q in f.get('quarters', {})})
    target = allq[-12:]
    ext = json.load(open(os.path.join(HERE, 'prices_ext.json'), encoding='utf-8')) if os.path.exists(os.path.join(HERE, 'prices_ext.json')) else {}

    # Collect active tickers by latest-quarter value
    def canon(c):
        m = cmap.get(c) or {}
        return str(m.get('t') or '').upper().replace('/', '.').replace('-', '.')

    t_val = defaultdict(float)
    for _, f in raw.items():
        for q in target[-2:]:
            for r in f.get('quarters', {}).get(q, []):
                t = canon(r['c'])
                if t and re.match(r'^[A-Z]{1,6}(\.[A-Z0-9]{1,3})?$', t) and t not in ('CASH', 'CASHUSD'):
                    t_val[t] += float(r.get('v') or 0)

    # Refresh top tickers (top 2000 by institutional value cover >99.5% of AUM) + any ticker missing target prices
    ranked_t = sorted(t_val.keys(), key=lambda t: -t_val[t])
    refresh_set = set(ranked_t[:2200])
    if target != old_window:
        refresh_set |= set(ext.keys())
    # Refresh bulk Nasdaq Screener (mcap for all 7000+ US stocks in 1 request)
    nq_mcap = fetch_px.refresh_nasdaq_screener()
    print(f'Nasdaq screener mcap loaded: {len(nq_mcap)} stocks | refreshing Yahoo prices/splits for {len(refresh_set)} tickers...', flush=True)

    def fetch_one(t):
        yf = fetch_px.fetch_yf_chart(t, target)
        nq = nq_mcap.get(t) or {}
        prev = ext.get(t) or {}
        mcap = nq.get('mcap') or prev.get('mcap')
        if yf:
            entry = {
                'q': yf['q'],
                'adjq': yf['adjq'],
                'sf': yf['sf'],
                'splits': yf['splits'],
                'px': yf['px'] or nq.get('px') or prev.get('px'),
                'mcap': mcap,
                'pxDate': yf['pxDate'],
                'qtype': yf['qtype'] or prev.get('qtype', ''),
            }
            return t, entry
        if nq.get('px') or mcap:
            prev['px'] = nq.get('px') or prev.get('px')
            prev['mcap'] = mcap
            return t, prev
        return t, None

    done = 0
    with concurrent.futures.ThreadPoolExecutor(max_workers=14) as ex2:
        futs = {ex2.submit(fetch_one, t): t for t in sorted(refresh_set)}
        for fut in concurrent.futures.as_completed(futs):
            t = futs[fut]
            try:
                tt, entry = fut.result()
                if entry and any(x is not None for x in (entry.get('q') or [])):
                    ext[tt] = entry
            except Exception:
                pass
            done += 1
            if done % 300 == 0:
                print('  prices', done, '/', len(refresh_set), flush=True)

    json.dump(ext, open(os.path.join(HERE, 'prices_ext.json'), 'w', encoding='utf-8'))
    json.dump({t: v['q'][-12:] for t, v in ext.items() if len(v.get('q') or []) == 12},
              open(os.path.join(HERE, 'prices.json'), 'w', encoding='utf-8'))

    if updated:
        save_raw(raw)

    # ---- 4) two-pass build ----
    ap = os.path.join(HERE, 'analytics.json')
    apb = ap + '.bak'
    if os.path.exists(ap):
        shutil.move(ap, apb)
    for step_name, script in [('build pass1', 'build_data.py'), ('analytics', 'compute_analytics.py'), ('build pass2', 'build_data.py')]:
        r = subprocess.run([sys.executable, os.path.join(HERE, script)], capture_output=True, text=True)
        print(f'[{step_name}]', r.stdout[-600:], r.stderr[-400:], flush=True)
        if r.returncode != 0:
            raise SystemExit(f'{step_name} failed')
    if os.path.exists(apb):
        os.remove(apb)

    # ---- 5) write update_report.json ----
    json.dump({
        'tool': '13F', 'generated_at': NOW, 'updated': updated, 'window': target,
    }, open(REPORT, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print('DONE 13F update:', len(updated), 'new quarters; window', target[0], '..', target[-1], flush=True)


if __name__ == '__main__':
    main()
