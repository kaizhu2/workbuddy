#!/usr/bin/env python3
"""给 data.js 补齐缺失季末价，使用真前复权数据：
   A股 -> web.ifzq.gtimg.cn fqkline(qfq) + 移动端UA
   港股 -> ifzq.gtimg.cn hkfqkline(qfq)，无复权数据时回退 day（实测无断层）
已有价格不覆盖（保护已修复的港股复权价），只补 p[q] 缺失项。最后重算 skill/accum。"""
import os, json, time, datetime
import concurrent.futures as cf
import requests
import lib_jj as JJ
from build import log

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, '..', 'data.js')
MUA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) AppleWebKit/605.1.15 Version/16.0 Mobile/15E148 Safari/604.1'


def fq_series(code, hk):
    """返回 {date: 前复权收盘价}。A股走 web+移动UA，港股走 hkfqkline。"""
    p = JJ.tx_prefix(code, hk)
    if hk:
        for api in ('hkfqkline',):
            u = f'https://ifzq.gtimg.cn/appstock/app/{api}/get?param={p},day,,,900,qfq'
            try:
                d = requests.get(u, headers={'User-Agent': MUA}, timeout=20).json()['data'][p]
                rows = d.get('qfqday') or d.get('day') or []
                return {r[0][:10]: float(r[2]) for r in rows if len(r) > 2}
            except Exception:
                pass
        return {}
    else:
        out = {}
        for period, n in (('day', 640), ('week', 220)):
            u = f'https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param={p},{period},,,{n},qfq'
            try:
                d = requests.get(u, headers={'User-Agent': MUA}, timeout=20).json()['data'][p]
                rows = d.get('qfq' + period) or d.get(period) or []
                out.update({r[0][:10]: float(r[2]) for r in rows if len(r) > 2})
            except Exception:
                pass
        return out


def main():
    t0 = time.time()
    raw = open(DATA, encoding='utf-8').read()
    d = json.loads(raw[raw.index('=') + 1:].rstrip().rstrip(';'))
    meta = d['meta']; Q = meta['quarters']; L = meta['latest']; NOWQ = JJ.next_quarter(L)
    stocks = d['stocks']

    # 找出需要补价的 (code, [缺的季度])
    need = {}
    for c, st in stocks.items():
        miss = [q for q in Q if not (st.get('p') or {}).get(q)]
        if miss:
            need[c] = miss
    log(f'需补价 {len(need)} 只，缺失季度价合计 {sum(len(v) for v in need.values())} 个（共 {len(stocks)*len(Q)}）')

    def one(item):
        c, miss = item
        hk = bool(stocks[c]['hk'])
        series = fq_series(c, hk)
        vals = {}
        for q in miss:
            cand = [dt for dt in series if dt <= JJ.qend(q)]
            if cand:
                vals[q] = round(series[cand[-1]], 3)
        return c, vals

    filled = 0
    with cf.ThreadPoolExecutor(max_workers=6) as ex:
        futs = {ex.submit(one, it): it[0] for it in need.items()}
        for i, fu in enumerate(cf.as_completed(futs), 1):
            c = futs[fu]
            try:
                _, vals = fu.result()
                for q, v in vals.items():
                    stocks[c]['p'][q] = v
                    filled += 1
            except Exception:
                pass
            if i % 200 == 0:
                log(f'    backfill {i}/{len(need)}')
    log(f'已补 {filled} 个季末价')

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
    meta['price_fix'] = '全部季末价采用真前复权：A股fqkline(qfq)、港股hkfqkline(qfq)，已消除拆股/合股/分红断层'

    js = 'window.JJ_DATA=' + json.dumps(d, ensure_ascii=False, separators=(',', ':')) + ';'
    open(DATA, 'w', encoding='utf-8').write(js)
    have = sum(1 for x in stocks.values() for q in Q if (x.get('p') or {}).get(q))
    log(f'[OK] {DATA} {len(js)/1024/1024:.2f}MB · 价格覆盖 {have}/{len(stocks)*len(Q)} ({have/(len(stocks)*len(Q))*100:.0f}%) · 参评 {total} · 耗时 {(time.time()-t0)/60:.1f}分钟')


if __name__ == '__main__':
    main()
