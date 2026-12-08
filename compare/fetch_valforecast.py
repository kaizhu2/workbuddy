#!/usr/bin/env python3
"""生成两份静态数据：
1) valseries-data.json：日频 NTM 估值序列（PE/PS/PB）
   方法：用 stockanalysis 季度估值锚点(peForward/ps/pb) + 每日前复权股价插值。
         在每个季度锚点之间假设基本面不变，估值随股价按比例变化（peband NTM 思路的近似），
         锚点取 point-in-time（只用当时已知的季度值，避免前视偏差）。
2) forecast-data.json：未来 2 个季度的 EPS / 营收 / 同比预测（stockanalysis forecast 页）
输出均为 { stocks: { finKey: ... } }。
"""
import json, re, time, datetime, sys
import requests
from concurrent.futures import ThreadPoolExecutor, as_completed

UA = {'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36'}
BASE = 'https://stockanalysis.com'

def fin_url(code, subpage):
    mkt, num = code.split(':', 1)
    if mkt == 'US':
        u = f'{BASE}/stocks/{num.lower()}/'
    elif mkt == 'HK':
        u = f'{BASE}/quote/hkg/{num.zfill(4)}/'
    elif mkt == 'A':
        ex = 'sha' if num.startswith('6') else 'sz'
        u = f'{BASE}/quote/{ex}/{num}/'
    else:
        return ''
    return u + subpage

def get(url, tries=3):
    for i in range(tries):
        try:
            r = requests.get(url, headers=UA, timeout=25)
            if r.status_code == 200:
                return r.text
        except Exception:
            pass
        if i < tries - 1:
            time.sleep(1.0 * (i + 1))
    return ''

def parse_arr(seg, key):
    """解析 key:[...] 里的数字/字符串数组，' [PRO]' 等转成 None。"""
    m = re.search(key + r':\[([^\]]*)\]', seg)
    if not m:
        return []
    raw = m.group(1)
    out = []
    for tok in re.finditer(r'"([^"]*)"|(-?[\d.]+(?:e[+-]?\d+)?)|\bnull\b', raw):
        if tok.group(1) is not None:
            s = tok.group(1)
            out.append(None if 'PRO' in s or s == '' else s)
        elif tok.group(2) is not None:
            try: out.append(float(tok.group(2)))
            except: out.append(None)
        else:
            out.append(None)
    return out

def fetch_forecast(code):
    """返回未来 2 季度预测列表 [{label, date, eps, revenue}]。
    定位 estimates.table.quarterly（含 dates/eps/revenue/analysts），
    analysts 非 null 的位置即分析师预测季度，取前 2 个。"""
    html = get(fin_url(code, 'forecast/'))
    if not html:
        return []
    i = html.find('estimates:{')
    if i < 0:
        return []
    t = html.find('table:{', i)
    if t < 0:
        return []
    j = html.find('quarterly:{', t)
    if j < 0:
        return []
    seg = html[j:j + 2000]
    dates = parse_arr(seg, 'dates')
    eps = parse_arr(seg, 'eps')
    rev = parse_arr(seg, 'revenue')
    analysts = parse_arr(seg, 'analysts')
    n = min(len(dates), len(eps), len(rev))
    out = []
    for k in range(n):
        # 预测季度判定：analysts 有数字，或日期晚于今天
        is_est = (k < len(analysts) and isinstance(analysts[k], (int, float)))
        if not is_est:
            continue
        d, e, r = dates[k], eps[k], rev[k]
        if not isinstance(e, (int, float)) or not isinstance(r, (int, float)):
            continue
        label = qlabel(d)
        out.append({'label': label, 'date': d, 'eps': round(e, 4), 'revenue': round(r, 2)})
        if len(out) >= 2:
            break
    return out

