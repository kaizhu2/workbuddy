#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""修复内盘期货 hi/lo 字段错位（历史快照，无法重新抓取当日真实最低价）。

背景：fetch_data.py 旧版对内盘期货错误地用 f[2]=开盘 充当 hi、f[3]=最高 充当 lo，
导致 market.json 中沪金/沪铜/沪铝/沪银/碳酸锂出现「最高价 < 最低价」。

修复逻辑（保守、幂等）：
  - 真实最高价 = 原 lo（那其实是 f[3] 最高价）
  - 真实最低价 = min(原 hi 即开盘价, px 最新价)   ——f[4] 真实最低未被存储，取可保证 hi>=px>=lo 的下界
仅处理代码以 nf_ 开头的内盘合约；外盘 hf_ 映射本就正确，跳过。
运行后需重跑 build_data.py 刷新 sector_data.js。
"""
import json, os

D = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'data'))
P = os.path.join(D, 'market.json')

d = json.load(open(P, encoding='utf-8'))
fut = d.get('futures', {})
fixed = []
for code, rec in fut.items():
    if not code.startswith('nf_'):
        continue          # 外盘映射正确
    hi, lo, px = rec.get('hi'), rec.get('lo'), rec.get('px')
    if hi is None or lo is None or px is None:
        continue
    # 已修复的判据：hi >= lo 且 hi >= px 且 lo <= px
    if hi >= lo and hi >= px and lo <= px:
        continue
    true_hi = max(lo, px)             # 原 lo 即真实最高价
    true_lo = min(hi, px)             # 开盘价与最新价的较小者作为最低价下界
    rec['hi'] = round(true_hi, 3)
    rec['lo'] = round(true_lo, 3)
    fixed.append('%s %s: %s/%s -> hi=%s lo=%s' % (code, rec.get('name'), hi, lo, rec['hi'], rec['lo']))

json.dump(d, open(P, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print('market.json 修复 %d 条:' % len(fixed))
for x in fixed:
    print('  ', x)
