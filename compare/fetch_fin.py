#!/usr/bin/env python3
"""从 stockanalysis.com 抓取美股/港股/A股的完整季度财务数据，生成静态 JSON。
数据覆盖 20 季度 + TTM，含利润表/资产负债表/现金流/比率四大类 40+ 指标。
"""
import re, json, sys, time, urllib.request, urllib.error
from concurrent.futures import ThreadPoolExecutor, as_completed

UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
BASE = 'https://stockanalysis.com'

# 用户要求的所有指标 -> stockanalysis 数据 key（来自4个子页面）
# 值可为单一 key 或 (key列表, 运算) 用于派生指标
FIELD_MAP = {
    'revenue': 'revenue',
    'revenueGrowth': ('revenue', 'yoy'),          # 派生：同比
    'grossProfit': 'gp',
    'grossMargin': 'grossMargin',
    'ebitda': 'ebitda',
    'ebitdaMargin': ('ebitda', 'revenue', 'div'),  # ebitda/revenue
    'operatingIncome': 'opinc',
    'operatingMargin': 'operatingMargin',
    'opGrowth': ('opinc', 'yoy'),
    'netIncome': 'netinccmn',
    'netMargin': 'profitMargin',
    'eps': 'epsdil',
    'epsGrowth': ('epsdil', 'yoy'),
    'shares': 'sharesDiluted',
    'dps': 'dps',
    'fcf': 'fcf',
    'capex': 'capex',
    'otherNonCurrentAssets': 'othernoncurrent',
    'contractLiabilities': 'currentUnearnedRevenue',  # 合约负债(流动)
    'debt': 'debt',                                    # 有息负债总额
    'debtShort': 'debtc',
    'debtLong': 'debtnc',
    'rnd': 'rnd',
    'sga': 'sgna',
    'adminExpense': None,   # 通常合并在 SG&A
    'sellingExpense': None,
    'sgaPct': ('sgna', 'revenue', 'div'),
    'rndPct': ('rnd', 'revenue', 'div'),
    'depreciation': 'totalDepAmorCF',
    'depreciationPct': ('totalDepAmorCF', 'revenue', 'div'),
    'totalAssets': 'assets',
    'totalLiabilities': 'liabilities',
    'receivables': 'receivables',
    'payables': 'accountsPayable',
    'inventory': 'inventory',
    'inventoryDays': ('inventory', 'costOfRevenue', 'invDays'),  # 存货/营业成本*90
    'receivableDays': ('receivables', 'revenue', 'days'),
    'payableDays': ('accountsPayable', 'costOfRevenue', 'days'),
    'debtAssetRatio': ('liabilities', 'assets', 'div'),
    'netDebt': 'netcash',
    'buyback': 'commonRepurchased',
    'dividendPaid': 'totalDividendPaidCF',
    'roa': 'roa',
    'roe': 'roe',
    'roic': 'roic',
    'costOfRevenue': 'cor',
}


# 估值历史字段（用于估值图兜底，来自 ratios 页面）
VAL_FIELDS = {'pe': 'pe', 'peForward': 'peForward', 'ps': 'ps', 'pb': 'pb'}

SUBPAGES = ['income-statement', 'balance-sheet', 'cash-flow-statement', 'ratios', 'overview']

def fetch(url, retries=3):
    for i in range(retries):
        try:
            req = urllib.request.Request(url, headers={
                'User-Agent': UA, 'Accept': 'text/html,application/xhtml+xml',
                'Accept-Language': 'en-US,en;q=0.9',
            })
            with urllib.request.urlopen(req, timeout=30) as r:
                return r.read().decode('utf-8', 'ignore')
        except Exception as e:
            if i == retries - 1:
                print(f'  FETCH FAIL {url}: {e}', file=sys.stderr)
                return ''
            time.sleep(1.5 * (i+1))
    return ''

def extract_num_array(s, key):
    pat = re.compile(re.escape(key) + r':\[([^\]]*)\]')
    results = []
    for m in pat.finditer(s):
        raw = m.group(1)
        items = []
        for tok in re.finditer(r'"([^"]*)"|(-?[\d.]+(?:e[+-]?\d+)?)|\bvoid 0\b', raw):
            if tok.group(1) is not None:
                items.append(tok.group(1))
            elif tok.group(2) is not None:
                try: items.append(float(tok.group(2)))
                except: items.append(tok.group(2))
            else:
                items.append(None)
        if len(items) >= 4:
            results.append(items)
    return results

