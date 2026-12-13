#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""抓取分析师一致预期 EPS → 计算 NTM PE (真实数据)
A股: 同花顺 F10 worth.html (2026E/2027E/2028E 一致预期EPS均值)
输出: data/ntm.json
NTM口径: 当前2026-12, NTM≈2027E EPS (未来12个月预测)
"""
import json, os, re, time, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
D = os.path.normpath(os.path.join(HERE, '..', 'data'))
MARKET = json.load(open(os.path.join(D, 'market.json'), encoding='utf-8'))
Q = MARKET['quotes']

UA = {'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
      'Referer': 'http://basic.10jqka.com.cn/'}

def fetch_a(code6):
    url = 'http://basic.10jqka.com.cn/%s/worth.html' % code6
    for attempt in range(2):
        try:
            req = urllib.request.Request(url, headers=UA)
            raw = urllib.request.urlopen(req, timeout=20).read()
            try:
                html = raw.decode('gbk')
            except Exception:
                html = raw.decode('utf-8', 'ignore')
            from bs4 import BeautifulSoup
            soup = BeautifulSoup(html, 'html.parser')
            tables = soup.find_all('table')
            txt = ''
            for t in tables:
                tx = t.get_text(' ', strip=True)
                if '预测年报每股收益' in tx and '年度' in tx:
                    txt = tx
                    break
            # 解析: 2026 21 2.78 2.94 3.13 1.92 2027 ...
            pat = re.compile(r'(20\d{2})\s+(\d+)\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)')
            eps = {}
            for m in pat.finditer(txt):
                yr = int(m.group(1))
                orgs = int(m.group(2))
                mean = float(m.group(4))
                eps[str(yr)] = {'orgs': orgs, 'min': float(m.group(3)),
                                'mean': mean, 'max': float(m.group(5))}
            return eps if eps else None
        except Exception as e:
            if attempt == 1:
                print('ERR', code6, str(e)[:50], flush=True)
            time.sleep(0.6)
    return None

# 收集所有A股代码 (sh/sz)
a_stocks = []
for tx, d in Q.items():
    if tx.startswith('sh') or tx.startswith('sz'):
        code6 = tx[2:]
        a_stocks.append((tx, code6, d))

print('A股标的', len(a_stocks), flush=True)
out = {'meta': {'asof': '2026-12-13', 'source': '同花顺F10一致预期 worth.html',
                'ntm': 'NTM=2027E一致预期EPS(当前2026-12,未来12个月预测)',
                'note': 'NTM PE = 现价(腾讯2026-12-11收盘) / NTM EPS。一致预期为分析师预测(B类),非公司披露。'},
       'a': {}, 'meta_stocks': {}}

for i, (tx, code6, d) in enumerate(a_stocks):
    eps = fetch_a(code6)
    if eps:
        px = d.get('pe') and d.get('px')  # 现价
        px = d.get('px')
        e27 = eps.get('2027', {}).get('mean')
        e26 = eps.get('2026', {}).get('mean')
        ntm_eps = e27  # NTM口径
        ntm_pe = round(px / ntm_eps, 2) if (px and ntm_eps and ntm_eps > 0) else None
        out['a'][tx] = {'name': d.get('name', ''), 'px': px,
                        'eps': eps, 'ntm_eps': ntm_eps, 'ntm_pe': ntm_pe,
                        'source': '同花顺F10', 'asof': '2026-12-13'}
        print('%s %s NTM_PE=%s (27E EPS=%s)' % (tx, d.get('name',''), ntm_pe, e27), flush=True)
    else:
        print('%s no forecast' % tx, flush=True)
    time.sleep(0.25)

json.dump(out, open(os.path.join(D, 'ntm.json'), 'w', encoding='utf-8'),
          ensure_ascii=False, separators=(',', ':'))
print('DONE A股覆盖 %d/%d' % (len(out['a']), len(a_stocks)), flush=True)
