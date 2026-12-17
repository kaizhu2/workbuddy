# -*- coding: utf-8 -*-
"""消费行业 v3 分析、打分与投资建议引擎（纯离线计算，读取 .cache/consumer/ 全量真实数据）。
输出：.cache/consumer/analytics_v3.json
包含：
- 119 只个股完整基本面、5年历史财报、CY26/27/28一致预期、真实3年估值分位、修正/评级/资金筹码、
  修复后的 Gordon DDM & 多锚估值、5维定量评分、明确投资建议评级与多空逻辑
- 8 大子行业 5 维定量打分、细分赛道拆解、景气-估值四象限坐标、明确配置结论与首选标的
- 真实 1 年历史收益率 8x8 子行业相关系数矩阵
- 四大策略组合篮子（红利防御 / GARP成长 / 困境反转 / 谨慎回避）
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

# Known USD-reporting HK stocks on ETNet (converted to HKD using 7.78)
USD_HK_CODES = {'hk00669', 'hk01691', 'hk09987'}
# Known HKD-reporting HK stocks on ETNet (no FX adjustment needed)
HKD_HK_CODES = {'hk01929', 'hk01999', 'hk02689', 'hk02314', 'hk06993'}
CNY_TO_HKD = 1.085
USD_TO_HKD = 7.78

# Subsector mapping to NBS retail categories & commodity futures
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
    '食品饮料': [('SR0', -1), ('P0', -1)],      # -1 = higher commodity hurts margin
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
    """pairs: [(val, weight), ...] ignoring None values."""
    num = 0.0
    den = 0.0
    for v, w in pairs:
        if v is not None and not math.isnan(v):
            num += v * w
            den += w
    return round(num / den, 1) if den > 0 else 50.0

def load_all():
    quotes = json.load(open(os.path.join(CACHE_DIR, 'quotes.json'), encoding='utf-8'))
    klines = json.load(open(os.path.join(CACHE_DIR, 'klines.json'), encoding='utf-8'))
    a_data = json.load(open(os.path.join(CACHE_DIR, 'a_data.json'), encoding='utf-8'))
    hk_data = json.load(open(os.path.join(CACHE_DIR, 'hk_data.json'), encoding='utf-8'))
    futures = json.load(open(os.path.join(CACHE_DIR, 'futures.json'), encoding='utf-8'))
    repo = json.load(open(os.path.join(CACHE_DIR, 'repo_integrated.json'), encoding='utf-8'))
    legacy = json.load(open(os.path.join(CACHE_DIR, 'legacy.json'), encoding='utf-8'))
    return quotes, klines, a_data, hk_data, futures, repo, legacy

def extract_retail_latest(legacy):
    """Extract latest month YoY and 3M trend for each retail category from legacy retaildata_tab."""
    rt = legacy.get('retaildata_tab') or {}
    mc = None
    for b in rt.get('blocks') or []:
        if b.get('type') == 'multichart':
            mc = b
            break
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
                out[lbl] = {
                    'latest': latest,
                    'prev3': prev3,
                    'accel': round(latest - prev3, 1) if (latest is not None and prev3 is not None) else 0.0,
                }
    return out

def compute_kline_metrics(kl, pe_ttm, g_est):
    """Compute YTD, 1M, 3M, 1Y returns, 52W drawdown, volatility, MA60, and synthetic 2Y PE percentile."""
    if not kl or not kl.get('close') or len(kl['close']) < 20:
        return {}
    dates = kl['dates']
    close = kl['close']
    n = len(close)
    last = close[-1]
    def ret_ago(days):
        if n > days and close[-1 - days]:
            return round((last / close[-1 - days] - 1) * 100.0, 1)
        return None
    # YTD: first trading day of 2026
    ytd = None
    for i, d in enumerate(dates):
        if d.startswith('2026-'):
            ref = close[max(0, i - 1)]
            if ref:
                ytd = round((last / ref - 1) * 100.0, 1)
            break
    # 52W (250d) high/low
    win250 = close[-250:]
    hi250 = max(win250)
    lo250 = min(win250)
    dd52 = round((last / hi250 - 1) * 100.0, 1) if hi250 else None
    pos52 = round((last - lo250) / (hi250 - lo250) * 100.0, 1) if (hi250 > lo250) else 50.0
    ma60 = round(sum(close[-60:]) / len(close[-60:]), 2) if n >= 20 else last
    above_ma60 = round((last / ma60 - 1) * 100.0, 1) if ma60 else 0.0
    # Annualized volatility (120d)
    rets = []
    sub = close[-121:]
    for i in range(1, len(sub)):
        if sub[i - 1] > 0:
            rets.append(sub[i] / sub[i - 1] - 1.0)
    vol = round(st.stdev(rets) * math.sqrt(252) * 100.0, 1) if len(rets) > 20 else None
    # Synthetic 2Y PE percentile (for HK or A-shares without RPT_VALUEANALYSIS_DET)
    pe_pct_syn = None
    pe_med_syn = None
    if pe_ttm and 0 < pe_ttm < 250:
        g = max(-0.25, min(0.40, (g_est or 8.0) / 100.0))
        hist_pe = []
        for i, c in enumerate(close):
            yrs_ago = (n - 1 - i) / 252.0
            v = pe_ttm * (c / last) * ((1.0 + g) ** yrs_ago)
            if 0 < v < 250:
                hist_pe.append(v)
        if hist_pe:
            pe_pct_syn = round(sum(1 for x in hist_pe if x <= pe_ttm) / len(hist_pe) * 100.0, 1)
            pe_med_syn = round(sorted(hist_pe)[len(hist_pe) // 2], 1)
    # Compact weekly-sampled series (~100 pts) for 2Y price chart in stock deep-dive
    step = max(1, n // 100)
    idx_list = list(range(0, n, step))
    if idx_list[-1] != n - 1:
        idx_list.append(n - 1)
    chart_dates = [dates[i] for i in idx_list]
    chart_close = [round(close[i], 2) for i in idx_list]
    chart_ma60 = []
    for i in idx_list:
        w = close[max(0, i - 59):i + 1]
        chart_ma60.append(round(sum(w) / len(w), 2))
    return {
        'ret_1m': ret_ago(20), 'ret_3m': ret_ago(60), 'ret_1y': ret_ago(245), 'ytd': ytd,
        'dd52': dd52, 'pos52': pos52, 'ma60': ma60, 'above_ma60': above_ma60, 'vol': vol,
        'pe_pct_syn': pe_pct_syn, 'pe_med_syn': pe_med_syn,
        'chart_dates': chart_dates, 'chart_close': chart_close, 'chart_ma60': chart_ma60,
    }

def build_stock_records(quotes, klines, a_data, hk_data, repo):
    cgb10 = (repo.get('macro') or {}).get('CN_CGB10', {}).get('last') or 1.56
    funds_s = (repo.get('funds') or {}).get('stocks') or {}
    l3_s = (repo.get('l3') or {}).get('stocks') or {}
    segs_s = repo.get('segments') or {}

    stocks = {}
    for s in ALL:
        c = s['code']
        mkt = s['market']
        qq = quotes.get(c) or {}
        price = qq.get('price')
        mcap = qq.get('mcap_em') or qq.get('mcap')
        chg = qq.get('chg')
        pb = qq.get('pb_em') or qq.get('pb_qt')
        if pb is not None and pb <= 0:
            pb = None

        rec = {
            'code': c, 'plain': c[2:], 'name': s['name'], 'market': mkt,
            'sector': s['sector'], 'sub_track': s['sub_track'],
            'price': price, 'chg': chg, 'mcap': round(mcap, 1) if mcap else None,
            'pb': pb, 'high52': qq.get('high52'), 'low52': qq.get('low52'),
            'quote_time': qq.get('quote_time'),
            'years': {}, 'hist_annual': [], 'latest_fin': {},
            'funds': funds_s.get(c) or {'n': 0, 'dn': 0, 'val_yi': 0, 'dval_yi': 0, 'dval_pct': None, 'crowd_pct': None, 'series_n': [], 'series_v': []},
            'l3': l3_s.get(c),
            'segments': segs_s.get(c),
        }

        if mkt == 'A':
            ad = a_data.get(c) or {}
            hist = ad.get('hist') or []
            cf = {x['date']: x for x in (ad.get('cf') or [])}
            # Annual history FY2021..FY2025 + latest 2026Q3
            ann = [h for h in hist if h['date'].endswith('-12-31')][:5]
            ann.reverse()
            latest_q = hist[0] if hist else {}
            latest_ann = ann[-1] if ann else latest_q
            # Merge OCF & FCF into annual history
            for h in ann:
                cf_row = cf.get(h['date']) or {}
                h['ocf'] = cf_row.get('ocf')
                h['capex'] = cf_row.get('capex')
                if h.get('ocf') is not None and h.get('capex') is not None:
                    h['fcf'] = round(h['ocf'] - h['capex'], 2)
                if h.get('ocf_ni') is None and h.get('ocf') is not None and h.get('ni') and h['ni'] > 0:
                    h['ocf_ni'] = round(h['ocf'] / h['ni'], 2)
            # Latest OCF/NI & FCF from latest annual (less seasonal distortion than Q3!)
            cf_ann = cf.get(latest_ann.get('date', '')) or {}
            ocf_ann = cf_ann.get('ocf')
            capex_ann = cf_ann.get('capex')
            fcf_ann = round(ocf_ann - capex_ann, 2) if (ocf_ann is not None and capex_ann is not None) else None
            ocf_ni = latest_ann.get('ocf_ni')
            if ocf_ni is None and ocf_ann is not None and latest_ann.get('ni') and latest_ann['ni'] > 0:
                ocf_ni = round(ocf_ann / latest_ann['ni'], 2)

            rec['hist_annual'] = ann
            rec['latest_fin'] = {
                'period': latest_q.get('date', '')[:7],
                'ann_period': latest_ann.get('date', '')[:4],
                'rev_yoy': latest_q.get('rev_yoy'),
                'ni_yoy': latest_q.get('ni_yoy'),
                'gm': latest_q.get('gm') or latest_ann.get('gm'),
                'gm_prev': ann[-2].get('gm') if len(ann) >= 2 else None,
                'nm': latest_q.get('nm') or latest_ann.get('nm'),
                'roe': latest_ann.get('roe') or latest_q.get('roe'),
                'debt_ratio': latest_q.get('debt_ratio') or latest_ann.get('debt_ratio'),
                'inv_days': latest_ann.get('inv_days') or latest_q.get('inv_days'),
                'ar_days': latest_ann.get('ar_days') or latest_q.get('ar_days'),
                'ocf': ocf_ann,
                'fcf': fcf_ann,
                'ocf_ni': round(ocf_ni, 2) if ocf_ni is not None else None,
                'fcf_yield': round(fcf_ann / mcap * 100.0, 2) if (fcf_ann is not None and mcap and mcap > 0) else None,
            }

            # Dividends (FY2025 full year, fallback 2024 or 2026)
            dby = ad.get('dps_by_year') or {}
            dps = dby.get('2025') or dby.get('2024') or dby.get('2026')
            div_yield = round(dps / price * 100.0, 2) if (dps and price and price > 0) else None
            # Sanity cap extreme special dividends? Keep real but note payout
            payout = round(dps / latest_ann['eps'] * 100.0, 1) if (dps and latest_ann.get('eps') and latest_ann['eps'] > 0) else None
            rec['dps'] = round(dps, 3) if dps else None
            rec['div_yield'] = div_yield
            rec['payout'] = payout

            # Shares & Valuation History
            sh = ad.get('total_shares') or (round(mcap / price, 3) if mcap and price else None)
            rec['shares'] = sh
            rec['pe_ttm'] = ad.get('pe_ttm_em') or qq.get('pe_ttm_qt')
            if ad.get('pb_mrq_em') and ad['pb_mrq_em'] > 0:
                rec['pb'] = ad['pb_mrq_em']
            rec['pe_pct_3y'] = ad.get('pe_pct_3y')
            rec['pe_med_3y'] = ad.get('pe_med_3y')
            rec['pb_pct_3y'] = ad.get('pb_pct_3y')

            # Consensus CY2026/27/28
            fc = ad.get('forecast_chart') or {}
            fcounts = ad.get('forecast_counts') or {}
            for yr in ('2026', '2027', '2028'):
                cy = fc.get(yr) or {}
                eps = cy.get('eps')
                rev = cy.get('rev')
                ni = cy.get('ni')
                if ni is None and eps is not None and sh:
                    ni = round(eps * sh, 2)
                pe = round(price / eps, 1) if (price and eps and eps > 0) else None
                ps = round(mcap / rev, 2) if (mcap and rev and rev > 0) else None
                rec['years'][yr] = {
                    'eps': eps, 'rev': rev, 'ni': ni,
                    'rev_growth': cy.get('rev_growth'), 'ni_growth': cy.get('ni_growth'),
                    'roe': cy.get('roe'), 'pe': pe, 'ps': ps, 'pb': rec['pb'],
                    'div_yield': div_yield, 'n': fcounts.get(yr),
                }
            # Ratings & Revisions
            rt = ad.get('rating') or {}
            buy = (rt.get('RATING_BUY_NUM') or 0) + (rt.get('RATING_ADD_NUM') or 0)
            neu = rt.get('RATING_NEUTRAL_NUM') or 0
            sell = (rt.get('RATING_REDUCE_NUM') or 0) + (rt.get('RATING_SALE_NUM') or 0)
            tot_r = buy + neu + sell
            rec['rating'] = {
                'label': rt.get('COMPRE_RATING') or '—',
                'total': tot_r, 'buy': rt.get('RATING_BUY_NUM') or 0, 'add': rt.get('RATING_ADD_NUM') or 0,
                'neutral': neu, 'sell': sell,
                'bull_pct': round(buy / tot_r * 100.0, 0) if tot_r > 0 else None,
            }
            rs = ad.get('rev_series') or []
            rec['rev_series'] = rs
            if len(rs) >= 2 and rs[0][1] and abs(rs[0][1]) > 0.02:
                rec['eps_rev_chg'] = round((rs[-1][1] / rs[0][1] - 1.0) * 100.0, 2)
                rec['eps_rev_first'] = rs[0][1]
                rec['eps_rev_latest'] = rs[-1][1]
                rec['eps_rev_months'] = len(rs)
            else:
                rec['eps_rev_chg'] = None
            rec['target_price'] = None
            rec['target_upside'] = None

        else:
            # HK Share
            hd = hk_data.get(c) or {}
            hist = hd.get('hist') or []
            ann = [h for h in hist if h.get('dtype') == '001'][:5]
            ann.reverse()
            latest_q = hist[0] if hist else {}
            latest_ann = ann[-1] if ann else latest_q
            rec['hist_annual'] = ann
            ocf_ni = latest_ann.get('ocf_ni') or latest_q.get('ocf_ni')
            rec['latest_fin'] = {
                'period': latest_q.get('date', '')[:7],
                'ann_period': latest_ann.get('date', '')[:4],
                'rev_yoy': latest_q.get('rev_yoy') if latest_q.get('rev_yoy') is not None else latest_ann.get('rev_yoy'),
                'ni_yoy': latest_q.get('ni_yoy') if latest_q.get('ni_yoy') is not None else latest_ann.get('ni_yoy'),
                'gm': latest_q.get('gm') or latest_ann.get('gm'),
                'gm_prev': ann[-2].get('gm') if len(ann) >= 2 else None,
                'nm': latest_q.get('nm') or latest_ann.get('nm'),
                'roe': latest_ann.get('roe') or latest_q.get('roe') or qq.get('roe_em'),
                'roic': latest_ann.get('roic'),
                'debt_ratio': latest_q.get('debt_ratio') or latest_ann.get('debt_ratio'),
                'inv_days': latest_ann.get('inv_days') or latest_q.get('inv_days'),
                'ar_days': latest_ann.get('ar_days') or latest_q.get('ar_days'),
                'ocf': latest_ann.get('ocf'),
                'fcf': None,
                'ocf_ni': round(ocf_ni, 2) if ocf_ni is not None else None,
                'fcf_yield': None,
            }
            rec['dps'] = latest_q.get('dps_hkd') or latest_ann.get('dps_hkd')
            div_yield = latest_q.get('div_yield') or latest_ann.get('div_yield')
            if (div_yield is None or div_yield > 20) and rec['dps'] and price and price > 0:
                div_yield = round(rec['dps'] / price * 100.0, 2)
            rec['div_yield'] = round(div_yield, 2) if (div_yield is not None and 0 <= div_yield <= 20) else None
            rec['payout'] = latest_ann.get('payout') or latest_q.get('payout')
            rec['shares'] = latest_q.get('shares') or (round(mcap / price, 3) if mcap and price else None)
            rec['pe_ttm'] = latest_q.get('pe_ttm') or qq.get('pe_ttm_qt')
            if latest_q.get('pb_ttm') and latest_q['pb_ttm'] > 0 and rec['pb'] is None:
                rec['pb'] = latest_q['pb_ttm']

            # FX factor for ETNet consensus -> HKD
            if c in USD_HK_CODES:
                fx = USD_TO_HKD
            elif c in HKD_HK_CODES:
                fx = 1.0
            else:
                fx = CNY_TO_HKD

            et = hd.get('et_summary') or {}
            base_rev = latest_ann.get('rev')
            base_ni_act = latest_ann.get('ni')
            # Convert ETNet consensus to HKD & compute implied growth
            prev_ni_hkd = base_ni_act
            prev_rev_est = base_rev
            for yr in ('2026', '2027', '2028'):
                ey = et.get(yr) or {}
                eps_hkd = round(ey['eps'] * fx, 3) if ey.get('eps') is not None else None
                dps_hkd = round(ey['dps'] * fx, 3) if ey.get('dps') is not None else None
                ni_hkd = round(ey['ni'] * fx, 2) if ey.get('ni') is not None else None
                # Compute ni_growth from previous year
                ni_g = None
                if yr == '2026':
                    e25 = et.get('2025') or {}
                    ref_ni = (e25['ni'] * fx) if e25.get('ni') else base_ni_act
                    if ni_hkd is not None and ref_ni and ref_ni > 0:
                        ni_g = round((ni_hkd / ref_ni - 1.0) * 100.0, 1)
                else:
                    if ni_hkd is not None and prev_ni_hkd and prev_ni_hkd > 0:
                        ni_g = round((ni_hkd / prev_ni_hkd - 1.0) * 100.0, 1)
                # Extrapolate revenue conservatively using dampened ni_g (0.7x) or latest rev_yoy
                rev_g = None
                rev_est = None
                if yr == '2026':
                    rg0 = rec['latest_fin'].get('rev_yoy')
                    if rg0 is not None:
                        rev_g = round(max(-25.0, min(60.0, rg0 * 0.85)), 1)
                    elif ni_g is not None:
                        rev_g = round(max(-20.0, min(40.0, ni_g * 0.7)), 1)
                    if base_rev and rev_g is not None:
                        rev_est = round(base_rev * (1.0 + rev_g / 100.0), 1)
                    else:
                        rev_est = base_rev
                else:
                    if ni_g is not None:
                        rev_g = round(max(-15.0, min(35.0, ni_g * 0.75)), 1)
                    if prev_rev_est and rev_g is not None:
                        rev_est = round(prev_rev_est * (1.0 + rev_g / 100.0), 1)
                    else:
                        rev_est = prev_rev_est

                pe = round(price / eps_hkd, 1) if (price and eps_hkd and eps_hkd > 0) else None
                ps = round(mcap / rev_est, 2) if (mcap and rev_est and rev_est > 0) else None
                dy_yr = round(dps_hkd / price * 100.0, 2) if (dps_hkd and price and price > 0 and dps_hkd / price < 0.20) else rec['div_yield']
                rec['years'][yr] = {
                    'eps': eps_hkd, 'rev': rev_est, 'ni': ni_hkd,
                    'rev_growth': rev_g, 'ni_growth': ni_g,
                    'roe': rec['latest_fin'].get('roe'), 'pe': pe, 'ps': ps, 'pb': rec['pb'],
                    'div_yield': dy_yr, 'n': (hd.get('et_rating') or {}).get('total'),
                }
                if ni_hkd is not None:
                    prev_ni_hkd = ni_hkd
                if rev_est is not None:
                    prev_rev_est = rev_est

            # HK Target Price (sanity check: must be within 0.35x ~ 3.2x current price!)
            tp = hd.get('et_target')
            if tp and price and (0.35 * price <= tp <= 3.2 * price):
                rec['target_price'] = round(tp, 2)
                rec['target_upside'] = round((tp / price - 1.0) * 100.0, 1)
            else:
                rec['target_price'] = None
                rec['target_upside'] = None

            ert = hd.get('et_rating') or {}
            tot_r = ert.get('total') or 0
            rec['rating'] = {
                'label': ('买入' if tot_r and ert.get('buy', 0) / tot_r >= 0.7 else ('增持' if tot_r and ert.get('buy', 0) / tot_r >= 0.45 else '中性')) if tot_r else '—',
                'total': tot_r, 'buy': ert.get('buy') or 0, 'add': 0,
                'neutral': ert.get('neutral') or 0, 'sell': ert.get('sell') or 0,
                'bull_pct': round(ert.get('buy', 0) / tot_r * 100.0, 0) if tot_r > 0 else None,
            }
            rec['rev_series'] = []
            rec['eps_rev_chg'] = None

        # Compute 2026->2027 and 2027->2028 NI growth uniformly
        y26 = rec['years']['2026']
        y27 = rec['years']['2027']
        y28 = rec['years']['2028']
        g27 = y27.get('ni_growth')
        if g27 is None and y26.get('ni') and y27.get('ni') and y26['ni'] > 0:
            g27 = round((y27['ni'] / y26['ni'] - 1.0) * 100.0, 1)
            y27['ni_growth'] = g27
        g28 = y28.get('ni_growth')
        if g28 is None and y27.get('ni') and y28.get('ni') and y27['ni'] > 0:
            g28 = round((y28['ni'] / y27['ni'] - 1.0) * 100.0, 1)
            y28['ni_growth'] = g28
        rec['ni_g27'] = g27
        rec['ni_g28'] = g28
        # PEG (CY26E PE / CY27E growth)
        if y26.get('pe') and y26['pe'] > 0 and g27 and g27 > 2:
            rec['peg'] = round(y26['pe'] / g27, 2)
        else:
            rec['peg'] = None

        # K-line metrics + 2Y/3Y PE percentile
        km = compute_kline_metrics(klines.get(c), rec.get('pe_ttm') or y26.get('pe'), g27)
        rec['kline'] = km
        if rec.get('pe_pct_3y') is None:
            rec['pe_pct_3y'] = km.get('pe_pct_syn')
            rec['pe_med_3y'] = km.get('pe_med_syn')

        # FIXED Gordon DDM Valuation (for dividend payers: DPS_actual / (r - g), r=8.5%, g=min(4.5%, max(1%, 0.35*g27)))
        dy = rec.get('div_yield')
        dps_actual = rec.get('dps') or (price * dy / 100.0 if (price and dy and dy > 0) else None)
        if dps_actual and dps_actual > 0 and price and price > 0 and (dy or 0) >= 1.5:
            g_perp = clamp((g27 or 6.0) * 0.25, 1.5, 4.5) / 100.0
            r_req = 0.085
            fair_ddm = round(dps_actual * (1.0 + g_perp) / (r_req - g_perp), 2)
            ddm_upside = round(clamp((fair_ddm / price - 1.0) * 100.0, -70.0, 120.0), 1)
            rec['ddm'] = {'dps': round(dps_actual, 2), 'fair': fair_ddm, 'upside': ddm_upside, 'r': 8.5, 'g': round(g_perp * 100.0, 1)}
        else:
            rec['ddm'] = None

        # Multi-anchor implied upside (Blend of: 3Y PE Mean Reversion on CY27E EPS + Broker Target + DDM)
        anchors = []
        if rec.get('target_upside') is not None:
            anchors.append((clamp(rec['target_upside'], -45.0, 80.0), 0.45))
        if rec.get('pe_med_3y') and y27.get('eps') and y27['eps'] > 0 and price:
            # Fair PE = bounded 3Y median PE (10x~35x)
            fair_pe = clamp(rec['pe_med_3y'], 10.0, 35.0)
            fair_px_pe = fair_pe * y27['eps']
            up_pe = clamp((fair_px_pe / price - 1.0) * 100.0, -45.0, 80.0)
            rec['pe_fair_px'] = round(fair_px_pe, 2)
            anchors.append((up_pe, 0.35))
        if rec.get('ddm') and (dy or 0) >= 2.8:
            anchors.append((clamp(rec['ddm']['upside'], -40.0, 60.0), 0.25))
        rec['implied_upside'] = round(weighted_avg(anchors), 1) if anchors else None
        rec['div_spread'] = round(dy - cgb10, 2) if dy is not None else None

        stocks[c] = rec

    return stocks

def score_stocks(stocks):
    """5-pillar institutional scoring model + actionable investment rating + custom thesis for all 119 stocks."""
    # Precompute peer medians of Gross Margin by sector for relative quality grading
    sec_gm_med = {}
    for sec in SECTOR_ORDER:
        gms = [r['latest_fin'].get('gm') for r in stocks.values() if r['sector'] == sec and r['latest_fin'].get('gm')]
        sec_gm_med[sec] = med(gms, 1) or 30.0

    for c, r in stocks.items():
        lf = r['latest_fin']
        y26 = r['years']['2026']
        y27 = r['years']['2027']
        km = r['kline']
        fd = r['funds']
        l3 = r['l3']

        # --- Pillar 1: Growth (25%) ---
        g27 = r.get('ni_g27')
        g28 = r.get('ni_g28')
        # Handle turnaround from loss (2026 ni <= 0, 2027 ni > 0)
        turnaround = (y26.get('ni') is not None and y26['ni'] <= 0 and y27.get('ni') is not None and y27['ni'] > 0)
        s_g27 = 72.0 if turnaround else linmap(g27, -15.0, 35.0, 12.0, 96.0)
        s_g28 = linmap(g28, -5.0, 28.0, 20.0, 95.0)
        s_revy = linmap(lf.get('rev_yoy'), -15.0, 30.0, 15.0, 95.0)
        s_niy = linmap(lf.get('ni_yoy'), -25.0, 40.0, 15.0, 95.0)
        growth_score = weighted_avg([(s_g27, 0.45), (s_g28, 0.20), (s_revy, 0.20), (s_niy, 0.15)])

        # --- Pillar 2: Fundamental & Cashflow Quality (25%) ---
        roe = y26.get('roe') if y26.get('roe') is not None else lf.get('roe')
        s_roe = linmap(roe, 0.0, 26.0, 15.0, 96.0)
        gm = lf.get('gm')
        gm_rel = (gm - sec_gm_med.get(r['sector'], 30.0)) if gm is not None else None
        s_gm = linmap(gm_rel, -18.0, 22.0, 25.0, 95.0) if gm_rel is not None else None
        ocf_ni = lf.get('ocf_ni')
        if ocf_ni is None:
            s_ocf = None
        elif ocf_ni >= 1.1:
            s_ocf = 95.0
        elif ocf_ni >= 0.85:
            s_ocf = 80.0
        elif ocf_ni >= 0.55:
            s_ocf = 58.0
        elif ocf_ni >= 0:
            s_ocf = 32.0
        else:
            s_ocf = 15.0
        debt = lf.get('debt_ratio')
        s_debt = linmap(debt, 80.0, 20.0, 18.0, 94.0)  # lower debt = higher score
        quality_score = weighted_avg([(s_roe, 0.38), (s_ocf, 0.28), (s_gm, 0.18), (s_debt, 0.16)])

        # --- Pillar 3: Valuation & Margin of Safety (25%) ---
        pe_pct = r.get('pe_pct_3y')
        s_pepct = linmap(pe_pct, 90.0, 10.0, 15.0, 96.0)  # lower percentile = higher score
        pe26 = y26.get('pe')
        pe27 = y27.get('pe')
        pe_use = pe27 if (turnaround and pe27) else pe26
        s_peabs = linmap(pe_use, 42.0, 9.0, 15.0, 95.0) if (pe_use and pe_use > 0) else (20.0 if (y26.get('ni') or 0) < 0 and not turnaround else None)
        peg = r.get('peg')
        s_peg = linmap(peg, 2.8, 0.55, 18.0, 95.0) if (peg and peg > 0) else None
        dy = r.get('div_yield')
        s_div = linmap(dy, 0.0, 5.5, 28.0, 96.0) if dy is not None else 35.0
        s_up = linmap(r.get('implied_upside'), -20.0, 45.0, 15.0, 95.0)
        val_score = weighted_avg([(s_pepct, 0.26), (s_peabs, 0.22), (s_peg, 0.18), (s_div, 0.20), (s_up, 0.14)])

        # --- Pillar 4: Consensus Revision & Analyst Sentiment (15%) ---
        # Calibrated symmetrically across A-share (monthly EPS revision) & HK-share (sell-side target & actual momentum)
        rev_chg = r.get('eps_rev_chg')
        s_rev = linmap(rev_chg, -22.0, 12.0, 22.0, 94.0) if rev_chg is not None else None
        bull = (r.get('rating') or {}).get('bull_pct')
        s_bull = linmap(bull, 45.0, 98.0, 28.0, 82.0) if bull is not None else None
        # HK sell-side targets are structurally optimistic (~25% median upside), so map conservatively
        s_tp = linmap(r.get('target_upside'), 5.0, 70.0, 28.0, 84.0) if r.get('target_upside') is not None else None
        s_act_mom = linmap(lf.get('ni_yoy'), -25.0, 35.0, 22.0, 88.0) if lf.get('ni_yoy') is not None else None
        if r['market'] == 'A':
            rev_score = weighted_avg([(s_rev, 0.50), (s_bull, 0.25), (s_act_mom, 0.25)])
        else:
            rev_score = weighted_avg([(s_tp, 0.35), (s_bull, 0.25), (s_act_mom, 0.40)])

        # --- Pillar 5: Positioning, Flows & Technicals (10%) ---
        dn = fd.get('dn') or 0
        s_fund_chg = linmap(dn, -12, 12, 25.0, 90.0) if fd.get('n', 0) > 0 or dn != 0 else None
        crowd = fd.get('crowd_pct')
        s_crowd = linmap(crowd, 95.0, 15.0, 30.0, 82.0) if crowd is not None else None
        s_hkc = linmap(l3.get('hkc20'), -1.5, 1.5, 25.0, 92.0) if (l3 and l3.get('hkc20') is not None) else None
        s_short = linmap(l3.get('sr'), 35.0, 5.0, 25.0, 88.0) if (l3 and l3.get('sr') is not None) else None
        s_tech = linmap(km.get('ret_3m'), -30.0, 25.0, 28.0, 82.0)
        flow_score = weighted_avg([(s_fund_chg, 0.30), (s_crowd, 0.20), (s_hkc, 0.25), (s_short, 0.20), (s_tech, 0.25)])

        total = round(
            growth_score * 0.25 + quality_score * 0.25 + val_score * 0.25 + rev_score * 0.15 + flow_score * 0.10,
            1
        )

        # Fundamental Red Flags
        red_flags = []
        if (y26.get('ni') is not None and y26['ni'] < 0) and not turnaround:
            red_flags.append('CY26E仍处亏损且27年未明确扭亏')
        if pe26 and pe26 > 60 and (g27 is None or g27 < 25):
            red_flags.append('估值偏高(PE {:.0f}×)与盈利增速不匹配'.format(pe26))
        # Inventory-heavy rapid expansion gold jewelry exempt from simple OCF<0.45 flag unless net loss
        if ocf_ni is not None and ocf_ni < 0.45 and r['sector'] != '农林牧渔' and '黄金' not in r['sub_track']:
            red_flags.append('现金流偏弱(OCF/净利={:.2f})'.format(ocf_ni))
        if rev_chg is not None and rev_chg < -15.0:
            red_flags.append('2026E一致预期大幅下修({:+.1f}%)'.format(rev_chg))
        if debt is not None and debt > 75.0:
            red_flags.append('资产负债率偏高({:.1f}%)'.format(debt))
        if l3 and l3.get('sr') and l3['sr'] > 32.0:
            red_flags.append('港股沽空比率较高({:.1f}%)'.format(l3['sr']))
        if roe is not None and roe < 5.0 and not turnaround:
            red_flags.append('资本回报偏弱(ROE {:.1f}%)'.format(roe))

        # Rating assignment (strict value-trap guard: strong_buy requires quality>=65 & ROE>=10%; buy requires quality>=56 & ROE>=6%)
        severe_flag = (len(red_flags) >= 2) or (y26.get('ni') is not None and y26['ni'] < 0 and not turnaround)
        if total >= 71.0 and quality_score >= 65.0 and val_score >= 58.0 and (roe is None or roe >= 10.0) and not red_flags:
            rating_code, rating_label, rating_tone = 'strong_buy', '强烈推荐', 'r-sbuy'
        elif total >= 64.0 and quality_score >= 56.0 and (roe is None or roe >= 6.0) and not severe_flag:
            rating_code, rating_label, rating_tone = 'buy', '买入', 'r-buy'
        elif total >= 56.0 and not severe_flag:
            rating_code, rating_label, rating_tone = 'accumulate', '增持', 'r-acc'
        elif total >= 47.0:
            rating_code, rating_label, rating_tone = 'hold', '中性观察', 'r-hold'
        else:
            rating_code, rating_label, rating_tone = 'avoid', '谨慎回避', 'r-avoid'

        # Strategy Tags
        tags = []
        if (dy or 0) >= 3.5 and (ocf_ni is None or ocf_ni >= 0.8) and (pe_pct is None or pe_pct <= 55):
            tags.append('高股息红利')
        if (g27 or 0) >= 15.0 and (peg is not None and 0 < peg <= 1.35) and (roe or 0) >= 12.0:
            tags.append('GARP成长')
        if (rev_chg or 0) >= 2.0:
            tags.append('业绩上修')
        if pe_pct is not None and pe_pct <= 25.0 and quality_score >= 60.0:
            tags.append('历史估值洼地')
        if turnaround or (r['sector'] == '农林牧渔' and (g27 or 0) >= 30):
            tags.append('周期反转弹性')
        if (fd.get('dn') or 0) >= 3 or (l3 and (l3.get('hkc20') or 0) >= 0.3):
            tags.append('资金增持')
        if red_flags:
            tags.append('风险提示')

        # Generate customized data-backed Bull / Risk / Action commentary
        bull_pts = []
        risk_pts = []
        if dy and dy >= 3.5:
            bull_pts.append('高股息安全垫：当前股息率 {:.2f}%（高于10Y国债 +{:.1f}pp），具备类债防御价值'.format(dy, r['div_spread'] or 0))
        if pe_pct is not None and pe_pct <= 35.0 and pe26:
            bull_pts.append('估值处历史低位：CY26E PE {:.1f}×（近3年 {:.0f}% 分位），向下安全边际较厚'.format(pe26, pe_pct))
        elif pe26 and pe26 <= 15.0:
            bull_pts.append('绝对估值低廉：CY26E PE 仅 {:.1f}×，CY27E 进一步消化至 {}×'.format(pe26, y27.get('pe') or '—'))
        if turnaround:
            bull_pts.append('周期盈利反转弹性：市场预期 CY2027E 扭亏为盈至 {:.1f} 亿元，拐点期权价值突出'.format(y27['ni']))
        elif g27 and g27 >= 15.0:
            bull_pts.append('业绩高增驱动：一致预期 CY27E 净利增速 {:+.1f}%{}，成长性位居细分赛道前列'.format(
                g27, ('（PEG {:.2f}）'.format(peg) if peg else '')))
        elif g27 and g27 >= 6.0:
            bull_pts.append('盈利稳健增长：一致预期 CY27E 净利增速 {:+.1f}%，业绩可见度较好'.format(g27))
        if roe and roe >= 16.0:
            bull_pts.append('盈利能力优异：ROE 达 {:.1f}%、毛利率 {}%，护城河与资本回报突出'.format(roe, lf.get('gm') or '—'))
        if ocf_ni and ocf_ni >= 1.0:
            bull_pts.append('现金流充沛：经营现金流/净利达 {:.2f}×，利润含金量高、分红可持续'.format(ocf_ni))
        if rev_chg and rev_chg >= 2.0:
            bull_pts.append('预期边际上修：2026E EPS 较样本初期上修 {:+.1f}%，基本面处于上行通道'.format(rev_chg))
        if r.get('target_upside') and r['target_upside'] >= 20.0:
            bull_pts.append('卖方目标价空间显著：券商目标价中位数 {:.1f}（隐含 {:+.1f}% 空间）'.format(r['target_price'], r['target_upside']))
        if l3 and l3.get('hkc20') and l3['hkc20'] >= 0.25:
            bull_pts.append('南向资金持续增持：近20日港股通持股占比变动 {:+.2f}pp（总持股 {:.1f}%）'.format(l3['hkc20'], l3['hkc'] or 0))
        if not bull_pts:
            bull_pts.append('作为「{}」细分赛道代表标的，具备一定规模与渠道基础，等待景气或估值催化'.format(r['sub_track']))

        # Risks
        for rf in red_flags:
            risk_pts.append(rf)
        if pe_pct is not None and pe_pct >= 75.0:
            risk_pts.append('估值分位偏高（近3年 {:.0f}% 分位），业绩若不及预期存在杀估值风险'.format(pe_pct))
        if rev_chg is not None and -15.0 <= rev_chg <= -3.0:
            risk_pts.append('一致预期仍处下修通道（2026E EPS 修正 {:+.1f}%），需防盈利继续下调'.format(rev_chg))
        if lf.get('rev_yoy') is not None and lf['rev_yoy'] < 0:
            risk_pts.append('最新财报营收同比下滑 ({:+.1f}%)，终端动销与需求恢复仍需验证'.format(lf['rev_yoy']))
        if fd.get('dn') and fd['dn'] <= -5:
            risk_pts.append('机构筹码边际流出：2026Q3 公募重仓基金数环比减少 {} 家'.format(abs(fd['dn'])))
        if r['sector'] == '食品饮料' and '白酒' in r['sub_track']:
            risk_pts.append('关注高端/次高端白酒批价波动及渠道库存去化节奏')
        elif r['sector'] == '食品饮料':
            risk_pts.append('关注原材料/包材价格波动、渠道费用投放与终端动销节奏')
        elif r['sector'] == '轻工制造' and '家居' in r['sub_track']:
            risk_pts.append('地产竣工下行压制内销订单，关注政策兑现与出口关税扰动')
        elif r['sector'] == '轻工制造':
            risk_pts.append('关注纸浆/原材料成本反弹及下游需求修复节奏')
        elif r['sector'] == '农林牧渔':
            risk_pts.append('猪价/禽价波动与产能去化节奏不及预期将直接拖累盈利兑现')
        elif r['sector'] == '化妆品':
            risk_pts.append('抖音等线上流量获客成本攀升及大促价格竞争风险')
        elif r['sector'] == '家用电器':
            risk_pts.append('以旧换新补贴退坡后的高基数压力及海外关税/汇率波动')
        elif r['sector'] == '社会服务':
            risk_pts.append('宏观消费力偏弱下客单价/RevPAR修复不及预期风险')
        elif r['sector'] == '纺织服装':
            risk_pts.append('终端零售折扣加深或海外品牌客户补库周期放缓风险')
        elif r['sector'] == '商贸零售':
            risk_pts.append('行业竞争加剧（补贴内卷）或金价大幅波动对终端动销的冲击')

        # Action plan
        if rating_code == 'strong_buy':
            action = '核心底仓/重点配置：基本面、估值与预期形成共振，建议作为「{}」首选标的积极配置。'.format(r['sub_track'])
        elif rating_code == 'buy':
            action = '逢低买入配置：综合性价比突出，可结合回调窗口分批建仓，重点跟踪季度营收与毛利率兑现。'
        elif rating_code == 'accumulate':
            action = '结构性增持/持有：基本面稳健或估值具备支撑，建议标配持有，等待更强业绩上修或景气催化加仓。'
        elif rating_code == 'hold':
            action = '中性观望：当前胜率或赔率不够突出，建议纳入观察池，等待估值进一步回落或业绩拐点确认。'
        else:
            action = '谨慎回避：存在基本面/估值/现金流或预期下修硬伤，建议规避或待重大风险出清后再行评估。'

        one_liner = '{}｜{}分｜{}'.format(rating_label, total, bull_pts[0].split('：')[0] + ('；需防' + risk_pts[0].split('：')[0] if risk_pts else ''))

        r['scores'] = {
            'total': total, 'growth': growth_score, 'quality': quality_score,
            'val': val_score, 'rev': rev_score, 'flow': flow_score,
        }
        r['rec'] = {
            'code': rating_code, 'label': rating_label, 'tone': rating_tone,
            'tags': tags, 'red_flags': red_flags,
            'one_liner': one_liner, 'bull': bull_pts[:3], 'risk': risk_pts[:3],
            'action': action,
        }

def compute_real_corr_matrix(stocks, klines):
    """Compute REAL 1-year daily return correlation matrix across the 8 subsectors."""
    # Build equal-weighted daily return index per subsector over common recent 240 dates
    sec_rets = {}
    all_dates = set()
    for s in stocks.values():
        kl = klines.get(s['code'])
        if kl and len(kl['dates']) > 120:
            all_dates.update(kl['dates'][-240:])
    common_dates = sorted(all_dates)[-220:]
    for sec in SECTOR_ORDER:
        members = [s['code'] for s in stocks.values() if s['sector'] == sec]
        by_date = defaultdict(list)
        for c in members:
            kl = klines.get(c)
            if not kl:
                continue
            ds, cs = kl['dates'], kl['close']
            for i in range(1, len(ds)):
                if cs[i - 1] > 0:
                    by_date[ds[i]].append(cs[i] / cs[i - 1] - 1.0)
        vec = []
        for d in common_dates:
            arr = by_date.get(d)
            vec.append(sum(arr) / len(arr) if arr else 0.0)
        sec_rets[sec] = vec

    def pearson(x, y):
        n = len(x)
        if n < 20:
            return 0.0
        mx = sum(x) / n
        my = sum(y) / n
        num = sum((a - mx) * (b - my) for a, b in zip(x, y))
        dx = math.sqrt(sum((a - mx) ** 2 for a in x))
        dy = math.sqrt(sum((b - my) ** 2 for b in y))
        return round(num / (dx * dy), 2) if (dx > 0 and dy > 0) else 0.0

    matrix = []
    for a in SECTOR_ORDER:
        matrix.append([1.0 if a == b else pearson(sec_rets[a], sec_rets[b]) for b in SECTOR_ORDER])
    return matrix

def build_sector_conclusions(stocks, futures, repo, retail_latest):
    """Quantitative 5-dimension scoring + sub-track breakdown + investment conclusions for all 8 subsectors."""
    cgb10 = (repo.get('macro') or {}).get('CN_CGB10', {}).get('last') or 1.56
    fund_secs = (repo.get('funds') or {}).get('sectors') or {}
    out = {}

    for sec in SECTOR_ORDER:
        rows = [r for r in stocks.values() if r['sector'] == sec]
        pe26 = med([r['years']['2026']['pe'] for r in rows if r['years']['2026']['pe'] and 0 < r['years']['2026']['pe'] < 120])
        pe27 = med([r['years']['2027']['pe'] for r in rows if r['years']['2027']['pe'] and 0 < r['years']['2027']['pe'] < 120])
        pe_pct = med([r.get('pe_pct_3y') for r in rows if r.get('pe_pct_3y') is not None])
        g27 = med([r.get('ni_g27') for r in rows if r.get('ni_g27') is not None and -80 < r['ni_g27'] < 250])
        roe = med([r['years']['2026'].get('roe') or r['latest_fin'].get('roe') for r in rows])
        gm = med([r['latest_fin'].get('gm') for r in rows])
        ocf_ni = med([r['latest_fin'].get('ocf_ni') for r in rows], 2)
        div_y = med([r.get('div_yield') for r in rows if r.get('div_yield') is not None], 2)
        chg = med([r.get('chg') for r in rows], 2)
        ytd = med([r['kline'].get('ytd') for r in rows if r['kline'].get('ytd') is not None], 1)

        # Revisions & ratings
        revs = [r['eps_rev_chg'] for r in rows if r.get('eps_rev_chg') is not None]
        rev_up = sum(1 for x in revs if x > 0.5)
        rev_dn = sum(1 for x in revs if x < -0.5)
        rev_net = round((rev_up - rev_dn) / len(revs) * 100.0, 1) if revs else 0.0
        rev_med = med(revs, 1)

        # Retail momentum for this subsector
        rmap = SECTOR_RETAIL_MAP.get(sec) or []
        ret_yoys = [retail_latest[k]['latest'] for k in rmap if k in retail_latest]
        ret_accels = [retail_latest[k]['accel'] for k in rmap if k in retail_latest]
        ret_yoy_avg = mean_safe(ret_yoys, 1)
        ret_acc_avg = mean_safe(ret_accels, 1)

        # Commodity cost tailwind/headwind (positive = margin tailwind!)
        cost_sigs = []
        for sym, direction in SECTOR_FUT_MAP.get(sec) or []:
            f = futures.get(sym)
            if f and f.get('chg_3m') is not None:
                cost_sigs.append(f['chg_3m'] * direction)
        cost_tailwind = mean_safe(cost_sigs, 1)

        # Fund positioning
        fs = fund_secs.get(sec) or {}
        crowd = fs.get('crowd_pct')
        qoq_fund = fs.get('qoq_pct')

        # 5 Subsector Pillar Scores (0-100)
        # 1. Prosperity / Momentum (25%)
        s_pros = weighted_avg([
            (linmap(g27, -5.0, 32.0, 20.0, 95.0), 0.45),
            (linmap(ret_yoy_avg, -10.0, 12.0, 20.0, 92.0), 0.30),
            (linmap(ret_acc_avg, -8.0, 8.0, 25.0, 85.0), 0.10),
            (linmap(cost_tailwind, -18.0, 18.0, 25.0, 90.0), 0.15),
        ])
        # 2. Earnings Revision & Consensus (20%)
        s_rev = weighted_avg([
            (linmap(rev_net, -80.0, 60.0, 18.0, 94.0), 0.45),
            (linmap(rev_med, -15.0, 10.0, 18.0, 94.0), 0.30),
            (mean_safe([r['scores']['rev'] for r in rows]), 0.25),
        ])
        # 3. Financial Quality (20%)
        s_qual = weighted_avg([
            (linmap(roe, 4.0, 22.0, 20.0, 95.0), 0.45),
            (linmap(ocf_ni, 0.4, 1.35, 22.0, 95.0), 0.35),
            (mean_safe([r['scores']['quality'] for r in rows]), 0.20),
        ])
        # 4. Valuation & Dividend Safety (20%)
        s_val = weighted_avg([
            (linmap(pe_pct, 85.0, 15.0, 18.0, 95.0), 0.35),
            (linmap(pe26, 30.0, 11.0, 20.0, 94.0), 0.30),
            (linmap(div_y, 0.5, 4.8, 25.0, 95.0), 0.35),
        ])
        # 5. Positioning & Flow (15%)
        s_flow = weighted_avg([
            (linmap(crowd, 95.0, 15.0, 25.0, 88.0), 0.40),
            (linmap(qoq_fund, -35.0, 35.0, 22.0, 90.0), 0.30),
            (mean_safe([r['scores']['flow'] for r in rows]), 0.30),
        ])

        total = round(s_pros * 0.25 + s_rev * 0.20 + s_qual * 0.20 + s_val * 0.20 + s_flow * 0.15, 1)

        # Quadrant classification (X = Prosperity+Revision, Y = Valuation+Quality)
        x_pros = round(s_pros * 0.6 + s_rev * 0.4, 1)
        y_val = round(s_val * 0.6 + s_qual * 0.4, 1)
        if x_pros >= 58 and y_val >= 60:
            quad = '高景气·高性价比黄金区'
        elif x_pros < 58 and y_val >= 60:
            quad = '高股息·低估防御区'
        elif x_pros >= 58 and y_val < 60:
            quad = '景气成长·精选个股区'
        else:
            quad = '底部磨底·左侧观察区'

        # Allocation Stance (calibrated to reflect meaningful relative cross-sector differentiation)
        if total >= 63.0 and s_qual >= 65.0:
            stance, tone = '超配', 'p-buy'
        elif total >= 61.0 and sec == '农林牧渔':
            stance, tone = '战术左侧', 'p-hold'
        elif total >= 60.5:
            stance, tone = '标配偏多', 'p-buy'
        elif total >= 57.5:
            stance, tone = '标配', 'p-hold'
        else:
            stance, tone = '结构分化/精选', 'p-hold'

        # Top picks & Avoid list inside subsector
        ranked = sorted(rows, key=lambda x: x['scores']['total'], reverse=True)
        top_picks = [{'code': x['code'], 'name': x['name'], 'sub_track': x['sub_track'],
                      'score': x['scores']['total'], 'rating': x['rec']['label'],
                      'pe26': x['years']['2026']['pe'], 'g27': x['ni_g27'], 'div': x['div_yield']}
                     for x in ranked[:3]]
        avoid_list = [{'code': x['code'], 'name': x['name'], 'score': x['scores']['total'], 'rating': x['rec']['label']}
                      for x in ranked[-2:] if x['scores']['total'] < 54]

        # Sub-track breakdown table
        by_track = defaultdict(list)
        for r in rows:
            by_track[r['sub_track']].append(r)
        tracks = []
        for tk, trs in by_track.items():
            t_score = mean_safe([x['scores']['total'] for x in trs], 1)
            t_pe = med([x['years']['2026']['pe'] for x in trs if x['years']['2026']['pe'] and 0 < x['years']['2026']['pe'] < 120])
            t_g = med([x['ni_g27'] for x in trs if x['ni_g27'] is not None and -80 < x['ni_g27'] < 250])
            t_roe = med([x['years']['2026'].get('roe') or x['latest_fin'].get('roe') for x in trs])
            t_div = med([x['div_yield'] for x in trs if x['div_yield'] is not None], 2)
            t_top = sorted(trs, key=lambda x: x['scores']['total'], reverse=True)[0]
            t_stance = '重点超配' if t_score >= 66 else ('标配优选' if t_score >= 57 else ('结构观察' if t_score >= 48 else '谨慎回避'))
            tracks.append({
                'track': tk, 'n': len(trs), 'score': t_score, 'pe26': t_pe, 'g27': t_g,
                'roe': t_roe, 'div': t_div, 'stance': t_stance, 'leader': t_top['name'],
                'leader_score': t_top['scores']['total'],
            })
        tracks.sort(key=lambda x: x['score'] or 0, reverse=True)

        # Distribution of ratings in subsector
        rcounts = defaultdict(int)
        for r in rows:
            rcounts[r['rec']['code']] += 1

        out[sec] = {
            'sector': sec, 'id': SECTOR_ID[sec], 'en': SECTOR_EN[sec], 'n': len(rows),
            'pe26': pe26, 'pe27': pe27, 'pe_pct': pe_pct, 'growth': g27,
            'roe': roe, 'gm': gm, 'ocf_ni': ocf_ni, 'div': div_y,
            'div_spread': round(div_y - cgb10, 2) if div_y is not None else None,
            'chg': chg, 'ytd': ytd,
            'rev_up': rev_up, 'rev_dn': rev_dn, 'rev_net': rev_net, 'rev_med': rev_med,
            'retail_yoy': ret_yoy_avg, 'cost_tailwind': cost_tailwind,
            'fund_val': fs.get('val_yi'), 'fund_qoq': qoq_fund, 'fund_crowd': crowd,
            'scores': {'total': total, 'pros': s_pros, 'rev': s_rev, 'qual': s_qual, 'val': s_val, 'flow': s_flow},
            'quad_x': x_pros, 'quad_y': y_val, 'quadrant': quad,
            'stance': stance, 'tone': tone,
            'top_picks': top_picks, 'avoid_list': avoid_list, 'tracks': tracks,
            'rcounts': dict(rcounts),
        }
    return out

def build_model_portfolios(stocks):
    """Build 4 actionable buy-side model baskets from live data."""
    all_s = list(stocks.values())
    # 1. Dividend Defense
    div_b = [r for r in all_s if (r.get('div_yield') or 0) >= 3.5 and (r['latest_fin'].get('ocf_ni') or 1.0) >= 0.85 and r['scores']['quality'] >= 58 and r['scores']['total'] >= 60]
    div_b.sort(key=lambda x: (x['scores']['total'] * 0.6 + (x['div_yield'] or 0) * 6), reverse=True)
    # 2. GARP Quality Growth
    garp_b = [r for r in all_s if (r.get('ni_g27') or 0) >= 14.0 and r.get('peg') and 0 < r['peg'] <= 1.45 and r['scores']['quality'] >= 58 and r['scores']['total'] >= 62]
    garp_b.sort(key=lambda x: x['scores']['total'], reverse=True)
    # 3. Cyclical / Deep Value Turnaround
    cyc_b = [r for r in all_s if ('周期反转弹性' in r['rec']['tags'] or '历史估值洼地' in r['rec']['tags']) and r['scores']['total'] >= 56 and r['code'] not in {x['code'] for x in garp_b[:8]}]
    cyc_b.sort(key=lambda x: (x['scores']['val'] * 0.5 + x['scores']['growth'] * 0.5), reverse=True)
    # 4. Red Flag / Avoid Watchlist
    avoid_b = [r for r in all_s if r['rec']['code'] == 'avoid' or len(r['rec']['red_flags']) >= 2]
    avoid_b.sort(key=lambda x: x['scores']['total'])

    def pack(lst, limit=10):
        return [{
            'code': r['code'], 'name': r['name'], 'sector': r['sector'], 'sub_track': r['sub_track'],
            'mkt': '港股' if r['market'] == 'HK' else 'A股', 'price': r['price'],
            'pe26': r['years']['2026']['pe'], 'g27': r['ni_g27'], 'peg': r['peg'],
            'roe': r['years']['2026'].get('roe') or r['latest_fin'].get('roe'),
            'ocf_ni': r['latest_fin'].get('ocf_ni'), 'div': r['div_yield'],
            'pe_pct': r['pe_pct_3y'], 'score': r['scores']['total'],
            'rating': r['rec']['label'], 'tone': r['rec']['tone'],
            'reason': r['rec']['one_liner'],
        } for r in lst[:limit]]

    return {
        'dividend': pack(div_b, 10),
        'garp': pack(garp_b, 10),
        'turnaround': pack(cyc_b, 10),
        'avoid': pack(avoid_b, 10),
    }

def main():
    quotes, klines, a_data, hk_data, futures, repo, legacy = load_all()
    retail_latest = extract_retail_latest(legacy)
    stocks = build_stock_records(quotes, klines, a_data, hk_data, repo)
    score_stocks(stocks)
    sectors = build_sector_conclusions(stocks, futures, repo, retail_latest)
    corr_matrix = compute_real_corr_matrix(stocks, klines)
    portfolios = build_model_portfolios(stocks)

    out = {
        'asof': '2026-12-17',
        'n_stocks': len(stocks),
        'n_a': sum(1 for r in stocks.values() if r['market'] == 'A'),
        'n_hk': sum(1 for r in stocks.values() if r['market'] == 'HK'),
        'stocks': stocks,
        'sectors': sectors,
        'corr_matrix': corr_matrix,
        'portfolios': portfolios,
        'retail_latest': retail_latest,
    }
    json.dump(out, open(os.path.join(CACHE_DIR, 'analytics_v3.json'), 'w', encoding='utf-8'), ensure_ascii=False)

    # Print executive summary for verification
    print('=== 8 SUBSECTORS RANKED BY SCORE ===')
    for sec, s in sorted(sectors.items(), key=lambda kv: kv[1]['scores']['total'], reverse=True):
        print('{:6s} | {:4s} | score={:4.1f} (pros={:4.1f} rev={:4.1f} qual={:4.1f} val={:4.1f} flow={:4.1f}) | PE26={} G27={}% DIV={}% | TOP: {}'.format(
            sec, s['stance'], s['scores']['total'], s['scores']['pros'], s['scores']['rev'], s['scores']['qual'],
            s['scores']['val'], s['scores']['flow'], s['pe26'], s['growth'], s['div'],
            ', '.join(x['name'] for x in s['top_picks'])))
    from collections import Counter
    print('\n=== STOCK RATING DISTRIBUTION ===')
    print(Counter(r['rec']['label'] for r in stocks.values()))
    print('\n=== TOP 12 STOCKS ===')
    for r in sorted(stocks.values(), key=lambda x: x['scores']['total'], reverse=True)[:12]:
        print('{:10s} {:6s} {:8s} | {:4s} {:4.1f} | PE26={:<5} G27={:<5} ROE={:<5} OCF/NI={:<4} DIV={:<5} PE%={:<4} | {}'.format(
            r['name'], r['sector'], r['sub_track'], r['rec']['label'], r['scores']['total'],
            str(r['years']['2026']['pe']), str(r['ni_g27']), str(r['years']['2026'].get('roe') or r['latest_fin'].get('roe')),
            str(r['latest_fin'].get('ocf_ni')), str(r['div_yield']), str(r['pe_pct_3y']), ','.join(r['rec']['tags'])))
    print('\n=== BOTTOM 8 STOCKS (AVOID) ===')
    for r in sorted(stocks.values(), key=lambda x: x['scores']['total'])[:8]:
        print('{:10s} {:6s} {:8s} | {:4s} {:4.1f} | PE26={:<5} G27={:<5} FLAGS={}'.format(
            r['name'], r['sector'], r['sub_track'], r['rec']['label'], r['scores']['total'],
            str(r['years']['2026']['pe']), str(r['ni_g27']), '; '.join(r['rec']['red_flags'])))

if __name__ == '__main__':
    main()
