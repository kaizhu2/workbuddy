# 港股技术面分析终端 / HK Stock Technical Dashboard

一个纯前端、零依赖部署的港股技术面分析看板，覆盖 9903 / 6082 / 9988 / 0700 / 9999 / 9626 / 1810 / 1347 / 0981 / 3330 HK 等标的。

## 在线访问

**GitHub Pages：<https://kaizhu2.github.io/workbuddy/>**

仓库地址：<https://github.com/kaizhu2/workbuddy>

> 首页尚未启用时会返回 404。首次部署需在 **Settings → Pages → Source: Deploy from a branch → `main` / `/ (root)`** 保存，等待 1–3 分钟构建完成即可访问。

## 功能

- 下拉自选 + 手动输入港股代码（4–5 位数字或 `xxxx.HK`）。
- 横截面总览：收盘、日涨跌、YTD、52 周高低、RSI、ADX、MA20/60、综合评分、状态、持有期 IC / Sharpe。
- 个股深度：K 线 / MA / 综合评分、指标评分卡、成交量分布、RSI+MACD、策略净值 vs 买入持有、关键价位、指标明细表、回测验证、方法论。
- 所有表格均为 HTML（无乱码 PNG），Canvas 绘制图表。

## 数据源与方法论

- 数据：腾讯财经前复权日线，基准恒生科技指数。
- 指标：19 项（趋势、动量、均值回归、突破、量能、波动率、相对强弱）。
- 权重：滚动样本外校准——用历史 IC 的符号外推到下一年，统计 601 个「股票 × 指标 × 年度」方向一致性，James–Stein 收缩，类别上限 30%、单指标上限 16%。
- 回测：综合评分 > 0 做多、否则空仓，次日执行，单边成本 8bp；2025-01-01 起为严格样本外。

## 本地更新数据

```bash
pip install pandas numpy requests
# 在 data/ 目录准备 csv，列：Date,Open,High,Low,Close,Volume
python final_pipeline.py      # 生成 payload.json
python -c "import json; open('site/index.html','w').write(open('template.html').read().replace('PAYLOAD_PLACEHOLDER', json.dumps(json.load(open('payload.json')),ensure_ascii=False,separators=(',',':'))))"
```

## 免责声明

本页面为量化研究演示，不构成投资建议。港股波动剧烈，历史统计规律不保证未来有效。
