#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""刷新 data/stockview.json 的行情字段（PE/PB/市值），处理 A/HK/US 字段差异。
- A股:  PE=idx39, PB=idx46, 总市值=idx45(亿元)
- 港股/美股: PE=idx39, PB=idx43, 总市值=idx45(亿港元/亿美元)
PB 用「idx46 可解析为数值则用之，否则回退 idx43」的稳健逻辑。
"""
import json, os, re, time, urllib.request
HERE = os.path.dirname(os.path.abspath(__file__))
D = os.path.normpath(os.path.join(HERE, '..', 'data'))
UA = {'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36'}
CCY = {'A': '元', 'HK': '港元', 'US': '美元'}


def get(url, decode='gbk', tries=3):
    for i in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=20) as r:
                return r.read().decode(decode, 'ignore')
        except Exception as e:
            if i == tries - 1:
                print('  FAIL', url[:60], repr(e)[:50]); return None
            time.sleep(1 + i)


def num(x):
    try:
        return float(x)
    except Exception:
        return None


def main():
    path = os.path.join(D, 'stockview.json')
    data = json.load(open(path, encoding='utf-8'))
    st = data['stocks']
    syms = list(st.keys())
    quotes = {}
    for i in range(0, len(syms), 30):
        chunk = syms[i:i + 30]
        t = get('https://qt.gtimg.cn/q=' + ','.join(chunk))
        if not t: continue
        for line in t.split('\n'):
            m = re.match(r'v_([A-Za-z0-9._]+)="([^"]*)"', line.strip())
            if not m: continue
            f = m.group(2).split('~')
            if len(f) < 47: continue
            px = num(f[3])
            if not px or px <= 0: continue
            rec = {'px': px, 'pe_ttm': num(f[39])}
            pb = num(f[46])
            if pb is None or pb <= 0:
                pb = num(f[43])
            rec['pb'] = pb
            rec['mcap'] = num(f[45])
            quotes[m.group(1)] = rec
        time.sleep(0.2)

    for tx, rec in quotes.items():
        if tx not in st: continue
        st[tx]['pe_ttm'] = rec['pe_ttm']
        st[tx]['pb'] = rec['pb']
        st[tx]['mcap'] = rec['mcap']
        st[tx]['ccy'] = CCY.get(st[tx].get('mkt'), '元')
    json.dump(data, open(path, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    n = sum(1 for t in st if st[t].get('pb') is not None)
    print('更新行情', len(quotes), '条; 有PB', n, '/', len(st))
    for tx in ['sh601899', 'hk02899', 'usNEM', 'usFCX']:
        if tx in st:
            s = st[tx]
            print(' ', s['name'], 'PE', s.get('pe_ttm'), 'PB', s.get('pb'), '市值', s.get('mcap'), s.get('ccy'))


if __name__ == '__main__':
    main()
