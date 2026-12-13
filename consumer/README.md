# 消费板块研究终端 · Consumer Sector Research

A股/港股消费行业八大子行业研究框架，参考 HK Research Desk 视觉体系。

## 子行业
食品饮料 / 农林牧渔 / 化妆品 / 商贸零售 / 家用电器 / 纺织服装 / 社会服务 / 轻工制造

## 数据口径
- **行情**：腾讯证券 qt.gtimg.cn，2026-12-11 收盘快照。
- **一致预期**：A股来自同花顺 stock_profit_forecast_ths + 东方财富 stock_profit_forecast_em；港股来自艾特财经 stock_hk_profit_forecast_et（券商逐个预测取中位数）。年份为 CY2026/27/28。
- **高频数据**：搜猪网（生猪/玉米/豆粕/配合饲料现货、生猪价格指数）、akshare 社零月度、商品现货指数。
- **可靠度**：A 一手 / B 二手 / C 推演测算。EPS/净利/PE 基于真实一致预期（A/B），营收按行业/个股净利率回推（C 类测算），景气温度/评分卡/研判为 C 类。
- 涨=红、跌=绿（A股习惯）。A股市值人民币亿元、港股市值港元亿元，不跨币种加总。

## 复现
`scripts/` 内含完整抓取与生成脚本：`universe.py`（110 家股票池）→ `fetch_quotes.py` / `fetch_forecast.py` / `fetch_macro.py` → `derive.py`（财务派生）→ `gen_*.py` → `gen_site.py` 生成 `data/sector_data.js`。

数据仅供研究框架演示，不构成投资建议。
