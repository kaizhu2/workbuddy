#!/usr/bin/env python3.11
# -*- coding: utf-8 -*-
"""港股/美股行情慢速补拉: 为曲线样本补充腾讯日K(前复权)缓存。
- 慢速限流(1.2-2.5s 随机间隔)避免触发 WAF
- 断点续跑: 已缓存的跳过, 空结果不落盘可重试
- WAF 拦截时指数退避等待
数据来源: events data.js 的 curvesByMkt 样本计算所需标的(从 EV 事件池按 collect_samples 逻辑抽样)
"""
import json, os, re, time, random, urllib.request, datetime as dt

ART = '/root/.codebuddy/artifact/2f8a7d30-9c21-4f0b-1d91-1370492e5000'
CACHE = ART + '/kline_cache_qfq'
os.makedirs(CACHE, exist_ok=True)
UA = {'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0 Safari/537.36',
      'Referer': 'https://gu.qq.com/'}
HOSTS = ['https://ifzq.gtimg.cn', 'https://proxy.finance.qq.com/ifzqgtimg', 'https://web.ifzq.gtimg.cn']
CUT5 = '2021-01-01'
ASOF = dt.date(2026, 12, 9)

def load(f):
    with open(f, encoding='utf-8') as fh: return json.load(fh)

# ---- 目标标的: 从 data.js 事件池按大类抽样(与 prepare_data.collect_samples 一致) ----
s = open('/workspace/events/data.js', encoding='utf-8').read()
s = s[s.index('=')+1:].strip().rstrip(';').strip()
D = json.loads(s)
EV = D['events']

MAX_SAMPLE = 30
def collect_codes(big, sub, mkt):
    pool = []
    seen = set()
    for code, v in EV.items():
        if v.get('mkt') != mkt: continue
        for e in v['ev']:
            if e['t'] == big and e.get('st') == sub:
                k = (code, e['d'])
                if k in seen: continue
                seen.add(k); pool.append((code, e['d']))
    if not pool: return []
    _ok = [p for p in pool if p[1] <= (ASOF - dt.timedelta(days=100)).isoformat()]
    if len(_ok) >= MAX_SAMPLE: pool = _ok
    _r5 = [p for p in pool if p[1] >= CUT5]
    if len(_r5) >= MAX_SAMPLE: pool = _r5
    pool.sort(key=lambda p: p[1])
    if len(pool) > MAX_SAMPLE:
        step = len(pool) / MAX_SAMPLE
        pool = [pool[int(i * step)] for i in range(MAX_SAMPLE)]
    return [p[0] for p in pool]

TYPE_SUBS = json.load(open(ART + '/type_subs.json')) if os.path.exists(ART + '/type_subs.json') else {
    'IPO': ['新股上市'],
    '入通': ['IPO新股入通','老股-市值上涨纳入','AH上市入通','美股双重上市入通','纳入港股通','剔除港股通','市值下跌剔除'],
    '老股东解禁': ['首发前股东/控股股东解禁','定增机构配售解禁','股权激励限售解禁','追加承诺股东解禁','多类限售股东解禁','其他限售股东解禁'],
    'IPO基石解禁': ['基石投资者配售解禁','IPO180天锁定期届满'],
    '配售股票': ['配售公告','配售完成','先旧后新配售','供股','增发/配股落地','增发/配股','增发注册'],
    '发行CB': ['可转债发行','可转债募集说明书','可转债发行完成','可转换债券发行'],
    '发行公开债': ['债券发行','债券发行完成','债券定价'],
    '合股拆股': ['拆股','合股','送转股'],
    '宣布特别股息': ['特别股息预案','特别股息公告','特别分红预案'],
    '派发特别股息': ['特别股息除息','特别分红实施'],
    '派息': ['现金分红除息','现金分红除权','以股代息','分红预案公告'],
    '业绩': ['年报业绩','中报业绩','一季报业绩','三季报业绩','业绩公告'],
}
targets = set()
for mkt in ('hk', 'us'):
    for big, subs in TYPE_SUBS.items():
        for sub in subs:
            for c in collect_codes(big, sub, mkt):
                targets.add((mkt, c))
# 指定日期等没抽样需求, 另补: 港股派息除息样本可能更多, 上面已覆盖
targets = sorted(targets)
todo = [(m, c) for m, c in targets if not os.path.exists(os.path.join(CACHE, f'{m}_{c}.json'))]
print(f'目标 {len(targets)} 只, 待拉取 {len(todo)} 只', flush=True)

def fetch_one(sym, b, e):
    # 港股走 hkfqkline / 美股走 usfqkline 专用路径(主 fqkline 路径当前被 WAF 拦截)
    path = 'hkfqkline' if sym.startswith('hk') else 'usfqkline'
    for host in HOSTS:
        url = f'{host}/appstock/app/{path}/get?param={sym},day,{b},{e},700,qfq'
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=10) as r:
                txt = r.read().decode()
            if '<' in txt[:20]: return 'WAF', None
            d = json.loads(txt)
            if d.get('code') != 0: return 'empty', None
            o = (d.get('data') or {}).get(sym) or {}
            arr = o.get('qfqday') or o.get('day') or []
            rows = {}
            for x in arr:
                if len(x) >= 6 and re.match(r'^\d{4}-\d{2}-\d{2}$', str(x[0])):
                    try: rows[x[0]] = [x[0], float(x[2]), float(x[5])]
                    except Exception: pass
            return 'ok', rows
        except Exception:
            continue
    return 'fail', None

def fetch_full(code, mkt):
    sym = ('hk' if mkt == 'hk' else 'us') + code
    end = ASOF
    begin = end.replace(year=end.year - 7)
    segs = []
    a, b = begin, begin.replace(year=begin.year + 2)
    while a < end:
        segs.append((a.isoformat(), min(b, end).isoformat()))
        a = b; b = b.replace(year=b.year + 2)
    merged = {}
    for b0, e0 in segs:
        st, rows = fetch_one(sym, b0, e0)
        if st == 'WAF': return 'WAF'
        if st == 'ok' and rows: merged.update(rows)
        time.sleep(random.uniform(0.35, 0.7))
    return [merged[k] for k in sorted(merged)] if merged else []

backoff = 0
done = 0
for i, (mkt, code) in enumerate(todo):
    r = fetch_full(code, mkt)
    if r == 'WAF':
        backoff += 1
        wait = min(120 * backoff, 900)
        print(f'WAF 拦截, 退避 {wait}s (第{backoff}次)', flush=True)
        time.sleep(wait)
        r = fetch_full(code, mkt)   # 重试一次
        if r == 'WAF':
            print('WAF 持续, 保存进度退出', flush=True)
            break
    else:
        backoff = 0
    if isinstance(r, list) and r:
        with open(os.path.join(CACHE, f'{mkt}_{code}.json'), 'w', encoding='utf-8') as fh:
            json.dump(r, fh, ensure_ascii=False, separators=(',', ':'))
        done += 1
    if (i + 1) % 10 == 0:
        print(f'  进度 {i+1}/{len(todo)}, 成功落盘 {done}', flush=True)
print(f'完成: 目标{len(todo)}, 落盘{done}', flush=True)
