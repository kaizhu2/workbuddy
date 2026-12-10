#!/usr/bin/env python3
"""增量修复港股股价复权：仅重抓港股季末价（hkfqkline 前复权，无复权数据时回退 day），
A股数据保持不变。重算技能榜/加减仓指标后写回 data.js。"""
import os, json, time, datetime
import concurrent.futures as cf
import lib_jj as JJ
from build import log

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, '..', 'data.js')


def main():
    t0 = time.time()
    s = open(DATA, encoding='utf-8').read()
    d = json.loads(s[s.index('=') + 1:].rstrip().rstrip(';'))
    meta = d['meta']
    quarters = meta['quarters']
    L = meta['latest']
    NOWQ = JJ.next_quarter(L)
    stocks = d['stocks']

    hk_codes = [c for c, st in stocks.items() if st['hk']]
    log(f'重抓 {len(hk_codes)} 只港股季末价（hkfqkline 前复权），季度窗口 {quarters[0]}..{L}')

    def one(c):
        day = JJ.kline_map(c, True, 'day', 900)
        week = JJ.kline_map(c, True, 'week', 220)
        m = dict(week); m.update(day)
        p = {}
        for q in quarters:
            cand = [dt for dt in m if dt <= JJ.qend(q)]
            if cand:
                p[q] = round(m[cand[-1]], 3)
        return c, p

    prices = {}
    with cf.ThreadPoolExecutor(max_workers=6) as ex:
        futs = {ex.submit(one, c): c for c in hk_codes}
        for i, fu in enumerate(cf.as_completed(futs), 1):
            c = futs[fu]
            try:
                _, p = fu.result()
                if p:
                    prices[c] = p
            except Exception:
                pass
            if i % 100 == 0:
                log(f'    hk价格 {i}/{len(hk_codes)}')

    updated = 0
    for c, p in prices.items():
        stocks[c]['p'].update(p)   # 只更新季度键，保留 p[NOWQ] 现价
        updated += 1
    log(f'港股季末价已更新 {updated}/{len(hk_codes)} 只')

    # 重算依赖价格的指标
    skill, total, nowq = JJ.compute_skill(d)
    d['meta']['skill'] = skill
    d['meta']['skill_note']['total_funds'] = total
    d['meta']['skill_note']['latest'] = L
    d['meta']['skill_note']['now_ret_label'] = L + '调仓至今'
    acc = JJ.compute_accum(d)
    d['meta']['accum'] = acc
    d['meta']['accum_note'] = acc['note']
    meta['generated_at'] = datetime.datetime.now().strftime('%Y-%m-%d %H:%M')
    meta['price_fix'] = '港股季末价改走腾讯 hkfqkline 前复权，已消除拆股/合股假断层'

    js = 'window.JJ_DATA=' + json.dumps(d, ensure_ascii=False, separators=(',', ':')) + ';'
    open(DATA, 'w', encoding='utf-8').write(js)
    log(f'[OK] {DATA} {len(js)/1024/1024:.2f}MB · 港股更新 {updated} · 参评 {total} · 耗时 {(time.time()-t0)/60:.1f}分钟')


if __name__ == '__main__':
    main()
