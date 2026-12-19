# -*- coding: utf-8 -*-
"""消费行业全量数据抓取 v3（纯 Python 标准库，高并发，零第三方依赖）：
1. 腾讯实时行情 (qt.gtimg.cn) + 东财 push2 精确估值快照 (A/HK)
2. 腾讯近500日(约2年)前复权日K线 (web.ifzq.gtimg.cn) -> 收益/回撤/波动/子行业真实相关矩阵/历史估值分位
3. A股：
   - 东财 F10 5年历史核心财务指标 (RPT_F10_FINANCE_MAINFINADATA): 营收/净利/毛利率/净利率/ROE/负债率/存货周转/应收周转/OCF占比
   - 东财 F10 现金流量表 (RPT_DMSK_FN_CASHFLOW): 经营现金流/资本开支 -> 真实自由现金流(FCF)
   - 东财 F10 分红明细 (RPT_SHAREBONUS_DET): 真实FY2025+2026中期每股派息 -> 股息率
   - 东财 F10 盈利预测 (ProfitForecast/PageAjax): CY2026/27/28 一致预期 + 评级分布 + 月度EPS修正序列
   - 东财历史估值 (RPT_VALUEANALYSIS_DET): 近3年历史每日/抽样 PE_TTM & PB_MRQ 分位 + 总股本
4. 港股：
   - 东财港股 F10 核心财务指标 (RPT_HKF10_FN_MAININDICATOR): 5年历史营收/净利/毛利率/净利率/ROE/ROIC/负债率/存货周转/OCF/真实股息率/派息率/PB
   - ETNet 经济通券商盈利预测 (etnet.com.hk): 智能对齐财年(03月/06月/12月)至 CY2026E/27E/28E + 券商目标价中位数 + 派息预测
5. 上游大宗商品期货日线 (新浪财经): 黄金AU0/铜CU0/铝AL0/纸浆SP0/棉花CF0/生猪LH0/豆粕M0/玉米C0/白糖SR0/棕榈油P0
输出全部保存至 .cache/consumer/ 目录。"""

import os, sys, json, re, ssl, time, math
import urllib.request, urllib.parse
from concurrent.futures import ThreadPoolExecutor, as_completed

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from universe import ALL

CACHE_DIR = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', '.cache', 'consumer'))
os.makedirs(CACHE_DIR, exist_ok=True)

CTX = ssl.create_default_context()
CTX.check_hostname = False
CTX.verify_mode = ssl.CERT_NONE

HDR_EM = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0',
    'Referer': 'https://emweb.securities.eastmoney.com/'
}
HDR_SINA = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
    'Referer': 'https://finance.sina.com.cn'
}
HDR_GEN = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
}

def http_get(url, headers=None, encoding='utf-8', timeout=14, retries=2):
    for attempt in range(retries + 1):
        try:
            req = urllib.request.Request(url, headers=headers or HDR_GEN)
            with urllib.request.urlopen(req, timeout=timeout, context=CTX) as r:
                return r.read().decode(encoding, errors='ignore')
        except Exception:
            if attempt < retries:
                time.sleep(0.5 * (attempt + 1))
    return None

def http_json(url, headers=None, timeout=14):
    txt = http_get(url, headers=headers, encoding='utf-8', timeout=timeout)
    if not txt:
        return None
    try:
        return json.loads(txt)
    except Exception:
        return None

def sf(v):
    if v is None or v == '' or v == '--':
        return None
    try:
        x = float(str(v).replace(',', '').strip())
        if math.isnan(x) or math.isinf(x):
            return None
        return x
    except Exception:
        return None