def url_for(code, subpage, period='quarterly'):
    mkt, num = code
    if mkt == 'US':
        u = f'{BASE}/stocks/{num.lower()}/financials/'
    elif mkt == 'HK':
        u = f'{BASE}/quote/hkg/{num.zfill(4)}/financials/'
    elif mkt == 'A':
        ex = 'sha' if num.startswith('6') else 'sz'
        u = f'{BASE}/quote/{ex}/{num}/financials/'
    else:
        return ''
    if subpage and subpage != 'overview':
        u += f'{subpage}/'
    u += f'?p={period}'
    return u

def scrape_stock(name, code):
    """返回 {name, code, periods:[...], data:{field:[...]}}
    按日期对齐各子页面数据，避免不同页面期数不一致导致的错位。"""
    all_html = {}
    for sp in SUBPAGES:
        u = url_for(code, sp)
        h = fetch(u)
        if h:
            all_html[sp] = h
    combined = '\n'.join(all_html.values())
    if not combined:
        return {'name': name, 'code': f'{code[0]}:{code[1]}', 'error': 'no data'}
    # 统一时间轴：用 income-statement 的 datekey（20期，不含TTM）
    axis = None
    for sp in ['income-statement', 'balance-sheet', 'cash-flow-statement', 'ratios', 'overview']:
        h = all_html.get(sp, '')
        if not h: continue
        dks = extract_num_array(h, 'datekey')
        dks = [d for d in dks if d and all(isinstance(x, str) and re.match(r'\d{4}-\d{2}-\d{2}', x) for x in d)]
        dks.sort(key=len, reverse=True)
        if dks:
            axis = dks[0]; break
    if not axis:
        return {'name': name, 'code': f'{code[0]}:{code[1]}', 'error': 'no periods'}
    n = len(axis)
    axis_idx = {d: i for i, d in enumerate(axis)}
    result = {'name': name, 'code': f'{code[0]}:{code[1]}', 'periods': axis, 'data': {}}

    # 从每个子页面按日期映射提取字段
    def page_map(html, key):
        dks = extract_num_array(html, 'datekey')
        arrs = extract_num_array(html, key)
        if not dks or not arrs: return None
        # 取第一个长度>=4的数字数组（优先真实数据；跳过表头/年度小数组）
        arr = None
        for a in arrs:
            if isinstance(a, list) and len(a) >= 4 and any(isinstance(x, (int, float)) for x in a):
                arr = a; break
        if arr is None: return None
        # 找到与该 key 数组长度相同、或相差 1 的 datekey。
        # stockanalysis 部分标的（如 QCOM）数据数组比 datekey 少一个（最老一期缺失），
        # 旧逻辑要求严格相等会整段丢弃该字段——这里放宽到 ±1 并按头部对齐
        # （最新季度必须对齐，最老一期缺失可接受）。
        dk = None
        for d in dks:
            if not (isinstance(d, list) and d): continue
            if len(d) == len(arr): dk = d; break
        if dk is None:
            for d in dks:
                if not (isinstance(d, list) and d): continue
                if len(d) == len(arr) + 1: dk = d[:len(arr)]; break  # 头部对齐，舍弃最老一期
                if len(d) == len(arr) - 1: dk = d + [None]; break
        if dk is None: return None
        m = {}
        for i, dt in enumerate(dk):
            if dt in axis_idx and i < len(arr) and arr[i] is not None:
                m[axis_idx[dt]] = arr[i]
        return m

    # 收集所有字段的原始日期映射
    raw = {}
    all_keys = set()
    for spec in FIELD_MAP.values():
        if isinstance(spec, str): all_keys.add(spec)
        elif isinstance(spec, tuple):
            for x in spec[:-1]:
                if isinstance(x, str): all_keys.add(x)
    for key in all_keys:
        merged = {}
        for sp, h in all_html.items():
            m = page_map(h, key)
            if m:
                for idx, val in m.items():
                    if merged.get(idx) is None and val is not None:
                        merged[idx] = val
        if merged:
            raw[key] = [merged.get(i) for i in range(n)]

    def yoy(arr):
        out = [None]*n
        for i in range(n):
            if i+4 < n and arr[i] and arr[i+4] and arr[i+4] != 0:
                out[i] = arr[i]/arr[i+4] - 1
        return out
    def div(a, b):
        return [a[i]/b[i] if (a[i] and b[i]) else None for i in range(n)]
    def days(num, den):
        return [num[i]/den[i]*90 if (num[i] is not None and den[i]) else None for i in range(n)]

    for field, spec in FIELD_MAP.items():
        if spec is None: continue
        if isinstance(spec, str):
            if spec in raw: result['data'][field] = raw[spec]
        elif isinstance(spec, tuple):
            k = spec[0]; op = spec[-1]
            if op == 'yoy' and k in raw:
                result['data'][field] = yoy(raw[k])
            elif op in ('div','days','invDays') and k in raw:
                denom = spec[1]
                if denom in raw:
                    result['data'][field] = days(raw[k], raw[denom]) if op == 'invDays' else div(raw[k], raw[denom])
    # 估值历史序列（按日期对齐，供估值图兜底）
    val_data = {}
    for vf, src in VAL_FIELDS.items():
        m = page_map(all_html.get('ratios', ''), src)
        if m:
            val_data[vf] = [m.get(i) for i in range(n)]
    result['valuation'] = val_data
    result['fields'] = list(result['data'].keys())
    return result

