#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""用修复后的 segments.py 全量重算所有快照的 segments 字段（保留 KPI/quote/profile 不变）。

用法：
  python3 repair_all.py --limit 30 --workers 6      # 小规模测试
  python3 repair_all.py --workers 6                  # 全量

与 update.py 的区别：只重抓分部产品结构（fetch_series），不碰 KPI/财报/行情，
速度快 2-3 倍；保留快照里已有的 ccy（港股披露币种），避免额外请求。
失败的重试 2 次；全程写 .tmp 后 os.replace 原子替换。
"""
import argparse, glob, json, os, sys, time
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone, timedelta

import emlib
import segments as seg
import company

HERE = os.path.dirname(os.path.abspath(__file__))
CO = os.path.normpath(os.path.join(HERE, '..', '..', 'segments', 'data', 'co'))
TZ_BJ = timezone(timedelta(hours=8))


def now_bj():
    return datetime.now(TZ_BJ).strftime('%Y-%m-%d %H:%M')


def repair_one(path):
    try:
        with open(path, encoding='utf-8') as f:
            d = json.load(f)
    except Exception as e:
        return {'ok': False, 'file': os.path.basename(path), 'err': 'read: ' + str(e)[:80]}
    sym = {'mkt': d.get('mkt'), 'code': d.get('code')}
    if not sym['mkt'] or not sym['code']:
        return {'ok': False, 'file': os.path.basename(path), 'err': 'bad sym'}
    old_ccy = (d.get('segments') or {}).get('ccy')
    last = None
    for attempt in range(3):
        try:
            s = seg.fetch_series(sym, ccy=old_ccy)
            last = None
            break
        except Exception as e:
            last = str(e)[:80]
            time.sleep(1.5 * (attempt + 1))
    if last or not s:
        return {'ok': False, 'file': os.path.basename(path), 'err': last or 'no series'}

    s['ccy'] = old_ccy or emlib.CCY_NAME[sym['mkt']]
    # 重算 fqPos / YoY（与 company.build_company 一致）
    for lst in (s['annual'], s['interim']):
        for p in lst:
            lab = p['label']
            try:
                p['fy'] = int(lab.replace('FY', '').split('Q')[0].split('H')[0])
            except Exception:
                p['fy'] = 0
            if 'Q' in lab:
                p['fqPos'] = int(lab.split('Q')[1])
            elif 'H' in lab:
                p['fqPos'] = int(lab.split('H')[1]) * 2
            else:
                p['fqPos'] = 4
    company.compute_yoy(s['annual'])
    company.compute_yoy(s['interim'])

    d['segments'] = s
    d['updated'] = now_bj()
    tmp = path + '.tmp'
    with open(tmp, 'w', encoding='utf-8') as f:
        json.dump(d, f, ensure_ascii=False, separators=(',', ':'))
        f.write('\n')
    os.replace(tmp, path)
    return {'ok': True, 'file': os.path.basename(path), 'name': d.get('name'),
            'annual': len(s['annual']), 'interim': len(s['interim']),
            'events': len(s['events'])}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--limit', type=int, default=0)
    ap.add_argument('--workers', type=int, default=6)
    ap.add_argument('--filter', default='', help='只处理文件名含此串的')
    args = ap.parse_args()

    files = sorted(glob.glob(os.path.join(CO, '*.json')))
    if args.filter:
        files = [f for f in files if args.filter in os.path.basename(f)]
    if args.limit:
        files = files[:args.limit]
    print('repair %d files (workers=%d)' % (len(files), args.workers), flush=True)

    ok, fail, t0 = 0, [], time.time()
    with ThreadPoolExecutor(max_workers=max(1, args.workers)) as ex:
        futs = {ex.submit(repair_one, f): f for f in files}
        for i, fut in enumerate(as_completed(futs), 1):
            r = fut.result()
            if r['ok']:
                ok += 1
            else:
                fail.append(r)
            if i % 50 == 0 or i == len(files):
                print('  %d/%d ok=%d fail=%d  %.0fs' % (i, len(files), ok, len(fail), time.time() - t0), flush=True)
    print('DONE ok=%d fail=%d  %.0fs' % (ok, len(fail), time.time() - t0))
    if fail:
        json.dump(fail, open('/tmp/repair_fail.json', 'w'), ensure_ascii=False, indent=1)
        print('failed files:', [f['file'] for f in fail[:20]])


if __name__ == '__main__':
    main()