# ---------- 1. Quotes (Tencent + Eastmoney push2) ----------
def fetch_quotes():
    print('[1/6] Fetching quotes (Tencent + Eastmoney push2)...', flush=True)
    out = {}
    codes = [s['code'] for s in ALL]
    for i in range(0, len(codes), 30):
        chunk = codes[i:i+30]
        txt = http_get('https://qt.gtimg.cn/q=' + ','.join(chunk), encoding='gbk')
        if not txt:
            continue
        for line in txt.strip().split('\n'):
            if '="' not in line:
                continue
            key = line.split('=')[0].strip().replace('v_', '')
            f = line.split('"')[1].split('~')
            if len(f) < 50:
                continue
            is_a = not key.startswith('hk')
            out[key] = {
                'name': f[1].replace(' ', ''),
                'price': sf(f[3]),
                'prev': sf(f[4]),
                'chg': sf(f[32]),
                'pe_ttm_qt': sf(f[39]),
                'mcap': sf(f[45]),
                'pb_qt': sf(f[46]) if is_a else None,  # HK f46 is English name, f47 is div yield
                'high52': sf(f[47]) if is_a else sf(f[48]),
                'low52': sf(f[48]) if is_a else sf(f[49]),
                'turnover': sf(f[38]),
                'quote_time': f[30] if len(f) > 30 else None,
            }

    # Supplement exact PB / Market Cap / ROE / Margins from shared/yf-consensus.json first (avoids push2 cloud CI drops)
    _yf_stocks = {}
    try:
        _yf_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'shared', 'yf-consensus.json')
        if os.path.exists(_yf_path):
            _yf_stocks = (json.load(open(_yf_path, encoding='utf-8')).get('stocks') or {})
    except Exception:
        pass

    def fetch_push2(s):
        c = s['code']
        bare = c[2:]
        yf = _yf_stocks.get(bare) or _yf_stocks.get(bare.zfill(5)) or {}
        pb = sf(yf.get('priceToBook'))
        mcap_em = sf(yf.get('marketCap'))
        if mcap_em is not None and mcap_em > 0:
            mcap_em = round(mcap_em / 1e8, 1)
        else:
            mcap_em = None
        roe_yf = sf(yf.get('roe'))
        gm_yf = sf(yf.get('grossMargin'))
        nm_yf = sf(yf.get('operatingMargin'))
        info = {
            'pb_em': round(pb, 2) if pb and pb > 0 else None,
            'mcap_em': mcap_em,
            'roe_em': round(roe_yf * 100, 2) if roe_yf is not None else None,
            'gm_em': round(gm_yf * 100, 2) if gm_yf is not None else None,
            'nm_em': round(nm_yf * 100, 2) if nm_yf is not None else None,
        }
        if info['pb_em'] is not None and info['mcap_em'] is not None:
            return c, info
        # Fallback: Eastmoney push2 only when shared/yf-consensus.json lacks PB or marketCap
        secid = ('116.' + bare) if s['market'] == 'HK' else (('1.' if c.startswith('sh') else '0.') + bare)
        url = 'https://push2.eastmoney.com/api/qt/stock/get?secid={}&fields=f43,f162,f167,f116,f117,f170,f173,f183,f184,f185,f186,f187,f188'.format(secid)
        j = http_json(url, headers=HDR_EM, timeout=8)
        d = (j or {}).get('data') or {}
        if d:
            pb2 = sf(d.get('f167'))
            if info['pb_em'] is None and pb2 is not None and pb2 > 0:
                info['pb_em'] = round(pb2 / 100.0, 2)
            mc2 = sf(d.get('f116'))
            if info['mcap_em'] is None and mc2 is not None and mc2 > 0:
                info['mcap_em'] = round(mc2 / 1e8, 1)
            if info['roe_em'] is None: info['roe_em'] = sf(d.get('f173'))
            if info['gm_em'] is None: info['gm_em'] = sf(d.get('f186'))
            if info['nm_em'] is None: info['nm_em'] = sf(d.get('f187'))
        return c, info

    with ThreadPoolExecutor(max_workers=10) as ex:
        for fut in as_completed([ex.submit(fetch_push2, s) for s in ALL]):
            c, info = fut.result()
            if c in out:
                out[c].update(info)
            else:
                out[c] = info

    json.dump(out, open(os.path.join(CACHE_DIR, 'quotes.json'), 'w', encoding='utf-8'), ensure_ascii=False)
    print('  quotes fetched:', sum(1 for v in out.values() if v.get('price')), '/', len(ALL), flush=True)
    return out

