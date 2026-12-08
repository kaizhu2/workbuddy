# 多市场板块交易拥挤度（港股 / 美股 / A股）

GICS 二级行业成交额/成交量占全市场比例的历史分位监控终端。**研究市场已扩展到港股、美股、A股三个市场**，市场概览 / 行业拥挤度 / 自定义主题三页均通过二级标签切换市场；策略回测与交易建议层仍固定为港股 12 年权威样本（保留完整研究框架）。

## 页面

`https://kaizhu2.github.io/workbuddy/crowding/`

## 三市场概览

| 市场 | 代码 | 交易日 | 行业数 | 股票数 | 币种 | 预设主题 |
|---|---|---|---|---|---|---|
| 港股 | `hk` | 721 | 61 | 466 | 港元 | 科技龙头 / 金融地产 / 医药消费 |
| 美股 | `us` | 735 | 30 | 159 | 美元 | AI半导体 / 科技巨头 / 金融医药 |
| A股 | `cn` | 708 | 23 | 105 | 人民币 | 白酒消费 / 新能源 / 银行地产 |

- 每个市场预设 **3 个主题、各 12 只股票**；自定义主题可自由输入**同一市场**的代码组合（港股 5 位 / 美股字母 / A股 6 位）

### 数据质量说明（2026-12 修正）

- **美股 `PARA` 行情源污染**：腾讯 `usPARA.OQ` 的 OHLC 字段在某些年份返回成交量级数值（1e4–1e8），导致 `成交额=量×价` 虚高至 1e12–1e15，使该股在早期占据近 100% 市场成交额、其余行业占比被压到接近 0。已将股票池中的 `PARA` 更换为正确的继任代码 `PSKY`（Paramount Skydance），并在构建脚本中增加价格合法性校验（绝对上限 + 现价 ±10× 参考区间）自动剔除污染 K 线。修正后美股市场成交额量级稳定（最大/中位 < 3.3×），各起始日行业占比正常。
- **A股成交量单位不一致**：沪深主板成交量以「手」（100 股）计，科创板（688/689）以「股」计。构建脚本现对主板统一 ×100 归一，使成交额代理口径一致（此前中芯国际单股曾虚占 70%+ 市场成交额）。
- **美股市场市值**：此前行情快照代码缺少 `us` 前缀导致市值全为 0，已修正，现 30/30 行业市值完整。
- 上述修正均通过一键重建脚本 `build_multi_market.py` 生成，勿手工编辑数据文件。
- 二级标签切换市场时，下方对应图表、行业列表、主题与 KPI 同步切换
- 三个市场通过统一抽象接口 `MarketEngine` 计算拥挤度，接口详情见下文

## 数据

- 数据源：腾讯财经日线接口（`web.ifzq.gtimg.cn`），分段滚动抓取（单次上限 640 根）
- **双数据层（口径已统一核对）**：
  - **展示层**（市场概览 / 行业拥挤度 / 自定义主题）：`data.js`，2024-01-02 起约 721 个交易日，用于近期高频细节观察
  - **回测与接口层**（策略回测 / 交易建议信号 / CrowdingAPI）：`history.js` + `api-data.js`，**2014-05 至 2026-12，3,089 个交易日（约 12 年）**。分位、收益、基准三者同源，覆盖完整牛熊周期
- 股票池：2,446 只有效港股；GICS 分类覆盖 558 只流动性较好的标的、61 个二级行业
- 数据文件：`data.js`（近2年基础）、`derived.js`（市值派生）、`history.js`（12年行业多维）、`api-data.js`（12年个股成交占比）
- **多市场文件**：`market-data.js`（三市场行业成交/市值/主题）、`market-api.js`（三市场个股成交占比）、`market_engine.js`（统一抽象接口 `MarketEngine`）、`universes.py`（美股/A股 GICS 股票池与预设主题）

## 功能

