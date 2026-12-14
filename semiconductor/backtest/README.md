# 半导体量化策略回测

量化交易页中「现在怎么交易 / Long Only 买什么 / Long/Short 怎么配对 / 完整策略与回测」四块内容的生成代码。所有结果已烘焙进 `../data/sector_data.js` 的 `trading` tab，页面运行不依赖这些脚本；此处仅供**复核与复现**。

## 复现步骤（在 `semiconductor/backtest/` 目录下运行）

```bash
python3 fetch_prices.py     # 新浪美股前复权日K → ../data/bt_prices_raw.json（26 个标的，1999-2026）
python3 adjust_splits.py    # 回溯调整拆股跳变 → ../data/bt_prices_adj.json
python3 run_backtest.py     # 月度网格回测 → ../data/bt_result.json
```

得到 `bt_result.json` 后，其 `LO/LS` 净值曲线与 `current_LO/current_pairs` 清单由站内构建脚本写入 `sector_data.js`（本次为手工烘焙，非每日任务）。

## 策略定义

- **信号**：12-1 月动量 = 过去 12 个月收益剔除最近 1 月（经典 Jegadeesh-Titman 动量，规避短期反转）。
- **Long-Only**：24 家美股龙头按动量降序取 Top6 等权，月度再平衡，满仓无择时。
- **Long/Short**：算力/存储/网络/能源四支柱内各做多动量最强、做空最弱；按 `w_多 = β_空/(β_多+β_空)` 配权使净 Beta≈0；四组等权。Beta 由个股对 SOXX 日收益回归（2019 起）估计。
- **基准**：SOXX 买入持有。区间 2018-01 ~ 2026-12，月末价成交，不计手续费/税费/融券成本。

## 关键局限（务必阅读）

1. **幸存者偏差**：样本仅当前仍在市的 24 家龙头，区间含 2019-2026 半导体超级周期，动量因子异常强势，历史 CAGR（LO 48.6%）**严重高估**未来。
2. **拆股调整**：新浪日K存在未复权拆股跳变（如 NVDA 2024 年 10:1、SOXX 多次拆分），`adjust_splits.py` 用单日 >45% 跳变按精确比例回溯调整，仍可能有残差。
3. **无交易成本**：未计佣金、滑点、融券费与税费，实盘净收益显著更低。
4. **非投资建议**：本回测为研究方法演示，所有清单随每月动量排名滚动变化，不构成任何交易指令。
