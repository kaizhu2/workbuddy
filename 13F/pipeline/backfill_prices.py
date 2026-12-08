#!/usr/bin/env python3
"""为映射中引用但 prices_ext 缺失的 ticker 补抓季度价格（不修改任何映射）

用法： python3 backfill_prices.py [max_n]
按最新季度持仓市值降序补抓；增量落盘，可随时中断续跑。
"""
import json, gzip, os, sys, datetime, concurrent.futures as cf

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import fetch_px

MAXN = int(sys.argv[1]) if len(sys.argv) > 1 else 10 ** 9


def main():
    cmap = json.load(gzip.open(HERE + '/cusip_map_named.json.gz', 'rt', encoding='utf-8'))
    raw = json.load(gzip.open(HERE + '/holdings_raw.json.gz', 'rt', encoding='utf-8'))
    ext = json.load(open(HERE + '/prices_ext.json'))
    allq = sorted({q for _, f in raw.items() for q in f.get('quarters', {})})
    target = allq[-12:]

    val = {}
    for _, f in raw.items():
        for r in f.get('quarters', {}).get(target[-1], []):
            v = cmap.get(r['c']) or {}
            t = v.get('t')
            if isinstance(t, str) and t:
                val[t] = val.get(t, 0) + (r.get('v') or 0)
    need = [t for t in sorted(val, key=lambda x: -val[x]) if t not in ext][:MAXN]
    print('tickers needing prices:', len(need), flush=True)

    def fetch_one(t):
        start = (datetime.date.fromisoformat(target[0]) - datetime.timedelta(days=14)).isoformat()
        by = fetch_px.fetch_history(t, start)
        px, mcap = fetch_px.fetch_summary(t)
        qarr = [fetch_px.qclose(by, q) for q in target]
        if all(v is None for v in qarr) and px is None:
            return t, None
        return t, {'q': qarr, 'px': px, 'mcap': mcap, 'pxDate': max(by).isoformat() if by else None}

    done = ok = 0
    with cf.ThreadPoolExecutor(max_workers=8) as exx:
        for tt, entry in exx.map(fetch_one, need):
            done += 1
            if entry is not None:
                ext[tt] = entry
                ok += 1
            if done % 100 == 0:
                print('  priced', done, '/', len(need), 'ok', ok, flush=True)
                json.dump(ext, open(HERE + '/prices_ext.json', 'w'))
                json.dump({t: v['q'][-12:] for t, v in ext.items() if len(v.get('q', [])) == 12},
                          open(HERE + '/prices.json', 'w'))
    json.dump(ext, open(HERE + '/prices_ext.json', 'w'))
    json.dump({t: v['q'][-12:] for t, v in ext.items() if len(v.get('q', [])) == 12},
              open(HERE + '/prices.json', 'w'))
    print('done:', done, 'fetched:', ok, '| prices_ext total:', len(ext))


if __name__ == '__main__':
    main()
