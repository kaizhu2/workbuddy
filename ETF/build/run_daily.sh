#!/usr/bin/env bash
# 每日数据更新：抓取 → 指标 → 最新截面评分（跳过因子回测）→ 场外联接 → data.js
set -euo pipefail
cd "$(dirname "$0")"
export ETF_HOME="${ETF_HOME:-$PWD}"
export ETF_OUT="${ETF_OUT:-$PWD/../data.js}"
echo "[1/5] fetch"
python3 fetch.py
echo "[2/5] analyze"
python3 analyze.py
echo "[3/5] score (daily, 不重跑回测)"
python3 final_score.py --daily
echo "[4/5] feeder"
python3 feeder.py
echo "[4.5/5] 国家队20日分时均值（失败不阻断主数据）"
python3 intraday_avg.py || echo "warn: 分时均值计算失败，沿用上次结果"
echo "[5/5] mkdata"
python3 mkdata.py
echo "done -> $ETF_OUT"
