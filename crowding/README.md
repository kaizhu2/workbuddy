# 港股板块交易拥挤度

GICS 二级行业成交额/成交量占全市场比例的历史分位监控终端，含策略回测与交易建议。

## 页面

`https://kaizhu2.github.io/workbuddy/crowding/`

## 数据

- 数据源：腾讯财经日线接口（`web.ifzq.gtimg.cn`）
- 样本区间：2024-01-02 起（2023-12-31 为周日），719 个交易日
- 股票池：2,446 只有效港股；GICS 分类覆盖 558 只流动性较好的标的、61 个二级行业
- 数据文件：`data.js`（约 1.3 MB），包含全市场每日成交额/成交量、61 个行业每日成交额/成交量、行业市值与成分股、42 个合格子行业的等权日收益率

## 功能

1. **市场概览**：顶部交易建议（基于当前策略信号生成）、最拥挤/最清淡 TOP6、子行业市值与成交表（可展开查看成分股）
2. **行业拥挤度**：按 GICS 一级行业分组勾选二级行业，查看占比与历史分位时序；勾选状态本地持久化
3. **自定义主题**：输入 1–20 只股票创建多个主题，浏览器端拉取历史数据并计算占比/分位，主题与勾选状态保存在 localStorage
4. **策略回测**：八种策略——横截面选股三类（反转 / 动量 / 过热回避）+ 单行业阈值择时五类（窄带反转 50/55、回撤控制 35/65、稳健经典 30/70、收益最大化 80/95、追高 80/60 对照）；可调调仓周期与持仓数、交易成本、净值曲线、回撤、分年度收益、当前板块信号
5. **全局平滑**：四个页面共用 1–22 日平滑窗口，任一处调整全站联动并记忆（默认 10 日）。概览的占比、分位、排名与回测信号均按平滑后序列计算
6. **口径切换**：成交额 / 成交量
7. **增量更新**：拉取实时行情，只追加或刷新最新交易日（盘中数据需收盘后再次更新）

## 回测口径

- 板块池：当前总市值 > 1000 亿港元且成分股 > 3 只的 42 个 GICS 二级行业
- 收益率：行业内成分股等权日收益（腾讯前复权收盘价）
- 分位：扩张窗口（仅用当日及以前数据），信号收盘生成、次日起生效，无前视偏差
- 成本：按单边换手率双向扣减
- 基准：同一板块池的等权组合
- 阈值择时：每个子行业独立判断，分位穿越买入/卖出阈值时建仓/平仓，中间区间维持原仓位（滞回），空仓部分为现金；按日监控信号，不使用调仓周期与持仓数参数。阈值组合基于 42 个行业的分散化，夏普与回撤数据会优于研究报告中的行业中位数口径

## 数据生成

```bash
python3 fetch_data.py          # 全市场与行业日度成交额/成交量（CI 每日增量刷新，只写基础字段）
python3 add_mcap.py            # 行业及个股市值、成交额
python3 build_backtest_data.py # 合格子行业等权日收益率
python3 build_long_history.py  # 分段抓取 2014 至今的长历史（history.js）
python3 build_api_data.py      # 生成个股成交占比数据（api-data.js）
node compare_backtest.js       # 单维/多维/自适应口径回测对比
```

**数据文件分层**（CI 只刷新 `data.js`，派生与长历史文件独立存放，互不覆盖）：
- `data.js` — 基础数据：日期轴、全市场与行业成交、GICS 分类（CI 每日刷新）
- `derived.js` — 派生数据：市值、个股成交额、回测收益（含 `backtestDates` 对齐轴）
- `history.js` — 长历史：2014 至今，42 行业的成交额/换手率/动量/波动率多维序列
- `api-data.js` — 个股成交占比历史（供 CrowdingAPI 使用）

## 拥挤度数据接口 CrowdingAPI

`crowding_engine.js` 暴露了可复用的 `CrowdingAPI`，供本站及其他项目读取**每只个股的拥挤度历史数据**。纯前端、无依赖，也支持 Node `require`。

在页面引入（按顺序）：
```html
<script src="crowding_engine.js"></script>
<script src="data.js"></script>
<script src="derived.js"></script>
<script src="history.js"></script>
<script src="api-data.js"></script>
```
调用示例：
```js
const api = new CrowdingAPI();              // 自动读取 window 上的数据文件

api.stockLatest('00700');                   // 最新拥挤度分位（0-100）：16.5
api.stockSeries('00700');                   // 历史序列（数组）
api.stockSeries('00700', {smooth:20, objects:true}); // [{date,score}, ...]

api.industryLatest('Banks');                // 行业多维分项 {ratio,turnover,momentum,volatility,composite}
api.industrySeries('Banks', {dim:'composite'}); // 行业多维拥挤度序列
api.ranking();                              // 全行业拥挤度排名（降序）
```
接口方法：
| 方法 | 说明 |
|---|---|
| `stockSeries(code, opts)` | 个股拥挤度历史；`opts`: `smooth`(默认10)、`dim`、`objects`(返回日期对象) |
| `stockLatest(code, opts)` | 个股最新拥挤度 |
| `industrySeries(ind, opts)` | 行业拥挤度序列；`dim`: `composite`/`ratio`/`turnover`/`mom`/`vol` |
| `industryLatest(ind, opts)` | 行业最新多维分项 |
| `ranking(opts)` | 全行业排名 |
| `inUniverse(code)` / `industryOf(code)` | 分类查询 |

个股拥挤度定义：个股成交额占全市场成交额比例的**扩张窗口历史分位**（10 日平滑），0-100，越高越拥挤。数据覆盖 2024-01 至今；行业多维数据覆盖 2014 至今。数据为静态快照，**不构成投资建议**。

## 多维口径与回测效果

`bt-dimmode` 支持三种口径：`single`（单维成交占比）、`multi`（四维合成）、`adaptive`（多维+市场状态自适应阈值）。12 年样本的诚实结论见 `/crowding/upgrade_report.html`：
- 所有择时策略均跑输买入持有（12 年 +570%）；
- 多维合成的价值在**降低回撤与换手**（50/55 回撤 -32%→-18%），而非提高收益；
- 自适应阈值在宽阈值策略上改善风险调整收益。
