#!/usr/bin/env python3
"""用东财 F10 财务指标接口，为 stockanalysis 抓取不到的股票
（目前 A:002624 / HK:2899）补齐季度财务数据，结构与 fin-data.json 一致。

东财接口返回的是「年初至今累计」值，本脚本按报告期相邻相减还原单季度值；
比率类指标（毛利率/净利率/ROE/资产负债率/周转天数等）本身就是时点或期间比率，直接取用。
"""
import json, sys, urllib.request, urllib.parse, time

UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36'
EM = 'https://datacenter-web.eastmoney.com/api/data/v1/get'

# 需要补齐的股票 -> (东财 reportName, secucode, 市场)
TARGETS = {
    'A:002624': ('RPT_F10_FINANCE_MAINFINADATA', '002624.SZ', 'A'),
    'HK:2899':  ('RPT_HKF10_FN_GMAININDICATOR', '02899.HK', 'HK'),
}

# 累计型金额字段（需相邻相减还原单季）
CUM_FIELDS_A = {
    'revenue': 'TOTALOPERATEREVE', 'grossProfit': 'MLR', 'netIncome': 'PARENTNETPROFIT',
    'eps': 'EPSJB', 'operatingIncome': 'OPPROFIT',
}
RATIO_FIELDS_A = {
    'grossMargin': 'XSMLL', 'netMargin': 'XSJLL', 'roe': 'ROEJQ', 'roa': 'ZZCJLL',
    'debtAssetRatio': 'ZCFZL', 'inventoryDays': 'CHZZTS', 'receivableDays': 'YSZKZZTS',
    'revenueGrowth': 'TOTALOPERATEREVETZ', 'netIncomeGrowth': 'PARENTNETPROFITTZ',
}
CUM_FIELDS_HK = {
    'revenue': 'OPERATE_INCOME', 'grossProfit': 'GROSS_PROFIT', 'netIncome': 'HOLDER_PROFIT',
    'eps': 'BASIC_EPS',
}
RATIO_FIELDS_HK = {
    'grossMargin': 'GROSS_PROFIT_RATIO', 'netMargin': 'NET_PROFIT_RATIO', 'roe': 'ROE',
    'roa': 'ROA', 'roic': 'ROIC', 'debtAssetRatio': 'DEBT_ASSET_RATIO',
    'revenueGrowth': 'OPERATE_INCOME_YOY', 'netIncomeGrowth': 'HOLDER_PROFIT_YOY',
}


def fetch_all(report, secucode):
    url = EM + '?' + urllib.parse.urlencode({
        'reportName': report, 'columns': 'ALL',
        'filter': f'(SECUCODE="{secucode}")',
        'pageNumber': 1, 'pageSize': 24,
        'sortColumns': 'REPORT_DATE', 'sortTypes': -1,
    })
    req = urllib.request.Request(url, headers={'User-Agent': UA})
    for i in range(3):
        try:
            with urllib.request.urlopen(req, timeout=25) as r:
                j = json.loads(r.read().decode('utf-8', 'ignore'))
            rows = ((j.get('result') or {}).get('data') or [])
            return rows
        except Exception as e:
            if i == 2:
                print('  FETCH FAIL', secucode, e, file=sys.stderr)
                return []
            time.sleep(1.5 * (i + 1))
    return []


def num(v):
    if v is None: return None
    try: return float(v)
    except Exception: return None


def quarter_from_cum(values, spans):
    """累计值 -> 单季值：相邻报告期相减；首期用累计值/年进度近似。"""
    out = [None] * len(values)
    for i in range(len(values)):
        cur = values[i]
        if cur is None: continue
        if i + 1 < len(values) and values[i + 1] is not None and spans[i] > spans[i + 1]:
            out[i] = cur - values[i + 1]
        else:
            out[i] = cur  # 最早一期无上期可减，保留累计值
    return out


def build(key, report, secucode, mkt):
    rows = fetch_all(report, secucode)
    if not rows:
        return None
    cum_map = CUM_FIELDS_A if mkt == 'A' else CUM_FIELDS_HK
    ratio_map = RATIO_FIELDS_A if mkt == 'A' else RATIO_FIELDS_HK

    # 统一按报告期升序排序，去重（同一期可能有累计+单季多行，取累计口径 startDate 最早者）
    by_date = {}
    for r in rows:
        d = (r.get('REPORT_DATE') or '')[:10]
        if not d: continue
        old = by_date.get(d)
        start = (r.get('START_DATE') or '')[:10]
        if old is None or start < (old.get('_start') or '9999'):
            rr = dict(r); rr['_start'] = start; by_date[d] = rr
    dates = sorted(by_date.keys())[-20:]
    arr = [by_date[d] for d in dates]

    # 计算每个报告期的累计月数（用于累计转单季）
    spans = []
    for r in arr:
        d = (r.get('REPORT_DATE') or '')[:10]
        s = (r.get('_start') or '')[:10]
        try:
            yy, mm = int(d[:4]), int(d[5:7])
            sy, sm = (int(s[:4]), int(s[5:7])) if s else (yy, 1)
            spans.append((yy - sy) * 12 + (mm - sm) or 12)
        except Exception:
            spans.append(12)

    data = {}
    for field, src in cum_map.items():
        vals = [num(r.get(src)) for r in arr]
        data[field] = quarter_from_cum(vals, spans)
    for field, src in ratio_map.items():
        data[field] = [num(r.get(src)) for r in arr]

    # 派生：同比（单季口径）
    for field in ('revenueGrowth', 'netIncomeGrowth'):
        if field in data:
            continue
    # 补常见别名字段，保证前端 FIN_METRICS 能取到
    if 'netIncomeGrowth' in data:
        data['opGrowth'] = data['netIncomeGrowth'][:]
    # 现金流的东财指标接口多无明细，留空让前端兜底
    periods = dates
    fields = [f for f, v in data.items() if any(x is not None for x in v)]
    return {
        'name': {'A:002624': '完美世界', 'HK:2899': '紫金矿业'}[key],
        'code': key, 'periods': periods, 'data': data,
        'fields': fields, 'source': 'eastmoney-f10',
    }


def main():
    fn = sys.argv[1] if len(sys.argv) > 1 else 'fin-data.json'
    with open(fn) as f:
        out = json.load(f)
    for key, (report, secucode, mkt) in TARGETS.items():
        r = build(key, report, secucode, mkt)
        if r and r.get('fields'):
            out['stocks'][key] = r
            print(f'{key}: periods={len(r["periods"])} fields={len(r["fields"])} [patched]')
        else:
            print(f'{key}: patch failed, keep existing')
    with open(fn, 'w') as f:
        json.dump(out, f, ensure_ascii=False, separators=(',', ':'))
    print('done')


if __name__ == '__main__':
    main()
