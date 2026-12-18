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


# ---- Yahoo Finance 首选一致预期引擎（优先于 stockanalysis，无 [PRO] 付费墙）----
def _fetch_forecast_yf(code):
    try:
        import os, sys
        _tools = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'tools')
        if _tools not in sys.path:
            sys.path.insert(0, _tools)
        import yf_consensus
        ys = yf_consensus.YahooSession()
        d = ys.fetch_one(yf_consensus.to_yf_symbol(code))
        if not d:
            return None
        qs = d.get('quarters') or []
        if not qs:
            return None
        out = []
        for q in qs[:2]:
            dt = q.get('endDate')
            eps = q.get('epsAvg')
            rev = q.get('revAvg')
            if not dt or (eps is None and rev is None):
                continue
            out.append({
                'label': qlabel(dt),
                'date': str(dt)[:10],
                'eps': round(float(eps), 4) if eps is not None else None,
                'revenue': round(float(rev), 2) if rev is not None else None,
                'epsGrowth': q.get('epsGrowth'),
                'revGrowth': q.get('revGrowth'),
                'source': 'Yahoo Finance',
            })
        return out or None
    except Exception:
        return None

def fetch_forecast(code):
    _yf = _fetch_forecast_yf(code)
    if _yf:
        return _yf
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
    """用季度估值锚点 + 每日股价生成日频估值序列（平滑版）。

    旧版用「最近锚点估值 × (当日股价/锚点股价)」的阶梯法：财报公布时
    peForward/ps/pb 会被数据商重估，锚点一切换估值就硬跳变（周度采样更明显）。
    新版改为在相邻锚点之间对「每股基本面」做线性插值：
      基本面(t) = 股价 / 倍数，两个锚点的基本面按日期线性过渡；
      估值(t)   = 当日股价 / 插值基本面。
    这样锚点处估值精确等于原锚点值，锚点之间连续平滑，消除了断层跳变；
    同时保留股价的真实波动（如财报暴跌仍会反映在估值里，但是连续逐日的）。
    """
    from datetime import date as _date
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
        anchor_vals = []
        for k, d in enumerate(periods):
            peek = (pe[k] if k < len(pe) else None,
                    ps[k] if k < len(ps) else None,
                    pb[k] if k < len(pb) else None)
            if any(isinstance(x, (int, float)) and 0 < x < 2000 for x in peek):
                anchor_vals.append((str(d)[:10], peek))
        anchor_vals.sort(key=lambda x: x[0])
        # 每日股价升序
        plist = [(str(p[0])[:10], float(p[1])) for p in px if len(p) >= 2 and float(p[1]) > 0]
        plist.sort(key=lambda x: x[0])
        if not anchor_vals or not plist:
            continue

        def price_at_or_after(d):
            for pd_, pc in plist:
                if pd_ >= d:
                    return pc
            return None

        # 锚点日股价 -> 每个锚点每股基本面 = 锚点股价 / 倍数
        anchors = []  # (date_obj, {key: fund})
        for d, vals in anchor_vals:
            apx = price_at_or_after(d)
            if not apx or apx <= 0:
                continue
            funds = {}
            for key, v in zip(('ntmPe', 'ntmPs', 'pb'), vals):
                if isinstance(v, (int, float)) and 0 < v < 2000 and v > 0:
                    funds[key] = apx / v   # 每股基本面
            if funds:
                try:
                    anchors.append((_date.fromisoformat(d), funds))
                except Exception:
                    pass
        if not anchors:
            continue

        rows = []
        ai = 0
        for pd_str, pc in plist:
            try:
                pdate = _date.fromisoformat(pd_str)
            except Exception:
                continue
            # 推进到 pd_ 所在区间 [anchors[ai], anchors[ai+1]]
            while ai + 1 < len(anchors) and anchors[ai + 1][0] <= pdate:
                ai += 1
            d0, funds0 = anchors[ai]
            # 线性插值权重
            if ai + 1 < len(anchors):
                d1, funds1 = anchors[ai + 1]
                span = (d1 - d0).days
                w = min(max((pdate - d0).days / span, 0.0), 1.0) if span > 0 else 0.0
            else:
                funds1, w = funds0, 0.0
            r = {'date': pd_str}
            got = False
            for key in ('ntmPe', 'ntmPs', 'pb'):
                f0 = funds0.get(key)
                f1 = funds1.get(key)
                if f0 is None and f1 is None:
                    r[key] = None
                    continue
                if f0 is None:
                    f0 = f1
                if f1 is None:
                    f1 = f0
                fund = f0 * (1 - w) + f1 * w
                if fund > 0 and pc > 0:
                    mult = pc / fund
                    if 0 < mult < 2000:
                        r[key] = round(mult, 4)
                        got = True
                    else:
                        r[key] = None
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

    # --val-only：只重算估值序列（纯本地），跳过 forecast 抓取。
    # stockanalysis forecast 页常被 Cloudflare 403，且预测数据变动慢；价格重跑时
    # 只需同步 valseries，无需重抓 forecast。workflow 与限流环境用此模式。
    if '--val-only' in sys.argv:
        print('>>> --val-only：跳过 forecast 抓取，保留现有 forecast-data.json')
        return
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
            print(f'   {code:12s} {len(fc)} 季: ' + ', '.join(f"{x.get('label')} EPS={x.get('eps')}" for x in fc if isinstance(x, dict)))
    # 若本次全部抓取失败（403 限流），保留旧 forecast-data.json，不要空覆盖
    if not any(forecasts.values()) and os.path.exists('forecast-data.json'):
        print('    ！forecast 全部抓取失败，保留现有 forecast-data.json')
        return
    fd = {'generated': datetime.datetime.now().isoformat(timespec='seconds'),
          'source': 'stockanalysis.com forecast (quarterly estimates)',
          'stocks': forecasts}
    with open('forecast-data.json', 'w') as fp:
        json.dump(fd, fp, separators=(',', ':'))
    print(f'    forecast-data.json: {os.path.getsize("forecast-data.json")/1024:.0f} KB, '
          f'{sum(1 for v in forecasts.values() if v)}/{len(codes)} 只有预测')

if __name__ == '__main__':
    main()
