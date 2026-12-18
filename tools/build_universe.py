#!/usr/bin/env python3
"""
Build the unified WorkBuddy Master Stock Universe (shared/universe.json):
- A-shares: CSI 300 (000300) + ChiNext (399006) + STAR 50 (000688), deduplicated
- HK: Stock Connect Southbound with 20D ADT > 10M HKD, excluding RMB dual counters (8xxxx/-R) and ETFs
- US: S&P 500 + Nasdaq-100, deduplicated
"""
import io
import json
import os
import re
import concurrent.futures
from datetime import datetime, timezone, timedelta
import requests
import pandas as pd

UA = 'Mozilla/5.0 (compatible; Google-Agent; +https://developers.google.com/crawling/docs/crawlers-fetchers/google-agent)'
HEADERS = {'User-Agent': UA}
HKT = timezone(timedelta(hours=8))

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

def fetch_csi_official(index_code):
    """Fetch official CSI index constituents XLS from oss-ch.csindex.com.cn."""
    url = f'https://oss-ch.csindex.com.cn/static/html/csindex/public/uploads/file/autofile/cons/{index_code}cons.xls'
    try:
        r = requests.get(url, headers=HEADERS, timeout=15)
        if r.status_code == 200 and len(r.content) > 2000:
            df = pd.read_excel(io.BytesIO(r.content), engine='xlrd')
            code_col = [c for c in df.columns if '成份券代码' in str(c) or 'Constituent Code' in str(c)][0]
            name_col = [c for c in df.columns if '成份券名称' in str(c) or 'Constituent Name' in str(c)][0]
            res = {}
            for _, row in df.iterrows():
                c = str(row[code_col]).strip().split('.')[0].zfill(6)
                if re.match(r'^\d{6}$', c):
                    res[c] = str(row[name_col]).strip()
            if len(res) >= 40:
                print(f"[CSI Official {index_code}] Fetched {len(res)} constituents")
                return res
    except Exception as e:
        print(f"[CSI Official {index_code}] err: {e}")
    return fetch_sina_index(index_code)

def fetch_sina_index(index_code, max_pages=10):
    """Fallback: Fetch A-share index constituents from Sina Finance (paginated)."""
    res = {}
    for page in range(1, max_pages + 1):
        url = f'https://vip.stock.finance.sina.com.cn/corp/view/vII_NewestComponent.php?page={page}&indexid={index_code}'
        try:
            r = requests.get(url, headers=HEADERS, timeout=12)
            r.encoding = 'gbk'
            pairs = re.findall(r'<td[^>]*><div[^>]*>(\d{6})</div></td>\s*<td[^>]*><div[^>]*><a[^>]*>([^<]+)</a>', r.text)
            if not pairs:
                break
            added = 0
            for c, nm in pairs:
                if c not in res:
                    res[c] = nm.strip()
                    added += 1
            if added == 0:
                break
        except Exception as e:
            print(f"[Sina {index_code} p{page}] err: {e}")
            break
    print(f"[Sina {index_code}] Fetched {len(res)} constituents")
    return res

def fetch_cnindex_399006():
    """Fetch ChiNext (399006) official constituents from CNIndex JSON API."""
    url = 'https://www.cnindex.com.cn/sample-detail/detail?indexcode=399006&pageNum=1&rows=120'
    try:
        r = requests.get(url, headers=HEADERS, timeout=12)
        rows = (r.json().get('data') or {}).get('rows') or []
        res = {}
        for row in rows:
            c = str(row.get('seccode', '')).strip().zfill(6)
            nm = str(row.get('secname', '')).strip()
            if re.match(r'^\d{6}$', c):
                res[c] = nm
        if len(res) >= 95:
            print(f"[CNIndex 399006] Fetched {len(res)} official constituents")
            return res
    except Exception as e:
        print(f"[CNIndex 399006] err: {e}")
    return fetch_sina_index('399006', max_pages=4)

