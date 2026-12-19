# -*- coding: utf-8 -*-
"""消费行业 v4 分析、打分与投资建议引擎（整合 Yahoo Finance 119股一致预期 + 真实回购 + 销售费用率/合同负债 + 出海敞口 + 宏观一线房价/海关出口）。
输出：.cache/consumer/analytics_v3.json
"""
import os, sys, json, math, statistics as st
from collections import defaultdict

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from universe import ALL

CACHE_DIR = os.path.join(ROOT, '.cache', 'consumer')
SECTOR_ORDER = ['食品饮料', '家用电器', '纺织服装', '商贸零售', '化妆品', '社会服务', '轻工制造', '农林牧渔']
SECTOR_ID = {
    '食品饮料': 'foodbev', '农林牧渔': 'agri', '化妆品': 'cosmetics', '商贸零售': 'retail',
    '家用电器': 'appliance', '纺织服装': 'apparel', '社会服务': 'services', '轻工制造': 'lightmfg',
}
SECTOR_EN = {
    '食品饮料': 'Food & Beverage', '农林牧渔': 'Agriculture', '化妆品': 'Cosmetics',
    '商贸零售': 'Retail & Commerce', '家用电器': 'Home Appliances', '纺织服装': 'Textile & Apparel',
    '社会服务': 'Social Services', '轻工制造': 'Light Manufacturing',
}

USD_HK_CODES = {'hk00669', 'hk01691', 'hk09987'}
HKD_HK_CODES = {'hk01929', 'hk01999', 'hk02689', 'hk02314', 'hk06993'}
CNY_TO_HKD = 1.085
USD_TO_HKD = 7.78

SECTOR_RETAIL_MAP = {
    '食品饮料': ['粮油食品', '饮料', '烟酒', '餐饮收入'],
    '农林牧渔': ['粮油食品'],
    '化妆品': ['化妆品', '日用品'],
    '商贸零售': ['社零总额', '金银珠宝', '通讯器材'],
    '家用电器': ['家用电器'],
    '纺织服装': ['服装鞋帽', '体育娱乐'],
    '社会服务': ['餐饮收入'],
    '轻工制造': ['家具', '建材', '文化办公'],
}
SECTOR_FUT_MAP = {
    '食品饮料': [('SR0', -1), ('P0', -1)],
    '农林牧渔': [('LH0', +1), ('M0', -1), ('C0', -1)],
    '化妆品': [],
    '商贸零售': [('AU0', +1)],
    '家用电器': [('CU0', -1), ('AL0', -1)],
    '纺织服装': [('CF0', -1)],
    '社会服务': [],
    '轻工制造': [('SP0', -1)],
}

def clamp(x, lo=0.0, hi=100.0):
    return max(lo, min(hi, float(x)))

def linmap(x, x0, x1, y0=0.0, y1=100.0):
    if x is None:
        return None
    if x1 == x0:
        return (y0 + y1) / 2.0
    t = (x - x0) / float(x1 - x0)
    return clamp(y0 + t * (y1 - y0), min(y0, y1), max(y0, y1))

def med(vals, digits=1):
    xs = [v for v in vals if isinstance(v, (int, float)) and not math.isnan(v)]
    if not xs:
        return None
    return round(st.median(xs), digits)

def mean_safe(vals, digits=1):
    xs = [v for v in vals if isinstance(v, (int, float)) and not math.isnan(v)]
    if not xs:
        return None
    return round(sum(xs) / len(xs), digits)

def weighted_avg(pairs):
    num = 0.0; den = 0.0
    for v, w in pairs:
        if v is not None and not math.isnan(v):
            num += v * w; den += w
    return round(num / den, 1) if den > 0 else 50.0

def load_all():
    quotes = json.load(open(os.path.join(CACHE_DIR, 'quotes.json'), encoding='utf-8'))
    klines = json.load(open(os.path.join(CACHE_DIR, 'klines.json'), encoding='utf-8'))
    a_data = json.load(open(os.path.join(CACHE_DIR, 'a_data.json'), encoding='utf-8'))
    hk_data = json.load(open(os.path.join(CACHE_DIR, 'hk_data.json'), encoding='utf-8'))
    futures = json.load(open(os.path.join(CACHE_DIR, 'futures.json'), encoding='utf-8'))
    repo = json.load(open(os.path.join(CACHE_DIR, 'repo_integrated.json'), encoding='utf-8'))
    legacy = json.load(open(os.path.join(CACHE_DIR, 'legacy.json'), encoding='utf-8'))
    v4 = json.load(open(os.path.join(CACHE_DIR, 'v4_enrich.json'), encoding='utf-8'))
    return quotes, klines, a_data, hk_data, futures, repo, legacy, v4

def extract_retail_latest(legacy):
    rt = legacy.get('retaildata_tab') or {}
    mc = next((b for b in (rt.get('blocks') or []) if b.get('type') == 'multichart'), None)
    out = {}
    if not mc:
        return out
    for tb in mc.get('tabs') or []:
        lbl = tb['label']
        ch = (mc.get('charts') or {}).get(tb['key']) or {}
        ser = ch.get('series') or []
        if len(ser) >= 2:
            yoys = [v for v in ser[1].get('data') or [] if isinstance(v, (int, float))]
            if yoys:
                latest = yoys[-1]
                prev3 = mean_safe(yoys[-4:-1], 1) if len(yoys) >= 4 else (yoys[-2] if len(yoys) >= 2 else latest)
                out[lbl] = {'latest': latest, 'prev3': prev3, 'accel': round(latest - prev3, 1)}
    return out

