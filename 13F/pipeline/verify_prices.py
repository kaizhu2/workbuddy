#!/usr/bin/env python3
"""价格复权校验：用 13F 申报数据反推真实成交价，验证 priceQ 是否已正确处理拆股/合股。

原理：
  13F 每季申报持股数 s 与市值 v，隐含价 v/s 即该季度末真实股价（未经任何复权）。
  若 priceQ 是前复权价，则 priceQ[q] 应等于 隐含价[q] / 累计复权因子 F[q]，
  其中 F 在拆股/合股季度跳变（如 10:1 拆股，F 从 10 变 1）。
  校验方法：对每个标的，计算 隐含价/priceQ 的比值序列 R[q]。
    - R 若为常数（不随季度跳变）→ priceQ 与真实价口径一致（已正确复权或无需复权）
    - R 若在某季度跳变 → priceQ 在该季度复权不一致（疑似未处理拆股）

  由于 13F 只覆盖部分持仓，隐含价用「同一标的当季所有基金 v/s 的中位数」。
  对 junk 标的（持仓值>CUSIP误映射）隐含价不可信，跳过。

用法： python3 verify_prices.py [--verbose]
"""
import json, gzip, os, statistics, sys

BASE = os.path.dirname(os.path.abspath(__file__))
VERBOSE = '--verbose' in sys.argv

def qlab(ds):
    y, m = int(ds[:4]), int(ds[5:7])
    return f'{y}Q{(m - 1) // 3 + 1}'

def main():
    raw = open(BASE + '/../data.js', encoding='utf-8').read()
    D, _ = json.JSONDecoder().raw_decode(raw[raw.find('=') + 1:])
    P, Q, T = D['priceQ'], D['meta']['quarters'], D['tickers']
    junk = set(D['meta'].get('junk') or [])
    holdings = json.load(gzip.open(BASE + '/holdings_raw.json.gz', 'rt', encoding='utf-8'))
    cmap = json.load(gzip.open(BASE + '/cusip_map_named.json.gz', 'rt', encoding='utf-8'))

    # 隐含价：t -> {qlab: [v/s,...]}
    imp = {}
    for _, f in holdings.items():
        for qdate, rows in f.get('quarters', {}).items():
            lab = qlab(qdate)
            if lab not in Q:
                continue
            for r in rows:
                t = (cmap.get(r.get('c')) or {}).get('t')
                if not t or isinstance(t, list) or not r.get('s') or not r.get('v') or r['v'] <= 0:
                    continue
                px = r['v'] / r['s']
                if 0 < px < 1e7:
                    imp.setdefault(t, {}).setdefault(lab, []).append(px)

    checked = consistent = 0
    split_ok, suspect = [], []
    for t, arr in P.items():
        if t in junk or len(arr) < 2:
            continue
        im = imp.get(t, {})
        # 构造 (隐含价/priceQ) 比值序列，只在两者都有值时
        rs = []
        for i, q in enumerate(Q):
            if i >= len(arr) or not arr[i] or arr[i] <= 0:
                continue
            vals = im.get(q)
            if not vals:
                continue
            m = statistics.median(vals)
            if m > 0:
                rs.append((q, m / arr[i]))
        if len(rs) < 2:
            continue
        checked += 1
        # 比值序列的相邻跳变：正常应稳定（±30%内）；拆股前复权会表现为常数比值
        jumps = []
        for i in range(1, len(rs)):
            r0, r1 = rs[i - 1][1], rs[i][1]
            if r0 > 0 and r1 > 0:
                j = r1 / r0
                if j > 1.5 or j < 0.67:
                    jumps.append((rs[i][0], round(j, 2)))
        if not jumps:
            consistent += 1
        else:
            # 区分：若 priceQ 自身在同季也跳变(拆股)，且比值序列跳变方向相反 → priceQ已复权(正常)
            # 简化判定：只要比值序列出现跳变就标记复查
            suspect.append((t, jumps))

    print(f'价格标的: {len(P)} | 可校验(有>=2季申报): {checked}')
    print(f'  口径一致(隐含价/priceQ 稳定): {consistent} ({consistent/max(1,checked)*100:.1f}%)')
    print(f'  比值跳变(需复查): {len(suspect)}')
    print('\n说明：NVDA/AVGO 等拆股标的，其 priceQ 已是前复权价，')
    print('  隐含价/priceQ 比值在拆股前为整数(如10)拆股后为1，属「已正确复权」而非错误。')
    print('  下方列出比值跳变样本供人工复核：')
    for t, jumps in sorted(suspect, key=lambda x: -len(x[1]))[:25]:
        nm = (T.get(t) or {}).get('name', '')[:26]
        print(f'  {t:8s} {nm:26s} 跳变: {jumps[:5]}')

if __name__ == '__main__':
    main()
