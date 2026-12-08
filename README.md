# HK Research Desk

Entry point: **https://kaizhu2.github.io/workbuddy/**

A three-terminal Hong Kong equity research site. Everything is static HTML/CSS/JS served
from GitHub Pages; no build step, no server.

## Structure

| Path | Page | What it does |
|---|---|---|
| `/` | 导航页 | Landing page linking to the three terminals |
| `/technical/` | 技术面 · 实时分析 | Browser-side calculator for any HK ticker: fetch full daily history, repair corporate actions, score 19 technical signals, apply AI-supply-chain weights, run long-only / long-short backtests and IC tests |
| `/technical/batch/` | 批量查询 | The original offline pipeline report for 21 names: cross-section overview, per-stock indicator detail, backtests and IC |
| `/longshort/` | 股票多空 | Market-neutral pair terminal: industry-internal long/short pairs from short-interest and flow data |
| `/option/` | 期权分析 | Options flow radar: implied vol, term structure, event windows |
| `/ETF/` | ETF 资金流向 | 总览页：11 类 ETF（美股 BTC/黄金、A股大盘/创业板/科创/小盘/医药/芯片、港股医药/科技/指数）的每日净流入、对应指数价格、数据更新时刻表与 2–4 周研判；含 **A股指数 ETF 日内流向 vs 历史 20 日均值实时对比图**（腾讯行情盘中快照，可手动更新、盘中每 60 秒自动刷新），顶部导航可切换市场 |
| `/ETF/cn/` | A股 ETF | A股 6 类 ETF 逐类拆解（大盘/创业板/科创/小盘/医药/芯片），每类展示成交额最大的成分品种 |
| `/ETF/hk/` | 港股 ETF | 港股 3 类 ETF 逐类拆解（医药/科技/指数） |
| `/ETF/us/` | 美股 ETF | 美股 2 类 ETF 逐类拆解（BTC/黄金） |
| `/peband/` | 估值带 · Valuation Band | 任意 **A 股 / 港股 / 美股 / 指数**代码的**前瞻** PE / PS 估值带（左轴股价、右轴倍数）、5 年真实倍数分位、季度 EPS 同比增速与未来两期一致预期、同业前瞻倍数与各自历史分位，**全实时**取数，无本地快照 |

## Technical terminal (any ticker)

`https://kaizhu2.github.io/workbuddy/technical/`

Enter any Hong Kong code (`0700`, `1810`, `9988`, `HSTECH`). The page will:

1. Fetch the full unadjusted daily history from Tencent Finance.
2. Repair corporate-action artefacts (bonus issues / splits) in the browser.
3. Compute the same 19 technical signals as the offline pipeline.
4. Combine them with the AI-supply-chain weights and run long-only + long/short backtests.
5. Append one row per analysed ticker to the comparison tray, so several names can be
   compared side by side; rows can be removed individually or cleared.

All computation is client-side — nothing is precomputed for tickers outside the 21-name
universe. Weights are still the AI-group weights, so read the backtests accordingly.

## Valuation band terminal

`https://kaizhu2.github.io/workbuddy/peband/`

Type any code — `600519`, `000001.SZ`, `0700.HK`, `AAPL`, `HSI`, `000300` — and the page builds
that name's **forward** valuation band. **No snapshot is shipped**: everything is fetched in the
browser, so it stays live on a static host.

| Data | Source | Notes |
|---|---|---|
| Price, quote time | Tencent `qt.gtimg.cn` | GBK, one endpoint for A / HK / US / indices, refreshed every 60s |
| Daily / weekly closes | Tencent `kline/kline`, `hkfqkline/get`, `usfqkline/get` | paged backwards 2000 bars per request, split-corrected in the browser, dividends deliberately **not** adjusted |
| A-share valuation history | Eastmoney `RPT_VALUEANALYSIS_DET` | daily PE_TTM / PB_MRQ / PS_TTM since 2018, exchange convention, fetched with a `TRADE_DATE` filter |
| A-share EPS + revenue | Eastmoney `RPT_F10_FINANCE_MAINFINADATA` | cumulative EPS and `TOTALOPERATEREVE` per report, differenced into single periods |
| HK / US fundamentals | Eastmoney `RPT_HKF10_FN_MAININDICATOR` / `RPT_USF10_FN_GMAININDICATOR` | per-report TTM net profit, revenue, BVPS, cumulative EPS |
| Consensus + sector cross-section | TradingView scanner | next-FY EPS / revenue, current & next quarter / half, TTM revenue, sector, top-30 peers |

