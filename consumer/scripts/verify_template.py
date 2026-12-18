# -*- coding: utf-8 -*-
"""校验 data/sector_data.js 符合最新内容模板；不符则非零退出，防止旧模板被误推送。"""
import json, os, re, sys

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
DATA = os.path.join(ROOT, 'consumer', 'data', 'sector_data.js')
CSS = os.path.join(ROOT, 'consumer', 'style.css')

errors = []
def check(cond, msg):
    if not cond:
        errors.append(msg)

s = open(DATA, encoding='utf-8').read()
m = re.search(r'window\.SECTOR_DATA\s*=\s*(\{.*\});', s, re.S)
check(bool(m), '无法解析 sector_data.js')
if not m:
    print('FAIL: sector_data.js parse error'); sys.exit(1)
d = json.loads(m.group(1))

tabs = d.get('tabs', [])
labels = [t.get('label') for t in tabs]
ids = [t.get('id') for t in tabs]

# 1) 标签与数量
check(len(tabs) == 14, f'标签数应为14，实际{len(tabs)}: {labels}')
check('总览' in labels, '缺少「总览」')
check('投资建议' in labels, '缺少「投资建议」')
check('个股透视' in labels, '缺少「个股透视」')
check('宏观' in labels, '缺少「宏观」')
check('资金筹码' in labels, '缺少「资金筹码」')
check('方法论' in labels, '缺少「方法论」')
check('社零分项' not in labels, '仍存在旧标签「社零分项」')
for bad in ('总览·结论', '★ 选股建议', '★ 个股诊断', '宏观与成本', '资金与筹码', '研究方法论'):
    check(bad not in labels, f'仍存在旧标签「{bad}」')
check('retaildata' not in ids, '仍存在 retaildata 标签页')

# 2) 社零三块并入宏观页 M1/M2 之后
macro = next((t for t in tabs if t.get('id') == 'macro_hf'), None)
check(macro is not None, '缺少 macro_hf 页')
if macro:
    blocks = macro.get('blocks', [])
    types_titles = [(b.get('type'), b.get('title', '')) for b in blocks]
    # 顺序：M1/M2 图 < 社零结论 < 映射表 < 逐月趋势
    def idx_of(pred):
        for i, (ty, ti) in enumerate(types_titles):
            if pred(ty, ti): return i
        return -1
    i_m2 = idx_of(lambda ty, ti: ty == 'chart' and 'M1 vs M2' in ti)
    i_prose = idx_of(lambda ty, ti: ty == 'prose' and '社零数据解读' in ti)
    i_map = idx_of(lambda ty, ti: ty == 'heattable' and '景气边际动量映射' in ti)
    i_mc = idx_of(lambda ty, ti: ty == 'multichart' and '分项逐月趋势' in ti)
    check(i_m2 >= 0, '宏观页缺少 M1/M2 图')
    check(i_prose > i_m2 >= 0, '社零结论未在 M1/M2 之后')
    check(i_map > i_prose, '映射表未在结论之后')
    check(i_mc > i_map, '逐月趋势图未在映射表之后')
    check(any(b.get('id') == 'retail_items' for b in blocks), '缺少逐月趋势图 retail_items')

# 3) CSS 无横向滚动
css = open(CSS, encoding='utf-8').read()
check('.t-scroll{overflow-x:hidden' in css.replace(' ', ''), '.t-scroll 未禁用横向滚动')
check('.tw{overflow-x:hidden' in css.replace(' ', ''), '.tw 未禁用横向滚动')
check('cmx-scroll{overflow-x:hidden' in css.replace(' ', ''), '.cmx-scroll 未禁用横向滚动')
check(re.search(r'\.dtable\s+td\s*\{[^}]*white-space:\s*normal', css) is not None, '.dtable td 未开启换行')

if errors:
    print('FAIL: 模板校验未通过')
    for e in errors: print('  -', e)
    sys.exit(1)
print(f'PASS: 模板校验通过（{len(tabs)}标签，社零已并入宏观，表格无横向滚动）')
