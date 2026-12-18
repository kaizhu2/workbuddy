#!/usr/bin/env python3
"""港股价格复权修正: 处理腾讯前复权接口未及时回溯的合股(缩股)与拆股(送转)价格断层。

虽然主抓取接口已切换为港股专用前复权接口 hkfqkline/get (qfqday)，但部分近期
合股(缩股)或特殊拆股事件仍可能存在未回溯的整数倍价格断层，会污染收益率标签与回测。
本模块作为兜底复权校验层：
  1) 合股(缩股): 单日跳涨 >= 1.8 倍且接近整数 k>=2，前后多日价格平稳 -> 历史价 × k
  2) 拆股(送转): 单日跳跌至 <= 0.56 倍(1/k, k>=2)且接近精确整数分母，前后多日价格高度平稳 -> 历史价 ÷ k
按精确整数倍 k 缩放而非原始比值 r，从而保留公司行为当日真实的涨跌幅。
多个事件从后往前累积复权，不修改入参。
"""


def detect_consolidations(rows, lo=1.45, tol=0.13, post_dev=0.25, pre_dev=0.25, min_ratio=1.8):
    """rows: [[date, price], ...] (按日期升序)。返回 [(idx, factor, k, 'cons'), ...]。"""
    n = len(rows)
    out = []
    for i in range(1, n):
        p0 = rows[i - 1][1]
        p1 = rows[i][1]
        if not p0 or not p1 or p0 <= 0 or p1 <= 0:
            continue
        r = p1 / p0
        if r < max(lo, min_ratio):
            continue
        k = round(r)
        if k < 2 or abs(r - k) / k > tol:
            continue
        # 跳变前 3 日稳定性校验
        pre = [rows[j][1] for j in range(max(0, i - 3), i) if rows[j][1] and rows[j][1] > 0]
        if len(pre) >= 2 and max(abs(x / p0 - 1) for x in pre) > pre_dev:
            continue
        # 跳变后 4 日(含当日)相对跳变日价格稳定 -> 真合股的新平台
        post = [rows[j][1] for j in range(i, min(n, i + 4)) if rows[j][1] and rows[j][1] > 0]
        if len(post) < 3:
            continue
        if max(abs(x / p1 - 1) for x in post) > post_dev:
            continue
        out.append((i, float(k), k, "cons"))
    return out


def detect_splits(rows, tol=0.09, pre_dev=0.15, post_dev=0.16, min_k=2):
    """检测未复权的拆股/大比例送转(1拆k)。
    判据比合股更严格，避免误伤真实闪崩(闪崩通常伴随前后剧烈波动或持续阴跌)。
    返回 [(idx, 1.0/k, k, 'split'), ...]。"""
    n = len(rows)
    out = []
    for i in range(1, n):
        p0 = rows[i - 1][1]
        p1 = rows[i][1]
        if not p0 or not p1 or p0 <= 0 or p1 <= 0:
            continue
        inv = p0 / p1
        if inv < (min_k - tol * min_k):
            continue
        k = round(inv)
        if k < min_k or abs(inv - k) / k > tol:
            continue
        # 拆股前 3 日须平稳
        pre = [rows[j][1] for j in range(max(0, i - 3), i) if rows[j][1] and rows[j][1] > 0]
        if len(pre) < 2 or max(abs(x / p0 - 1) for x in pre) > pre_dev:
            continue
        # 拆股后 4 日(含当日)须平稳在新平台
        post = [rows[j][1] for j in range(i, min(n, i + 4)) if rows[j][1] and rows[j][1] > 0]
        if len(post) < 3 or max(abs(x / p1 - 1) for x in post) > post_dev:
            continue
        out.append((i, 1.0 / k, k, "split"))
    return out


def detect_corp_actions(rows):
    """合并检测合股与拆股事件，按日期索引升序返回 [(idx, factor, k, kind), ...]。"""
    ev = detect_consolidations(rows) + detect_splits(rows)
    ev.sort(key=lambda x: x[0])
    return ev


def adjust_close(rows):
    """对 [[date, close], ...] 做合股/拆股兜底前复权, 返回 (新rows, 事件列表)。不修改入参。"""
    ev = detect_corp_actions(rows)
    if not ev:
        return [list(r) for r in rows], []
    out = [list(r) for r in rows]
    for i, factor, k, kind in reversed(ev):
        for j in range(i):
            if out[j][1] and out[j][1] > 0:
                out[j][1] = out[j][1] * factor
    for row in out:
        if row[1]:
            row[1] = round(row[1], 4)
    return out, ev


def adjust_ohlc(rows, close_col=4, price_cols=(1, 2, 3, 4)):
    """对多列价格行做合股/拆股兜底前复权(所有价格列一起缩放)。
    close_col: 用于检测事件的收盘价列索引; price_cols: 需要缩放的价格列。
    腾讯K线格式为 [date, open, close, high, low] -> close_col=2。"""
    close_rows = [[r[0], r[close_col]] for r in rows if len(r) > close_col and r[close_col]]
    ev = detect_corp_actions(close_rows)
    if not ev:
        return [list(r) for r in rows], []
    out = [list(r) for r in rows]
    valid_idx = [i for i, r in enumerate(rows) if len(r) > close_col and r[close_col]]
    for ci, factor, k, kind in reversed(ev):
        orig_i = valid_idx[ci]
        for j in range(orig_i):
            for col in price_cols:
                if len(out[j]) > col and out[j][col] and out[j][col] > 0:
                    out[j][col] = round(out[j][col] * factor, 4)
    return out, ev


if __name__ == "__main__":
    print("price_adjust: 合股/拆股前复权修正模块 (被 build/fetch/analysis 复用)")