### Range and frequency

The picker carries two independent switches, both applied to **price and valuation alike** so the
band and the line always share one sampling grid:

| Switch | Options | Effect |
|---|---|---|
| Range | 1 / 3 / 5 / 10 years | window used for the chart, the percentile and the peer column |
| Frequency | daily / weekly | `day` or `week` K-line bars; A-share valuation is daily either way and is resampled to the last observation of each bar |

Weekly is the default-ish light mode: 5 years is ~260 points instead of ~1200. Daily 10 years is
~2400 points and the first load pays for four paged K-line calls plus a full valuation download,
so it takes a few seconds longer; the result is cached in `localStorage` for the session.

### Multiple = price ÷ *next twelve months* per-share fundamental

PE and PS are forward (NTM); PB has no forward concept and stays MRQ.

The denominator is spliced from two sources:

- **history** (bar `t` where `t+12m` already happened): the TTM fundamental actually reported at
  `t+12m` — i.e. the realised next-twelve-months figure;
- **last twelve months** (`t+12m` is still in the future): `TTM(t) × (1 + g)`, where `g` is the
  growth implied by the next-fiscal-year consensus.

Both halves answer the same question, so the series is continuous at the splice, and today's point
equals the `forward P/E` KPI exactly. The caveat is that the historical leg uses **realised** rather
than point-in-time-expected earnings (no public source for historical consensus), so the band reads
"what the price turned out to be worth against the earnings that followed", not "what the market
expected at the time".

### Why the percentiles are real

