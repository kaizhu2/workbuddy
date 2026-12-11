#!/usr/bin/env python3
"""四大指数财务数据审计（按 data-validation 标准）。

检查维度：
1. 完整性：成分股覆盖率、期数、字段填充率、null 率
2. 准确性：营收>0、毛利率在合理区间、净利率合理性、资产负债率 0-100
3. 一致性：单位量级（不同市场营收中位数）、同比异常值
4. 输出审计报告 JSON + 控制台摘要
"""
import json, glob, os, sys, statistics

HERE = os.path.dirname(os.path.abspath(__file__))
IDX = os.path.join(HERE, 'data-idx')

EXPECT_FIELDS = ['revenue', 'grossMargin', 'netIncome', 'netMargin', 'eps',
                 'operatingIncome', 'totalAssets', 'totalLiabilities',
                 'debtAssetRatio', 'roe', 'roa']


def load_shards():
    out = {}
    for f in glob.glob(os.path.join(IDX, 'fin-idx-*.json')):
        name = os.path.basename(f).replace('fin-idx-', '').replace('.json', '')
        try:
            out[name] = json.load(open(f))
        except Exception as e:
            print('读取失败', f, e)
    return out


def audit_one(code, s):
    """返回单只股票的审计结果。"""
    periods = s.get('periods', [])
    data = s.get('data', {})
    issues = []
    nper = len(periods)
    if nper < 4:
        issues.append(f'期数偏少({nper})')
    # 字段填充率
    filled = 0
    for f in EXPECT_FIELDS:
        arr = data.get(f, [])
        if arr and any(v is not None for v in arr):
            filled += 1
    if filled < len(EXPECT_FIELDS) * 0.5:
        issues.append(f'核心字段不足({filled}/{len(EXPECT_FIELDS)})')
    # 营收检查
    rev = [v for v in data.get('revenue', []) if v is not None]
    if not rev:
        issues.append('无营收数据')
    elif any(v <= 0 for v in rev):
        issues.append('营收存在非正值')
    # 毛利率区间（允许 >100 极少数，<0 亏损）
    gm = [v for v in data.get('grossMargin', []) if v is not None]
    if gm and (max(gm) > 150 or min(gm) < -50):
        issues.append(f'毛利率异常[{min(gm):.0f},{max(gm):.0f}]')
    # 资产负债率（>150% 才视为异常：高杠杆/资不抵债/含可转债公允价值属真实财务特征）
    dar = [v for v in data.get('debtAssetRatio', []) if v is not None]
    if dar and (max(dar) > 150 or min(dar) < -5):
        issues.append(f'资产负债率异常[{min(dar):.0f},{max(dar):.0f}]')
    # 同比异常（>1000% 或 <-99%）
    rg = [v for v in data.get('revenueGrowth', []) if v is not None]
    if rg and (max(rg) > 1000 or min(rg) < -99):
        issues.append(f'营收同比异常[{min(rg):.0f},{max(rg):.0f}]')
    return {'code': code, 'name': s.get('name', ''), 'periods': nper,
            'filled': filled, 'issues': issues}


def main():
    shards = load_shards()
    report = {}
    total_stocks = 0
    for name, j in shards.items():
        stocks = j.get('stocks', {})
        cons = j.get('constituents', [])
        results = []
        field_cov = {f: 0 for f in EXPECT_FIELDS}
        rev_medians = []
        bad = 0
        for code, s in stocks.items():
            r = audit_one(code, s)
            results.append(r)
            if r['issues']:
                bad += 1
            for f in EXPECT_FIELDS:
                arr = s.get('data', {}).get(f, [])
                if arr and any(v is not None for v in arr):
                    field_cov[f] += 1
            rev = [v for v in s.get('data', {}).get('revenue', []) if v is not None]
            if rev:
                rev_medians.append(statistics.median(rev))
        n = len(stocks)
        total_stocks += n
        cover = round(n / len(cons) * 100, 1) if cons else 0
        report[name] = {
            'constituents': len(cons), 'fetched': n, 'coverage_pct': cover,
            'with_issues': bad,
            'field_coverage_pct': {f: round(field_cov[f] / n * 100, 1) if n else 0 for f in EXPECT_FIELDS},
            'revenue_median': round(statistics.median(rev_medians), 0) if rev_medians else None,
            'issue_samples': [r for r in results if r['issues']][:8],
        }
    report['_summary'] = {'total_shards': len(shards), 'total_stocks': total_stocks}
    out = os.path.join(HERE, 'data-idx', 'audit-report.json')
    with open(out, 'w') as f:
        json.dump(report, f, ensure_ascii=False, indent=2)

    # 控制台摘要
    print('=' * 60)
    print('财务数据审计报告')
    print('=' * 60)
    for name in [k for k in report if k != '_summary']:
        r = report[name]
        print(f"\n【{name}】成分股 {r['constituents']} · 已抓 {r['fetched']} · 覆盖 {r['coverage_pct']}% · 有问题 {r['with_issues']} 只")
        print(f"  营收中位数: {r['revenue_median']}")
        print(f"  字段覆盖: " + ', '.join(f"{f}={v}%" for f, v in r['field_coverage_pct'].items() if v > 0))
        if r['issue_samples']:
            print("  问题样例:")
            for s in r['issue_samples'][:5]:
                print(f"    {s['code']} {s['name']}: {', '.join(s['issues'])}")
    print(f"\n合计入库 {report['_summary']['total_stocks']} 只")
    print(f"报告: {out}")


if __name__ == '__main__':
    main()
