# 新模型（29 因子）评分 · 维护说明

## 已提交的内容

- `weights_v2.json` / `train_report.json`：242 只全样本训练出的权重与回测报告。
- `scores_v2_patch.json`：237 只股票的新模型评分快照（comp_v2 / f_detail）。
- `../tools/inject_scores_v2.py`：把上面的快照合并回每日重建的 scores.json。
- `../research_v2.html`：研究报告；rank.html 已支持新旧评分切换。

## ⚠️ 需要手动完成的一步（CI 持久化）

`daily-scores-update` workflow 每天 04:07（北京时间）会用 `build_scores.js` 全量重建
`technical/scores.json`，这会覆盖注入的 comp_v2。当前推送凭证没有 `workflow` scope，
无法自动修改 workflow 文件。请手动在 `.github/workflows/daily-scores-update.yml` 的
“Build scores.json”步骤之后加入以下步骤（约 4 行）：

```yaml
      # 3) 合并新模型(29因子)评分快照
      - name: Inject v2 model scores
        run: python3 technical/tools/inject_scores_v2.py
```

位置：紧跟在
```
      - name: Build scores.json
        run: node technical/tools/build_scores.js
```
之后、`- name: Commit and push` 之前。

加入后，每天 CI 会先重建基础行情/旧评分，再把静态的新模型评分快照合并回去，两者共存。

## 更新新模型权重/评分快照的流程（需要重训时）

在仓库根目录依次运行（本机，需联网）：

```bash
python3 tools/fetch_panel.py            # 拉 242 只全历史日线 -> technical/panel/*.csv
python3 tools/build_factor_panel.py     # 算 29 因子面板 -> panel/factors.npz
python3 tools/train_weights_final.py --seed 3   # 训练权重 -> panel/weights_v2.json
python3 tools/build_scores_v2.py        # 注入 comp_v2 -> technical/scores.json
python3 tools/build_report.py           # 重新生成 research_v2.html
# 然后重新生成 scores_v2_patch.json 供 CI 合并
```

> 说明：这些脚本在 `/workspace/tools/`（本机工作区），不在本仓库内；面板 CSV/npz 较大，
> 已加入 .gitignore，不入库，只提交小体积的权重/报告/评分快照。

## 模型口径

- 样本：242 只市值 ≥300 亿港元港股，每只约 2000 根未复权日线（送股/拆股修复）。
- 因子：19 技术 + 5 量价 + 5 横截面（市值/板块/风格轮动）。
- 回测：横截面多空（多空各 20%、5 日调仓、t+1 VWAP、8bp 成本）。
- 结果：样本内 Sharpe 0.85（等权基线 -0.42），5 折全正；样本外（2025→）偏弱，见报告。
- 新评分是**训练快照（静态）**，每日只更新基础行情与旧评分。
