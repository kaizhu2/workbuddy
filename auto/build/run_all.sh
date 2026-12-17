#!/usr/bin/env bash
# 汽车销量分析 · 一键重新抓取全部数据源
# 由 GitHub Actions（每天 04:44 北京时间 / workflow_dispatch）调用。
set -uo pipefail
cd "$(dirname "$0")"

echo "=== [1/15] 主流品牌销量（中国汽车工程学会 Autolink + 比亚迪官方快报）==="
python3 fetch_brand.py || { echo "品牌抓取失败"; exit 1; }

echo "=== [2/15] 全国乘用车零售月度（乘联分会 CPCA，无头浏览器）==="
python3 fetch_cpca.py || { echo "月度零售抓取失败"; exit 1; }

echo "=== [3/15] 乘用车周度零售/批发（CADA 车市扫描）==="
python3 fetch_cpca_weekly.py || { echo "周度抓取失败"; exit 1; }

echo "=== [4/15] 品牌周订单（极速车情 / 新能源探索录）==="
python3 fetch_weekly_orders.py || { echo "周订单抓取失败"; exit 1; }

echo "=== [5/15] 汽车出口（乘联分会正文 + 中商情报网厂商出口榜）==="
python3 fetch_export.py || { echo "出口抓取失败"; exit 1; }

echo "=== [6/15] 分车型销量榜（懂车帝/乘联分会 + 盖世研究院）==="
python3 fetch_models.py || { echo "分车型抓取失败"; exit 1; }

echo "=== [7/15] 工信部减免购置税新能源车型备案目录 ==="
python3 fetch_miit.py || { echo "工信部备案抓取失败"; exit 1; }

echo "=== [8/15] 中汽协 CAAM 月度产销（工信部转载） ==="
python3 fetch_caam.py || { echo "中汽协数据抓取失败"; exit 1; }

echo "=== [9/15] 公安部机动车保有量 / 新注册登记 ==="
python3 fetch_holdings.py || { echo "保有量数据抓取失败"; exit 1; }

echo "=== [10/15] 核心标的（东财F10 / 同花顺 / 腾讯证券） ==="
python3 fetch_equities.py || { echo "核心标的抓取失败"; exit 1; }

echo "=== [11/15] 核心标的销量与 ASP（公司年报/产销快报整理） ==="
python3 fetch_sales.py || { echo "销量整理失败"; exit 1; }

echo "=== [12/15] 乘联分会分品牌月度销量（盖世汽车转载厂商销量榜）==="
python3 fetch_brand_monthly.py || { echo "分品牌月度抓取失败"; exit 1; }

echo "=== [13/15] 出海分析（海外工厂 + 乘联会分企业出口）==="
python3 build_overseas.py || { echo "出海数据生成失败"; exit 1; }

echo "=== [14/15] 国内库存估算（CADA 官方库存系数 + 分品牌估算）==="
python3 build_inventory.py || { echo "库存数据生成失败"; exit 1; }

echo "=== [15/15] 海外主要国家渠道库存估算（sell-in/sell-out 差额法）==="
python3 build_overseas_inventory.py || { echo "海外库存数据生成失败"; exit 1; }

echo "=== 校验生成的数据文件 ==="
python3 verify.py
