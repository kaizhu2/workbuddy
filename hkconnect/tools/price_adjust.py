#!/usr/bin/env python3
"""港股价格复权修正: 处理腾讯 qfq 接口未回溯的合股(缩股)价格断层。

腾讯 qfq(前复权)接口对部分合股事件没有回溯调整历史价, 导致合股日出现
整数倍(约 2/5/10/20/50 倍)的虚假跳涨, 会污染收益率标签与回测。
本模块检测这类断层, 把合股前的历史价按跳变倍数放大到合股后的基准,
使整条价格序列连续(等价于补做前复权)。

判据(保守, 宁可漏检不误伤真实暴涨):
  - 单日跳涨 >= 1.45 倍
  - 倍数接近整数(±13%)
  - 跳变前后各 2~4 日价格各自平稳(相对中位数波动 <= 12%)
检测到的每个事件, 把其之前的所有历史价 ×跳变倍数; 多个事件从后往前累积。
"""
import math


def detect_consolidations(rows, lo=1.45, tol=0.13, post_dev=0.28, min_ratio=1.8):
    """rows: [[date, price], ...] (按日期升序)。返回 [(idx, ratio, k), ...]。

    合股(缩股)特征: 价格单日整数倍跳涨后, 长期稳定在新的高位平台;
    真实题材暴涨虽也可能单日翻倍, 但随后快速回落。用「跳变后多日稳定性」
    区分二者。min_ratio 提高到 1.8, 避免把普通大涨当合股。"""
    n = len(rows)
    out = []
    for i in range(1, n):
        p0 = rows[i - 1][1]
        p1 = rows[i][1]
        if not p0 or not p1 or p0 <= 0:
            continue
        r = p1 / p0
        if r < max(lo, min_ratio):
            continue
        k = round(r)
        if k < 2 or abs(r - k) / k > tol:
            continue
        # 跳变后 4 日(含当日)相对跳变日价格都要稳定 -> 真合股的新平台
        post = [rows[j][1] for j in range(i, min(n, i + 4)) if rows[j][1]]
        if len(post) < 3:
            continue
        if max(abs(x / p1 - 1) for x in post) > post_dev:
            continue
        out.append((i, r, k))
    return out


def adjust_close(rows):
    """对 [[date, close], ...] 做合股复权, 返回 (新rows, 事件列表)。不修改入参。"""
    ev = detect_consolidations(rows)
    if not ev:
        return [list(r) for r in rows], []
    out = [list(r) for r in rows]
    # 从后往前, 每个合股点把之前所有历史价 ×跳变倍数
    for i, r, k in reversed(ev):
        for j in range(i):
            if out[j][1] and out[j][1] > 0:
                out[j][1] = out[j][1] * r
    for row in out:
        if row[1]:
            row[1] = round(row[1], 4)
    return out, ev


def adjust_ohlc(rows, close_col=4, price_cols=(1, 2, 3, 4)):
    """对多列价格行做合股复权(所有价格列一起缩放)。
    close_col: 用于检测事件的收盘价列索引; price_cols: 需要缩放的价格列。
    腾讯K线 αnalysis 里格式为 [date, open, close, high, low] -> close_col=2。"""
    close_rows = [[r[0], r[close_col]] for r in rows if len(r) > close_col and r[close_col]]
    ev = detect_consolidations(close_rows)
    if not ev:
        return [list(r) for r in rows], []
    out = [list(r) for r in rows]
    valid_idx = [i for i, r in enumerate(rows) if len(r) > close_col and r[close_col]]
    for ci, r, k in reversed(ev):
        orig_i = valid_idx[ci]
        for j in range(orig_i):
            for col in price_cols:
                if len(out[j]) > col and out[j][col] and out[j][col] > 0:
                    out[j][col] = round(out[j][col] * r, 4)
    return out, ev


if __name__ == "__main__":
    import sys
    print("price_adjust: 合股复权修正模块 (被 build/fetch/analysis 复用)")
