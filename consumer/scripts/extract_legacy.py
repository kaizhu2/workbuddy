# -*- coding: utf-8 -*-
"""从现有 consumer/data/sector_data.js 提取宝贵的历史社零41期分项与搜猪网高频序列，存入 .cache/consumer/legacy.json。"""
import json, os

os.makedirs('.cache/consumer', exist_ok=True)
s = open('consumer/data/sector_data.js', encoding='utf-8').read()
idx = s.index('window.SECTOR_DATA = ') + len('window.SECTOR_DATA = ')
d = json.loads(s[idx:].strip().rstrip(';'))

out = {}
for t in d['tabs']:
    if t['id'] == 'retaildata':
        out['retaildata_tab'] = t
    elif t['id'] == 'highfreq':
        out['highfreq_charts'] = {}
        for b in t['blocks']:
            if b.get('type') == 'chart':
                out['highfreq_charts'][b['id']] = b
    elif t['id'] == 'overview':
        for b in t['blocks']:
            if b.get('id') == 'ov_retail':
                out['ov_retail'] = b

json.dump(out, open('.cache/consumer/legacy.json', 'w', encoding='utf-8'), ensure_ascii=False)
print('extracted legacy.json, keys:', list(out.keys()))
