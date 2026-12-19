#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
AH差价看板 - 数据自动更新主脚本 (供 GitHub Actions 调用)
流程:
  1. 基础映射: 固化种子 + 腾讯AH名单自动发现新A+H标的
  2. H股GICS分类 (东财港股F10 INDUSTRY_TYPE)
  3. A股/H股前复权股价 (新浪, 串行+重试, 处理拆股合股)
  4. 人民币中间价(HKD→CNY) + HSAHP指数
  5. 申万行业/市值 (板块加权)
  6. 生成 ah_data.js + backtest_data.js + update_status.json
输出写回仓库 data/ 目录, 由 workflow 提交推送.
"""
import os, sys, json, time, warnings
import requests
warnings.filterwarnings('ignore')

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)                # AHPremium/
OUT = os.environ.get('AH_OUT_DIR', os.path.join(ROOT, 'data'))
RAW = os.path.join(HERE, 'raw')
os.makedirs(OUT, exist_ok=True)
os.makedirs(RAW, exist_ok=True)

import akshare as ak
import pandas as pd
import numpy as np

HEADERS = {'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
           'Referer': 'https://emweb.securities.eastmoney.com/'}

def log(*a): print('[UPDATE]', *a, flush=True)

# ---------- 1. 基础映射 (种子 + 新股发现) ----------
def build_ah_map():
    seed = json.load(open(os.path.join(HERE, 'ah_map_seed.json')))
    ah = {m['hk']: dict(m) for m in seed}
    added = []
    # 自动发现新A+H: 腾讯AH名单与A股列表名称匹配
    try:
        log('发现新股: 拉取腾讯AH名单...')
        ahlist = ak.stock_zh_ah_name_tx()   # 列: 代码, 名称
        hk_names = {str(r['代码']).strip().zfill(5): str(r['名称']).strip()
                    for _, r in ahlist.iterrows()}
        # A股名称列表
        a_list = ak.stock_info_a_code_name()  # code, name
        a_by_name = {}
        for _, r in a_list.iterrows():
            a_by_name.setdefault(str(r['name']).strip(), str(r['code']).strip().zfill(6))
        def core(n):
            for suf in ['股份', '集团', '有限责任公司', '有限公司', '-B', '－B', 'H股', '新股']:
                n = n.replace(suf, '')
            return n.strip()
        for hk, nm in hk_names.items():
            if hk in ah: continue
            tgt = core(nm)
            ac = a_by_name.get(nm) or a_by_name.get(tgt)
            if not ac:
                # 包含匹配(唯一)
                cand = [c for n, c in a_by_name.items() if tgt and (tgt in n or n in tgt)]
                if len(cand) == 1: ac = cand[0]
            if ac:
                ah[hk] = {'hk': hk, 'a': ac, 'name': nm, 'sw': ''}
                added.append((hk, ac, nm))
        log(f'新股发现完成, 新增 {len(added)} 只')
    except Exception as e:
        log('新股发现跳过(接口异常):', str(e)[:80])
    return list(ah.values()), added

# ---------- 2. H股 GICS ----------
def fetch_gics(ah):
    url = ('https://datacenter.eastmoney.com/securities/api/data/get?'
           'type=RPT_HKF10_INFO_ORGPROFILE&sty=ALL&filter=(SECUCODE%3D%22{}.HK%22)')
    s = requests.Session()
    out = {}
    for i, m in enumerate(ah):
        hk = m['hk']
        try:
            d = s.get(url.format(hk), headers=HEADERS, timeout=15).json()['result']['data'][0]
            it = (d.get('INDUSTRY_TYPE') or '').strip()
            out[hk] = {'name': d.get('SECURITY_NAME_ABBR', ''),
                       'gics_raw': it, 'gics_l1': it.split('-')[0] if it else ''}
        except Exception:
            out[hk] = {'name': '', 'gics_raw': '', 'gics_l1': ''}
        if (i + 1) % 50 == 0: log(f'GICS {i+1}/{len(ah)}')
        time.sleep(0.1)
    ok = sum(1 for v in out.values() if v['gics_l1'])
    log(f'GICS 完成 {ok}/{len(ah)}')
    return out

# ---------- 3. 股价 (前复权, 处理拆股合股) ----------
def fetch_prices(ah):
    out = {}
    for i, m in enumerate(ah):
        hk, a = m['hk'], m['a']
        apfx = ('sh' if a.startswith('6') else 'sz') + a
        rec = {'hk': hk, 'a': a, 'name': m.get('name', '')}
        # A股前复权
        for attempt in range(2):
            try:
                da = ak.stock_zh_a_hist_sina(symbol=apfx, adjust='qfq')
                da = da[da['date'].astype(str) >= '2023-01-01']
                rec['a_prices'] = [[str(x)[:10], round(float(c), 4)]
                                   for x, c in zip(da['date'], da['close'])]
                break
            except Exception:
                rec['a_prices'] = []
                time.sleep(1)
        # H股前复权
        for attempt in range(2):
            try:
                dh = ak.stock_hk_hist_sina(symbol=hk, period='daily', adjust='qfq')
                dh = dh[dh['date'].astype(str) >= '2023-01-01']
                rec['h_prices'] = [[str(x)[:10], round(float(c), 4)]
                                   for x, c in zip(dh['date'], dh['close'])]
                break
            except Exception:
                rec['h_prices'] = []
                time.sleep(1)
        out[hk] = rec
        if (i + 1) % 20 == 0: log(f'股价 {i+1}/{len(ah)}')
    log(f'股价完成 {len(out)} 只')
    return out

# ---------- 4. 汇率 + HSAHP ----------
def fetch_fx_hsahp():
    fx = {}
    try:
        df = ak.fx_central_parity_safe()
        df = df[df['日期'].astype(str) >= '2023-01-01']
        for _, r in df.iterrows():
            try:
                fx[str(r['日期'])[:10]] = round(float(r['港元']) / 100, 6)
            except Exception:
                pass
    except Exception as e:
        log('汇率抓取失败', str(e)[:80])
    log(f'汇率 {len(fx)} 条')
    hsahp = []
    try:
        df = ak.index_hk_daily_sina(symbol='HSAHP')
        hsahp = [[str(r['date'])[:10], round(float(r['close']), 3)]
                 for _, r in df.iterrows()]
    except Exception as e:
        log('HSAHP抓取失败', str(e)[:80])
    log(f'HSAHP {len(hsahp)} 条')
    return fx, hsahp

# ---------- 5. 申万行业/市值 ----------
def fetch_sw():
    try:
        df = ak.stock_classify_sina(symbol='申万行业')
        df['code'] = df['code'].astype(str).str.zfill(6)
        return df
    except Exception as e:
        log('申万行业抓取失败', str(e)[:80])
        return pd.DataFrame(columns=['code', 'name', 'class', 'mktcap', 'nmc'])

# ---------- 6. 生成 ah_data ----------
GICS_L1_MAP = {
    '非日常生活消费品': '非必需消费品', '日常消费品': '必需消费品',
    '信息技术': '信息技术', '通讯服务': '通信服务', '医疗保健': '医疗保健',
    '原材料': '原材料', '工业': '工业', '能源': '能源', '金融': '金融',
    '公用事业': '公用事业', '房地产': '房地产',
}
SW2GICS = {
    '煤炭': '能源', '石油石化': '能源',
    '基础化工': '原材料', '有色金属': '原材料', '钢铁': '原材料', '建筑材料': '原材料',
    '机械设备': '工业', '建筑装饰': '工业', '交通运输': '工业', '国防军工': '工业',
    '环保': '工业', '综合': '工业', '电力设备': '工业',
    '汽车': '非必需消费品', '家用电器': '非必需消费品', '商贸零售': '非必需消费品',
    '社会服务': '非必需消费品', '纺织服饰': '非必需消费品', '美容护理': '非必需消费品',
    '轻工制造': '非必需消费品',
    '食品饮料': '必需消费品', '农林牧渔': '必需消费品',
    '医药生物': '医疗保健', '银行': '金融', '非银金融': '金融',
    '电子': '信息技术', '计算机': '信息技术', '通信': '信息技术',
    '传媒': '通信服务', '公用事业': '公用事业', '房地产': '房地产',
}
GICS_ORDER = ['能源', '原材料', '工业', '非必需消费品', '必需消费品', '医疗保健',
              '金融', '信息技术', '通信服务', '公用事业', '房地产']
GICS_EN = {'能源': 'Energy', '原材料': 'Materials', '工业': 'Industrials',
           '非必需消费品': 'Consumer Discretionary', '必需消费品': 'Consumer Staples',
           '医疗保健': 'Health Care', '金融': 'Financials', '信息技术': 'Information Technology',
           '通信服务': 'Communication Services', '公用事业': 'Utilities', '房地产': 'Real Estate'}

def build_ah_data(ah, gics, prices, fx, hsahp, sw, updated):
    fxdates = sorted(fx); cache = {}
    def getfx(d):
        if d in cache: return cache[d]
        lo, hi, res = 0, len(fxdates) - 1, None
        while lo <= hi:
            mid = (lo + hi) // 2
            if fxdates[mid] <= d: res = fx[fxdates[mid]]; lo = mid + 1
            else: hi = mid - 1
        cache[d] = res
        return res
    sw = sw.copy()
    sw['code'] = sw['code'].astype(str).str.zfill(6)
    sw_map = dict(zip(sw['code'], zip(sw['name'], sw['class'], sw['mktcap'], sw['nmc'])))
    stocks = []
    for m in ah:
        hk = m['hk']; r = prices.get(hk, {})
        ainfo = sw_map.get(str(m['a']).zfill(6), ('', '', 0, 0))
        graw = gics.get(hk, {}).get('gics_l1', '')
        g = GICS_L1_MAP.get(graw, SW2GICS.get(str(ainfo[1]), '工业'))
        ad = dict(r.get('a_prices', [])); hd = dict(r.get('h_prices', []))
        union = sorted(set(ad) | set(hd))
        series = []; la = lh = None
        for d in union:
            if d in ad: la = ad[d]
            if d in hd: lh = hd[d]
            if la is None or lh is None: continue
            f = getfx(d)
            if not f: continue
            pa, ph = la, lh
            if pa <= 0 or ph <= 0: continue
            prem = (pa / (ph * f) - 1) * 100
            series.append([d, round(pa, 3), round(ph, 3), round(prem, 2)])
        if not series: continue
        mcap = ainfo[3] if ainfo[3] and str(ainfo[3]) != 'nan' else 0
        stocks.append({
            'hk': hk, 'a': m['a'], 'name': ainfo[0] if ainfo[0] else m.get('name', ''),
            'hkName': gics.get(hk, {}).get('name', '') or m.get('name', ''),
            'sw': str(ainfo[1]), 'gics': g, 'gicsRaw': graw,
            'mcap': float(mcap) if mcap else 0,
            'start': series[0][0], 'end': series[-1][0],
            'latestPrem': series[-1][3], 'latestA': series[-1][1], 'latestH': series[-1][2],
            'series': series,
        })
    # 板块加权链式指数
    sector_series = {}
    for gname in GICS_ORDER:
        grp = [s for s in stocks if s['gics'] == gname and s['mcap'] > 0]
        if not grp: sector_series[gname] = []; continue
        sidx = {s['hk']: {row[0]: row for row in s['series']} for s in grp}
        dates = sorted(set(d for s in grp for d, *_ in s['series']))
        ss = []; prevA = None
        for d in dates:
            curA = {s['hk']: sidx[s['hk']].get(d) for s in grp}
            valid = [s for s in grp if curA[s['hk']] is not None]
            if not valid: continue
            tw = sum(s['mcap'] for s in valid)
            premNow = sum(s['mcap'] * curA[s['hk']][3] for s in valid) / tw
            if prevA is None:
                priceLevel = sum(s['mcap'] * curA[s['hk']][1] for s in valid) / tw
                premLevel = premNow
            else:
                retNum = dPrem = rw = 0
                for s in valid:
                    prow = prevA.get(s['hk'])
                    if prow is None: continue
                    c = curA[s['hk']]
                    if prow[1] > 0 and c[1] > 0:
                        retNum += s['mcap'] * (c[1] / prow[1] - 1)
                        dPrem += s['mcap'] * (c[3] - prow[3]); rw += s['mcap']
                if rw > 0:
                    priceLevel *= (1 + retNum / rw); premLevel += dPrem / rw
                else:
                    priceLevel = sum(s['mcap'] * curA[s['hk']][1] for s in valid) / tw
                    premLevel = premNow
            ss.append([d, round(priceLevel, 3), round(premLevel, 2)])
            prevA = curA
        sector_series[gname] = ss
    out = {
        'meta': {
            'name': 'AH差价', 'en': 'AH Premium Research',
            'asof': stocks[0]['end'] if stocks else updated,
            'updated': updated, 'count': len(stocks),
            'fx': list(fx.values())[-1] if fx else None,
            'fxDate': list(fx.keys())[-1] if fx else '',
            'note': 'Premium = A股价 / (H股价 × 港元兑人民币中间价) - 1；股价经前复权处理拆股合股；行业按H股自身GICS一级分类；HSAHP为恒生AH股溢价指数',
            'sources': ['新浪财经(行情/复权)', '中国外汇交易中心(人民币中间价)',
                        '恒生指数公司(HSAHP)', '东方财富港股F10(H股GICS分类)'],
        },
        'gicsOrder': GICS_ORDER, 'gicsEN': GICS_EN,
        'sectors': sector_series, 'stocks': stocks, 'hsahp': hsahp,
    }
    return out

# ---------- 7. 生成回测 ----------
def build_backtest(ah_data):
    # 构造 sd: {hk:{dates,idx,prem,ra,rh}}
    sd = {}
    for s in ah_data['stocks']:
        ser = s['series']
        dates = [r[0] for r in ser]; A = [r[1] for r in ser]; H = [r[2] for r in ser]
        prem = [r[3] for r in ser]
        ra = [0.0]; rh = [0.0]
        for i in range(1, len(A)):
            ra.append(A[i] / A[i-1] - 1 if A[i-1] > 0 else 0)
            rh.append(H[i] / H[i-1] - 1 if H[i-1] > 0 else 0)
        if len(dates) < 120: continue
        sd[s['hk']] = {'name': s['name'], 'dates': dates,
                       'idx': {d: i for i, d in enumerate(dates)},
                       'prem': np.array(prem), 'ra': np.array(ra), 'rh': np.array(rh)}
    def metrics(rets):
        r = np.array(rets)
        if len(r) < 2: return {}
        cum = np.cumprod(1 + r); peak = np.maximum.accumulate(cum)
        return {'ann': (cum[-1] ** (252 / len(r)) - 1) * 100 if cum[-1] > 0 else -100,
                'sharpe': r.mean() / (r.std() + 1e-9) * np.sqrt(252),
                'mdd': ((peak - cum) / peak).max() * 100,
                'win': (r > 0).mean() * 100, 'vol': r.std() * np.sqrt(252) * 100}
    def run(sigfn, cost_bps=15, start=None):
        alldates = sorted(set(d for s in sd.values() for d in s['dates']))
        if start: alldates = [d for d in alldates if d >= start]
        prevw = {}; rets = []; dts = []
        for ti in range(1, len(alldates)):
            t, t1 = alldates[ti-1], alldates[ti]
            avail = {}
            for hk, s in sd.items():
                i = s['idx'].get(t)
                if i is not None and i+1 < len(s['dates']) and s['dates'][i+1] == t1:
                    avail[hk] = (s, i)
            if len(avail) < 30: continue
            w = sigfn(avail)
            gross = 0.0; active = 0
            for hk, wi in w.items():
                if hk in avail:
                    s, i = avail[hk]
                    gross += wi * (s['ra'][i+1] - s['rh'][i+1])
                    if wi != 0: active += 1
            if active == 0:
                rets.append(0.0); dts.append(t1); prevw = {}; continue
            gross /= active
            allk = set(w) | set(prevw)
            turn = sum(abs(w.get(k, 0) - prevw.get(k, 0)) for k in allk)
            rets.append(gross - turn / active * cost_bps / 10000); dts.append(t1)
            prevw = w
        return {'rets': rets, 'dates': dts}
    def s_long(av): return {hk: 1 for hk in av}
    def s_conv(av): return {hk: -1 for hk in av}
    def s_cross(q):
        def fn(av):
            it = sorted((s['prem'][i], hk) for hk, (s, i) in av.items())
            n = len(it); k = max(1, int(n*q)); w = {}
            for _, hk in it[:k]: w[hk] = 1.0
            for _, hk in it[-k:]: w[hk] = -1.0
            return w
        return fn
    def s_trend(av):
        w = {}
        for hk, (s, i) in av.items():
            if i < 130: continue
            ms = s['prem'][i-20:i+1].mean(); ml = s['prem'][i-120:i+1].mean()
            mlp = s['prem'][i-130:i-110].mean(); slope = ml - mlp; cur = s['prem'][i]
            if slope > 0.3 and cur < ms*0.98: w[hk] = 1
            elif slope < -0.3 and cur > ms*1.02: w[hk] = -1
        return w
    def s_z(av):
        w = {}
        for hk, (s, i) in av.items():
            h = s['prem'][max(0, i-120):i+1]
            if len(h) < 40: continue
            z = (s['prem'][i] - h.mean()) / (h.std() + 1e-9)
            w[hk] = -1 if z > 2 else (1 if z < -2 else 0)
        return w
    def s_hybrid(av):
        it = sorted((s['prem'][i], hk) for hk, (s, i) in av.items())
        n = len(it); k = max(1, int(n*0.12))
        low = set(hk for _, hk in it[:k]); high = set(hk for _, hk in it[-k:])
        w = {}
        for hk, (s, i) in av.items():
            if hk not in low and hk not in high: continue
            h = s['prem'][max(0, i-120):i+1]
            if len(h) < 40: continue
            z = (s['prem'][i] - h.mean()) / (h.std() + 1e-9)
            if hk in low and z < -0.5: w[hk] = 1
            elif hk in high and z > 0.5: w[hk] = -1
        return w
    def s_rel_z250_chg20(av):
        # v3.3: Excess premium (prem - market median) 250D Z-Score + 20D narrowing momentum
        med = float(np.median([s['prem'][i] for s, i in av.values()])) if av else 0.0
        scored = []
        for hk, (s, i) in av.items():
            if i < 20: continue
            h = s['prem'][max(0, i-250):i+1]
            if len(h) < 40: continue
            rz = (s['prem'][i] - med - float(np.mean(h - med))) / max(float(np.std(h)), 1.0)
            c20 = (s['prem'][i] - s['prem'][i-20]) / max(float(np.std(h)), 1.0)
            scored.append((0.60 * rz + 0.40 * c20, hk))
        scored.sort()
        n = len(scored); k = max(1, int(n * 0.15)); w = {}
        for _, hk in scored[:k]: w[hk] = 1.0
        for _, hk in scored[-k:]: w[hk] = -1.0
        return w
    strategies = [
        ('做多A空H(买入持有)', s_long), ('做空A多H(收敛持有)', s_conv),
        ('横截面中性(10%)', s_cross(0.10)), ('横截面中性(15%)', s_cross(0.15)),
        ('横截面中性(20%)', s_cross(0.20)), ('趋势过滤', s_trend),
        ('Z-Score回归(原策略)', s_z), ('混合策略(横截面+Z确认)', s_hybrid), ('超额溢价收窄动量(v3.3)', s_rel_z250_chg20),
    ]
    out = {}
    for name, fn in strategies:
        o = run(fn)
        cum = np.cumprod(1 + np.array(o['rets']))
        out[name] = {'dates': o['dates'], 'equity': [round(float(x*100), 2) for x in cum]}
    return out, strategies, sd, run, metrics

# ---------- MAIN ----------
def main():
    from datetime import datetime, timezone, timedelta
    updated = datetime.now(timezone(timedelta(hours=8))).strftime('%Y-%m-%d %H:%M')
    log('开始更新', updated)
    ah, added = build_ah_map()
    log(f'标的数 {len(ah)} (新增 {len(added)})')
    gics = fetch_gics(ah)
    prices = fetch_prices(ah)
    fx, hsahp = fetch_fx_hsahp()
    sw = fetch_sw()
    data = build_ah_data(ah, gics, prices, fx, hsahp, sw, updated)
    with open(os.path.join(OUT, 'ah_data.js'), 'w', encoding='utf-8') as f:
        f.write('window.AH_DATA=')
        json.dump(data, f, ensure_ascii=False, separators=(',', ':'))
        f.write(';')
    log(f'ah_data.js 写入 {len(data["stocks"])} 只')
    # --skip-backtest: 每日数据更新时跳过回测重算(回测由每周独立任务运行),
    # 沿用上次 backtest_data.js / stats。每周回测任务不带此参数, 完整重算。
    skip_bt = '--skip-backtest' in sys.argv
    if skip_bt:
        log('--skip-backtest: 跳过回测, 沿用上次 backtest_data.js / stats')
        try:
            prev_status = json.load(open(os.path.join(OUT, 'update_status.json')))
            stats = prev_status.get('stats', {})
        except Exception:
            stats = {}
    else:
        bt, strategies, sd, run, metrics = build_backtest(data)
        with open(os.path.join(OUT, 'backtest_data.js'), 'w', encoding='utf-8') as f:
            f.write('window.BT_DATA=')
            json.dump(bt, f, ensure_ascii=False, separators=(',', ':'))
            f.write(';')
        log('backtest_data.js 写入')
        # 统计摘要 (供 app.js 的 BT_STATS 参考 - 写入 status 供人工核对)
        stats = {}
        for name, fn in strategies:
            m = metrics(run(fn)['rets'])
            stats[name] = {k: round(float(v), 2) for k, v in m.items()}
    gics_count = {}
    for s in data['stocks']:
        gics_count[s['gics']] = gics_count.get(s['gics'], 0) + 1
    status = {
        'updated': updated, 'stocks': len(data['stocks']), 'newListings': len(added),
        'fxDate': data['meta']['fxDate'], 'fx': float(data['meta']['fx']) if data['meta']['fx'] else None,
        'asof': data['meta']['asof'], 'gics': gics_count,
        'stats': stats,
    }
    with open(os.path.join(OUT, 'update_status.json'), 'w', encoding='utf-8') as f:
        json.dump(status, f, ensure_ascii=False, indent=1)
    # 前端可直接加载的 JS 版本(含统计表), 供 app.js 覆盖硬编码 BT_STATS
    with open(os.path.join(OUT, 'update_status.js'), 'w', encoding='utf-8') as f:
        f.write('window.AH_STATUS=')
        json.dump(status, f, ensure_ascii=False, separators=(',', ':'))
        f.write(';')
    log('更新完成', json.dumps({k: status[k] for k in ['stocks', 'newListings', 'fxDate', 'asof']}, ensure_ascii=False))

if __name__ == '__main__':
    main()
