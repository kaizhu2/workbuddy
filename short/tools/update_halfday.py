#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
抓取港交所「上午收市主板证券卖空成交量」半日数据，计算个股上午沽空比例，
并与日频沽空占比的前一日 / 20 日均值对比，生成 data/halfday.json。
"""
import json, os, re, time, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
HKJSON = os.path.join(ROOT, 'data', 'hk.json')
OUT = os.path.join(ROOT, 'data', 'halfday.json')
HKEX_URL = 'https://www.hkex.com.hk/chi/stat/smstat/ssturnover/ncms/mshtmain_c.htm'
UA = {'User-Agent': 'Mozilla/5.0 (compatible; Google-Agent; +https://developers.google.com/crawling/docs/crawlers-fetchers/google-agent)'}
MON = {x: i + 1 for i, x in enumerate(['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'])}
MIN_TURN = 1e7


def avg_turn_20(ch, c):
    vals = [r[2] for r in ch.get(c, [])[-40:] if len(r) > 2 and r[2] is not None]
    vals = vals[-20:]
    return sum(vals) / len(vals) if vals else None


def get(url, decode='utf-8', timeout=30, retries=3):
    for i in range(retries):
        try:
            req = urllib.request.Request(url, headers=UA)
            raw = urllib.request.urlopen(req, timeout=timeout).read()
            return raw.decode(decode, 'ignore')
        except Exception:
            if i == retries - 1:
                raise
            time.sleep(1.5)


def parse_hkex():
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


def fetch_amounts(codes, expected_date=None):
    """批量抓腾讯实时成交额(港元)，校验行情日期避免错日相除。返回 {code: amount_hkd}"""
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
            # 校验行情日期（格式 2026/12/18 12:08:xx），避免盘前用昨日全天成交额充当半日分母
            if expected_date and len(f) > 30 and f[30]:
                qdate = f[30][:10].replace('/', '-')
                if re.fullmatch(r'\d{4}-\d{2}-\d{2}', qdate) and qdate != expected_date:
                    continue
            try:
                amt = float(f[37])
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

    # 午间窗口保护：港交所半日卖空仅含上午成交(09:30-12:00)，若在下午开市后(北京时间>=13:05)运行，
    # 腾讯实时成交额已包含下午成交，直接相除会把半日沽空比例腰斩。此时若已有同日数据或处于盘后，跳过覆盖。
    import datetime as _dt
    _now_bj = _dt.datetime.now(_dt.timezone(_dt.timedelta(hours=8)))
    if _now_bj.strftime('%Y-%m-%d') == date and (_now_bj.hour > 13 or (_now_bj.hour == 13 and _now_bj.minute >= 5)):
        print('Skip overwriting halfday.json after 13:05 BJ to avoid dividing morning short by full-day turnover')
        return

    d = json.load(open(HKJSON, encoding='utf-8'))
    names = d.get('names', {})
    ch = d.get('chart', {})

    amounts = fetch_amounts(list(short.keys()), expected_date=date)
    print('ticker amounts fetched (date-matched)', len(amounts))

    rows = []
    for c, v in short.items():
        if c not in ch or c not in amounts:
            continue
        avg20 = avg_turn_20(ch, c)
        if avg20 is None or avg20 < MIN_TURN:
            continue
        amt = v['amt']
        turn = amounts.get(c)
        if not turn or turn <= 0:
            continue
        ratio = round(amt / turn * 100, 2)
        # 异常值保护：沽空金额不可能超过成交额（防行情延迟导致分母偏小）
        if ratio <= 0 or ratio > 100:
            continue
        arr = ch[c]
        ratios = [r[1] for r in arr if len(r) > 1 and r[1] is not None]
        if not ratios:
            continue
        prev = ratios[-1]
        ma20 = sum(ratios[-20:]) / len(ratios[-20:])
        d_prev = round(ratio - prev, 2)
        d_ma = round(ratio - ma20, 2)
        score = round((d_prev + d_ma) / 2, 2)
        rows.append({'c': c, 'n': names.get(c, c), 'r': ratio,
                     'prev': round(prev, 2), 'ma': round(ma20, 2),
                     'chg': d_prev, 'vsma': d_ma, 'score': score,
                     'sh': v['sh'], 'amt': amt, 'turn': round(turn)})

    up = sorted([r for r in rows if r['score'] > 0], key=lambda x: -x['score'])[:10]
    dn = sorted([r for r in rows if r['score'] < 0], key=lambda x: x['score'])[:10]

    if not rows:
        try:
            old = json.load(open(OUT, encoding='utf-8'))
            if old.get('up'):
                print('fetched 0 stocks (盘中/假日或日期未对齐), keep existing', OUT, 'asof', old.get('asof'))
                return
        except FileNotFoundError:
            pass
        print('fetched 0 stocks and no existing data, nothing to write')
        return

    out = {
        'market': '港股', 'asof': date, 'n': len(rows),
        'market_pct': market_pct, 'market_total': market_total,
        'note': '上午沽空金额/上午成交额（已做行情日期对齐与异常值保护）；已先剔除近20日日均成交额低于1000万港元的股票；综合变动=(较前日+较20日均)/2',
        'up': up, 'dn': dn,
    }
    json.dump(out, open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print('wrote', OUT, 'stocks', len(rows), 'up', len(up), 'dn', len(dn))


if __name__ == '__main__':
    main()
