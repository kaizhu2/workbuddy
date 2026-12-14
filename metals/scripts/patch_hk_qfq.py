#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""定向修复：港股日K改用 hkfqkline(前复权) 端点，修正拆股/分红产生的价格跳变。

背景：fetch_stockview.py 旧版对港股用 fqkline 端点，该端点对港股只返回未复权的 day，
      导致 03939(4:1 拆股)、01378(分红漂移) 等出现跳变。本脚本仅重取港股价格序列，
      保留行情快照(px/pe_ttm/pb/mcap/floatcap)不变，并重算 2 年涨跌。
      美股 MP 的 2025-07-10 +50% 为消息驱动真实跳涨（成交量 8.4x），不在处理范围。
"""
import json, os, sys, time
HERE = os.path.dirname(os.path.abspath(__file__))
D = os.path.normpath(os.path.join(HERE, '..', 'data'))
sys.path.insert(0, HERE)
from fetch_stockview import fetch_kline, guard_splits

path = os.path.join(D, 'stockview.json')
data = json.load(open(path, encoding='utf-8'))
st = data['stocks']
hks = [k for k, v in st.items() if v.get('mkt') == 'HK']
print('港股标的', len(hks))

for tx in hks:
    kl = fetch_kline(tx)           # 现已走 hkfqkline 前复权端点
    if not kl or len(kl) < 20:
        print('  跳过(数据不足)', tx); continue
    kl, fixed = guard_splits(kl)
    kl = kl[-500:]
    dates = [r[0] for r in kl]
    close = [r[1] for r in kl]
    vol = [r[2] for r in kl]
    chg = (close[-1] / close[0] - 1) * 100 if close[0] else None
    old_first, old_last = st[tx].get('close', [None])[0], (st[tx].get('close') or [None])[-1]
    st[tx].update({
        'dates': dates,
        'close': [round(x, 3) for x in close],
        'vol': [None if v is None else round(v, 0) for v in vol],
        'px_start': dates[0], 'px_end': dates[-1],
        'chg_2y': round(chg, 1) if chg is not None else None,
        # px 保留行情快照口径（与前复权末值可能有微小差异，用于估值分母）
        'limited': False,
    })
    print('  OK', tx, st[tx].get('name'), len(dates), 'first %.3f->%.3f last %.3f->%.3f'%(
        old_first or 0, close[0], old_last or 0, close[-1]), 'chg_2y=%s'%st[tx]['chg_2y'],
        ('fix='+str(fixed) if fixed else ''))
    time.sleep(0.1)

data['meta']['note'] = '近两年日K，含成交量；港股/美股/日K均前复权（港股用 hkfqkline 端点，已修复拆股跳变）'
json.dump(data, open(path, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print('写回', path, os.path.getsize(path), 'bytes')
