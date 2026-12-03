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
| `/peband/` | 估值带 · Valuation Band | 72 只港股核心样本的 Forward PE / PS / PB 估值带：三个倍数统一为**未来 12 个月（NTM）**口径，倍数 = 实时价 ÷ 每股 NTM 基本面；含 5 年分位、同业分位、季度 / 半年度 EPS |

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

72 names: 51 from HSI + 30 from HSTECH, de-duplicated. Three multiples, all **forward
12-month (NTM)**:

| Metric | Per-share NTM fundamental | Source of the forward part |
|---|---|---|
| Forward PE | NTM EPS | analyst consensus (stockanalysis.com `Forward PE`) |
| Forward PS | TTM revenue/share × (1 + next-FY revenue growth consensus) | forecast page, 68/72 covered |
| Forward PB | TTM book/share × (1 + ROE × (1 − payout)) | retained-earnings roll-forward |

All three divide the **same price** by **one per-share fundamental set**, so
`price = multiple × fundamental` holds on every row (checked, 0 rows off by >2%). When the
price refreshes or you switch ticker, multiple, percentile and the band's current point are
recomputed together — there is no "price from one source, multiple from another" mismatch.

- **Prices**: CNBC live quotes. The bundled Node server exposes `/api/quotes` (one request
  for all 72 names); on static hosting the first probe fails and the page silently falls
  back to the snapshot price.
- **History**: 61 monthly closes (2021-11 → 2026-11) from the CNBC chart API, `src/price_hist.py`.
- **5-year percentile** = where today's price sits among those 61 months. Multiples scale
  exactly with price, so this is also the 5-year percentile of the current multiple — free
  data has no historical consensus, so a true historical forward multiple cannot be rebuilt.
- **Peer percentile** = where the current multiple sits in the 72-name cross-section.
- **EPS chart**: only 4 names (0700, 0005, 9998, 1024) have quarterly disclosures that align
  with TTM EPS and can be plotted; the rest show only the next two quarters, derived as
  `NTM EPS ÷ 4` so that `4 × quarterly = NTM EPS` stays consistent with Forward PE.

Regenerate the snapshot: `cd peband/src && python3 gen_snapshot.py` (writes `../data/snapshot.json`
and `snapshot.js`). `fetch_fundamentals.py` and `fetch_rev_growth.py` refresh the raw pulls.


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
