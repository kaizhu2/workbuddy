#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""离线审计所有快照的分部错漏：无需重新抓取，直接读快照检测异常。
检测项：
  1. 分部单季值与去年同期比值离群（<0.25 或 >4，且绝对>5亿）→ 疑似错配
  2. 单季 total 与去年同期比值离群 → 疑似跨口径荒谬值
  3. parts 求和与 total 偏差 > 5%
输出问题清单 JSON 到 stdout 或文件。
"""
import json, os, glob, sys

CO = os.path.normpath(os.path.join(os.path.dirname(__file__), '..', '..', 'onepager', 'data', 'co'))

def norm(s): return ''.join(c for c in s if c.isalnum()).lower()

def audit_file(path):
    d = json.load(open(path, encoding='utf-8'))
    sg = d.get('segments') or {}
    issues = []
    for kind in ('annual', 'interim'):
        rows = sg.get(kind) or []
        # 建同期对照：annual 用 fy-1，interim 用 label 的 Q/H 位置 + fy-1
        idx = {}
        for p in rows:
            lab = p.get('label', '')
            idx[lab] = p
        for p in rows:
            lab = p.get('label', '')
            # 定位去年同期
            import re
            m = re.match(r'(?:FY)?(\d{4})(Q\d|H\d)?', lab)
            if not m: continue
            fy = int(m.group(1)); pos = m.group(2) or ''
            prev_lab = ('FY' if kind == 'annual' else '') + str(fy-1) + pos
            # 兼容 annual FY2024 vs 2024
            prev = idx.get(prev_lab) or idx.get(str(fy-1) + pos)
            if not prev: continue
            pv = {}; tv = {}
            for x in prev.get('parts', []): pv[norm(x['name'])] = x['value']
            tot_prev = prev.get('total') or 0
            # total 离群
            tot = p.get('total') or 0
            if tot_prev > 5 and (tot > tot_prev*4 or tot < tot_prev*0.25):
                issues.append({'kind':'total_outlier','period':lab,'cur':round(tot,1),'prev':round(tot_prev,1)})
            for x in p.get('parts', []):
                v = x['value']; k = norm(x['name'])
                b = pv.get(k)
                if b and b > 5 and (v > b*4 or v < b*0.25):
                    issues.append({'kind':'part_outlier','period':lab,'part':x['name'],'cur':round(v,1),'prev':round(b,1)})
            # parts 求和偏差
            s = sum(x['value'] for x in p.get('parts', []))
            if tot > 0 and abs(s - tot) / tot > 0.05:
                issues.append({'kind':'sum_mismatch','period':lab,'total':round(tot,1),'sum':round(s,1)})
    return {'file': os.path.basename(path), 'mkt': d.get('mkt'), 'code': d.get('code'),
            'name': d.get('name'), 'issues': issues}

def main():
    files = sorted(glob.glob(os.path.join(CO, '*.json')))
    out = []
    for f in files:
        try:
            r = audit_file(f)
            if r['issues']:
                out.append(r)
        except Exception as e:
            out.append({'file': os.path.basename(f), 'error': str(e)[:100], 'issues': []})
    json.dump(out, open('/tmp/audit_result.json','w'), ensure_ascii=False, indent=1)
    print('audited %d files, %d files with issues' % (len(files), len(out)))
    tot = sum(len(r['issues']) for r in out)
    print('total issues:', tot)
    from collections import Counter
    c = Counter(i['kind'] for r in out for i in r['issues'])
    print('by kind:', dict(c))
    for r in out[:15]:
        print(' ', r['file'], r.get('name'), '|', r['issues'][:3])

if __name__ == '__main__':
    main()
