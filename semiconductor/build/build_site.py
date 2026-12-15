#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
站点改造主脚本
=====================================================================
输入 build/input.json（线上快照） + models/outputs/model_results.json
输出 data/sector_data.js（改造后）

两部分工作：
【A】纠错
  A1 目标价空间：按展示的现价/目标价一致口径重算 upside
  A2 统一股票池：文案口径统一为"52家样本 + 49家有目标价"，消除50/52/49混用
  A3 统一财务期间：明确 CY 日历年口径 + 行情快照版本号
  A4 纠正来源和单位：IEA散热占比、CSP CAPEX 三口径对齐
  A5 撤下无法复刻的交易结论：回测绩效/当前持仓/配对 标注为研究演示
【B】研究样板
  B1 注入三份盈利与估值桥（MU/NVDA/TSM）
  B2 新增"非AI周期"页
  B3 新版总览（本周变化/最强反证/下一催化/证据下钻）
"""

import json, re, copy, os

BASE = "/workspace/semiconductor_v2"
D = json.load(open(f"{BASE}/build/input.json", encoding="utf-8"))
M = json.load(open(f"{BASE}/models/outputs/model_results.json", encoding="utf-8"))
TABS = {t["id"]: t for t in D["tabs"]}
CHANGELOG = []


def log(tag, msg):
    CHANGELOG.append(f"[{tag}] {msg}")
    print(f"[{tag}] {msg}")


def blocks(tab):
    return TABS[tab]["blocks"]


def find_block(tab, title_substr=None, btype=None):
    for i, b in enumerate(blocks(tab)):
        if title_substr and title_substr in str(b.get("title", "")):
            return i, b
        if btype and b.get("type") == btype:
            return i, b
    return None, None


# =====================================================================
# A1 目标价空间重算
# =====================================================================
def fix_target_upside():
    i, b = find_block("companies", title_substr="目标价分布")
    n_fix = 0
    for r in b["rows"]:
        p, t = r.get("price"), r.get("target")
        if p and t:
            new_up = round((t / p - 1) * 100, 1)
            if abs(new_up - r.get("upside", 0)) >= 0.05:
                r["_upside_old"] = r.get("upside")
                r["upside"] = new_up
                n_fix += 1
    b["subtitle"] = "基于 NTM EPS × 支柱合理PE，向现价收敛抑制极端值；隐含空间=模型目标价/现价−1（按展示值一致口径重算）"
    b["note"] = ("<b>口径修正：</b>隐含空间现严格按「模型目标价 ÷ 现价 − 1」用表内展示值重算，"
                 "与原表误差已消除。<b>模型目标价 = 0.62×(NTM EPS×支柱合理PE) + 0.38×现价</b>，"
                 "悲观/乐观=目标价×0.85/1.15。<b>这是 C 类估值锚，不是卖方一致目标价</b>——"
                 "真实分析师目标价分布属付费数据（Bloomberg/FactSet），本站用公开口径代理并标注。"
                 "隐含空间为正≠推荐买入，需结合证伪信号。")
    log("A1", f"目标价表重算 {n_fix}/{len(b['rows'])} 行 upside，消除展示口径不一致")


# =====================================================================
# A2 统一股票池口径
# =====================================================================
def fix_universe():
    # meta footerIntro
    fi = D["meta"].get("footerIntro", "")
    fi = re.sub(r"以 \d+ 家核心公司（美股 \d+ / A股 \d+ / 港股 \d+）为统一基准",
                "以 52 家核心公司为统一样本（美股25 / A股20 / 台股3 / 韩股2 / 港股2；其中49家有模型目标价）", fi)
    D["meta"]["footerIntro"] = fi
    # KPI
    kpi = blocks("overview")[1]["items"][0]
    kpi["num"] = 52
    kpi["sub"] = "美股25·A股20·台3·韩2·港2｜49家有目标价"
    # companies hero & title
    hero = TABS["companies"].get("hero", {})
    if "lead" in hero:
        hero["lead"] = re.sub(r"<b>\d+ 家</b>美股/A股/港股", "<b>52 家</b>美股/A股/台股/港股/韩股", hero["lead"])
    b5 = blocks("companies")[5]
    b5["title"] = "52 家核心公司 · 财务与估值（真实快照 + CY 年度测算）"
    b5["note"] = ("<b>样本口径统一：</b>核心样本 52 家（美股25 / A股20 / 台股3 / 韩股2 / 港股2）。"
                  "「目标价分布」表覆盖其中 49 家（3 家因缺 NTM EPS 未测算）。"
                  "所有跨页对比均以此 52 家全集为基准，财务统一为 CY 日历年口径。")
    log("A2", "股票池统一为52家（25/20/3/2/2），目标价表49家口径已注明")


# =====================================================================
# A3 统一财务期间与行情版本
# =====================================================================
def fix_period_and_quote():
    D["meta"]["quoteNote"] = ("行情统一快照 2026-12-15 05:20 北京时间（腾讯行情接口，A/H/美股同源）；"
                               "美股为美东盘中/最近成交价。财务预测统一为 CY 日历年口径（CY2026E/2027E/2028E），"
                               "与美股公司财年(FY)不同，跨公司对比一律按 CY；ETF/基准净值截至 2026-12-14。")
    # 在 companies 页注入口径说明 prose（放在 yeartable 之前）
    note = {
        "type": "prose", "id": "periodNote",
        "title": "口径统一说明 · 财务期间 / 行情版本 / 目标价",
        "html": ("<p><b>财务期间：</b>全站预测统一为 <b>CY 日历年</b>（CY2026E / 2027E / 2028E）。"
                 "美股公司财年(FY)与自然年不同者已按 CY 重列，故「核心公司」页 PE 与「支柱」页扣非口径不可交叉换算。"
                 "</p><p><b>行情版本：</b>统一为 <b>2026-12-15 05:20</b> 快照；本页目标价/隐含空间表中的「现价」与财务表同源，"
                 "已消除旧版「动量持仓表」使用不同交易日现价导致的口径分叉（该持仓表已于本版撤下，见量化交易页）。"
                 "</p><p><b>目标价：</b>隐含空间 = 模型目标价 ÷ 现价 − 1，按表内展示值重算；为 C 类模型锚，非卖方一致预期。</p>")
    }
    # 插到 yeartable(block5) 之前
    blocks("companies").insert(5, note)
    log("A3", "财务CY口径/行情快照版本统一，companies页新增口径说明块")


# =====================================================================
# A4 纠正来源和单位
# =====================================================================
def fix_source_and_unit():
    n = 0
    # IEA 散热占比 >40% -> 按IEA原文分类型（约7%~30%+），非统一>40%
    replacements = [
        (">40%能耗用于散热", "冷却占总用电约7%~30%+（按设施类型，IEA）"),
        ("IEA 口径 AI 数据中心 >40% 能耗用于散热", "IEA 数据：数据中心冷却占总用电比例按类型约 7%（传统）至 30%+（高密度 AI）"),
        ("AI数据中心散热占比", "数据中心冷却占总用电区间"),
        ('"raw": ">40%"', '"raw": "7%~30%+"'),
    ]
    s = json.dumps(D, ensure_ascii=False)
    for old, new in replacements:
        c = s.count(old)
        if c:
            s = s.replace(old, new)
            n += c
    D.clear()
    D.update(json.loads(s))
    # 重建 TABS 引用
    global TABS
    TABS = {t["id"]: t for t in D["tabs"]}
    # CSP CAPEX 三口径对齐：修正 overview scorecard / flowchain 表述
    i, sc = find_block("overview", btype="scorecard")
    if sc:
        for it in sc.get("items", []):
            if "需求" in it.get("name", "") and "720" in str(it.get("evidence", "")):
                it["evidence"] = "4大云厂FY26 capex $511B(站内CY自算)/九大CSP $957B(TrendForce 2026E)；持续上修"
                it["counter"] = "三口径不同勿直接比较；增速已高，边际放缓风险"
                n += 1
    i, fc = find_block("overview", btype="flowchain")
    if fc:
        for nd in fc.get("nodes", []):
            if "CSP" in nd.get("name", "") and "720" in str(nd.get("data", "")):
                nd["data"] = "4大云厂站内自算$511B(CY26E) / 九大CSP $957B(TrendForce B)"
                n += 1
    # compute CAPEX 汇总表 note 补口径对齐
    _, cap = find_block("compute", title_substr="CAPEX 年度汇总")
    if cap:
        cap["note"] = ("<b>口径对齐（重要）：</b>本表为<b>站内10家自下而上加总、CY2026E现金资本开支</b>，"
                       "其中四大云厂(微软/亚马逊/谷歌/Meta)合计 <b>$511.3B</b>。"
                       "总览页「九大CSP $957B(+106%)」来自 <b>TrendForce 2026-10 机构预测</b>，"
                       "公司名单更广且含租赁等口径；「$720–745B」为四大云厂 FY 财年指引另一口径。"
                       "三者公司范围/期间/口径不同，<b>不可直接相加或互算增速</b>，引用时须注明来源。")
        n += 1
    log("A4", f"IEA散热占比与CSP CAPEX口径纠正 {n} 处")


# =====================================================================
# A5 撤下无法复刻的交易结论
# =====================================================================
def withdraw_trade_conclusions():
    tr = TABS["trading"]["blocks"]
    # 回测绩效对照表：标注不可复刻
    _, perf = find_block("trading", title_substr="策略绩效对照")
    if perf:
        perf["title"] = "策略绩效对照 · ⚠研究演示（不可复刻为可执行业绩）"
        perf["note"] = ("<b>⚠本版撤下交易结论：</b>该回测存在<b>前视偏差</b>（Beta 用全样本估计后回用于早期）、"
                        "<b>幸存者偏差</b>（仅当前在市的24家龙头）、区间含2019–2026超级周期，且未计交易/融券成本。"
                        "表内年化48.6%等数字<b>不可复刻为实盘业绩，不构成策略有效性证据</b>，仅作研究方法示例保留。"
                        "重做需：历史时点股票池 + 滚动Beta + 完整成本模型 + 样本外检验。")
    # 当前持仓
    _, hold = find_block("trading", title_substr="当前持仓")
    if hold:
        hold["title"] = "动量Top6 历史示例持仓 · ⚠已撤下实盘指引"
        hold["note"] = ("<b>⚠本版撤下：</b>此表原为「现在怎么交易」的当前持仓建议。因依赖含前视偏差的回测、"
                        "且4只存储股等权合计约66.7%违反页面声明的「单支柱≤40%」纪律，本版<b>撤销其可执行属性</b>，"
                        "仅保留为动量因子的历史示例。价格为旧快照，与全站 2026-12-15 口径不一致，不作现价参考。")
    # 多空配对
    _, pair = find_block("trading", title_substr="怎么配对")
    if pair:
        pair["title"] = "四大支柱相对价值 · ⚠研究示例（已撤下可执行配对）"
        pair["note"] = (str(pair.get("note", "")) +
                        " <b>⚠本版撤下可执行配对：</b>做空亏损无上限且需融券成本；Beta为全样本估计含前视偏差。"
                        "此表仅为相对价值研究方法示例，非交易指令。")
    # 完整策略说明加撤回声明
    _, desc = find_block("trading", btype="prose")
    if desc and "完整策略说明" in str(desc.get("title", "")):
        desc["html"] = ("<p class='withdrawn'><b>⚠ 交易结论撤回声明（2026-12-15）：</b>"
                        "本页回测因前视偏差、幸存者偏差与未计交易成本，其绩效与持仓/配对结论<b>无法独立复刻</b>，"
                        "已从可执行建议降级为研究方法演示。完整重做方案见「可复算模型」页。以下内容为原方法存档。</p>"
                        + str(desc.get("html", "")))
    # overview thesis 降级确定性结论
    th = blocks("overview")[0]
    th["stance"] = "研究观察：景气与股价背离待验证（原「结构性超配」已撤下）"
    th["stanceTone"] = ""
    th["summary"] = str(th.get("summary", "")).replace(
        "这是\"业绩顶、估值底\"的错位窗口",
        "这是\"业绩顶、估值底\"的<b>待验证假设</b>（非确定性结论）")
    log("A5", "回测绩效/持仓/配对撤下可执行属性，总览超配结论降级为待验证假设")


# =====================================================================
# C1 注入 CFM 历史价格区块（周度，独立口径）
# =====================================================================
def inject_cfm_history_block():
    """在 daily 页插入 CFM 历史价格走势区块。
    静态注入 cfm_history.json 的真实数据（保证初始渲染即有内容、file:// 也能看），
    前端 fetch 会再刷新到最新。该区块为独立周度序列，与日度数据口径不同，明确标注不混算。"""
    daily = TABS.get("daily")
    if not daily:
        return
    # 幂等：已存在则先移除再重建（保证数据最新）
    daily["blocks"] = [b for b in daily["blocks"] if b.get("id") != "cfmHistoryChart"]
    idx, _ = find_block("daily", btype="multichart")
    if idx is None:
        idx = len(daily["blocks"])

    # 尽量纳入 CFM 全部去重品类（按名称去重，保留每个品类数据最全的一条）
    cfm_path = f"{BASE}/data/cfm_history.json"
    tabs, charts = [], {}
    win, fetched = "", ""
    if os.path.exists(cfm_path):
        cfm = json.load(open(cfm_path, encoding="utf-8"))
        win = cfm.get("meta", {}).get("window", "")
        fetched = cfm.get("meta", {}).get("fetchedAt", "")
        by_name = {}
        for p in cfm.get("products", []):
            old = by_name.get(p["name"])
            if old is None or len(p.get("points", [])) > len(old.get("points", [])):
                by_name[p["name"]] = p
        # 按品类聚拢排序：DDR5 / DDR4 / LPDDR / UDIMM/SODIMM / SSD / eMMC / UFS / eMCP / uMCP
        def _cat(name):
            n = name.upper()
            for key, order in [("LPDDR", 0), ("DDR5", 1), ("DDR4", 2), ("DDR", 3),
                               ("SODIMM", 4), ("UDIMM", 4), ("SSD", 5),
                               ("EMMC", 6), ("UFS", 7), ("EMCP", 8), ("UMCP", 9)]:
                if key in n:
                    return order
            return 99
        chosen = sorted(by_name.values(), key=lambda p: (_cat(p["name"]), p["name"]))
        for p in chosen:
            pid = p["id"]
            tabs.append({"key": pid, "label": p["name"]})
            dates = [x["d"] for x in p["points"]]
            charts[pid] = {
                "x": dates,
                "series": [
                    {"name": "本周价($)", "type": "line", "data": [x.get("a") for x in p["points"]],
                     "color": "#2b5f8a", "symbolSize": 4, "smooth": False, "connectNulls": True, "width": 2.4},
                    {"name": "周高点($)", "type": "line", "data": [x.get("h") for x in p["points"]],
                     "color": "#c8322b", "symbolSize": 3, "smooth": False, "connectNulls": True, "dash": True},
                    {"name": "周低点($)", "type": "line", "data": [x.get("l") for x in p["points"]],
                     "color": "#1f8a5f", "symbolSize": 3, "smooth": False, "connectNulls": True, "dash": True}
                ],
                "yAxes": [{"name": "$"}],
                "note": f"数据源：CFM 闪存市场 · 周度现货价（USD）｜{win}｜抓取 {fetched}。口径与日度现货价不同，为独立历史序列。"
            }

    note = ("数据源：CFM 闪存市场｜周度现货价（周低/周高/本周价，USD），页面公开最近半年。"
            "口径与 DRAMeXchange/TrendForce 日度现货价不同，为独立历史序列，不可混算。更早历史需付费。")
    block = {
        "type": "multichart",
        "id": "cfmHistoryChart",
        "title": "CFM 历史价格走势 · 周度（独立口径）",
        "subtitle": f"CFM 公开周度现货价 · {win} · {len(tabs)} 个代表品类｜周低/周高/本周价（USD），与日度数据不混算",
        "tabs": tabs,
        "charts": charts,
        "first": tabs[0]["key"] if tabs else "",
        "height": 360,
        "note": note,
    }
    daily["blocks"].insert(idx + 1, block)

    # 更新数据说明 prose：补充 CFM 历史来源
    for b in daily["blocks"]:
        if b.get("type") == "prose" and "日频现货价" in str(b.get("html", "")):
            extra = ("<p><b>历史曲线补充：</b>因 TrendForce 付费墙无法回补多年日度历史，本页新增 <b>CFM 闪存市场</b>"
                     "公开周度现货价（周低/周高/本周价，USD，约半年），作为独立历史序列展示。"
                     "CFM 为周度均价、口径与日度现货价不同，<b>两者不混算</b>，分图呈现。"
                     "CFM 数据由抓取脚本周度刷新，页面公开最近半年，更早历史需 CFM 付费会员。</p>")
            if "CFM 闪存市场" not in b.get("html", ""):
                b["html"] = b.get("html", "") + extra
    # 重建格式正确的 sourcebar（渲染器期望 label/src/date/level，旧数据用 name/level(A/B)/note 导致空白）
    rebuilt = False
    for b in daily["blocks"]:
        if b.get("type") == "sourcebar":
            b["items"] = [
                {"label": "TrendForce 现货价 (DRAM/Flash)", "src": "trendforce.cn / 官方现货成交均价",
                 "date": "日更/周更", "level": "free", "grade": "A"},
                {"label": "DRAMeXchange 现货价", "src": "dramexchange.com / 同集团英文站，交叉验证",
                 "date": "日更", "level": "free", "grade": "A"},
                {"label": "日度抓取脚本", "src": "GitHub Actions / fetch_daily_prices.py 逐日累积",
                 "date": "每交易日", "level": "proxy", "grade": "B"},
                {"label": "CFM 闪存市场（周度历史）", "src": "chinaflashmarket.com 公开周度现货价（周低/高/本周价，USD）",
                 "date": f"周更·{win or '约半年'}", "level": "free", "grade": "A"},
            ]
            rebuilt = True
    if not rebuilt:
        daily["blocks"].append({
            "type": "sourcebar",
            "items": [
                {"label": "TrendForce 现货价 (DRAM/Flash)", "src": "trendforce.cn / 官方现货成交均价",
                 "date": "日更/周更", "level": "free", "grade": "A"},
                {"label": "CFM 闪存市场（周度历史）", "src": "chinaflashmarket.com 公开周度现货价",
                 "date": "周更", "level": "free", "grade": "A"},
            ],
        })
    log("C1", f"daily 页新增 CFM 周度历史价格区块（{len(tabs)} 品类 × 静态+动态数据），重建数据来源条格式")


# =====================================================================
# C2 将「现货价快照 · 全品类涨跌排行」表格移到 daily 页最后
# =====================================================================
def move_snapshot_table_to_end():
    daily = TABS.get("daily")
    if not daily:
        return
    blocks = daily.get("blocks", [])
    snap = [b for b in blocks if b.get("id") == "dailySnap"]
    if not snap:
        return
    # 从原位置移除后追加到末尾（sourcebar 之后再无内容，即页面最后）
    daily["blocks"] = [b for b in blocks if b.get("id") != "dailySnap"] + snap
    log("C2", "daily 页「现货价快照·全品类涨跌排行」表格移至页面最后")


# =====================================================================
# 输出
# =====================================================================
def finalize():
    import build_research
    build_research.build_all(D)
    log("B1", "新增可复算模型页：三份盈利估值桥 + 存储/算力两模型")
    log("B2", "新增非AI周期页：手机/PC/汽车/工业 + 成熟制程")
    log("B3", "新版总览：本周变化/最强反证/催化日历 前置")
    inject_cfm_history_block()
    move_snapshot_table_to_end()

    # 更新 meta
    D["meta"]["asof"] = "2026-12-15"
    D["meta"]["updated"] = "2026-12-15"
    D["meta"]["version"] = "v2.0-纠错与样板"
    D["meta"]["updateNote"] = ("本版为纠错+研究样板版：重算目标价隐含空间、统一52家样本与CY口径、"
                               "纠正IEA/CAPEX来源口径、撤下不可复刻的交易结论；新增可复算模型页与非AI周期页。")

    out_path = f"{BASE}/data/sector_data.js"
    with open(out_path, "w", encoding="utf-8") as f:
        f.write("window.SECTOR_DATA = " + json.dumps(D, ensure_ascii=False, separators=(",", ":")) + ";\n")
    print(f"\n=== 输出 {out_path} ({os.path.getsize(out_path)} bytes)")
    print(f"=== Tabs: {len(D['tabs'])} -> {[t['id'] for t in D['tabs']]}")
    for t in D["tabs"]:
        print(f"    {t['id']:14} {len(t['blocks'])} blocks")
    # 变更日志
    with open(f"{BASE}/build/CHANGELOG.md", "w", encoding="utf-8") as f:
        f.write("# 站点改造变更日志（2026-12-15）\n\n")
        for c in CHANGELOG:
            f.write(f"- {c}\n")
    print(f"=== 变更日志 {len(CHANGELOG)} 条")


if __name__ == "__main__":
    fix_target_upside()
    fix_universe()
    fix_period_and_quote()
    fix_source_and_unit()
    withdraw_trade_conclusions()
    finalize()