1. **市场概览**：顶部交易建议（固定港股 12 年策略信号）、最拥挤/最清淡 TOP6、子行业市值与成交表（可展开查看成分股）；**二级标签切换 港股/美股/A股**
2. **行业拥挤度**：按 GICS 一级行业分组勾选二级行业，查看占比与历史分位时序；**成交额占比图可开关 ±1σ 历史区间带**（每条折线用其颜色的浅色填充 + 稀疏虚线标出均值±1倍标准差区域）；勾选状态本地持久化；**二级标签切换市场**
3. **自定义主题**：选市场后输入 1–20 只同市场股票创建主题，通过统一接口计算占比/分位（无需实时拉取）；每个市场预设 3 个 12 股主题；占比图同样支持 ±1σ 带开关；**二级标签切换市场，图表随之切换**
4. **策略回测**：八种策略——横截面选股三类（反转 / 动量 / 过热回避）+ 单行业阈值择时五类（窄带反转 50/55、回撤控制 35/65、稳健经典 30/70、收益最大化 80/95、追高 80/60 对照）；可调调仓周期与持仓数、交易成本、净值曲线、回撤、分年度收益、当前板块信号
5. **全局平滑**：四个页面共用 1–22 日平滑窗口，任一处调整全站联动并记忆（默认 10 日）。概览的占比、分位、排名与回测信号均按平滑后序列计算
6. **口径切换**：成交额 / 成交量
7. **增量更新**：拉取实时行情，只追加或刷新最新交易日（盘中数据需收盘后再次更新）
8. **±1σ 区间带开关**：行业拥挤度页与自定义主题页的成交额占比图共用开关，用对应折线颜色的浅色版本与稀疏虚线标出历史均值±1倍标准差区域
9. **全选项记忆**：市场标签、成交额/成交量口径、±1σ 开关、平滑窗口、行业/主题勾选（按市场分别记忆）、自定义主题股票代码、回测参数均持久化到 localStorage，刷新后完整恢复

## 回测口径

- 板块池：当前总市值 > 1000 亿港元且成分股 > 3 只的 42 个 GICS 二级行业
- **样本**：2014-05 至 2026-12，3,089 个交易日（约 12 年），预热 617 个交易日后 evaluatable（约 2016-11 起）
- 收益率：行业内成分股等权日收益（腾讯前复权收盘价），来自 `history.js`，与分位同源
- 分位：扩张窗口（仅用当日及以前数据），信号收盘生成、次日起生效，无前视偏差
- 成本：按单边换手率双向扣减
- 基准：同一板块池的等权买入持有，**12 年累计约 +358%、年化约 16.8%**（与回测完全同源；早期 README 中"2年年化25.6%"与"+570%"均为错误口径，已废弃）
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
| `stockSeries(code, opts)` | 个股拥挤度历史（**12年**）；`opts`: `smooth`(默认10)、`objects`(返回 `{date,score}`) |
| `stockLatest(code, opts)` | 个股最新拥挤度 |
| `industrySeries(ind, opts)` | 行业拥挤度序列（**12年**）；`dim`: `composite`/`ratio`/`turnover`/`mom`/`vol` |
| `industryLatest(ind, opts)` | 行业最新多维分项 |
| `ranking(opts)` | 全行业排名 |
| `meta()` | 数据元信息：`{stockDays, start, end, years, nStocks, industryDays, scale}` |
| `inUniverse(code)` / `industryOf(code)` | 分类查询 |

个股拥挤度定义：个股成交额占全市场成交额比例的**扩张窗口历史分位**（10 日平滑），0-100，越高越拥挤。**个股与行业拥挤度历史均覆盖 2014-05 至 2026-12（3,089 个交易日，约 12 年）**，日期轴与行业多维数据完全一致。外部项目可用 `api.meta()` 判断可用区间。数据为静态快照，**不构成投资建议**。

## 统一多市场接口 MarketEngine

`market_engine.js` 提供跨 港股/美股/A股 的统一抽象接口，屏蔽各市场数据差异，方便外部项目按 `市场 + 代码` 调用任意股票的拥挤度历史。

