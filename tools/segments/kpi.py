#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""公司核心 KPI 抓取（A股 / 港股 / 美股）。

数据源：
  · 东财 F10 公司概况 / 主要财务指标（三市场各一个 reportName，字段名不同，下面逐一映射）
  · 腾讯 qt.gtimg.cn 实时行情：价格 / 涨跌幅 / 总市值（亿，市场本币）
  · frankfurter.dev 汇率：港股财报币种（常为人民币）≠ 港元市值时换算

口径要点（踩坑沉淀）：
  · A股 / 港股指标接口给的是「财年内累计值」；TTM = 本期累计 + 上财年全年 - 上财年同期。
  · 美股 GMAININDICATOR 含「单季报」行，TTM = 最近 4 个单季之和（勿用累计行直接当 TTM）。
  · 市值统一用腾讯实时值（亿，市场本币）；财报币种不同时先换算再求 PE / PS。
  · PE / PB 优先用交易所口径（A股 f39/f46、港股 PE_TTM/PB_TTM），美股用 市值÷TTM归母净利、
    市值÷最新归母权益 计算。
"""
import re
import time

import emlib

FQ_MAP = {'一季报': 1, '中报': 2, '半年报': 2, '三季报': 3, '年报': 4}


def _fq(report_type, date):
    for k, v in FQ_MAP.items():
        if k in str(report_type or ''):
            return v
    m = re.search(r'-(\d{2})$', str(date or ''))
    return {'03': 1, '06': 2, '09': 3, '12': 4}.get(m.group(1) if m else '') if m else None


def _fy(report_type, date):
    m = re.search(r'(\d{4})', str(report_type or ''))
    if m:
        return int(m.group(1))
    return int(str(date or '2000')[:4])


def fin_ccy(sym):
    """财报披露币种（港股常用人民币）。"""
    if sym['mkt'] != 'HK':
        return emlib.CCY_NAME[sym['mkt']]
    try:
        rows = emlib.em_rows('RPT_HKF10_INFO_PRODUCTSTRUCTURE', emlib.mkt_secu_filter(sym),
                             columns='ALL', page_size=8, source='F10')
        for r in rows:
            c = str(r.get('CURRENCY') or '').upper()
            if c in emlib.CCY_UNIT:
                return c
    except Exception:  # noqa: BLE001
        pass
    return 'HKD'


# ---------------- 公司概况 ----------------

def fetch_profile(sym):
    mkt = sym['mkt']
    rows = emlib.em_rows(
        {'A': 'RPT_F10_BASIC_ORGINFO', 'HK': 'RPT_HKF10_INFO_ORGPROFILE',
         'US': 'RPT_USF10_INFO_ORGPROFILE'}[mkt],
        emlib.mkt_secu_filter(sym), columns='ALL', page_size=2,
        source='F10' if mkt != 'US' else 'SECURITIES', sort=None)
    if not rows:
        return {}
    r = rows[0]
    g = lambda k: (str(r.get(k)).strip() if r.get(k) not in (None, '', 'None') else None)  # noqa: E731
    out = {
        'orgName': g('ORG_NAME'), 'nameEn': g('ORG_NAME_EN') or g('ORG_EN_ABBR'),
        'chairman': g('CHAIRMAN'), 'web': g('ORG_WEB'),
        'employees': emlib.num(g('EMP_NUM')),
        'address': g('ADDRESS') or g('REG_ADDRESS'),
        'listingDate': (g('LISTING_DATE') or '')[:10] or None,
        'foundDate': (g('FOUND_DATE') or '')[:10] or None,
        'industry': g('EM2016') or g('BELONG_INDUSTRY'),
        'industryFull': g('INDUSTRYCSRC1') or g('INDUSTRY_TYPE'),
        'market': g('TRADE_MARKET') or g('BELONG_MARKET') or g('SECURITY_TYPE'),
        'mainBusiness': g('MAIN_BUSINESS'),
        'fiscalEnd': g('YEAR_SETTLE_DAY'),
        'region': g('PROVINCE') or g('REG_PLACE') or g('COUNTRY'),
        'profile': g('ORG_PROFILE'),
    }
    return out


# ---------------- 财务指标 ----------------

def _ttm_from_cum(rows_sorted, key):
    """rows 按时间升序；返回 (ttm, latest_cum, ttm_available)。"""
    if not rows_sorted:
        return None, None, False
    L = rows_sorted[-1]
    latest = emlib.num(L.get(key))
    if L.get('_fq') == 4:
        return latest, latest, True
    prev_annual = next((r for r in reversed(rows_sorted[:-1]) if r.get('_fq') == 4 and r.get('_fy') == L['_fy'] - 1), None)
    prev_same = next((r for r in reversed(rows_sorted[:-1]) if r.get('_fq') == L['_fq'] and r.get('_fy') == L['_fy'] - 1), None)
    if prev_annual is None or prev_same is None:
        return None, latest, False
    a, s = emlib.num(prev_annual.get(key)), emlib.num(prev_same.get(key))
    if None in (latest, a, s):
        return None, latest, False
    return latest + a - s, latest, True


def fetch_financials(sym, ccy=None):
    """返回 {kpi: {...}, meta: {...}}，数值均为财报披露币种。"""
    mkt = sym['mkt']
    out = {'kpi': {}, 'meta': {}}
    if mkt == 'A':
        rows = emlib.em_rows('RPT_F10_FINANCE_MAINFINADATA', emlib.mkt_secu_filter(sym),
                             columns='ALL', page_size=80, source='F10')
        if not rows:
            # 兜底：datacenter 对部分 IP 限流时走 F10 网页版同源接口（字段完全一致）
            try:
                secu = sym['code'].split('.')
                code = secu[1].lower() + secu[0]
                j = emlib.http_json('https://emweb.securities.eastmoney.com/PC_HSF10/NewFinanceAnalysis/ZYZBAjaxNew?type=0&code=' + code, timeout=20)
                rows = (j.get('data') or []) or rows
            except Exception:  # noqa: BLE001
                pass
        for r in rows:
            r['_fq'] = _fq(r.get('REPORT_TYPE'), str(r.get('REPORT_DATE'))[:10])
            r['_fy'] = _fy(r.get('REPORT_TYPE'), str(r.get('REPORT_DATE'))[:10])
        rows = [r for r in rows if r.get('_fq')]
        rows.sort(key=lambda r: (r['_fy'], r['_fq']))
        if not rows:
            return out
        L = rows[-1]
        ttm_rev, cum_rev, ok1 = _ttm_from_cum(rows, 'TOTALOPERATEREVE')
        ttm_np, cum_np, ok2 = _ttm_from_cum(rows, 'PARENTNETPROFIT')
        k = out['kpi']
        k['revTtm'] = ttm_rev
        k['npTtm'] = ttm_np
        k['revLatestCum'] = cum_rev
        k['npLatestCum'] = cum_np
        k['revYoy'] = emlib.num(L.get('TOTALOPERATEREVETZ'))
        k['npYoy'] = emlib.num(L.get('PARENTNETPROFITTZ'))
        k['grossMargin'] = emlib.num(L.get('XSMLL'))
        k['netMargin'] = emlib.num(L.get('XSJLL'))
        k['roe'] = emlib.num(L.get('ROEJQ'))
        k['debtRatio'] = emlib.num(L.get('ZCFZL'))
        k['eps'] = emlib.num(L.get('EPSJB'))
        k['bps'] = emlib.num(L.get('BPS'))
        k['ocfPerShare'] = emlib.num(L.get('MGJYXJJE'))
        out['meta'].update(reportDate=str(L.get('REPORT_DATE'))[:10],
                           reportType=str(L.get('REPORT_TYPE') or ''),
                           ttmOk=ok1 and ok2)
    elif mkt == 'HK':
        rows = emlib.em_rows('RPT_HKF10_FN_MAININDICATOR', emlib.mkt_secu_filter(sym),
                             columns='ALL', page_size=80, source='F10')
        for r in rows:
            r['_fq'] = _fq(r.get('REPORT_TYPE'), str(r.get('REPORT_DATE'))[:10])
            r['_fy'] = _fy(r.get('REPORT_TYPE'), str(r.get('REPORT_DATE'))[:10])
        rows = [r for r in rows if r.get('_fq')]
        rows.sort(key=lambda r: (r['_fy'], r['_fq']))
        if not rows:
            return out
        L = rows[-1]
        ttm_rev, cum_rev, ok1 = _ttm_from_cum(rows, 'OPERATE_INCOME')
        ttm_np, cum_np, ok2 = _ttm_from_cum(rows, 'HOLDER_PROFIT')
        k = out['kpi']
        k['revTtm'] = ttm_rev
        k['npTtm'] = ttm_np
        k['revLatestCum'] = cum_rev
        k['npLatestCum'] = cum_np
        k['revYoy'] = emlib.num(L.get('OPERATE_INCOME_YOY'))
        k['npYoy'] = emlib.num(L.get('HOLDER_PROFIT_YOY'))
        k['grossMargin'] = emlib.num(L.get('GROSS_PROFIT_RATIO'))
        k['netMargin'] = emlib.num(L.get('NET_PROFIT_RATIO'))
        k['roe'] = emlib.num(L.get('ROE_YEARLY')) or emlib.num(L.get('ROE_AVG'))
        k['debtRatio'] = emlib.num(L.get('DEBT_ASSET_RATIO'))
        k['eps'] = emlib.num(L.get('BASIC_EPS'))
        k['bps'] = emlib.num(L.get('BPS'))
        k['peTtm'] = emlib.num(L.get('PE_TTM'))
        k['pb'] = emlib.num(L.get('PB_TTM'))
        k['divYield'] = emlib.num(L.get('DIVIDEND_RATE'))
        k['payout'] = emlib.num(L.get('DIVI_RATIO'))
        out['meta'].update(reportDate=str(L.get('REPORT_DATE'))[:10],
                           reportType=str(L.get('REPORT_TYPE') or ''),
                           ttmOk=ok1 and ok2)
    else:
        rows = emlib.em_rows('RPT_USF10_FN_GMAININDICATOR', emlib.mkt_secu_filter(sym),
                             columns='ALL', page_size=160, source='SECURITIES')
        sq = [r for r in rows if str(r.get('DATE_TYPE') or '') == '单季报']
        sq.sort(key=lambda r: str(r.get('REPORT_DATE') or ''))
        k = out['kpi']
        if len(sq) >= 4:
            last4 = sq[-4:]
            prev4 = sq[-8:-4]
            s = lambda rs, key: sum(emlib.num(r.get(key)) or 0 for r in rs)  # noqa: E731
            k['revTtm'] = s(last4, 'OPERATE_INCOME') or None
            k['npTtm'] = s(last4, 'PARENT_HOLDER_NETPROFIT') or None
            if prev4 and k['revTtm']:
                pr = s(prev4, 'OPERATE_INCOME')
                pn = s(prev4, 'PARENT_HOLDER_NETPROFIT')
                k['revYoy'] = (k['revTtm'] / pr - 1) * 100 if pr else None
                k['npYoy'] = (k['npTtm'] / pn - 1) * 100 if pn and pn > 0 else None
            k['grossMargin'] = (s(last4, 'GROSS_PROFIT') / k['revTtm'] * 100) if k['revTtm'] else None
            k['netMargin'] = (k['npTtm'] / k['revTtm'] * 100) if k['revTtm'] and k['npTtm'] else None
        Lq = sq[-1] if sq else (rows[-1] if rows else {})
        k['eps'] = emlib.num(Lq.get('BASIC_EPS'))
        k['roe'] = emlib.num(Lq.get('ROE_AVG'))
        k['debtRatio'] = emlib.num(Lq.get('DEBT_ASSET_RATIO'))
        k['currentRatio'] = emlib.num(Lq.get('CURRENT_RATIO'))
        out['meta'].update(reportDate=str(Lq.get('REPORT_DATE') or '')[:10],
                           reportType=str(Lq.get('REPORT_TYPE') or ''),
                           ttmOk=len(sq) >= 4)
        # 归母权益（算 PB 用）
        try:
            bal = emlib.em_rows('RPT_USF10_FN_BALANCE', emlib.mkt_secu_filter(sym) +
                                " (REPORT_DATE='%s')" % str(Lq.get('REPORT_DATE') or '')[:10],
                                columns='ALL', page_size=120, source='SECURITIES', sort=None)
            for r in bal:
                nm = str(r.get('ITEM_NAME') or '')
                if nm in ('归属于母公司股东权益', '股东权益合计', '所有者权益合计', '母公司股东权益合计'):
                    v = emlib.num(r.get('AMOUNT'))
                    if v:
                        k['equity'] = v
                        break
        except Exception:  # noqa: BLE001
            pass
    out['meta']['ccy'] = ccy or fin_ccy(sym)
    return out


# ---------------- 行情 / 估值 ----------------

def fetch_quote(sym, fx):
    """腾讯实时行情 → {price, chgPct, mcap(亿,市场本币), name, ...}。"""
    tx = emlib.tx_of(sym)
    q = emlib.tencent_quote([tx]).get(tx.lower())
    if not q or len(q) < 47:
        return {}
    f = q
    price = emlib.num(f[3])
    out = {
        'name': f[1] or None,
        'price': price,
        'prev': emlib.num(f[4]),
        'chgPct': emlib.num(f[32]),
        'mcap': emlib.num(f[45]),
        'floatMcap': emlib.num(f[44]),
        'turnoverPct': emlib.num(f[38]) if len(f) > 38 else None,
        'quoteTime': f[30] if len(f) > 30 else None,
    }
    if sym['mkt'] == 'A':
        out['peVendor'] = emlib.num(f[39])
        out['pbVendor'] = emlib.num(f[46])
    if sym['mkt'] in ('HK', 'US') and len(f) > 49:
        out['high52'] = emlib.num(f[48])
        out['low52'] = emlib.num(f[49])
    return out


def build_valuation(sym, quote, fin, fx):
    """合成 PE / PB / PS（市场本币口径）。财务值单位为本币元，先换算成「亿」。"""
    k = fin.get('kpi') or {}
    ccy = fin.get('meta', {}).get('ccy') or emlib.CCY_NAME[sym['mkt']]
    mkt_ccy = emlib.CCY_NAME[sym['mkt']]
    mcap = quote.get('mcap')   # 亿，市场本币

    def to_mkt_yi(v):
        """财报币种「元」→ 市场本币「亿」。"""
        if v is None:
            return None
        v = v / 1e8
        if ccy == mkt_ccy:
            return v
        usd = v / fx.get(ccy, 1.0)
        return usd * fx.get(mkt_ccy, 1.0)

    val = {}
    rev_ttm = to_mkt_yi(k.get('revTtm'))
    np_ttm = to_mkt_yi(k.get('npTtm'))
    if mcap:
        if sym['mkt'] == 'US':
            if np_ttm:
                val['pe'] = round(mcap / np_ttm, 2) if np_ttm > 0 else None
            if k.get('equity'):
                val['pb'] = round(mcap / (k['equity'] / 1e8 / fx.get(ccy, 1.0) * fx.get(mkt_ccy, 1.0)), 2)
        elif sym['mkt'] == 'HK':
            # 港股主指标接口自带交易所口径 PE_TTM / PB_TTM，直接用
            val['pe'] = k.get('peTtm')
            val['pb'] = k.get('pb')
        else:
            val['pe'] = quote.get('peVendor') or (round(mcap / np_ttm, 2) if np_ttm and np_ttm > 0 else None)
            val['pb'] = quote.get('pbVendor') or (round(quote.get('price') / k['bps'], 2)
                                                  if quote.get('price') and k.get('bps') else None)
        if rev_ttm:
            val['ps'] = round(mcap / rev_ttm, 2)
    val['mcapCcy'] = mkt_ccy
    val['finCcy'] = ccy
    val['fxUsed'] = None if ccy == mkt_ccy else round(fx.get(ccy, 0) / fx.get(mkt_ccy, 1), 4)
    return val


def fetch_kpi(sym, fx=None, seg_ccy=None):
    fx = fx or emlib.fx_rates()
    out = {'fx': fx}
    try:
        out['profile'] = fetch_profile(sym)
    except Exception as e:  # noqa: BLE001
        out['profile'] = {}
        out['profileErr'] = str(e)[:80]
    try:
        fin = fetch_financials(sym, ccy=seg_ccy)
    except Exception as e:  # noqa: BLE001
        fin = {'kpi': {}, 'meta': {'err': str(e)[:80]}}
    out['fin'] = fin
    try:
        out['quote'] = fetch_quote(sym, fx)
    except Exception as e:  # noqa: BLE001
        out['quote'] = {}
        out['quoteErr'] = str(e)[:80]
    out['valuation'] = build_valuation(sym, out.get('quote') or {}, fin, fx)
    return out


if __name__ == '__main__':
    import json
    import sys
    code = sys.argv[1] if len(sys.argv) > 1 else '600519'
    sym = emlib.parse_symbol(code)
    t0 = time.time()
    d = fetch_kpi(sym)
    print('%s %.1fs' % (code, time.time() - t0))
    print('quote:', {k: v for k, v in (d.get('quote') or {}).items() if k != 'quoteTime'})
    print('fin kpi:', d['fin']['kpi'])
    print('meta:', d['fin']['meta'])
    print('valuation:', d['valuation'])
