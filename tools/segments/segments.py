#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""业务分部收入历史抓取（A股 / 港股 / 美股）。

数据源（东方财富 F10 主营构成 / 产品结构）：
  A股   RPT_F10_FN_MAINOP             按产品(2)优先，回退按行业(1)；报告期含年/季
  港股  RPT_HKF10_INFO_PRODUCTSTRUCTURE  分部披露，年报 / 中报 / 季报
  美股  RPT_USF10_INFO_PRODUCTSTRUCTURE   产品结构，财年累计，需单季还原

关键口径（多次踩坑后沉淀）：
  · 三市场披露值均为「财年内累计」，单季 = 本期累计 - 上期累计（同 START_DATE 财年分组）；
  · 财年 / 季度归属以 REPORT_NAME 为准（如「2027财年三季报」→ FY2027 Q3），
    美股财年与自然年不同（英伟达 1 月底截止），不能按日历季套用；
  · 过滤「合计 / 总计 / 抵销 / 其中：」行避免重复计数；「其他(补充)」为口径外补充项，剔除；
  · 期与期之间分部名称集合发生变化（新增 / 停披 / 更名重分类）一律记入 events，
    YoY 只对同名分部计算，名称消失处留空（与图表虚线断点一致）；
  · 若某财年缺少上一年同期或上年全年数据，YoY 置空而不硬凑。