def fetch_us_indices():
    """Fetch S&P 500 (Wikipedia) and Nasdaq-100 (Nasdaq Official API)."""
    spx = {}
    ndx = {}
    r = requests.get('https://en.wikipedia.org/wiki/List_of_S%26P_500_companies', headers=HEADERS, timeout=15)
    tables = pd.read_html(io.StringIO(r.text))
    df_spx = tables[0]
    for _, row in df_spx.iterrows():
        sym = str(row['Symbol']).strip().upper()
        name = str(row.get('Security', '')).strip()
        sec = str(row.get('GICS Sector', '')).strip()
        sub = str(row.get('GICS Sub-Industry', '')).strip()
        spx[sym] = {'name': name, 'sector': sec, 'sub_industry': sub}
    print(f"[US SPX500] Fetched {len(spx)} from Wikipedia")

    r2 = requests.get('https://api.nasdaq.com/api/quote/list-type/nasdaq100', headers=HEADERS, timeout=15)
    rows = ((r2.json().get('data') or {}).get('data') or {}).get('rows') or []
    for row in rows:
        sym = str(row.get('symbol', '')).strip().upper()
        name = str(row.get('companyName', '')).strip()
        if sym:
            ndx[sym] = {'name': name, 'sector': ''}
    print(f"[US NDX100] Fetched {len(ndx)} from Nasdaq API")
    return spx, ndx

def is_hk_rmb_or_etf(code5, name='', sec_type=''):
    """Return True if HK code is RMB dual counter (8xxxx or -R) or ETF."""
    c = str(code5).zfill(5)
    if sec_type and sec_type.lower() != 'stock':
        return True
    if c.startswith('8'):
        return True
    prefix3 = c[:3]
    if prefix3 in ('028', '030', '031', '034', '072', '073', '075', '090', '091', '094', '098'):
        return True
    nm = (name or '').upper()
    if nm.endswith('-R') or '人民币' in nm or 'RMB' in nm or 'ETF' in nm or '盈富基金' in nm:
        return True
    return False

def fetch_hk_southbound_adt():
    """Get HK Stock Connect Southbound eligible stocks with 20D ADT > 10M HKD (excl RMB counter & ETF)."""
    candidates = {}
    meta_path = os.path.join(REPO, 'hkconnect/data/meta.json')
    if os.path.exists(meta_path):
        with open(meta_path, encoding='utf-8') as f:
            m = json.load(f)
        stocks = m.get('stocks', [])
        if isinstance(stocks, list):
            for v in stocks:
                c5 = str(v.get('c', '')).zfill(5)
                if re.match(r'^\d{5}$', c5):
                    candidates[c5] = {
                        'name': str(v.get('n', '')).strip(),
                        'type': str(v.get('t', 'stock')).strip(),
                        'sector': str(v.get('s', '')).strip(),
                        'industry': str(v.get('i', '')).strip(),
                    }
    print(f"[HK] Loaded {len(candidates)} Southbound securities from hkconnect/data/meta.json")

    filtered = {c: v for c, v in candidates.items() if not is_hk_rmb_or_etf(c, v['name'], v['type'])}
    print(f"[HK] After removing RMB counters & ETFs: {len(filtered)}")

    def get_adt20(c5):
        url = f"https://web.ifzq.gtimg.cn/appstock/app/hkfqkline/get?param=hk{c5},day,,,30,qfq"
        try:
            r = requests.get(url, headers=HEADERS, timeout=8)
            d = r.json().get('data', {}).get(f'hk{c5}', {})
            rows = d.get('qfqday') or d.get('day') or []
            if not rows:
                return c5, 0.0, 0.0
            recent = rows[-20:]
            turnovers = []
            last_close = 0.0
            for row in recent:
                close = float(row[2])
                vol = float(row[5])
                last_close = close
                turnovers.append(vol * close)
            adt = sum(turnovers) / len(turnovers) if turnovers else 0.0
            return c5, adt, last_close
        except Exception:
            return c5, 0.0, 0.0

    results = {}
    with concurrent.futures.ThreadPoolExecutor(max_workers=24) as ex:
        for c5, adt, last_c in ex.map(get_adt20, filtered.keys()):
            results[c5] = (adt, last_c)

    qualified = []
    for c5, info in sorted(filtered.items()):
        adt, last_c = results.get(c5, (0.0, 0.0))
        if adt >= 10_000_000:
            qualified.append({
                'code': c5,
                'market': 'HK',
                'yf_symbol': f"{int(c5):04d}.HK",
                'name': info['name'],
                'sector': info['sector'],
                'industry': info['industry'],
                'adt20_hkd': round(adt, 0),
                'last_close': last_c,
                'indices': ['HKConnect_ADT10M'],
            })
    qualified.sort(key=lambda x: -x['adt20_hkd'])
    print(f"[HK] Qualified Southbound ADT > 10M HKD (excl RMB & ETF): {len(qualified)}")
    return qualified

