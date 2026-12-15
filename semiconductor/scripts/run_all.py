#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""半导体终端 · 每日全量数据更新（定时任务入口）

按顺序执行：
  1. scripts/fetch_daily_prices.py  —— TrendForce / DRAMeXchange 现货价（DRAM/NAND 等全品类）
  1b. scripts/fetch_cfm_history.py —— CFM闪存市场周度历史（独立口径，半年）
  2. scripts/update_quotes.py       —— 50 家核心公司行情快照（A/H/美股）回写 sector_data.js
  3. scripts/fetch_leader_prices.py —— 四大支柱 52 家龙头近 140 日股价+成交额（美股/A/H/TW/KR）
  4. scripts/build_leader_charts.py —— 重建四支柱「行业龙头股价走势」图并写回 sector_data.js

退出码：全部失败 → 1（让 workflow 显式失败，避免静默不更新）；任一成功 → 0。
"""
import subprocess, sys, os, time

HERE = os.path.dirname(os.path.abspath(__file__))
JOBS = [
    ('现货价抓取', [sys.executable, os.path.join(HERE, 'fetch_daily_prices.py')]),
    ('CFM周度历史', [sys.executable, os.path.join(HERE, 'fetch_cfm_history.py'), '--workers', '8']),
    ('核心公司行情', [sys.executable, os.path.join(HERE, 'update_quotes.py')]),
    ('龙头股价+成交额', [sys.executable, os.path.join(HERE, 'fetch_leader_prices.py')]),
    ('龙头走势图构建', [sys.executable, os.path.join(HERE, 'build_leader_charts.py')]),
]

failed = []
for name, cmd in JOBS:
    print(f'\n=== {name} ===', flush=True)
    t0 = time.time()
    try:
        rc = subprocess.call(cmd, cwd=os.path.dirname(HERE))
    except Exception as e:
        print(f'  异常: {e}')
        rc = -1
    print(f'--- {name} 结束 rc={rc} 用时 {time.time() - t0:.1f}s')
    if rc != 0:
        failed.append(name)

print('\n=== 汇总 ===')
if len(failed) == len(JOBS):
    print('全部任务失败:', failed)
    sys.exit(1)
if failed:
    print('部分任务失败（继续提交已完成部分）:', failed)
else:
    print('全部任务成功')
sys.exit(0)
