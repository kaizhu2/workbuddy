#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""半导体终端 · 四大支柱龙头股价+成交额历史抓取器

为算力/存储/网络/能源四页的「行业龙头股价走势图」提供日K数据。
数据源（均公开）：
  - 美股：新浪 US_MinKService.getDailyK（含成交额 a，美元）
  - A股：腾讯 fqkline 前复权日K（成交量×收盘价=成交额，人民币）
  - 港股：腾讯 fqkline 日K（成交量×收盘价=成交额，港元）
  - 台股：TWSE 官方 STOCK_DAY（含成交金额，新台币）
  - 韩股：Naver siseJson（成交量×收盘价=成交额，韩元）

输出：data/leader_prices.json
  {meta, fx, dates:[YYYY-MM-DD...], stocks:{CODE:{name,mkt,code,ccy,close:[],amt:[]}}}
  close/amt 按 dates 对齐，缺失为 null。amt 为该市场本币金额。
用法：python3 scripts/fetch_leader_prices.py
"""
import json, os, re, sys, time, urllib.request, datetime, concurrent.futures

HERE = os.path.dirname(os.path.abspath(__file__))
CACHE = os.path.normpath(os.path.join(HERE, '..', 'data', 'leader_cache.json'))
OUT = os.path.normpath(os.path.join(HERE, '..', 'data', 'leader_prices.js'))
OUTJSON = os.path.normpath(os.path.join(HERE, '..', 'data', 'leader_prices.json'))
sys.path.insert(0, os.path.abspath(os.path.join(HERE, '..', '..')))
from tools.data_fetcher import HEADERS as UA, http_get as _df_http_get, fetch_kline_unified as _df_kline, safe_write_json as _df_safe_write_json
DAYS = 780  # 约 3 年交易日（统一3年窗口标准）

FX = {'USD': 1.0, 'CNY': 7.15, 'HKD': 7.80, 'TWD': 31.5, 'KRW': 1350.0}

# (pillar, name, mkt, code, currency, symbol-for-fetch)
LEADERS = {
 'compute': [
  ('寒武纪','A','688256','CNY'),('英伟达','US','NVDA','USD'),('博通','US','AVGO','USD'),
  ('海光信息','A','688041','CNY'),('超威半导体','US','AMD','USD'),('台积电','US','TSM','USD'),
  ('迈威尔科技','US','MRVL','USD'),('泛林集团','US','LRCX','USD'),('中微公司','A','688012','CNY'),
  ('Arm控股','US','ARM','USD'),('阿斯麦','US','ASML','USD'),('中芯国际','A','688981','CNY'),
  ('应用材料','US','AMAT','USD'),('北方华创','A','002371','CNY'),('英特尔','US','INTC','USD'),
  ('联发科','TW','2454','TWD'),('华虹半导体','HK','01347','HKD'),('日月光投控','TW','3711','TWD'),('鸿海','TW','2317','TWD'),
 ],
 'storage': [
  ('三星电子','KR','005930','KRW'),('SK海力士','KR','000660','KRW'),('闪迪','US','SNDK','USD'),
  ('美光科技','US','MU','USD'),('佰维存储','A','688525','CNY'),('兆易创新','A','603986','CNY'),
  ('江波龙','A','301308','CNY'),('希捷科技','US','STX','USD'),('西部数据','US','WDC','USD'),('澜起科技','A','688008','CNY'),
 ],
 'network': [
  ('中际旭创','A','300308','CNY'),('Lumentum','US','LITE','USD'),('新易盛','A','300502','CNY'),
  ('剑桥科技','A','603083','CNY'),('Arista网络','US','ANET','USD'),('光迅科技','A','002281','CNY'),
  ('Coherent','US','COHR','USD'),('天孚通信','A','300394','CNY'),('思科','US','CSCO','USD'),
  ('Credo','US','CRDO','USD'),('Astera Labs','US','ALAB','USD'),
 ],
 'energy': [
  ('圣邦股份','A','300661','CNY'),('Monolithic Power','US','MPWR','USD'),('Vertiv','US','VRT','USD'),
  ('麦格米特','A','002851','CNY'),('英维克','A','002837','CNY'),('德州仪器','US','TXN','USD'),
  ('士兰微','A','600460','CNY'),('时代电气','A','688187','CNY'),('斯达半导','A','603290','CNY'),
  ('安森美','US','ON','USD'),('Navitas','US','NVTS','USD'),('时代电气(H)','HK','03898','HKD'),
 ],
}


def get(url, tries=2, dec='utf-8', ref=None, timeout=15):
    h = {'Referer': ref} if ref else None
    r = _df_http_get(url, headers=h, timeout=timeout, retries=tries)
    return r.content.decode(dec, 'ignore') if r else None


def tx_a(code):
    if code.startswith('6'): return 'sh'+code
    if code.startswith(('0','3')): return 'sz'+code
    if code.startswith(('4','8','9')): return 'bj'+code
    return None


def fetch_us(code):
    url = 'https://stock.finance.sina.com.cn/usstock/api/jsonp_v2.php/var%%20t=/US_MinKService.getDailyK?symbol=%s&___qn=3' % code
    t = get(url, dec='gbk', ref='https://finance.sina.com.cn')
    if not t: return {}
    m = re.search(r'=\s*\((\[.*\])\)\s*;?\s*$', t.strip(), re.S)
    if not m: return {}
    try: arr = json.loads(m.group(1))
    except Exception: return {}
    out = {}
    for r in arr:
        try:
            d = r['d'][:10]; c = float(r['c']); a = float(r.get('a') or 0)
            if a <= 0 and r.get('v'): a = float(r['v'])*c
            out[d] = (round(c, 3), round(a/1e8, 4))  # 亿美元
        except Exception: continue
    return out


def fetch_tx(sym, currency):
    url = 'https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param=%s,day,,,%d,qfq' % (sym, DAYS)
    t = get(url, ref='https://gu.qq.com/')
    if not t: return {}
    try: j = json.loads(t); d = j['data'][sym]
    except Exception: return {}
    arr = d.get('qfqday') or d.get('day') or []
    out = {}
    mult = 1.0  # 腾讯 volume 单位为股
    for r in arr:
        try:
            day = r[0][:10]; c = float(r[2]); v = float(r[5]) if len(r) > 5 else 0
            amt = v*c*mult/1e8  # 亿本币
            out[day] = (round(c, 3), round(amt, 4))
        except Exception: continue
    return out


def fetch_tw(code):
    out = {}
    now = datetime.date.today()
    y, m = now.year, now.month
    for back in range(0, 8):
        yy = y - (back // 12); mm = m - (back % 12)
        if mm <= 0: mm += 12; yy -= 1
        url = 'https://www.twse.com.tw/exchangeReport/STOCK_DAY?response=json&date=%04d%02d01&stockNo=%s' % (yy, mm, code)
        t = get(url)
        if not t: continue
        try: j = json.loads(t); rows = j.get('data') or []
        except Exception: continue
        for r in rows:
            try:
                roc, vol, amt, op, hi, lo, cl = r[0], r[1], r[2], r[3], r[4], r[5], r[6]
                ry, rm, rd = [int(x) for x in roc.split('/')]
                day = '%04d-%02d-%02d' % (ry+1911, rm, rd)
                out[day] = (round(float(cl.replace(',','')), 2), round(float(amt.replace(',',''))/1e8, 4))  # 亿新台币
            except Exception: continue
        time.sleep(0.1)
    return out


def fetch_kr(code):
    end = datetime.date.today().strftime('%Y%m%d')
    begin = (datetime.date.today()-datetime.timedelta(days=260)).strftime('%Y%m%d')
    url = 'https://api.finance.naver.com/siseJson.naver?symbol=%s&requestType=1&startTime=%s&endTime=%s&timeframe=day' % (code, begin, end)
    t = get(url, ref='https://finance.naver.com')
    if not t: return {}
    m = re.search(r'\[\s*\[.*?\]\s*\]', t, re.S)
    if not m: return {}
    try: arr = json.loads(m.group(0).replace("'", '"'))
    except Exception: return {}
    out = {}
    for r in arr[1:]:
        try:
            d = str(r[0]); day = '%s-%s-%s' % (d[:4], d[4:6], d[6:8])
            c = float(r[4]); v = float(r[5])
            out[day] = (round(c, 1), round(v*c/1e8, 4))  # 亿韩元
        except Exception: continue
    return out


def fetch_one(item):
    name, mkt, code, ccy = item
    try:
        if mkt in ('US', 'A', 'HK'):
            sym = code if mkt == 'US' else (tx_a(code) if mkt == 'A' else 'hk' + code)
            bars = _df_kline(code, mkt, days=DAYS)
            data = {b['d']: (round(float(b['c']), 3), round(float(b.get('v') or 0) * float(b['c']) / 1e8, 4)) for b in bars if b.get('c', 0) > 0}
            if not data and mkt == 'US':
                data = fetch_us(code)
        elif mkt == 'TW':
            sym = 'tw'+code; data = fetch_tw(code)
        elif mkt == 'KR':
            sym = 'kr'+code; data = fetch_kr(code)
        else: data = {}; sym = code
        return sym, {'name': name, 'mkt': mkt, 'code': code, 'ccy': ccy, 'data': data}
    except Exception as e:
        return code, {'name': name, 'mkt': mkt, 'code': code, 'ccy': ccy, 'data': {}, 'err': str(e)[:60]}


def main():
    items = [it for lst in LEADERS.values() for it in lst]
    # 去重（跨支柱重复公司）
    seen = set(); uniq = []
    for it in items:
        k = (it[1], it[2])
        if k in seen: continue
        seen.add(k); uniq.append(it)
    print('唯一标的', len(uniq), flush=True)

    # 载入缓存（断点续抓）
    results = {}
    if os.path.exists(CACHE):
        try: results = json.load(open(CACHE, encoding='utf-8'))
        except Exception: results = {}

    # 老缓存：按 (mkt,code) 建索引，仅作为抓取失败时的兜底
    old_cache = {}
    for k, v in results.items():
        old_cache[(v.get('mkt'), v.get('code'))] = v

    def good(rec):
        n = len(rec.get('data', {}))
        return n >= 100 or (rec.get('mkt') == 'TW' and n >= 40)

    # 每次运行都重新抓取全部，保证股价新鲜；失败时用老缓存兜底
    def save_cache():
        json.dump(results, open(CACHE,'w',encoding='utf-8'), ensure_ascii=False, separators=(',',':'))

    results = {}
    with concurrent.futures.ThreadPoolExecutor(max_workers=8) as ex:
        futs = {ex.submit(fetch_one, it): it for it in uniq}
        done = 0
        for f in concurrent.futures.as_completed(futs):
            sym, rec = f.result()
            if not good(rec):
                old = old_cache.get((rec['mkt'], rec['code']))
                if old and good(old):
                    rec = dict(old); rec['err'] = (rec.get('err','') + ' 用缓存兜底')[:80]
            results[sym] = rec
            done += 1
            save_cache()
            n = len(rec['data'])
            print('  %2d/%d %-8s %-8s %s %d日 %s' % (done, len(uniq), rec['mkt'], rec['code'], rec['name'], n, rec.get('err','')), flush=True)

    # 统一日期轴：所有标的日期并集，取最近 DAYS 个
    alldates = set()
    for rec in results.values(): alldates.update(rec['data'].keys())
    dates = sorted(alldates)[-DAYS:]
    stocks = {}
    for sym, rec in results.items():
        close = [rec['data'].get(d,(None,None))[0] for d in dates]
        amt = [rec['data'].get(d,(None,None))[1] for d in dates]
        if not any(c is not None for c in close): continue
        stocks[sym] = {'name': rec['name'], 'mkt': rec['mkt'], 'code': rec['code'], 'ccy': rec['ccy'], 'close': close, 'amt': amt}

    out = {'meta': {
        'asof': dates[-1] if dates else '', 'days': len(dates),
        'source': '新浪美股日K/腾讯A港前复权日K/TWSE官方/Naver韩股',
        'note': 'close=本币收盘价，amt=本币成交额(亿)；按日期对齐，缺失为null；统一货币在构建图表时按FX折算为亿美元。',
    }, 'fx': FX, 'dates': dates, 'stocks': stocks}
    _df_safe_write_json(OUTJSON, out, min_items=3)
    open(OUT, 'w', encoding='utf-8').write('window.LEADER_PRICES = '+json.dumps(out, ensure_ascii=False, separators=(',', ':'))+';\n')
    print('写入', OUTJSON, len(stocks), '标的', len(dates), '交易日', dates[0], '..', dates[-1] if dates else '-')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
