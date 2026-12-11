#!/usr/bin/env python3
"""抓取 SPX500 / HSI / HSTECH / SHSZ300 全部成分股的财务数据（三大表 20 期），
映射为前端 FIN_METRICS 口径，按指数分片输出 JSON。

数据源：westock CLI（权威金融数据源）。A股/港股/美股三套字段体系不同，分别映射。
口径：能取单季（_Q / 相邻累计相减）就取单季，保证与财务图的季度柱一致。
"""
import json, os, re, subprocess, sys, time
from concurrent.futures import ThreadPoolExecutor, as_completed

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import parse_westock as P

WESTOCK = os.path.expanduser('~/.local/bin/westock')
HERE = os.path.dirname(os.path.abspath(__file__))
OUTDIR = os.path.join(HERE, 'data-idx')

INDEXES = {
    'hstech': 'hkHSTECH',
    'hsi': 'hkHSI',
    'spx500': 'usSPX',
    'shsz300': 'sh000300',
}

# 前端 FIN_METRICS 需要的字段（40+）
FIN_FIELDS = [
    'revenue', 'revenueGrowth', 'grossProfit', 'grossMargin', 'ebitda', 'ebitdaMargin',
    'operatingIncome', 'operatingMargin', 'opGrowth', 'netIncome', 'netMargin', 'eps',
    'epsGrowth', 'rnd', 'rndPct', 'sga', 'sgaPct', 'depreciation', 'depreciationPct',
    'totalAssets', 'totalLiabilities', 'debtAssetRatio', 'debt', 'netDebt',
    'receivables', 'payables', 'inventory', 'otherNonCurrentAssets', 'contractLiabilities',
    'inventoryDays', 'receivableDays', 'payableDays',
    'fcf', 'capex', 'buyback', 'dividendPaid', 'dps',
    'roa', 'roe', 'roic', 'shares',
]

# ---------- A 股字段（westock 中文财务指标，含 _Q 单季） ----------
A_MAP = {
    'revenue': ('OperatingRevenue_Q', 'OperatingRevenue'),
    'revenueGrowth': ('OperatingRevenueGrowRate_Q', 'OperatingRevenueGrowRate'),
    'grossMargin': ('GrossIncomeRatio_Q', 'GrossIncomeRatio'),
    'ebitda': ('EBIT',),
    'operatingIncome': ('OperatingProfit_Q', 'OperatingProfit'),
    'netIncome': ('NPParentCompanyOwners_Q', 'NPParentCompanyOwners'),
    'netMargin': ('NetProfitRatio_Q', 'NetProfitRatio'),
    'eps': ('EPS_Q', 'BasicEPS'),
    'epsGrowth': ('BasicEPSYOY',),
    'rnd': ('RAndD_Q', 'RAndD'),
    'roa': ('ROA',), 'roe': ('ROE',), 'roic': ('ROIC',),
    'opGrowth': ('OperProfitGrowRate_Q', 'OperProfitGrowRate'),
    'cost': ('OperatingCost_Q', 'OperatingCost'),
    'totalLiabilities': ('TotalLiability',),
    'debtAssetRatio': ('DebtAssetsRatio',),
    'debt': ('InterestBearDebt',),
    'inventory': ('Inventories',),
    'receivables': ('BillAccReceivable',),
    'payables': ('NotAccountsPayable',),
    'contractLiabilities': ('ContractLiability',),
    'otherNonCurrentAssets': ('OtherNonCurrentAssets',),
    'inventoryDays': ('InventoryTDays',),
    'receivableDays': ('ARTDays',),
    'payableDays': ('AccountsPayablesTDays',),
    'fcf': ('FCFF',),
    'capex': ('',),
    'buyback': ('',),
    'dividendPaid': ('',),
    'dps': ('DividendTTM',),
    'curAssets': ('TotalCurrentAssets',),
    'nonCurAssets': ('TotalNonCurrentAssets',),
}

