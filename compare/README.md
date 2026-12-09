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
4. **加载策略**：点击查询后先用静态库即时渲染三张图（零等待），再在后台并发补充实时数据并逐步刷新；每只股票状态标签显示最终数据完整度。

## 功能

### 1. 估值对比（未来12个月）
NTM PE / PS / PB 多股票走势。**频率策略：1年 / 3年用日度数据，5年 / 10年用周度数据（每周取最后交易日）**——由预生成的 10 年日频估值序列（`valseries-data.json`）降采样得到，切换范围可见真实点数差异（1年≈251、3年≈752、5年≈262、10年≈523）。下方表格按股票列出 **PE / PS / PB 各自的当前值 + 近5年分位**（不再显示 10/25/50/75/90 分位）。口径：倍数 = 股价 ÷ 未来12个月每股基本面；当前值取序列最新点，分位不含当日。默认用静态日频估值（stockanalysis 季度估值锚点 × 前复权股价插值），实时数据可用时自动替换为东方财富 / TradingView 完整 NTM 算法。

### 2. 股价对比
前复权价（自动还原拆股/合股/分红），起点归一化开关，下方表格含区间涨跌（红涨绿跌）、最高/最低/交易日数。

**拆股/合股系统性处理**：静态股价用腾讯/新浪前复权、实时美股用东方财富后复权归一化到当前价，两条链都在数据源层还原了拆股/合股；展示层另有一道 `normalizeSplits()` 兜底——即使数据源偶发返回未复权片段（如 NVDA 10:1 拆股出现 1000→100 的骤降），也能识别接近 1/N 或 N 的异常倍率并把历史段缩放到最新股本口径，保证曲线连续。只有精确匹配 3/4/5/10/20 倍（±3%）才触发，不会误伤真实市场波动。

**多类别 / 特殊代码类型**：美股带点代码（BRK.B / BRK.A / BF.B）与别名（BRK、BRKB、BRK-B、BRK/B 等）统一归一化到标准 ticker；GOOG（C 类）与 GOOGL（A 类）作为两只独立股票分别对待。静态库已覆盖 BRK.B / BRK.A / GOOG。`finKey()`、`mktOf()`、`toLiveCode()` 与 `live.js` 的别名表对齐，用户新增股票时无论写 `BRK.B US`、`BRK-B` 还是 `BRKB` 都能正确匹配数据并标注为美股。

### 3. 财务数据对比（40+ 指标）
- **历史 20 个季度真实值**：来自 stockanalysis.com，覆盖 4 大报表：
  - 利润表：Revenue、Revenue Growth%、Gross Profit、Gross Margin%、EBITDA、EBITDA Margin%、Operating Income、EBIT Margin%、Op Growth%、Net Income、Net Margin%、EPS、EPS Growth%
  - 费用：研发费用、研发费用%、SG&A、SG&A%、折旧摊销及其占比
  - 资产负债：总资产、总负债、资产负债率%、有息负债、净负债、应收、应付、存货、其他长期资产、合约负债
  - 运营效率：存货周转天数、应收账款账期、应付账款账期
  - 现金流：FCF、CAPEX、回购金额、派息金额、每股股息
  - 回报率：ROA、ROE、ROIC；其他：股本数
- **未来 2 个季度预测**（虚线菱形）：来自 stockanalysis.com 分析师一致预期（EPS / 营收 / 同比，31/36 只股票覆盖），实时环境下补充 TradingView 预期，其他指标无季度预测则留空。
- 下方表格逐季显示具体数字，`*` 标注预测值，`—` 表示该公司无此指标披露（按要求留空）。
- 指标按组显示在标签栏，时间范围联动截取季度数。

## 数据来源

| 数据 | 来源 | 方式 |
|---|---|---|
| 估值 / 财报 TTM / 一致预期 | 东方财富、TradingView（复用 peband 的 `live.js`） | 浏览器实时 |
| 10年日频估值序列（PE/PS/PB） | stockanalysis 季度估值锚点 × 前复权股价插值 | 静态 `valseries-data.json`（`fetch_valforecast.py` 生成），支持真实日/周频率 |
| 未来2季度 EPS/营收/同比预测 | stockanalysis.com forecast | 静态 `forecast-data.json`（31/36 只覆盖） |
| 前复权股价 | 腾讯、新浪财经 | 静态 `price-data.json`（10年日线兜底）+ 浏览器实时补充 |
| 40+ 财务指标 × 20 季度 | stockanalysis.com | 预生成静态 `fin-data.json`（`fetch_fin.py` 抓取，支持美股/港股/A股） |

静态数据覆盖 39 只股票（财务 + 10 年前复权股价，含 BRK.B / BRK.A / GOOG 多类别股票）；用户新增但不在库中的股票回退到实时数据源。点击查询后静态库即时出图，实时接口失败也不会白屏——这是解决「股价图不显示 / 等待时间长」的关键。估值图优先用实时日频数据（1/3年日度、5/10年周度），不可达时用 stockanalysis 季度估值兜底。分位计算已修复为「当前值取最新点、历史不含当日、序列按日期升序」。

## 文件结构

```
stock-compare/
├── index.html          # 页面结构 + 样式
├── app.js              # 应用逻辑：标签全选、两阶段查询、三张图、状态
├── fin-data.json       # 预生成财务数据库（stockanalysis.com）
├── price-data.json     # 预生成前复权股价（39只×10年日线，腾讯/新浪）
├── valseries-data.json # 预生成10年日频估值序列（支持日/周频率切换）
├── forecast-data.json  # 预生成未来2季度预测（stockanalysis forecast）
├── vendor/
│   ├── echarts.min.js
│   └── live.js         # 数据层（复用 peband）
├── fetch_fin.py        # 财务数据抓取脚本（构建时用）
├── fetch_prices.py     # 股价数据抓取脚本（构建时用）
├── fetch_valforecast.py# 日频估值+预测生成脚本（构建时用）
└── README.md
```

## 说明

- 更新时间、查询状态均由用户点击驱动，不会在后台静默刷新。
- 个别市场/公司的部分指标缺失（如 Meta 无存货、多数互联网公司早期无股息、RPO/员工数无标准季度序列）按要求留空，不做臆造。
- 金额按各公司记账币种，未做汇率换算；预测数据仅供研究参考。
