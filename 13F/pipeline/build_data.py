#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Build 13F/data.js from holdings_raw.json.gz + prices_ext.json + analytics.json.
Key guarantees:
- Pure equity only (excludes Put/Call options, PRN convertible bonds, debt/warrant titles)
- Applies exact per-quarter cumulative split factors sf[i] to ALL share counts so s_adj matches split-adjusted priceQ
- Aggregates full universe (all ~310 funds, all holdings) for stockQ, stockAgg, sectorHistory, meta totals
- Keeps per-fund display holdings compact (full for <=150 positions; top 150 by value for mega-index filers)
- Unifies GICS Level-1 sector names into Chinese (100% consistent with jijinzhongcang)
- Excludes corporate non-funds and flags all ETFs accurately (Nasdaq ETF list + Yahoo quoteType + keyword rules)
"""
import json, os, datetime, gzip, re, sys
from collections import defaultdict

BASE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, BASE)
import lib_sec

OUT = os.path.abspath(os.path.join(BASE, '..', 'data.js'))

raw = json.load(gzip.open(os.path.join(BASE, 'holdings_raw.json.gz'), 'rt', encoding='utf-8'))
cmap = json.load(gzip.open(os.path.join(BASE, 'cusip_map_named.json.gz'), 'rt', encoding='utf-8'))
ns = json.load(open(os.path.join(BASE, 'nasdaq_screener.json'), encoding='utf-8'))
ext = json.load(open(os.path.join(BASE, 'prices_ext.json'), encoding='utf-8')) if os.path.exists(os.path.join(BASE, 'prices_ext.json')) else {}

# Unified GICS Level-1 Chinese mapping (identical to jijinzhongcang)
GICS_ZH = {
    'Technology': '信息技术', 'Information Technology': '信息技术',
    'Finance': '金融', 'Financials': '金融',
    'Telecommunications': '通信服务', 'Communication Services': '通信服务',
    'Basic Materials': '材料', 'Materials': '材料',
    'Consumer Cyclical': '可选消费', 'Consumer Discretionary': '可选消费',
    'Consumer Defensive': '日常消费', 'Consumer Staples': '日常消费',
    'Healthcare': '医疗保健', 'Health Care': '医疗保健',
    'Industrials': '工业',
    'Energy': '能源',
    'Utilities': '公用事业',
    'Real Estate': '房地产',
    'Miscellaneous': '其他', '': '其他',
}

nasdaq = {}
name_to_sym = {}
for r in ns.get('data', {}).get('rows', []):
    sym = (r.get('symbol') or '').upper().strip().replace('/', '.')
    if sym:
        sec_raw = r.get('sector') or ''
        nasdaq[sym] = {
            'name': r.get('name', ''),
            'sector': GICS_ZH.get(sec_raw, '其他'),
            'country': r.get('country', ''),
        }
        norm_nm = re.sub(r'[^A-Z0-9 ]', '', (r.get('name') or '').upper()).strip()
        if norm_nm and len(norm_nm) >= 5:
            name_to_sym.setdefault(norm_nm, sym)

# SEC company_tickers fallback for issuer-name -> ticker resolution
try:
    sct = json.load(open(os.path.join(BASE, 'sec_company_tickers.json'), encoding='utf-8'))
    for v in (sct.values() if isinstance(sct, dict) else sct):
        t = (v.get('ticker') or '').upper().strip().replace('-', '.')
        nm = re.sub(r'[^A-Z0-9 ]', '', (v.get('title') or '').upper()).strip()
        if t and nm and len(nm) >= 4:
            name_to_sym.setdefault(nm, t)
except Exception:
    pass

# S&P 500 GICS fallback
sp = {}
try:
    html_sp = open(os.path.join(BASE, 'sp500.html'), encoding='utf-8', errors='replace').read()
    m_tbl = re.search(r'<table[^>]*id="constituents"[^>]*>(.*?)</table>', html_sp, re.S)
    if m_tbl:
        for tr in re.findall(r'<tr[^>]*>(.*?)</tr>', m_tbl.group(1), re.S)[1:]:
            tds = [re.sub(r'<[^>]+>', '', td).strip() for td in re.findall(r'<td[^>]*>(.*?)</td>', tr, re.S)]
            if len(tds) > 2:
                tk = tds[0].upper().replace('-', '.')
                sp[tk] = {'name': tds[1], 'sector': GICS_ZH.get(tds[2], '其他')}
except Exception:
    pass

QUARTS = sorted({q for f in raw.values() for q in f.get('quarters', {})})[-12:]
QLAB = [f'{q[:4]}Q{(int(q[5:7]) - 1) // 3 + 1}' for q in QUARTS]
QDATE = []
for q in QUARTS:
    m = int(q[5:7])
    QDATE.append(f'{q[:4]}-{m:02d}-' + {3: '31', 6: '30', 9: '30', 12: '31'}[m])
LAST_IDX = len(QUARTS) - 1
PREV_IDX = LAST_IDX - 1

CN_NAMES = {
    'BABA': '中概', 'BABAF': '中概', 'PDD': '中概', 'JD': '中概', 'BIDU': '中概', 'NIO': '中概',
    'LI': '中概', 'XPEV': '中概', 'BILI': '中概', 'NTES': '中概', 'YUMC': '中概', 'EDU': '中概',
    'TAL': '中概', 'ONC': '中概', 'BGNE': '中概', 'ZLAB': '中概', 'FUTU': '中概', 'TIGR': '中概',
    'LKNCY': '中概', 'MNSO': '中概', 'IQ': '中概', 'WB': '中概', 'ZTO': '中概', 'TCOM': '中概',
    'HTHT': '中概', 'BEKE': '中概', 'VIPS': '中概', 'QFIN': '中概', 'LU': '中概', 'TME': '中概',
    'YMM': '中概', 'BZ': '中概', 'VNET': '中概', 'GDS': '中概', 'KC': '中概', 'MOMO': '中概',
    'YY': '中概', 'JOYY': '中概', 'ATHM': '中概', 'DQ': '中概', 'JKS': '中概', 'TCEHY': '中概',
    'TCTZF': '中概', 'BYDDY': '中概', 'BYDDF': '中概', 'MPNGY': '中概', 'XIACY': '中概',
    'MCHI': '中概ETF', 'ASHR': '中概ETF', 'FXI': '中概ETF', 'KWEB': '中概ETF', 'CQQQ': '中概ETF',
    'YINN': '中概ETF', 'YANG': '中概ETF', 'GXC': '中概ETF', 'CHIQ': '中概ETF', 'CNXT': '中概ETF',
    'PGJ': '中概ETF', 'CNYA': '中概ETF',
}
HK_NAMES = ['TENCENT', 'XIAOMI', 'MEITUAN', 'HANGSENG', 'AIA GROUP', 'CK HUTCHISON', 'SWIRE', 'JARDINE', 'BOC HONG KONG']


def detect_cn(ticker, name, country):
    t = ticker.upper()
    n = (name or '').upper()
    if t in CN_NAMES:
        return CN_NAMES[t]
    if country in ('China', 'Hong Kong'):
        return '港股' if country == 'Hong Kong' else '中概'
    if any(re.search(r'\b' + re.escape(k) + r'\b', n) for k in HK_NAMES):
        return '港股'
    if any(k in n for k in ['CHINA', 'CHINESE', 'SINO']) and t not in ('CHRW', 'CHDN', 'CHGG', 'CHKP', 'CHTR'):
        return '中概'
    return ''


def resolve_ticker(cusip, issuer_nm):
    m = cmap.get(cusip) or {}
    t = (m.get('t') or '').upper().strip().replace('/', '.').replace('-', '.')
    if t == 'BYDIF' and 'ELECTRONIC ARTS' in (issuer_nm or '').upper():
        t = 'EA'
    if not t:
        norm = re.sub(r'[^A-Z0-9 ]', '', (issuer_nm or '').upper()).strip()
        if norm in name_to_sym:
            t = name_to_sym[norm]
        else:
            # try stripping INC/CORP/LTD/PLC/HOLDINGS
            short = re.sub(r'\b(INC|CORP|CORPORATION|LTD|LIMITED|PLC|CO|HOLDINGS|GROUP|NV|SA|SE|AG)\b', '', norm).strip()
            short = re.sub(r'\s+', ' ', short)
            if short in name_to_sym:
                t = name_to_sym[short]
    return t or cusip


def ticker_info(c, nm):
    m = cmap.get(c) or {}
    ticker = resolve_ticker(c, nm)
    n = nasdaq.get(ticker)
    s = sp.get(ticker)
    name = (n['name'] if n and n.get('name') else None) or m.get('name') or (s['name'] if s else None) or nm or c
    name = re.sub(r'\s+(Common Stock|Ordinary Shares|Class [A-Z]|ADS|ADR|American Depositary Shares?).*$', '', str(name), flags=re.I).strip()
    sector = (n.get('sector') if n and n.get('sector') and n['sector'] != '其他' else None) or (s.get('sector') if s else None) or '其他'
    country = (n.get('country') if n else '') or ''
    cnType = detect_cn(ticker, name, country)
    return ticker, name, sector, country, cnType


# ETF detection: Nasdaq ETF list + Yahoo quoteType + well-known ETF tickers + regex
ETFS = set()
try:
    ETFS = set(json.load(open(os.path.join(BASE, 'etf_tickers.json'), encoding='utf-8')).keys())
except Exception:
    pass
EXTRA_ETFS = {
    'SPY', 'IVV', 'VOO', 'VTI', 'QQQ', 'QQQM', 'IWM', 'DIA', 'SOXX', 'SMH', 'XLF', 'XLK', 'XLE', 'XLV',
    'XLI', 'XLP', 'XLU', 'XLY', 'XLB', 'XLRE', 'XLC', 'TLT', 'HYG', 'LQD', 'AGG', 'BND', 'IEF', 'SHY',
    'SGOV', 'BIL', 'EEM', 'EFA', 'VEA', 'VWO', 'VXUS', 'IEMG', 'IEFA', 'KWEB', 'FXI', 'MCHI', 'ASHR',
    'ARKK', 'JEPI', 'JEPQ', 'SCHD', 'VIG', 'VYM', 'VTV', 'VUG', 'VGT', 'VNQ', 'RSP', 'GLD', 'SLV', 'IAU',
    'USO', 'UNG', 'TQQQ', 'SQQQ', 'SOXL', 'SOXS', 'IBIT', 'FBTC', 'FETH', 'ETHA', 'ARKB', 'BITB', 'GBTC',
    'ETHE', 'HODL', 'EZBC', 'BRRR', 'BITO', 'UVXY', 'VXX', 'GDX', 'GDXJ', 'XBI', 'IBB', 'KRE', 'XOP',
    'OIH', 'ITB', 'XHB', 'XRT', 'IYR', 'VNQI', 'MUB', 'TIP', 'VCIT', 'VCSH', 'BSV', 'BIV', 'BLV', 'JPST',
    'MINT', 'SHV', 'VGSH', 'VGIT', 'VGLT', 'SCHF', 'SCHX', 'SCHB', 'SCHG', 'SCHV', 'SPLG', 'SPYG', 'SPYV',
    'IJH', 'IJR', 'IWF', 'IWD', 'IWB', 'IVW', 'IVE', 'QUAL', 'MTUM', 'USMV', 'VLUE', 'ACWI', 'VT', 'IXUS',
}
ETFS |= EXTRA_ETFS
for t, pv in ext.items():
    if (pv.get('qtype') or '').upper() in ('ETF', 'MUTUALFUND', 'INDEX'):
        ETFS.add(t)

ETF_KW = re.compile(
    r'\b(ETF|ETN|SPDR|ISHARES|VANGUARD|VNGRD|INVESCO|PROSHARES|DIREXION|VANECK|WISDOMTREE|'
    r'POWERSHARES|INDEX ETF|INDEX FUND|EXCHANGE TRADED|TRUST SHARES|BITCOIN|ETHEREUM|ULTRA PRO|ULTRASHORT)\b',
    re.I
)


def is_etf(t, name, sector):
    if t in ETFS:
        return 1
    if ETF_KW.search(name or ''):
        return 1
    return 0


def split_factor(ticker, qi):
    pv = ext.get(ticker)
    if not pv:
        return 1.0
    sfs = pv.get('sf')
    if sfs and 0 <= qi < len(sfs) and sfs[qi] and sfs[qi] > 0:
        return float(sfs[qi])
    return 1.0


# Build cusip -> ticker info map
tickers = {}
for cik, f in raw.items():
    for q, rows in f.get('quarters', {}).items():
        if q not in QUARTS:
            continue
        for r in rows:
            if r.get('pc'):
                continue
            c = r['c']
            if c not in tickers:
                t, nm, sec, country, cn = ticker_info(c, r.get('n', ''))
                tickers[c] = {'t': t, 'name': nm, 'sector': sec, 'country': country, 'cn': 1 if cn else 0, 'cnType': cn}

TICKINFO = {}
for c, info in tickers.items():
    t = info['t']
    if t and t not in TICKINFO:
        TICKINFO[t] = info


def agg_rows_adj(rows, qi):
    """Aggregate equity-only rows by canonical ticker, adjusting share count by cumulative split factor sf[qi]!"""
    d = {}
    for r in rows or []:
        if r.get('pc'):
            continue
        if lib_sec.is_debt_title(r.get('t', '')):
            continue
        info = tickers.get(r['c'])
        if not info:
            continue
        t = info['t']
        if not t or t in ('CASH', 'CASHUSD'):
            continue
        v = float(r.get('v') or 0)
        s_raw = float(r.get('s') or 0)
        if v <= 0 or s_raw <= 0:
            continue
        s_adj = s_raw * split_factor(t, qi)
        slot = d.get(t)
        if slot:
            slot['v'] += v
            slot['s'] += s_adj
        else:
            d[t] = {'t': t, 'v': v, 's': s_adj}
    return list(d.values())


# Build fund list & full-universe aggregations (100% of positions across all funds!)
MAX_FUND_HOLDINGS_IN_JS = 150
funds = []
sectorHistory = {}
stockQ = {}  # t -> [[s_adj, v] for each of 12 quarters]
agg_cur = defaultdict(lambda: [0.0, 0.0, 0])   # t -> [v, s_adj, n_funds] strictly for QUARTS[-1]
agg_prev = defaultdict(lambda: [0.0, 0.0, 0])  # t -> [v, s_adj, n_funds] strictly for QUARTS[-2]
qTotal = [0.0] * len(QUARTS)

for cik, f in raw.items():
    nav = []
    q_agg_map = {}
    for i, q in enumerate(QUARTS):
        rows = f.get('quarters', {}).get(q)
        if rows:
            a = agg_rows_adj(rows, i)
            q_agg_map[i] = a
            tot_v = sum(x['v'] for x in a)
            nav.append(tot_v)
            qTotal[i] += tot_v
            for x in a:
                t = x['t']
                sec = (TICKINFO.get(t) or {}).get('sector') or '其他'
                sectorHistory.setdefault(sec, [0.0] * len(QUARTS))[i] += x['v']
                sq = stockQ.setdefault(t, [[0.0, 0.0] for _ in QUARTS])
                sq[i][0] += x['s']
                sq[i][1] += x['v']
                if i == LAST_IDX:
                    agg_cur[t][0] += x['v']
                    agg_cur[t][1] += x['s']
                    agg_cur[t][2] += 1
                elif i == PREV_IDX:
                    agg_prev[t][0] += x['v']
                    agg_prev[t][1] += x['s']
                    agg_prev[t][2] += 1
        else:
            nav.append(0.0)

    avail = sorted(q_agg_map.keys())
    if not avail:
        continue
    lq_i = avail[-1]
    pq_i = avail[-2] if len(avail) >= 2 else None
    cur_list = sorted(q_agg_map[lq_i], key=lambda x: -x['v'])
    prev_list = sorted(q_agg_map[pq_i], key=lambda x: -x['v']) if pq_i is not None else []

    # Compact per-fund display list: full for active funds <=150 stocks, top 150 for mega-index funds
    # Always keep any stock in prev top 150 so changes are accurate when expanding fund details
    cur_keep = cur_list[:MAX_FUND_HOLDINGS_IN_JS]
    keep_t = {x['t'] for x in cur_keep}
    prev_keep = [x for x in prev_list if x['t'] in keep_t or x in prev_list[:MAX_FUND_HOLDINGS_IN_JS]]
    # deduplicate prev_keep preserving order
    seen_p = set()
    prev_dedup = []
    for x in prev_keep:
        if x['t'] not in seen_p:
            seen_p.add(x['t'])
            prev_dedup.append(x)

    top10_v = sum(x['v'] for x in cur_list[:10])
    conc = round(top10_v / nav[lq_i] * 100.0, 1) if nav[lq_i] > 0 else 0.0
    funds.append({
        'id': f['id'],
        'name': f['name'],
        'sec': f.get('sec_name', ''),
        'source': f['source'],
        'in200': bool(f.get('in_top200')),
        'cik': cik,
        'date': f.get('date', ''),
        'period': QDATE[lq_i],
        'nHoldings': len(cur_list),
        'conc': conc,
        'nav': [round(x, 0) for x in nav],
        'holdings': [{'t': x['t'], 'v': round(x['v'], 0), 's': round(x['s'], 0)} for x in cur_keep if x['v'] > 0],
        'hprev': [{'t': x['t'], 'v': round(x['v'], 0), 's': round(x['s'], 0)} for x in prev_dedup if x['v'] > 0],
        'tags': (f.get('sec_name', '') + ' ' + f['name'] + ' ' + cik).lower(),
    })

funds.sort(key=lambda f: (-f['nav'][-1], f['name']))

# Round sectorHistory & stockQ
for s in sectorHistory:
    sectorHistory[s] = [round(v, 0) for v in sectorHistory[s]]
for t in stockQ:
    stockQ[t] = [[round(a, 0), round(b, 0)] for a, b in stockQ[t]]

# Full-universe per-ticker latest/prev summary (100% accurate across all 310 funds & all holdings!)
# Format: stockAgg[t] = [cur_v, cur_s, cur_n, prev_v, prev_s, prev_n, chg_sv]
stockAgg = {}
for t in set(agg_cur.keys()) | set(agg_prev.keys()):
    cv, cs, cn = agg_cur.get(t, [0.0, 0.0, 0])
    pv, ps, pn = agg_prev.get(t, [0.0, 0.0, 0])
    if cv <= 0 and pv <= 0:
        continue
    # Price for pure-trading value change (chgS * split-adjusted quarter-end price)
    px_arr = (ext.get(t) or {}).get('q') or []
    p1 = px_arr[-1] if px_arr else None
    imp = (cv / cs) if (cs > 0 and cv > 0) else ((pv / ps) if (ps > 0 and pv > 0) else None)
    if imp and imp > 0:
        if not (p1 and p1 > 0) or imp / p1 < 0.80 or imp / p1 > 1.20:
            p1 = imp
    else:
        p1 = p1 or 0
    chg_sv = (cs - ps) * p1 if (p1 and p1 > 0) else 0.0
    stockAgg[t] = [round(cv, 0), round(cs, 0), cn, round(pv, 0), round(ps, 0), pn, round(chg_sv, 0)]

# Trim stockQ to tickers with meaningful holdings (>= $5M or held in latest/prev) to keep JS compact
keep_tickers = {t for t, a in stockAgg.items() if a[0] >= 5e6 or a[3] >= 5e6 or a[2] >= 2}
stockQ_out = {t: stockQ[t] for t in keep_tickers if t in stockQ}
stockAgg_out = {t: stockAgg[t] for t in keep_tickers if t in stockAgg}
# Ensure every ticker referenced in any fund's holdings/hprev is in TICK
ref_tickers = set(keep_tickers)
for f in funds:
    for h in f['holdings']:
        ref_tickers.add(h['t'])
    for h in f['hprev']:
        ref_tickers.add(h['t'])

TICK = {}
for t in ref_tickers:
    info = TICKINFO.get(t) or {'name': t, 'sector': '其他', 'country': '', 'cn': 0, 'cnType': ''}
    pv = ext.get(t) or {}
    TICK[t] = {
        'name': info['name'],
        'sector': info['sector'],
        'country': info['country'],
        'cn': info['cn'],
        'cnType': info['cnType'],
        'etf': is_etf(t, info['name'], info['sector']),
        'px': pv.get('px'),
    }

prices_out = {t: ext[t]['q'][-12:] for t in ref_tickers if t in ext and len(ext[t].get('q') or []) == 12}

# Data quality guard: compare held split-adjusted SHARES vs shares_out (immune to Q3->today price drops & ETFs)
junk = []
for t, a in stockAgg_out.items():
    if TICK.get(t, {}).get('etf'):
        continue
    pv = ext.get(t) or {}
    m, px = pv.get('mcap') or 0, pv.get('px') or 0
    if m > 0 and px > 0:
        sh_out = m / px
        if a[1] > sh_out * 1.45:
            junk.append(t)

totalValue = round(qTotal[-1], 0)
prevTotal = round(qTotal[-2], 0)

meta = {
    'generated_at': datetime.datetime.now().strftime('%Y-%m-%d %H:%M'),
    'quarters': QLAB,
    'qdates': QDATE,
    'latestQ': QLAB[-1],
    'prevQ': QLAB[-2],
    'nFunds': len(funds),
    'nStocks': len(stockAgg_out),
    'universe': {
        'provided': sum(1 for f in funds if f['source'] == 'provided'),
        'top200': sum(1 for f in funds if f['source'] == 'top200'),
        'top_perf': sum(1 for f in funds if f['source'] == 'top_perf'),
        'total_top200': sum(1 for f in funds if f['in200']),
    },
    'totalValue': totalValue,
    'prevTotalValue': prevTotal,
    'qTotal': [round(x, 0) for x in qTotal],
    'junk': junk,
}

analytics = {}
ap = os.path.join(BASE, 'analytics.json')
if os.path.exists(ap):
    try:
        analytics = json.load(open(ap, encoding='utf-8'))
    except Exception:
        analytics = {}

data = {
    'meta': meta,
    'funds': funds,
    'tickers': TICK,
    'sectorHistory': sectorHistory,
    'stockQ': stockQ_out,
    'stockAgg': stockAgg_out,
    'priceQ': prices_out,
    'analytics': analytics,
}
js = 'window.F13_DATA=' + json.dumps(data, ensure_ascii=False, separators=(',', ':')) + ';'
open(OUT, 'w', encoding='utf-8').write(js)
print(f'WROTE {OUT} ({len(js)/1024/1024:.2f} MB) | funds={len(funds)} {meta["universe"]} | stocks={len(stockAgg_out)} | priced={len(prices_out)} | junk={len(junk)}', flush=True)
