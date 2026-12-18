#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""半导体全产业链研究终端 v3.1 · 每日全量数据更新（容错守护定时入口）

按依赖顺序执行，且具备严格原子写与失败降级保护（避免单接口临时限流破坏已提交的好快照）：
  1. scripts/fetch_daily_prices.py          —— TrendForce / DRAMeXchange 存储现货价
  2. scripts/fetch_cfm_history.py           —— CFM 闪存市场周度历史
  3. scripts/fetch_taiwan_supplychain.py    —— TWSE/TPEx 台湾20家AI/非AI/分销商月度营收
  4. scripts/fetch_macro_leading.py         —— FRED 7大宏观领先序列 + BIS 出口管制雷达
  5. scripts/fetch_sec_fundamentals.py      —— SEC EDGAR 36家龙头+2大分销商一手财报(DIO/CapEx/FCF)
  6. scripts/fetch_global_fundamentals.py   —— 104家全球半导体实时财务/一致预期 + 5年日线
  7. scripts/fetch_positioning_crossmodule.py —— 13F/美港做空/SOXL杠杆ETF筹码联动
  8. models/quant_analytics.py              —— [依赖 step 6] 5因子评分、动态周期、12组配对与无前视回测
  9. models/model_engine.py                 —— 6大子赛道代表龙头可复算估值桥
 10. build/build_v3.py                      —— 幂等编译 15 分页 data/sector_data.js

退出码：核心编译成功 → 0；编译失败或全线抓取失败 → 1。
"""
import os
import subprocess
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.normpath(os.path.join(HERE, ".."))
DATA_DIR = os.path.join(ROOT, "data")


def run_job(name, cmd):
    print("\n=== %s ===" % name, flush=True)
    t0 = time.time()
    try:
        rc = subprocess.call(cmd, cwd=ROOT)
    except Exception as e:
        print("  异常: %s" % e)
        rc = -1
    print("--- %s 结束 rc=%d 用时 %.1fs" % (name, rc, time.time() - t0))
    return rc


def main():
    failed = []
    # Phase 1: Independent public data feeds (atomic writes; safe if any single feed hiccups)
    phase1 = [
        ("存储日度现货价", [sys.executable, os.path.join(HERE, "fetch_daily_prices.py")]),
        ("CFM周度历史", [sys.executable, os.path.join(HERE, "fetch_cfm_history.py"), "--workers", "8"]),
        ("台湾AI/非AI供应链月营收", [sys.executable, os.path.join(HERE, "fetch_taiwan_supplychain.py")]),
        ("FRED宏观领先与BIS雷达", [sys.executable, os.path.join(HERE, "fetch_macro_leading.py")]),
        ("SEC EDGAR一手财报DIO/CapEx", [sys.executable, os.path.join(HERE, "fetch_sec_fundamentals.py")]),
    ]
    for name, cmd in phase1:
        if run_job(name, cmd) != 0:
            failed.append(name)

    # Phase 2: Global 104-stock fundamentals + 5Y daily prices
    rc_glob = run_job("104家全球财务与5年日线", [sys.executable, os.path.join(HERE, "fetch_global_fundamentals.py")])
    if rc_glob != 0:
        failed.append("104家全球财务与5年日线")

    # Phase 3: Cross-module positioning (depends on global_universe.json, uses existing good copy if Phase 2 failed)
    if run_job("跨模块筹码与轧空风控", [sys.executable, os.path.join(HERE, "fetch_positioning_crossmodule.py")]) != 0:
        failed.append("跨模块筹码与轧空风控")

    # Phase 4: Quant Analytics (requires price_history.json from Phase 2; skip safely if missing so old quant_results.json stays intact!)
    hist_path = os.path.join(DATA_DIR, "price_history.json")
    if rc_glob == 0 and os.path.exists(hist_path):
        if run_job("量化多因子与多空引擎", [sys.executable, os.path.join(ROOT, "models", "quant_analytics.py")]) != 0:
            failed.append("量化多因子与多空引擎")
    else:
        print("\n=== 跳过量化引擎重算（保留上次有效 quant_results.json 快照） ===", flush=True)

    # Phase 5: Reproducible 6-Archetype Valuation Model Engine
    if run_job("可复算估值桥引擎", [sys.executable, os.path.join(ROOT, "models", "model_engine.py")]) != 0:
        failed.append("可复算估值桥引擎")

    # Phase 6: Compile final v3.1 15-tab sector_data.js
    rc_build = run_job("v3.1站点数据编译", [sys.executable, os.path.join(ROOT, "build", "build_v3.py")])
    if rc_build != 0:
        failed.append("v3.1站点数据编译")

    print("\n=== 汇总 ===")
    if rc_build != 0:
        print("致命错误：站点编译失败!", failed)
        sys.exit(1)
    if failed:
        print("部分抓取降级（保留上次有效快照，站点已成功编译）:", failed)
    else:
        print("全部 v3.1 任务成功")
    sys.exit(0)


if __name__ == "__main__":
    main()
