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
| `/stock/` | 股票多空 | Market-neutral pair terminal: industry-internal long/short pairs from short-interest and flow data |
| `/option/` | 期权分析 | Options flow radar: implied vol, term structure, event windows |
| `/ETF/` | ETF 资金流向 | 总览页：11 类 ETF（美股 BTC/黄金、A股大盘/创业板/科创/小盘/医药/芯片、港股医药/科技/指数）的每日净流入、对应指数价格、数据更新时刻表与 2–4 周研判；含 **A股指数 ETF 日内流向 vs 历史 20 日均值实时对比图**（腾讯行情盘中快照，可手动更新、盘中每 60 秒自动刷新），顶部导航可切换市场 |
| `/ETF/cn/` | A股 ETF | A股 6 类 ETF 逐类拆解（大盘/创业板/科创/小盘/医药/芯片），每类展示成交额最大的成分品种 |
| `/ETF/hk/` | 港股 ETF | 港股 3 类 ETF 逐类拆解（医药/科技/指数） |
| `/ETF/us/` | 美股 ETF | 美股 2 类 ETF 逐类拆解（BTC/黄金） |
| `/peband/` | 估值带 · Valuation Band | 任意 **A 股 / 港股 / 美股 / 指数**代码的 PE / PB / PS 估值带：左轴股价、右轴倍数，5 年真实倍数分位 + 同业分位，**全实时**取数，无本地快照 |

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
that name's valuation band. **No snapshot is shipped**: everything is fetched in the browser, so
it stays live on a static host.

| Data | Source | Notes |
|---|---|---|
| Price, quote time | Tencent `qt.gtimg.cn` | GBK, one endpoint for A / HK / US / indices, refreshed every 60s |
| Monthly closes (unadjusted) | Tencent `kline/kline` | 120 bars; split-corrected in the browser, dividends deliberately **not** adjusted |
| A-share valuation history | Eastmoney `RPT_VALUEANALYSIS_DET` | daily PE_TTM / PB_MRQ / PS_TTM, exchange convention, sampled at each month end |
| HK / US valuation history | Eastmoney `RPT_HKF10_FN_MAININDICATOR` / `RPT_USF10_FN_GMAININDICATOR` | per-report TTM net profit, revenue, book value per share |
| Consensus + sector cross-section | TradingView scanner | next-FY EPS / revenue consensus, sector, top-60 peers by market cap |

### Why the percentiles are real

The multiple at month `t` is `close(t) ÷ per-share fundamental at t` — the EPS/revenue/BVPS that
was actually reported for that period, mapped to the month it became public. The naive version
(divide five years of prices by *today's* EPS) makes the "5-year percentile" identical to the
price percentile; this one doesn't.

- **5y percentile**: rank of the current multiple in the last 60 complete months.
- **Peer percentile**: rank inside the same market + same sector, top 60 by market cap, all read
  at the same instant. The peer distribution is shifted once by
  `this name's filing-basis multiple ÷ its TradingView multiple` so the histogram, the median and
  the KPI sit on the same axis (ranks unchanged).
- **Forward multiple**: consensus growth from TradingView applied to the filing-basis multiple, so
  it lives in the same coordinate system as the band.

Multiples above 200x are treated as meaningless (fundamental near zero) and dropped from the
statistics; loss-makers show `—` with the reason in the subtitle.

### Known limits

- Indices have no EPS series, so their band degrades to a **price-level percentile band** and the
  page says so.
- US filings carry no per-period book value, so PB is unavailable for US names.
- US per-share revenue history uses today's share count (buybacks introduce a few points of drift).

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
