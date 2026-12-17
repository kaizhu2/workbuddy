# -*- coding: utf-8 -*-
"""整合仓库内已有高质量一手/机构数据集（离线）：
1. macro/data.json -> CPI / PPI / CPI-PPI剪刀差 / M1-M2 / 10Y国债 / PMI / 社零月度
2. jijinzhongcang/data.js -> 1012只公募基金12季度(2023Q4-2026Q3)对119只消费股与8大子行业的重仓趋势
3. shared/l3-snapshot.json -> 港股通南向资金持股比例、20日增减持、沽空比率、淡仓占比、业绩日历
4. segments/data/co/ -> 覆盖标的的最新年度分业务营收结构与公司简介
输出：.cache/consumer/repo_integrated.json
"""
import os, sys, json

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from universe import ALL

CACHE_DIR = os.path.join(ROOT, '.cache', 'consumer')
os.makedirs(CACHE_DIR, exist_ok=True)

# Map plain code -> universe entry
BY_PLAIN = {}
for s in ALL:
    plain = s['code'][2:]
    BY_PLAIN[plain] = s

def load_macro():
    p = os.path.join(ROOT, 'macro', 'data.json')
    if not os.path.exists(p):
        return {}
    mac = json.load(open(p, encoding='utf-8'))
    cn = (mac.get('cn') or {}).get('ind') or {}
    keys = ['CN_CPI_YOY', 'CN_PPI_YOY', 'CN_M1_YOY', 'CN_M2_YOY', 'CN_CGB10',
            'CN_LPR1Y', 'CN_LPR5Y', 'CN_PMI_MFG', 'CN_PMI_NMFG', 'CN_RETAIL_YOY', 'CN_GDP_YOY']
    out = {'updated': mac.get('updated_cn')}
    for k in keys:
        v = cn.get(k)
        if isinstance(v, dict):
            pts = v.get('pts') or []
            out[k] = {
                'name': v.get('name'),
                'unit': v.get('unit'),
                'last': v.get('last'),
                'prev': v.get('prev'),
                'date': v.get('date'),
                'pts': pts[-36:],  # last 36 points
            }
    return out

def load_funds():
    p = os.path.join(ROOT, 'jijinzhongcang', 'data.js')
    if not os.path.exists(p):
        return {}
    s = open(p, encoding='utf-8').read()
    jj = json.loads(s[s.index('{'):].rstrip().rstrip(';'))
    quarters = jj['meta']['quarters']  # 12 quarters 2023Q4..2026Q3
    latest_q = jj['meta']['latest']
    prev_q = jj['meta']['prev']

    # Aggregate holdings for our 119 consumer stocks across all 12 quarters
    stock_q = {x['code']: {q: {'n': 0, 'v': 0.0} for q in quarters} for x in ALL}
    sector_q = {}
    for x in ALL:
        sector_q.setdefault(x['sector'], {q: {'n_pos': 0, 'v': 0.0} for q in quarters})

    for f in jj.get('funds') or []:
        qs = f.get('quarters') or {}
        for q in quarters:
            qdata = qs.get(q)
            if not qdata:
                continue
            for h in qdata.get('h') or []:
                c_raw = str(h.get('code') or '')
                # Normalize HK 5-digit or A 6-digit
                stk = BY_PLAIN.get(c_raw)
                if not stk and len(c_raw) == 4:
                    stk = BY_PLAIN.get('0' + c_raw)
                if not stk:
                    continue
                val_yi = float(h.get('v') or 0.0) / 10000.0  # 万元 -> 亿元
                stock_q[stk['code']][q]['n'] += 1
                stock_q[stk['code']][q]['v'] += val_yi
                sector_q[stk['sector']][q]['n_pos'] += 1
                sector_q[stk['sector']][q]['v'] += val_yi

    # Compute summary metrics per stock
    stock_summary = {}
    for x in ALL:
        c = x['code']
        qs_map = stock_q[c]
        vals = [round(qs_map[q]['v'], 2) for q in quarters]
        ns = [qs_map[q]['n'] for q in quarters]
        cur_n = qs_map[latest_q]['n']
        prev_n = qs_map[prev_q]['n']
        cur_v = round(qs_map[latest_q]['v'], 2)
        prev_v = round(qs_map[prev_q]['v'], 2)
        # Crowding percentile over 12 quarters based on fund count
        non_zero = [n for n in ns if n > 0]
        if non_zero and max(ns) > 0:
            crowd_pct = round(sum(1 for n in ns if n <= cur_n) / len(ns) * 100.0, 1)
        else:
            crowd_pct = None
        stock_summary[c] = {
            'n': cur_n,
            'dn': cur_n - prev_n,
            'val_yi': cur_v,
            'dval_yi': round(cur_v - prev_v, 2),
            'dval_pct': round((cur_v / prev_v - 1) * 100.0, 1) if prev_v > 0.1 else None,
            'crowd_pct': crowd_pct,
            'series_n': ns,
            'series_v': vals,
        }

    # Sector trend
    sector_summary = {}
    for sec, qs_map in sector_q.items():
        vals = [round(qs_map[q]['v'], 1) for q in quarters]
        ns = [qs_map[q]['n_pos'] for q in quarters]
        cur_v = vals[-1]
        prev_v = vals[-2] if len(vals) >= 2 else 0
        crowd = round(sum(1 for v in vals if v <= cur_v) / len(vals) * 100.0, 1) if max(vals) > 0 else 50.0
        sector_summary[sec] = {
            'val_yi': cur_v,
            'prev_val_yi': prev_v,
            'qoq_pct': round((cur_v / prev_v - 1) * 100.0, 1) if prev_v > 0 else None,
            'n_pos': ns[-1],
            'dn_pos': ns[-1] - (ns[-2] if len(ns) >= 2 else 0),
            'crowd_pct': crowd,
            'series_v': vals,
            'series_n': ns,
        }

    return {
        'meta': {'latest': latest_q, 'prev': prev_q, 'quarters': quarters, 'n_funds': jj['meta']['n_funds']},
        'stocks': stock_summary,
        'sectors': sector_summary,
    }

