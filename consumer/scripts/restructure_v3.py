# -*- coding: utf-8 -*-
"""页面结构重构（可重复运行，幂等）：
1) 标签重命名；2) 社零三块内容迁入宏观页 M1/M2 之后；3) 删除社零标签页。
直接读取并改写 consumer/data/sector_data.js（以线上最新数据为准）。
"""
import json, os

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
DATA = os.path.join(ROOT, 'consumer', 'data', 'sector_data.js')
SRC = os.path.join(ROOT, 'consumer', 'data', 'retail_source.json')

s = open(DATA, encoding='utf-8').read()
idx = s.index('window.SECTOR_DATA = ') + len('window.SECTOR_DATA = ')
d = json.loads(s[idx:].strip().rstrip(';'))

# ---- 1) 标签重命名 ----
RENAME = {
    'overview':  '总览',
    'picks':     '投资建议',
    'stockview': '个股透视',
    'macro_hf':  '宏观',
    'funds':     '资金筹码',
    'framework': '方法论',
}
for t in d['tabs']:
    if t['id'] in RENAME:
        t['label'] = RENAME[t['id']]

# ---- 2) 迁入社零三块到宏观页 M1/M2 之后 ----
src = json.load(open(SRC, encoding='utf-8'))
macro = next(t for t in d['tabs'] if t['id'] == 'macro_hf')
blocks = macro['blocks']

# 幂等：若已迁入则跳过
if not any(b.get('id') == 'retail_items' for b in blocks):
    # 找到 M1/M2 图的位置
    anchor = -1
    for i, b in enumerate(blocks):
        if b.get('type') == 'chart' and 'M1 vs M2' in (b.get('title') or ''):
            anchor = i
            break
    if anchor < 0:
        raise SystemExit('M1/M2 anchor not found!')
    insert = [src['conclusion'], src['mapping'], src['multichart']]
    # 用深拷贝，避免引用污染
    insert = json.loads(json.dumps(insert, ensure_ascii=False))
    blocks[anchor + 1:anchor + 1] = insert
    print('inserted 3 retail blocks after M1/M2 at index', anchor + 1)

# 宏观页 hero 文案相应更新（纳入社零）
macro['hero']['eyebrow'] = 'MACRO · LIQUIDITY · RETAIL TRACKER'
macro['hero']['title'] = '宏观消费时钟 <em>与社零分项动量监控</em>'
macro['hero']['lead'] = ('将宏观通胀剪刀差(CPI−PPI)、流动性(M1−M2)、无风险利率(10Y国债)、'
    '社零41期19分项景气动量与10大上游原材料期货实时联动，从总量到结构精准定位消费各子行业的景气拐点与毛利率变化。')

# ---- 3) 删除社零标签页 ----
d['tabs'] = [t for t in d['tabs'] if t['id'] != 'retaildata']
print('removed retaildata tab')

# ---- 4) meta 文案同步 ----
meta = d.get('meta', {})
meta['desc'] = meta.get('desc', '').replace('41期社零分项与', '41期社零分项已并入宏观页；')
meta['footerIntro'] = meta.get('footerIntro', '').replace(
    '「宏观与成本高频 → 41期社零分项 → ', '「宏观·流动性·社零分项 → ')
meta['footerIntro'] = meta.get('footerIntro', '').replace('宏观与成本高频 → ', '宏观·流动性·社零 → ')

out = '/* 消费板块研究 · 数据文件\n * 生成: consumer/scripts/gen_site_v3.py + restructure_v3.py | 行情见 meta.asof\n * 可靠度: A一手 / B二手 / C推演 | 涨=红 跌=绿\n */\nwindow.SECTOR_DATA = ' + json.dumps(d, ensure_ascii=False, separators=(',', ':')) + ';\n'
open(DATA, 'w', encoding='utf-8').write(out)
print('wrote', DATA, len(out), 'bytes,', len(d['tabs']), 'tabs')
print('labels:', [t['label'] for t in d['tabs']])