def qlabel(d):
    ym = str(d)[:7]
    mm = int(ym[5:7])
    return ym[:4] + 'Q' + str((mm - 1) // 3 + 1)

def gen_valseries(fin, prices):
    """用季度估值锚点 + 每日股价生成日频估值序列。"""
    result = {}
    for code, f in fin.items():
        periods = f.get('periods') or []
        val = f.get('valuation') or {}
        pe = val.get('peForward') or []
        ps = val.get('ps') or []
        pb = val.get('pb') or []
        px = prices.get(code) or []
        if not periods or not px:
            continue
        # 季度锚点：date -> (pe, ps, pb)，只保留有效值，按日期升序
        anchors = []
        for k, d in enumerate(periods):
            peek = (pe[k] if k < len(pe) else None,
                    ps[k] if k < len(ps) else None,
                    pb[k] if k < len(pb) else None)
            if any(isinstance(x, (int, float)) and 0 < x < 2000 for x in peek):
                anchors.append((str(d)[:10], peek))
        anchors.sort(key=lambda x: x[0])
        # 每日股价升序
        plist = [(str(p[0])[:10], float(p[1])) for p in px if len(p) >= 2]
        plist.sort(key=lambda x: x[0])
        if not anchors or not plist:
            continue
        # 每个锚点日的股价（取锚点日或之后第一个交易日收盘）
        px_by_date = dict(plist)
        def price_at_or_after(d):
            for pd_, pc in plist:
                if pd_ >= d:
                    return pc
            return None
        anchor_px = [(d, price_at_or_after(d), vals) for d, vals in anchors]
        rows = []
        ai = 0
        for pd_, pc in plist:
            # 推进到 pd_ 之前最近的锚点
            while ai + 1 < len(anchor_px) and anchor_px[ai + 1][0] <= pd_:
                ai += 1
            ad, apx, vals = anchor_px[ai]
            if not apx or apx <= 0:
                continue
            ratio = pc / apx
            r = {'date': pd_}
            got = False
            for key, v in zip(('ntmPe', 'ntmPs', 'pb'), vals):
                if isinstance(v, (int, float)) and 0 < v < 2000:
                    r[key] = round(v * ratio, 4)
                    got = True
                else:
                    r[key] = None
            if got:
                rows.append(r)
        if rows:
            result[code] = rows
    return result

def main():
    fin = json.load(open('fin-data.json'))['stocks']
    prices = json.load(open('price-data.json'))['stocks']

    print('>>> 生成日频估值序列（本地计算）...')
    valseries = gen_valseries(fin, prices)
    vs = {'generated': datetime.datetime.now().isoformat(timespec='seconds'),
          'source': '季度估值锚点(stockanalysis peForward/ps/pb) × 每日股价插值(point-in-time)',
          'stocks': valseries}
    with open('valseries-data.json', 'w') as fp:
        json.dump(vs, fp, separators=(',', ':'))
    import os
    print(f'    valseries-data.json: {len(valseries)} 只, {os.path.getsize("valseries-data.json")/1024:.0f} KB')
    for c in list(valseries)[:4]:
        a = valseries[c]
        print(f'      {c}: {len(a)} 点, {a[0]["date"]} ~ {a[-1]["date"]}')

    print('>>> 抓取未来2季度预测（stockanalysis forecast）...')
    codes = sorted(fin.keys())
    forecasts = {}
    def work(code):
        try:
            return code, fetch_forecast(code)
        except Exception as e:
            return code, []
    with ThreadPoolExecutor(max_workers=6) as ex:
        futs = [ex.submit(work, c) for c in codes]
        for fut in as_completed(futs):
            code, fc = fut.result()
            forecasts[code] = fc
            print(f'   {code:12s} {len(fc)} 季: ' + ', '.join(f"{x['label']} EPS={x['eps']}" for x in fc))
    fd = {'generated': datetime.datetime.now().isoformat(timespec='seconds'),
          'source': 'stockanalysis.com forecast (quarterly estimates)',
          'stocks': forecasts}
    with open('forecast-data.json', 'w') as fp:
        json.dump(fd, fp, separators=(',', ':'))
    print(f'    forecast-data.json: {os.path.getsize("forecast-data.json")/1024:.0f} KB, '
          f'{sum(1 for v in forecasts.values() if v)}/{len(codes)} 只有预测')

if __name__ == '__main__':
    main()
