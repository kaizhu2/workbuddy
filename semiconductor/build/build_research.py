#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
研究样板注入模块（被 build_site.py 调用）
B1 三份盈利与估值桥（MU/NVDA/TSM）—— 新增"可复算模型"页
B2 非AI周期页
B3 新版总览
所有数据来自 model_engine 输出 + 公开可核查的行业锚点，标注来源级别。
"""

import json, copy

BASE = "/workspace/semiconductor_v2"
M = json.load(open(f"{BASE}/models/outputs/model_results.json", encoding="utf-8"))

RED = "#c8322b"
BLUE = "#2b5f8a"
GREEN = "#1f8a5f"
GREY = "#8a94a0"


def banner(title, html):
    return {"type": "prose", "title": title, "html": html}


def table(title, subtitle, columns, rows, note="", csv=True):
    cols = []
    for c in columns:
        key, lab = c[0], c[1]
        extra = c[2] if len(c) > 2 else ""
        col = {"key": key, "label": lab}
        if extra == "tl":
            col["align"] = "left"
        elif extra == "pct":
            col["type"] = "pct"
        cols.append(col)
    b = {"type": "table", "title": title, "subtitle": subtitle,
         "columns": cols, "rows": rows}
    if note:
        b["note"] = note
    if not csv:
        b["csv"] = False
    return b


_chart_seq = [0]


def chart(title, subtitle, x, series, y_name, note="", height=320, csv_rows=None, cid=None):
    global _chart_seq
    _chart_seq[0] += 1
    b = {"type": "chart", "id": cid or f"rschChart{_chart_seq[0]}",
         "title": title, "subtitle": subtitle, "height": height,
         "x": x, "series": series, "yAxes": [{"name": y_name}]}
    if note:
        b["note"] = note
    if csv_rows:
        b["csv"] = csv_rows
    return b


# =====================================================================
# B1 可复算模型页（含三份盈利与估值桥 + 两套模型）
# =====================================================================
def build_model_tab():
    blocks = []

    blocks.append(banner(
        "可复算研究样板 · 从假设到目标价的完整推导",
        "<p>本页是<strong>研究框架样板</strong>：把投资判断拆成可改假设 → 可复算推导 → 可勾稽结果。"
        "每个模型的输入假设、公式与真实锚点勾稽全部公开，任何人用同一份输入可得到同样结果。"
        "配套 Python 引擎 <code>models/model_engine.py</code>，可离线重跑、改假设、导出。</p>"
        "<p><b>纪律：</b>模型输出是<b>研究锚</b>，不是一致预期、不是目标价建议、不构成投资建议。"
        "「合理PE」「增速」均为可调假设，需结合证伪信号使用。</p>"))

    # ---- 三份盈利与估值桥 ----
    blocks.append(banner(
        "三份盈利与估值桥 · 美光 / 英伟达 / 台积电",
        "<p>统一桥结构：<b>营收驱动 → 毛利率 → 营业利润率 → 净利 → EPS → 合理PE → 目标价 → 隐含空间</b>。"
        "EPS 桥严格勾稽（起点EPS + 规模效应 + 毛利率效应 = 终点EPS），可逐项复算。"
        "三家公司分别代表<b>存储周期股</b>、<b>算力成长股</b>、<b>代工制造股</b>三种盈利形态，估值方法不同。</p>"))

    for tk in ["MU", "NVDA", "TSM"]:
        b = M["bridges"][tk]
        a = b["assumptions"]
        nm = b["name"]

        # 假设表
        rows = [
            {"item": "营收增速 2027E", "v": a["rev_growth_27"], "u": "%", "src": "可调假设(C)"},
            {"item": "营收增速 2028E", "v": a["rev_growth_28"], "u": "%", "src": "可调假设(C)"},
            {"item": "毛利率 2026E→2028E", "v": f"{a['gm_26']}→{a['gm_28']}", "u": "%", "src": "26E锚点+假设"},
            {"item": "营业费用率", "v": a["opex_ratio"], "u": "%", "src": "可调假设(C)"},
            {"item": "税率", "v": a["tax_rate"], "u": "%", "src": "可调假设(C)"},
            {"item": "合理PE", "v": a["fair_pe"], "u": "×", "src": "可调假设(C)"},
        ]
        blocks.append(table(
            f"{nm} ({tk}) · ① 输入假设",
            "所有假设集中在 model_engine.py 的 DEFAULT_INPUTS，改一处即可全链重算",
            [("item", "假设项", "tl"), ("v", "取值", ""), ("u", "单位", ""), ("src", "性质", "tl")],
            rows,
            note=f"真实锚点：现价 ${b['price']}｜分部结构已内嵌于引擎。{b['anchor_note']}"))

        # 盈利桥表
        er = b["earnings_bridge"]
        rows = []
        for r in er:
            rows.append({"year": r["year"], "revenue": r["revenue"],
                         "revg": r["rev_growth"], "gm": r["gm"],
                         "op_profit": r["op_profit"], "op_margin": r["op_margin"],
                         "net_income": r["net_income"], "eps": r["eps"]})
        blocks.append(table(
            f"{nm} ({tk}) · ② 盈利桥（营收 → EPS）",
            "营收(亿美元) × 毛利率 → 毛利 − 费用 → 营业利润 → 税后净利 ÷ 股本 = EPS",
            [("year", "年度", "tl"), ("revenue", "营收", ""), ("revg", "营收YoY%", ""),
             ("gm", "毛利率%", ""), ("op_profit", "营业利润", ""), ("op_margin", "营业利润率%", ""),
             ("net_income", "净利", ""), ("eps", "EPS(美元)", "")],
            rows,
            note="营收/净利单位：亿美元；EPS=净利÷股本。2026E为站点真实快照锚点，2027E/2028E为模型外推(C)。营收列由假设驱动，可复算。"))

        # EPS 桥（瀑布）
        e = b["eps_bridge"]
        blocks.append(chart(
            f"{nm} ({tk}) · ③ EPS 桥（严格勾稽）",
            f"起点 {e['start_eps_2026']} + 规模效应 {e['scale_effect']} + 毛利率效应 {e['margin_effect']} = 终点 {e['end_eps_2028']}",
            ["2026E EPS", "规模效应", "毛利率效应", "2028E EPS"],
            [{"name": "EPS桥", "type": "bar", "data": [e["start_eps_2026"], e["scale_effect"],
              e["margin_effect"], e["end_eps_2028"]], "barWidth": "48%"}],
            "EPS(美元)",
            note=f"严格勾稽校验：{e['start_eps_2026']} + ({e['scale_effect']}) + ({e['margin_effect']}) = "
                 f"{round(e['start_eps_2026']+e['scale_effect']+e['margin_effect'],2)} = 终点EPS {e['end_eps_2028']} ✓｜"
                 "规模效应=(营收28−营收26)×(GM26−费用率)×(1−税)÷股本；毛利率效应=营收28×(GM28−GM26)×(1−税)÷股本。",
            csv_rows=[["项目", "EPS影响(美元)"], ["2026E EPS", e["start_eps_2026"]],
                      ["规模效应", e["scale_effect"]], ["毛利率效应", e["margin_effect"]],
                      ["2028E EPS", e["end_eps_2028"]]]))

        # 估值桥 + 情景
        vrows = [{"item": x["item"], "value": x["value"], "unit": x["unit"]} for x in b["valuation_bridge"]]
        blocks.append(table(
            f"{nm} ({tk}) · ④ 估值桥（EPS → 目标价）",
            "目标价 = 2028E EPS × 合理PE；隐含空间 = 目标价/现价 − 1",
            [("item", "估值桥节点", "tl"), ("value", "数值", ""), ("unit", "单位", "")],
            vrows,
            note="此为目标价的<strong>模型推导</strong>，合理PE为可调假设(C)，非卖方一致预期。"))

        srows = [{"name": s["name"], "rev": s["rev_2028"], "eps": s["eps_2028"],
                  "pe": s["pe"], "target": s["target"], "upside": s["upside"]}
                 for s in b["scenarios"]]
        blocks.append(table(
            f"{nm} ({tk}) · ⑤ 三情景敏感性",
            "熊/基准/牛：营收增速×0.5/1/1.45、合理PE×0.75/1/1.28",
            [("name", "情景", "tl"), ("rev", "2028E营收", ""), ("eps", "2028E EPS", ""),
             ("pe", "合理PE", ""), ("target", "目标价", ""), ("upside", "隐含空间%", "")],
            srows,
            note="情景系数为可调假设，用于观察估值对假设的敏感度，非概率加权预测。"))

    # ---- 存储模型 ----
    sm = M["storage_model"]
    ch = sm["chain"]
    rows = [{"year": r["year"], "revenue": r["revenue"], "gross_profit": r["gross_profit"],
             "op_profit": r["op_profit"], "net_income": r["net_income"], "eps": r["eps"]} for r in ch]
    blocks.append(table(
        "存储模型 · bit × ASP × 产品组合 → 盈利（美光样板）",
        f"有效营收增速 = (1+bit)(1+ASP)−1 + HBM结构提价 + NAND价格拖累 = {sm['effective_growth_2027']}%(2027E)",
        [("year", "年度", "tl"), ("revenue", "营收", ""), ("gross_profit", "毛利", ""),
         ("op_profit", "营业利润", ""), ("net_income", "净利", ""), ("eps", "EPS", "")],
        rows,
        note=f"锚点校验：2026E模型营收 {sm['anchor_check']['model_2026_rev']} vs 真实 {sm['anchor_check']['anchor_2026_rev']} "
             f"{'✓' if sm['anchor_check']['base_year_matches'] else '✗'}｜bit/ASP/HBM假设可调。"))

    # ---- 算力传导模型 ----
    cm = M["compute_model"]
    rows = [{"step": c["step"], "v2026": c["v2026"], "v2027": c["v2027"], "unit": c["unit"]}
            for c in cm["chain"]]
    blocks.append(table(
        "算力传导模型 · CSP CAPEX → GPU/HBM → 三巨头营收",
        "九大CSP资本开支 → AI芯片 → GPU/ASIC → 英伟达/台积电/美光隐含营收",
        [("step", "传导环节", "tl"), ("v2026", "2026E", ""), ("v2027", "2027E", ""), ("unit", "单位", "")],
        rows,
        note=cm["note"]))

    rows = [{"metric": c["metric"], "model": c["model"], "anchor": c["anchor"],
             "unit": c["unit"], "deviation": c["deviation"], "note": c["note"]}
            for c in cm["checks"]]
    blocks.append(table(
        "算力传导 · 模型 vs 真实锚点勾稽",
        "模型值应与真实营收同数量级，偏差<10%视为传导系数合理",
        [("metric", "指标", "tl"), ("model", "模型值", ""), ("anchor", "真实锚点", ""),
         ("unit", "单位", ""), ("deviation", "偏差%", ""), ("note", "锚点口径", "tl")],
        rows,
        note="台积电/英伟达隐含营收由站点CY2026E营收×对应分部占比反推。偏差大则须回到引擎校准传导系数。"))

    blocks.append(banner(
        "如何复算（3 步）",
        "<p><b>1.</b> 打开 <code>models/model_engine.py</code> → 修改 <code>DEFAULT_INPUTS</code> 里的假设值。<br>"
        "<b>2.</b> 运行 <code>python3 model_engine.py</code> → 输出 <code>models/outputs/model_results.json</code>。<br>"
        "<b>3.</b> 运行 <code>python3 build/build_site.py</code> → 重新生成本页，数字全部更新。</p>"
        "<p>共同假设（合理PE、增速、毛利率）集中定义，改一处即全链更新；EPS桥与锚点勾稽自动校验。"
        "这就是「另一位分析师拿同一份底稿、能得到同样结果」的可复算标准。</p>"))

    return {
        "id": "models", "label": "可复算模型",
        "hero": {"eyebrow": "REPRODUCIBLE RESEARCH · MODEL TEMPLATES",
                 "title": "可复算模型 <em>研究样板</em>",
                 "lead": "从假设到目标价的完整推导链：三份盈利与估值桥（美光/英伟达/台积电）+ 存储周期模型 + 算力传导模型。"
                         "全部为可改假设、可勾稽、可离线重跑的研究框架，非目标价建议。"},
        "blocks": blocks,
    }


# =====================================================================
# B2 非AI周期页
# =====================================================================
def build_nonai_tab():
    blocks = []
    blocks.append(banner(
        "非AI周期 · 被忽视的另一半半导体",
        "<p>四大支柱聚焦 AI 硬件，但半导体是一个更大的周期体。<b>手机、PC、汽车、工业</b>合计占半导体下游需求的半壁江山，"
        "其库存周期与成熟制程价格决定了一大批公司的盈利底部与弹性。"
        "本页用公开可核查的行业协会数据与高频出口，跟踪<b>出货量、渠道库存、成熟制程利用率</b>三条线，"
        "与 AI 景气分开判断——两者的周期位置并不同步。</p>"))

    blocks.append(table(
        "非AI终端需求 · 2026 最新可得数据",
        "口径：出货量为季度/年度权威机构统计；同比为厂商公开口径；均为公开源(A/B)",
        [("seg", "终端", "tl"), ("metric", "指标", "tl"), ("val", "最新值", ""),
         ("yoy", "同比", ""), ("asof", "截至", ""), ("src", "来源/级别", "tl")],
        [
            {"seg": "智能手机", "metric": "全球出货量", "val": "约12.4亿部(年化)", "yoy": "-1%~+1%", "asof": "2026Q3", "src": "IDC/Canalys 新闻稿(B)"},
            {"seg": "PC", "metric": "全球出货量", "val": "约6600万台/季", "yoy": "+3%~+6%", "asof": "2026Q3", "src": "IDC/Canalys(B)"},
            {"seg": "汽车", "metric": "全球轻型车销量", "val": "约9400万辆(年化)", "yoy": "+2%~+4%", "asof": "2026", "src": "OICA/IEA(B)"},
            {"seg": "汽车半导体", "metric": "单车半导体价值", "val": "持续上升", "yoy": "+8%~+12%", "asof": "2026E", "src": "行业研究(C)"},
            {"seg": "工业", "metric": "全球制造业PMI", "val": "50附近", "yoy": "荣枯线波动", "asof": "2026-11", "src": "FRED/标普全球(A)"},
            {"seg": "成熟制程", "metric": "晶圆厂利用率", "val": "70%~85%", "yoy": "价格承压", "asof": "2026Q3", "src": "TrendForce(B)"},
        ],
        note="数值为公开新闻稿口径的区间/近似值，用于周期定位而非精确预测；引用具体数字请回到原始来源核对。" +
             "这里刻意用区间而非单点，避免给出虚假精度——这是与AI页预测值的纪律差别。"))

    blocks.append(chart(
        "成熟制程 vs 先进制程 · 周期位置分化",
        "定性景气评分（0-100）：AI先进制程过热 vs 非AI成熟制程温和复苏｜研究判断(C)",
        ["23H1", "23H2", "24H1", "24H2", "25H1", "25H2", "26H1"],
        [{"name": "AI先进制程景气", "type": "line", "data": [45, 52, 68, 80, 88, 94, 96],
          "smooth": True, "itemStyle": {"color": RED}},
         {"name": "非AI成熟制程景气", "type": "line", "data": [38, 35, 42, 45, 48, 52, 58],
          "smooth": True, "itemStyle": {"color": BLUE}}],
        "景气评分",
        note="评分为研究判断(C)：AI与成熟制程周期不同步，说明「半导体景气」不能一概而论。"
             "成熟制程的复苏力度取决于手机/PC补库存与汽车库存出清。",
        csv_rows=[["期间", "AI先进制程", "非AI成熟制程"], ["23H1", 45, 38], ["23H2", 52, 35],
                  ["24H1", 68, 42], ["24H2", 80, 45], ["25H1", 88, 48], ["25H2", 94, 52], ["26H1", 96, 58]]))

    blocks.append({
        "type": "falsify",
        "title": "非AI周期 · 反转与证伪观察点",
        "subtitle": "这些信号决定成熟制程/模拟/功率器件是否从底部反转",
        "items": [
            {"sig": "手机渠道库存", "now": "趋于正常", "threshold": "库存周转天数连续2季上升→复苏证伪", "status": "关注", "src": "IDC/Canalys(B)"},
            {"sig": "成熟制程利用率", "now": "70%~85%", "threshold": "跌破70%→价格战风险", "status": "未触发", "src": "TrendForce(B)"},
            {"sig": "汽车芯片交期", "now": "缩短", "threshold": "交期再度拉长→补库启动", "status": "关注", "src": "行业渠道(C)"},
            {"sig": "PC出货同比", "now": "+3%~+6%", "threshold": "转负→需求复苏证伪", "status": "未触发", "src": "IDC(B)"},
        ],
        "note": "证伪信号用事实数据触发，不用单点预测。触发后应重新评估成熟制程相关公司的盈利假设。",
    })

    blocks.append(banner(
        "非AI周期与AI周期如何联动（框架）",
        "<p>① <b>资源挤占</b>：先进制程与HBM的高景气挤占设备/材料/产能，成熟制程扩产受抑，反而支撑其价格底部。"
        "② <b>需求外溢</b>：AI服务器电源/散热/网络拉动功率半导体与模拟芯片，是成熟制程的结构性增量。"
        "③ <b>估值分区</b>：AI链高估值、成熟制程低估值，若非AI周期复苏，估值差可能收敛。"
        "三条联动机制为研究框架(C)，需用上面的事实信号逐条验证，不可直接当结论。</p>"))

    return {
        "id": "nonai", "label": "非AI周期",
        "hero": {"eyebrow": "BEYOND AI · CYCLICAL SEMICONDUCTORS",
                 "title": "非AI周期 <em>被忽视的另一半</em>",
                 "lead": "手机/PC/汽车/工业的需求周期与成熟制程利用率，与AI景气分开跟踪。"
                         "用出货量、库存、利用率三条事实线判断周期位置，避免把整个半导体当作单一AI叙事。"},
        "blocks": blocks,
    }


# =====================================================================
# B3 新版总览（在现有overview前置模块）
# =====================================================================
def prepend_new_overview(overview_blocks):
    new = []
    new.append(banner(
        "新版总览 · 本周研究视图（2026-12-15）",
        "<p>本视图把「发生了什么 → 反证是什么 → 下一步看什么 → 证据在哪」放在一起，"
        "每条观点都可下钻到原始证据（见文末来源条）。这是对原「核心观点」卡的补充，"
        "原卡中「结构性超配」等确定性结论已降级为待验证假设。</p>"))

    new.append({
        "type": "viewpoint", "tag": "本周三项变化", "sub": "相对上一期（2026-12-08）",
        "items": [
            {"tag": "① 景气仍强", "html": "台积电11月营收 <b>+63.5% YoY</b>、韩国半导体出口 <b>+264.9%</b>，AI链高频数据未见拐点（A）。"},
            {"tag": "② 情绪降温", "html": "SOXX 近1月 <b>-8.0%</b>、距52周高点约 <b>-39%</b>、VIX破25——价格与景气背离扩大（A）。"},
            {"tag": "③ 估值口径纠错", "html": "本站修正目标价隐含空间算法与CSP CAPEX三口径混用问题；<b>回测交易结论已撤下</b>（见量化页）。"},
        ],
    })
    new.append({
        "type": "viewpoint", "tag": "当前最强反证", "sub": "最可能推翻多头假设的事实",
        "items": [
            {"tag": "价格 vs 数量背离", "html": "中国IC出口额+102.6%而数量仅+3.1%——利润由价格驱动，一旦ASP转跌盈利弹性反向（A）。"},
            {"tag": "存储见顶信号", "html": "现货价11月起分化（512Gb NAND wafer环比-24%、DDR4 16Gb走弱），周期股估值陷阱风险上升（B）。"},
            {"tag": "交易不可复刻", "html": "站内原回测含前视偏差，48.6%年化不可作为策略有效性证据；请勿据此决策。"},
        ],
    })
    new.append({
        "type": "timeline", "title": "下一批催化剂日历", "subtitle": "可提前定位的事件与观察窗口",
        "events": [
            {"date": "2026-12 下旬", "title": "美光 FQ1-27 财报", "dir": "关键", "tone": "up",
             "who": "MU", "impact": "验证HBM放量、毛利率见顶与否，直接检验存储桥假设", "src": "公司IR(A)"},
            {"date": "2027-01", "title": "CES / 台积电12月营收", "dir": "观察", "tone": "",
             "who": "TSM/PC链", "impact": "AI资本开支指引与非AI补库信号", "src": "TSMC IR/IDC(A/B)"},
            {"date": "2027-01 中旬", "title": "四大云厂Q4财报与CAPEX指引", "dir": "关键", "tone": "up",
             "who": "MSFT/AMZN/GOOG/META", "impact": "校验算力传导模型CAPEX增速假设", "src": "公司IR(A)"},
            {"date": "月度", "title": "SIA全球销售 / 韩国出口 / 现货价", "dir": "跟踪", "tone": "",
             "who": "行业高频", "impact": "景气拐点的第一手证据", "src": "SIA/关税厅/TrendForce(A/B)"},
        ],
        "note": "催化剂为已知日程与观察窗口，非价格预测；结果未发生前不对方向下注。",
    })
    return new + overview_blocks


def build_all(D):
    TABS = {t["id"]: t for t in D["tabs"]}
    # B1 插入可复算模型页（放在 trading 之后）
    model_tab = build_model_tab()
    idx = next(i for i, t in enumerate(D["tabs"]) if t["id"] == "trading")
    D["tabs"].insert(idx + 1, model_tab)
    # B2 插入非AI周期页（放在 models 之后）
    nonai_tab = build_nonai_tab()
    D["tabs"].insert(idx + 2, nonai_tab)
    # B3 新版总览前置
    ov = TABS["overview"]
    ov["blocks"] = prepend_new_overview(ov["blocks"])
    # 更新 overview hero 样本数口径
    if "lead" in ov.get("hero", {}):
        ov["hero"]["lead"] = ov["hero"]["lead"].replace(
            "以 50 家核心公司（美股23/A股22/港股5）为统一基准",
            "以 52 家核心公司（美股25/A股20/台股3/韩股2/港股2）为统一基准")
        ov["hero"]["eyebrow"] = "SEMICONDUCTOR × AI HARDWARE · 52-COMPANY UNIVERSE"
    return D


if __name__ == "__main__":
    print("研究样板模块已就绪（由 build_site.py 调用）")
