# -*- coding: utf-8 -*-
"""校验 internet/data/sector_data.js 与样式/首页符合「最新内容模板」；不符则非零退出，防止旧模板被误推送。

用法：
    python3 internet/scripts/verify_template.py
"""
import json
import os
import re
import sys

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
DATA = os.path.join(ROOT, 'internet', 'data', 'sector_data.js')
CSS = os.path.join(ROOT, 'internet', 'style.css')
INDEX = os.path.join(ROOT, 'index.html')

errors = []


def check(cond, msg):
    if not cond:
        errors.append(msg)


raw = open(DATA, encoding='utf-8-sig').read()
m = re.search(r'window\.SECTOR_DATA\s*=\s*(\{.*\});', raw, re.S)
check(bool(m), '无法解析 sector_data.js')
if not m:
    print('FAIL: sector_data.js parse error')
    sys.exit(1)
d = json.loads(m.group(1))
tabs = d.get('tabs', [])
labels = [t.get('label') for t in tabs]
ids = [t.get('id') for t in tabs]

# 1) 标签与导航
check(len(tabs) == 12, '标签数应为 12，实际 %d: %s' % (len(tabs), labels))
for lb in ('总览', '政策监管', '视频', '云'):
    check(lb in labels, '缺少标签「%s」' % lb)
for bad in ('投研总览', '政策与监管', '视频与内容', '云与硬件'):
    check(bad not in labels, '仍存在旧标签「%s」' % bad)
check(ids.count('cloud') == 1, '缺少 id=cloud 的云页')

# 2) 云页只保留云业务相关公司
cloud = next((t for t in tabs if t.get('id') == 'cloud'), None)
if cloud:
    txt = json.dumps(cloud, ensure_ascii=False)
    for bad in ('小米', '东方财富', '金山办公', '金山软件', '金蝶', '网易', '通讯器材'):
        check(bad not in txt, '云页仍包含非云标的/指标「%s」' % bad)
    for need in ('阿里巴巴', '腾讯控股', '金山云', '百度'):
        check(need in txt, '云页缺少云业务公司「%s」' % need)
    types = [b.get('type') for b in cloud.get('blocks', [])]
    for ty in ('sectorConclusion', 'industryIntro', 'shareTrend', 'capweighted'):
        check(ty in types, '云页缺少组件 %s' % ty)
    # 份额趋势不得出现全 0 系列（旧版垃圾数据）
    st = next((b for b in cloud.get('blocks', []) if b.get('type') == 'shareTrend'), None)
    if st:
        for s in st['chart']['series']:
            vals = [v for v in s['data'] if v not in (None, 0)]
            check(len(vals) >= 6, '云页份额趋势「%s」有效数据不足' % s['name'])
        xs = st['chart']['x']
        for s in st['chart']['series']:
            check(len(s['data']) == len(xs), '云页份额趋势「%s」长度与横轴不一致' % s['name'])
    cw = next((b for b in cloud.get('blocks', []) if b.get('type') == 'capweighted'), None)
    if cw:
        for v in cw.get('views', {}).values():
            for s in v.get('series', []):
                check(len(s.get('data', [])) == len(v.get('months', [])), '云页市值加权序列长度不一致')
                check(all(isinstance(x, (int, float)) for x in s.get('data', [])), '云页市值加权序列存在空值')

# 3) 总览 KPI 结构化
ov = next((t for t in tabs if t.get('id') == 'overview'), None)
if ov:
    raws = ''.join(k.get('raw', '') for k in ov['hero'].get('kpis', []))
    check('kchips' in raws, '总览 KPI 未使用 kchips 胶囊结构')
    check('kdist' in raws, '总览 KPI 未使用 kdist 评级分布结构')

# 4) 样式：无横向滚动 + 与消费参考终端一致的标签/表格
css = open(CSS, encoding='utf-8').read()
compact = css.replace(' ', '')
check('.t-scroll{overflow-x:hidden' in compact, '.t-scroll 未禁用横向滚动')
check('.tw{overflow-x:hidden' in compact, '.tw 未禁用横向滚动')
check('overflow-x:auto' not in compact and 'overflow-x:scroll' not in compact, '样式仍存在 overflow-x:auto/scroll')
check(re.search(r'\.dtable\s+td\s*\{[^}]*white-space:\s*normal', css) is not None, '.dtable td 未开启换行')
check(re.search(r'\.dtable\s+th\s*\{[^}]*white-space:\s*normal', css) is not None, '.dtable th 未开启换行')
check('.yt-tabs{' in compact, '缺少 .yt-tabs 标签样式')
check('.yt-tab{' in compact and '.yt-tab.on{' in compact, '缺少 .yt-tab 标签样式')
check(':root{--up:#12874a' not in compact, '仍残留汽车页 --up 绿色覆盖（互联网应为红涨绿跌）')

# 5) 首页互链
idx = open(INDEX, encoding='utf-8').read()
check('data-id="internet"' in idx and 'href="./internet/"' in idx, '首页缺少互联网板块研究卡片')
check('互联网板块研究' in idx, '首页卡片标题不是「互联网板块研究」')

if errors:
    print('FAIL: 模板校验未通过')
    for e in errors:
        print('  -', e)
    sys.exit(1)
print('PASS: 模板校验通过（12 标签 / 云页仅含云公司 / 无横向滚动 / 首页互链）')
