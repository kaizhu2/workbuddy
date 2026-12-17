#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""批量更新股票池的公司数据（分部 + KPI）。

用法：
  python3 update.py --limit 40                 # 每次增量跑 40 家（优先最旧的）
  python3 update.py --stale-days 3             # 只更新 3 天以上的
  python3 update.py --codes 600519,00700,NVDA  # 指定公司
  python3 update.py --only-missing --limit 200 # 只补缺失的公司

策略（GitHub Actions 每日跑）：
  · 每天先补缺失（新纳入股票池的公司），再按 updated 时间从旧到新轮换刷新；
  · 限速：全局请求间隔 + 每公司之间 sleep，东财限流时靠 em_get 退避；
  · 全部写 segments/data/co/*.json，结束后重建 index.json 与 meta.json。
"""
import argparse
import json
import os
import sys
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone, timedelta

import emlib
import company

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.normpath(os.path.join(HERE, '..', '..', 'segments', 'data'))
CO_DIR = os.path.join(DATA, 'co')
TZ_BJ = timezone(timedelta(hours=8))


def load_universe():
    p = os.path.join(DATA, 'universe.json')
    with open(p, encoding='utf-8') as f:
        return json.load(f)


def plan(universe, args):
    stocks = universe.get('stocks') or []
    have = {}
    if os.path.isdir(CO_DIR):
        for fn in os.listdir(CO_DIR):
            if fn.endswith('.json'):
                try:
                    with open(os.path.join(CO_DIR, fn), encoding='utf-8') as f:
                        d = json.load(f)
                    have[(d.get('mkt'), d.get('code'))] = d.get('updated') or ''
                except Exception:  # noqa: BLE001
                    pass
    items = []
    for s in stocks:
        sym = emlib.parse_symbol(s['code'])
        if not sym:
            continue
        key = (sym['mkt'], sym['code'])
        items.append({'sym': sym, 'name': s.get('name'), 'updated': have.get(key)})
    if args.codes:
        want = [c.strip().upper() for c in args.codes.split(',') if c.strip()]
        items = [x for x in items if x['sym']['code'] in want or x['name'] in want]
        # 允许股票池之外的代码（兜底）
        known = {x['sym']['code'] for x in items}
        for c in want:
            if c not in known:
                sym = emlib.parse_symbol(c)
                if sym:
                    items.append({'sym': sym, 'name': None, 'updated': None})
    if args.only_missing:
        items = [x for x in items if not x['updated']]
    if args.stale_days:
        cutoff = (datetime.now(TZ_BJ) - timedelta(days=args.stale_days)).strftime('%Y-%m-%d %H:%M')
        items = [x for x in items if not x['updated'] or x['updated'] < cutoff]
    # 优先补缺失，再按最旧优先
    items.sort(key=lambda x: (x['updated'] or '0000', x['sym']['code']))
    if args.limit:
        items = items[:args.limit]
    return items


def fetch_one(item):
    sym = item['sym']
    try:
        doc = company.build_company(sym)
        path = company.save(doc, CO_DIR)
        seg = doc.get('segments') or {}
        return {'ok': True, 'code': sym['code'], 'name': doc.get('name'),
                'annual': len(seg.get('annual') or []), 'interim': len(seg.get('interim') or []),
                'kpi': len(doc.get('kpi') or {}), 'ms': doc.get('_ms')}
    except Exception as e:  # noqa: BLE001
        return {'ok': False, 'code': sym['code'], 'err': str(e)[:140]}


def build_index(universe):
    """index.json：搜索用轻量清单（名称 / 代码 / 市场 / 是否有分部数据 / 更新时间）。"""
    names = {(s['mkt'], s['code']): s for s in (universe.get('stocks') or [])}
    entries = []
    if os.path.isdir(CO_DIR):
        for fn in sorted(os.listdir(CO_DIR)):
            if not fn.endswith('.json'):
                continue
            try:
                with open(os.path.join(CO_DIR, fn), encoding='utf-8') as f:
                    d = json.load(f)
            except Exception:  # noqa: BLE001
                continue
            key = (d.get('mkt'), d.get('code'))
            u = names.get(key) or {}
            seg = d.get('segments') or {}
            prof = d.get('profile') or {}
            entries.append({
                'code': d.get('code'), 'mkt': d.get('mkt'), 'name': d.get('name'),
                'pool': u.get('in') or [],
                'industry': prof.get('industry'),
                'segAnnual': len(seg.get('annual') or []),
                'segInterim': len(seg.get('interim') or []),
                'updated': d.get('updated'),
                'file': 'co/' + fn,
            })
    # 股票池中还没抓的公司也放进索引（页面端走兜底线上抓取）
    have = {(e['mkt'], e['code']) for e in entries}
    for (mkt, code), s in names.items():
        if (mkt, code) not in have:
            sym = emlib.parse_symbol(code)
            if sym:
                entries.append({'code': sym['code'], 'mkt': sym['mkt'], 'name': s.get('name'),
                                'pool': s.get('in') or [], 'industry': None,
                                'segAnnual': 0, 'segInterim': 0, 'updated': None, 'file': None})
    entries.sort(key=lambda e: (e['mkt'], e['code']))
    idx = {'asof': datetime.now(TZ_BJ).strftime('%Y-%m-%d %H:%M'), 'count': len(entries), 'items': entries}
    with open(os.path.join(DATA, 'index.json'), 'w', encoding='utf-8') as f:
        json.dump(idx, f, ensure_ascii=False, separators=(',', ':'))
        f.write('\n')
    return idx


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--limit', type=int, default=0)
    ap.add_argument('--stale-days', type=int, default=0)
    ap.add_argument('--codes', default='')
    ap.add_argument('--only-missing', action='store_true')
    ap.add_argument('--workers', type=int, default=4)
    ap.add_argument('--skip-fetch', action='store_true', help='只重建索引')
    args = ap.parse_args()

    os.makedirs(CO_DIR, exist_ok=True)
    universe = load_universe()
    items = plan(universe, args)
    print('plan: %d companies (workers=%d)' % (len(items), args.workers), flush=True)

    ok = bad = 0
    if not args.skip_fetch:
        # 限速抓取：线程池小 + 公司间 sleep，避免触发东财限流
        with ThreadPoolExecutor(max_workers=max(1, args.workers)) as ex:
            futs = [ex.submit(fetch_one, it) for it in items]
            for fu in as_completed(futs):
                r = fu.result()
                if r['ok']:
                    ok += 1
                    print('OK  %s %s annual=%d interim=%d kpi=%d %dms'
                          % (r['code'], r['name'], r['annual'], r['interim'], r['kpi'], r['ms']), flush=True)
                else:
                    bad += 1
                    print('ERR %s %s' % (r['code'], r['err']), flush=True)
                time.sleep(0.4)

    idx = build_index(universe)
    with open(os.path.join(DATA, 'meta.json'), 'w', encoding='utf-8') as f:
        json.dump({'generated': datetime.now(TZ_BJ).strftime('%Y-%m-%d %H:%M'),
                   'companies': idx['count'], 'ok': ok, 'failed': bad}, f, ensure_ascii=False, indent=1)
        f.write('\n')
    print('done ok=%d bad=%d index=%d' % (ok, bad, idx['count']), flush=True)
    return 0 if bad == 0 else 1


if __name__ == '__main__':
    sys.exit(main())
