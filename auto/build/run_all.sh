#!/usr/bin/env bash
# 汽车销量分析 · 一键重新抓取全部数据源
# 由 GitHub Actions（每天 04:44 北京时间 / workflow_dispatch）调用。
set -uo pipefail
cd "$(dirname "$0")"

echo "=== [1/16] 主流品牌销量（中国汽车工程学会 Autolink + 比亚迪官方快报）==="
python3 fetch_brand.py || { echo "品牌抓取失败"; exit 1; }

echo "=== [2/16] 全国乘用车零售月度（乘联分会 CPCA，无头浏览器）==="
python3 fetch_cpca.py || { echo "月度零售抓取失败"; exit 1; }

echo "=== [3/16] 乘用车周度零售/批发（CADA 车市扫描）==="
python3 fetch_cpca_weekly.py || { echo "周度抓取失败"; exit 1; }

echo "=== [4/16] 品牌周订单（极速车情 / 新能源探索录）==="
python3 fetch_weekly_orders.py || { echo "周订单抓取失败"; exit 1; }

echo "=== [5/16] 汽车出口（乘联分会正文 + 中商情报网厂商出口榜）==="
python3 fetch_export.py || { echo "出口抓取失败"; exit 1; }

echo "=== [6/16] 分车型销量榜（懂车帝/乘联分会 + 盖世研究院）==="
python3 fetch_models.py || { echo "分车型抓取失败"; exit 1; }

echo "=== [7/16] 工信部减免购置税新能源车型备案目录 ==="
python3 fetch_miit.py || { echo "工信部备案抓取失败"; exit 1; }

echo "=== [8/16] 中汽协 CAAM 月度产销（工信部转载） ==="
python3 fetch_caam.py || { echo "中汽协数据抓取失败"; exit 1; }

echo "=== [9/16] 公安部机动车保有量 / 新注册登记 ==="
python3 fetch_holdings.py || { echo "保有量数据抓取失败"; exit 1; }

echo "=== [10/16] 核心标的（东财F10 / 同花顺 / 腾讯证券） ==="
python3 fetch_equities.py || { echo "核心标的抓取失败"; exit 1; }

echo "=== [11/16] 核心标的销量与 ASP（公司年报/产销快报整理） ==="
python3 fetch_sales.py || { echo "销量整理失败"; exit 1; }

echo "=== [12/16] 乘联分会分品牌月度销量（盖世汽车转载厂商销量榜）==="
python3 fetch_brand_monthly.py || { echo "分品牌月度抓取失败"; exit 1; }

echo "=== [13/16] 出海分析（海外工厂 + 乘联会分企业出口）==="
python3 build_overseas.py || { echo "出海数据生成失败"; exit 1; }

echo "=== [14/16] 国内库存估算（CADA 官方库存系数 + 分品牌估算）==="
python3 build_inventory.py || { echo "库存数据生成失败"; exit 1; }

echo "=== [15/16] 海外主要国家渠道库存估算（sell-in/sell-out 差额法）==="
python3 build_overseas_inventory.py || { echo "海外库存数据生成失败"; exit 1; }

echo "=== [16/19] 中国品牌海外销量 TOP20 国家（销量 + 市占率 · 年度/YTD）==="
python3 build_overseas_country.py || { echo "海外分国销量数据生成失败"; exit 1; }

echo "=== [17/22] 汽车行业国内法规与海外贸易壁垒政策矩阵 ==="
python3 build_policy.py || { echo "政策数据生成失败"; exit 1; }

echo "=== [18/22] 上游成本、行业利润率与车企单车经济性 ==="
python3 build_cost_cycle.py || { echo "成本盈利数据生成失败"; exit 1; }

echo "=== [19/22] P0 价格战先行指标（VIA/PPI/降价）+ CABIA 动力电池 + SAMR 召回 ==="
python3 build_price_battery.py || { echo "价格电池数据生成失败"; exit 1; }

echo "=== [20/22] P0 交易面筹码共振（港股通南向 + SFC 空头 + A/H 溢价 + 5年分位）==="
python3 build_trading.py || { echo "交易筹码数据生成失败"; exit 1; }

echo "=== [21/22] P1 全球 9 大整车对标 + 海关 HS 8703 出口均价 ==="
python3 build_global_peers.py || { echo "全球对标数据生成失败"; exit 1; }

echo "=== [22/22] 8维行业周期时钟与全标的 6维量化评级引擎 ==="
python3 build_strategy.py || { echo "投资策略引擎生成失败"; exit 1; }

echo "=== 校验生成的数据文件 ==="
python3 verify.py