# ---------- 港股字段（OperatingIncome 等；无 _Q，需累计转单季） ----------
HK_MAP = {
    'revenue': ('OperatingIncome',),
    'revenueGrowth': ('OperatingRevenueGr1y',),
    'grossMargin': ('GrossIncomeRatio',),
    'ebitda': ('',),
    'operatingIncome': ('OperatingProfit',),
    'netIncome': ('ProfitToShareholders',),
    'netMargin': ('NetProfitRatio',),
    'eps': ('BasicEPS',),
    'epsGrowth': ('BasicEpsGr1y',),
    'rnd': ('',),
    'roa': ('ROA',), 'roe': ('RoeWeighted',), 'roic': ('',),
    'opGrowth': ('OperProfitGr1y',),
    'cost': ('OperExpenses',),
    'totalLiabilities': ('TotalLiability',),
    'debtAssetRatio': ('DebtAssetsRatio',),
    'debt': ('LongTermLoan',),
    'inventory': ('Inventories',),
    'receivables': ('TotalAccountReceivable',),
    'payables': ('TotalAccountsPayable',),
    'contractLiabilities': ('',),
    'otherNonCurrentAssets': ('OtherNonCurrentAssets',),
    'inventoryDays': ('InventoryTDays',),
    'receivableDays': ('ArTDays',),
    'payableDays': ('AccountsPayablesTDays',),
    'fcf': ('',),
    'capex': ('',),
    'buyback': ('',),
    'dividendPaid': ('Dividendinterestpayment',),
    'dps': ('',),
    'curAssets': ('TotalCurrentAssets',),
    'nonCurAssets': ('TotalNonCurrentAssets',),
}

# ---------- 美股字段（含 _Q 单季，最完整） ----------
US_MAP = {
    'revenue': ('Sales_Q', 'Sales'),
    'revenueGrowth': ('',),
    'grossMargin': ('GrossMargin_Q', 'GrossMargin'),
    'ebitda': ('EBITDA_Q', 'EBITDA'),
    'operatingIncome': ('OperatingIncome_Q', 'OperatingIncome'),
    'netIncome': ('NetIncome_Q', 'NetIncome'),
    'netMargin': ('NetMargin_Q', 'NetMargin'),
    'eps': ('BasicEPS_Q', 'BasicEPS'),
    'epsGrowth': ('',),
    'rnd': ('',),
    'roa': ('ROA',), 'roe': ('ROE',), 'roic': ('',),
    'opGrowth': ('',),
    'cost': ('Cogs_Q', 'Cogs'),
    'totalLiabilities': ('TotalLiabilities',),
    'debtAssetRatio': ('LiabilityToAsset',),
    'debt': ('TotalDebt',),
    'inventory': ('Inventory',),
    'receivables': ('ShortTermReceivable',),
    'payables': ('AccountsPayable',),
    'contractLiabilities': ('',),
    'otherNonCurrentAssets': ('OtherAssets',),
    'inventoryDays': ('',),
    'receivableDays': ('',),
    'payableDays': ('',),
    'fcf': ('FreeCF_Q', 'FreeCF'),
    'capex': ('Capex_Q', 'Capex'),
    'buyback': ('StockChgCF_Q', 'StockChgCF'),
    'dividendPaid': ('DivCF_Q', 'DivCF'),
    'dps': ('',),
    'curAssets': ('CurrentAssets',),
    'nonCurAssets': ('',),
    'totalAssets': ('TotalAssets',),
    'grossProfit': ('GrossIncome_Q', 'GrossIncome'),
}

MAP_BY_MKT = {'A': A_MAP, 'HK': HK_MAP, 'US': US_MAP}


def mkt_of(code):
    if code.startswith('sh') or code.startswith('sz'):
        return 'A'
    if code.startswith('hk'):
        return 'HK'
    return 'US'


def run_finance(codes, limit=20, retries=5):
    """单只/小批量抓取。服务对并发/批量限频，故默认单只 + 失败退避重试。"""
    cmd = [WESTOCK, 'finance', ','.join(codes), '--limit', str(limit), '--fields', 'all']
    for attempt in range(retries):
        try:
            r = subprocess.run(cmd, capture_output=True, text=True, timeout=120)
            out = r.stdout or ''
            if '服务限频' in out or '限频' in out:
                time.sleep(5 * (attempt + 1))
                continue
            if '|' in out and re.search(r'^\| (sh|sz|hk|us)', out, re.M):
                return out
            if '失败' in out:
                time.sleep(2)
                continue
            return out
        except Exception:
            time.sleep(2 * (attempt + 1))
    return ''


def pick(rec, spec):
    if not spec:
        return None
    for f in spec:
        if not f:
            continue
        v = P.to_num(rec.get(f))
        if v is not None:
            return v
    return None


def q_from_cum(series):
    """累计 -> 单季：从旧到新，相邻相减；第一期保留（若为Q1则等于自身）。"""
    out = [None] * len(series)
    prev = None
    for i, v in enumerate(series):
        if v is None:
            out[i] = None
            prev = None if prev is None else prev
            continue
        if prev is None:
            out[i] = v
        else:
            diff = v - prev
            # 若累计值比上期小（新财年开始）则视为单季=累计
            out[i] = diff if diff >= -1e-6 else v
        prev = v
    return out