"""
import re
import time

import emlib

DROP_RE = re.compile(r'合计|总计|抵销|抵消|消除部门间|其中\s*[:：]|其他\s*[（(]\s*补充\s*[)）]|其他补充')
CLEAN_RE = re.compile(r'\s+')
FY_RE = re.compile(r'(\d{4})\s*财?年?(一季报|中报|半年报|三季报|年报|第[一二三四]季报?)?')

FQ_MAP = {'一季报': 1, '第1季报': 1, '第一季报': 1,
          '中报': 2, '半年报': 2, '第2季报': 2, '第二季报': 2,
          '三季报': 3, '第3季报': 3, '第三季报': 3,
          '年报': 4, '第4季报': 4, '第四季报': 4}


def _clean_name(nm):
    nm = CLEAN_RE.sub('', str(nm or '')).strip()
    nm = nm.replace('（', '(').replace('）', ')')
    return nm


def _norm_key(nm):
    """YoY 匹配用的宽松键：去括号注记 / 大小写 / 中英混杂空白；「其他XX」≈「XX」。"""
    k = _clean_name(nm).lower()
    k = re.sub(r'[()（）\s*·、,，。:/：\\/\-—_]+', '', k)
    if k.startswith('其他') and len(k) > 2:
        k2 = k[2:]
        if k2 not in ('业务', '补充'):
            k = k2
    return k


def _fq_of(name, date):
    for k, v in FQ_MAP.items():
        if k in str(name or ''):
            return v
    m = re.search(r'-(\d{2})$', date)
    if m:
        return {'03': 1, '06': 2, '09': 3, '12': 4}.get(m.group(1))
    return None


def _fy_of(name, date):
    m = FY_RE.search(str(name or ''))
    if m:
        return int(m.group(1))
    return int(date[:4])


# ---------------- 原始行抓取 ----------------

def fetch_raw(sym):
    mkt = sym['mkt']
    if mkt == 'A':
        rows = emlib.em_rows('RPT_F10_FN_MAINOP', emlib.mkt_secu_filter(sym),
                             columns='ALL', page_size=800, source='F10')
        out = []
        for r in rows:
            out.append({
                'date': str(r.get('REPORT_DATE') or '')[:10],
                'name': r.get('REPORT_NAME') or '',
                'item': _clean_name(r.get('ITEM_NAME')),
                'value': emlib.num(r.get('MAIN_BUSINESS_INCOME')),
                'total': emlib.num(r.get('TOTAL_BUSINESS_INCOME')),
                'type': str(r.get('MAINOP_TYPE') or ''),
            })
        return out
    if mkt == 'HK':
        rows = emlib.em_rows('RPT_HKF10_INFO_PRODUCTSTRUCTURE', emlib.mkt_secu_filter(sym),
                             columns='ALL', page_size=1200, source='F10')
        out = []
        for r in rows:
            out.append({
                'date': str(r.get('REPORT_DATE') or '')[:10],
                'name': r.get('REPORT_NAME') or '',
                'item': _clean_name(r.get('PRODUCT_NAME_SIMPLE') or r.get('PRODUCT_NAME')),
                'value': emlib.num(r.get('MAIN_BUSINESS_INCOME')),
                'total': None,
                'type': 'p',
                'is_total': str(r.get('IS_TOTAL')),
                'start': str(r.get('START_DATE') or '')[:10],
                'ccy': str(r.get('CURRENCY') or '').upper(),
            })
        return out
    # US
    rows = emlib.em_rows('RPT_USF10_INFO_PRODUCTSTRUCTURE', emlib.mkt_secu_filter(sym),
                         columns='ALL', page_size=2000, source='SECURITIES')
    out = []
    for r in rows:
        out.append({
            'date': str(r.get('REPORT_DATE') or '')[:10],
            'name': r.get('REPORT_NAME') or '',
            'item': _clean_name(r.get('PRODUCT_NAME')),
            'value': emlib.num(r.get('MAIN_BUSINESS_INCOME')),
            'total': None,
            'type': 'p',
            'is_total': str(r.get('IS_TOTAL')),
            'start': str(r.get('START_DATE') or '')[:10],
        })
    return out


# ---------------- 期间归并 ----------------

def build_periods(raw):
    """raw 行 → 按报告期聚合的 dict 列表（含财年累计→单季还原）。"""
    by_date = {}
    for r in raw:
        d = r['date']
        if not d:
            continue
        by_date.setdefault(d, []).append(r)

    periods = []
    for d, rows in by_date.items():
        nm = rows[0].get('name') or ''
        fy = _fy_of(nm, d)
        fq = _fq_of(nm, d)
        if fq is None:
            continue
        # 类型：A股优先按产品(2)，回退按行业(1)、地区(3)
        types = set(x.get('type') for x in rows)
        tpref = '2' if '2' in types else ('1' if '1' in types else ('p' if 'p' in types else '3'))
        # 币种合计：取「总计/IS_TOTAL=1」行或 TOTAL_BUSINESS_INCOME
        total = None
        for x in rows:
            if x.get('is_total') == '1':
                total = x.get('value')
                break
        if total is None:
            tvals = [x.get('total') for x in rows if x.get('total')]
            total = tvals[0] if tvals else None
        parts = []
        seen = set()
        for x in rows:
            if x.get('type') != tpref:
                continue
            nm_i = x.get('item') or ''
            if not nm_i or DROP_RE.search(nm_i) or nm_i in seen:
                continue
            v = x.get('value')
            if not v or v <= 0:
                continue
            seen.add(nm_i)
            parts.append({'name': nm_i, 'value': v})
        if not parts:
            continue
        periods.append({
            'date': d, 'name': nm, 'fy': fy, 'fq': fq, 'annual': fq == 4,
            'caliber': {'2': '产品', '1': '行业', '3': '地区', 'p': '产品'}[tpref],
            'cum_total': total or sum(p['value'] for p in parts),
            'parts': sorted(parts, key=lambda p: -p['value']),
        })
    periods.sort(key=lambda p: (p['date']))
    return periods


def decumulate(periods):
    """财年内累计 → 单季（年报保持全年值）。返回新列表。"""
    groups = {}
    for p in periods:
        groups.setdefault((p['fy'], p['caliber']), []).append(p)
    out = []
    for _, ps in groups.items():
        ps = sorted(ps, key=lambda p: p['fq'])
        prev = None
        for p in ps:
            q = dict(p)
            if p['annual']:
                q['parts'] = p['parts']
                q['total'] = p['cum_total']
            elif prev is None:
                # 财年内首个期间：Q1 与「半年报型公司」的中报可直接用累计值；
                # 缺失前序的 Q3 累计无法还原单季，丢弃
                if p['fq'] > 2:
                    prev = p
                    continue
                q['parts'] = p['parts']
                q['total'] = p['cum_total']
            elif prev['fq'] == p['fq'] - 1:
                # 相邻期间：单季 = 本期累计 - 上期累计（按名称宽松匹配，
                # 东财同一业务的披露名在年/季间可能不一致，如「其他系列酒」vs「系列酒」）
                pv = {}
                for x in prev['parts']:
                    pv[_norm_key(x['name'])] = pv.get(_norm_key(x['name']), 0.0) + x['value']
                parts = []
                residual = 0.0
                for x in p['parts']:
                    v = x['value'] - pv.get(_norm_key(x['name']), 0.0)
                    if v > 0:
                        parts.append({'name': x['name'], 'value': round(v, 4)})
                    else:
                        residual += v
                tot = p['cum_total'] - prev['cum_total']
                if not parts or tot <= 0:
                    if not parts:
                        prev = p
                        continue
                    tot = sum(x['value'] for x in parts)
                # 分部差值之和与总额差值的缺口 → 归入「其他 / 口径调整」
                gap = tot - sum(x['value'] for x in parts)
                if gap > tot * 0.005:
                    exist = next((x for x in parts if x['name'] in ('其他', '其他业务')), None)
                    if exist:
                        exist['value'] = round(exist['value'] + gap, 4)
                    else:
                        parts.append({'name': '其他/口径调整', 'value': round(gap, 4)})
                parts = [x for x in parts if x['value'] > 0]
                q['parts'] = parts
                q['total'] = round(sum(x['value'] for x in parts), 4)
            else:
                prev = p
                continue  # 财年内期间不连续（如缺中报），无法还原单季
            out.append(q)
            prev = p
    out.sort(key=lambda p: p['date'])
    return out


# ---------------- 口径变化 ----------------

def caliber_events(periods):
    """相邻期间分部集合变化 → events 列表。"""
    events = []
    prev = None
    for p in periods:
        if prev is None:
            prev = p
            continue
        cur_keys = {_norm_key(x['name']) for x in p['parts']}
        prev_keys = {_norm_key(x['name']) for x in prev['parts']}
        cur_names = {x['name'] for x in p['parts']}
        prev_names = {x['name'] for x in prev['parts']}
        added = [n for n in cur_names if _norm_key(n) not in prev_keys and n != '其他/口径调整']
        removed = [n for n in prev_names if _norm_key(n) not in cur_keys and n != '其他/口径调整']
        if added or removed or p['caliber'] != prev['caliber']:
            msgs = []
            if p['caliber'] != prev['caliber']:
                msgs.append('披露口径由「%s」改为「%s」' % (prev['caliber'], p['caliber']))
            if added and removed and len(added) == len(removed):
                # 尝试一一对应（占比接近视为更名 / 重分类）
                pv = {x['name']: x['value'] for x in prev['parts']}
                cv = {x['name']: x['value'] for x in p['parts']}
                pairs = []
                for a in list(added):
                    best = None
                    for b in removed:
                        va, vb = cv.get(a, 0), pv.get(b, 0)
                        if va > 0 and vb > 0 and abs(va - vb) / max(va, vb) < 0.35:
                            if best is None or abs(va - vb) < abs(cv.get(best[1], 0) - vb):
                                best = (a, b)
                    if best:
                        pairs.append(best)
                        added.remove(best[0])
                        removed.remove(best[1])
                for a, b in pairs:
                    msgs.append('「%s」调整为「%s」' % (b, a))
            if removed:
                msgs.append('停披 / 并入其他：' + '、'.join(removed[:4]))
            if added:
                msgs.append('新增披露：' + '、'.join(added[:4]))
            events.append({'date': p['date'], 'label': p.get('label', p['date']), 'text': '；'.join(msgs)})
        prev = p
    return events


# ---------------- 对外出口 ----------------

def fetch_series(sym, years=12, n_interim=12, ccy=None):
    raw = fetch_raw(sym)
    if not raw:
        return None
    periods = build_periods(raw)
    if not periods:
        return None
    single = decumulate(periods)

    # 同一财年可能出现「行业 + 产品」两套披露（口径切换年），每财年只保留最后一套
    by_fy = {}
    for p in single:
        if p['annual']:
            by_fy[p['fy']] = p
    annuals = [by_fy[k] for k in sorted(by_fy)][-years:]
    #  interim：非年报期间；「半年报型公司」只报中报时标 H1
    interims_all = [p for p in single if not p['annual']]
    has_quarterly = any(p['fq'] in (1, 3) for p in interims_all)
    for p in single:
        if p['fq'] == 2 and not has_quarterly:
            p['label'] = '%dH1' % p['fy']
    for p in single:
        if 'label' not in p:
            p['label'] = ('FY%d' % p['fy']) if p['annual'] else ('%dQ%d' % (p['fy'], p['fq']))
    events = caliber_events(single)  # label 生成后重算一遍
    interims = [p for p in interims_all][-n_interim:]

    def pack(p):
        return {'label': p['label'], 'date': p['date'], 'caliber': p['caliber'],
                'total': round(p['total'] / 1e8, 3),
                'parts': [{'name': x['name'], 'value': round(x['value'] / 1e8, 3)} for x in p['parts']]}

    if not ccy and sym['mkt'] == 'HK':
        # 港股币种随公司披露（腾讯为人民币、汇丰为港元），从产品结构行取
        for r in raw:
            c = str(r.get('ccy') or '').upper()
            if c in emlib.CCY_UNIT:
                ccy = c
                break
    ccy = ccy or emlib.CCY_NAME[sym['mkt']]
    # 港股公司常以人民币披露（如腾讯），单位标明币种避免与市值（港元）混淆
    unit = {'CNY': '亿人民币' if sym['mkt'] == 'HK' else '亿元',
            'HKD': '亿港元', 'USD': '亿美元'}.get(ccy, '亿' + ccy)

    return {
        'unit': unit,
        'annual': [pack(p) for p in annuals],
        'interim': [pack(p) for p in interims],
        'events': events[-40:],
        'hasQuarterly': has_quarterly,
        'source': {'A': '东方财富 F10 主营构成', 'HK': '东方财富 F10 产品结构',
                   'US': '东方财富 F10 产品结构'}[sym['mkt']],
    }


if __name__ == '__main__':
    import json
    import sys
    code = sys.argv[1] if len(sys.argv) > 1 else '600519'
    sym = emlib.parse_symbol(code)
    t0 = time.time()
    s = fetch_series(sym)
    print('%s %.1fs' % (code, time.time() - t0))
    if s:
        print('unit', s['unit'], 'annual', len(s['annual']), 'interim', len(s['interim']), 'events', len(s['events']))
        print('last annual:', json.dumps(s['annual'][-1], ensure_ascii=False)[:300])
        print('last interim:', json.dumps(s['interim'][-1], ensure_ascii=False)[:300])
        for e in s['events'][-3:]:
            print('event', e)
