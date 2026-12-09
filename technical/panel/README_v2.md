# 新模型（29 因子）评分 · 维护说明

## 样本口径（2026-12-09 更新 · GICS 分类修正版）

- **universe = 港股通全部股票（排除 ETF）**：代码池来自 `lockup/hkconnect/data/meta.json`（`t=stock`），
  当前 995 只有足量日线；得分排名页与实时分析页共用此口径。
- **GICS 分类已修正**：原 28 只被数据源漏标为「其他」的股票已按权威资料补回真实 GICS 一级行业；6 只港股本地 ETF（03033/03039/03040/03110/03169/03431）已剔除。修正后「其他」类清零，gics_sector.json 覆盖全部排名页股票。
- 模型权重已在**修正后的港股通全样本（995 只）**上重新训练（不再是原 242 只大盘股样本），
  横截面因子（市值分位/板块动量/风格轮动）以港股通全样本为基准，评分方向与新名单一致。

## 已提交的内容

- `weights_v2.json` / `train_report.json`：港股通全样本训练出的权重与回测报告。
- `scores_v2_patch.json`：995 只股票的新模型评分快照（comp_v2 / f_detail）。
- `v2_series.json`：港股通全样本每日 comp_v2 序列（760 天），供实时分析页按日期对齐。
- `../tools/inject_scores_v2.py`：把上面的快照合并回每日重建的 scores.json。
- `../research_v2.html`：研究报告。

## 重训/重建脚本（在 /workspace/tools/，本机运行，不入库）

```bash
python3 tools/hkprep_fetch.py        # 拉港股通全名单日线 + 生成 panel/meta.json
python3 tools/build_factor_panel.py  # 算 29 因子面板 -> panel/factors.npz（不入库）
python3 tools/train_weights_final.py # 重训权重 -> weights_v2.json（仅在换样本/重训时跑）
python3 tools/hkprep_scores.py       # 固定权重合成 comp_v2 -> patch + v2_series
# CI 每日只跑 build_scores.js(HK_MODE=1) + inject_scores_v2.py，不重训。
```

## CI 持久化（已配置）

`daily-scores-update` workflow 每交易日收盘后用 `build_scores.js`（`HK_MODE=1`，港股通全名单）
重建 `technical/scores.json` 的基础行情，随后 `inject_scores_v2.py` 把静态 comp_v2 快照合并回去。
回测字段沿用上次结果，不重跑。

> 说明：上面这些脚本在 `/workspace/tools/`（本机工作区），不在本仓库内；面板 CSV/npz 较大，
> 已加入 .gitignore，不入库，只提交小体积的权重/报告/评分快照。

## 模型口径

- 样本：港股通全部股票（排除 ETF，GICS 分类已修正），995 只有足量日线，每只约 2000 根未复权日线（送股/拆股修复）。
- 因子：19 技术 + 5 量价 + 5 横截面（市值/板块/风格轮动）。
- 回测：横截面多空（多空各 20%、5 日调仓、t+1 VWAP、8bp 成本）。
- 结果（2026-12-09 GICS 修正后重训 + 生产口径充分优化）：样本内 Sharpe 1.011（等权基线 0.067），5 折 walk-forward 折均 0.767（含一折 -0.92，波动较大）；
  样本外（2025→）Sharpe 0.18（年化为负），提示过拟合风险，评分宜用于横向比较而非单独择时。
- 新评分是**训练快照（静态）**，每日 CI 只更新基础行情；回测字段沿用不重跑。
