#!/usr/bin/env python3.11
# -*- coding: utf-8 -*-
"""美股财报真实发布时间核实 (SEC EDGAR 8-K item 2.02)

对每个美股标的, 逐期抓取真实财报发布:
  - filingDate (真实公告日, 美东) -> 修正东财 NOTICE_DATE 的 +1 天偏差
  - acceptanceDateTime (UTC, 精确到秒) -> 判断盘前/盘后/盘中, 并换算北京时间
统一使用北京时间: 存储 bj=北京时间, tm=时段, 保留 et=美东时间, utc=UTC

输出 us_earnings_sec.json: {code: [{d(美东公告日), bj(北京时间), utc, et, tm, sub, rd, yoy, acc}]}
"""
import json, os, re, time, urllib.request, datetime, sys
from concurrent.futures import ThreadPoolExecutor, as_completed

ART = '/root/.codebuddy/artifact/2f8a7d30-9c21-4f0b-1d91-1370492e5000'
UA = {'User-Agent': 'workbuddy-research admin@example.com', 'Accept-Encoding': 'gzip, deflate'}

def get(url, retries=3, timeout=25):
    import gzip
    for k in range(retries):
        try:
            req = urllib.request.Request(url, headers=UA)
            with urllib.request.urlopen(req, timeout=timeout) as r:
                data = r.read()
                if r.headers.get('Content-Encoding') == 'gzip':
                    data = gzip.decompress(data)
                return json.loads(data.decode('utf-8', 'ignore'))
        except Exception:
            time.sleep(0.6 * (k + 1))
    return None

# ticker -> CIK
TICK = json.load(open('/tmp/sec_tickers.json', encoding='utf-8'))
CIK = {}
for v in TICK.values():
    CIK[v['ticker'].upper()] = int(v['cik_str'])

# 美股标的池 + 现有业绩(用于报告期/yoy匹配)
s = open('/workspace/events/data.js', encoding='utf-8').read()
D = json.loads(s[s.find('{'):s.rfind('}') + 1])
US = [c for c, m in D['markets'].items() if m == 'us']
CACHE = (json.load(open(ART + '/earnings_hk_us.json', encoding='utf-8')).get('us') or {})
CUR = (json.load(open(ART + '/earnings_cache.json', encoding='utf-8')) if os.path.exists(ART + '/earnings_cache.json') else {})

CUT = '2021-01-01'

def us_et_offset(dt_utc):
    """美东 UTC 偏移(小时): EDT=-4(3月第2周日~11月第1周日), EST=-5"""
    y = dt_utc.year
    # 夏令时起: 3月第2个周日 02:00 local; 止: 11月第1个周日 02:00 local
    def nth_sunday(year, month, n):
        d = datetime.date(year, month, 1)
        # weekday: Mon=0 ... Sun=6
        first_sun = 1 + (6 - d.weekday()) % 7
        return datetime.date(year, month, first_sun + 7 * (n - 1))
    dst_start = nth_sunday(y, 3, 2)
    dst_end = nth_sunday(y, 11, 1)
    d = dt_utc.date()
    if dst_start <= d < dst_end:
        return -4
    return -5

def timing_of(utc_str):
    """返回 (et_date, et_hhmm, tm, bj_datetime_str)
    关键修复: SEC 盘后 17:30 ET 之后提交的 8-K, filingDate 会顺延到次日,
    但 acceptanceDateTime 仍是当日晚间 ET! 事件日 d 必须取 et_date 而非 filingDate,
    否则 d=次日 + tm=盘后 会导致基准日与反应日整体错后 1 个交易日。"""
    dt = datetime.datetime.strptime(utc_str[:19], '%Y-%m-%dT%H:%M:%S')
    off = us_et_offset(dt)
    et = dt + datetime.timedelta(hours=off)
    bj = dt + datetime.timedelta(hours=8)
    hhmm = et.hour * 60 + et.minute
    if hhmm < 9 * 60 + 30:
        tm = '盘前'
    elif hhmm < 16 * 60:
        tm = '盘中'
    else:
        tm = '盘后'
    return et.strftime('%Y-%m-%d'), f'{et.hour:02d}:{et.minute:02d}', tm, bj.strftime('%Y-%m-%d %H:%M:%S')

