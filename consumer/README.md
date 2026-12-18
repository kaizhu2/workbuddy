# 消费板块研究终端 v3 · Consumer Sector Investment Terminal

A股（79家）+ 港股（40家）共 **119 家**消费行业核心标的深度研究与投资决策终端，覆盖八大子行业与 30+ 细分赛道，实现「宏观·流动性·社零分项 → 八大子行业五维定量配置结论 → 119只个股深度诊断与明确投资建议」全链路闭环。

## 页面架构（14 个专业视图）
1. **总览**：宏观时钟 + 八大子行业五维定量打分结论矩阵 + 「景气动量 × 估值质量」四象限气泡图 + 全行业 TOP 10 精选 + 近1年趋势。
2. **投资建议**：全行业选股器 + 四策略篮子（红利/GARP/洼地反转/防雷）+ 逐股投资建议台。
3. **个股透视**：重点个股买方一页纸深度诊断。
4. **宏观**：通胀剪刀差(CPI−PPI) + 流动性(M1/M2剪刀差) + **社零41期19分项（结论 + 边际动量映射表 + 分项逐月趋势）** + 10大上游成本期货监控（生猪/豆粕/玉米/黄金/铜/铝/纸浆/棉花/白糖/棕榈油 180日日K）。
5. **资金筹码**：1,012 只主动公募 12 季度（2023Q4–2026Q3）消费重仓变迁与拥挤度分位 + 港股通南向资金20日流向与沽空压力监控。
6. **八大子行业深度页**：食品饮料 / 家用电器 / 纺织服装 / 商贸零售 / 化妆品 / 社会服务 / 轻工制造 / 农林牧渔（均含子行业结论卡、细分赛道拆解、PE×增速气泡图、CY26–28一致预期全表、历史财务质量防雷体检表、DDM & 多锚估值表、EPS修正与评级分布、证伪清单）。
7. **方法论**：五维量化评分权重、评级规则、消费股基本面防雷红线与 A/B/C 数据可靠度分级。

> 原「社零分项」独立标签页已撤销，其结论、映射表与逐月趋势图并入「宏观」页（M1/M2 图之后），避免重复、强化宏观→结构→标的的阅读链路。

## 页面结构与样式约定（最新内容模板）
- **标签命名**：总览 / 投资建议 / 个股透视 / 宏观 / 资金筹码 / 八大子行业 / 方法论（共 14 个）。
- **表格无横向滚动**：所有 `.t-scroll` / `.tw` / `.cmx-scroll` / `.dt-table-wrap` 已禁用横向滚动，单元格自动换行（`.dtable td/th { white-space:normal }`，数值列保持 nowrap 对齐），保证任意屏宽下无横向滚动条。
- **社零数据**：41 发布时点（2023-03—2026-10）19 分项，来源 `consumer/data/retail_source.json`；统计局 1—2 月合并发布（图中带 * 点）。

## 一键更新（follow 最新模板推送）
在 `_wb/` 目录下按序执行：

```bash
# 1) 抓取并重建 v3 数据缓存（行情/财报/一致预期/期货/社零等）
python3 consumer/scripts/fetch_all_v3.py
python3 consumer/scripts/build_analytics_v3.py
python3 consumer/scripts/integrate_repo_data.py
python3 consumer/scripts/extract_legacy.py

# 2) 生成 data/sector_data.js（已内置新模板：14标签、社零并入宏观、命名更新）
python3 consumer/scripts/gen_site_v3.py

# 3) 校验页面结构符合新模板
python3 consumer/scripts/verify_template.py

# 4) 提交推送
git add -A && git commit -m "data(consumer): refresh" && git push
```

- 若 `data/sector_data.js` 来自旧版本（15 标签），可单独运行 `python3 consumer/scripts/restructure_v3.py` 就地幂等重构，不会重复插入社零内容。
- `verify_template.py` 会在结构不符时以非零码退出，防止旧模板被误推送。

数据仅供研究框架演示，不构成投资建议。