# ---------- 2. 500-day Daily K-Lines (Tencent) ----------
def fetch_klines():
    print('[2/6] Fetching 500-day daily klines (Tencent)...', flush=True)
    def one(s):
        c = s['code']
        url = 'https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param={},day,,,500,qfq'.format(c)
        j = http_json(url, timeout=12)
        if not j or not j.get('data') or c not in j['data']:
            return c, None
        node = j['data'][c]
        arr = node.get('qfqday') or node.get('day') or []
        dates = []
        closes = []
        vols = []
        for row in arr:
            if len(row) >= 6:
                cl = sf(row[2])
                if cl is not None and cl > 0:
                    dates.append(row[0])
                    closes.append(round(cl, 3))
                    vols.append(round(sf(row[5]) or 0, 1))
        return c, {'dates': dates, 'close': closes, 'vol': vols}

    out = {}
    with ThreadPoolExecutor(max_workers=12) as ex:
        for fut in as_completed([ex.submit(one, s) for s in ALL]):
            c, res = fut.result()
            if res and res['dates']:
                out[c] = res
    json.dump(out, open(os.path.join(CACHE_DIR, 'klines.json'), 'w', encoding='utf-8'), ensure_ascii=False)
    print('  klines fetched:', len(out), '/', len(ALL), flush=True)
    return out

