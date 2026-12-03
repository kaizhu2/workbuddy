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
| `/peband/` | 估值带 · Valuation Band | 72 只港股的 Forward PE / PS / PB 估值带，**全实时**：价格取腾讯行情、一致预期取 TradingView，浏览器直接请求，无本地快照 |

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

72 names (51 HSI + 30 HSTECH, de-duplicated). **No snapshot is shipped** — the page fetches
everything in the browser, so it stays live on a static host:

| Data | Source | Notes |
|---|---|---|
| Price, quote time | Tencent `qt.gtimg.cn` | GBK, 30 symbols per request, refreshed every 60s |
| Forward EPS / revenue, TTM EPS / revenue, book value/share, ROE, dividend yield, 52w range | TradingView `scanner.tradingview.com/hongkong/scan` | POST as `text/plain` to dodge the preflight (it only allows `Referer, Accept`), 72 symbols per request |
| 61 monthly closes | Tencent `web.ifzq.gtimg.cn` | per symbol, concurrency 5, cached 12h in localStorage |

Three multiples, all forward 12-month, all `price ÷ per-share NTM fundamental`:

- **Forward PE** = price ÷ next-FY consensus EPS
- **Forward PS** = price ÷ (next-FY consensus revenue ÷ shares)
- **Forward PB** = price ÷ (BVPS × (1 + ROE × (1 − payout))), payout = dividend yield × TTM PE

Because all three divide the same live price, `price = multiple × fundamental` holds on every
row, and switching ticker or refreshing the quote recomputes multiple, percentile and the band's
current point together.

- **5y percentile**: where the current multiple sits in 61 months of real monthly closes.
- **Peer percentile**: where it sits in the 72-name cross-section.
- **Peer distribution**: histogram of the current index's multiples, current name highlighted.

Multiples above 300x are treated as meaningless (consensus EPS near zero, e.g. Meituan) and
shown as `—` with the reason in the subtitle.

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
