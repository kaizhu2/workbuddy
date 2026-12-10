# 公告与权益披露终端 · Announcement Desk

A 股 / 港股 / 美股三地公告与权益披露的统一检索终端。部署在
`https://kaizhu2.github.io/workbuddy/announcement/`，与工作台其它终端（技术面、股票多空、
期权、拥挤度、估值带、ETF、宏观、CCASS）互相链接。

## 功能

| 能力 | 说明 |
|---|---|
| 单只查询 | 顶部输入框输入代码或公司名（`00700` / `600519` / `NVDA` / `腾讯` / `茅台`），展示该股近期**全部公告与权益披露** |
| 重点列表 | 次上方三组输入框（A 股 / 港股 / 美股），批量录入代码，随时编辑；列表存 `localStorage`，刷新或关闭后仍在 |
| 默认名单 | 三大市场各自**当前市值前 50 名**，可一键恢复默认 |
| 重要性标注 | 规则模型分为「重要 / 普通 / 常规」三档，左侧色条与圆点标识 |
| 分类标注 | 回购、增持、减持、业绩、股权激励、分红、并购重组、融资、质押、人事治理 |
| 筛选 | 重要性 + 市值档（<100 亿 / 100–1000 亿 / 1000 亿+，**不分货币只看数值**）+ 分类筛选 |
| 增量更新 | 「更新港股 / 更新美股 / 更新A股」按钮触发 GitHub Actions，**只抓取上次更新之后的增量** |
| 点击打开 | 任意条目直接打开原文（巨潮 PDF / 披露易 PDF / SEC 原文页） |

## 数据来源

| 市场 | 来源 | 说明 |
|---|---|---|
| A 股 | 巨潮资讯 `cninfo.com.cn` | 法定披露平台，按股票 + 交易所列逐只查询 |
| 港股 | HKEXnews 披露易 `hkexnews.hk` | **全市场逐日扫描** + 名录单股半月分片双保险 |
| 美股 | SEC EDGAR `data.sec.gov` | 8-K / 10-Q / 10-K / 20-F / 6-K / SC 13D·13G / Form 3·4·5 等 |

### 权益披露口径（重要）

前端的「权益披露」是一个**聚合筛选**，命中以下任一分类即计入：回购 / 增持 / 减持 / 质押。

- **美股**权益披露 = SEC **SC 13D / 13G / 13D-A / 13G-A**（大股东持股 5% 以上），
  另含 **Form 3 / 4 / 5**（内部人持股变动）。13D 系列归入「增持」，Form 3/4/5 归入「人事治理」
  且重要性标为「常规」，避免刷屏淹没真正的重大公告。
- **港股**权益披露（SFC DI，`di.hkex.com.hk`）与披露易是两套系统，且 **DI 站点目前全站返回
  「此网页内容暂时未能提供」**，无法抓取。因此港股权益披露以披露易内公告体现：
  「翌日披露報表 - 股份購回」（回购，单日可数十条，是港股最重要的权益信号之一）、
  「控股股东增持 / 减持」「权益变动」「须予披露交易」等，由标题关键词自动归类。
- **A 股**权益披露体现为「股东增持/减持」「权益变动」「股份质押」「回购」公告，
  归入增持 / 减持 / 质押 / 回购分类。

## 目录结构

```
announcement/
├── index.html          # 终端页面（纯静态，无构建步骤）
├── build_data.py       # 数据管道：抓取 → 分类 → 增量合并 → 打包
├── fetch_hk_day.py     # 港股稳健抓取器（全市场逐日 + 单股分片双保险）
├── fetch_a_shard.py    # A 股分片抓取（多进程并行）
├── fetch_us_shard.py   # 美股分片抓取（多进程并行）
├── t2s_table.py        # 港股公告繁体→简体字表（自动生成）
├── reclassify.py       # 对已有 feed 重套分类规则（改规则后秒级刷新）
├── deploy.sh           # 推送到 GitHub Pages
├── data/
│   ├── universe.json   # 三地名录 + 市值 + 行业 + 默认前 50
│   ├── cn_org.json     # 巨潮 code → orgId 映射（缓存）
│   ├── feed.jsonl.gz   # 事件流（gzip，每行一条，增量去重的主数据）
│   ├── events.js       # 前端直接消费的数据（window.ANN_DATA）
│   └── state.json      # 各市场上次更新日期（增量窗口锚点）
└── .github/workflows/
    └── announcement-update.yml   # 定时 + 手动增量抓取
```

