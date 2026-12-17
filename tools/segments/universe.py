#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""构建股票池：港股通 + 沪深300 + 创业板指 + 科创50 + 标普500 + 纳斯达克100，去重、去 ETF。

数据源：
  A股指数成分   中证指数官网 cons.xls（000300 / 399006 / 000688）
  港股通        东财 push2 clist fs=b:DLMK0146(沪) + b:DLMK0144(深)
  标普500       slickcharts 成分表
  纳斯达克100   nasdaq.com 官方 API

输出 segments/data/universe.json：
  { asof, sources, indices: {tag: {code, name, count}}, stocks: [{mkt, code, name, in:[...]}] }

兜底：任一来源失败时保留旧文件对应指数的成分并记录 error；股票池之外的股票
由页面端「任意代码线上抓取」兜底（与 skill 文档一致），不依赖股票池。
"""
import io
import json
import os
import re
import sys
from datetime import datetime, timezone, timedelta

import emlib

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.normpath(os.path.join(HERE, '..', '..', 'segments', 'data', 'universe.json'))
TZ_BJ = timezone(timedelta(hours=8))

INDICES = [
    ('HKCONNECT', '港股通', None),
    ('HS300', '沪深300', '000300'),
    ('ChiNext', '创业板指', None),
    ('STAR50', '科创50', '000688'),
    ('SPX500', '标普500', None),
    ('NDX100', '纳斯达克100', None),
]

ETF_RE = re.compile(r'ETF|LOF|REIT|基金|份额', re.I)


def a_suffix(code, exchange):
    if '深圳' in str(exchange):
        return code + '.SZ'
    if '上海' in str(exchange):
        return code + '.SH'
    return code + ('.SH' if code[0] == '6' else ('.BJ' if code[0] in '48' else '.SZ'))


def csindex_cons(code):
    import pandas as pd
    url = 'https://oss-ch.csindex.com.cn/static/html/csindex/public/uploads/file/autofile/cons/%scons.xls' % code
    data = emlib.http_bytes(url, timeout=30)
    df = pd.read_excel(io.BytesIO(data))
    cols = list(df.columns)

    def col(*keys):
        for c in cols:
            if all(k in str(c) for k in keys):
                return c
        return None

    c_code = col('成份券代码') or col('成分券代码')
    c_name = col('成份券名称') or col('成分券名称')
    c_ex = col('交易所')
    if c_code is None:
        raise RuntimeError('csindex xls 列名变化: %s' % cols[:5])
    out = []
    for _, r in df.iterrows():
        c = str(r.get(c_code)).strip().zfill(6)
        if not c.isdigit():
            continue
        out.append((c, str(r.get(c_name) or ''), a_suffix(c, r.get(c_ex) if c_ex else None)))
    return out


def hk_connect():
    out = []
    for fs in ('b:DLMK0146', 'b:DLMK0144'):
        for code, name in emlib.clist(fs, fields='f12,f14', page_size=100, max_pages=10):
            code = code.zfill(5)
            out.append((code, name))
    # 去重（沪深两条通道重复）
    seen = set()
    ded = []
    for c, n in out:
        if c in seen:
            continue
        seen.add(c)
        ded.append((c, n))
    return ded


def spx500():
    import pandas as pd
    txt = emlib.http_text('https://www.slickcharts.com/sp500', timeout=30, tries=3)
    tables = pd.read_html(io.StringIO(txt))
    for df in tables:
        cols = [str(c) for c in df.columns]
        if any('Symbol' in c for c in cols):
            sym_col = next(c for c in cols if 'Symbol' in c)
            name_col = next((c for c in cols if 'Company' in c), None)
            out = []
            for _, r in df.iterrows():
                sym = str(r.get(sym_col) or '').strip().upper()
                if not sym or '.' not in sym and not sym.isalpha():
                    continue
                out.append((sym, str(r.get(name_col) or '') if name_col else ''))
            return out
    return []


def ndx100():
    url = 'https://api.nasdaq.com/api/quote/list-type/nasdaq100'
    j = emlib.http_json(url, timeout=25, tries=3,
                        headers={'Accept': 'application/json',
                                 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120'})
    rows = (((j.get('data') or {}).get('data') or {}).get('rows')) or []
    out = []
    for r in rows:
        sym = str(r.get('symbol') or '').strip().upper()
        if sym:
            out.append((sym, str(r.get('companyName') or '')))
    return out


def us_code_norm(sym):
    return sym.replace('.', '-')


def main():
    errors = {}
    stocks = {}   # key (mkt, code) -> dict
    got = {}

    # 上一次的股票池：某来源失败时保留旧成员，避免成分清单被部分清空
    old = {}
    try:
        with open(OUT, encoding='utf-8') as f:
            old = {s['mkt'] + '|' + s['code']: s for s in json.load(f).get('stocks') or []}
    except Exception:  # noqa: BLE001
        pass

    def add(tag, mkt, code, name):
        k = (mkt, code)
        if k not in stocks:
            stocks[k] = {'mkt': mkt, 'code': code, 'name': name, 'in': []}
        if tag not in stocks[k]['in']:
            stocks[k]['in'].append(tag)

    for tag, name, csi in INDICES:
        try:
            if tag == 'HKCONNECT':
                rows = [(None, c, n) for c, n in hk_connect()]
            elif tag == 'SPX500':
                rows = [(None, c, n) for c, n in spx500()]
            elif tag == 'NDX100':
                rows = [(None, c, n) for c, n in ndx100()]
            elif tag == 'ChiNext':
                rows = [(None, c, n) for c, n in emlib.clist('b:BK0638', fields='f12,f14', page_size=100, max_pages=3)]
            else:
                rows = csindex_cons(csi)
        except Exception as e:  # noqa: BLE001
            errors[tag] = str(e)[:120]
            print('FAIL', tag, repr(e)[:120], '→ 保留上次成分')
            for s in old.values():
                if tag in s.get('in') or []:
                    add(tag, s['mkt'], s['code'], s.get('name') or '')
            continue
        for _, code, nm in rows:
            if tag == 'HKCONNECT':
                if ETF_RE.search(nm):
                    continue
                add(tag, 'HK', code + '.HK', nm)
            elif tag in ('SPX500', 'NDX100'):
                code = us_code_norm(code)
                if ETF_RE.search(nm):
                    continue
                add(tag, 'US', code, nm)
            else:
                add(tag, 'A', code, nm)
        got[tag] = name

    out = {
        'asof': datetime.now(TZ_BJ).strftime('%Y-%m-%d %H:%M'),
        'sources': {
            'HKCONNECT': '东财 push2 港股通(沪/深)',
            'HS300': '中证指数官网 cons.xls',
            'ChiNext': '东财 push2 创业板指成分',
            'STAR50': '中证指数官网 cons.xls',
            'SPX500': 'slickcharts 成分表',
            'NDX100': 'nasdaq.com 官方 API',
        },
        'indices': {tag: {'name': nm, 'count': sum(1 for s in stocks.values() if tag in s['in'])}
                    for tag, nm, _ in INDICES},
        'errors': errors,
        'stocks': sorted(stocks.values(), key=lambda s: (s['mkt'], s['code'])),
    }
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
        f.write('\n')
    print('stocks', len(out['stocks']), {k: v['count'] for k, v in out['indices'].items()}, 'errors', errors)


if __name__ == '__main__':
    main()