# 默认股票代码（市场, 数字代码）
STOCKS = [
    ('Meta', ('US', 'META')), ('Google', ('US', 'GOOGL')), ('Amazon', ('US', 'AMZN')),
    ('Microsoft', ('US', 'MSFT')), ('Apple', ('US', 'AAPL')), ('NVIDIA', ('US', 'NVDA')),
    ('AMD', ('US', 'AMD')), ('Broadcom', ('US', 'AVGO')), ('Texas Instr.', ('US', 'TXN')),
    ('Qualcomm', ('US', 'QCOM')), ('Intel', ('US', 'INTC')),
    ('腾讯', ('HK', '0700')), ('阿里巴巴', ('HK', '9988')), ('美团', ('HK', '3690')),
    ('快手', ('HK', '1024')), ('百度', ('HK', '9888')),
    ('阿里ADR', ('US', 'BABA')),
    ('FinVolution', ('US', 'FINV')), ('乐信', ('US', 'LX')), ('360数科', ('US', 'QFIN')),
    ('比亚迪股份', ('HK', '1211')), ('蔚来', ('HK', '9866')), ('小鹏', ('HK', '9868')),
    ('理想', ('HK', '2015')), ('小鹏ADR', ('US', 'XPEV')), ('赛力斯', ('A', '601127')),
    ('台积电', ('US', 'TSM')), ('华虹半导体', ('HK', '1347')), ('中芯国际', ('HK', '0981')),
    ('格芯', ('US', 'GFS')),
    ('紫金矿业', ('HK', '2899')), ('招金矿业', ('HK', '1818')), ('紫金黄金', ('HK', '2259')),
    ('网易', ('HK', '9999')), ('心动公司', ('HK', '2400')), ('完美世界', ('A', '002624')),
    ('贵州茅台', ('A', '600519')),
    # —— 以下为用户常查看、此前缺失或非默认的标的 ——
    ('特斯拉', ('US', 'TSLA')), ('谷歌C', ('US', 'GOOG')),
    ('伯克希尔B', ('US', 'BRK.B')), ('伯克希尔A', ('US', 'BRK.A')),
]

def main():
    fn = sys.argv[1] if len(sys.argv) > 1 else 'fin-data.json'
    # 合并模式：读取已有静态数据，只有新抓取"更好"时才覆盖，避免
    # stockanalysis 临时 404/限流把原本完整的字段洗成空。
    prev = {}
    try:
        with open(fn) as f:
            prev = json.load(f).get('stocks', {})
    except Exception:
        pass
    out = {'generated': (__import__('datetime').datetime.now(__import__('datetime').timezone(__import__('datetime').timedelta(hours=8)))).strftime('%Y-%m-%d'), 'source': 'stockanalysis.com', 'stocks': dict(prev)}
    with ThreadPoolExecutor(max_workers=2) as ex:
        futures = {ex.submit(scrape_stock, n, c): (n, c) for n, c in STOCKS}
        for fut in as_completed(futures):
            n, c = futures[fut]
            try:
                r = fut.result()
                key = f'{c[0]}:{c[1]}'
                nfields = len(r.get('fields', []))
                nperiods = len(r.get('periods', []))
                old = prev.get(key, {})
                oldfields = len(old.get('fields', []))
                oldperiods = len(old.get('periods', []))
                # 新数据可用（有期数），且字段数不少于旧数据 -> 覆盖；
                # 否则保留旧数据（哪怕旧的是空壳，也等下次抓取成功再替换）。
                if nperiods > 0 and (nfields >= oldfields or oldperiods == 0):
                    out['stocks'][key] = r
                    act = 'update' if old else 'add'
                else:
                    act = 'keep-old'
                print(f'{n:14s} {key:12s} periods={nperiods} fields={nfields} [{act}] {r.get("error","")}')
            except Exception as e:
                print(f'{n} ERROR: {e}', file=sys.stderr)
    with open(fn, 'w') as f:
        json.dump(out, f, ensure_ascii=False, separators=(',', ':'))
    import os
    print(f'\nSaved {fn}: {os.path.getsize(fn)} bytes, {len(out["stocks"])} stocks')

if __name__ == '__main__':
    main()
