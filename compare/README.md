# 同行业股票对比

一个纯前端的单页应用，对 A股 / 港股 / 美股进行**估值、股价、财务数据**三个维度的横向对比，UI 参考 [kaizhu2/workbuddy crowding](https://kaizhu2.github.io/workbuddy/crowding/)，估值算法复用 [peband](https://kaizhu2.github.io/workbuddy/peband/) 的实战数据层，财务数据来自 stockanalysis.com 海外财报库。

**线上地址**：https://kaizhu2.github.io/workbuddy/compare/

## 打开方式

双击 `index.html` 即可（已验证 `file://` 下可加载）。或本地起服务：

```bash
cd stock-compare && python3 -m http.server 8765
# 打开 http://localhost:8765/
```

## 使用方法

1. **选股**：点击分类标签 = 清空当前已选、全选该类所有股票；可增删股票、新增分类；改动自动存 localStorage。
2. **查询**：点「▶ 查询数据」才开始加载实时数据。上方状态栏 + 选股区「运行状态」+ 逐股状态标签（✓完整 / !部分缺失 / ×无数据 / ◌查询中）让你清楚知道每只股票每一项的加载情况。点击后会显示更新时间。
3. **控制**：1/3/5/10 年标签统一控制三张图；估值图切 PE/PS/PB；股价图切归一化；财务图切 40+ 指标。

## 功能

### 1. 估值对比（未来12个月）
NTM PE / PS / PB 多股票走势 + 下方表格（当前值 + 近5年 10/25/50/75/90 分位 + 分位条）。口径：倍数 = 股价 ÷ 未来12个月每股基本面。数据来自东方财富 / TradingView。

### 2. 股价对比
前复权价（自动还原拆股/合股/分红），起点归一化开关，下方表格含区间涨跌（红涨绿跌）、最高/最低/交易日数。

### 3. 财务数据对比（40+ 指标）
- **历史 20 个季度真实值**：来自 stockanalysis.com，覆盖 4 大报表：
  - 利润表：Revenue、Revenue Growth%、Gross Profit、Gross Margin%、EBITDA、EBITDA Margin%、Operating Income、EBIT Margin%、Op Growth%、Net Income、Net Margin%、EPS、EPS Growth%
  - 费用：研发费用、研发费用%、SG&A、SG&A%、折旧摊销及其占比
  - 资产负债：总资产、总负债、资产负债率%、有息负债、净负债、应收、应付、存货、其他长期资产、合约负债
  - 运营效率：存货周转天数、应收账款账期、应付账款账期
  - 现金流：FCF、CAPEX、回购金额、派息金额、每股股息
  - 回报率：ROA、ROE、ROIC；其他：股本数
- **未来 2 个季度预测**（虚线菱形）：来自 TradingView 一致预期（EPS / 营收 / 同比），其他指标无季度预测则留空。
- 下方表格逐季显示具体数字，`*` 标注预测值，`—` 表示该公司无此指标披露（按要求留空）。
- 指标按组显示在标签栏，时间范围联动截取季度数。

## 数据来源

| 数据 | 来源 | 方式 |
|---|---|---|
| 估值 / 财报 TTM / 一致预期 | 东方财富、TradingView（复用 peband 的 `live.js`） | 浏览器实时 |
| 估值历史兜底（PE/ForwardPE/PS/PB） | stockanalysis.com | 静态 `fin-data.json`，图中以虚线 +「(季)」标注 |
| 前复权股价 | 腾讯、东财 | 浏览器实时 |
| 40+ 财务指标 × 20 季度 | stockanalysis.com | 预生成静态 `fin-data.json`（`fetch_fin.py` 抓取，支持美股/港股/A股） |

静态财务数据覆盖 36 只股票；用户新增但不在库中的股票，财务图回退到实时数据源（字段较少）。估值图优先用实时日频数据，当某市场实时 K 线不可达时自动切换到 stockanalysis 的季度估值历史（保证估值图始终可用）。

## 文件结构

```
stock-compare/
├── index.html          # 页面结构 + 样式
├── app.js              # 应用逻辑：标签全选、查询按钮、三张图、状态
├── fin-data.json       # 预生成财务数据库（stockanalysis.com）
├── vendor/
│   ├── echarts.min.js
│   └── live.js         # 数据层（复用 peband）
├── fetch_fin.py        # 财务数据抓取脚本（构建时用）
└── README.md
```

## 说明

- 更新时间、查询状态均由用户点击驱动，不会在后台静默刷新。
- 个别市场/公司的部分指标缺失（如 Meta 无存货、多数互联网公司早期无股息、RPO/员工数无标准季度序列）按要求留空，不做臆造。
- 金额按各公司记账币种，未做汇率换算；预测数据仅供研究参考。
