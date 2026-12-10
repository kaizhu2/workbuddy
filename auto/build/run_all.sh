#!/usr/bin/env bash
# 汽车销量分析 · 一键重新抓取全部数据源
# 由 GitHub Actions（每周日 15:30 北京时间 / workflow_dispatch）调用。
set -uo pipefail
cd "$(dirname "$0")"

echo "=== [1/4] 主流品牌销量（中国汽车工程学会 Autolink + 比亚迪官方快报）==="
python3 fetch_brand.py || { echo "品牌抓取失败"; exit 1; }

echo "=== [2/4] 全国乘用车零售月度（乘联分会 CPCA，无头浏览器）==="
python3 fetch_cpca.py || { echo "月度零售抓取失败"; exit 1; }

echo "=== [3/4] 乘用车周度零售/批发（CADA 车市扫描）==="
python3 fetch_cpca_weekly.py || { echo "周度抓取失败"; exit 1; }

echo "=== [4/4] 品牌周订单（极速车情 / 新能源探索录）==="
python3 fetch_weekly_orders.py || { echo "周订单抓取失败"; exit 1; }

echo "=== 校验生成的数据文件 ==="
python3 verify.py
