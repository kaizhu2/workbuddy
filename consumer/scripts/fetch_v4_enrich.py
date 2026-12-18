# -*- coding: utf-8 -*-
"""消费行业 v4 增量深度数据抓取脚本（纯标准库，高并发）：
1. Yahoo Finance v10 (quoteSummary: earningsTrend + financialData + defaultKeyStatistics) -> 全量 119 股一致预期(0y/+1y 营收/EPS/增速/30D修正/EV-EBITDA/FCF/目标价区间)
2. 真实近12个月回购金额 (A股 RPTA_WEB_GETHGLIST_NEW + 港股 RPT_HK_BUYBACK) -> 计算真实回购收益率 & 总股东回报率(股息+回购)
3. 深度财务防雷指标：
   - A股：利润表销售费用率及同比变动 (RPT_DMSK_FN_INCOME) + 资产负债表合同负债/存货同比/货币资金 (zcfzbAjaxNew)
   - 港股：利润表销售及分销费用率 (RPT_HKF10_FN_INCOME_PC)
4. 出海敞口：A股境外/海外营收占比 (BusinessAnalysis/PageAjax MAINOP_TYPE=3) + 港股地区拆分
5. 宏观新增领先指标（至 2026-11）：一线四城二手房/新房价格同比 (RPT_ECONOMY_HOUSE_PRICE)、海关进出口同比与顺差 (RPT_ECONOMY_CUSTOMS)、固投同比 (RPT_ECONOMY_ASSET_INVEST)、税收同比 (RPT_ECONOMY_TAX)
输出：.cache/consumer/v4_enrich.json
"""
import os, sys, json, re, ssl, time, math
import urllib.request, urllib.parse, http.cookiejar
from concurrent.futures import ThreadPoolExecutor, as_completed

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from universe import ALL

CACHE_DIR = os.path.join(ROOT, '.cache', 'consumer')
os.makedirs(CACHE_DIR, exist_ok=True)

CTX = ssl.create_default_context()
CTX.check_hostname = False
CTX.verify_mode = ssl.CERT_NONE

HDR_EM = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/122.0.0.0',
    'Referer': 'https://emweb.securities.eastmoney.com/'
}

def sf(v):
    if v is None or v == '' or v == '--':
        return None
    try:
        x = float(str(v).replace(',', '').strip())
        return None if (math.isnan(x) or math.isinf(x)) else x
    except Exception:
        return None

def em_json(url, timeout=14, retries=2):
    for a in range(retries + 1):
        try:
            req = urllib.request.Request(url, headers=HDR_EM)
            with urllib.request.urlopen(req, timeout=timeout, context=CTX) as r:
                return json.loads(r.read().decode('utf-8', errors='ignore'))
        except Exception:
            if a < retries:
                time.sleep(0.5 * (a + 1))
    return None

def to_yf_sym(s):
    c = s['code']
    if s['market'] == 'HK':
        return str(int(c[2:])).zfill(4) + '.HK'
    return c[2:] + ('.SS' if c.startswith('sh') else '.SZ')