def sub_of_report(rd):
    if not rd: return None
    md = rd[5:7]
    if md == '12': return '年报业绩'
    if md == '03': return '一季报业绩'
    if md == '06': return '中报业绩'
    if md == '09': return '三季报业绩'
    return None

def fetch_one(code):
    cik = CIK.get(code.upper().replace('.', '-'))
    if not cik:
        return code, []
    url = f'https://data.sec.gov/submissions/CIK{cik:010d}.json'
    d = get(url)
    if not d or 'filings' not in d:
        return code, []
    r = d['filings']['recent']
    forms = r.get('form', [])
    items = r.get('items', [])
    fdates = r.get('filingDate', [])
    rdates = r.get('reportDate', [])
    accs = r.get('accessionNumber', [])
    ads = r.get('acceptanceDateTime', [])
    out = []
    today_str = datetime.date.today().isoformat()
    for form, item, fd, rd, acc, ad in zip(forms, items, fdates, rdates, accs, ads):
        if form != '8-K' or '2.02' not in (item or ''):
            continue
        if not fd or fd < CUT or fd > today_str:
            continue
        if not ad:
            continue
        et_date, et_hhmm, tm, bj = timing_of(ad)
        # 用 ET 实际发布日(et_date)作为事件日 d, 修复 SEC 17:30 ET 后 filingDate 顺延次日的偏差
        d_use = et_date
        mo = int(d_use[5:7])
        if mo <= 3:
            sub, rd_est = '年报业绩', f'{int(d_use[:4])-1}-12-31'
        elif mo <= 6:
            sub, rd_est = '一季报业绩', f'{int(d_use[:4])}-03-31'
        elif mo <= 9:
            sub, rd_est = '中报业绩', f'{int(d_use[:4])}-06-30'
        else:
            sub, rd_est = '三季报业绩', f'{int(d_use[:4])}-09-30'
        out.append({'d': d_use, 'fd': fd, 'bj': bj, 'utc': ad, 'et': et_hhmm, 'tm': tm,
                    'sub': sub, 'rd': rd_est, 'acc': acc})
    # 按 35 天窗口聚类去重(避免非自然年财报公司如1月+3月同属<=3月被误合并), 窗口内保留最晚一条正式财报
    out.sort(key=lambda x: x['d'])
    dedup = []
    for r in out:
        if dedup:
            d0 = datetime.datetime.strptime(dedup[-1]['d'], '%Y-%m-%d').date()
            d1 = datetime.datetime.strptime(r['d'], '%Y-%m-%d').date()
            if (d1 - d0).days <= 35:
                dedup[-1] = r
                continue
        dedup.append(r)
    return code, dedup

def main():
    result = {}
    done = 0
    t0 = time.time()
    # 串行 + 限速, SEC 要求 <=10 req/s
    for code in US:
        c, rows = fetch_one(code)
        if rows:
            result[c] = rows
        done += 1
        if done % 50 == 0:
            print(f'  {done}/{len(US)} 有数据{len(result)} 用时{time.time()-t0:.0f}s', flush=True)
        time.sleep(0.12)
    out = ART + '/us_earnings_sec.json'
    json.dump(result, open(out, 'w', encoding='utf-8'), ensure_ascii=False)
    print(f'完成: 覆盖 {len(result)}/{len(US)} 只, 事件 {sum(len(v) for v in result.values())} 条, 用时 {time.time()-t0:.0f}s', flush=True)
    # 样本
    for c in ['AAPL', 'MSFT', 'NVDA', 'TSLA']:
        if c in result:
            print(c, [(r['d'], r['bj'], r['tm']) for r in result[c][-4:]], flush=True)

if __name__ == '__main__':
    main()