## 本地运行

```bash
python3 -m http.server 8899 --directory /workspace   # 访问 /announcement/index.html
```

## 数据管道

```bash
cd announcement
python3 build_data.py universe                 # 重建三地名录（市值前 900 / 前 50）
python3 build_data.py update --market HK --days 120   # 回补港股
python3 build_data.py update --market US --days 150   # 回补美股
python3 build_data.py update --market A  --days 150   # 回补 A 股
python3 build_data.py pack                     # 打包成 data/events.js
```

增量语义：`data/state.json` 记录各市场最后一次成功更新的日期，下次从该日期**减 1 天**开始抓，
天然覆盖跨日边界与接口延迟，不会重复下载历史。

分片抓取（大批量回补时用，多进程并行）：

```bash
for i in 0 1 2 3 4 5 6 7; do python3 fetch_a_shard.py $i 8 150 & done; wait
python3 fetch_hk_day.py 300      # 港股：全市场逐日 + 单股分片
```

## 接口踩坑记录（踩过别再踩）

### 港交所 `titleSearchServlet`

1. **跨多日窗口会静默截断**。一次查 15 天以上，返回条数被压到约 140 条上限，
   超出部分直接丢弃，且 `recordCnt` 也只报截断后的数 —— 看起来「成功」实则漏数据。
   → 必须小窗口切片。
2. **单日全市场查询不截断**（实测单日 1800+ 条可完整取回），是唯一能保证「全市场不漏」的方式。
3. 因此港股走**两条腿**：① 全市场逐日扫描（覆盖当天所有上市公司，不依赖名录）
   ② 名录内单股 15 天分片（补 ① 可能因限流漏掉的条目）。实测 20 天窗口即可拿到 1.2 万条。
4. 并发超过 2 会被限流，务必 `workers=2` + 每只之间 `sleep(0.35)`。

### 巨潮 `hisAnnouncement/query`

1. **`orgId` 不是简单规律**。`600519 → gssh0600519` 成立，但
   `601398 → jjxt0000019`、`300750 → GD165627`、`000333 → 9900005965`、
   `688981 → gshk0000981` —— 猜错则该股公告**一律返回 0 条且不报错**。
   → 必须调官方 `new/information/topSearch/query` 实查，结果缓存到 `data/cn_org.json`。
2. 分页上限 8 页 × 30 条。

### SEC EDGAR

1. 必须带自定义 `User-Agent`（含联系方式），否则 403。
2. 必须过滤 `424B*` / `144` / `FWP` / `13F*` / `N-*` / `POS AM` 等噪声表单，
   否则 40% 以上是垃圾条目。
3. `data.sec.gov/submissions/CIK{cik}.json` 的 `recent` 只保留最近约 1000 条，
   更早的要查分片归档文件。

### 写入安全（务必遵守）

`feed.jsonl.gz` 的写入**必须**走「临时文件 + `os.replace()`」原子替换，
且**不能**用 `open(FEED,'w')` 边读边写（曾因此清空过整个事件库）。
`build_data.save_feed()` 已按此实现。

## 部署

```bash
GITHUB_TOKEN=ghp_xxx bash announcement/deploy.sh
```

GitHub Actions 工作流 `announcement-update.yml`：

- 定时：每小时第 16 分钟（北京时间每小时 16 分）跑一次增量
- 手动：在 Actions 页面点 Run workflow，或从页面上的「更新港股 / 更新美股 / 更新A股」按钮触发
- 抓完自动 commit 回 `data/` 与 `data/events.js`，GitHub Pages 直接生效

## 口径与免责

- **重要性**为规则模型（关键词命中），非人工标注；关键条款在 `.disc` 区块有完整说明
- **市值**统一按本地货币数值（人民币 / 港元 / 美元）计，单位「亿」，**不做汇率换算**，仅按数值分档
- **打包抽稀**：常规条目（含 Form 3/4/5 内部人交易、例行月报表）按配额抽稀，
  重要/普通条目优先保留，避免噪声淹没重点
- 公告原文链接直接指向披露平台，本站不转存任何 PDF
- 数据仅供研究参考，不构成投资建议
