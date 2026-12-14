#!/usr/bin/env python3
"""重抓全站季末前复权价，覆盖陈旧/错误的历史季末价。
根因：部分 A 股 fqkline 曾回退到未复权/最早值，导致 2024Q2 起多季度价格相同（如 58.223），
     使季末涨跌、至今涨跌等全部错误。本脚本对全部股票的所有季度重取真前复权价并覆盖，
     再重算 skill / accum，保证全站价格口径一致。"""
import os, json, time, datetime
from concurrent.futures import ThreadPoolExecutor, as_completed
import requests
import lib_jj as JJ
from build import log

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, '..', 'data.js')
MUA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) AppleWebKit/605.1.15 Version/16.0 Mobile/15E148 Safari/604.1'


def fq_series(code, hk):
    p = JJ.tx_prefix(code, hk)
    if hk:
        u = f'https://ifzq.gtimg.cn/appstock/app/hkfqkline/get?param={p},day,,,900,qfq'
    else:
        u = f'https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param={p},day,,,640,qfq'
    try:
        d = requests.get(u, headers={'User-Agent': MUA}, timeout=20).json()['data'][p]
        rows = d.get('qfqday') or d.get('day') or []
        return {r[0][:10]: float(r[2]) for r in rows if len(r) > 2}
    except Exception:
        return {}


def main():
    t0 = time.time()
    raw = open(DATA, encoding='utf-8').read()
    d = json.loads(raw[raw.index('=') + 1:].rstrip().rstrip(';'))
    meta = d['meta']; Q = meta['quarters']; stocks = d['stocks']

    def one(c):
        hk = bool(stocks[c].get('hk'))
        ser = fq_series(c, hk)
        vals = {}
        for q in Q:
            qe = JJ.qend(q)
            cand = [dt for dt in ser if dt <= qe]
            if cand:
                vals[q] = round(ser[cand[-1]], 3)
        # 现价：用最新收盘（data.js 已有的 now 更接近实时，保留）
        return c, vals

    fixed = 0; miss = 0
    with ThreadPoolExecutor(max_workers=10) as ex:
        futs = {ex.submit(one, c): c for c in stocks}
        for i, fu in enumerate(as_completed(futs), 1):
            c = futs[fu]
            try:
                _, vals = fu.result()
                p = stocks[c].setdefault('p', {})
                for q, v in vals.items():
                    if abs(p.get(q, 0) - v) > 1e-6:
                        fixed += 1
                    p[q] = v
                if not vals:
                    miss += 1
            except Exception:
                miss += 1
            if i % 300 == 0:
                log(f'    prices {i}/{len(stocks)}')
    log(f'季末价重抓完成：变更 {fixed} 个价格点，失败 {miss} 只')

    # 重算依赖价格的指标
    skill, total, nowq = JJ.compute_skill(d)
    d['meta']['skill'] = skill
    d['meta']['skill_note']['total_funds'] = total
    d['meta']['skill_note']['latest'] = meta['latest']
    d['meta']['skill_note']['now_ret_label'] = meta['latest'] + '调仓至今'
    acc = JJ.compute_accum(d)
    d['meta']['accum'] = acc
    d['meta']['accum_note'] = acc['note']
    meta['generated_at'] = datetime.datetime.now().strftime('%Y-%m-%d %H:%M')
    meta['price_fix'] = '全部季末价重抓真前复权：A股fqkline(qfq)、港股hkfqkline(qfq)；修复A股历史季末价陈旧等值问题'

    js = 'window.JJ_DATA=' + json.dumps(d, ensure_ascii=False, separators=(',', ':')) + ';'
    open(DATA, 'w', encoding='utf-8').write(js)
    have = sum(1 for x in stocks.values() for q in Q if (x.get('p') or {}).get(q))
    log(f'[OK] {DATA} {len(js)/1024/1024:.2f}MB · 价格覆盖 {have}/{len(stocks)*len(Q)} ({have/(len(stocks)*len(Q))*100:.0f}%) · 参评 {total} · 耗时 {(time.time()-t0)/60:.1f}分钟')


if __name__ == '__main__':
    main()
