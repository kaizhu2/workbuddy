# 消费板块研究终端 · Consumer Sector Research

A股/港股消费行业八大子行业研究框架，参考 HK Research Desk 视觉体系。

## 子行业与页面
总览 / 高频数据 / **社零数据（三年分项）** / 食品饮料 / 农林牧渔 / 化妆品 / 商贸零售 / 家用电器 / 纺织服装 / 社会服务 / 轻工制造 / 核心公司 / 研究框架

## 数据口径（v2 · 真实一致预期）
- **行情**：腾讯证券 qt.gtimg.cn，2026-12-11 收盘快照。
- **A股营收/净利/ROE/增速**：东方财富 F10 `ProfitForecast/PageAjax` 分析师一致预期（**真实预测值，非倒推**），CY2026/27/28。
- **A股股息率**：东方财富分红明细，FY2025 已宣告每股派息 ÷ 现价。
- **港股**：ET 接口券商逐个预测（EPS/派息/目标价中位数）+ 东财港股财务指标（LTM营收/净利率/股息率TTM）。EPS 由港仙换算港元。
- **真实股本/估值**：东财 `RPT_VALUEANALYSIS_DET`。
- **一致预期修正趋势**：东财 F10 券商明细按 PUBLISH_DATE 聚合 EPS 月度均值。
- **评级分布**：东财 F10 近六月评级统计。
- **社零分项**：国家统计局月度发布页一手数据（2023-03 至 2026-10 共 41 发布时点、19 分项，逐月交叉校验东财/akshare）。1—2 月为统计局合并发布（两月合计）。
- **高频数据**：搜猪网（生猪/玉米/豆粕/饲料现货、生猪价格指数）、akshare 社零月度、商品现货指数。
- **可靠度**：A 一手 / B 二手 / C 推演测算。景气温度、评分卡、相关矩阵、DDM、研判为 C 类。
- 涨=红、跌=绿（A股习惯）。A股市值人民币亿元、港股市值港元亿元，不跨币种加总。

## 复现
`scripts/` 内含完整抓取与生成脚本：`universe.py` → `fetch_quotes.py` / `fetch_forecast.py` / `fetch_emweb.py` / `fetch_dividend.py` / `fix_dividend.py` / `fetch_hk_fin.py` / `fetch_revision.py` / `fetch_retail_detail.py` → `derive_v2.py` → `gen_*.py` → `gen_site.py` 生成 `data/sector_data.js`。

数据仅供研究框架演示，不构成投资建议。
