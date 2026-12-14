#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""抓取个股透视所需数据：全部龙头公司 2 年日K(前复权, 含成交量) + 行情快照(PE/PB/市值)。
输出 data/stockview.json：
  { "meta": {...}, "stocks": { tx: {name, code, mkt, dates[], close[], vol[], vol_unit,
                                     px_start, px_end, chg_2y, px, pe_ttm, pb, mcap} } }
A股/港股用腾讯 fqkline（含成交量）；美股腾讯历史受限，尽力抓取，不足则标记 limited。
"""
import json, os, time, urllib.request, re
HERE = os.path.dirname(os.path.abspath(__file__))
D = os.path.normpath(os.path.join(HERE, '..', 'data'))
UA = {'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36'}
ASOF = '2026-12-13'


def get(url, decode='utf-8', tries=3):
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers=UA)
            with urllib.request.urlopen(req, timeout=20) as r:
                return r.read().decode(decode, 'ignore')
        except Exception as e:
            if i == tries - 1:
                print('  FAIL', url[:80], repr(e)[:60]); return None
            time.sleep(1 + i)


def fetch_kline(sym):
    """返回 [(date, close, vol)]，前复权。
    注意：港股必须用 hkfqkline 端点，fqkline 对港股只返回未复权的 day（拆股/分红会产生跳变）。
    """
    if sym[:2] == 'hk':
        url = 'https://web.ifzq.gtimg.cn/appstock/app/hkfqkline/get?param=%s,day,,,520,qfq' % sym
    else:
        url = 'https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param=%s,day,,,520,qfq' % sym
    t = get(url)
    if not t: return []
    try:
        d = json.loads(t); node = (d.get('data') or {}).get(sym, {})
        kl = node.get('qfqday') or node.get('day') or []
        out = []
        for row in kl:
            # [date,o,c,h,l,vol,...]
            try:
                out.append((row[0], float(row[2]), float(row[5]) if len(row) > 5 and row[5] not in ('', None) else None))
            except Exception:
                continue
        return out
    except Exception as e:
        print('  kline parse', sym, repr(e)[:50]); return []


# 拆股/合股比例（后/前收盘），用于识别机械跳变；真实消息驱动跳涨通常不在这些比例上且成交量放大。
_SPLIT_RATIOS = [1/10, 1/5, 1/4, 1/3, 1/2, 2/3, 3/4, 2.0, 3.0, 4.0, 5.0, 10.0]


def guard_splits(kl):
    """防御性复权：识别未复权的拆股/合股跳变并前复权修正历史价；保留真实消息驱动跳涨。
    kl: [(date, close, vol)]。返回 (kl, [(date, ratio)] 已修正的跳变列表)。
    判据：单日涨跌比接近常见拆/合股比例（±8%）且成交量未显著放大（<2.5x 近20日中位）——视为机械拆分并前复权；
          否则视为真实价格变动（如财报/消息），原样保留。
    """
    if len(kl) < 25:
        return kl, []
    close = [r[1] for r in kl]
    # 计算每段跳变
    fixes = []
    for i in range(1, len(kl)):
        prev, cur = close[i-1], close[i]
        if not prev or not cur:
            continue
        ratio = cur / prev
        if 0.78 <= ratio <= 1.28:   # 常规日波动，跳过
            continue
        # 成交量放大检测
        vols = [kl[j][2] for j in range(max(0, i-20), i) if kl[j][2]]
        spike = 1.0
        if vols and kl[i][2]:
            med = sorted(vols)[len(vols)//2]
            spike = kl[i][2] / med if med else 1.0
        # 接近拆/合股比例？
        near = any(abs(ratio - s) / s <= 0.08 for s in _SPLIT_RATIOS)
        if near and spike < 2.5:
            fixes.append((i, ratio))
    if not fixes:
        return kl, []
    # 前复权：把跳变点之前的所有价格乘以对应比例，使序列在跳变处连续（末值不变，对应最新真实价）
    adj = [r[1] for r in kl]
    for i, ratio in fixes:
        for j in range(i):
            adj[j] *= ratio
    out = [(kl[i][0], round(adj[i], 4), kl[i][2]) for i in range(len(kl))]
    return out, [(kl[i][0], round(r, 4)) for i, r in fixes]


def fetch_kline_us(sym):
    """美股：新浪美股日K（含成交量）。sym 形如 usFCX -> FCX。"""
    code = sym[2:] if sym[:2] == 'us' else sym
    url = ('https://stock.finance.sina.com.cn/usstock/api/jsonp_v2.php/var%%20t=/US_MinKService.getDailyK?symbol=%s&___qn=3' % code)
    t = get(url, decode='gbk')
    if not t: return []
    try:
        m = re.search(r'=\s*\((\[.*\])\)\s*;?\s*$', t.strip(), re.S)
        if not m: return []
        arr = json.loads(m.group(1))
        out = []
        for r in arr:
            try:
                out.append((r['d'], float(r['c']), float(r['v']) if r.get('v') else None))
            except Exception:
                continue
        return out
    except Exception as e:
        print('  us kline parse', sym, repr(e)[:50]); return []


def fetch_quote(syms):
    out = {}
    for i in range(0, len(syms), 30):
        chunk = syms[i:i + 30]
        t = get('https://qt.gtimg.cn/q=' + ','.join(chunk), decode='gbk')
        if not t: continue
        for line in t.split('\n'):
            m = re.match(r'v_([A-Za-z0-9._]+)="([^"]*)"', line.strip())
            if not m: continue
            f = m.group(2).split('~')
            if len(f) < 47: continue
            try:
                px = float(f[3])
            except Exception:
                continue
            if px <= 0: continue
            rec = {'px': px}
            def _f(idx):
                try: return float(f[idx])
                except Exception: return None
            rec['pe_ttm'] = _f(39)      # 市盈率TTM
            rec['pb'] = _f(46)          # 市净率
            rec['mcap'] = _f(45)        # 总市值(亿)
            rec['floatcap'] = _f(44)    # 流通市值(亿)
            out[m.group(1)] = rec
        time.sleep(0.2)
    return out


def main():
    # 复用龙头公司池（避免重复维护）
    import sys
    sys.path.insert(0, HERE)
    import leaders_detail as ld
    txmap = {}   # tx -> {name, mkt}
    for mid, comps in ld.SENS_POOL.items():
        for c in comps:
            tx = c['tx']
            if tx not in txmap:
                mkt = 'A' if tx[:2] in ('sh', 'sz') else ('HK' if tx[:2] == 'hk' else 'US')
                txmap[tx] = {'name': c['name'], 'mkt': mkt, 'metal': mid}
    print('待抓取标的:', len(txmap))

    stocks = {}
    for tx, meta in txmap.items():
        kl = fetch_kline_us(tx) if meta['mkt'] == 'US' else fetch_kline(tx)
        if not kl or len(kl) < 20:
            print('  历史不足', tx, meta['name'], len(kl))
            stocks[tx] = {'name': meta['name'], 'mkt': meta['mkt'], 'metal': meta['metal'],
                          'dates': [], 'close': [], 'vol': [], 'limited': True}
            continue
        # 防御性复权：修正未复权的拆股/合股跳变，保留消息驱动的真实跳涨
        kl, fixed = guard_splits(kl)
        if fixed:
            print('  复权修正', tx, meta['name'], fixed)
        dates = [r[0] for r in kl]
        close = [r[1] for r in kl]
        vol = [r[2] for r in kl]
        # 近两年（约 500 交易日）
        dates = dates[-500:]; close = close[-500:]; vol = vol[-500:]
        chg_2y = None
        if len(close) > 1 and close[0]:
            chg_2y = (close[-1] / close[0] - 1) * 100
        stocks[tx] = {
            'name': meta['name'], 'mkt': meta['mkt'], 'metal': meta['metal'],
            'dates': dates, 'close': [round(x, 3) for x in close],
            'vol': [None if v is None else round(v, 0) for v in vol],
            'vol_unit': '手' if meta['mkt'] in ('A', 'HK') else '股',
            'px_start': dates[0], 'px_end': dates[-1],
            'chg_2y': round(chg_2y, 1) if chg_2y is not None else None,
            'px': close[-1],
        }
        time.sleep(0.12)

    # 行情快照（PE/PB/市值）
    print('抓取行情快照...')
    q = fetch_quote(list(txmap.keys()))
    for tx, rec in q.items():
        if tx in stocks:
            stocks[tx].update({k: rec[k] for k in ('pe_ttm', 'pb', 'mcap', 'floatcap') if k in rec})

    out = {'meta': {'asof': ASOF, 'source': '腾讯证券 fqkline 前复权 + qt.gtimg.cn 行情', 'note': '近两年日K，含成交量'}, 'stocks': stocks}
    path = os.path.join(D, 'stockview.json')
    json.dump(out, open(path, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    ok = sum(1 for s in stocks.values() if s.get('dates'))
    print('写入', path, os.path.getsize(path), 'bytes; 有历史', ok, '/', len(stocks))


if __name__ == '__main__':
    main()