The naive version (divide the whole price history by *today's* EPS) makes the "5-year percentile"
mathematically identical to the price percentile. This one doesn't.

- **Percentile**: rank of the current forward multiple inside the selected range (default 5y), on
  the selected sampling grid. The KPI label follows the switch, e.g. `P/E 10年分位`.
- **Peer percentile** (table column): every peer's own forward multiple ranked against its own
  five-year weekly history — a 30x name that has traded above 40x for five years shows up as P10.
- **Peer cross-section**: same market + same sector, top 30 by market cap, read at the same instant.

### Per-share alignment

The history comes from Eastmoney's per-share figures, but the last point has to equal
"price ÷ consensus" — otherwise the same screen shows two different PEs (one in the KPI row, one in
the peer table). So EPS, revenue per share and book value per share are each compared with
TradingView's TTM and rescaled when they differ by more than 5%. That is what fixes ADR ratios
(one Alibaba ADS = 8 ordinary shares, otherwise PE is off by 8x). Rescaling moves the level, not the
shape, so percentiles are unaffected.

Revenue is a company-level number and the currency is already converted, so it is **not** rescaled a
second time: what is left is a definition gap (banks especially — TradingView's TTM and its own
quarterly forecast are not the same measure), and multiplying by 0.65 turned Ping An Bank's quarterly
revenue forecast into −31% YoY.

Multiples above 200x are treated as meaningless (fundamental near zero) and dropped from the
statistics; loss-makers show `—` with the reason in the subtitle.

### Quarterly EPS and revenue YoY

Two stacked charts share one rule set: single-period EPS and single-period revenue, each
differenced out of cumulative report values (annual → TTM directly, interim → previous cumulative,
US single-quarter rows summed over four quarters). Reporters that only publish interim + annual
are switched to a **semi-annual** cadence automatically.

- **Calendar quarters, not fiscal years.** Bars are labelled by the calendar quarter the period ends
  in (`2026Q3`), because fiscal labels mislead for anyone whose year does not end in December —
  Nvidia's `FY27Q3` is really the October 2026 quarter. Quarters that end in the first days of the
  next quarter (52/53-week calendars: 1/3, 4/2, 7/3, 10/2) are snapped back one quarter.
  The fiscal tag (`FY27Q3`) is still computed — it decides whether two periods share a half-year,
  which is what makes `next_fh − fq` a legal subtraction — and is shown in the tooltip plus a
  `财年` column in the consensus table. It is derived from the actual annual-report date
  (`4 − round(months to fiscal year end / 3)`), not from a fiscal-year-end *month*, so 52/53-week
  calendars that drift between two months (Costco, Broadcom) no longer shift by one period.
- **Two dashed consensus bars** follow the actuals: current and next period (`fq` / `next_fq`, or
  the current half and `next_fy − next_fh` for semi-annual reporters). A-share consensus sometimes
  still sits on the quarter that was just reported, in which case `fq` is dropped rather than
  mislabelled; US names are checked the same way by comparing `revenue_forecast_fq` with the
  reported `total_revenue_fq`. Bars reconstructed by subtraction are tagged `半年共识推算`.
- **Missing quarterly consensus is filled, not left blank.** Insurers and some banks only have an
  annual consensus in TradingView, which used to leave the whole table empty. Those periods are now
  estimated as *same period last year × (1 + implied annual growth)* and tagged `年度共识推算`.
- **Mixed disclosure is kept as disclosed.** A few HK names publish half-year cumulatives plus Q3
  and Q4 but no Q1 (Meituan); those bars are labelled `H` or `Q` by their true span and YoY is only
  computed between equal spans, instead of dropping half the series to force a quarterly axis.
- **Currency and ADR alignment.** Consensus is quoted in the listing currency, the statements in the
  reporting currency, so revenue is converted through `frankfurter.dev` FX; and the per-share
  consensus is rescaled by our TTM ÷ TradingView TTM so a 8:1 ADR (Alibaba) does not produce a
  +1000% print.
- YoY is clipped at the 90th percentile of the sample (capped at ±300%) so one low-base quarter
  cannot flatten the whole chart; the tooltip still shows the true value.

### Known limits

- Indices have no EPS series, so their band degrades to a **price-level percentile band** and the
  page says so; the two YoY blocks are hidden.
- Eastmoney's A-share valuation table only starts in 2018, so a 10-year A-share band is really
  2018-onwards (the price line still covers the full ten years).
- US filings carry no per-period book value, so PB is unavailable for US names.
- US per-share revenue history uses today's share count (buybacks introduce a few points of drift).
- TradingView only exposes annual consensus, so "next twelve months" is proxied by the next fiscal
  year; for companies whose fiscal year is offset from the calendar this is a 10–14 month window.
- OTC ADR tickers are excluded from the peer table (no Eastmoney filings, no percentile).

## Execution assumptions

- Signals are produced after the close of day `t`.
- Orders are filled at day `t+1`'s VWAP, approximated by `(High + Low + Close) / 3`.
- Trading cost: 8 bp one-way.
- Long-only: fully invested when the composite score > 0, otherwise flat.
- Long/short: long when score > +0.10, short when score < −0.10, flat in between.

## Stocks covered by the batch report

AI supply chain: 0992, 1888, 6869, 2513, 0522, 9903, 6082, 1347, 0981
Other technology / platform names: 9988, 0700, 9999, 9626, 1810, 3330, 3690, 1211, 9868, 2382, 2018, 3858

## Data

- Prices: Tencent Finance daily OHLCV.
- Benchmark: Hang Seng Tech Index (HSTECH).
- Batch report data date: 2026-11-30.

## Disclaimer

This is a quantitative research demo, not investment advice. Hong Kong stocks are volatile
and historical patterns do not guarantee future results. Use with fundamental judgment and
risk management.