引入顺序（在 CrowdingAPI 之后）：
```html
<script src="market-data.js"></script>   <!-- window.CROWD_MARKETS -->
<script src="market-api.js"></script>    <!-- window.CROWD_MARKET_STOCK -->
<script src="market_engine.js"></script> <!-- window.MarketEngine -->
```
```js
const e = new MarketEngine.MarketEngine();   // 浏览器：UMD 命名空间在 MarketEngine 下
// Node: const { MarketEngine } = require('./market_engine.js'); const e = new MarketEngine();

e.markets();                                   // [{code:'hk'|'us'|'cn', name, days, industries, stocks}]
e.meta('us');                                  // 市场元信息（含币种、区间、覆盖数）
e.dates('cn');                                 // 日期轴
e.stockSeries('AAPL',{market:'us',smooth:10,objects:true}); // 个股拥挤度历史 [{date,score}]
e.stockLatest('00700',{market:'hk'});          // 个股最新分位
e.industrySeries('Banks',{market:'hk',dim:'ratio'}); // 行业分位历史
e.ranking('cn');                               // 行业横截面排名
e.themeSeries(['600519','000858'],{market:'cn'}); // 自由股票组合分位历史
e.themeLatest(['NVDA','AVGO'],{market:'us'});  // 组合最新分位
e.resolve('600519','cn');                      // {name,industry,sector}
e.themes('us');                                // 预设主题列表
```
方法均接受 `opts.market`（默认 `hk`）；`stockSeries` / `themeSeries` 支持 `smooth`（默认 10）与 `objects`。三市场日期轴各自独立（港股展示 721 日、美股 735 日、A股 708 日；港股个股接口另有 12 年历史）。

## 多市场数据生成

```bash
python3 build_multi_market.py   # 抓取美股/A股并重建 market-data.js + market-api.js（约 1 分钟）
```
- 美股代码自动探测后缀（`.OQ` 纳斯达克 / `.N` 纽交所）；A股按首位数字映射 `sh`/`sz`
- 股票池与预设主题集中定义在 `universes.py`，方便增删成分股或主题
- 数据源 `ifzq.gtimg.cn`（三端点统一），无金额字段时用 `成交量 × 收盘价` 作为成交额代理
- **每日 CI 更新链**（`fetch_data.py` 尾部自动驱动）：`data.js`（基础成交）→ `add_mcap.py`（市值）→ `build_derived.py`（只刷新市值、冻结回测）→ `build_multi_market.py`（三市场展示）。多市场文件每日重建。
- **回测数据冻结**：12 年全样本回测框架（`history.js`、`api-data.js`、`derived.js` 中的 `backtest`/`backtestDates`）属静态研究成果，不再每日重算；`build_multi_market.py` 仍会读取这些冻结文件。前端对「data.js 日期增长、回测冻结」已做对齐（新增交易日收益回填 0）。
- 需要主动刷新回测时，手动运行全链：`python3 rebuild_all.py`（它会为 `build_derived.py` 加上 `CROWDING_REFRESH_BACKTEST=1` 开关）。

## 多维口径与回测效果

`bt-dimmode` 支持三种口径：`single`（单维成交占比）、`multi`（四维合成）、`adaptive`（多维+市场状态自适应阈值）。12 年全样本（预热后 evaluatable）回测结果如下（10日平滑、0.1%单边成本，基准等权买入持有年化 16.8%）：

| 策略 | 累计收益 | 年化 | 最大回撤 | 夏普 |
|---|---:|---:|---:|---:|
| 过热回避（默认） | 279.3% | 14.6% | -52.4% | 0.62 |
| 反转（买最清淡） | 110.9% | 7.9% | -65.7% | 0.40 |
| 动量（买最拥挤） | 337.9% | 16.3% | -59.1% | 0.61 |
| 阈值 50/55 | 56.1% | 4.6% | -17.8% | 0.53 |
| 阈值 35/65 | 65.4% | 5.3% | -15.4% | 0.63 |
| 阈值 30/70 | 68.2% | 5.4% | -16.7% | 0.66 |
| 阈值 80/95 | 168.7% | 10.6% | -33.8% | 0.58 |

诚实结论：
- 全部策略均跑输等权买入持有（年化 16.8%）；
- 阈值择时的价值在**大幅降低回撤**（35/65 仅 -15.4%，而基准/动量在 -50% 以上），而非提高收益；
- 多维合成与状态自适应的细节见 `/crowding/upgrade_report.html`（注：该报告中"+570%"基准为旧的错误连乘算法，正确值为 +358%）。
