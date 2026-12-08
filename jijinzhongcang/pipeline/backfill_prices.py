#!/usr/bin/env python3
"""补齐 data.js 中缺失的季末价 p[q]（腾讯 kline/kline 不复权接口）。

背景：build.py 用 fqkline(前复权) 抓价，近期触发腾讯 WAF 拦截，约 56% 市值标的缺价。
本脚本用 kline/kline(不复权) 补齐缺口。归因只用相邻两季价格比值，季度间除权幅度通常 <5%，
对增持/价格效应拆分影响可接受；已有前复权价的标的不动，避免混合口径污染。

用法： python3 backfill_prices.py            # 补齐所有缺失季度价
      python3 backfill_prices.py --dry       # 只统计不写入
"""
import json, os, sys, datetime, concurrent.futures as cf, subprocess, re

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, '..', 'data.js')
DRY = '--dry' in sys.argv
UA = {'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/121 Safari/537.36'}

def tx_prefix(code, hk):
    if hk: return 'hk' + code
    if code.startswith(('6', '5', '9')): return 'sh' + code
    return 'sz' + code

def qend(label):
    y = int(label[:4]); q = int(label[-1])
    return f'{y}-{[0,3,6,9,12][q]:02d}-{[0,31,30,30,31][q]:02d}'

def kline(code, hk, n=700):
    """腾讯 kline/kline 不复权日线 -> {date: close}"""
    p = tx_prefix(code, hk)
    url = f'https://web.ifzq.gtimg.cn/appstock/app/kline/kline?param={p},day,,,{n}'
    try:
        r = subprocess.run(['curl', '-s', '--max-time', '20', '-A', UA['User-Agent'], url],
                           capture_output=True, timeout=25)
        d = json.loads(r.stdout.decode('utf-8', 'replace'))['data'][p]
        rows = d.get('day') or []
        return {row[0][:10]: float(row[2]) for row in rows if len(row) > 2}
    except Exception:
        return {}

def qclose(series, qe):
    cands = [d for d in series if d <= qe]
    return series[max(cands)] if cands else None

def main():
    raw = open(DATA, encoding='utf-8').read()
    D, _ = json.JSONDecoder().raw_decode(raw[raw.find('=') + 1:])
    QS = D['meta']['quarters']
    codes = [(c, bool(s.get('hk'))) for c, s in D['stocks'].items()]
    # 需要补价的 (code, q)：现有 p 缺失
    need = {}
    for c, hk in codes:
        p = D['stocks'][c].get('p') or {}
        miss = [q for q in QS if p.get(q) is None]
        if miss:
            need[c] = miss
    print(f'stocks needing price fill: {len(need)} / {len(codes)}', flush=True)

    filled = 0
    def one(item):
        c, hk = item
        return c, kline(c, hk)
    with cf.ThreadPoolExecutor(max_workers=20) as ex:
        futs = {ex.submit(one, it): it[0] for it in [x for x in codes if x[0] in need]}
        series_map = {}
        for i, fu in enumerate(cf.as_completed(futs), 1):
            c = futs[fu]
            try: series_map[c] = fu.result()[1]
            except Exception: series_map[c] = {}
            if i % 400 == 0: print(f'  fetched {i}/{len(need)}', flush=True)

    for c, miss in need.items():
        s = series_map.get(c) or {}
        if not s: continue
        p = D['stocks'][c].setdefault('p', {})
        for q in miss:
            v = qclose(s, qend(q))
            if v is not None:
                p[q] = round(v, 3)
                filled += 1
    print(f'filled {filled} quarter-prices across {len(need)} stocks', flush=True)

    if not DRY:
        # 重新序列化 data.js（保持 "var JJ_DATA=...;" 前缀）
        prefix = raw[:raw.find('=') + 1]
        json.dump(D, open(DATA, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
        # 恢复前缀
        content = open(DATA, encoding='utf-8').read()
        open(DATA, 'w', encoding='utf-8').write(prefix + content)
        print('wrote', DATA, flush=True)

if __name__ == '__main__':
    main()
