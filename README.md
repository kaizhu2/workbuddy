# 港股技术面分析终端 / HK Stock Technical Dashboard

一个纯前端、零依赖部署的港股技术面分析看板，覆盖 9903 / 6082 / 9988 / 0700 / 9999 / 9626 / 1810 / 1347 / 0981 / 3330 HK 等标的。

## 在线访问

**GitHub Pages：<https://kaizhu2.github.io/workbuddy/>**

仓库地址：<https://github.com/kaizhu2/workbuddy>

> 首页尚未启用时会返回 404。首次部署需在 **Settings → Pages → Source: Deploy from a branch → `main` / `/ (root)`** 保存，等待 1–3 分钟构建完成即可访问。

## 功能

- 下拉自选 + 手动输入港股代码（4–5 位数字或 `xxxx.HK`）。
- 横截面总览：收盘、日涨跌、YTD、52 周高低、RSI、ADX、MA20/60、综合评分、状态、筹码获利盘、做多 / 多空 Sharpe。
- 个股深度：K 线 / MA / 综合评分、指标评分卡、RSI+MACD、**筹码结构（成本分布 / 压力位 / 支撑位 / 平均成本）**、策略净值 vs 买入持有、关键价位、指标明细表、回测验证、方法论。
- 所有表格均为 HTML（无乱码 PNG），Canvas 绘制图表。

## 数据源与方法论

- 数据：腾讯财经前复权日线，基准恒生科技指数。
- 指标：19 项（趋势、动量、均值回归、突破、量能、波动率、相对强弱）。
- 权重优化（本次修订）：直接以交易表现（做多 Sharpe + 0.45×多空 Sharpe + 0.35×IC）为目标，在 5 个互不重叠的样本内折上分别评估并惩罚失效折；类别上限 30%、单指标上限 16%，并向等权做 L1 收缩。仅使用 2019–2024 数据。
- 回测（本次修订）：信号在 t 日收盘后生成，**t+1 日以当日均价（VWAP 近似，取 H+L+C 的 1/3）成交**，单边成本 8bp；不再使用「次日收盘价成交」的乐观假设。同时提供「仅做多」与「多空对冲」两套业绩。
- 筹码结构：近 500 日成交量按成交价区间做三角核分布（半衰期 120 日），输出 POC、平均成本、获利盘比例、支撑/压力位与成交真空区。

## 本地更新数据

```bash
pip install pandas numpy requests
# 在 data/ 目录准备 csv，列：Date,Open,High,Low,Close,Volume
# 基准 HSTECH.csv 同样放在根目录
python final_pipeline.py      # 生成 payload.json
python build.py               # 注入 template.html -> index.html
```

## 免责声明

本页面为量化研究演示，不构成投资建议。港股波动剧烈，历史统计规律不保证未来有效。
