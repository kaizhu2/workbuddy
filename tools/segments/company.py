#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""单公司数据组装：分部历史（12 年 + 12 季）+ 核心KPI + 公司概况 → 一个 JSON。

用法：
  python3 company.py 600519 [out_dir]
输出文件名：{mkt}_{code}.json，如 A_600519.SH.json / HK_00700.HK.json / US_NVDA.json
"""
import json
import os
import sys
import time
from datetime import datetime, timezone, timedelta

import emlib
import segments as seg
import kpi as kp

TZ_BJ = timezone(timedelta(hours=8))


def now_bj():
    return datetime.now(TZ_BJ).strftime('%Y-%m-%d %H:%M')


def compute_yoy(series):
    """给 series（annual / interim）每个期间补各分部同比：
       yoy: {name: pct}，仅同名（宽松匹配）分部；缺失留空。"""
    for i, p in enumerate(series):
        p['yoy'] = {}
        if i == 0:
            continue
        # 找到上一年同「财年季度位置」的期间
        prev = None
        for q in series[:i]:
            if q.get('fqPos') == p.get('fqPos') and p['fy'] - q['fy'] == 1:
                prev = q
        if prev is None:
            continue
        pv = {}
        for x in prev['parts']:
            pv[seg._norm_key(x['name'])] = pv.get(seg._norm_key(x['name']), 0.0) + x['value']
        for x in p['parts']:
            base = pv.get(seg._norm_key(x['name']))
            if base and base > 0 and x['value'] > 0:
                p['yoy'][x['name']] = round((x['value'] / base - 1) * 100, 1)
    return series


def build_company(sym, fx=None):
    fx = fx or emlib.fx_rates()
    seg_ccy = kp.fin_ccy(sym) if sym['mkt'] == 'HK' else None

    t0 = time.time()
    series = seg.fetch_series(sym, ccy=seg_ccy)
    kp_data = kp.fetch_kpi(sym, fx=fx, seg_ccy=seg_ccy)
    prof = kp_data.get('profile') or {}
    fin = kp_data.get('fin') or {}
    quote = kp_data.get('quote') or {}
    val = kp_data.get('valuation') or {}

    if series is None:
        series = {'unit': emlib.CCY_UNIT.get(seg_ccy or emlib.CCY_NAME[sym['mkt']], ''),
                  'annual': [], 'interim': [], 'events': [], 'hasQuarterly': False,
                  'source': None, 'ccy': seg_ccy or emlib.CCY_NAME[sym['mkt']]}
    series['ccy'] = seg_ccy or emlib.CCY_NAME[sym['mkt']]

    # fqPos：财年内位置（annual=4），YoY 匹配用
    for lst in (series['annual'], series['interim']):
        for p in lst:
            p['fy'] = int(p['label'].replace('FY', '').split('Q')[0].split('H')[0])
            if 'Q' in p['label']:
                p['fqPos'] = int(p['label'].split('Q')[1])
            elif 'H' in p['label']:
                p['fqPos'] = int(p['label'].split('H')[1]) * 2
            else:
                p['fqPos'] = 4
    compute_yoy(series['annual'])
    compute_yoy(series['interim'])

    doc = {
        'v': 1,
        'updated': now_bj(),
        'mkt': sym['mkt'],
        'code': sym['code'],
        'name': quote.get('name') or prof.get('orgName') or sym['code'],
        'nameEn': prof.get('nameEn'),
        'profile': {k: v for k, v in prof.items() if k != 'orgName'},
        'quote': {k: quote.get(k) for k in ('price', 'prev', 'chgPct', 'mcap', 'floatMcap',
                                            'high52', 'low52', 'turnoverPct')},
        'valuation': {k: val.get(k) for k in ('pe', 'pb', 'ps')},
        'kpi': fin.get('kpi') or {},
        'finMeta': fin.get('meta') or {},
        'segments': series,
        'fx': fx,
        '_ms': round((time.time() - t0) * 1000),
    }
    return doc


def fname(sym):
    return '%s_%s.json' % (sym['mkt'], sym['code'])


def save(doc, out_dir):
    sym = {'mkt': doc['mkt'], 'code': doc['code']}
    path = os.path.join(out_dir, fname(sym))
    tmp = path + '.tmp'
    with open(tmp, 'w', encoding='utf-8') as f:
        json.dump(doc, f, ensure_ascii=False, separators=(',', ':'))
        f.write('\n')
    os.replace(tmp, path)
    return path


if __name__ == '__main__':
    code = sys.argv[1] if len(sys.argv) > 1 else '600519'
    out_dir = sys.argv[2] if len(sys.argv) > 2 else os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))), 'onepager', 'data', 'co')
    sym = emlib.parse_symbol(code)
    if not sym:
        print('无法解析代码:', code)
        sys.exit(1)
    os.makedirs(out_dir, exist_ok=True)
    doc = build_company(sym)
    path = save(doc, out_dir)
    print('saved', path, 'segments annual', len((doc.get('segments') or {}).get('annual') or []),
          'interim', len((doc.get('segments') or {}).get('interim') or []),
          'kpi', len(doc.get('kpi') or {}), 'ms', doc['_ms'])