def load_l3():
    p = os.path.join(ROOT, 'shared', 'l3-snapshot.json')
    if not os.path.exists(p):
        return {}
    l3 = json.load(open(p, encoding='utf-8'))
    stks = l3.get('stocks') or {}
    out = {'asof': l3.get('asof'), 'stocks': {}}
    for x in ALL:
        if x['market'] == 'HK':
            c5 = x['code'][2:]
            if c5 in stks:
                d = stks[c5]
                out['stocks'][x['code']] = {
                    'hkc': d.get('hkc'),       # 南向持股占比%
                    'hkc20': d.get('hkc20'),   # 20日南向变化(pp)
                    'siPct': d.get('siPct'),   # 淡仓占比%
                    'siChg': d.get('siChg'),   # 淡仓变化
                    'sr': d.get('sr'),         # 沽空比率%
                    'dtc': d.get('dtc'),       # Days to cover
                    'ev': (d.get('ev') or [])[:4],
                }
    return out

def load_segments():
    idx_p = os.path.join(ROOT, 'segments', 'data', 'index.json')
    if not os.path.exists(idx_p):
        return {}
    items = json.load(open(idx_p, encoding='utf-8')).get('items') or []
    by_code = {it['code']: it for it in items}
    out = {}
    for x in ALL:
        c = x['code']
        if x['market'] == 'HK':
            k = c[2:] + '.HK'
        else:
            k = c[2:] + ('.SH' if c.startswith('sh') else '.SZ')
        if k in by_code and by_code[k].get('file'):
            fp = os.path.join(ROOT, 'segments', 'data', by_code[k]['file'])
            if os.path.exists(fp):
                co = json.load(open(fp, encoding='utf-8'))
                ann = ((co.get('segments') or {}).get('annual') or [])
                latest = ann[-1] if ann else None
                parts = []
                if latest and latest.get('parts'):
                    tot = latest.get('total') or sum(abs(p.get('value') or 0) for p in latest['parts']) or 1
                    for pt in sorted(latest['parts'], key=lambda z: z.get('value') or 0, reverse=True)[:6]:
                        val = pt.get('value')
                        if val is not None and val > 0:
                            parts.append({
                                'name': pt.get('name'),
                                'val': round(val, 2),
                                'pct': round(val / tot * 100.0, 1),
                            })
                out[c] = {
                    'label': latest.get('label') if latest else None,
                    'unit': (co.get('segments') or {}).get('unit', '亿元'),
                    'parts': parts,
                    'main_biz': ((co.get('profile') or {}).get('mainBusiness') or '')[:180],
                }
    return out

def main():
    res = {
        'macro': load_macro(),
        'funds': load_funds(),
        'l3': load_l3(),
        'segments': load_segments(),
    }
    json.dump(res, open(os.path.join(CACHE_DIR, 'repo_integrated.json'), 'w', encoding='utf-8'), ensure_ascii=False)
    print('Integrated repo data:')
    print('  macro keys:', list(res['macro'].keys()))
    print('  funds stocks with >0 holders:', sum(1 for v in res['funds']['stocks'].values() if v['n'] > 0), '/', len(ALL))
    print('  l3 HK stocks:', len(res['l3'].get('stocks', {})))
    print('  segments stocks:', len(res['segments']))

if __name__ == '__main__':
    main()