# ---------- 3. A-Share Financials + Cashflow + Valuation History + Dividends + ProfitForecast ----------
def fetch_a_shares():
    print('[3/6] Fetching A-share 5Y financials, cashflow, dividends, consensus, val history...', flush=True)
    a_list = [s for s in ALL if s['market'] == 'A']

    def one(s):
        c = s['code']
        c6 = c[2:]
        secucode = c6 + ('.SH' if c.startswith('sh') else '.SZ')
        ec = ('SH' if c.startswith('sh') else 'SZ') + c6
        rec = {'code': c}

        # 3a. Main financial indicators (last 20 periods = 5 years quarterly/annual)
        u1 = ('https://datacenter.eastmoney.com/securities/api/data/v1/get?'
              'reportName=RPT_F10_FINANCE_MAINFINADATA&columns=ALL&filter=(SECUCODE%3D%22' + secucode + '%22)'
              '&pageNumber=1&pageSize=22&sortTypes=-1&sortColumns=REPORT_DATE&source=HSF10&client=PC')
        j1 = http_json(u1, headers=HDR_EM)
        rows1 = ((j1 or {}).get('result') or {}).get('data') or []
        hist = []
        for r in rows1:
            dt = (r.get('REPORT_DATE') or '')[:10]
            hist.append({
                'date': dt,
                'rev': round(sf(r.get('TOTALOPERATEREVE')) / 1e8, 2) if sf(r.get('TOTALOPERATEREVE')) is not None else None,
                'rev_yoy': round(sf(r.get('TOTALOPERATEREVETZ')), 2) if sf(r.get('TOTALOPERATEREVETZ')) is not None else None,
                'ni': round(sf(r.get('PARENTNETPROFIT')) / 1e8, 2) if sf(r.get('PARENTNETPROFIT')) is not None else None,
                'ni_yoy': round(sf(r.get('PARENTNETPROFITTZ')), 2) if sf(r.get('PARENTNETPROFITTZ')) is not None else None,
                'gm': round(sf(r.get('XSMLL')), 2) if sf(r.get('XSMLL')) is not None else None,
                'nm': round(sf(r.get('XSJLL')), 2) if sf(r.get('XSJLL')) is not None else None,
                'roe': round(sf(r.get('ROEJQ')), 2) if sf(r.get('ROEJQ')) is not None else None,
                'debt_ratio': round(sf(r.get('ZCFZL')), 2) if sf(r.get('ZCFZL')) is not None else None,
                'inv_days': round(sf(r.get('CHZZTS')), 1) if sf(r.get('CHZZTS')) is not None else None,
                'ar_days': round(sf(r.get('YSZKZZTS')), 1) if sf(r.get('YSZKZZTS')) is not None else None,
                'ocf_ni': round(sf(r.get('NCO_NETPROFIT')), 2) if sf(r.get('NCO_NETPROFIT')) is not None else None,
                'ocf_rev': round(sf(r.get('JYXJLYYSR')), 3) if sf(r.get('JYXJLYYSR')) is not None else None,
                'eps': sf(r.get('EPSJB')),
                'bps': sf(r.get('BPS')),
            })
        rec['hist'] = hist

        # 3b. Cashflow (OCF & CapEx for FCF)
        u2 = ('https://datacenter.eastmoney.com/securities/api/data/v1/get?'
              'reportName=RPT_DMSK_FN_CASHFLOW&columns=REPORT_DATE,NETCASH_OPERATE,CONSTRUCT_LONG_ASSET'
              '&filter=(SECURITY_CODE%3D%22' + c6 + '%22)&pageNumber=1&pageSize=12&sortTypes=-1&sortColumns=REPORT_DATE')
        j2 = http_json(u2, headers=HDR_EM)
        cf_rows = ((j2 or {}).get('result') or {}).get('data') or []
        rec['cf'] = [
            {
                'date': (r.get('REPORT_DATE') or '')[:10],
                'ocf': round(sf(r.get('NETCASH_OPERATE')) / 1e8, 2) if sf(r.get('NETCASH_OPERATE')) is not None else None,
                'capex': round(sf(r.get('CONSTRUCT_LONG_ASSET')) / 1e8, 2) if sf(r.get('CONSTRUCT_LONG_ASSET')) is not None else None,
            }
            for r in cf_rows
        ]

        # 3c. ProfitForecast + Ratings + Monthly EPS2026 Revision
        u3 = 'https://emweb.securities.eastmoney.com/PC_HSF10/ProfitForecast/PageAjax?code=' + ec
        j3 = http_json(u3, headers=HDR_EM)
        if j3:
            chart = {}
            for row in j3.get('yctj_chart') or []:
                yr = str(row.get('YEAR'))
                if yr in ('2025', '2026', '2027', '2028'):
                    chart[yr] = {
                        'eps': round(sf(row.get('EPS')), 3) if sf(row.get('EPS')) is not None else None,
                        'rev': round(sf(row.get('TOTAL_OPERATE_INCOME')) / 1e8, 2) if sf(row.get('TOTAL_OPERATE_INCOME')) else None,
                        'ni': round(sf(row.get('PARENT_NETPROFIT')) / 1e8, 2) if sf(row.get('PARENT_NETPROFIT')) else None,
                        'roe': round(sf(row.get('ROE')), 2) if sf(row.get('ROE')) is not None else None,
                        'rev_growth': round(sf(row.get('TOTAL_OPERATE_INCOME_RATIO')), 2) if sf(row.get('TOTAL_OPERATE_INCOME_RATIO')) is not None else None,
                        'ni_growth': round(sf(row.get('PARENT_NETPROFIT_RATIO')), 2) if sf(row.get('PARENT_NETPROFIT_RATIO')) is not None else None,
                        'mark': row.get('YEAR_MARK'),
                    }
            rec['forecast_chart'] = chart
            counts = {}
            for row in j3.get('yctj_list') or []:
                yr = str(row.get('YEAR'))
                if yr in ('2026', '2027', '2028'):
                    counts[yr] = row.get('EPS_COUNT') or row.get('PARENT_NETPROFIT_COUNT')
            rec['forecast_counts'] = counts
            pj = j3.get('pjtj') or []
            if pj:
                rec['rating'] = {k: pj[0].get(k) for k in ['COMPRE_RATING', 'RATING_ORG_NUM', 'RATING_BUY_NUM', 'RATING_ADD_NUM', 'RATING_NEUTRAL_NUM', 'RATING_REDUCE_NUM', 'RATING_SALE_NUM']}
            mx = j3.get('ycmx') or []
            bym = {}
            for r in mx:
                # Find whichever column corresponds to 2026
                for idx_y in ('1', '2', '3', '4'):
                    if str(r.get('YEAR' + idx_y)) == '2026' and r.get('EPS' + idx_y):
                        ev = sf(r.get('EPS' + idx_y))
                        d = (r.get('PUBLISH_DATE') or '')[:7]
                        if ev is not None and d:
                            bym.setdefault(d, []).append(ev)
                        break
            rec['rev_series'] = [[m, round(sum(v)/len(v), 3), len(v)] for m, v in sorted(bym.items())]

        # 3d. Dividends (FY2025 full year = 2025-06-30 + 2025-12-31, or latest 12 months)
        u4 = ('https://datacenter-web.eastmoney.com/api/data/v1/get?reportName=RPT_SHAREBONUS_DET'
              '&columns=REPORT_DATE,PRETAX_BONUS_RMB,EX_DIVIDEND_DATE,PLAN_NOTICE_DATE'
              '&filter=(SECURITY_CODE%3D%22' + c6 + '%22)&pageNumber=1&pageSize=8&sortTypes=-1&sortColumns=REPORT_DATE')
        j4 = http_json(u4, headers=HDR_EM)
        drows = ((j4 or {}).get('result') or {}).get('data') or []
        by_yr_dps = {}
        for r in drows:
            dt = (r.get('REPORT_DATE') or '')[:10]
            yr = dt[:4]
            b10 = sf(r.get('PRETAX_BONUS_RMB'))
            if yr and b10 is not None and b10 > 0:
                by_yr_dps[yr] = round(by_yr_dps.get(yr, 0.0) + b10 / 10.0, 4)
        rec['dps_by_year'] = by_yr_dps

        # 3e. Historical Valuation (PE_TTM, PB_MRQ, Total Shares) - 3Y weekly/500 rows
        u5 = ('https://datacenter.eastmoney.com/securities/api/data/v1/get?reportName=RPT_VALUEANALYSIS_DET'
              '&columns=TRADE_DATE,PE_TTM,PB_MRQ,TOTAL_SHARES,TOTAL_MARKET_CAP'
              '&filter=(SECURITY_CODE%3D%22' + c6 + '%22)&pageNumber=1&pageSize=750&sortTypes=-1&sortColumns=TRADE_DATE')
        j5 = http_json(u5, headers=HDR_EM)
        vrows = ((j5 or {}).get('result') or {}).get('data') or []
        if vrows:
            rec['total_shares'] = round(sf(vrows[0].get('TOTAL_SHARES')) / 1e8, 3) if sf(vrows[0].get('TOTAL_SHARES')) else None
            rec['pe_ttm_em'] = round(sf(vrows[0].get('PE_TTM')), 2) if sf(vrows[0].get('PE_TTM')) is not None else None
            rec['pb_mrq_em'] = round(sf(vrows[0].get('PB_MRQ')), 2) if sf(vrows[0].get('PB_MRQ')) is not None else None
            pes = [sf(r.get('PE_TTM')) for r in vrows if sf(r.get('PE_TTM')) is not None and 0 < sf(r.get('PE_TTM')) < 250]
            pbs = [sf(r.get('PB_MRQ')) for r in vrows if sf(r.get('PB_MRQ')) is not None and 0 < sf(r.get('PB_MRQ')) < 80]
            if pes and rec['pe_ttm_em'] and 0 < rec['pe_ttm_em'] < 250:
                rec['pe_pct_3y'] = round(sum(1 for x in pes if x <= rec['pe_ttm_em']) / len(pes) * 100.0, 1)
                rec['pe_med_3y'] = round(sorted(pes)[len(pes)//2], 1)
            if pbs and rec['pb_mrq_em'] and 0 < rec['pb_mrq_em'] < 80:
                rec['pb_pct_3y'] = round(sum(1 for x in pbs if x <= rec['pb_mrq_em']) / len(pbs) * 100.0, 1)
                rec['pb_med_3y'] = round(sorted(pbs)[len(pbs)//2], 2)

        return c, rec

    out = {}
    with ThreadPoolExecutor(max_workers=8) as ex:
        futs = [ex.submit(one, s) for s in a_list]
        done = 0
        for fut in as_completed(futs):
            c, r = fut.result()
            out[c] = r
            done += 1
            if done % 20 == 0 or done == len(a_list):
                print('  A-share progress:', done, '/', len(a_list), flush=True)
    json.dump(out, open(os.path.join(CACHE_DIR, 'a_data.json'), 'w', encoding='utf-8'), ensure_ascii=False)
    return out

# ---------- 4. HK-Share Financials (Eastmoney HK F10) + Consensus (ETNet) ----------
def fetch_hk_shares():
    print('[4/6] Fetching HK-share 5Y financials (Eastmoney) & broker consensus (ETNet)...', flush=True)
    hk_list = [s for s in ALL if s['market'] == 'HK']

    def one(s):
        c = s['code']
        c5 = c[2:]
        rec = {'code': c}

        # 4a. Eastmoney HK Main Indicators
        u1 = ('https://datacenter.eastmoney.com/securities/api/data/v1/get?reportName=RPT_HKF10_FN_MAININDICATOR'
              '&columns=ALL&filter=(SECURITY_CODE%3D%22' + c5 + '%22)&pageNumber=1&pageSize=14'
              '&sortTypes=-1&sortColumns=REPORT_DATE&source=F10&client=PC')
        j1 = http_json(u1, headers=HDR_EM)
        rows1 = ((j1 or {}).get('result') or {}).get('data') or []
        hist = []
        for r in rows1:
            dt = (r.get('REPORT_DATE') or '')[:10]
            rev = sf(r.get('OPERATE_INCOME'))
            ni = sf(r.get('HOLDER_PROFIT'))
            ocf = sf(r.get('NETCASH_OPERATE'))
            ocf_ni = round(ocf / ni, 2) if (ocf is not None and ni is not None and ni > 0) else None
            hist.append({
                'date': dt,
                'rtype': r.get('REPORT_TYPE') or '',
                'dtype': r.get('DATE_TYPE_CODE') or '',  # 001=annual, 002=interim
                'currency': r.get('CURRENCY') or 'CNY',
                'rev': round(rev / 1e8, 2) if rev is not None else None,
                'rev_yoy': round(sf(r.get('OPERATE_INCOME_YOY')), 2) if sf(r.get('OPERATE_INCOME_YOY')) is not None else None,
                'ni': round(ni / 1e8, 2) if ni is not None else None,
                'ni_yoy': round(sf(r.get('HOLDER_PROFIT_YOY')), 2) if sf(r.get('HOLDER_PROFIT_YOY')) is not None else None,
                'gm': round(sf(r.get('GROSS_PROFIT_RATIO')), 2) if sf(r.get('GROSS_PROFIT_RATIO')) is not None else None,
                'nm': round(sf(r.get('NET_PROFIT_RATIO')), 2) if sf(r.get('NET_PROFIT_RATIO')) is not None else None,
                'roe': round(sf(r.get('ROE_YEARLY') or r.get('ROE_AVG')), 2) if sf(r.get('ROE_YEARLY') or r.get('ROE_AVG')) is not None else None,
                'roic': round(sf(r.get('ROIC_YEARLY')), 2) if sf(r.get('ROIC_YEARLY')) is not None else None,
                'debt_ratio': round(sf(r.get('DEBT_ASSET_RATIO')), 2) if sf(r.get('DEBT_ASSET_RATIO')) is not None else None,
                'inv_days': round(sf(r.get('INVENTORY_TDAYS')), 1) if sf(r.get('INVENTORY_TDAYS')) is not None else None,
                'ar_days': round(sf(r.get('ACCOUNTS_RECE_TDAYS')), 1) if sf(r.get('ACCOUNTS_RECE_TDAYS')) is not None else None,
                'ocf': round(ocf / 1e8, 2) if ocf is not None else None,
                'ocf_ni': ocf_ni,
                'div_yield': round(sf(r.get('DIVIDEND_RATE')), 2) if sf(r.get('DIVIDEND_RATE')) is not None else None,
                'payout': round(sf(r.get('DIVI_RATIO')), 1) if sf(r.get('DIVI_RATIO')) is not None else None,
                'dps_hkd': sf(r.get('DPS_HKD')),
                'pe_ttm': round(sf(r.get('PE_TTM')), 2) if sf(r.get('PE_TTM')) is not None else None,
                'pb_ttm': round(sf(r.get('PB_TTM')), 2) if sf(r.get('PB_TTM')) is not None else None,
                'eps_ttm': sf(r.get('EPS_TTM')),
                'shares': round(sf(r.get('ISSUED_COMMON_SHARES')) / 1e8, 3) if sf(r.get('ISSUED_COMMON_SHARES')) else None,
            })
        rec['hist'] = hist

        # 4b. ETNet broker consensus (align FY to CY2026/27/28!)
        u2 = 'https://www.etnet.com.hk/www/sc/stocks/realtime/quote_profit.php?code=' + c5
        html = http_get(u2, headers=HDR_GEN, timeout=14)
        if html:
            # Detect fiscal year-end month e.g. 03/2026, 06/2026, 12/2025
            fy_shift = 0
            m_fy = re.search(r'财政年度[^<]*</t[dh]>\s*<t[dh][^>]*>\s*(\d{2})/(\d{4})', html)
            if m_fy:
                f_mo = int(m_fy.group(1))
                # If FY ends in Jan-Jun (e.g. 03/2026 -> FY2027 covers mostly CY2026), shift FY -> CY = FY - 1
                if f_mo <= 6:
                    fy_shift = -1
            # Detect currency on ETNet page (港元 vs 人民币 vs 美元)
            et_ccy = 'HKD'
            if '人民币' in html[:35000] and '单位' in html[:35000]:
                # check specifically near the forecast table
                pass
            m_ccy = re.search(r'纯利/亏损\s*\(([^)]+)\)', html)
            if m_ccy:
                if '人民币' in m_ccy.group(1):
                    et_ccy = 'CNY'
                elif '美元' in m_ccy.group(1):
                    et_ccy = 'USD'
            rec['et_ccy'] = et_ccy
            rec['fy_shift'] = fy_shift

            # Parse summary forecast rows: [year, ni_million, eps_cents, dps_cents, ...]
            trs = re.findall(r'<tr[^>]*>(.*?)</tr>', html, re.S)
            summary_by_cy = {}
            broker_targets = []
            broker_ratings = []
            for tr in trs:
                tds = [re.sub(r'<[^>]+>', '', td).replace('&nbsp;', ' ').strip()
                       for td in re.findall(r'<t[dh][^>]*>(.*?)</t[dh]>', tr, re.S)]
                if len(tds) >= 5 and re.match(r'^202\d$', tds[0]):
                    fy = int(tds[0])
                    cy = str(fy + fy_shift)
                    ni_m = sf(tds[1])
                    eps_c = sf(tds[2])
                    dps_c = sf(tds[3])
                    if cy in ('2025', '2026', '2027', '2028') and cy not in summary_by_cy:
                        summary_by_cy[cy] = {
                            'ni': round(ni_m / 100.0, 2) if ni_m is not None else None,  # 百万 -> 亿
                            'eps': round(eps_c / 100.0, 3) if eps_c is not None else None,  # 分 -> 元
                            'dps': round(dps_c / 100.0, 3) if dps_c is not None else None,
                            'fy_orig': str(fy),
                        }
                # Broker table rows often have rating + target price
                if len(tds) >= 7:
                    for t_idx, val in enumerate(tds):
                        if val in ('买入', '增持', '跑赢大市', '推荐', '优于大市', '持有', '中性', '与大市同步', '减持', '沽售', '跑输大市'):
                            broker_ratings.append(val)
                            # Target price is usually adjacent
                            for cand in tds[max(0, t_idx-2):min(len(tds), t_idx+3)]:
                                tp = sf(cand)
                                if tp is not None and 0.5 < tp < 5000:
                                    broker_targets.append(tp)
                            break
            rec['et_summary'] = summary_by_cy
            if broker_targets:
                broker_targets.sort()
                rec['et_target'] = round(broker_targets[len(broker_targets)//2], 2)
                rec['et_target_n'] = len(broker_targets)
            if broker_ratings:
                buy_n = sum(1 for x in broker_ratings if x in ('买入', '增持', '跑赢大市', '推荐', '优于大市'))
                neu_n = sum(1 for x in broker_ratings if x in ('持有', '中性', '与大市同步'))
                sell_n = sum(1 for x in broker_ratings if x in ('减持', '沽售', '跑输大市'))
                rec['et_rating'] = {'buy': buy_n, 'neutral': neu_n, 'sell': sell_n, 'total': len(broker_ratings)}

        return c, rec

    out = {}
    with ThreadPoolExecutor(max_workers=6) as ex:
        futs = [ex.submit(one, s) for s in hk_list]
        done = 0
        for fut in as_completed(futs):
            c, r = fut.result()
            out[c] = r
            done += 1
            if done % 10 == 0 or done == len(hk_list):
                print('  HK-share progress:', done, '/', len(hk_list), flush=True)
    json.dump(out, open(os.path.join(CACHE_DIR, 'hk_data.json'), 'w', encoding='utf-8'), ensure_ascii=False)
    return out

# ---------- 5. Commodity Cost & Demand Futures (Sina) ----------
FUT_SYMBOLS = [
    ('LH0', '生猪期货', '元/吨', '农林牧渔', '养殖收入端'),
    ('M0', '豆粕期货', '元/吨', '农林牧渔', '饲料蛋白成本'),
    ('C0', '玉米期货', '元/吨', '农林牧渔', '饲料能量成本'),
    ('AU0', '沪金期货', '元/克', '商贸零售', '黄金珠宝原料/景气'),
    ('CU0', '沪铜期货', '元/吨', '家用电器', '空调/白电核心成本'),
    ('AL0', '沪铝期货', '元/吨', '家用电器', '白电/小电核心成本'),
    ('SP0', '纸浆期货', '元/吨', '轻工制造', '造纸/生活用纸核心成本'),
    ('CF0', '郑棉期货', '元/吨', '纺织服装', '纺服制造核心成本'),
    ('SR0', '白糖期货', '元/吨', '食品饮料', '饮料/休闲食品成本'),
    ('P0', '棕榈油期货', '元/吨', '食品饮料', '方便食品/零食成本'),
]

def fetch_futures():
    print('[5/6] Fetching 10 consumer commodity futures daily klines (Sina)...', flush=True)
    out = {}
    def one(item):
        sym, name, unit, sector, role = item
        url = 'https://stock2.finance.sina.com.cn/futures/api/jsonp.php/var=/InnerFuturesNewService.getDailyKLine?symbol=' + sym
        txt = http_get(url, headers=HDR_SINA, timeout=14)
        if not txt:
            return sym, None
        m = re.search(r'\((\[.*\])\)', txt)
        if not m:
            return sym, None
        try:
            arr = json.loads(m.group(1))
        except Exception:
            return sym, None
        # Keep last 260 trading days (~1 year+)
        arr = arr[-280:]
        dates = [x['d'] for x in arr]
        closes = [round(sf(x['c']), 2) for x in arr]
        if not closes or closes[-1] is None:
            return sym, None
        cur = closes[-1]
        def chg_ago(n):
            if len(closes) > n and closes[-1-n]:
                return round((cur / closes[-1-n] - 1) * 100.0, 2)
            return None
        return sym, {
            'symbol': sym, 'name': name, 'unit': unit, 'sector': sector, 'role': role,
            'last_date': dates[-1], 'last': cur,
            'chg_1m': chg_ago(20), 'chg_3m': chg_ago(60), 'chg_1y': chg_ago(240),
            'dates': dates[-180:], 'closes': closes[-180:],
        }

    with ThreadPoolExecutor(max_workers=5) as ex:
        for fut in as_completed([ex.submit(one, it) for it in FUT_SYMBOLS]):
            sym, res = fut.result()
            if res:
                out[sym] = res
    json.dump(out, open(os.path.join(CACHE_DIR, 'futures.json'), 'w', encoding='utf-8'), ensure_ascii=False)
    print('  futures fetched:', len(out), '/', len(FUT_SYMBOLS), flush=True)
    return out

# ---------- 6. Summary ----------
def main():
    t0 = time.time()
    fetch_quotes()
    fetch_klines()
    fetch_a_shares()
    fetch_hk_shares()
    fetch_futures()
    print('[6/6] ALL DONE in {:.1f}s!'.format(time.time() - t0), flush=True)

if __name__ == '__main__':
    main()