def build_stock(code, income, balance, cash):
    mkt = mkt_of(code)
    M = MAP_BY_MKT[mkt]
    periods = sorted(set(income) | set(balance) | set(cash))
    if not periods:
        return None
    data = {}
    for f in FIN_FIELDS:
        data[f] = []
    # 逐期取值
    raw = {f: [] for f in FIN_FIELDS}
    for d in periods:
        ir = income.get(d, {})
        br = balance.get(d, {})
        cr = cash.get(d, {})
        rec = {**br, **cr, **ir}  # 合并三表（字段名基本不冲突）
        for f in FIN_FIELDS:
            spec = M.get(f)
            raw[f].append(pick(rec, spec) if spec else None)
        # 特殊派生
        # 总资产
        ta = pick(rec, M.get('totalAssets', ())) if 'totalAssets' in M else None
        if ta is None:
            ca = pick(rec, M.get('curAssets', ()))
            nca = pick(rec, M.get('nonCurAssets', ()))
            if ca is not None and nca is not None:
                ta = ca + nca
            elif ca is not None:
                ta = ca
        raw['totalAssets'].append(ta)
        # 毛利
        gp = pick(rec, M.get('grossProfit', ())) if 'grossProfit' in M else None
        if gp is None:
            rev = pick(rec, M.get('revenue', ()))
            cost = pick(rec, M.get('cost', ()))
            if rev is not None and cost is not None:
                gp = rev - cost
        raw['grossProfit'].append(gp)

    # 港股无 _Q：income 类累计转单季（营收/营业利润/净利/EPS/成本）
    if mkt == 'HK':
        for f in ('revenue', 'operatingIncome', 'netIncome', 'eps', 'cost'):
            if f in raw:
                raw[f] = q_from_cum(raw[f])

    # 派生比率
    for i in range(len(periods)):
        rev = raw['revenue'][i]
        def div(a, b):
            return (a / b * 100) if (a is not None and b) else None
        raw.setdefault('grossMargin', [None]*len(periods))
        if raw['grossMargin'][i] is None and raw['grossProfit'][i] is not None and rev:
            raw['grossMargin'][i] = div(raw['grossProfit'][i], rev)
        if raw.get('operatingMargin') is None:
            pass
        raw.setdefault('operatingMargin', [None]*len(periods))
        if raw['operatingMargin'][i] is None and raw['operatingIncome'][i] is not None and rev:
            raw['operatingMargin'][i] = div(raw['operatingIncome'][i], rev)
        raw.setdefault('netMargin', [None]*len(periods))
        if raw['netMargin'][i] is None and raw['netIncome'][i] is not None and rev:
            raw['netMargin'][i] = div(raw['netIncome'][i], rev)
        raw.setdefault('ebitdaMargin', [None]*len(periods))
        if raw['ebitdaMargin'][i] is None and raw['ebitda'][i] is not None and rev:
            raw['ebitdaMargin'][i] = div(raw['ebitda'][i], rev)
        raw.setdefault('rndPct', [None]*len(periods))
        if raw['rndPct'][i] is None and raw['rnd'][i] is not None and rev:
            raw['rndPct'][i] = div(raw['rnd'][i], rev)

    # 同比（营收/EPS）若缺失，用序列自算（单季口径，同比=本季/去年同季-1）
    for f in ('revenue', 'eps'):
        gf = 'revenueGrowth' if f == 'revenue' else 'epsGrowth'
        if gf not in raw:
            raw[gf] = [None] * len(periods)
        if not any(v is not None for v in raw.get(gf, [])):
            arr = raw[f]
            out = [None] * len(periods)
            for i in range(4, len(arr)):
                if arr[i] is not None and arr[i - 4] not in (None, 0):
                    out[i] = (arr[i] / arr[i - 4] - 1) * 100
            raw[gf] = out

    for f in FIN_FIELDS:
        data[f] = raw.get(f, [None] * len(periods))

    # 美股金额单位是「百万美元」，核心 fin-data.json 与 A股/港股均为「元」级别。
    # 统一乘 1e6 换算为美元全值，避免跨市场对比时数量级错位。
    if mkt == 'US':
        AMOUNT_FIELDS = {'revenue', 'grossProfit', 'ebitda', 'operatingIncome', 'netIncome',
                         'rnd', 'sga', 'depreciation', 'totalAssets', 'totalLiabilities',
                         'debt', 'netDebt', 'receivables', 'payables', 'inventory',
                         'otherNonCurrentAssets', 'contractLiabilities',
                         'fcf', 'capex', 'buyback', 'dividendPaid', 'shares'}
        for f in AMOUNT_FIELDS:
            if f in data:
                data[f] = [(v * 1e6 if v is not None else None) for v in data[f]]

    # 百分比字段统一：westock 返回的是「百分数」（如 43.9 表示 43.9%），
    # 而核心 fin-data.json 与前端 fmtNum('pct') 用的是「小数」（0.439 = 43.9%）。
    # 这里统一 ÷100 转成小数，避免财务图百分比放大 100 倍。
    PCT_FIELDS = {'revenueGrowth', 'grossMargin', 'netMargin', 'roe', 'roa', 'roic',
                  'debtAssetRatio', 'epsGrowth', 'opGrowth', 'operatingMargin',
                  'ebitdaMargin', 'rndPct', 'sgaPct', 'depreciationPct'}
    for f in PCT_FIELDS:
        if f in data:
            data[f] = [(v / 100 if v is not None else None) for v in data[f]]

    # 去掉全空字段
    for f in list(data):
        if not any(v is not None for v in data[f]):
            data.pop(f)
    return {'periods': periods, 'data': data}


