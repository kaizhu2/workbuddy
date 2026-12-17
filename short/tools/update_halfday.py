#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
抓取港交所「上午收市主板证券卖空成交量」半日数据，计算个股上午沽空比例，
并与日频沽空占比的前一日 / 20 日均值对比，生成 data/halfday.json。

数据源：
  半日卖空  https://www.hkex.com.hk/chi/stat/smstat/ssturnover/ncms/mshtmain_c.htm (Big5)
  上午成交额 https://qt.gtimg.cn/q=hk<code>  (腾讯实时行情，字段 f[37] 成交额/万)
  前日/20均  data/hk.json 的 chart (列1 = 每日沽空占比)

供页面「半日沽空异动」与右上角「更新半日数据」按钮(workflow_dispatch)使用。
"""
import json, os, re, time, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
HKJSON = os.path.join(ROOT, 'data', 'hk.json')
OUT = os.path.join(ROOT, 'data', 'halfday.json')
HKEX_URL = 'https://www.hkex.com.hk/chi/stat/smstat/ssturnover/ncms/mshtmain_c.htm'
UA = {'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'}
MON = {x: i + 1 for i, x in enumerate(['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'])}
MIN_TURN = 1e7  # 近20日日均成交额下限（港元1000万），先过滤流动性再取榜单


def avg_turn_20(ch, c):
    """近20个有效交易日日均成交额(港元)；hk.json 的 chart 第2列为每日成交额。"""
    vals = [r[2] for r in ch.get(c, [])[-40:] if len(r) > 2 and r[2] is not None]
    vals = vals[-20:]
    return sum(vals) / len(vals) if vals else None


def get(url, decode='utf-8', timeout=30, retries=3):
    for i in range(retries):
        try:
            req = urllib.request.Request(url, headers=UA)
            raw = urllib.request.urlopen(req, timeout=timeout).read()
            return raw.decode(decode, 'ignore')
        except Exception as e:
            if i == retries - 1:
                raise
            time.sleep(1.5)


def parse_hkex():
    """返回 (日期, {code: {sh, amt}}, 市场沽空占比字符串, 市场总成交)"""
    html = get(HKEX_URL, decode='big5')
    m = re.search(r'日期\s*:\s*(\d{1,2})\s+([A-Z]{3})\s+(\d{4})', html)
    date = (f"{m.group(3)}-{MON[m.group(2)]:02d}-{int(m.group(1)):02d}"
            if m else time.strftime('%Y-%m-%d'))
    rows = {}
    for line in html.splitlines():
        mm = re.match(r'^\s*(\d{1,5})\s+(.+?)\s{2,}([\d,]+)\s+([\d,]+)\s*$', line)
        if mm:
            code = mm.group(1).zfill(5)
            rows[code] = {'sh': int(mm.group(3).replace(',', '')),
                          'amt': int(mm.group(4).replace(',', ''))}
    mp = None
    mm = re.search(r'賣空所有指定證券佔市場總成交的百分比[\s\u3000]*[：:][\s\u3000]*([\d.]+)%', html)
    if mm:
        mp = float(mm.group(1))
    tot = None
    mt = re.search(r'市場總成交[\s\u3000]*[：:][\s\u3000]*HKD[\s\u3000]*([\d,]+)', html)
    if mt:
        tot = int(mt.group(1).replace(',', ''))
    return date, rows, mp, tot


def fetch_amounts(codes):
    """批量抓腾讯实时成交额(港元)。返回 {code: amount_hkd}"""
    out = {}
    for i in range(0, len(codes), 60):
        chunk = codes[i:i + 60]
        url = 'https://qt.gtimg.cn/q=' + ','.join('hk' + c for c in chunk)
        try:
            req = urllib.request.Request(url, headers=UA)
            txt = urllib.request.urlopen(req, timeout=30).read().decode('gbk', 'ignore')
        except Exception:
            continue
        for line in txt.splitlines():
            f = line.split('~')
            if len(f) < 38:
                continue
            c = f[2].strip()
            try:
                amt = float(f[37])          # 成交额(港元，约等于 价格×成交量)
                if amt > 0:
                    out[c] = amt
            except ValueError:
                continue
        time.sleep(0.2)
    return out


def main():
    date, short, market_pct, market_total = parse_hkex()
    print('HKEX date', date, 'short rows', len(short),
          'market%', market_pct, 'total', market_total)

    d = json.load(open(HKJSON, encoding='utf-8'))
    names = d.get('names', {})
    ch = d.get('chart', {})
    dates = d.get('chart_dates', [])

    amounts = fetch_amounts(list(short.keys()))
    print('ticker amounts fetched', len(amounts))

    rows = []
    for c, v in short.items():
        if c not in ch or c not in amounts:
            continue
        # 先过滤流动性：近20日日均成交额 < 1000万港元的股票直接剔除
        avg20 = avg_turn_20(ch, c)
        if avg20 is None or avg20 < MIN_TURN:
            continue
        amt = v['amt']
        turn = amounts.get(c)
        if not turn or turn <= 0:
            continue
        ratio = round(amt / turn * 100, 2)      # 上午沽空金额/上午成交额
        arr = ch[c]
        # 日频前一日 & 20 日均（列1=沽空占比）
        ratios = [r[1] for r in arr if len(r) > 1 and r[1] is not None]
        if not ratios:
            continue
        prev = ratios[-1]
        ma20 = sum(ratios[-20:]) / len(ratios[-20:])
        d_prev = round(ratio - prev, 2)
        d_ma = round(ratio - ma20, 2)
        score = round((d_prev + d_ma) / 2, 2)   # 综合变动
        rows.append({'c': c, 'n': names.get(c, c), 'r': ratio,
                     'prev': round(prev, 2), 'ma': round(ma20, 2),
                     'chg': d_prev, 'vsma': d_ma, 'score': score,
                     'sh': v['sh'], 'amt': amt, 'turn': round(turn)})

    up = sorted([r for r in rows if r['score'] > 0], key=lambda x: -x['score'])[:10]
    dn = sorted([r for r in rows if r['score'] < 0], key=lambda x: x['score'])[:10]

    # 保护：上午盘中/假日抓到空数据时，保留旧文件不覆盖（避免清空线上榜单）
    if not rows:
        try:
            old = json.load(open(OUT, encoding='utf-8'))
            if old.get('up'):
                print('fetched 0 stocks (盘中或假日), keep existing', OUT,
                      'asof', old.get('asof'), 'up', len(old['up']), 'dn', len(old['dn']))
                return
        except FileNotFoundError:
            pass
        print('fetched 0 stocks and no existing data, nothing to write')
        return

    out = {
        'market': '港股', 'asof': date, 'n': len(rows),
        'market_pct': market_pct, 'market_total': market_total,
        'note': '上午沽空金额/上午成交额；已先剔除近20日日均成交额低于1000万港元的股票；较前日、较20日均取日频沽空占比为基准，综合变动=(较前日+较20日均)/2',
        'up': up, 'dn': dn,
    }
    json.dump(out, open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print('wrote', OUT, 'stocks', len(rows), 'up', len(up), 'dn', len(dn))
    for r in up[:3]:
        print('  UP ', r['c'], r['n'], r['r'], 'score', r['score'])


if __name__ == '__main__':
    main()
