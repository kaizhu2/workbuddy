#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
生成 updates.json 与 shared/l1-governance.json（覆盖全部 28 个终端模块）。
委托 tools/l1_governance.py 统一执行 L1 数据治理：
  - 统一汇率锚定 (USDCNY / HKDCNY / USDHKD)
  - 全部 28 个模块健康状态与新鲜度分级
  - 实体/代码主数据映射与清洗规则
"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)

import l1_governance
import build_l3_cache
import yf_consensus

if __name__ == "__main__":
    l1_governance.build_governance()
    build_l3_cache.build_l3_snapshot()
    try:
        yf_consensus.build_core_cache()
    except Exception as _e:
        print("[YF Consensus] skipped:", _e)
