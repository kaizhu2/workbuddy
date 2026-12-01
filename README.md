# HK Stock Technical Dashboard

Live page: https://kaizhu2.github.io/workbuddy/

A single-page HTML dashboard covering 21 Hong Kong-listed technology and AI-related stocks. The page computes 19 technical indicators, generates composite scores, and provides backtest-style statistics (long-only and long/short) under a t+1 VWAP execution assumption with 8 bp one-way cost.

## Stocks covered

AI supply chain: 0992, 1888, 6869, 2513, 0522, 9903, 6082, 1347, 0981  
Other technology / platform names: 9988, 0700, 9999, 9626, 1810, 3330, 3690, 1211, 9868, 2382, 2018, 3858

Names verified against Tencent Finance real-time quotes:
- 3858.HK = 佳鑫国际资源
- 1347.HK = 华虹宏力
- 9868.HK = 小鹏集团-W

## What the page shows

- Cross-sectional overview of all 21 names with latest signal, composite score, percentile, and key metrics.
- Per-stock detail panel: price, indicator readings, trend structure, momentum/overbought analysis, volume signals, chip-structure estimate (cost distribution, profit ratio, support/resistance), and a long-only vs buy-and-hold equity curve.
- Backtest summary for the in-sample window, plus a separate column for 2025-onwards returns for reference.
- Two weight sets (AI / other) that can be toggled below the weight table.

## Execution assumptions

- Signals are produced after the close of day `t`.
- Orders are filled at day `t+1`’s VWAP, approximated by `(High + Low + Close) / 3`.
- Trading cost: 8 bp one-way.
- Long-only: fully invested when the composite score > 0, otherwise flat.
- Long/short: long when score > +0.10, short when score < −0.10, flat in between.

## Data

- Source: Tencent Finance daily OHLCV.
- Benchmark: Hang Seng Tech Index (HSTECH).
- Last data date: 2026-11-30.

## Disclaimer

This is a quantitative research demo, not investment advice. Hong Kong stocks are volatile and historical patterns do not guarantee future results. Use with fundamental judgment and risk management.
