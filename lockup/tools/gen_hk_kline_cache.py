#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""本地预生成港股5年日K缓存 (腾讯源)。
用途: CI runner 上腾讯K线整体不可达, 港股无兜底源会导致策略页港股样本归零。
在腾讯可用的环境运行本脚本, 生成的 cache/kline2_hk_*.json 会随仓库提交,
CI 端 backtest.kline_market 读到缓存后直接复用, 港股样本不再依赖 CI 网络。
东财 push2his 已作为 CI 端主源加入 backtest.py, 网络正常时会自动刷新缓存。
用法: python3 gen_hk_kline_cache.py
"""
import concurrent.futures as cf
import datetime as dt
import os
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import backtest  # noqa
import new_listings  # noqa


def collect_codes():
    today = dt.date.today()
    start = (today - dt.timedelta(days=365 * 5)).isoformat()
    ipos = backtest.build_hk_ipos((dt.date.fromisoformat(start) - dt.timedelta(days=370)).isoformat(),
                                  (today - dt.timedelta(days=80)).isoformat())
    have = {str(x["code"]).zfill(5) for x in ipos}
    try:
        nl = new_listings.discover_hk(days=730, verbose=False)
        for x in nl:
            c = str(x["code"]).zfill(5)
            if c not in have:
                have.add(c)
    except Exception as e:
        print(f"[警告] 新股合并失败: {repr(e)[:100]}", flush=True)
    return sorted(have), start, today.isoformat()


def main():
    codes, ks, ke = collect_codes()
    print(f"[港股缓存] {len(codes)} 只 × {ks} ~ {ke}", flush=True)

    def gen(code):
        sym = "hk" + code
        rows = []
        for _ in range(2):
            try:
                rows = backtest._kline_span(sym, ks, ke)
            except Exception:
                rows = []
            if rows:
                break
        if rows:
            backtest.save(f"kline2_hk_{sym}.json", {"end": ke, "full": rows})
        return code, len(rows)

    ok = 0
    t0 = time.time()
    with cf.ThreadPoolExecutor(6) as ex:
        for i, (code, n) in enumerate(ex.map(gen, codes), 1):
            if n:
                ok += 1
            else:
                print(f"  [空] {code}", flush=True)
            if i % 50 == 0:
                print(f"  [进度] {i}/{len(codes)} 成功{ok}", flush=True)
    print(f"[完成] {ok}/{len(codes)} 只写入缓存, 耗时 {time.time()-t0:.1f}s", flush=True)


if __name__ == "__main__":
    main()
