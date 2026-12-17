#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""半导体全产业链研究终端 v3.0 · 每日全量数据更新（定时任务入口）

按顺序执行：
  1. scripts/fetch_daily_prices.py        —— TrendForce / DRAMeXchange 现货价
  2. scripts/fetch_cfm_history.py         —— CFM闪存市场周度历史
  3. scripts/fetch_global_fundamentals.py —— 104家全球半导体公司实时财务/一致预期 + 5年日线
  4. scripts/fetch_sec_fundamentals.py    —— SEC EDGAR 34家美股龙头季度DIO/DSO/GM/R&D/递延收入
  5. models/quant_analytics.py            —— 5因子评分、8大子赛道结论、12组Beta中性配对、无前视回测
  6. models/model_engine.py               —— 6大子赛道代表龙头可复算估值桥
  7. build/build_v3.py                    —— 生成 15 分页 data/sector_data.js

退出码：全部失败 → 1；任一成功 → 0。
"""
import os
import subprocess
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.normpath(os.path.join(HERE, ".."))

JOBS = [
    ("现货价抓取", [sys.executable, os.path.join(HERE, "fetch_daily_prices.py")]),
    ("CFM周度历史", [sys.executable, os.path.join(HERE, "fetch_cfm_history.py"), "--workers", "8"]),
    ("104家全球财务与行情", [sys.executable, os.path.join(HERE, "fetch_global_fundamentals.py")]),
    ("SEC一手财报DIO", [sys.executable, os.path.join(HERE, "fetch_sec_fundamentals.py")]),
    ("量化多因子与多空引擎", [sys.executable, os.path.join(ROOT, "models", "quant_analytics.py")]),
    ("可复算估值桥引擎", [sys.executable, os.path.join(ROOT, "models", "model_engine.py")]),
    ("v3.0站点数据编译", [sys.executable, os.path.join(ROOT, "build", "build_v3.py")]),
]

failed = []
for name, cmd in JOBS:
    print("\n=== %s ===" % name, flush=True)
    t0 = time.time()
    try:
        rc = subprocess.call(cmd, cwd=ROOT)
    except Exception as e:
        print("  异常: %s" % e)
        rc = -1
    print("--- %s 结束 rc=%d 用时 %.1fs" % (name, rc, time.time() - t0))
    if rc != 0:
        failed.append(name)

print("\n=== 汇总 ===")
if len(failed) == len(JOBS):
    print("全部任务失败:", failed)
    sys.exit(1)
if failed:
    print("部分任务失败（继续提交已完成部分）:", failed)
else:
    print("全部任务成功")
sys.exit(0)
