#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""交易可行性回测 —— 数据更新管线 (供 GitHub Actions 调用)。自包含, 无外部私有模块依赖。
从 data/ah_data.js 重建 A/H 价格与每日汇率(由 premium 反推), 抓取成交额(港股腾讯/A股新浪),
加载港交所卖空名单种子, 跑可行性回测, 输出 data/feasible_backtest.js + json。
输入: AHPremium/data/ah_data.js (由 update_all.py 先生成)
输出: AHPremium/data/feasible_backtest.{js,json}
"""
import os, json, math, time, urllib.request, ssl
import numpy as np
from concurrent.futures import ThreadPoolExecutor, as_completed

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
DATA = os.path.join(ROOT, 'data')
RAW  = os.path.join(HERE, 'raw')
os.makedirs(RAW, exist_ok=True)
SEED = os.path.join(HERE, 'shortlist_seed.json')

CTX = ssl.create_default_context(); CTX.check_hostname = False; CTX.verify_mode = ssl.CERT_NONE
UA = {'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)'}

def log(*a): print('[FEAS]', *a, flush=True)

# ==================== 回测引擎(内联) ====================
LEG_CAPITAL = 2_000_000     # 每条腿名义本金(CNY)
MAX_PART    = 0.20          # 单日最大参与率
IMPACT_Y    = 0.5           # 冲击系数
COST_BPS    = 15            # 单边基础成本(bps, 仅换手时)

CONFIGS = {
    'S0 理想(无约束)':        {},
    'S1 +卖空名单':           {'shortlist': True},
    'S2 +借券费率':           {'shortlist': True, 'borrow': True},
    'S3 +流动性冲击':         {'shortlist': True, 'borrow': True, 'impact': True},
    'S4 +涨跌停/停牌':        {'shortlist': True, 'borrow': True, 'impact': True, 'limit': True, 'suspend': True},
    'S5 全约束(含禁A融券)':   {'shortlist': True, 'borrow': True, 'impact': True, 'limit': True, 'suspend': True, 'a_short': True},
}

def borrow_rate(adv_hkd):
    if adv_hkd >= 1e9: return 0.010
    if adv_hkd >= 3e8: return 0.020
    if adv_hkd >= 1e8: return 0.035
    if adv_hkd >= 3e7: return 0.055
    return 0.080

def limit_pct(a_code):
    if a_code.startswith('688'): return 0.20
    if a_code.startswith('300') or a_code.startswith('301'): return 0.20
    return 0.10

def metrics(rets, ann=252):
    r = np.array(rets)
    if len(r) < 2: return {}
    cum = np.cumprod(1 + r); peak = np.maximum.accumulate(cum)
    return {'total': (cum[-1]-1)*100,
            'ann': (cum[-1]**(ann/len(r))-1)*100 if cum[-1] > 0 else -100,
            'mdd': ((peak-cum)/peak).max()*100,
            'sharpe': r.mean()/(r.std()+1e-9)*math.sqrt(ann),
            'win': (r>0).mean()*100, 'vol': r.std()*math.sqrt(ann)*100}

def s_long(av, sd): return {hk: 1 for hk in av}
def s_conv(av, sd): return {hk: -1 for hk in av}
def s_cross(q):
    def fn(av, sd):
        it = sorted((sd[hk]['prem'][i], hk) for hk, (s, i) in av.items())
        n = len(it); k = max(1, int(n*q)); w = {}
        for _, hk in it[:k]: w[hk] = 1
        for _, hk in it[-k:]: w[hk] = -1
        return w
    return fn
def s_cross_long(q):
    def fn(av, sd):
        it = sorted((sd[hk]['prem'][i], hk) for hk, (s, i) in av.items() if sd[hk]['shortable'])
        k = max(1, int(len(it)*q))
        return {hk: 1 for _, hk in it[:k]}
    return fn
def s_trend(av, sd):
    w = {}
    for hk, (s, i) in av.items():
        if i < 130: continue
        ms = s['prem'][i-20:i+1].mean(); ml = s['prem'][i-120:i+1].mean()
        mlp = s['prem'][i-130:i-110].mean(); slope = ml - mlp; cur = s['prem'][i]
        if slope > 0.3 and cur < ms*0.98: w[hk] = 1
        elif slope < -0.3 and cur > ms*1.02: w[hk] = -1
    return w
def s_hybrid(q=0.12):
    def fn(av, sd):
        it = sorted((sd[hk]['prem'][i], hk) for hk, (s, i) in av.items())
        n = len(it); k = max(1, int(n*q))
        low = set(hk for _, hk in it[:k]); high = set(hk for _, hk in it[-k:]); w = {}
        for hk, (s, i) in av.items():
            if hk not in low and hk not in high: continue
            h = s['prem'][max(0, i-120):i+1]
            if len(h) < 40: continue
            z = (s['prem'][i] - h.mean())/(h.std()+1e-9)
            if hk in low and z < -0.5: w[hk] = 1
            elif hk in high and z > 0.5: w[hk] = -1
        return w
    return fn

def run(sd, sigfn, cfg, start=None, end=None):
    global LEG_CAPITAL
    alldates = sorted(set(d for s in sd.values() for d in s['dates']))
    if start: alldates = [d for d in alldates if d >= start]
    if end:   alldates = [d for d in alldates if d <= end]
    prevw = {}; rets = []; dts = []
    stats = {'skip_short':0,'skip_impact':0,'skip_limit':0,'skip_suspend':0,'skip_ashort':0,'exec':0}
    for ti in range(1, len(alldates)):
        t, t1 = alldates[ti-1], alldates[ti]
        av = {}
        for hk, s in sd.items():
            i = s['idx'].get(t)
            if i is not None and i+1 < len(s['dates']) and s['dates'][i+1] == t1:
                av[hk] = (s, i)
        if len(av) < 20:
            rets.append(0.0); dts.append(t1); continue
        w = sigfn(av, sd)
        gross = 0.0; costsum = 0.0; active = 0; prev = dict(prevw); neww = {}
        for hk, wi in w.items():
            s, i = av[hk]; j = i + 1
            if cfg.get('suspend') and (s['volA'][j] <= 0 or s['volH'][j] <= 0):
                stats['skip_suspend'] += 1; continue
            if cfg.get('shortlist') and wi == 1 and not s['shortable']:
                stats['skip_short'] += 1; continue
            if cfg.get('a_short') and wi == -1:
                stats['skip_ashort'] += 1; continue
            if cfg.get('limit'):
                if wi == 1 and s['lamt'][j] == 1: stats['skip_limit'] += 1; continue
                if wi == -1 and s['lamt'][j] == -1: stats['skip_limit'] += 1; continue
            adva = s['adva20'][j]; advh = s['advh20'][j]
            if cfg.get('impact'):
                need = 2*LEG_CAPITAL
                if adva <= 0 or advh <= 0 or need > MAX_PART*min(adva, advh):
                    stats['skip_impact'] += 1; continue
            gross += wi*s['spread'][j]
            turn = abs(wi - prev.get(hk, 0))
            c = turn*2*COST_BPS/10000
            if cfg.get('borrow'):
                leg = s['borrow'] if wi == 1 else 0.06
                c += leg/252
            if cfg.get('impact') and turn > 0:
                adv = min(adva, advh)
                part = min(2*LEG_CAPITAL/max(adv, 1), 1.0)
                c += turn*IMPACT_Y*s['sigma'][j]*math.sqrt(part)
            costsum += c; active += 1; neww[hk] = wi; stats['exec'] += 1
        if active == 0:
            rets.append(0.0); dts.append(t1); prevw = {}; continue
        rets.append(gross/active - costsum/active); dts.append(t1); prevw = neww
    return {'rets': rets, 'dates': dts, 'stats': stats}

# ==================== 数据抓取 ====================
def get_json(url, retries=3):
    last = None
    for i in range(retries):
        try:
            req = urllib.request.Request(url, headers=UA)
            return json.loads(urllib.request.urlopen(req, context=CTX, timeout=25).read())
        except Exception as e:
            last = e; time.sleep(1 + i)
    raise last

def fetch_hk(hk):
    url = f'https://web.ifzq.gtimg.cn/appstock/app/hkfqkline/get?param=hk{hk},day,2022-01-01,2030-12-31,1100,qfq'
    d = get_json(url); node = d['data']['hk' + hk]
    arr = node.get('qfqday') or node.get('day') or []
    out = {}
    for r in arr:
        try:
            amt = float(r[8])*1e4 if len(r) > 8 and r[8] not in (None, '', '-') else 0.0
            out[r[0]] = {'close': float(r[2]), 'vol': float(r[5]), 'amt': amt}
        except Exception:
            pass
    return out

def fetch_a(a):
    apfx = ('sh' if a.startswith('6') else 'sz') + a
    url = ('http://money.finance.sina.com.cn/quotes_service/api/json_v2.php/'
           f'CN_MarketData.getKLineData?symbol={apfx}&scale=240&ma=no&datalen=900')
    arr = get_json(url); out = {}
    for r in arr:
        try:
            c = float(r['close']); v = float(r['volume'])
            avg = (float(r['high']) + float(r['low']) + c)/3
            out[r['day'][:10]] = {'close': c, 'vol': v, 'amt': v*avg}
        except Exception:
            pass
    return out

def load_liquidity(stocks):
    cache_path = os.path.join(RAW, 'liquidity.json')
    try:
        cache = json.load(open(cache_path))
        if len(cache) >= len(stocks)*0.9:
            log(f'复用成交额缓存 {len(cache)} 只'); return cache
    except Exception:
        pass
    log('抓取成交额(港股腾讯 + A股新浪)...')
    items = [(s['hk'], s['a']) for s in stocks]; result = {}
    def work(hk, a):
        rec = {'a': a, 'h': {}, 'a_amt': {}}
        try: rec['h'] = fetch_hk(hk)
        except Exception as e: rec['h_err'] = str(e)[:60]
        try: rec['a_amt'] = fetch_a(a)
        except Exception as e: rec['a_err'] = str(e)[:60]
        return hk, rec
    with ThreadPoolExecutor(max_workers=5) as ex:
        futs = [ex.submit(work, hk, a) for hk, a in items]
        for i, f in enumerate(as_completed(futs), 1):
            hk, rec = f.result(); result[hk] = rec
            if i % 40 == 0: log(f'成交额 {i}/{len(items)}')
    ok = sum(1 for v in result.values() if v['h'] and v['a_amt'])
    log(f'成交额完成 {ok}/{len(items)} 只')
    json.dump(result, open(cache_path, 'w'), ensure_ascii=False)
    return result

# ==================== 从 ah_data 重建 sd ====================
def build_sd(ah, liq, short):
    sd = {}
    for s in ah['stocks']:
        ser = s['series']
        if len(ser) < 120: continue
        dates = [r[0] for r in ser]
        A = np.array([float(r[1]) for r in ser])
        H = np.array([float(r[2]) for r in ser])
        prem = np.array([float(r[3]) for r in ser])
        fx = np.array([A[i]/(H[i]*(1+prem[i]/100)) if (1+prem[i]/100) != 0 else 0.856
                       for i in range(len(ser))])
        Hc = H*fx
        ra = np.zeros(len(ser)); rh = np.zeros(len(ser))
        for i in range(1, len(ser)):
            ra[i] = A[i]/A[i-1]-1 if A[i-1] > 0 else 0
            rh[i] = Hc[i]/Hc[i-1]-1 if Hc[i-1] > 0 else 0
        spread = ra - rh
        sigma = np.zeros(len(ser))
        for i in range(len(ser)):
            w = spread[max(0, i-20):i+1]
            sigma[i] = w.std() if len(w) > 3 else spread.std()
        hk = s['hk']; L = liq.get(hk, {})
        hliq = L.get('h', {}); aliq = L.get('a_amt', {})
        aamt = np.array([aliq.get(d, {}).get('amt', 0.0) for d in dates])
        hamt = np.array([hliq.get(d, {}).get('amt', 0.0)*fx[i] for i, d in enumerate(dates)])
        volA = np.array([aliq.get(d, {}).get('vol', 0.0) for d in dates])
        volH = np.array([hliq.get(d, {}).get('vol', 0.0) for d in dates])
        advh20 = np.zeros(len(ser)); adva20 = np.zeros(len(ser))
        for i in range(len(ser)):
            wh = [x for x in hamt[max(0, i-20):i+1] if x > 0]
            wa = [x for x in aamt[max(0, i-20):i+1] if x > 0]
            advh20[i] = np.median(wh) if wh else 0
            adva20[i] = np.median(wa) if wa else 0
        lim = limit_pct(s['a']); lamt = np.zeros(len(ser))
        for i in range(1, len(ser)):
            if ra[i] >= lim-0.008: lamt[i] = 1
            elif ra[i] <= -lim+0.008: lamt[i] = -1
        adv_h = float(np.median([x for x in hamt if x > 0])) if any(x > 0 for x in hamt) else 0
        adv_a = float(np.median([x for x in aamt if x > 0])) if any(x > 0 for x in aamt) else 0
        sd[hk] = {'name': s['name'], 'a': s['a'], 'dates': dates,
                  'idx': {d: i for i, d in enumerate(dates)},
                  'prem': prem, 'ra': ra, 'rh': rh, 'spread': spread, 'sigma': sigma,
                  'aamt': aamt, 'hamt': hamt, 'advh20': advh20, 'adva20': adva20,
                  'volA': volA, 'volH': volH, 'lamt': lamt,
                  'shortable': hk in short,
                  'borrow': borrow_rate(adv_h/float(ah['meta']['fx'])),
                  'adv_h': adv_h, 'adv_a': adv_a}
    return sd

def main():
    global LEG_CAPITAL
    txt = open(os.path.join(DATA, 'ah_data.js'), encoding='utf-8').read()
    ah = json.loads(txt[txt.find('=')+1:].rstrip().rstrip(';'))
    short = set(json.load(open(SEED)))
    liq = load_liquidity(ah['stocks'])
    sd = build_sd(ah, liq, short)
    shortable = sum(1 for s in sd.values() if s['shortable'])
    log(f'有效标的 {len(sd)}, 可卖空 {shortable}, 不可卖空 {len(sd)-shortable}')

    strategies = [('混合策略', s_hybrid()), ('横截面中性(10%)', s_cross(0.10)),
                  ('趋势过滤', s_trend), ('横截面仅多A(10%)', s_cross_long(0.10)),
                  ('做多A空H(买入持有)', s_long)]
    out = {'configs': CONFIGS, 'strategies': {},
           'universe': {'n': len(sd), 'shortable': shortable, 'nonshort': len(sd)-shortable}}
    for name, fn in strategies:
        out['strategies'][name] = {}
        for cname, cfg in CONFIGS.items():
            o = run(sd, fn, cfg); m = metrics(o['rets'])
            out['strategies'][name][cname] = {
                **{k: round(float(v), 2) for k, v in m.items()},
                'skip': o['stats'],
                'equity': [round(float(x*100), 2) for x in np.cumprod(1+np.array(o['rets']))],
                'dates': o['dates']}
    oosfn = {'混合策略': s_hybrid(), '横截面中性(10%)': s_cross(0.10), '趋势过滤': s_trend}
    out['oos'] = {}
    for name, fn in oosfn.items():
        o = run(sd, fn, CONFIGS['S5 全约束(含禁A融券)'], start='2025-07-01')
        out['oos'][name] = {k: round(float(v), 2) for k, v in metrics(o['rets']).items()}
    sens = []; orig = LEG_CAPITAL
    for cap in [1e6, 2e6, 5e6, 1e7]:
        LEG_CAPITAL = cap
        o = run(sd, s_hybrid(), CONFIGS['S5 全约束(含禁A融券)']); m = metrics(o['rets'])
        sens.append({'cap': cap, 'ann': round(m['ann'], 2), 'sharpe': round(m['sharpe'], 2), 'mdd': round(m['mdd'], 2)})
    LEG_CAPITAL = orig
    out['sensitivity'] = sens
    universe = []
    for hk, s in sd.items():
        universe.append({'hk': hk, 'name': s['name'], 'a': s['a'], 'shortable': s['shortable'],
                         'borrow': round(s['borrow'], 4), 'advH': int(s['adv_h']), 'advA': int(s['adv_a'])})
    out['universe']['stocks'] = universe

    js = os.path.join(DATA, 'feasible_backtest.js')
    with open(js, 'w', encoding='utf-8') as f:
        f.write('window.FEASIBLE_DATA='); json.dump(out, f, ensure_ascii=False, separators=(',', ':')); f.write(';')
    json.dump(out, open(os.path.join(DATA, 'feasible_backtest.json'), 'w'), ensure_ascii=False)
    log(f'写入 {js}, 混合策略全约束年化 {out["strategies"]["混合策略"]["S5 全约束(含禁A融券)"]["ann"]}%')

if __name__ == '__main__':
    main()