def main():
    csi300 = fetch_csi_official('000300')
    chinext = fetch_cnindex_399006()
    star50 = fetch_csi_official('000688')

    a_codes = sorted(set(csi300.keys()) | set(chinext.keys()) | set(star50.keys()))
    print(f"[A] CSI300={len(csi300)}, ChiNext={len(chinext)}, STAR50={len(star50)} -> Union={len(a_codes)}")

    sec_map = {}
    fs_path = os.path.join(REPO, 'fraud/stock_sector.json')
    if os.path.exists(fs_path):
        with open(fs_path, encoding='utf-8') as f:
            fs = json.load(f)
        if isinstance(fs, dict):
            for k, v in fs.items():
                sec_map[k] = v.get('sector', '') if isinstance(v, dict) else str(v)

    a_list = []
    for c in a_codes:
        nm = csi300.get(c) or chinext.get(c) or star50.get(c) or ''
        idxs = []
        if c in csi300: idxs.append('CSI300')
        if c in chinext: idxs.append('ChiNext')
        if c in star50: idxs.append('STAR50')
        exch = 'SH' if c.startswith(('6', '9')) else 'SZ'
        yf_sym = f"{c}.SS" if exch == 'SH' else f"{c}.SZ"
        a_list.append({
            'code': f"{c}.{exch}",
            'raw_code': c,
            'market': 'A',
            'yf_symbol': yf_sym,
            'name': nm,
            'sector': sec_map.get(c, sec_map.get(f"{c}.{exch}", '')),
            'indices': idxs,
        })

    spx, ndx = fetch_us_indices()
    us_syms = sorted(set(spx.keys()) | set(ndx.keys()))
    print(f"[US] SPX500={len(spx)}, NDX100={len(ndx)} -> Union={len(us_syms)}")
    us_list = []
    for sym in us_syms:
        idxs = []
        if sym in spx: idxs.append('SPX500')
        if sym in ndx: idxs.append('NDX100')
        info = spx.get(sym) or ndx.get(sym) or {}
        yf_sym = sym.replace('.', '-')
        us_list.append({
            'code': sym,
            'market': 'US',
            'yf_symbol': yf_sym,
            'name': info.get('name', sym),
            'sector': info.get('sector', ''),
            'sub_industry': info.get('sub_industry', ''),
            'indices': idxs,
        })

    hk_list = fetch_hk_southbound_adt()

    now_str = datetime.now(HKT).strftime('%Y-%m-%d %H:%M')
    out = {
        'schema_version': '1.0.0',
        'generated_at': now_str,
        'definition': 'A股(沪深300+创业板指+科创50去重) / 港股(港股通日均成交额>1000万港币,扣除人民币柜台及ETF) / 美股(SPX500+NDX100去重)',
        'counts': {
            'a_csi300': len(csi300),
            'a_chinext': len(chinext),
            'a_star50': len(star50),
            'a_total': len(a_list),
            'hk_total': len(hk_list),
            'us_spx500': len(spx),
            'us_ndx100': len(ndx),
            'us_total': len(us_list),
            'grand_total': len(a_list) + len(hk_list) + len(us_list),
        },
        'a': a_list,
        'hk': hk_list,
        'us': us_list,
    }
    out_path = os.path.join(REPO, 'shared/universe.json')
    with open(out_path, 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, separators=(',', ':'))
    print(f"\nSaved {out_path} ({os.path.getsize(out_path)/1024:.1f} KB)")
    print("Counts:", json.dumps(out['counts'], ensure_ascii=False, indent=2))

if __name__ == '__main__':
    main()
