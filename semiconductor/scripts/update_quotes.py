#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""半导体终端 · 行情快照更新器

作用：抓取 50 家核心公司的最新价与涨跌幅，回写 data/sector_data.js 中所有含 code 的表格行
（支柱核心公司表、CY 年度表、估值表等），并同步 meta.asof / meta.quoteNote。

数据源：腾讯行情 qt.gtimg.cn（A 股 / 港股 / 美股统一接口，实测与站内快照同源）
字段：f[3]=现价, f[31]=涨跌额, f[32]=涨跌幅%, f[45]=总市值（本脚本不直接采用，改为按价格比例缩放，
      以保持站内既有的汇率/股本口径，避免换汇假设漂移）

用法：python3 scripts/update_quotes.py [--dry-run]
"""
import json, os, re, sys, time, datetime, urllib.request, urllib.error

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.normpath(os.path.join(HERE, '..', 'data', 'sector_data.js'))
UA = {'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36',
      'Referer': 'https://finance.qq.com/'}
QUOTE = 'https://qt.gtimg.cn/q='


def tx_symbol(mkt, code):
    code = str(code).strip().upper()
    if mkt == 'A':
        if code.startswith('6'):
            return 'sh' + code
        if code.startswith(('0', '3')):
            return 'sz' + code
        if code.startswith(('4', '8', '9')):
            return 'bj' + code
        return None
    if mkt == 'HK':
        return 'hk' + code.zfill(5)
    if mkt == 'US':
        return 'us' + code
    if mkt == 'KR':
        return 'kr' + code          # 韩股：三星005930 / SK海力士000660（腾讯qt支持）
    if mkt == 'TW':
        return 'tw:' + code         # 台股用 TWSE 官方接口单独抓取（见 fetch_tw）
    return None


def get(url, tries=3):
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers=UA)
            with urllib.request.urlopen(req, timeout=20) as r:
                return r.read().decode('gbk', 'ignore')
        except Exception as e:
            if i == tries - 1:
                print('  FAIL', str(e)[:80], file=sys.stderr)
                return None
            time.sleep(1.2 * (i + 1))
    return None


def fetch(symbols):
    """symbols: ['usNVDA', 'sh688256', 'kr005930', ...] → {symbol: (price, chg_pct)}"""
    out = {}
    tw = [s for s in symbols if s.startswith('tw:')]
    qt = [s for s in symbols if not s.startswith('tw:')]
    for i in range(0, len(qt), 40):
        chunk = qt[i:i + 40]
        txt = get(QUOTE + ','.join(chunk))
        if not txt:
            continue
        for line in txt.split('\n'):
            m = re.match(r'v_([A-Za-z0-9._]+)="([^"]*)"', line.strip())
            if not m:
                continue
            f = m.group(2).split('~')
            if len(f) < 33:
                continue
            try:
                px = float(f[3])
                chg = float(f[32])
            except Exception:
                continue
            if px > 0:
                out[m.group(1)] = (px, chg)
        time.sleep(0.3)
    if tw:
        out.update(fetch_tw(tw))
    return out


def fetch_tw(symbols):
    """台股：TWSE 官方 STOCK_DAY_ALL 批量接口 → {tw:code: (收盤價, 漲跌%)}"""
    out = {}
    txt = get('https://openapi.twse.com.tw/v1/exchangeReport/STOCK_DAY_ALL')
    if not txt:
        return out
    try:
        rows = json.loads(txt)
    except Exception:
        return out
    want = {s.split(':', 1)[1] for s in symbols}
    for r in rows:
        code = str(r.get('Code', ''))
        if code not in want:
            continue
        try:
            close = float(r['ClosingPrice'])
            chg_amt = float(r['Change'])
            prev = close - chg_amt
            chg = chg_amt / prev * 100 if prev else 0
        except Exception:
            continue
        if close > 0:
            out['tw:' + code] = (close, round(chg, 2))
    return out


def walk(node, fn):
    if isinstance(node, dict):
        fn(node)
        for v in node.values():
            walk(v, fn)
    elif isinstance(node, list):
        for v in node:
            walk(v, fn)


def main():
    dry = '--dry-run' in sys.argv
    raw = open(DATA, encoding='utf-8').read()
    i = raw.find('window.SECTOR_DATA')
    prefix = raw[:i]
    D = json.loads(re.search(r'window\.SECTOR_DATA\s*=\s*(\{.*\})\s*;?\s*$', raw, re.S).group(1))

    targets = []
    walk(D, lambda d: targets.append(d) if ('code' in d and 'price' in d and d.get('mkt')) else None)
    print(f'行情回写目标行: {len(targets)}')

    syms = {}
    for d in targets:
        s = tx_symbol(d['mkt'], d['code'])
        if s:
            syms[s] = d['code']
    print(f'唯一标的: {len(syms)}')
    q = fetch(sorted(syms))
    print(f'取到报价: {len(q)}')

    ok = miss = 0
    for d in targets:
        s = tx_symbol(d['mkt'], d['code'])
        if not s or s not in q:
            miss += 1
            continue
        px, chg = q[s]
        old = d.get('price')
        if old and old > 0:
            if isinstance(d.get('mcap'), (int, float)):
                mv = d['mcap'] * px / old
                d['mcap'] = round(mv, 1) if mv < 1000 else int(round(mv))
        d['price'] = round(px, 3) if px < 10 else round(px, 2)
        d['chg'] = round(chg, 2)
        ok += 1
    print(f'已更新 {ok} 行，未取到 {miss} 行')

    if ok < len(targets) * 0.5:
        print('ERROR: 成功率过低，放弃写入', file=sys.stderr)
        return 1

    now = datetime.datetime.utcnow() + datetime.timedelta(hours=8)
    D['meta']['asof'] = now.strftime('%Y-%m-%d')
    D['meta']['updated'] = now.strftime('%Y-%m-%d')
    D['meta']['quoteNote'] = (f'行情快照 {now.strftime("%Y-%m-%d %H:%M")} 北京时间（腾讯行情接口，A/H/美股同源）；'
                              '美股为美东盘中/最近成交价，非官方收盘价时以最新成交为准。')
    D['meta']['updateNote'] = ('行业月度/季度数据按协会与机构公开新闻稿更新，公司财务随财报季更新；'
                               '行情/估值由每日 03:36 定时任务自动刷新（见 .github/workflows/semiconductor-daily.yml）。')

    if dry:
        print('dry-run: 不写入')
        return 0
    out = prefix + 'window.SECTOR_DATA = ' + json.dumps(D, ensure_ascii=False, separators=(',', ':')) + ';\n'
    open(DATA, 'w', encoding='utf-8').write(out)
    print('written', len(out))
    return 0


if __name__ == '__main__':
    sys.exit(main())
