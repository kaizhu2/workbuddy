#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""仅补抓美股历史（新浪美股日K），增量更新 data/stockview.json。"""
import json, os, re, time, urllib.request
HERE = os.path.dirname(os.path.abspath(__file__))
D = os.path.normpath(os.path.join(HERE, '..', 'data'))
UA = {'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36',
      'Referer': 'https://finance.sina.com.cn'}


def get(url, decode='gbk', tries=3):
    for i in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=25) as r:
                return r.read().decode(decode, 'ignore')
        except Exception as e:
            if i == tries - 1:
                print('  FAIL', url[:60], repr(e)[:50]); return None
            time.sleep(1 + i)


def fetch_us(code):
    url = 'https://stock.finance.sina.com.cn/usstock/api/jsonp_v2.php/var%%20t=/US_MinKService.getDailyK?symbol=%s&___qn=3' % code
    t = get(url)
    if not t: return []
    m = re.search(r'=\s*\((\[.*\])\)\s*;?\s*$', t.strip(), re.S)
    if not m: return []
    try:
        arr = json.loads(m.group(1))
    except Exception:
        return []
    out = []
    for r in arr:
        try:
            out.append((r['d'], float(r['c']), float(r['v']) if r.get('v') else None))
        except Exception:
            continue
    return out


def main():
    path = os.path.join(D, 'stockview.json')
    data = json.load(open(path, encoding='utf-8'))
    st = data['stocks']
    us = [k for k, v in st.items() if v.get('mkt') == 'US']
    print('美股标的', len(us))
    for tx in us:
        code = tx[2:]
        kl = fetch_us(code)
        if not kl or len(kl) < 20:
            print('  不足', tx, st[tx].get('name'), len(kl)); continue
        dates = [r[0] for r in kl][-500:]
        close = [r[1] for r in kl][-500:]
        vol = [r[2] for r in kl][-500:]
        chg = (close[-1] / close[0] - 1) * 100 if close[0] else None
        st[tx].update({
            'dates': dates, 'close': [round(x, 3) for x in close],
            'vol': [None if v is None else round(v, 0) for v in vol],
            'vol_unit': '股', 'px_start': dates[0], 'px_end': dates[-1],
            'chg_2y': round(chg, 1) if chg is not None else None,
            'px': close[-1], 'limited': False,
        })
        print('  OK', tx, st[tx]['name'], len(dates), dates[0], '->', dates[-1])
        json.dump(data, open(path, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
        time.sleep(0.15)
    ok = sum(1 for s in st.values() if s.get('dates'))
    print('完成; 有历史', ok, '/', len(st))


if __name__ == '__main__':
    main()
