#!/usr/bin/env python3
"""重建后数据体检：映射正确性 / 异常标的 / 价格覆盖"""
import json, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
D = None
raw = open(HERE + '/../data.js', encoding='utf-8').read()
D, _ = json.JSONDecoder().raw_decode(raw[raw.find('=') + 1:])
ext = json.load(open(HERE + '/prices_ext.json'))

agg = {}
for f in D['funds']:
    for h in f.get('holdings') or []:
        a = agg.setdefault(h['t'], [0, 0])
        a[0] += h['v'] or 0
    for h in f.get('hprev') or []:
        agg.setdefault(h['t'], [0, 0])

print('tickers:', len(D['tickers']), '| priceQ:', len(D['priceQ']), '| meta.junk:', len(D['meta'].get('junk') or []))

# 1) 异常标的（持仓值 > 总市值）
bad = []
for t, (cur, _) in agg.items():
    m = (ext.get(t) or {}).get('mcap') or 0
    if m > 0 and cur > m:
        bad.append((round(cur / m), t, round(cur / 1e8, 1), round(m / 1e8, 2)))
bad.sort(reverse=True)
print('\n[1] 持仓值 > 总市值（映射可疑）:', len(bad))
for b in bad[:10]:
    print('   ', b)

# 2) 市值 top15（应为知名大票）
top = sorted(((v[0], t) for t, v in agg.items()), reverse=True)[:15]
print('\n[2] 持仓市值 TOP15:')
for v, t in top:
    nm = (D['tickers'].get(t) or {}).get('name', '')
    print(f'    {t:8s} {v/1e8:9.0f} 亿$  {nm[:40]}')

# 3) 关键标的抽检
print('\n[3] 关键标的抽检:')
for t in ['AAPL', 'MSFT', 'NVDA', 'BRK.A', 'BRK.B', 'GOOG', 'GOOGL', 'SPCX', 'VOO', 'VTI', 'VGT', 'AVD']:
    v = agg.get(t)
    nm = (D['tickers'].get(t) or {}).get('name', '')
    px = (D['priceQ'].get(t) or [None])[-1]
    print(f'    {t:8s} 持仓 {0 if not v else v[0]/1e8:9.1f} 亿$ | 价 {px} | {nm[:40]}')

# 4) 未映射/无名称的持仓占比
nv = sum(v[0] for t, v in agg.items() if t not in D['tickers'])
tv = sum(v[0] for t, v in agg.items())
print(f'\n[4] 无 ticker 信息（未映射）的持仓市值: {nv/1e8:.1f} 亿$ ({nv/max(1,tv)*100:.2f}%)')
nop = sum(v[0] for t, v in agg.items() if not (D['priceQ'].get(t) or [None])[-1])
print(f'[5] 无价格的持仓市值: {nop/1e8:.1f} 亿$ ({nop/max(1,tv)*100:.2f}%)')
