#!/usr/bin/env python3
"""抓取 36 只股票的前复权日线，生成股价静态兜底数据 price-data.json。
数据源：
  - 美股：腾讯财经 usfqkline，代码用带交易所后缀的 tvTicker（如 AAPL.OQ）
  - 港股：腾讯财经 hkfqkline，5 位代码（如 hk00700）
  - A 股：新浪财经 CN_MarketData.getKLineData（前复权）
输出：price-data.json  {generated, source, stocks:{ finKey: [[date, close], ...] }}
"""
import json, time, urllib.request, urllib.error, datetime, sys, re

OUT = 'price-data.json'
UA = {'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'}

TX_US = 'https://web.ifzq.gtimg.cn/appstock/app/usfqkline/get?param={p}'
TX_HK = 'https://web.ifzq.gtimg.cn/appstock/app/hkfqkline/get?param={p}'
SINA  = 'https://money.finance.sina.com.cn/quotes_service/api/json_v2.php/CN_MarketData.getKLineData?symbol={s}&scale=240&ma=no&datalen={n}'
TXQ   = 'https://qt.gtimg.cn/q='

def get(url, tries=3, enc='utf-8'):
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers=UA)
            with urllib.request.urlopen(req, timeout=25) as r:
                return r.read().decode(enc, 'ignore')
        except Exception as e:
            if i == tries - 1:
                print('  FAIL', str(e)[:70], file=sys.stderr)
                return None
            time.sleep(1.0 * (i + 1))
    return None

def us_tickers(codes):
    """批量查美股 tvTicker（交易所后缀）。"""
    q = ','.join('us' + c for c in codes)
    txt = get(TXQ + q, enc='gbk')
    out = {}
    if not txt:
        return out
    for line in txt.split('\n'):
        m = re.match(r'v_us([A-Z.\-]+)="([^"]*)"', line)
        if not m:
            continue
        f = m.group(2).split('~')
        if len(f) > 2 and f[2]:
            out[m.group(1)] = f[2]
    return out

def tx_kline(base, key, want=2600):
    """腾讯前复权日线，从最新往前翻页。"""
    all_rows = []
    end = ''
    for page in range(5):
        take = min(1000, want - len(all_rows)) if want else 1000
        if take <= 0:
            break
        p = f'{key},day,,{end},{take},qfq'
        txt = get(base.format(p=p))
        if not txt:
            break
        try:
            j = json.loads(txt)
            node = (j.get('data') or {}).get(key) or {}
        except Exception:
            break
        arr = None
        for k in ('qfqday', 'day', 'qfqweek', 'week'):
            if isinstance(node.get(k), list) and node[k]:
                arr = node[k]
                break
        if not arr:
            break
        rows = []
        for x in arr:
            if isinstance(x, list) and len(x) >= 3:
                try:
                    c = float(x[2])
                    if c > 0:
                        rows.append((x[0], c))
                except Exception:
                    pass
        if not rows:
            break
        all_rows = rows + all_rows
        if len(rows) < take:
            break
        end = rows[0][0]
        time.sleep(0.2)
    return all_rows

def sina_kline(sym):
    txt = get(SINA.format(s=sym, n=2600))
    if not txt:
        return []
    try:
        arr = json.loads(txt)
    except Exception:
        return []
    return [(r['day'], float(r['close'])) for r in arr
            if r.get('day') and r.get('close') and float(r['close']) > 0]

def main():
    fin = json.load(open('fin-data.json'))
    stocks = fin['stocks']
    us_codes = [k[3:] for k in stocks if k.startswith('US:')]
    tickers = us_tickers(us_codes)
    print('美股 tvTicker:', tickers, file=sys.stderr)
    out = {}
    total = len(stocks)
    for idx, key in enumerate(sorted(stocks.keys()), 1):
        rows = []
        if key.startswith('US:'):
            code = key[3:]
            tk = tickers.get(code) or code
            rows = tx_kline(TX_US, 'us' + tk)
            if not rows:
                rows = tx_kline(TX_US, 'us' + code)
        elif key.startswith('HK:'):
            num = key[3:].zfill(5)
            rows = tx_kline(TX_HK, 'hk' + num)
        elif key.startswith('A:'):
            num = key[2:]
            sym = ('sh' if num[0] == '6' else 'sz') + num
            rows = sina_kline(sym)
        seen = {}
        for d, c in rows:
            seen[d[:10]] = c
        arr = [[d, seen[d]] for d in sorted(seen)]
        cut = (datetime.date.today() - datetime.timedelta(days=365 * 10 + 20)).isoformat()
        arr = [r for r in arr if r[0] >= cut]
        out[key] = arr
        print(f'[{idx}/{total}] {key:12s} {len(arr):5d} pts  {arr[0][0] if arr else "-"} ~ {arr[-1][0] if arr else "-"}')
        time.sleep(0.1)
    result = {
        'generated': datetime.datetime.now().isoformat(timespec='seconds'),
        'source': '腾讯财经(usfqkline/hkfqkline qfq) + 新浪财经(前复权日线)',
        'stocks': out,
    }
    with open(OUT, 'w') as f:
        json.dump(result, f, separators=(',', ':'))
    import os
    print(f'\nWrote {OUT}: {os.path.getsize(OUT)/1024:.0f} KB, {total} stocks')

if __name__ == '__main__':
    main()