def compute_kline_metrics(kl, pe_ttm, g_est):
    if not kl or not kl.get('close') or len(kl['close']) < 20:
        return {}
    dates, close = kl['dates'], kl['close']
    n, last = len(close), close[-1]
    def ret_ago(days):
        return round((last / close[-1 - days] - 1) * 100.0, 1) if (n > days and close[-1 - days]) else None
    ytd = None
    for i, d in enumerate(dates):
        if d.startswith('2026-'):
            ref = close[max(0, i - 1)]
            if ref: ytd = round((last / ref - 1) * 100.0, 1)
            break
    win250 = close[-250:]
    hi250, lo250 = max(win250), min(win250)
    dd52 = round((last / hi250 - 1) * 100.0, 1) if hi250 else None
    pos52 = round((last - lo250) / (hi250 - lo250) * 100.0, 1) if hi250 > lo250 else 50.0
    ma60 = round(sum(close[-60:]) / len(close[-60:]), 2)
    rets = [close[i] / close[i - 1] - 1.0 for i in range(max(1, n - 120), n) if close[i - 1] > 0]
    vol = round(st.stdev(rets) * math.sqrt(252) * 100.0, 1) if len(rets) > 20 else None

    pe_pct_syn, pe_med_syn = None, None
    if pe_ttm and 0 < pe_ttm < 250:
        g = max(-0.25, min(0.40, (g_est or 8.0) / 100.0))
        hist_pe = []
        for i, c in enumerate(close):
            v = pe_ttm * (c / last) * ((1.0 + g) ** ((n - 1 - i) / 252.0))
            if 0 < v < 250:
                hist_pe.append(v)
        if hist_pe:
            pe_pct_syn = round(sum(1 for x in hist_pe if x <= pe_ttm) / len(hist_pe) * 100.0, 1)
            pe_med_syn = round(sorted(hist_pe)[len(hist_pe) // 2], 1)

    step = max(1, n // 95)
    idx_list = list(range(0, n, step))
    if idx_list[-1] != n - 1: idx_list.append(n - 1)
    return {
        'ret_1m': ret_ago(20), 'ret_3m': ret_ago(60), 'ret_1y': ret_ago(245), 'ytd': ytd,
        'dd52': dd52, 'pos52': pos52, 'ma60': ma60, 'vol': vol,
        'pe_pct_syn': pe_pct_syn, 'pe_med_syn': pe_med_syn,
        'chart_dates': [dates[i] for i in idx_list],
        'chart_close': [round(close[i], 2) for i in idx_list],
        'chart_ma60': [round(sum(close[max(0, i - 59):i + 1]) / len(close[max(0, i - 59):i + 1]), 2) for i in idx_list],
    }

def build_stock_records(quotes, klines, a_data, hk_data, repo, v4):
    cgb10 = (repo.get('macro') or {}).get('CN_CGB10', {}).get('last') or 1.56
    funds_s = (repo.get('funds') or {}).get('stocks') or {}
    l3_s = (repo.get('l3') or {}).get('stocks') or {}
    segs_s = repo.get('segments') or {}
    yf_all = v4.get('yahoo') or {}
    bb_all = v4.get('buybacks') or {}
    fo_all = v4.get('forensic') or {}
    fr_all = v4.get('foreign_ratings') or {}

    stocks = {}
    for s in ALL:
        c = s['code']; mkt = s['market']
        qq = quotes.get(c) or {}
        price = qq.get('price')
        mcap = qq.get('mcap_em') or qq.get('mcap')
        chg = qq.get('chg')
        pb = qq.get('pb_em') or qq.get('pb_qt')
        if pb is not None and pb <= 0: pb = None

        yf = yf_all.get(c) or {}
        fo = fo_all.get(c) or {}
        fr = fr_all.get(c)
        bb_yi = bb_all.get(c) or 0.0
        bb_yield = round(min(12.0, bb_yi / mcap * 100.0), 2) if (bb_yi > 0 and mcap and mcap > 0) else 0.0

        # Fix Yahoo Finance USD/HKD EV/EBITDA quirk on USD-reporting HK stocks
        ev_ebitda = yf.get('ev_ebitda')
        if ev_ebitda is not None:
            if mkt == 'HK' and yf.get('fin_ccy') == 'USD' and ev_ebitda > 35:
                ev_ebitda = round(ev_ebitda / USD_TO_HKD, 1)
            if ev_ebitda <= 0 or ev_ebitda > 120:
                ev_ebitda = None

        # Yahoo Finance 0y (+1y) aligned by CY + FX factor
        yf_ccy = yf.get('fin_ccy') or ('CNY' if mkt == 'A' else 'HKD')
        if mkt == 'HK':
            yf_fx = USD_TO_HKD if (yf_ccy == 'USD' or c in USD_HK_CODES) else (1.0 if yf_ccy == 'HKD' else CNY_TO_HKD)
        else:
            yf_fx = 1.0
        yf_tr = yf.get('trends') or {}
        yf_by_cy = {}
        for per in ('0y', '+1y'):
            t = yf_tr.get(per) or {}
            cy = t.get('cy') or ('2026' if per == '0y' else '2027')
            if t.get('eps') is not None or t.get('rev_yi') is not None:
                yf_by_cy[cy] = {
                    'eps': round(t['eps'] * yf_fx, 3) if t.get('eps') is not None else None,
                    'eps_g': t.get('eps_g'),
                    'rev': round(t['rev_yi'] * yf_fx, 1) if t.get('rev_yi') is not None else None,
                    'rev_g': t.get('rev_g'),
                    'up30': t.get('up30') or 0,
                    'dn30': t.get('dn30') or 0,
                    'n': t.get('eps_n') or t.get('rev_n'),
                }
        # Yahoo 30D revision momentum (sum across 0y and +1y)
        yf_up30 = sum((yf_tr.get(p) or {}).get('up30') or 0 for p in ('0y', '+1y'))
        yf_dn30 = sum((yf_tr.get(p) or {}).get('dn30') or 0 for p in ('0y', '+1y'))
        yf_rev_tot = yf_up30 + yf_dn30
        yf_rev_net = round((yf_up30 - yf_dn30) / yf_rev_tot * 100.0, 1) if yf_rev_tot > 0 else None

        ov_pct = fo.get('overseas_pct')
        export_tag = ('全球化出海' if (ov_pct is not None and ov_pct >= 30) else
                      ('出海成长' if (ov_pct is not None and ov_pct >= 10) else '内需为主'))

        rec = {
            'code': c, 'plain': c[2:], 'name': s['name'], 'market': mkt,
            'sector': s['sector'], 'sub_track': s['sub_track'],
            'price': price, 'chg': chg, 'mcap': round(mcap, 1) if mcap else None,
            'pb': pb, 'ev_ebitda': ev_ebitda,
            'high52': qq.get('high52'), 'low52': qq.get('low52'),
            'buyback_yi': bb_yi, 'buyback_yield': bb_yield,
            'overseas_pct': ov_pct, 'export_tag': export_tag,
            'forensic': {
                'sale_exp': fo.get('sale_exp_ratio'), 'sale_exp_chg': fo.get('sale_exp_chg'),
                'contract_liab': fo.get('contract_liab'), 'contract_liab_yoy': fo.get('contract_liab_yoy'),
                'inv_yoy': fo.get('inv_yoy'), 'cash_yi': fo.get('cash_yi'),
            },
            'yf_meta': {
                'n': yf.get('n_analysts'), 'tgt': yf.get('tgt_mean'),
                'tgt_lo': yf.get('tgt_low'), 'tgt_hi': yf.get('tgt_high'),
                'up30': yf_up30, 'dn30': yf_dn30, 'rev_net': yf_rev_net,
                'rec_key': yf.get('rec_key'), 'fcf_yi': yf.get('fcf_yi'),
                'by_cy': yf_by_cy,
            },
            'foreign_ratings': fr,
            'years': {}, 'hist_annual': [], 'latest_fin': {},
            'funds': funds_s.get(c) or {'n': 0, 'dn': 0, 'val_yi': 0, 'dval_yi': 0, 'dval_pct': None, 'crowd_pct': None, 'series_n': [], 'series_v': []},
            'l3': l3_s.get(c), 'segments': segs_s.get(c),
        }

        if mkt == 'A':
            ad = a_data.get(c) or {}
            hist = ad.get('hist') or []
            cf = {x['date']: x for x in (ad.get('cf') or [])}
            ann = [h for h in hist if h['date'].endswith('-12-31')][:5]
            ann.reverse()
            latest_q = hist[0] if hist else {}
            latest_ann = ann[-1] if ann else latest_q
            for h in ann:
                cf_row = cf.get(h['date']) or {}
                h['ocf'] = cf_row.get('ocf'); h['capex'] = cf_row.get('capex')
                if h.get('ocf') is not None and h.get('capex') is not None:
                    h['fcf'] = round(h['ocf'] - h['capex'], 2)
                if h.get('ocf_ni') is None and h.get('ocf') is not None and h.get('ni') and h['ni'] > 0:
                    h['ocf_ni'] = round(h['ocf'] / h['ni'], 2)
            cf_ann = cf.get(latest_ann.get('date', '')) or {}
            ocf_ann, capex_ann = cf_ann.get('ocf'), cf_ann.get('capex')
            fcf_ann = round(ocf_ann - capex_ann, 2) if (ocf_ann is not None and capex_ann is not None) else None
            ocf_ni = latest_ann.get('ocf_ni')
            if ocf_ni is None and ocf_ann is not None and latest_ann.get('ni') and latest_ann['ni'] > 0:
                ocf_ni = round(ocf_ann / latest_ann['ni'], 2)

            rec['hist_annual'] = ann
            rec['latest_fin'] = {
                'period': latest_q.get('date', '')[:7], 'ann_period': latest_ann.get('date', '')[:4],
                'rev_yoy': latest_q.get('rev_yoy'), 'ni_yoy': latest_q.get('ni_yoy'),
                'gm': latest_q.get('gm') or latest_ann.get('gm'), 'nm': latest_q.get('nm') or latest_ann.get('nm'),
                'roe': latest_ann.get('roe') or latest_q.get('roe'),
                'debt_ratio': latest_q.get('debt_ratio') or latest_ann.get('debt_ratio'),
                'inv_days': latest_ann.get('inv_days') or latest_q.get('inv_days'),
                'ar_days': latest_ann.get('ar_days') or latest_q.get('ar_days'),
                'ocf': ocf_ann, 'fcf': fcf_ann,
                'ocf_ni': round(ocf_ni, 2) if ocf_ni is not None else None,
                'fcf_yield': round(fcf_ann / mcap * 100.0, 2) if (fcf_ann is not None and mcap and mcap > 0) else None,
            }
            dby = ad.get('dps_by_year') or {}
            dps = dby.get('2025') or dby.get('2024') or dby.get('2026')
            div_yield = round(dps / price * 100.0, 2) if (dps and price and price > 0) else None
            payout = round(dps / latest_ann['eps'] * 100.0, 1) if (dps and latest_ann.get('eps') and latest_ann['eps'] > 0) else None
            rec['dps'] = round(dps, 3) if dps else None
            rec['div_yield'] = div_yield; rec['payout'] = payout

            sh = ad.get('total_shares') or (round(mcap / price, 3) if mcap and price else None)
            rec['shares'] = sh
            rec['pe_ttm'] = ad.get('pe_ttm_em') or qq.get('pe_ttm_qt')
            if ad.get('pb_mrq_em') and ad['pb_mrq_em'] > 0: rec['pb'] = ad['pb_mrq_em']
            rec['pe_pct_3y'] = ad.get('pe_pct_3y'); rec['pe_med_3y'] = ad.get('pe_med_3y')

            # A-Share Consensus: Eastmoney F10 (3Y domestic) + Yahoo Finance fallback & divergence check
            fc = ad.get('forecast_chart') or {}
            fcounts = ad.get('forecast_counts') or {}
            for yr in ('2026', '2027', '2028'):
                cy = fc.get(yr) or {}
                yfy = yf_by_cy.get(yr) or {}
                eps = cy.get('eps') if cy.get('eps') is not None else yfy.get('eps')
                rev = cy.get('rev') if cy.get('rev') is not None else yfy.get('rev')
                ni = cy.get('ni')
                if ni is None and eps is not None and sh: ni = round(eps * sh, 2)
                rg = cy.get('rev_growth') if cy.get('rev_growth') is not None else yfy.get('rev_g')
                ng = cy.get('ni_growth') if cy.get('ni_growth') is not None else yfy.get('eps_g')
                pe = round(price / eps, 1) if (price and eps and eps > 0) else None
                ps = round(mcap / rev, 2) if (mcap and rev and rev > 0) else None
                rec['years'][yr] = {
                    'eps': eps, 'rev': rev, 'ni': ni, 'rev_growth': rg, 'ni_growth': ng,
                    'roe': cy.get('roe'), 'pe': pe, 'ps': ps, 'pb': rec['pb'],
                    'div_yield': div_yield, 'n': fcounts.get(yr) or yfy.get('n'),
                    'src': '东财+YF' if (cy.get('eps') is not None and yfy.get('eps') is not None) else ('Yahoo Finance' if yfy.get('eps') is not None else '东财F10'),
                }
            # Compute YF vs Eastmoney 2026E EPS divergence
            em26 = (fc.get('2026') or {}).get('eps')
            yf26 = (yf_by_cy.get('2026') or {}).get('eps')
            rec['yf_em_diff'] = round((yf26 / em26 - 1.0) * 100.0, 1) if (em26 and yf26 and em26 > 0.05) else None

            # Target price from Yahoo Finance for A-shares!
            tp = yf.get('tgt_mean')
            if tp and price and (0.4 * price <= tp <= 2.6 * price):
                rec['target_price'] = round(tp, 2)
                rec['target_upside'] = round((tp / price - 1.0) * 100.0, 1)
            else:
                rec['target_price'] = None; rec['target_upside'] = None

            rt = ad.get('rating') or {}
            buy = (rt.get('RATING_BUY_NUM') or 0) + (rt.get('RATING_ADD_NUM') or 0)
            neu = rt.get('RATING_NEUTRAL_NUM') or 0
            sell = (rt.get('RATING_REDUCE_NUM') or 0) + (rt.get('RATING_SALE_NUM') or 0)
            tot_r = buy + neu + sell
            rec['rating'] = {
                'label': rt.get('COMPRE_RATING') or '—', 'total': tot_r,
                'buy': rt.get('RATING_BUY_NUM') or 0, 'add': rt.get('RATING_ADD_NUM') or 0,
                'neutral': neu, 'sell': sell,
                'bull_pct': round(buy / tot_r * 100.0, 0) if tot_r > 0 else None,
            }
            rs = ad.get('rev_series') or []
            rec['rev_series'] = rs
            if len(rs) >= 2 and rs[0][1] and abs(rs[0][1]) > 0.02:
                rec['eps_rev_chg'] = round((rs[-1][1] / rs[0][1] - 1.0) * 100.0, 2)
                rec['eps_rev_first'] = rs[0][1]; rec['eps_rev_latest'] = rs[-1][1]; rec['eps_rev_months'] = len(rs)
            else:
                rec['eps_rev_chg'] = None

        else:
            # HK Share: Yahoo Finance PRIMARY for CY26E/27E Revenue, EPS, Growth, Target Price, 30D Revisions! ETNet for CY28E & DPS
            hd = hk_data.get(c) or {}
            hist = hd.get('hist') or []
            ann = [h for h in hist if h.get('dtype') == '001'][:5]
            ann.reverse()
            latest_q = hist[0] if hist else {}
            latest_ann = ann[-1] if ann else latest_q
            rec['hist_annual'] = ann
            ocf_ni = latest_ann.get('ocf_ni') or latest_q.get('ocf_ni')
            rec['latest_fin'] = {
                'period': latest_q.get('date', '')[:7], 'ann_period': latest_ann.get('date', '')[:4],
                'rev_yoy': latest_q.get('rev_yoy') if latest_q.get('rev_yoy') is not None else latest_ann.get('rev_yoy'),
                'ni_yoy': latest_q.get('ni_yoy') if latest_q.get('ni_yoy') is not None else latest_ann.get('ni_yoy'),
                'gm': latest_q.get('gm') or latest_ann.get('gm'), 'nm': latest_q.get('nm') or latest_ann.get('nm'),
                'roe': latest_ann.get('roe') or latest_q.get('roe') or qq.get('roe_em'),
                'roic': latest_ann.get('roic'),
                'debt_ratio': latest_q.get('debt_ratio') or latest_ann.get('debt_ratio'),
                'inv_days': latest_ann.get('inv_days') or latest_q.get('inv_days'),
                'ar_days': latest_ann.get('ar_days') or latest_q.get('ar_days'),
                'ocf': latest_ann.get('ocf'), 'fcf': yf.get('fcf_yi'),
                'ocf_ni': round(ocf_ni, 2) if ocf_ni is not None else None,
                'fcf_yield': round(yf['fcf_yi'] * yf_fx / mcap * 100.0, 2) if (yf.get('fcf_yi') is not None and mcap and mcap > 0) else None,
            }
            rec['dps'] = latest_q.get('dps_hkd') or latest_ann.get('dps_hkd')
            div_yield = latest_q.get('div_yield') or latest_ann.get('div_yield')
            if (div_yield is None or div_yield > 20) and rec['dps'] and price and price > 0:
                div_yield = round(rec['dps'] / price * 100.0, 2)
            rec['div_yield'] = round(div_yield, 2) if (div_yield is not None and 0 <= div_yield <= 20) else None
            rec['payout'] = latest_ann.get('payout') or latest_q.get('payout')
            sh = latest_q.get('shares') or (round(mcap / price, 3) if mcap and price else None)
            rec['shares'] = sh
            rec['pe_ttm'] = latest_q.get('pe_ttm') or qq.get('pe_ttm_qt')
            if latest_q.get('pb_ttm') and latest_q['pb_ttm'] > 0 and rec['pb'] is None: rec['pb'] = latest_q['pb_ttm']

            et_fx = USD_TO_HKD if c in USD_HK_CODES else (1.0 if c in HKD_HK_CODES else CNY_TO_HKD)
            et = hd.get('et_summary') or {}
            prev_ni_hkd = latest_ann.get('ni')
            prev_rev_hkd = latest_ann.get('rev')
            for yr in ('2026', '2027', '2028'):
                yfy = yf_by_cy.get(yr) or {}
                ey = et.get(yr) or {}
                # Yahoo Finance PRIMARY for EPS & Revenue & Growth; ETNet fallback
                eps_hkd = yfy.get('eps') if yfy.get('eps') is not None else (round(ey['eps'] * et_fx, 3) if ey.get('eps') is not None else None)
                rev_hkd = yfy.get('rev')
                rev_g = yfy.get('rev_g')
                ni_g = yfy.get('eps_g')
                ni_hkd = round(eps_hkd * sh, 2) if (eps_hkd is not None and sh) else (round(ey['ni'] * et_fx, 2) if ey.get('ni') is not None else None)
                # For 2028E (where YF has no +2y), use ETNet EPS/NI & extrapolate rev cleanly
                if yr == '2028':
                    if ey.get('eps') is not None: eps_hkd = round(ey['eps'] * et_fx, 3)
                    if ey.get('ni') is not None: ni_hkd = round(ey['ni'] * et_fx, 2)
                    if ni_hkd is not None and prev_ni_hkd and prev_ni_hkd > 0:
                        ni_g = round((ni_hkd / prev_ni_hkd - 1.0) * 100.0, 1)
                    if prev_rev_hkd and ni_g is not None:
                        rev_g = round(clamp(ni_g * 0.75, -15.0, 35.0), 1)
                        rev_hkd = round(prev_rev_hkd * (1.0 + rev_g / 100.0), 1)
                if ni_g is None and ni_hkd is not None and prev_ni_hkd and prev_ni_hkd > 0:
                    ni_g = round((ni_hkd / prev_ni_hkd - 1.0) * 100.0, 1)
                if rev_hkd is None:
                    rev_hkd = prev_rev_hkd
                pe = round(price / eps_hkd, 1) if (price and eps_hkd and eps_hkd > 0) else None
                ps = round(mcap / rev_hkd, 2) if (mcap and rev_hkd and rev_hkd > 0) else None
                dps_hkd = round(ey['dps'] * et_fx, 3) if ey.get('dps') is not None else None
                dy_yr = round(dps_hkd / price * 100.0, 2) if (dps_hkd and price and price > 0 and dps_hkd / price < 0.20) else rec['div_yield']
                rec['years'][yr] = {
                    'eps': eps_hkd, 'rev': rev_hkd, 'ni': ni_hkd,
                    'rev_growth': rev_g, 'ni_growth': ni_g,
                    'roe': rec['latest_fin'].get('roe'), 'pe': pe, 'ps': ps, 'pb': rec['pb'],
                    'div_yield': dy_yr, 'n': yfy.get('n') or yf.get('n_analysts') or (hd.get('et_rating') or {}).get('total'),
                    'src': 'Yahoo Finance' if yfy.get('eps') is not None else 'ETNet',
                }
                if ni_hkd is not None: prev_ni_hkd = ni_hkd
                if rev_hkd is not None: prev_rev_hkd = rev_hkd

            rec['yf_em_diff'] = None
            # Target Price: prefer Yahoo Finance tgt_mean (or foreign-ratings median), fallback ETNet
            tp = yf.get('tgt_mean') or ((fr.get('tp') or {}).get('median') if fr else None) or hd.get('et_target')
            if tp and price and (0.35 * price <= tp <= 3.0 * price):
                rec['target_price'] = round(tp, 2)
                rec['target_upside'] = round((tp / price - 1.0) * 100.0, 1)
            else:
                rec['target_price'] = None; rec['target_upside'] = None

            ert = hd.get('et_rating') or {}
            tot_r = ert.get('total') or 0
            yf_rk = yf.get('rec_key') or ''
            rk_map = {'strong_buy': '强力买入', 'buy': '买入', 'hold': '持有', 'underperform': '减持', 'sell': '卖出'}
            rec['rating'] = {
                'label': rk_map.get(yf_rk) or ('买入' if tot_r and ert.get('buy', 0) / tot_r >= 0.7 else '增持'),
                'total': yf.get('n_analysts') or tot_r,
                'buy': ert.get('buy') or 0, 'add': 0, 'neutral': ert.get('neutral') or 0, 'sell': ert.get('sell') or 0,
                'bull_pct': round(ert.get('buy', 0) / tot_r * 100.0, 0) if tot_r > 0 else (85.0 if yf_rk in ('strong_buy', 'buy') else (50.0 if yf_rk == 'hold' else None)),
            }
            rec['rev_series'] = []; rec['eps_rev_chg'] = None

        # Total Shareholder Yield = Dividend Yield + Buyback Yield!
        rec['total_yield'] = round((rec.get('div_yield') or 0.0) + bb_yield, 2) if (rec.get('div_yield') is not None or bb_yield > 0) else None
        rec['div_spread'] = round(rec['total_yield'] - cgb10, 2) if rec['total_yield'] is not None else None

        # Unified CY27E / CY28E growth
        y26, y27, y28 = rec['years']['2026'], rec['years']['2027'], rec['years']['2028']
        g27 = y27.get('ni_growth')
        if g27 is None and y26.get('ni') and y27.get('ni') and y26['ni'] > 0:
            g27 = round((y27['ni'] / y26['ni'] - 1.0) * 100.0, 1); y27['ni_growth'] = g27
        g28 = y28.get('ni_growth')
        if g28 is None and y27.get('ni') and y28.get('ni') and y27['ni'] > 0:
            g28 = round((y28['ni'] / y27['ni'] - 1.0) * 100.0, 1); y28['ni_growth'] = g28
        rec['ni_g27'] = g27; rec['ni_g28'] = g28
        rec['peg'] = round(y26['pe'] / g27, 2) if (y26.get('pe') and y26['pe'] > 0 and g27 and g27 > 2) else None

        km = compute_kline_metrics(klines.get(c), rec.get('pe_ttm') or y26.get('pe'), g27)
        rec['kline'] = km
        if rec.get('pe_pct_3y') is None:
            rec['pe_pct_3y'] = km.get('pe_pct_syn'); rec['pe_med_3y'] = km.get('pe_med_syn')

        # Fixed Gordon DDM (using actual DPS, r=8.5%)
        dy = rec.get('div_yield')
        dps_actual = rec.get('dps') or (price * dy / 100.0 if (price and dy and dy > 0) else None)
        if dps_actual and dps_actual > 0 and price and price > 0 and (dy or 0) >= 1.5:
            g_perp = clamp((g27 or 6.0) * 0.25, 1.5, 4.5) / 100.0
            fair_ddm = round(dps_actual * (1.0 + g_perp) / (0.085 - g_perp), 2)
            rec['ddm'] = {'dps': round(dps_actual, 2), 'fair': fair_ddm, 'upside': round(clamp((fair_ddm / price - 1.0) * 100.0, -70.0, 120.0), 1), 'r': 8.5, 'g': round(g_perp * 100.0, 1)}
        else:
            rec['ddm'] = None

        anchors = []
        if rec.get('target_upside') is not None:
            anchors.append((clamp(rec['target_upside'], -45.0, 80.0), 0.45))
        if rec.get('pe_med_3y') and y27.get('eps') and y27['eps'] > 0 and price:
            fair_px_pe = clamp(rec['pe_med_3y'], 10.0, 35.0) * y27['eps']
            rec['pe_fair_px'] = round(fair_px_pe, 2)
            anchors.append((clamp((fair_px_pe / price - 1.0) * 100.0, -45.0, 80.0), 0.35))
        if rec.get('ddm') and (dy or 0) >= 2.8:
            anchors.append((clamp(rec['ddm']['upside'], -40.0, 60.0), 0.20))
        rec['implied_upside'] = round(weighted_avg(anchors), 1) if anchors else None

        stocks[c] = rec
    return stocks

def score_stocks(stocks):
    sec_gm_med = {sec: med([r['latest_fin'].get('gm') for r in stocks.values() if r['sector'] == sec and r['latest_fin'].get('gm')], 1) or 30.0 for sec in SECTOR_ORDER}

    for c, r in stocks.items():
        lf, y26, y27, km, fd, l3 = r['latest_fin'], r['years']['2026'], r['years']['2027'], r['kline'], r['funds'], r['l3']
        fo, yfm = r['forensic'], r['yf_meta']

        # --- Pillar 1: Growth (25%, Yahoo Finance primary for HK, dual-verified for A) ---
        g27, g28 = r.get('ni_g27'), r.get('ni_g28')
        rev_g27 = y27.get('rev_growth')
        turnaround = (y26.get('ni') is not None and y26['ni'] <= 0 and y27.get('ni') is not None and y27['ni'] > 0)
        s_g27 = 72.0 if turnaround else linmap(g27, -15.0, 35.0, 12.0, 96.0)
        s_rg27 = linmap(rev_g27, -10.0, 25.0, 18.0, 94.0)
        s_g28 = linmap(g28, -5.0, 28.0, 20.0, 95.0)
        s_revy = linmap(lf.get('rev_yoy'), -15.0, 30.0, 15.0, 95.0)
        growth_score = weighted_avg([(s_g27, 0.42), (s_rg27, 0.23), (s_g28, 0.15), (s_revy, 0.20)])

        # --- Pillar 2: Fundamental, Cashflow & Forensic Quality (25%) ---
        roe = y26.get('roe') if y26.get('roe') is not None else lf.get('roe')
        s_roe = linmap(roe, 0.0, 26.0, 15.0, 96.0)
        gm = lf.get('gm')
        s_gm = linmap(gm - sec_gm_med[r['sector']], -18.0, 22.0, 25.0, 95.0) if gm is not None else None
        ocf_ni = lf.get('ocf_ni')
        s_ocf = None if ocf_ni is None else (95.0 if ocf_ni >= 1.1 else (80.0 if ocf_ni >= 0.85 else (58.0 if ocf_ni >= 0.55 else (32.0 if ocf_ni >= 0 else 15.0))))
        debt = lf.get('debt_ratio')
        s_debt = linmap(debt, 80.0, 20.0, 18.0, 94.0)
        # Forensic adjustments: sales expense control & Baijiu contract liabilities
        s_for = 65.0
        se_chg = fo.get('sale_exp_chg')
        if se_chg is not None:
            if se_chg >= 3.0: s_for -= 22.0
            elif se_chg >= 1.5: s_for -= 10.0
            elif se_chg <= -1.0: s_for += 15.0
        cl_yoy = fo.get('contract_liab_yoy')
        if '白酒' in r['sub_track'] and cl_yoy is not None:
            if cl_yoy <= -30.0: s_for -= 20.0
            elif cl_yoy <= -15.0: s_for -= 10.0
            elif cl_yoy >= 10.0: s_for += 15.0
        s_for = clamp(s_for, 15.0, 95.0)
        quality_score = weighted_avg([(s_roe, 0.34), (s_ocf, 0.25), (s_gm, 0.16), (s_debt, 0.13), (s_for, 0.12)])

        # --- Pillar 3: Valuation, EV/EBITDA & Total Shareholder Yield (25%) ---
        pe_pct = r.get('pe_pct_3y')
        s_pepct = linmap(pe_pct, 90.0, 10.0, 15.0, 96.0)
        pe26, pe27 = y26.get('pe'), y27.get('pe')
        pe_use = pe27 if (turnaround and pe27) else pe26
        s_peabs = linmap(pe_use, 42.0, 9.0, 15.0, 95.0) if (pe_use and pe_use > 0) else (20.0 if (y26.get('ni') or 0) < 0 and not turnaround else None)
        s_eveb = linmap(r.get('ev_ebitda'), 26.0, 6.0, 18.0, 95.0) if r.get('ev_ebitda') else None
        peg = r.get('peg')
        s_peg = linmap(peg, 2.8, 0.55, 18.0, 95.0) if (peg and peg > 0) else None
        # Total Shareholder Yield (Dividend + Buyback)!
        ty = r.get('total_yield')
        s_ty = linmap(ty, 0.0, 6.5, 26.0, 97.0) if ty is not None else 34.0
        s_up = linmap(r.get('implied_upside'), -20.0, 45.0, 15.0, 95.0)
        val_score = weighted_avg([(s_pepct, 0.22), (s_peabs, 0.18), (s_eveb, 0.14), (s_peg, 0.14), (s_ty, 0.20), (s_up, 0.12)])

        # --- Pillar 4: Consensus Revision (Yahoo Finance 30D Up/Down + Eastmoney Monthly!) (15%) ---
        rev_chg = r.get('eps_rev_chg')
        s_em_rev = linmap(rev_chg, -22.0, 12.0, 20.0, 94.0) if rev_chg is not None else None
        s_yf_rev = linmap(yfm.get('rev_net'), -100.0, 100.0, 22.0, 94.0) if yfm.get('rev_net') is not None else None
        s_tp = linmap(r.get('target_upside'), 0.0, 55.0, 26.0, 88.0) if r.get('target_upside') is not None else None
        s_act = linmap(lf.get('ni_yoy'), -25.0, 35.0, 22.0, 88.0) if lf.get('ni_yoy') is not None else None
        rev_score = weighted_avg([(s_em_rev, 0.35), (s_yf_rev, 0.30), (s_tp, 0.20), (s_act, 0.15)])

        # --- Pillar 5: Positioning, Flows & Technicals (10%) ---
        dn = fd.get('dn') or 0
        s_fund_chg = linmap(dn, -12, 12, 25.0, 90.0) if (fd.get('n', 0) > 0 or dn != 0) else None
        s_crowd = linmap(fd.get('crowd_pct'), 95.0, 15.0, 30.0, 82.0) if fd.get('crowd_pct') is not None else None
        s_hkc = linmap(l3.get('hkc20'), -1.5, 1.5, 25.0, 92.0) if (l3 and l3.get('hkc20') is not None) else None
        s_short = linmap(l3.get('sr'), 35.0, 5.0, 25.0, 88.0) if (l3 and l3.get('sr') is not None) else None
        s_tech = linmap(km.get('ret_3m'), -30.0, 25.0, 28.0, 82.0)
        flow_score = weighted_avg([(s_fund_chg, 0.30), (s_crowd, 0.20), (s_hkc, 0.25), (s_short, 0.20), (s_tech, 0.25)])

        total = round(growth_score * 0.25 + quality_score * 0.25 + val_score * 0.25 + rev_score * 0.15 + flow_score * 0.10, 1)

        # Fundamental Red Flags (now includes Sales Expense spike & Baijiu Contract Liab collapse!)
        red_flags = []
        if (y26.get('ni') is not None and y26['ni'] < 0) and not turnaround:
            red_flags.append('CY26E仍处亏损且27年未明确扭亏')
        if pe26 and pe26 > 60 and (g27 is None or g27 < 25):
            red_flags.append('估值偏高(PE {:.0f}×)与盈利增速不匹配'.format(pe26))
        if ocf_ni is not None and ocf_ni < 0.45 and r['sector'] != '农林牧渔' and '黄金' not in r['sub_track']:
            red_flags.append('现金流偏弱(OCF/净利={:.2f})'.format(ocf_ni))
        if rev_chg is not None and rev_chg < -15.0:
            red_flags.append('内资2026E一致预期大幅下修({:+.1f}%)'.format(rev_chg))
        if yfm.get('dn30', 0) >= 6 and (yfm.get('rev_net') or 0) <= -50:
            red_flags.append('Yahoo外资近30日集中下修({}上/{}下)'.format(yfm['up30'], yfm['dn30']))
        if debt is not None and debt > 75.0:
            red_flags.append('资产负债率偏高({:.1f}%)'.format(debt))
        if l3 and l3.get('sr') and l3['sr'] > 32.0:
            red_flags.append('港股沽空比率较高({:.1f}%)'.format(l3['sr']))
        if roe is not None and roe < 5.0 and not turnaround:
            red_flags.append('资本回报偏弱(ROE {:.1f}%)'.format(roe))
        if se_chg is not None and se_chg >= 3.0:
            red_flags.append('销售费用率同比大增({:+.1f}pp，警惕获客内卷)'.format(se_chg))
        if fo.get('inv_yoy') is not None and fo['inv_yoy'] > 28.0 and (lf.get('rev_yoy') or 0) < 5.0 and r['sector'] != '农林牧渔':
            red_flags.append('存货同比+{:.0f}%远高于营收，警惕库存积压'.format(fo['inv_yoy']))

        severe_flag = (len(red_flags) >= 2) or (y26.get('ni') is not None and y26['ni'] < 0 and not turnaround)
        if total >= 69.0 and quality_score >= 64.0 and val_score >= 58.0 and (roe is None or roe >= 10.0) and not red_flags:
            rating_code, rating_label, rating_tone = 'strong_buy', '强烈推荐', 'r-sbuy'
        elif total >= 63.5 and quality_score >= 55.0 and (roe is None or roe >= 6.0) and not severe_flag:
            rating_code, rating_label, rating_tone = 'buy', '买入', 'r-buy'
        elif total >= 56.0 and not severe_flag:
            rating_code, rating_label, rating_tone = 'accumulate', '增持', 'r-acc'
        elif total >= 47.0 and not (severe_flag and total < 52.0):
            rating_code, rating_label, rating_tone = 'hold', '中性观察', 'r-hold'
        else:
            rating_code, rating_label, rating_tone = 'avoid', '谨慎回避', 'r-avoid'

        # Strategy Tags
        tags = []
        if (ty or 0) >= 4.0 and (ocf_ni is None or ocf_ni >= 0.8):
            tags.append('高股东回报')
        if r['buyback_yield'] >= 1.2:
            tags.append('真金回购')
        if (g27 or 0) >= 14.0 and (peg is not None and 0 < peg <= 1.4) and (roe or 0) >= 12.0:
            tags.append('GARP成长')
        if (rev_chg or 0) >= 2.0 or (yfm.get('up30', 0) >= 3 and (yfm.get('rev_net') or 0) >= 35):
            tags.append('预期上修')
        if pe_pct is not None and pe_pct <= 25.0 and quality_score >= 58.0:
            tags.append('历史估值洼地')
        if (r.get('overseas_pct') or 0) >= 30.0:
            tags.append('全球化出海')
        if turnaround or (r['sector'] == '农林牧渔' and (g27 or 0) >= 30):
            tags.append('周期反转弹性')
        if red_flags:
            tags.append('风险提示')

        # Rich Bull / Risk / Action commentary incorporating v4 metrics!
        bull_pts, risk_pts = [], []
        if ty and ty >= 4.0:
            bb_part = ('（含回购 {:.2f}%）'.format(r['buyback_yield']) if r['buyback_yield'] >= 0.3 else '')
            bull_pts.append('高股东回报安全垫：总股东回报率 {:.2f}%{}，高出10Y国债 +{:.1f}pp'.format(ty, bb_part, r['div_spread'] or 0))
        if (r.get('overseas_pct') or 0) >= 30.0:
            bull_pts.append('出海第二曲线强劲：境外营收占比达 {:.1f}%，充分受益外需韧性（11月海关出口+30.2%）'.format(r['overseas_pct']))
        if pe_pct is not None and pe_pct <= 35.0 and pe26:
            ev_str = ('，EV/EBITDA仅 {:.1f}×'.format(r['ev_ebitda']) if r.get('ev_ebitda') else '')
            bull_pts.append('估值处历史洼地：CY26E PE {:.1f}×（近3年 {:.0f}% 分位）{}'.format(pe26, pe_pct, ev_str))
        if turnaround:
            bull_pts.append('周期盈利反转弹性：一致预期 CY27E 扭亏至 {:.1f} 亿，底部赔率突出'.format(y27['ni']))
        elif g27 and g27 >= 14.0:
            bull_pts.append('Yahoo/一致预期高增：CY27E 净利增速 {:+.1f}%{}，成长性居细分赛道前列'.format(g27, ('（PEG {:.2f}）'.format(peg) if peg else '')))
        if roe and roe >= 16.0:
            bull_pts.append('护城河与回报优异：ROE {:.1f}%、毛利率 {}%、OCF/净利 {}×'.format(roe, lf.get('gm') or '—', ocf_ni or '—'))
        if yfm.get('up30', 0) >= 3 and (yfm.get('rev_net') or 0) >= 35:
            bull_pts.append('外资一致预期上修：Yahoo近30日获 {} 次上修 vs {} 次下修，景气趋势向上'.format(yfm['up30'], yfm['dn30']))
        if r.get('target_upside') and r['target_upside'] >= 20.0:
            bull_pts.append('机构目标价空间显著：Yahoo一致目标价 {:.1f}（隐含 {:+.1f}% 空间）'.format(r['target_price'], r['target_upside']))
        if not bull_pts:
            bull_pts.append('作为「{}」细分赛道代表标的，具备一定规模与渠道基础，等待景气或估值催化'.format(r['sub_track']))

        for rf in red_flags: risk_pts.append(rf)
        if '白酒' in r['sub_track'] and cl_yoy is not None and cl_yoy <= -25.0:
            risk_pts.append('蓄水池收缩警示：最新合同负债 {:.1f} 亿（同比 {:+.1f}%），反映渠道打款偏谨慎'.format(fo['contract_liab'], cl_yoy))
        if r.get('yf_em_diff') is not None and r['yf_em_diff'] <= -8.0:
            risk_pts.append('内外资预期分歧：Yahoo外资26E EPS较国内券商低 {:.1f}%，警惕业绩低于内资预期'.format(abs(r['yf_em_diff'])))
        if pe_pct is not None and pe_pct >= 75.0:
            risk_pts.append('估值分位偏高（近3年 {:.0f}% 分位），业绩若不及预期存在杀估值风险'.format(pe_pct))
        if lf.get('rev_yoy') is not None and lf['rev_yoy'] < 0:
            risk_pts.append('最新财报营收同比下滑 ({:+.1f}%)，终端动销仍待修复'.format(lf['rev_yoy']))
        if not risk_pts:
            sec_def_risk = {
                '食品饮料': '关注批价、原材料波动与终端动销节奏',
                '家用电器': '关注以旧换新高基数与海外关税/汇率扰动',
                '纺织服装': '关注终端零售折扣与海外品牌补库周期',
                '商贸零售': '关注行业竞争补贴及金价大幅波动风险',
                '化妆品': '关注抖音流量获客成本攀升与大促竞争',
                '社会服务': '关注客单价/RevPAR修复斜率不及预期',
                '轻工制造': '关注地产竣工修复斜率与纸浆成本反弹',
                '农林牧渔': '关注猪禽价格周期波动与产能去化节奏',
            }
            risk_pts.append(sec_def_risk[r['sector']])

        action_map = {
            'strong_buy': '核心重仓/首选配置：基本面、总股东回报与一致预期共振，建议作为「{}」首选标的积极配置。'.format(r['sub_track']),
            'buy': '逢低买入配置：综合性价比突出，结合回调窗口分批建仓，重点跟踪季度营收、销售费用率与现金流兑现。',
            'accumulate': '结构性增持/持有：具备估值底或股东回报支撑，建议标配持有，等待更强业绩上修催化加仓。',
            'hold': '中性观察：当前胜率或赔率不够突出，建议纳入观察池，等待估值回落或基本面拐点确认。',
            'avoid': '谨慎回避：触发基本面/估值/费用内卷或预期下修红灯，建议规避或待风险充分出清后重估。',
        }
        one_liner = '{}｜{}分｜{}'.format(rating_label, total, bull_pts[0].split('：')[0] + '；防' + risk_pts[0].split('：')[0])

        r['scores'] = {'total': total, 'growth': growth_score, 'quality': quality_score, 'val': val_score, 'rev': rev_score, 'flow': flow_score}
        r['rec'] = {'code': rating_code, 'label': rating_label, 'tone': rating_tone, 'tags': tags, 'red_flags': red_flags,
                    'one_liner': one_liner, 'bull': bull_pts[:3], 'risk': risk_pts[:3], 'action': action_map[rating_code]}

def compute_real_corr_matrix(stocks, klines):
    all_dates = set()
    for s in stocks.values():
        kl = klines.get(s['code'])
        if kl and len(kl['dates']) > 120: all_dates.update(kl['dates'][-240:])
    common_dates = sorted(all_dates)[-220:]
    sec_rets = {}
    for sec in SECTOR_ORDER:
        by_date = defaultdict(list)
        for s in stocks.values():
            if s['sector'] != sec: continue
            kl = klines.get(s['code'])
            if not kl: continue
            ds, cs = kl['dates'], kl['close']
            for i in range(1, len(ds)):
                if cs[i - 1] > 0: by_date[ds[i]].append(cs[i] / cs[i - 1] - 1.0)
        sec_rets[sec] = [sum(by_date[d]) / len(by_date[d]) if by_date.get(d) else 0.0 for d in common_dates]
    def pearson(x, y):
        mx, my = sum(x) / len(x), sum(y) / len(y)
        num = sum((a - mx) * (b - my) for a, b in zip(x, y))
        dx = math.sqrt(sum((a - mx) ** 2 for a in x)); dy = math.sqrt(sum((b - my) ** 2 for b in y))
        return round(num / (dx * dy), 2) if (dx > 0 and dy > 0) else 0.0
    return [[1.0 if a == b else pearson(sec_rets[a], sec_rets[b]) for b in SECTOR_ORDER] for a in SECTOR_ORDER]

def build_sector_conclusions(stocks, futures, repo, retail_latest, macro_v4):
    cgb10 = (repo.get('macro') or {}).get('CN_CGB10', {}).get('last') or 1.56
    fund_secs = (repo.get('funds') or {}).get('sectors') or {}
    exp_last = (macro_v4.get('exports_yoy') or [[None, 10.0]])[-1][1]
    hp_last = (macro_v4.get('house_sec') or [[None, 0.0]])[-1][1]
    out = {}

    for sec in SECTOR_ORDER:
        rows = [r for r in stocks.values() if r['sector'] == sec]
        pe26 = med([r['years']['2026']['pe'] for r in rows if r['years']['2026']['pe'] and 0 < r['years']['2026']['pe'] < 120])
        pe27 = med([r['years']['2027']['pe'] for r in rows if r['years']['2027']['pe'] and 0 < r['years']['2027']['pe'] < 120])
        pe_pct = med([r.get('pe_pct_3y') for r in rows if r.get('pe_pct_3y') is not None])
        ev_eb = med([r.get('ev_ebitda') for r in rows if r.get('ev_ebitda') is not None])
        g27 = med([r.get('ni_g27') for r in rows if r.get('ni_g27') is not None and -80 < r['ni_g27'] < 250])
        roe = med([r['years']['2026'].get('roe') or r['latest_fin'].get('roe') for r in rows])
        gm = med([r['latest_fin'].get('gm') for r in rows])
        ocf_ni = med([r['latest_fin'].get('ocf_ni') for r in rows], 2)
        div_y = med([r.get('div_yield') for r in rows if r.get('div_yield') is not None], 2)
        tot_y = med([r.get('total_yield') for r in rows if r.get('total_yield') is not None], 2)
        ov_avg = mean_safe([r.get('overseas_pct') or 0.0 for r in rows], 1)
        chg = med([r.get('chg') for r in rows], 2)
        ytd = med([r['kline'].get('ytd') for r in rows if r['kline'].get('ytd') is not None], 1)

        revs = [r['eps_rev_chg'] for r in rows if r.get('eps_rev_chg') is not None]
        rev_up = sum(1 for x in revs if x > 0.5); rev_dn = sum(1 for x in revs if x < -0.5)
        rev_net = round((rev_up - rev_dn) / len(revs) * 100.0, 1) if revs else 0.0
        yf_up = sum(r['yf_meta'].get('up30', 0) for r in rows)
        yf_dn = sum(r['yf_meta'].get('dn30', 0) for r in rows)
        yf_net = round((yf_up - yf_dn) / (yf_up + yf_dn) * 100.0, 1) if (yf_up + yf_dn) > 0 else 0.0

        rmap = SECTOR_RETAIL_MAP.get(sec) or []
        ret_yoy_avg = mean_safe([retail_latest[k]['latest'] for k in rmap if k in retail_latest], 1)
        cost_sigs = [futures[sym]['chg_3m'] * d for sym, d in (SECTOR_FUT_MAP.get(sec) or []) if sym in futures and futures[sym].get('chg_3m') is not None]
        cost_tailwind = mean_safe(cost_sigs, 1)

        # Macro export & housing boost based on true sector exposure!
        macro_boost = None
        if ov_avg and ov_avg >= 18.0:
            macro_boost = linmap(exp_last, -10.0, 30.0, 35.0, 88.0)
        elif sec in ('轻工制造', '家用电器'):
            macro_boost = linmap(hp_last, -8.0, 4.0, 28.0, 78.0)

        fs = fund_secs.get(sec) or {}
        crowd, qoq_fund = fs.get('crowd_pct'), fs.get('qoq_pct')

        s_pros = weighted_avg([
            (linmap(g27, -5.0, 32.0, 20.0, 95.0), 0.42),
            (linmap(ret_yoy_avg, -10.0, 12.0, 20.0, 92.0), 0.25),
            (linmap(cost_tailwind, -18.0, 18.0, 25.0, 90.0), 0.18),
            (macro_boost, 0.15),
        ])
        s_rev = weighted_avg([
            (linmap(rev_net, -80.0, 60.0, 20.0, 92.0), 0.35),
            (linmap(yf_net, -80.0, 80.0, 20.0, 92.0), 0.35),
            (mean_safe([r['scores']['rev'] for r in rows]), 0.30),
        ])
        s_qual = weighted_avg([
            (linmap(roe, 4.0, 22.0, 20.0, 95.0), 0.42),
            (linmap(ocf_ni, 0.4, 1.35, 22.0, 95.0), 0.33),
            (mean_safe([r['scores']['quality'] for r in rows]), 0.25),
        ])
        s_val = weighted_avg([
            (linmap(pe_pct, 85.0, 15.0, 18.0, 95.0), 0.30),
            (linmap(pe26, 30.0, 11.0, 20.0, 94.0), 0.25),
            (linmap(ev_eb, 22.0, 7.0, 20.0, 92.0), 0.15),
            (linmap(tot_y, 0.8, 5.5, 25.0, 96.0), 0.30),
        ])
        s_flow = weighted_avg([
            (linmap(crowd, 95.0, 15.0, 25.0, 88.0), 0.40),
            (linmap(qoq_fund, -35.0, 35.0, 22.0, 90.0), 0.30),
            (mean_safe([r['scores']['flow'] for r in rows]), 0.30),
        ])

        total = round(s_pros * 0.25 + s_rev * 0.20 + s_qual * 0.20 + s_val * 0.20 + s_flow * 0.15, 1)
        x_pros = round(s_pros * 0.6 + s_rev * 0.4, 1)
        y_val = round(s_val * 0.6 + s_qual * 0.4, 1)
        quad = ('高景气·高性价比黄金区' if (x_pros >= 58 and y_val >= 62) else
                ('高回报·低估防御区' if (x_pros < 58 and y_val >= 62) else
                 ('景气成长·精选个股区' if (x_pros >= 58 and y_val < 62) else '底部磨底·左侧观察区')))

        if total >= 61.8 and s_qual >= 68.0: stance, tone = '超配', 'p-buy'
        elif sec == '农林牧渔' and total >= 59.0: stance, tone = '战术左侧', 'p-hold'
        elif total >= 61.0: stance, tone = '标配偏多', 'p-buy'
        elif total >= 57.5: stance, tone = '标配', 'p-hold'
        else: stance, tone = '结构分化/精选', 'p-hold'

        ranked = sorted(rows, key=lambda x: x['scores']['total'], reverse=True)
        top_picks = [{'code': x['code'], 'name': x['name'], 'sub_track': x['sub_track'], 'score': x['scores']['total'],
                      'rating': x['rec']['label'], 'pe26': x['years']['2026']['pe'], 'g27': x['ni_g27'], 'div': x['total_yield']}
                     for x in ranked[:3]]
        avoid_list = [{'code': x['code'], 'name': x['name'], 'score': x['scores']['total'], 'rating': x['rec']['label']}
                      for x in ranked[-2:] if x['scores']['total'] < 53]

        by_track = defaultdict(list)
        for r in rows: by_track[r['sub_track']].append(r)
        tracks = []
        for tk, trs in by_track.items():
            t_score = mean_safe([x['scores']['total'] for x in trs], 1)
            tracks.append({
                'track': tk, 'n': len(trs), 'score': t_score,
                'pe26': med([x['years']['2026']['pe'] for x in trs if x['years']['2026']['pe'] and 0 < x['years']['2026']['pe'] < 120]),
                'g27': med([x['ni_g27'] for x in trs if x['ni_g27'] is not None and -80 < x['ni_g27'] < 250]),
                'roe': med([x['years']['2026'].get('roe') or x['latest_fin'].get('roe') for x in trs]),
                'div': med([x['total_yield'] for x in trs if x['total_yield'] is not None], 2),
                'stance': '重点超配' if t_score >= 66 else ('标配优选' if t_score >= 57 else ('结构观察' if t_score >= 48 else '谨慎回避')),
                'leader': sorted(trs, key=lambda x: x['scores']['total'], reverse=True)[0]['name'],
                'leader_score': sorted(trs, key=lambda x: x['scores']['total'], reverse=True)[0]['scores']['total'],
            })
        tracks.sort(key=lambda x: x['score'] or 0, reverse=True)

        out[sec] = {
            'sector': sec, 'id': SECTOR_ID[sec], 'en': SECTOR_EN[sec], 'n': len(rows),
            'pe26': pe26, 'pe27': pe27, 'pe_pct': pe_pct, 'ev_ebitda': ev_eb, 'growth': g27,
            'roe': roe, 'gm': gm, 'ocf_ni': ocf_ni, 'div': div_y, 'total_yield': tot_y,
            'div_spread': round(tot_y - cgb10, 2) if tot_y is not None else None,
            'overseas_avg': ov_avg, 'chg': chg, 'ytd': ytd,
            'rev_up': rev_up, 'rev_dn': rev_dn, 'yf_up': yf_up, 'yf_dn': yf_dn, 'yf_net': yf_net,
            'retail_yoy': ret_yoy_avg, 'cost_tailwind': cost_tailwind,
            'fund_val': fs.get('val_yi'), 'fund_qoq': qoq_fund, 'fund_crowd': crowd,
            'scores': {'total': total, 'pros': s_pros, 'rev': s_rev, 'qual': s_qual, 'val': s_val, 'flow': s_flow},
            'quad_x': x_pros, 'quad_y': y_val, 'quadrant': quad, 'stance': stance, 'tone': tone,
            'top_picks': top_picks, 'avoid_list': avoid_list, 'tracks': tracks,
        }
    return out

def build_model_portfolios(stocks):
    all_s = list(stocks.values())
    div_b = [r for r in all_s if (r.get('total_yield') or 0) >= 4.0 and (r['latest_fin'].get('ocf_ni') or 1.0) >= 0.85 and r['scores']['quality'] >= 58 and r['scores']['total'] >= 60]
    div_b.sort(key=lambda x: (x['scores']['total'] * 0.55 + (x['total_yield'] or 0) * 5.5), reverse=True)
    garp_b = [r for r in all_s if (r.get('ni_g27') or 0) >= 14.0 and r.get('peg') and 0 < r['peg'] <= 1.45 and r['scores']['quality'] >= 56 and r['scores']['total'] >= 62]
    garp_b.sort(key=lambda x: x['scores']['total'], reverse=True)
    exp_b = [r for r in all_s if (r.get('overseas_pct') or 0) >= 25.0 and r['scores']['total'] >= 58]
    exp_b.sort(key=lambda x: (x['scores']['total'] * 0.7 + (x['overseas_pct'] or 0) * 0.25), reverse=True)
    avoid_b = [r for r in all_s if r['rec']['code'] == 'avoid' or len(r['rec']['red_flags']) >= 2]
    avoid_b.sort(key=lambda x: x['scores']['total'])

    def pack(lst, limit=10):
        return [{
            'code': r['code'], 'name': r['name'], 'sector': r['sector'], 'sub_track': r['sub_track'],
            'mkt': '港股' if r['market'] == 'HK' else 'A股', 'price': r['price'],
            'pe26': r['years']['2026']['pe'], 'g27': r['ni_g27'], 'peg': r['peg'],
            'roe': r['years']['2026'].get('roe') or r['latest_fin'].get('roe'),
            'ocf_ni': r['latest_fin'].get('ocf_ni'), 'div': r['total_yield'], 'bb': r['buyback_yield'],
            'ov': r['overseas_pct'], 'pe_pct': r['pe_pct_3y'], 'score': r['scores']['total'],
            'rating': r['rec']['label'], 'tone': r['rec']['tone'], 'reason': r['rec']['one_liner'],
        } for r in lst[:limit]]

    return {'dividend': pack(div_b, 10), 'garp': pack(garp_b, 10), 'overseas': pack(exp_b, 10), 'avoid': pack(avoid_b, 10)}

def main():
    quotes, klines, a_data, hk_data, futures, repo, legacy, v4 = load_all()
    retail_latest = extract_retail_latest(legacy)
    stocks = build_stock_records(quotes, klines, a_data, hk_data, repo, v4)
    score_stocks(stocks)
    sectors = build_sector_conclusions(stocks, futures, repo, retail_latest, v4.get('macro_v4') or {})
    corr_matrix = compute_real_corr_matrix(stocks, klines)
    portfolios = build_model_portfolios(stocks)

    out = {
        'asof': (__import__('datetime').datetime.now(__import__('datetime').timezone(__import__('datetime').timedelta(hours=8)))).strftime('%Y-%m-%d'), 'n_stocks': len(stocks),
        'n_a': sum(1 for r in stocks.values() if r['market'] == 'A'),
        'n_hk': sum(1 for r in stocks.values() if r['market'] == 'HK'),
        'stocks': stocks, 'sectors': sectors, 'corr_matrix': corr_matrix,
        'portfolios': portfolios, 'retail_latest': retail_latest,
    }
    json.dump(out, open(os.path.join(CACHE_DIR, 'analytics_v3.json'), 'w', encoding='utf-8'), ensure_ascii=False)

    print('=== v4: 8 SUBSECTORS RANKED BY SCORE ===')
    for sec, s in sorted(sectors.items(), key=lambda kv: kv[1]['scores']['total'], reverse=True):
        print('{:6s} | {:6s} | {:4.1f} (pros={:4.1f} rev={:4.1f} qual={:4.1f} val={:4.1f} flow={:4.1f}) | PE26={} EV={} G27={}% TotY={}% Ov={}% | TOP: {}'.format(
            sec, s['stance'], s['scores']['total'], s['scores']['pros'], s['scores']['rev'], s['scores']['qual'],
            s['scores']['val'], s['scores']['flow'], s['pe26'], s['ev_ebitda'], s['growth'], s['total_yield'], s['overseas_avg'],
            ', '.join(x['name'] for x in s['top_picks'])))
    from collections import Counter
    print('\n=== v4 RATING DISTRIBUTION ===', Counter(r['rec']['label'] for r in stocks.values()))
    print('\n=== v4 TOP 12 STOCKS ===')
    for r in sorted(stocks.values(), key=lambda x: x['scores']['total'], reverse=True)[:12]:
        print('{:10s} {:6s} | {:4s} {:4.1f} | PE26={:<5} EV={:<4} G27={:<5} TotY={:<5} BB={:<4} YF30D={}/{} | {}'.format(
            r['name'], r['sector'], r['rec']['label'], r['scores']['total'],
            str(r['years']['2026']['pe']), str(r['ev_ebitda']), str(r['ni_g27']), str(r['total_yield']),
            str(r['buyback_yield']), r['yf_meta']['up30'], r['yf_meta']['dn30'], ','.join(r['rec']['tags'])))
    print('\n=== v4 BOTTOM 8 (AVOID) ===')
    for r in sorted(stocks.values(), key=lambda x: x['scores']['total'])[:8]:
        print('{:10s} {:6s} | {:4s} {:4.1f} | FLAGS={}'.format(r['name'], r['sector'], r['rec']['label'], r['scores']['total'], '; '.join(r['rec']['red_flags'])))

if __name__ == '__main__':
    main()
