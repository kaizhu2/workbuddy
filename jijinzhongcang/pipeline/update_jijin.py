#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""jijinzhongcang incremental updater (used by GitHub Actions update-jijin.yml):
1) Detect newly disclosed quarterly reports for public funds (pingzhongdata -> jjcc + pub + nav);
2) Refresh private fund holdings (RPT_F10_EH_FREEHOLDERS) for latest 2 quarters (or new window);
3) Full-history qfq price refresh across all 12 quarters + live now/cap/sh_tot + split factors sf
   (prevents qfq split/dividend drift between cached historical prices and live prices!);
4) Recompute skill (incl. exited positions), accum (split-adjusted), consensus;
5) Write data.js and update_report.json.
"""
import json, os, sys, datetime, concurrent.futures, statistics
from collections import defaultdict

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import lib_jj as JJ

TOOL = os.path.abspath(HERE + '/..')
DATA = TOOL + '/data.js'
REPORT = TOOL + '/update_report.json'
PRE = len('window.JJ_DATA=')
NOW = datetime.datetime.now()
NOWS = NOW.strftime('%Y-%m-%d %H:%M')


def main():
    s = open(DATA, encoding='utf-8').read()
    d = json.loads(s[PRE:-1])
    meta = d['meta']
    pub_funds = [f for f in d['funds'] if f.get('tag') != 'pm']
    pm_funds_old = [f for f in d['funds'] if f.get('tag') == 'pm']
    print('public funds:', len(pub_funds), '| private funds:', len(pm_funds_old),
          '| quarters:', meta['quarters'][0], '..', meta['quarters'][-1], flush=True)

    # ---- 1) detect new disclosures for public funds ----
    codes = [f['code'] for f in pub_funds]
    pzd = {}
    def one(code):
        return code, JJ.fetch_pingzhongdata(code)
    with concurrent.futures.ThreadPoolExecutor(max_workers=12) as ex:
        futs = {ex.submit(one, c): c for c in codes}
        done = 0
        for fut in concurrent.futures.as_completed(futs):
            c = futs[fut]
            try:
                pzd[c] = fut.result()[1]
            except Exception:
                pzd[c] = None
            done += 1
            if done % 150 == 0:
                print('pingzhongdata', done, '/', len(codes), flush=True)

    newq = {}
    for f in pub_funds:
        p = pzd.get(f['code'])
        if not p or not p.get('asset'):
            continue
        cats = p['asset'].get('categories') or []
        if not cats:
            continue
        latest = max(cats)
        if str(latest) > str(f.get('updated', '')) and f['code'] not in newq:
            newq[f['code']] = {'end': str(latest)}
    print('public funds with newly disclosed quarters:', len(newq), flush=True)

    updated = []
    if newq:
        def fetch_fund(code, info):
            end = info['end']
            year = int(end[:4])
            boxes = JJ.fetch_jjcc(code, year)
            box = next((b for b in boxes if b['end'] == end), None) or (boxes[0] if boxes else None)
            nw = (pzd.get(code) or {}).get('nw') or []
            if isinstance(nw, dict):
                nw = [nw]
            if not isinstance(nw, list):
                nw = []
            nw = [pt for pt in nw if isinstance(pt, dict)]
            return code, end, box, nw

        with concurrent.futures.ThreadPoolExecutor(max_workers=8) as ex:
            futs = [ex.submit(fetch_fund, c, info) for c, info in newq.items()]
            for done, fut in enumerate(concurrent.futures.as_completed(futs), 1):
                code, end, box, nw = fut.result()
                if done % 50 == 0:
                    print('jjcc', done, '/', len(newq), flush=True)
                if not box:
                    continue
                f = next((x for x in pub_funds if x['code'] == code), None)
                if not f:
                    continue
                lab = f'{end[:4]}Q{(int(end[5:7]) - 1) // 3 + 1}'
                f['quarters'][lab] = {'end': end, 'h': box['h']}
                f['updated'] = end
                f['hk'] = round(sum(x['r'] for x in box['h'] if len(x['code']) == 5 and x['code'].isdigit()), 2)
                pubinfo = JJ.report_pubinfo(code, end)
                if pubinfo and pubinfo.get('pub'):
                    f['pub'] = pubinfo['pub']
                    f['pubtitle'] = pubinfo.get('title', '')
                endd = JJ.parse_date(end)
                cand = [(pt['x'], pt['y']) for pt in nw if pt.get('x')]
                best = None
                for ts, y in cand:
                    dt = datetime.date.fromtimestamp(ts / 1000)
                    if dt <= endd and (endd - dt).days <= 15 and (best is None or dt > best[0]):
                        best = (dt, y)
                if best:
                    f['navq'][lab] = best[1]
                navs = f.get('navs') or []
                if navs and cand:
                    lastd = JJ.parse_date(navs[-1][0])
                    addpts = {}
                    for ts, y in cand:
                        dt = datetime.date.fromtimestamp(ts / 1000)
                        if dt > lastd:
                            wk = dt.strftime('%G-W%V')
                            addpts[wk] = [dt.isoformat(), y]
                    for k in sorted(addpts, key=lambda k: addpts[k][0]):
                        navs.append(addpts[k])
                    f['navs'] = navs[-140:]
                updated.append({'code': code, 'name': f['name'], 'period': end, 'qlabel': lab})
        print('public funds updated:', len(updated), flush=True)

    # ---- 2) quarter window + refresh private funds when window shifts or weekly ----
    allq = sorted({lab for f in pub_funds for lab in f.get('quarters', {})})[-12:]
    window_changed = (allq != meta['quarters'])
    meta['quarters'] = allq
    meta['latest'] = allq[-1]
    meta['prev'] = allq[-2]
    NOWQ = JJ.next_quarter(allq[-1])

    if window_changed or not pm_funds_old or os.environ.get('REFRESH_PM') == '1':
        print('refreshing private fund holdings (12 quarters)...', flush=True)
        pm_new = JJ.fetch_private_holdings(allq, max_managers=180)
        if pm_new:
            d['funds'] = pub_funds + pm_new
            d['funds'].sort(key=lambda f: (-f.get('scale', 0), f['code']))
            print('private funds refreshed:', len(pm_new), flush=True)
    else:
        d['funds'] = pub_funds + pm_funds_old

    # Ensure all stocks held in window exist in d['stocks']
    st = d['stocks']
    new_codes = []
    imp_vals = defaultdict(lambda: defaultdict(list))
    for f in d['funds']:
        for q, box in f.get('quarters', {}).items():
            if q not in allq:
                continue
            for h in box.get('h', []):
                c = h['code']
                if c not in st:
                    hk = (len(c) == 5 and c.isdigit())
                    st[c] = {'name': h['name'], 'hk': hk, 'em': '', 'gics': '其他', 'p': {}, 'now': None, 'cap': None}
                    new_codes.append((c, hk))
                if h['s'] > 0 and h['v'] > 0:
                    imp_vals[c][q].append(h['v'] / h['s'])
    if new_codes:
        a_new = [c for c, hk in new_codes if not hk]
        h_new = [c for c, hk in new_codes if hk]
        if a_new:
            for c, em in JJ.em_industry_a(a_new).items():
                if c in st and em:
                    st[c]['em'] = em
                    st[c]['gics'] = JJ.em_to_gics(em)
        if h_new:
            for c, em in JJ.em_industry_hk(h_new).items():
                if c in st and em:
                    st[c]['em'] = em
                    st[c]['gics'] = JJ.em_to_gics(em)

    # ---- 3) FULL-HISTORY qfq price refresh + live quotes + split factors ----
    # Full qfq refresh guarantees identical split/dividend basis between p[q] and now!
    allcodes = [(c, bool(sm.get('hk'))) for c, sm in st.items()]
    print('refreshing full 12-quarter qfq klines for', len(allcodes), 'stocks...', flush=True)
    def one_kline(item):
        c, hk = item
        day = JJ.kline_map(c, hk, 'day', 640)
        week = JJ.kline_map(c, hk, 'week', 220)
        merged = dict(week)
        merged.update(day)
        return c, merged
    prices = {}
    with concurrent.futures.ThreadPoolExecutor(max_workers=20) as ex:
        for i, (c, series) in enumerate(ex.map(one_kline, allcodes), 1):
            if series:
                dates = sorted(series)
                pm = {}
                for q in allq:
                    end = JJ.qend(q)
                    cand = [dt for dt in dates if dt <= end]
                    if cand:
                        pm[q] = round(series[cand[-1]], 3)
                if pm:
                    prices[c] = pm
            if i % 400 == 0:
                print('  kline', i, '/', len(allcodes), flush=True)

    qm = JJ.batch_quotes([JJ.tx_prefix(c, hk) for c, hk in allcodes])
    for c, sm in st.items():
        pm = prices.get(c)
        if pm:
            sm['p'] = pm
        else:
            sm.setdefault('p', {})
        q = qm.get(c)
        if q:
            if q.get('px'):
                sm['p'][NOWQ] = q['px']
                sm['now'] = q['px']
            if q.get('cap'):
                sm['cap'] = q['cap']
            if q.get('sh_tot'):
                sm['sh_tot'] = q['sh_tot']
    print('prices refreshed:', len(prices), 'klines,', len(qm), 'quotes; NOWQ', NOWQ, flush=True)

    imp_med = {c: {q: statistics.median(vs) for q, vs in qm2.items()} for c, qm2 in imp_vals.items()}
    sf_map = JJ.compute_split_factors(allcodes, allq, imp_by_code=imp_med, prices=prices)
    for c, sm in st.items():
        if c in sf_map:
            sm['sf'] = sf_map[c]
        else:
            sm.pop('sf', None)
    print('split factors updated:', len(sf_map), 'stocks', flush=True)

    # ---- 4) recompute skill, accum, consensus ----
    meta['fx'] = {'HKDCNY': JJ.hkdcny_rate()}
    meta['n_funds'] = len(d['funds'])
    meta['n_stocks'] = len(st)
    u = meta.get('universe') or {}
    u['n_a'] = sum(1 for f in d['funds'] if f.get('tag') == 'a')
    u['n_hk'] = sum(1 for f in d['funds'] if f.get('tag') == 'hk')
    u['n_pm'] = sum(1 for f in d['funds'] if f.get('tag') == 'pm')
    meta['universe'] = u

    skill, total, nowq = JJ.compute_skill(d, include_tags=('a', 'hk'))
    meta['skill'] = skill
    meta['skill_note'] = {
        'method': '双维度百分位综合：持仓表现 = 季度末披露持仓(按占净值比加权)在验证期的平均涨跌；'
                  '调仓收益 = Δ占净值比(pp)为权重乘验证区间涨跌(含退出清仓，减持反向计收益)；'
                  '综合得分 = 50% 持仓表现分位 + 50% 调仓收益分位，近期季度指数衰减加权(半衰期4季)，纳入最新季度至今表现',
        'min_q': JJ.MIN_Q, 'total_funds': total, 'half_life': JJ.HALF,
        'hold_w': JJ.HOLD_W, 'trade_w': JJ.TRADE_W, 'latest': allq[-1],
        'now_ret_label': allq[-1] + '调仓至今', 'cov_min_pp': JJ.MIN_COV,
    }
    acc = JJ.compute_accum(d)
    meta['accum'] = acc
    meta['accum_note'] = acc['note']
    meta['consensus'] = JJ.compute_consensus(d)
    meta['generated_at'] = NOWS

    open(DATA, 'w', encoding='utf-8').write('window.JJ_DATA=' + json.dumps(d, ensure_ascii=False, separators=(',', ':')) + ';')
    json.dump({
        'tool': 'jijin', 'generated_at': NOWS, 'nowQ': NOWQ,
        'updated': updated, 'window': allq,
    }, open(REPORT, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print('DONE updated', len(updated), '| skill funds', total, '| NOWQ', nowq)


if __name__ == '__main__':
    main()
