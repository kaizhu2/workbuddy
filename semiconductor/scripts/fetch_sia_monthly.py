#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""SIA/WSTS 全球半导体月度销售额抓取器

从 SIA 官方新闻稿（semiconductors.org）解析全球月度销售额（三个月移动平均口径）与同比。
覆盖 post-sitemap 中 2023-10 至 2026-10 的月度新闻稿，补齐总览页近三年月度图。

输出：data/sia_monthly.json = {meta, series: {YYYY-MM: {sales, yoy, src}}}
用法：python3 scripts/fetch_sia_monthly.py
"""
import json, os, re, time, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.normpath(os.path.join(HERE, '..', 'data', 'sia_monthly.json'))
UA = {'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36'}
MON = {m.lower(): i+1 for i, m in enumerate('January February March April May June July August September October November December'.split())}


def get(u, tries=3):
    for i in range(tries):
        try:
            return urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=20).read().decode('utf-8', 'ignore')
        except Exception as e:
            if i == tries-1:
                print('  FAIL', str(e)[:60], u[:80])
                return None
            time.sleep(1 + i)
    return None


def clean(t):
    t = re.sub(r'<script.*?</script>', '', t, flags=re.S)
    t = re.sub(r'<style.*?</style>', '', t, flags=re.S)
    return re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', ' ', t))


def parse(t):
    """从新闻稿正文抽取所有 (YYYY-MM, 销售额$B) 数据点。"""
    pts = {}
    def add(mon, yr, val):
        mon = MON.get(mon.lower()) if mon else None
        try: yr = int(yr); val = float(str(val).replace(',', ''))
        except Exception: return
        if not mon or yr < 2022 or yr > 2030: return
        pts[f'{yr:04d}-{mon:02d}'] = round(val, 2)

    # $X billion during/for/in the month of Month YYYY
    for m in re.finditer(r'\$([\d,]+(?:\.\d+)?)\s*billion\s+(?:during|for|in)\s+the\s+month\s+of\s+(\w+)\s+(\d{4})', t, re.I):
        add(m.group(2), m.group(3), m.group(1))
    # Sales in Month YYYY were $X billion
    for m in re.finditer(r'(?:Sales|sales)\s+(?:in|for(?:\s+the\s+month\s+of)?)\s+(\w+)\s+(\d{4})[^.]{0,90}?\$([\d,]+(?:\.\d+)?)\s*billion', t, re.I):
        add(m.group(1), m.group(2), m.group(3))
    # the Month YYYY total of $X billion
    for m in re.finditer(r'the\s+(\w+)\s+(\d{4})\s+total\s+of\s+\$([\d,]+(?:\.\d+)?)\s*billion', t, re.I):
        add(m.group(1), m.group(2), m.group(3))
    return pts


def main():
    sitemap = get('https://www.semiconductors.org/post-sitemap.xml')
    if not sitemap: return 1
    blocks = re.findall(r'<url>(.*?)</url>', sitemap, re.S)
    cand = []
    for b in blocks:
        lm = re.search(r'<lastmod>([^<]+)</lastmod>', b)
        lo = re.search(r'<loc>([^<]+)</loc>', b)
        if not (lm and lo): continue
        if lm.group(1)[:10] >= '2023-11-01' and 'sales' in lo.group(1).lower():
            cand.append((lm.group(1)[:10], lo.group(1)))
    cand.sort()
    print('候选新闻稿', len(cand))

    series = {}
    def setv(ym, sales=None, yoy=None, url=''):
        v = series.setdefault(ym, {'sales': None, 'yoy': None, 'src': url})
        if sales is not None and v['sales'] is None: v['sales'] = sales
        if yoy is not None and v['yoy'] is None: v['yoy'] = yoy

    for date, url in cand:
        t = clean(get(url) or '')
        if not t: continue
        for ym, sales in parse(t).items():
            setv(ym, sales=sales, url=url)
        time.sleep(0.12)

    # 少数月份新闻稿用季度/环比口径，单独补录（均来自 SIA 官方正文）
    EXTRA = {
        '2022-12': (43.6, 'https://www.semiconductors.org/global-semiconductor-sales-increase-3-2-in-2022-despite-second-half-slowdown/'),
        '2023-03': (39.8, 'https://www.semiconductors.org/global-semiconductor-sales-decrease-8-7-in-first-quarter-march-sales-tick-up-month-to-month-for-first-time-since-may-2022/'),
        '2023-06': (41.5, 'https://www.semiconductors.org/global-semiconductor-sales-increase-4-7-in-q2-compared-to-q1/'),
    }
    for ym, (val, url) in EXTRA.items():
        if ym not in series or series[ym]['sales'] is None:
            setv(ym, sales=val, url=url)

    # 相邻年份同月计算同比（填补官方未披露的）
    for ym, v in list(series.items()):
        yr, mo = int(ym[:4]), ym[5:7]
        prev = series.get(f'{yr-1:04d}-{mo}')
        if prev and v['yoy'] is None and prev.get('sales') and v.get('sales'):
            v['yoy'] = round((v['sales']/prev['sales']-1)*100, 1)

    # 用站点已核对逐月值覆盖 2025-01..2026-10（A 类）
    raw = open(os.path.join(HERE, '..', 'data', 'sector_data.js'), encoding='utf-8').read()
    D = json.loads(re.search(r'window\.SECTOR_DATA\s*=\s*(\{.*\})\s*;?\s*$', raw, re.S).group(1))
    tabs = {t['id']: t for t in D['tabs']}
    g = tabs['monthly']['blocks'][3]['charts']['global']
    for x, s, y in zip(g['x'], g['series'][0]['data'], g['series'][1]['data']):
        series[x] = {'sales': round(s, 2), 'yoy': y, 'src': 'sector_data.js (SIA 官方逐月核对)'}

    keys = sorted(series)
    result = {'meta': {
        'asof': max(keys) if keys else '',
        'source': 'SIA 官方新闻稿（semiconductors.org）+ 站点已核对逐月值',
        'note': '全球半导体月度销售额，SIA/WSTS 三个月移动平均口径；2023-10 至 2024-12 由新闻稿正文解析（同比由相邻年同月销售额计算），2025-01 起为站点已核对值。',
    }, 'series': {k: series[k] for k in keys}}
    json.dump(result, open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print('写入', OUT, '月份数', len(keys), keys[0], '..', keys[-1])
    for k in keys:
        print(' ', k, series[k]['sales'], series[k]['yoy'])
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