# ---------- 1. Yahoo Finance Consensus for ALL 119 stocks ----------
def fetch_yahoo_all():
    print('[1/5] Fetching Yahoo Finance consensus for 119 consumer stocks...', flush=True)
    cj = http.cookiejar.CookieJar()
    opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(cj), urllib.request.HTTPSHandler(context=CTX))
    opener.addheaders = [('User-Agent', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/122.0.0.0')]
    crumb = None
    for _ in range(3):
        try:
            try:
                opener.open('https://fc.yahoo.com', timeout=10)
            except Exception:
                pass
            crumb = opener.open('https://query2.finance.yahoo.com/v1/test/getcrumb', timeout=10).read().decode('utf-8').strip()
            if crumb:
                break
        except Exception:
            time.sleep(1.0)
    print('  YF crumb:', repr(crumb), flush=True)
    if not crumb:
        return {}

    def raw(obj, k):
        v = (obj or {}).get(k)
        return v.get('raw') if isinstance(v, dict) else v

    def one(s):
        sym = to_yf_sym(s)
        url = 'https://query2.finance.yahoo.com/v10/finance/quoteSummary/{}?modules=financialData,defaultKeyStatistics,earningsTrend&crumb={}'.format(
            urllib.parse.quote(sym), urllib.parse.quote(crumb))
        for attempt in range(2):
            try:
                resp = opener.open(url, timeout=14).read().decode('utf-8', errors='ignore')
                j = json.loads(resp)
                res = ((j.get('quoteSummary') or {}).get('result') or [None])[0]
                if not res:
                    return s['code'], None
                fd = res.get('financialData') or {}
                ks = res.get('defaultKeyStatistics') or {}
                et_list = ((res.get('earningsTrend') or {}).get('trend') or [])
                trends = {}
                for t in et_list:
                    per = t.get('period')
                    if per in ('0y', '+1y'):
                        ee = t.get('earningsEstimate') or {}
                        re_ = t.get('revenueEstimate') or {}
                        er = t.get('epsRevisions') or {}
                        # Align fiscal endDate to CY2026 / CY2027
                        end_dt = t.get('endDate') or ''
                        cy = None
                        if len(end_dt) >= 7:
                            yr = int(end_dt[:4])
                            mo = int(end_dt[5:7])
                            cy = str(yr - 1) if mo <= 6 else str(yr)
                        rev_avg = sf(raw(re_, 'avg'))
                        trends[per] = {
                            'endDate': end_dt,
                            'cy': cy,
                            'eps': round(sf(raw(ee, 'avg')), 3) if sf(raw(ee, 'avg')) is not None else None,
                            'eps_g': round(sf(raw(ee, 'growth')) * 100.0, 2) if sf(raw(ee, 'growth')) is not None else (
                                round(sf(raw(t, 'growth')) * 100.0, 2) if sf(raw(t, 'growth')) is not None else None),
                            'eps_n': raw(ee, 'numberOfAnalysts'),
                            'rev_yi': round(rev_avg / 1e8, 2) if rev_avg is not None else None,
                            'rev_g': round(sf(raw(re_, 'growth')) * 100.0, 2) if sf(raw(re_, 'growth')) is not None else None,
                            'rev_n': raw(re_, 'numberOfAnalysts'),
                            'up30': raw(er, 'upLast30days') or 0,
                            'dn30': raw(er, 'downLast30days') or 0,
                            'up7': raw(er, 'upLast7days') or 0,
                            'dn90': raw(er, 'downLast90days') or 0,
                        }
                fcf = sf(raw(fd, 'freeCashflow'))
                rec = {
                    'yf': sym,
                    'fin_ccy': fd.get('financialCurrency') or '',
                    'ev_ebitda': round(sf(raw(ks, 'enterpriseToEbitda')), 1) if sf(raw(ks, 'enterpriseToEbitda')) is not None else None,
                    'fwd_pe': round(sf(raw(ks, 'forwardPE')), 1) if sf(raw(ks, 'forwardPE')) is not None else None,
                    'fwd_eps': round(sf(raw(ks, 'forwardEps')), 3) if sf(raw(ks, 'forwardEps')) is not None else None,
                    'fcf_yi': round(fcf / 1e8, 2) if fcf is not None else None,
                    'tgt_mean': round(sf(raw(fd, 'targetMeanPrice')), 2) if sf(raw(fd, 'targetMeanPrice')) is not None else None,
                    'tgt_high': round(sf(raw(fd, 'targetHighPrice')), 2) if sf(raw(fd, 'targetHighPrice')) is not None else None,
                    'tgt_low': round(sf(raw(fd, 'targetLowPrice')), 2) if sf(raw(fd, 'targetLowPrice')) is not None else None,
                    'n_analysts': raw(fd, 'numberOfAnalystOpinions'),
                    'rec_key': fd.get('recommendationKey'),
                    'rec_mean': round(sf(raw(fd, 'recommendationMean')), 2) if sf(raw(fd, 'recommendationMean')) is not None else None,
                    'trends': trends,
                }
                return s['code'], rec
            except Exception:
                time.sleep(0.4)
        return s['code'], None

    out = {}
    with ThreadPoolExecutor(max_workers=6) as ex:
        futs = [ex.submit(one, s) for s in ALL]
        done = 0
        for fut in as_completed(futs):
            c, r = fut.result()
            if r:
                out[c] = r
            done += 1
            if done % 30 == 0 or done == len(ALL):
                print('  YF progress:', done, '/', len(ALL), 'ok:', len(out), flush=True)
    return out

# ---------- 2. Trailing 12M Buybacks (A-share + HK-share) ----------
def fetch_buybacks():
    print('[2/5] Fetching trailing-12M buyback amounts (A + HK)...', flush=True)
    out = {}

    def one_a(s):
        c6 = s['code'][2:]
        u = ('https://datacenter-web.eastmoney.com/api/data/v1/get?reportName=RPTA_WEB_GETHGLIST_NEW'
             '&columns=DIM_SCODE,UPDATEDATE,REPURAMOUNT,REPURSTARTDATE,FINISHDATE,REPURPROGRESS'
             '&filter=(DIM_SCODE%3D%22' + c6 + '%22)&pageNumber=1&pageSize=10&sortTypes=-1&sortColumns=UPDATEDATE')
        j = em_json(u)
        rows = ((j or {}).get('result') or {}).get('data') or []
        tot_yi = 0.0
        seen = set()
        for r in rows:
            dt = str(r.get('FINISHDATE') or r.get('UPDATEDATE') or '')[:10]
            if dt >= '2026-01-01':
                amt = sf(r.get('REPURAMOUNT'))
                start_d = str(r.get('REPURSTARTDATE') or dt)[:10]
                if amt and amt > 0 and start_d not in seen:
                    seen.add(start_d)
                    tot_yi += amt / 1e8
        return s['code'], round(tot_yi, 2) if tot_yi > 0 else 0.0

    def one_hk(s):
        c5 = s['code'][2:]
        u = ('https://datacenter-web.eastmoney.com/api/data/v1/get?reportName=RPT_HK_BUYBACK'
             '&columns=SECURITY_CODE,TRADE_DATE,REPO_AMT,CURRENCY'
             '&filter=(SECURITY_CODE%3D%22' + c5 + '%22)&pageNumber=1&pageSize=300&sortTypes=-1&sortColumns=TRADE_DATE')
        j = em_json(u)
        rows = ((j or {}).get('result') or {}).get('data') or []
        tot_yi = 0.0
        for r in rows:
            dt = str(r.get('TRADE_DATE') or '')[:10]
            if dt >= '2025-12-18':
                amt = sf(r.get('REPO_AMT'))
                if amt and amt > 0:
                    ccy = str(r.get('CURRENCY') or 'HKD')
                    fx = 7.78 if 'USD' in ccy else (1.085 if ('CNY' in ccy or 'RMB' in ccy) else 1.0)
                    tot_yi += amt * fx / 1e8
        return s['code'], round(tot_yi, 2) if tot_yi > 0 else 0.0

    with ThreadPoolExecutor(max_workers=8) as ex:
        futs = [ex.submit(one_a if s['market'] == 'A' else one_hk, s) for s in ALL]
        for fut in as_completed(futs):
            c, val = fut.result()
            if val and val > 0:
                out[c] = val
    print('  buybacks > 0:', len(out), '/', len(ALL), flush=True)
    return out

# ---------- 3. Forensic Financials: Sales Expense Ratio, Contract Liabilities, Inventory YoY, Overseas % ----------
def fetch_forensic_and_overseas():
    print('[3/5] Fetching forensic financials (sales exp, contract liab, inventory YoY, overseas rev %)...', flush=True)

    def one_a(s):
        c = s['code']; c6 = c[2:]
        ec = ('SH' if c.startswith('sh') else 'SZ') + c6
        rec = {}

        # 3a. Income statement -> Sales Expense Ratio (latest & YoY change)
        u1 = ('https://datacenter.eastmoney.com/securities/api/data/v1/get?reportName=RPT_DMSK_FN_INCOME'
              '&columns=REPORT_DATE,TOTAL_OPERATE_INCOME,SALE_EXPENSE,MANAGE_EXPENSE'
              '&filter=(SECURITY_CODE%3D%22' + c6 + '%22)&pageNumber=1&pageSize=8&sortTypes=-1&sortColumns=REPORT_DATE')
        j1 = em_json(u1)
        rows1 = ((j1 or {}).get('result') or {}).get('data') or []
        if rows1:
            r0 = rows1[0]
            rev0 = sf(r0.get('TOTAL_OPERATE_INCOME'))
            se0 = sf(r0.get('SALE_EXPENSE'))
            if rev0 and rev0 > 0 and se0 is not None:
                sr0 = round(se0 / rev0 * 100.0, 2)
                rec['sale_exp_ratio'] = sr0
                rec['inc_date'] = str(r0.get('REPORT_DATE') or '')[:10]
                # Compare with same report period 1 year earlier
                target_mo = rec['inc_date'][5:10]
                for rp in rows1[1:]:
                    d_p = str(rp.get('REPORT_DATE') or '')[:10]
                    if d_p[5:10] == target_mo and d_p[:4] != rec['inc_date'][:4]:
                        rev_p = sf(rp.get('TOTAL_OPERATE_INCOME'))
                        se_p = sf(rp.get('SALE_EXPENSE'))
                        if rev_p and rev_p > 0 and se_p is not None:
                            rec['sale_exp_chg'] = round(sr0 - se_p / rev_p * 100.0, 2)
                        break

        # 3b. Balance sheet -> Contract Liabilities, Inventory YoY, Monetary Cash
        u2 = ('https://emweb.securities.eastmoney.com/PC_HSF10/NewFinanceAnalysis/zcfzbAjaxNew'
              '?companyType=4&reportDateType=0&reportType=1&dates=2026-09-30,2026-06-30,2025-12-31&code=' + ec)
        j2 = em_json(u2)
        rows2 = (j2 or {}).get('data') or []
        if rows2:
            b0 = rows2[0]
            cl = sf(b0.get('CONTRACT_LIAB'))
            rec['contract_liab'] = round(cl / 1e8, 2) if cl is not None else None
            rec['contract_liab_yoy'] = round(sf(b0.get('CONTRACT_LIAB_YOY')), 1) if sf(b0.get('CONTRACT_LIAB_YOY')) is not None else None
            rec['inv_yoy'] = round(sf(b0.get('INVENTORY_YOY')), 1) if sf(b0.get('INVENTORY_YOY')) is not None else None
            cash = sf(b0.get('MONETARYFUNDS'))
            rec['cash_yi'] = round(cash / 1e8, 1) if cash is not None else None

        # 3c. Overseas Revenue % (MAINOP_TYPE == '3')
        u3 = 'https://emweb.securities.eastmoney.com/PC_HSF10/BusinessAnalysis/PageAjax?code=' + ec
        j3 = em_json(u3)
        zyg = (j3 or {}).get('zygcfx') or []
        reg_rows = [x for x in zyg if str(x.get('MAINOP_TYPE')) == '3']
        if reg_rows:
            latest_d = reg_rows[0].get('REPORT_DATE')
            cur_regs = [x for x in reg_rows if x.get('REPORT_DATE') == latest_d]
            ov = 0.0
            has_dom = False
            for x in cur_regs:
                nm = str(x.get('ITEM_NAME') or '')
                rt = sf(x.get('MBI_RATIO'))
                if rt is None:
                    continue
                if any(w in nm for w in ['海外', '境外', '国外', '出口', '外销', '北美', '欧洲', '国际', '港澳台']):
                    ov += rt * 100.0
                if any(w in nm for w in ['国内', '境内', '中国大陆', '内销', '华东', '华南', '华北', '华中', '西南']):
                    has_dom = True
            if ov > 0 or has_dom:
                rec['overseas_pct'] = round(min(100.0, ov), 1)
        return c, rec

    def one_hk(s):
        c = s['code']; c5 = c[2:]
        rec = {}
        u = ('https://datacenter.eastmoney.com/securities/api/data/v1/get?reportName=RPT_HKF10_FN_INCOME_PC'
             '&columns=REPORT_DATE,STD_ITEM_NAME,AMOUNT&filter=(SECURITY_CODE%3D%22' + c5 + '%22)'
             '&pageNumber=1&pageSize=60&sortTypes=-1&sortColumns=REPORT_DATE&source=F10&client=PC')
        j = em_json(u)
        rows = ((j or {}).get('result') or {}).get('data') or []
        by_dt = {}
        for r in rows:
            dt = str(r.get('REPORT_DATE') or '')[:10]
            by_dt.setdefault(dt, {})[r.get('STD_ITEM_NAME')] = sf(r.get('AMOUNT'))
        dts = sorted(by_dt.keys(), reverse=True)
        if dts:
            m0 = by_dt[dts[0]]
            rev0 = m0.get('营业额') or m0.get('营运收入') or m0.get('总收益')
            se0 = m0.get('销售及分销费用') or m0.get('销售费用')
            if rev0 and rev0 > 0 and se0 is not None:
                sr0 = round(abs(se0) / rev0 * 100.0, 2)
                rec['sale_exp_ratio'] = sr0
                rec['inc_date'] = dts[0]
                for dp in dts[1:]:
                    if dp[5:10] == dts[0][5:10]:
                        mp = by_dt[dp]
                        revp = mp.get('营业额') or mp.get('营运收入') or mp.get('总收益')
                        sep = mp.get('销售及分销费用') or mp.get('销售费用')
                        if revp and revp > 0 and sep is not None:
                            rec['sale_exp_chg'] = round(sr0 - abs(sep) / revp * 100.0, 2)
                        break
        return c, rec

    out = {}
    with ThreadPoolExecutor(max_workers=8) as ex:
        futs = [ex.submit(one_a if s['market'] == 'A' else one_hk, s) for s in ALL]
        for fut in as_completed(futs):
            c, r = fut.result()
            out[c] = r
    print('  forensic: sale_exp=', sum(1 for v in out.values() if v.get('sale_exp_ratio') is not None),
          'contract_liab=', sum(1 for v in out.values() if v.get('contract_liab') is not None),
          'overseas=', sum(1 for v in out.values() if v.get('overseas_pct') is not None), flush=True)
    return out

# ---------- 4. New Macro Pillars (House Prices, Customs Exports, FAI, Tax) ----------
def fetch_new_macro():
    print('[4/5] Fetching new China macro pillars (House prices, Customs exports, FAI, Tax)...', flush=True)
    out = {}

    # 4a. Tier-1 4-city House Prices (Existing & New YoY)
    u_hp = ('https://datacenter-web.eastmoney.com/api/data/v1/get?reportName=RPT_ECONOMY_HOUSE_PRICE'
            '&columns=REPORT_DATE,CITY,FIRST_COMHOUSE_SAME,SECOND_HOUSE_SAME'
            '&filter=(CITY+in+(%22%E5%8C%97%E4%BA%AC%22,%22%E4%B8%8A%E6%B5%B7%22,%22%E5%B9%BF%E5%B7%9E%22,%22%E6%B7%B1%E5%9C%B3%22))'
            '&pageNumber=1&pageSize=240&sortTypes=-1&sortColumns=REPORT_DATE')
    j_hp = em_json(u_hp)
    by_m_sec, by_m_new = {}, {}
    for r in ((j_hp or {}).get('result') or {}).get('data') or []:
        m = str(r.get('REPORT_DATE') or '')[:7]
        v2 = sf(r.get('SECOND_HOUSE_SAME'))
        v1 = sf(r.get('FIRST_COMHOUSE_SAME'))
        if m and v2 is not None:
            by_m_sec.setdefault(m, []).append(v2 - 100.0)
        if m and v1 is not None:
            by_m_new.setdefault(m, []).append(v1 - 100.0)
    out['house_sec'] = [[m, round(sum(v)/len(v), 2)] for m, v in sorted(by_m_sec.items())[-30:]]
    out['house_new'] = [[m, round(sum(v)/len(v), 2)] for m, v in sorted(by_m_new.items())[-30:]]

    # 4b. Customs Exports & Imports YoY + Trade Balance
    u_cu = ('https://datacenter-web.eastmoney.com/api/data/v1/get?reportName=RPT_ECONOMY_CUSTOMS'
            '&columns=REPORT_DATE,EXIT_BASE_SAME,IMPORT_BASE_SAME,EXIT_BASE,IMPORT_BASE'
            '&pageNumber=1&pageSize=36&sortTypes=-1&sortColumns=REPORT_DATE')
    j_cu = em_json(u_cu)
    exp_pts, imp_pts = {}, {}
    for r in ((j_cu or {}).get('result') or {}).get('data') or []:
        m = str(r.get('REPORT_DATE') or '')[:7]
        ev = sf(r.get('EXIT_BASE_SAME'))
        iv = sf(r.get('IMPORT_BASE_SAME'))
        if m and ev is not None:
            exp_pts[m] = round(ev, 2)
        if m and iv is not None:
            imp_pts[m] = round(iv, 2)
    out['exports_yoy'] = [[m, v] for m, v in sorted(exp_pts.items())[-30:]]
    out['imports_yoy'] = [[m, v] for m, v in sorted(imp_pts.items())[-30:]]

    # 4c. Fixed Asset Investment YoY
    u_fai = ('https://datacenter-web.eastmoney.com/api/data/v1/get?reportName=RPT_ECONOMY_ASSET_INVEST'
             '&columns=REPORT_DATE,BASE_SAME&pageNumber=1&pageSize=36&sortTypes=-1&sortColumns=REPORT_DATE')
    j_fai = em_json(u_fai)
    fai_pts = {}
    for r in ((j_fai or {}).get('result') or {}).get('data') or []:
        m = str(r.get('REPORT_DATE') or '')[:7]
        v = sf(r.get('BASE_SAME'))
        if m and v is not None:
            fai_pts[m] = round(v, 2)
    out['fai_yoy'] = [[m, v] for m, v in sorted(fai_pts.items())[-30:]]

    print('  macro points: house_sec=', len(out['house_sec']), 'exports=', len(out['exports_yoy']), 'fai=', len(out['fai_yoy']), flush=True)
    return out

# ---------- 5. Foreign Broker Ratings (from local repo peband/data/foreign-ratings.json) ----------
def load_foreign_ratings():
    p = os.path.join(ROOT, 'peband', 'data', 'foreign-ratings.json')
    if not os.path.exists(p):
        return {}
    fr = json.load(open(p, encoding='utf-8')).get('stocks') or {}
    out = {}
    for s in ALL:
        if s['market'] != 'HK':
            continue
        c5 = s['code'][2:]
        k = c5.lstrip('0') + '.HK'
        rec = fr.get(k) or fr.get(c5 + '.HK')
        if rec:
            out[s['code']] = {
                'tp': rec.get('tp'),
                'actions': (rec.get('actions') or [])[:4],
                'updated': rec.get('updated'),
            }
    print('  foreign broker ratings matched:', len(out), flush=True)
    return out

def main():
    t0 = time.time()
    res = {
        'yahoo': fetch_yahoo_all(),
        'buybacks': fetch_buybacks(),
        'forensic': fetch_forensic_and_overseas(),
        'macro_v4': fetch_new_macro(),
        'foreign_ratings': load_foreign_ratings(),
    }
    out_p = os.path.join(CACHE_DIR, 'v4_enrich.json')
    json.dump(res, open(out_p, 'w', encoding='utf-8'), ensure_ascii=False)
    print('[5/5] Saved v4_enrich.json in {:.1f}s!'.format(time.time() - t0), flush=True)

if __name__ == '__main__':
    main()