def fetch_index(name, idx_code):
    r = subprocess.run([WESTOCK, 'index', 'constituent', idx_code, '--limit', '1000'],
                       capture_output=True, text=True, timeout=60)
    codes = re.findall(r'^\| ((?:sh|sz|hk|us)[A-Za-z0-9.]+) \|', r.stdout, re.M)
    codes = list(dict.fromkeys(codes))
    names = {c: n.strip() for c, n in
             re.findall(r'^\| ((?:sh|sz|hk|us)[A-Za-z0-9.]+) \| ([^|]+) \|', r.stdout, re.M)}
    print(f'[{name}] 成分股 {len(codes)} 只，开始抓取…', flush=True)

    # 断点续跑：若已有分片文件，载入已入库股票
    fn = os.path.join(OUTDIR, f'fin-idx-{name}.json')
    stocks = {}
    if os.path.exists(fn):
        try:
            old = json.load(open(fn))
            stocks = old.get('stocks', {})
            print(f'  续跑：已有 {len(stocks)} 只', flush=True)
        except Exception:
            pass

    total = len(codes)
    for idx, code in enumerate(codes):
        if code in stocks:
            continue
        txt = run_finance([code])
        tables = P.parse_md_tables(txt)
        merged = {'income': {}, 'balance': {}, 'cash': {}}
        for t in tables:
            d = P.table_to_dict(t)
            hdr = t['header']
            if any(k in hdr for k in ('OperatingRevenue', 'OperatingIncome', 'Sales', 'BasicEPS')):
                kind = 'income'
            elif any(k in hdr for k in ('TotalLiability', 'TotalLiabilities', 'TotalAssets')):
                kind = 'balance'
            elif any(k in hdr for k in ('NetOperateCashFlow', 'CFO', 'FCFF', 'FreeCF', 'NetInvestCashFlow')):
                kind = 'cash'
            else:
                kind = 'income'
            for c2, datemap in d.items():
                merged[kind].update(datemap)
        s = build_stock(code, merged['income'], merged['balance'], merged['cash'])
        if s and s['data'].get('revenue') and any(v is not None for v in s['data']['revenue']):
            s['name'] = names.get(code, '')
            stocks[code] = s
        # 每 10 只落盘一次，防中断丢失
        if (idx + 1) % 10 == 0 or idx == total - 1:
            _write(name, idx_code, stocks, names)
        if (idx + 1) % 20 == 0:
            print(f'  [{name}] {idx+1}/{total} … 入库 {len(stocks)}', flush=True)
        time.sleep(1.8)
    _write(name, idx_code, stocks, names)
    return stocks, names


def _write(name, idx_code, stocks, names):
    out = {'generated': time.strftime('%Y-%m-%d'), 'source': 'westock',
           'index': name, 'indexCode': idx_code,
           'constituents': [{'code': c, 'name': names.get(c, '')} for c in names],
           'stocks': stocks}
    fn = os.path.join(OUTDIR, f'fin-idx-{name}.json')
    with open(fn, 'w') as f:
        json.dump(out, f, ensure_ascii=False, separators=(',', ':'))
    return fn


def main():
    only = sys.argv[1] if len(sys.argv) > 1 else None
    os.makedirs(OUTDIR, exist_ok=True)
    for name, idx in INDEXES.items():
        if only and only != name:
            continue
        stocks, names = fetch_index(name, idx)
        fn = _write(name, idx, stocks, names)
        print(f'  -> {fn} ({len(stocks)} 只, {os.path.getsize(fn)//1024}KB)', flush=True)


if __name__ == '__main__':
    main()
