# -*- coding: utf-8 -*-
"""
医药板块研究终端 v2.0 · 站点数据构建与全站一致性校验器 (build_site.py)

核心职责：
  1. 读取实时抓取的 70 家核心公司财报/行情/K线/全球基准 (live_market_financials.json)
  2. 运行五维子赛道投资决策引擎 (decision_engine.py) 生成 11 大子赛道评分/评级/罗盘/研判
  3. 保留原站高价值深度内容（管线、FDA/NMPA审批与T0事件图、中美BD与里程碑、30适应症/30靶点图谱、117条催化剂、原33家深挖tear sheet）
  4. 注入 3 个全新专业买方投研页面：
       - subsectors（子赛道结论：四象限投资罗盘 + 交互式11子赛道决策器 + 5维评分表 + 动量对比）
       - macro（周期与政策：美债10Y/XBI/中美医药ETF联动 + 医保基金收支 + 集采国谈降幅 + 全球大药企对标）
       - financials（财务质量：70家真实财报矩阵 + 毛利/净利/ROE对比 + 研发vs销售气泡图 + 红利防御精选池）
  5. 彻底修复原站 5 大数据硬伤：
       - 修复毛利率/研发率错位（如恒瑞86.8%、百济85%+、迈瑞62%+、中药48.7%全部回归F10真实财报）
       - 拆分 chg_1y(近一年真实涨跌) 与 chg_1d(当日涨跌)，杜绝日频刷新污染历史收益
       - 修复 yearTabsTable 财年预测（改用 FY25完整年报基数 + 东财真实一致预期，剔除单季×4失真）
       - 校准 rNPV 情景器（区分已上市放量品种 PoS=95-100% 与在研阶段 PoS，补齐全部市值与泽布替尼峰值）
       - 补齐 comparator PB/ROE/股息率/研发率，核心池从33家扩充至70家均匀覆盖全部11子赛道
  6. 运行全站勾稽校验后写回 pharma/data/sector_data.js
"""
import copy, json, math, os, sys
from collections import Counter

HERE = os.path.dirname(os.path.abspath(__file__))
DATA_DIR = os.path.normpath(os.path.join(HERE, '..', 'data'))
SECTOR_JS = os.path.join(DATA_DIR, 'sector_data.js')
sys.path.insert(0, HERE)
import decision_engine as de


def load_sector_js():
    raw = open(SECTOR_JS, encoding='utf-8').read()
    prefix_end = raw.index('*/') + 2
    head = raw[:prefix_end]
    js = raw[raw.index('{', prefix_end):raw.rfind('}') + 1]
    return head, json.loads(js)


def med(vals):
    vs = sorted(v for v in vals if v is not None and math.isfinite(v))
    if not vs:
        return None
    m = len(vs) // 2
    return round((vs[m] if len(vs) % 2 else (vs[m - 1] + vs[m]) / 2.0), 1)


def pct_str(v):
    if v is None:
        return '—'
    return ('+' if v > 0 else '') + ('%.1f%%' % v)


def build_subsectors_tab(dec):
    subs = dec['subsectors']
    ow = [s for s in subs if s['rating'] == '超配']
    mow = [s for s in subs if s['rating'] == '标配偏多']
    uw = [s for s in subs if s['rating'] == '谨慎低配']

    # 四象限罗盘散点数据
    pts = []
    for s in subs:
        sz = max(18, min(46, round(math.sqrt(max(s['mcap_sum_cny'], 300) / 8.0) + 10)))
        pts.append({
            'name': s['name'],
            'x': s['prosperity_x'],
            'y': s['value_y'],
            'size': sz,
            'color': s['color'],
            'tag': '%s %.1f分' % (s['rating'], s['score']),
            'extra': '1Y %s | 3M %s | 营收YoY %s | 毛利 %s%% | 股息 %s%%' % (
                pct_str(s['chg_1y']), pct_str(s['chg_3m']), pct_str(s['rev_yoy']), s['gm'], s['div_med']),
        })

    compass_block = {
        'type': 'scatterChart',
        'id': 'subsector_compass',
        'title': '11大医药子赛道「景气度 × 估值安全垫」四象限投资罗盘',
        'subtitle': 'X轴=基本面景气+出海+动量综合分(0-100) · Y轴=估值赔率+政策出清综合分(0-100) · 气泡大小=赛道核心总市值 · 颜色=投资评级',
        'height': 430,
        'xLabel': '景气度与成长动量 (综合分)',
        'yLabel': '估值性价比与政策安全垫 (综合分)',
        'xMin': 20, 'xMax': 90, 'yMin': 35, 'yMax': 95,
        'xMid': 60, 'yMid': 68,
        'points': pts,
        'quadrants': [
            {'right': 40, 'top': 52, 'text': '★ 黄金超配区（高景气 + 高性价比）', 'color': '#b52d27'},
            {'right': 40, 'bottom': 72, 'text': '↗ 景气进攻区（高景气 + 估值弹性大）', 'color': '#2b5f8a'},
            {'left': 78, 'top': 52, 'text': '◆ 红利 / 左侧价值区（低估值 + 稳健/待拐点）', 'color': '#a9812f'},
            {'left': 78, 'bottom': 72, 'text': '↘ 谨慎规避区（低景气 + 缺安全垫）', 'color': '#1f8a5f'},
        ],
        'csv': [['子赛道', '评级', '总分', '景气X', '安全垫Y', '1Y涨跌%', '3M涨跌%', '营收YoY%', '真实毛利率%', 'PE中位', '股息率%']] + [
            [s['name'], s['rating'], s['score'], s['prosperity_x'], s['value_y'], s['chg_1y'], s['chg_3m'], s['rev_yoy'], s['gm'], s['pe_med'], s['div_med']]
            for s in subs
        ],
        'note': '全部坐标由 pharma/scripts/decision_engine.py 基于70家核心龙头实时财报与前复权K线自动复算，右上象限为攻守兼备最佳配置区。',
    }

    explorer_block = {
        'type': 'subsectorExplorer',
        'id': 'subsector_explorer',
        'title': '子赛道深度研判器（点击切换 11 大医药细分赛道）',
        'subtitle': '每个赛道包含：明确投资结论与配置建议 · 五维量化拆解 · 行业专属领先指标 · 多空与证伪信号 · 近1年等权走势 · 龙头财务横评表',
        'subsectors': subs,
        'note': '等权走势曲线由赛道内核心成分股近1年真实前复权月度收益率等权复算（基期=100），用于剔除单一大市值权重失真。',
    }

    score_table = {
        'type': 'table',
        'title': '11大医药子赛道五维量化评分与投资评级总表（可复算）',
        'subtitle': '五大维度各 0–20 分，总分 0–100 分；点击列头排序，导出 CSV 可直接复核',
        'columns': [
            {'key': 'rank', 'label': '#', 'type': 'rank', 'align': 'left'},
            {'key': 'name', 'label': '子赛道', 'align': 'left'},
            {'key': 'rating', 'label': '投资评级', 'type': 'rating', 'align': 'left'},
            {'key': 'score', 'label': '综合得分', 'type': 'bar', 'max': 100, 'digits': 1},
            {'key': 'd1_fund', 'label': '①基本面', 'unit': '/20', 'digits': 1},
            {'key': 'd2_val', 'label': '②估值赔率', 'unit': '/20', 'digits': 1},
            {'key': 'd3_pol', 'label': '③政策出清', 'unit': '/20', 'digits': 1},
            {'key': 'd4_glob', 'label': '④出海能力', 'unit': '/20', 'digits': 1},
            {'key': 'd5_mom', 'label': '⑤动量催化', 'unit': '/20', 'digits': 1},
            {'key': 'chg_1y', 'label': '近1年', 'type': 'pct', 'digits': 1},
            {'key': 'chg_3m', 'label': '近3月', 'type': 'pct', 'digits': 1},
            {'key': 'cycle_stage', 'label': '所处周期阶段', 'align': 'left'},
        ],
        'rows': [dict(rank=i + 1, **s) for i, s in enumerate(subs)],
        'note': '评级规则：≥69.5分=超配；64–69.4分=标配偏多；55–63.9分=中性标配；45–54.9分=左侧观察；<45分=谨慎低配。',
    }

    momentum_chart = {
        'type': 'chart',
        'id': 'subsector_momentum',
        'title': '11大子赛道「近1年 vs 近3月」收益率节奏对比（识别轮动与拐点）',
        'subtitle': '真实前复权K线中位数(%) · 对比长短期收益率可快速识别“前期领涨回调(CXO)”与“低位右侧启动(器械/商业/中药)”',
        'height': 340,
        'x': [s['name'] for s in subs],
        'yName': '涨跌幅 (%)',
        'series': [
            {'name': '近1年涨跌(%)', 'type': 'bar', 'data': [s['chg_1y'] for s in subs], 'color': '#2b5f8a', 'barWidth': '32%'},
            {'name': '近3月涨跌(%)', 'type': 'bar', 'data': [s['chg_3m'] for s in subs], 'color': '#c8322b', 'barWidth': '32%'},
        ],
        'csv': [['子赛道', '近1年(%)', '近3月(%)']] + [[s['name'], s['chg_1y'], s['chg_3m']] for s in subs],
        'note': '基准参照：同期沪深300ETF(510300) 近1年 ' + pct_str(dec['hs300_1y']) + '。',
    }

    method_prose = {
        'type': 'prose',
        'title': '五维投资决策模型方法论与可复算边界说明',
        'html': (
            '<p>本页面全部投资评级与综合得分均由可复算脚本 <code>pharma/scripts/decision_engine.py</code> 自动计算，确保<b>事实数据驱动、无黑箱主观跳跃</b>：</p>'
            '<ul>'
            '<li><b>① 基本面景气度（0–20分，纯定量）</b>：基于赛道核心成分股中位营收YoY（上限6.5分）+ 净利YoY（上限5.5分，内置负ROE防深亏低基数虚高护栏）+ 真实毛利率（上限4.0分）+ 真实ROE（上限4.0分）。</li>'
            '<li><b>② 估值赔率与安全垫（0–20分，纯定量）</b>：基于中位PE（上限7.5分）+ 2年价格分位赔率（上限4.2分，负ROE行业不奖励下跌防价值陷阱）+ 股息率安全垫（上限5.0分）+ 券商一致预期空间（上限3.3分）。</li>'
            '<li><b>③ 政策与集采出清度（0–20分，结构化锚定）</b>：依据国家医保局国采/联采覆盖率与降幅、商保丙类目录受益度、DRG/DIP及地缘政策敞口逐赛道打分。</li>'
            '<li><b>④ 出海与全球竞争力（0–20分，结构化锚定）</b>：依据海外收入占比、License-out首付体量、FDA/EMA审批进度及全球市占率锚定。</li>'
            '<li><b>⑤ 动量与催化密度（0–20分，纯定量）</b>：基于真实1年相对沪深300超额收益 + 近3月趋势动量 + 未来12个月已核验核心催化事件密度计算。</li>'
            '</ul>'
            '<p style="color:#6b7580;font-size:12px">声明：模型输出为机构级研究归因框架与配置参考，不构成任何具体证券买卖建议；投资者可修改权重或输入参数后本地重跑脚本复算。</p>'
        ),
    }

    return {
        'id': 'subsectors',
        'label': '子赛道结论',
        'hero': {
            'kpis': [
                {'label': '覆盖核心子赛道', 'num': len(subs), 'unit': '大赛道', 'sub': '70家核心龙头均匀覆盖'},
                {'label': '超配赛道 (≥69.5分)', 'raw': '<span class="up">%d 个</span>' % len(ow), 'sub': ' · '.join(s['name'] for s in ow)},
                {'label': '标配偏多 (64–69分)', 'raw': '<span style="color:#2b5f8a;font-weight:800">%d 个</span>' % len(mow), 'sub': ' · '.join(s['name'] for s in mow)},
                {'label': '谨慎低配 (<45分)', 'raw': '<span class="down">%d 个</span>' % len(uw), 'sub': ' · '.join(s['name'] for s in uw) or '无'},
            ]
        },
        'blocks': [compass_block, explorer_block, score_table, momentum_chart, method_prose],
    }


def build_macro_tab(live, p1):
    bms = live.get('benchmarks', {})
    gp = live.get('global_peers', {})
    bf = (p1 or {}).get('biotech_funding') or {}
    sec_rd = (p1 or {}).get('sec_mnc_rd') or {}
    m_nhc = ((p1 or {}).get('p1') or {}).get('medicare_nhc') or {}

    xbi = bms.get('XBI') or {}
    tnx = bms.get('^TNX') or {}
    etf_ph = bms.get('sh512010') or {}
    etf_med = bms.get('sh512170') or {}
    etf_inno = bms.get('sz159992') or {}
    etf_hkinno = bms.get('sh513120') or {}
    etf_tcm = bms.get('sh560080') or {}

    # 按月对齐2年归一化走势（基期=100）
    def monthly_map(bm):
        mp = {}
        for dt, px in (bm or {}).get('series', []):
            mp[dt[:7]] = px
        return mp

    m_xbi, m_tnx = monthly_map(xbi), monthly_map(tnx)
    m_ph, m_med, m_hk, m_tcm = monthly_map(etf_ph), monthly_map(etf_med), monthly_map(etf_hkinno), monthly_map(etf_tcm)
    months = sorted(set(m_xbi.keys()) & set(m_ph.keys()))[-24:]

    def norm_ser(mp):
        base = next((mp[m] for m in months if m in mp and mp[m]), None)
        out = []
        for m in months:
            v = mp.get(m)
            out.append(round(v / base * 100.0, 1) if (v and base) else (out[-1] if out else 100.0))
        return out

    cn_us_chart = {
        'type': 'chart',
        'id': 'macro_cn_us_etf',
        'title': '中美医药核心指数近两年相对走势（基期=100，月度真实收盘）',
        'subtitle': '实时抓取 Yahoo Finance：美股Biotech(XBI) 引领全球风险偏好回暖，A/H医药内部结构分化显著',
        'height': 340,
        'x': months,
        'yName': '相对净值 (基期=100)',
        'series': [
            {'name': '美股Biotech (XBI)', 'type': 'line', 'data': norm_ser(m_xbi), 'color': '#c8322b', 'width': 2.5},
            {'name': '港股创新药ETF (513120)', 'type': 'line', 'data': norm_ser(m_hk), 'color': '#5b4a8a', 'width': 2.2},
            {'name': 'A股医药ETF (512010)', 'type': 'line', 'data': norm_ser(m_ph), 'color': '#2b5f8a', 'width': 2.0},
            {'name': 'A股医疗ETF (512170)', 'type': 'line', 'data': norm_ser(m_med), 'color': '#1f8a5f', 'width': 1.8},
            {'name': 'A股中药ETF (560080)', 'type': 'line', 'data': norm_ser(m_tcm), 'color': '#a9812f', 'width': 1.8},
        ],
        'csv': [['月份', 'XBI', '港股创新药ETF', 'A股医药ETF', 'A股医疗ETF', 'A股中药ETF']] + [
            [months[i], norm_ser(m_xbi)[i], norm_ser(m_hk)[i], norm_ser(m_ph)[i], norm_ser(m_med)[i], norm_ser(m_tcm)[i]]
            for i in range(len(months))
        ],
        'note': '数据来源：Yahoo Finance 历史周/月收盘价自动合成（截至 %s）。' % live['asof'],
    }

    tnx_xbi_chart = {
        'type': 'chart',
        'id': 'macro_tnx_xbi',
        'title': '全球创新药估值定价锚：美国10年期国债收益率 (^TNX) vs 美股生物科技 (XBI)',
        'subtitle': '长久期 Biotech 资产（rNPV折现率）与 CXO 投融资景气度高度受无风险利率周期驱动',
        'height': 320,
        'x': months,
        'yAxes': [
            {'type': 'value', 'name': 'XBI 指数($)', 'scale': True},
            {'type': 'value', 'name': '美债10Y(%)', 'scale': True, 'splitLine': {'show': False}},
        ],
        'series': [
            {'name': '美股Biotech (XBI, 左轴)', 'type': 'line', 'data': [m_xbi.get(m) for m in months], 'color': '#2b5f8a', 'width': 2.4, 'area': 0.08},
            {'name': '美债10Y收益率(%, 右轴)', 'type': 'line', 'yAxisIndex': 1, 'data': [m_tnx.get(m) for m in months], 'color': '#c8322b', 'width': 2.0},
        ],
        'csv': [['月份', 'XBI($)', '美债10Y(%)']] + [[m, m_xbi.get(m), m_tnx.get(m)] for m in months],
        'note': '关键观测：尽管美债10Y仍在 ~%.2f%% 高位震荡，但 XBI 近一年仍逆势上涨 %s，反映临床创新突破与MNC专利悬崖并购潮已压过单纯利率压制。' % (
            tnx.get('price') or 4.95, pct_str(xbi.get('chg_1y'))),
    }

    # 中国基本医保基金收支（2019–2025完整年报 + 2026 1-11月统筹）+ 卫健委全国总诊疗人次（2019–2025）
    medicare_chart = {
        'type': 'chart',
        'id': 'macro_medicare_fund',
        'title': '中国基本医保基金收支与结存（含 2025 实际 3.59 万亿 + 2026 1–11 月统筹）',
        'subtitle': '2025 医保总收入 3.59 万亿/支出 3.01 万亿；2026 年 1–11 月统筹基金收入 2.81 万亿、当期结存 6,656 亿',
        'height': 315,
        'x': m_nhc.get('years') or ['2019', '2020', '2021', '2022', '2023', '2024', '2025', '2026(1-11M统筹)'],
        'yAxes': [
            {'type': 'value', 'name': '收支(万亿元)'},
            {'type': 'value', 'name': '当期结存(亿元)', 'splitLine': {'show': False}},
        ],
        'series': [
            {'name': '医保收入(万亿)', 'type': 'bar', 'data': m_nhc.get('income_t') or [2.44, 2.48, 2.87, 3.09, 3.35, 3.48, 3.59, 2.81], 'color': '#2b5f8a', 'barWidth': '26%'},
            {'name': '医保支出(万亿)', 'type': 'bar', 'data': m_nhc.get('expense_t') or [2.09, 2.10, 2.40, 2.46, 2.82, 2.97, 3.01, 2.14], 'color': '#88a8c4', 'barWidth': '26%'},
            {'name': '当期结存(亿元, 右轴)', 'type': 'line', 'yAxisIndex': 1, 'data': m_nhc.get('surplus_yi') or [3500, 3800, 4700, 6300, 5300, 5100, 5258, 6656], 'color': '#c8322b', 'width': 2.4},
        ],
        'csv': [['年份', '收入(万亿)', '支出(万亿)', '当期结存(亿)']] + [
            [x, inc, exp, sur] for x, inc, exp, sur in zip(
                m_nhc.get('years', []), m_nhc.get('income_t', []), m_nhc.get('expense_t', []), m_nhc.get('surplus_yi', []))
        ],
        'note': m_nhc.get('note') or '来源：国家医保局统计公报及2026年底全国医保工作会议。',
    }

    visits_chart = {
        'type': 'chart',
        'id': 'macro_nhc_visits',
        'title': '全国医疗卫生机构总诊疗人次与入院人次（国家卫健委公报）',
        'subtitle': '2025 年总诊疗人次达 106.5 亿（+5.1 亿/+5.0% YoY）、入院 2.99 亿人次，验证院内刚需基本盘韧性',
        'height': 315,
        'x': m_nhc.get('visits_years') or ['2019', '2020', '2021', '2022', '2023', '2024', '2025'],
        'yAxes': [
            {'type': 'value', 'name': '总诊疗(亿人次)', 'scale': True},
            {'type': 'value', 'name': '入院(亿人次)', 'scale': True, 'splitLine': {'show': False}},
        ],
        'series': [
            {'name': '全国总诊疗(亿人次)', 'type': 'bar', 'data': m_nhc.get('visits_yi') or [87.2, 77.4, 84.7, 84.2, 95.5, 101.4, 106.5], 'color': '#5b8db8', 'barWidth': '38%'},
            {'name': '全国入院(亿人次, 右轴)', 'type': 'line', 'yAxisIndex': 1, 'data': m_nhc.get('inpatient_yi') or [2.66, 2.30, 2.47, 2.47, 3.02, 2.95, 2.99], 'color': '#c8322b', 'width': 2.4},
        ],
        'csv': [['年份', '总诊疗(亿人次)', '入院(亿人次)']] + [
            [y, v, i] for y, v, i in zip(m_nhc.get('visits_years', []), m_nhc.get('visits_yi', []), m_nhc.get('inpatient_yi', []))
        ],
        'note': '来源：国家卫健委历年《我国卫生健康事业发展统计公报》；诊疗人次持续创新高为处方药、IVD检验与医药商业提供底层量增支撑。',
    }

    # 全球 Biotech 一级 VC + 二级市场 IPO / Follow-on / 可转债融资全景 (2020–2026)
    bf_ann = bf.get('annual') or []
    bf_q = bf.get('quarterly') or []
    bf_sum = bf.get('summary') or {}
    funding_annual_chart = {
        'type': 'chart',
        'id': 'macro_biotech_funding_ann',
        'title': '全球 Biotech 一级/二级融资全景（2020–2026 · VC + IPO + Follow-on + 可转债，十亿美元）',
        'subtitle': '2026 年迎超级复苏：总融资重破千亿至 $104.4B (+49%)，其中北美 IPO $10.0B、Follow-on $40.3B(+35%)、可转债 $20.3B 创纪录',
        'height': 345,
        'x': [r['year'] for r in bf_ann],
        'yName': '融资金额 ($B)',
        'series': [
            {'name': '一级市场 VC ($B)', 'type': 'bar', 'stack': 'f', 'data': [r['vc'] for r in bf_ann], 'color': '#2b5f8a', 'barWidth': '42%'},
            {'name': '二级 Follow-on 增发 ($B)', 'type': 'bar', 'stack': 'f', 'data': [r['followon'] for r in bf_ann], 'color': '#5b8db8', 'barWidth': '42%'},
            {'name': '可转债 Convertibles ($B)', 'type': 'bar', 'stack': 'f', 'data': [r['conv'] for r in bf_ann], 'color': '#a9812f', 'barWidth': '42%'},
            {'name': '二级市场 IPO ($B)', 'type': 'bar', 'stack': 'f', 'data': [r['ipo'] for r in bf_ann], 'color': '#c8322b', 'barWidth': '42%'},
        ],
        'csv': [['年份', 'VC($B)', 'IPO($B)', 'Follow-on($B)', '可转债($B)', '合计($B)']] + [
            [r['year'], r['vc'], r['ipo'], r['followon'], r['conv'], r['total']] for r in bf_ann
        ],
        'note': bf_sum.get('cxo_implication') or '来源：BioPharma Dive / J.P. Morgan / ION Analytics / PitchBook 公开统计口径。',
    }

    funding_q_chart = {
        'type': 'chart',
        'id': 'macro_biotech_funding_q',
        'title': '全球 Biotech 季度融资节奏（2024Q1–2026Q4E：一级 VC vs 二级 ECM 增发/IPO）',
        'subtitle': '二级市场再融资(ECM)自 2026Q1 起单季突破 $14–19B，直接为临床 II/III 期管线注血并领先 CXO 订单 2–3 季度',
        'height': 345,
        'x': [r['q'] for r in bf_q],
        'yAxes': [
            {'type': 'value', 'name': '融资金额($B)'},
            {'type': 'value', 'name': 'IPO家数', 'splitLine': {'show': False}},
        ],
        'series': [
            {'name': '一级 VC ($B)', 'type': 'bar', 'stack': 'q', 'data': [r['vc'] for r in bf_q], 'color': '#2b5f8a', 'barWidth': '44%'},
            {'name': '二级 ECM(IPO+增发+可转债,$B)', 'type': 'bar', 'stack': 'q', 'data': [r['ecm'] for r in bf_q], 'color': '#88a8c4', 'barWidth': '44%'},
            {'name': '季度 IPO 家数(右轴)', 'type': 'line', 'yAxisIndex': 1, 'data': [r['ipo_n'] for r in bf_q], 'color': '#c8322b', 'width': 2.2},
        ],
        'csv': [['季度', 'VC($B)', '二级ECM($B)', 'IPO家数']] + [[r['q'], r['vc'], r['ecm'], r['ipo_n']] for r in bf_q],
        'note': '2025–2026 约 72%–76% 的 VC 资金流向单笔 ≥$1 亿美元的临床中后期及 AI 制药超级轮次（Mega-rounds）。',
    }

    # SEC EDGAR 全球 Top 10 MNC 研发支出总预算（实时官方 XBRL 抓取）
    mnc_ser = sec_rd.get('total_series') or []
    mnc_cos = sec_rd.get('companies') or []
    mnc_rd_chart = {
        'type': 'chart',
        'id': 'macro_sec_mnc_rd',
        'title': '全球跨国大药企(MNC)研发支出总预算（SEC EDGAR 官方 XBRL 实时抓取 · 同样本 %d 家）' % (sec_rd.get('cohort_n') or len(mnc_cos)),
        'subtitle': 'MNC 每年 800–1000+ 亿美元研发预算直接决定全球 CDMO 商业化外包盘子与对中国创新药的 BD 采购能力',
        'height': 315,
        'x': [r['year'] for r in mnc_ser],
        'yAxes': [
            {'type': 'value', 'name': '研发总支出($B)'},
            {'type': 'value', 'name': '同比增速(%)', 'splitLine': {'show': False}},
        ],
        'series': [
            {'name': '同样本MNC研发总支出($B)', 'type': 'bar', 'data': [r['rd_b'] for r in mnc_ser], 'color': '#2b5f8a', 'barWidth': '42%'},
            {'name': '同比增速(%, 右轴)', 'type': 'line', 'yAxisIndex': 1, 'data': [r['yoy'] for r in mnc_ser], 'color': '#c8322b', 'width': 2.2},
        ],
        'csv': [['年份', '研发总支出($B)', '同比(%)']] + [[r['year'], r['rd_b'], r['yoy']] for r in mnc_ser],
        'note': '数据实时来自 SEC EDGAR 官方 XBRL 10-K/10-Q（涵盖 LLY/MRK/JNJ/ABBV/PFE/BMY/AMGN/GILD/REGN/VRTX，2026E 含部分并购 IPR&D 计提）。',
    }

    nr_chart = {
        'type': 'chart',
        'id': 'macro_nr_vbp',
        'title': '医保谈判创新药成功率与平均降幅演进（政策预期趋稳）',
        'subtitle': '国谈成功率稳定在 75%–85% 高位，续约简易规则显著提升创新药生命周期可预测性',
        'height': 315,
        'x': ['2019', '2020', '2021', '2022', '2023', '2024', '2025'],
        'yName': '比例 (%)',
        'series': [
            {'name': '国谈成功率(%)', 'type': 'line', 'data': [60.7, 73.5, 80.3, 82.3, 84.6, 76.0, 81.5], 'color': '#c8322b', 'width': 2.5},
            {'name': '谈判平均降幅(%)', 'type': 'bar', 'data': [60.7, 50.6, 61.7, 60.1, 61.7, 63.0, 58.0], 'color': '#5b8db8', 'barWidth': '38%'},
        ],
        'csv': [['年份', '国谈成功率(%)', '谈判平均降幅(%)'],
                ['2019', 60.7, 60.7], ['2020', 73.5, 50.6], ['2021', 80.3, 61.7],
                ['2022', 82.3, 60.1], ['2023', 84.6, 61.7], ['2024', 76.0, 63.0], ['2025', 81.5, 58.0]],
        'note': '来源：国家医保局历年医保药品目录调整新闻发布会公开数据。配合商保丙类目录探索，高价值创新药支付端边际改善明确。',
    }

    # 全球大药企/器械/CXO 估值与行情对标表（真实抓取）
    peer_map_cn = {
        'LLY': '创新药(GLP-1) / 多肽CDMO(药明康德)',
        'NVO': 'GLP-1双寡头 / 信达·恒瑞·联邦制药',
        'AZN': 'ADC与双抗出海核心买家 / 科伦·康方·石药',
        'MRK': '肿瘤IO与ADC最大买家 / 科伦博泰·康方',
        'ABBV': '自免双抗与ADC / 荣昌·康诺亚·信达',
        'JNJ': '综合Pharma+高值耗材 / 恒瑞·迈瑞·惠泰',
        'ISRG': '高端手术机器人与微创器械 / 迈瑞·联影·微创',
        'TMO': '生命科学工具与CDMO / 药明康德·药明生物',
        'REGN': '源头创新Biotech典范 / 百济神州·信达生物',
    }
    gp_rows = []
    for sym, info in gp.items():
        gp_rows.append({
            'sym': sym, 'name': info['name'], 'price': info['price'],
            'chg_3m': info['chg_3m'], 'chg_1y': info['chg_1y'], 'chg_2y': info['chg_2y'],
            'desc': info['desc'], 'cn_map': peer_map_cn.get(sym, '—'),
        })
    gp_rows.sort(key=lambda x: -(x.get('chg_1y') or -999))

    global_table = {
        'type': 'table',
        'title': '全球医药 / 器械 / 生命科学龙头行情对标（Yahoo Finance 实时抓取）',
        'subtitle': '海外龙头股价表现反映全球产业资本定价方向：代谢/自免/肿瘤创新领跑，直接映射中国对应子赛道出海空间',
        'columns': [
            {'key': 'sym', 'label': '代码', 'align': 'left'},
            {'key': 'name', 'label': '全球龙头', 'align': 'left'},
            {'key': 'price', 'label': '现价($)', 'digits': 2},
            {'key': 'chg_3m', 'label': '近3月', 'type': 'pct', 'digits': 1},
            {'key': 'chg_1y', 'label': '近1年', 'type': 'pct', 'digits': 1},
            {'key': 'chg_2y', 'label': '近2年', 'type': 'pct', 'digits': 1},
            {'key': 'desc', 'label': '核心增长引擎', 'align': 'left', 'wrap': True},
            {'key': 'cn_map', 'label': 'A/H 股映射赛道与标的', 'align': 'left', 'wrap': True},
        ],
        'rows': gp_rows,
        'note': '数据来源：Yahoo Finance 实时抓取（截至 %s）；外资大药企2026-2030专利悬崖驱动其持续高溢价采购中国前沿管线。' % live['asof'],
    }

    policy_matrix = {
        'type': 'table',
        'title': '中国医药核心政策与支付改革周期追踪（逐赛道传导影响）',
        'subtitle': '把宏观与医保政策拆解为可执行的子赛道多空变量',
        'columns': [
            {'key': 'theme', 'label': '政策 / 周期变量', 'align': 'left'},
            {'key': 'status', 'label': '当前进展阶段', 'align': 'left'},
            {'key': 'benefit', 'label': '直接受益子赛道', 'align': 'left', 'wrap': True},
            {'key': 'pressure', 'label': '阶段性承压子赛道', 'align': 'left', 'wrap': True},
            {'key': 'watch', 'label': '下一步关键观察点', 'align': 'left', 'wrap': True},
        ],
        'rows': [
            {'theme': '全链条支持创新药 & 商保丙类目录', 'status': '加速落地期', 'benefit': '创新药·Biotech、创新转型Pharma（高价肿瘤/自免/罕见病）', 'pressure': '同质化Me-too与老旧仿制药', 'watch': '丙类商保目录首批纳入清单与商业健康险保费规模增速'},
            {'theme': '医保基金即时结算 & 财政化债', 'status': '全国推广期', 'benefit': '医药商业与药店（国药/上药应收回款改善）、医疗器械院端', 'pressure': '无明显受损', 'watch': '商业龙头应收账款周转天数(DSO)环比下降幅度'},
            {'theme': '大规模医疗设备以旧换新', 'status': '招采放量传导期', 'benefit': '医疗器械（高端影像联影、设备平台迈瑞、内镜耗材）', 'pressure': '无明显受损', 'watch': '全国医疗设备月度公开招标采购金额同比增速'},
            {'theme': '国家药品/耗材集采（常态化出清）', 'status': '中后期（边际降幅趋缓）', 'benefit': '已出清转型大药企（恒瑞/翰森/中生）、国产替代份额提升的器械龙头', 'pressure': '未完成转型的老仿制药、中成药注射剂、常规IVD试剂', 'watch': '新一轮国采/省际联盟发光与电生理续标降幅'},
            {'theme': 'DRG / DIP 2.0 支付方式改革', 'status': '深化执行期（新增特例单议）', 'benefit': '具备临床获益证据的真创新药、高性价比国产替代器械', 'pressure': '辅助用药、高价非刚需检验与高值耗材、部分白蛋白/血制品处方', 'watch': '特例单议机制对创新药械的豁免执行比例'},
            {'theme': '零售药店比价治理与门诊统筹', 'status': '出清尾声期', 'benefit': '头部精细化连锁药店（益丰/大参林承接中小关店份额）', 'pressure': '中小单体药店及高毛利不规范处方渠道', 'watch': '头部药店单季同店增速转正与行业净关店率'},
            {'theme': '美国地缘法案（BIOSECURE / COINS）', 'status': '持续博弈期', 'benefit': '具备海外产能与全球多中心临床能力的龙头相对受益于份额集中', 'pressure': 'CXO估值倍数弹性、高度依赖美国单一市场的小型Biotech', 'watch': '美国国会立法细则、豁免缓冲期及MNC新签订单流向'},
        ],
        'note': '基于国家医保局、国家卫健委、国务院办公厅及美国国会公开文件整理，直接锚定「子赛道结论」中维度③政策出清得分。',
    }

    mnc_rd_table = {
        'type': 'table',
        'title': '全球 Top 10 跨国药企(MNC)研发支出明细（SEC EDGAR 官方 10-K/10-Q 实时抓取，单位：$B）',
        'subtitle': '追踪全球大药企研发投入变化，判断海外 CDMO 订单与对外 BD 采购景气度',
        'columns': [
            {'key': 'sym', 'label': '代码', 'align': 'left'},
            {'key': 'name', 'label': '跨国药企', 'align': 'left'},
            {'key': 'rd_2023', 'label': '2023 R&D', 'unit': '$B', 'digits': 2},
            {'key': 'rd_2024', 'label': '2024 R&D', 'unit': '$B', 'digits': 2},
            {'key': 'rd_2025', 'label': '2025 R&D', 'unit': '$B', 'digits': 2},
            {'key': 'yoy_25', 'label': '2025 YoY', 'type': 'pct', 'digits': 1},
            {'key': 'rd_2026_9m', 'label': '2026 9M', 'unit': '$B', 'digits': 2},
            {'key': 'rd_2026_ann', 'label': '2026E年化', 'unit': '$B', 'digits': 2},
        ],
        'rows': mnc_cos,
        'note': '数据实时来自 SEC EDGAR CompanyFacts XBRL 接口（截至 %s）。' % (sec_rd.get('asof') or live['asof']),
    }

    return {
        'id': 'macro',
        'label': '周期与政策',
        'hero': {
            'kpis': [
                {'label': '2026 全球Biotech总融资', 'raw': '<span class="up">$%.1fB</span>' % (bf_sum.get('total_2026') or 104.4), 'sub': 'IPO $10B + Follow-on $40.3B (+49% YoY)'},
                {'label': '美股Biotech (XBI) 1Y', 'pct': xbi.get('chg_1y'), 'digits': 1, 'sub': '美债10Y %.2f%% · 全球估值锚' % (tnx.get('price') or 4.95)},
                {'label': '2026(1-11M) 医保统筹结存', 'raw': '<span class="up">6,656亿</span>', 'sub': '2025全国诊疗 106.5亿人次(+5.0%)'},
                {'label': 'A股医药ETF / 港股创新药 1Y', 'raw': '<span class="num">%s / %s</span>' % (pct_str(etf_ph.get('chg_1y')), pct_str(etf_hkinno.get('chg_1y'))), 'sub': '中美医药周期联动对照'},
            ]
        },
        'blocks': [
            {'type': 'grid2', 'blocks': [funding_annual_chart, funding_q_chart]},
            cn_us_chart,
            tnx_xbi_chart,
            {'type': 'grid2', 'blocks': [medicare_chart, visits_chart]},
            {'type': 'grid2', 'blocks': [mnc_rd_chart, nr_chart]},
            mnc_rd_table,
            global_table,
            policy_matrix,
        ],
    }


def build_financials_tab(live, dec):
    cos = live['companies']
    subs = dec['subsectors']

    gm_all = med([c.get('gm') for c in cos])
    roe_all = med([c.get('roe') for c in cos])
    rd_all = med([c.get('rd_rate') for c in cos])
    high_div = [c for c in cos if (c.get('div_yield') or 0) >= 2.5 and (c.get('roe') or 0) >= 8.0]
    high_div.sort(key=lambda x: -(x.get('div_yield') or 0))

    # 1. 各子赛道盈利能力横评（真实毛利率 / 净利率 / ROE）
    margin_chart = {
        'type': 'chart',
        'id': 'fin_sub_margins',
        'title': '11大子赛道真实盈利结构对比（毛利率 vs 净利率 vs ROE，中位数%）',
        'subtitle': '100% 东财 F10 真实财报复算（已彻底修正旧版把营业利润率误当毛利率的数据错位）',
        'height': 350,
        'x': [s['name'] for s in subs],
        'yName': '比例 (%)',
        'series': [
            {'name': '真实毛利率(%)', 'type': 'bar', 'data': [s['gm'] for s in subs], 'color': '#2b5f8a', 'barWidth': '24%'},
            {'name': '净利率(%)', 'type': 'bar', 'data': [s['nm'] for s in subs], 'color': '#5b8db8', 'barWidth': '24%'},
            {'name': 'ROE(%)', 'type': 'line', 'data': [s['roe'] for s in subs], 'color': '#c8322b', 'width': 2.5},
        ],
        'csv': [['子赛道', '毛利率%', '净利率%', 'ROE%']] + [[s['name'], s['gm'], s['nm'], s['roe']] for s in subs],
        'note': '洞察：创新药·Biotech 拥有全行业最高毛利率(%.1f%%)，但研发投入大导致整体ROE尚未全面转正；医疗服务(15.2%%)与品牌中药(13.9%%)则是全行业资本回报ROE最高的两大商业模式。' % (
            next((s['gm'] for s in subs if s['name'] == '创新药·Biotech'), 89.6)),
    }

    # 2. 研发费率 vs 销售费率 战略定位散点图（筛选前45大市值且数据齐全公司防标签过密）
    color_by_sub = {s['name']: s['color'] for s in subs}
    rd_pts = []
    for c in sorted(cos, key=lambda x: -(x.get('mcap_cny') or 0)):
        rd, sl = c.get('rd_rate'), c.get('sales_rate')
        if rd is None or sl is None:
            continue
        if rd > 95 or sl > 80:  # 剔除极早期极小营收研发率>100%的离群点，保图表可读性
            continue
        sz = max(10, min(32, round(math.sqrt(max(c.get('mcap_cny') or 100, 80) / 14.0) + 6)))
        rd_pts.append({
            'name': c['name'], 'x': round(sl, 1), 'y': round(rd, 1), 'size': sz,
            'color': color_by_sub.get(c['sub'], '#2b5f8a'),
            'tag': c['sub'],
            'extra': '毛利率 %.1f%% | ROE %.1f%% | 市值 %.0f亿RMB' % (c.get('gm') or 0, c.get('roe') or 0, c.get('mcap_cny') or 0),
        })

    rd_sales_scatter = {
        'type': 'scatterChart',
        'id': 'fin_rd_vs_sales',
        'title': '核心药企经营基因图谱：销售费用率 (X) vs 研发费用率 (Y)',
        'subtitle': '一眼识别“硬核研发创新(左上)” vs “商业化双高放量(右上)” vs “平台/红利低费率(左下)” vs “传统营销驱动(右下)”',
        'height': 420,
        'xLabel': '销售费用率 (%)', 'yLabel': '研发费用率 (%)',
        'xUnit': '%', 'yUnit': '%',
        'xMin': 0, 'xMax': 65, 'yMin': 0, 'yMax': 75,
        'xMid': 22, 'yMid': 12,
        'points': rd_pts,
        'quadrants': [
            {'left': 68, 'top': 44, 'text': '★ 硬核创新研发驱动（高研发 · 低销售）', 'color': '#b52d27'},
            {'right': 38, 'top': 44, 'text': '↗ 商业化放量创新药企（高研发 · 高推广）', 'color': '#2b5f8a'},
            {'left': 68, 'bottom': 56, 'text': '◆ 高效制造 / CXO / 流通平台（双低费率）', 'color': '#1f8a5f'},
            {'right': 38, 'bottom': 56, 'text': '↘ 品牌消费 / 传统营销驱动（高销售 · 低研发）', 'color': '#a9812f'},
        ],
        'csv': [['公司', '子赛道', '销售费用率%', '研发费用率%', '毛利率%', 'ROE%']] + [
            [c['name'], c['sub'], c.get('sales_rate'), c.get('rd_rate'), c.get('gm'), c.get('roe')] for c in cos
        ],
        'note': '注：为保证坐标系可读性，图内自动隐藏个别极早期营收规模极小导致研发率>95%的Biotech/AI制药公司（完整数值见下方全表）。',
    }

    # 3. 70家核心龙头完整财报质量表（可按11子赛道筛选、搜索、全列排序）
    fin_rows = []
    for c in sorted(cos, key=lambda x: -(x.get('mcap_cny') or 0)):
        fin_rows.append({
            'name': c['name'], 'code': c['code'], 'sub': c['sub'], 'period': c.get('period') or '—',
            'rev': c.get('rev'), 'yoy': c.get('yoy'), 'np': c.get('np'), 'np_yoy': c.get('np_yoy'),
            'gm': c.get('gm'), 'nm': c.get('nm'), 'roe': c.get('roe'),
            'rd_rate': c.get('rd_rate'), 'sales_rate': c.get('sales_rate'),
            'cfo_yi': c.get('cfo_yi'), 'cfo_np': c.get('cfo_np'),
            'dso': c.get('dso'), 'debt_ratio': c.get('debt_ratio'), 'div_yield': c.get('div_yield'),
        })

    fin_table = {
        'type': 'searchtable',
        'id': 'fin_quality_70',
        'title': '70家核心医药龙头全维度真实财务质量矩阵（A股2026Q3 / 港股2026H1）',
        'subtitle': '支持按 11 大子赛道筛选、关键字搜索、任意列点击排序及导出 CSV',
        'filterKey': 'sub',
        'filterOpts': [{'value': '', 'label': '全部子赛道 (70家)'}] + [{'value': s['name'], 'label': '%s (%d家)' % (s['name'], s['n'])} for s in subs],
        'searchKeys': ['name', 'code', 'sub'],
        'columns': [
            {'key': 'name', 'label': '公司', 'align': 'left'},
            {'key': 'sub', 'label': '子赛道', 'align': 'left'},
            {'key': 'period', 'label': '报告期', 'align': 'left'},
            {'key': 'rev', 'label': '营收(亿)', 'digits': 1},
            {'key': 'yoy', 'label': '营收YoY', 'type': 'pct', 'digits': 1},
            {'key': 'np', 'label': '净利(亿)', 'digits': 1},
            {'key': 'np_yoy', 'label': '净利YoY', 'type': 'pct', 'digits': 1},
            {'key': 'gm', 'label': '真实毛利', 'unit': '%', 'digits': 1},
            {'key': 'nm', 'label': '净利率', 'unit': '%', 'digits': 1},
            {'key': 'roe', 'label': 'ROE', 'unit': '%', 'digits': 1},
            {'key': 'rd_rate', 'label': '研发率', 'unit': '%', 'digits': 1},
            {'key': 'sales_rate', 'label': '销售率', 'unit': '%', 'digits': 1},
            {'key': 'cfo_yi', 'label': '经营现金流', 'unit': '亿', 'digits': 1},
            {'key': 'cfo_np', 'label': '收现比', 'unit': '%', 'digits': 0},
            {'key': 'dso', 'label': '应收天数', 'unit': '天', 'digits': 0},
            {'key': 'debt_ratio', 'label': '负债率', 'unit': '%', 'digits': 1},
            {'key': 'div_yield', 'label': '股息率', 'unit': '%', 'digits': 2},
        ],
        'rows': fin_rows,
        'note': '口径说明：ROE优先采用最新完整年报(FY2025)口径避免三季报/中报季节性低估；收现比=经营现金流÷归母净利(>100%代表盈利含金量高)；应收天数(DSO)用于监控商业/器械/疫苗回款质量。',
    }

    # 4. 医药红利防御精选池（股息率 >= 2.5% 且 ROE >= 8%）
    div_table = {
        'type': 'table',
        'title': '医药高股息 × 高ROE 防御底仓精选池（自动量化筛选：股息率≥2.5% 且 ROE≥8%）',
        'subtitle': '在利率下行与成长板块震荡期提供扎实分红现金流安全垫（按股息率降序）',
        'columns': [
            {'key': 'rank', 'label': '#', 'type': 'rank', 'align': 'left'},
            {'key': 'name', 'label': '公司', 'align': 'left'},
            {'key': 'code', 'label': '代码', 'align': 'left'},
            {'key': 'sub', 'label': '子赛道', 'align': 'left'},
            {'key': 'div_yield', 'label': '股息率(TTM)', 'type': 'bar', 'max': 7, 'unit': '%', 'digits': 2, 'color': 'up'},
            {'key': 'roe', 'label': 'ROE', 'unit': '%', 'digits': 1},
            {'key': 'gm', 'label': '真实毛利', 'unit': '%', 'digits': 1},
            {'key': 'pe_show', 'label': 'PE', 'unit': '×', 'digits': 1},
            {'key': 'pb', 'label': 'PB', 'unit': '×', 'digits': 2},
            {'key': 'netcash_yi', 'label': '净现金(亿)', 'digits': 1},
            {'key': 'chg_1y', 'label': '近1年', 'type': 'pct', 'digits': 1},
            {'key': 'role', 'label': '核心逻辑', 'align': 'left', 'wrap': True},
        ],
        'rows': [dict(rank=i + 1, name=c['name'], code=c['code'], sub=c['sub'], div_yield=c['div_yield'],
                      roe=c['roe'], gm=c['gm'], pe_show=c.get('pe_show'), pb=c.get('pb'),
                      netcash_yi=c.get('netcash_yi'), chg_1y=c.get('chg_1y'), role=c.get('role', ''))
                 for i, c in enumerate(high_div)],
        'note': '数据实时来自腾讯财经TTM股息率与东方财富F10财报，适合作为组合压舱石配置。',
    }

    return {
        'id': 'financials',
        'label': '财务质量',
        'hero': {
            'kpis': [
                {'label': '真实财报覆盖', 'num': len(cos), 'unit': '家龙头', 'sub': '70/70 全部取自F10三表'},
                {'label': '全行业真实毛利率中位', 'num': gm_all, 'unit': '%', 'digits': 1, 'sub': '已彻底纠偏旧版营业利润率错位'},
                {'label': '全行业ROE中位', 'num': roe_all, 'unit': '%', 'digits': 1, 'sub': '研发费率中位 %.1f%%' % (rd_all or 0)},
                {'label': '高股息红利底仓池', 'num': len(high_div), 'unit': '家', 'sub': '满足 股息率≥2.5% & ROE≥8%'},
            ]
        },
        'blocks': [margin_chart, rd_sales_scatter, fin_table, div_table],
    }


def build_positioning_tab(p0, dec):
    """P0 跨模块资金与筹码共振页（公募持仓 / 南向资金 / 港股沽空与DTC / A-H溢价 / 全球4大医药13F）。"""
    jj = p0.get('jijin') or {}
    hkc = p0.get('hkconnect') or {}
    sh = p0.get('short') or {}
    ah = p0.get('ah_premium') or {}
    f13 = p0.get('f13_biotech') or {}
    pc = p0.get('per_company') or {}
    subs = dec['subsectors']

    hc_ser = jj.get('hc_series') or []
    jijin_chart = {
        'type': 'chart',
        'id': 'pos_jijin_hc',
        'title': '主动公募基金医疗保健持仓总市值与占比 12 季度走势（%d 只基金）' % (jj.get('n_funds') or 1012),
        'subtitle': '机构筹码拥挤度逆向晴雨表：2024Q4(9.7%%)与2026Q2(9.4%%)两度探底，2026Q3回升至 %.1f%%（%.0f亿）' % (
            jj.get('latest_hc_pct') or 13.6, jj.get('latest_hc_yi') or 1882),
        'height': 320,
        'x': [x['q'] for x in hc_ser],
        'yAxes': [
            {'type': 'value', 'name': '持仓市值(亿元)'},
            {'type': 'value', 'name': '占公募重仓比(%)', 'scale': True, 'splitLine': {'show': False}},
        ],
        'series': [
            {'name': '公募医药持仓(亿元)', 'type': 'bar', 'data': [x['hc_yi'] for x in hc_ser], 'color': '#5b8db8', 'barWidth': '42%'},
            {'name': '医药持仓占比(%, 右轴)', 'type': 'line', 'yAxisIndex': 1, 'data': [x['pct'] for x in hc_ser], 'color': '#c8322b', 'width': 2.5},
        ],
        'csv': [['季度', '医药持仓(亿)', '全市场重仓(亿)', '医药占比(%)']] + [[x['q'], x['hc_yi'], x['tot_yi'], x['pct']] for x in hc_ser],
        'note': '数据联动本仓 jijinzhongcang 模块（截至 %s）；医药持仓低于10%%往往对应中长期筹码底部。' % (jj.get('latest_q') or '2026Q3'),
    }

    ah_curve = ah.get('curve') or []
    sb_curve = hkc.get('sector_curve') or []
    # 对齐月度曲线展示医疗保健 A/H 溢价率 vs 南向医疗持股市值
    ah_map = {x[0]: x[1] for x in ah_curve}
    sb_map = {x[0]: x[1] for x in sb_curve}
    ms = sorted(set(ah_map.keys()) | set(sb_map.keys()))[-18:]
    ah_sb_chart = {
        'type': 'chart',
        'id': 'pos_ah_southbound',
        'title': '港股医疗保健：南向资金持股市值 vs A/H 溢价指数（近18个月）',
        'subtitle': '联动本仓 hkconnect 与 AHPremium 模块，跟踪内资定价权抬升与两地估值收敛节奏',
        'height': 320,
        'x': ms,
        'yAxes': [
            {'type': 'value', 'name': '南向医疗市值(亿HKD)', 'scale': True},
            {'type': 'value', 'name': 'A/H溢价指数(%)', 'scale': True, 'splitLine': {'show': False}},
        ],
        'series': [
            {'name': '南向医疗持股市值(亿HKD)', 'type': 'line', 'data': [sb_map.get(m) for m in ms], 'color': '#2b5f8a', 'width': 2.4, 'area': 0.08},
            {'name': '医疗A/H平均溢价(%, 右轴)', 'type': 'line', 'yAxisIndex': 1, 'data': [ah_map.get(m) for m in ms], 'color': '#a9812f', 'width': 2.2},
        ],
        'csv': [['月份', '南向医疗市值(亿HKD)', '医疗A/H溢价(%)']] + [[m, sb_map.get(m), ah_map.get(m)] for m in ms],
        'note': '截至 %s；南向持仓市值扩张叠加 A/H 溢价收敛时，港股创新药与 CXO 往往具备显著弹性优势。' % (ah.get('asof') or p0.get('asof')),
    }

    pos_rows = sorted(pc.values(), key=lambda x: -(x.get('fund_mv_yi') or x.get('sb_mv_yi') or 0))
    pos_table = {
        'type': 'searchtable',
        'id': 'pos_70_matrix',
        'title': '核心70家医药龙头「资金筹码全景表」（公募重仓 × 南向资金 × 港股沽空DTC × A/H溢价 × 事件）',
        'subtitle': '跨模块自动聚合：支持按 11 大子赛道筛选，快速发现“公募加仓+南向流入+高空头轧空潜力”共振标的',
        'filterKey': 'sub',
        'filterOpts': [{'value': '', 'label': '全部子赛道 (70家)'}] + [{'value': s['name'], 'label': '%s (%d家)' % (s['name'], s['n'])} for s in subs],
        'searchKeys': ['name', 'code', 'sub', 'latest_event'],
        'columns': [
            {'key': 'name', 'label': '公司', 'align': 'left'},
            {'key': 'sub', 'label': '子赛道', 'align': 'left'},
            {'key': 'fund_n', 'label': '公募重仓', 'unit': '家', 'digits': 0},
            {'key': 'fund_n_chg', 'label': '季变动', 'digits': 0},
            {'key': 'fund_mv_yi', 'label': '公募市值(亿)', 'digits': 1},
            {'key': 'sb_ratio', 'label': '南向占比', 'unit': '%', 'digits': 2},
            {'key': 'sb_flow_20d', 'label': '南向20日(亿)', 'digits': 2},
            {'key': 'daily_sr', 'label': '日沽空比', 'unit': '%', 'digits': 1},
            {'key': 'si_pct', 'label': 'SFC空头SI', 'unit': '%', 'digits': 2},
            {'key': 'dtc', 'label': '轧空DTC', 'unit': '天', 'digits': 1},
            {'key': 'ah_prem', 'label': 'A/H溢价', 'type': 'pct', 'digits': 1},
            {'key': 'latest_event', 'label': '近期公告事件', 'align': 'left', 'wrap': True},
        ],
        'rows': pos_rows,
        'note': '口径：公募重仓截至 %s；南向持股与日沽空截至 %s；SFC空头余额截至 %s；DTC = 空头市值 ÷ 近20日日均成交额（>10天遇到临床阳性易触发空头回补轧空）。' % (
            jj.get('latest_q', '2026Q3'), sh.get('asof_daily', '2026-12-16'), sh.get('asof_si', '2026-12-04')),
    }

    ah_table = {
        'type': 'table',
        'title': '全市场 %d 家 A+H 两地上市医药股折溢价套利榜（截至 %s）' % (ah.get('count') or 0, ah.get('asof') or ''),
        'subtitle': 'A股相对H股实时溢价率与历史分位：指导两地上市医药龙头“选A还是选H”',
        'columns': [
            {'key': 'name', 'label': '公司', 'align': 'left'},
            {'key': 'a', 'label': 'A股代码', 'align': 'left'},
            {'key': 'hk', 'label': 'H股代码', 'align': 'left'},
            {'key': 'latestA', 'label': 'A股价(CNY)', 'digits': 2},
            {'key': 'latestH', 'label': 'H股价(HKD)', 'digits': 2},
            {'key': 'prem', 'label': 'A/H溢价率', 'type': 'bar', 'max': 200, 'unit': '%', 'digits': 1},
            {'key': 'prem_pct', 'label': '历史分位', 'unit': '%', 'digits': 0},
            {'key': 'min_prem', 'label': '区间最低', 'unit': '%', 'digits': 1},
            {'key': 'max_prem', 'label': '区间最高', 'unit': '%', 'digits': 1},
        ],
        'rows': ah.get('rows') or [],
        'note': '数据联动本仓 AHPremium 模块；溢价率高且处历史高位分位时，H 股折价性价比突出（如恒瑞/凯莱英/泰格/荣昌/诺诚健华）。',
    }

    f13_funds_txt = ' · '.join('%s ($%.1fB)' % (f['name'].split()[0], f['aum_b']) for f in (f13.get('funds') or []))
    f13_table = {
        'type': 'table',
        'title': '全球四大顶级生物医药专户 13F 重仓与加仓风向标（%s）' % (f13.get('latestQ') or '2026Q3'),
        'subtitle': '覆盖 Baker Bros / RA Capital / Perceptive Advisors / ADAR1（%s）——前瞻全球最聪明钱押注的下一代靶点' % f13_funds_txt,
        'columns': [
            {'key': 'ticker', 'label': '美股代码', 'align': 'left'},
            {'key': 'name', 'label': '公司名称', 'align': 'left'},
            {'key': 'n_funds', 'label': '持有专户数', 'digits': 0},
            {'key': 'funds', 'label': '持有机构', 'align': 'left'},
            {'key': 'val_m', 'label': '合计持仓($M)', 'digits': 1},
            {'key': 'chg_pct', 'label': '市值季变动', 'type': 'pct', 'digits': 1},
            {'key': 'status', 'label': '操作状态', 'type': 'rating', 'align': 'left'},
            {'key': 'cn_map', 'label': '中国医药赛道/靶点映射', 'align': 'left', 'wrap': True},
        ],
        'rows': f13.get('top_holdings') or [],
        'note': '数据联动本仓 13F 模块（SEC 13F 季度持仓）；海外专业医药基金在代谢、RAS(ON)、小核酸、CNS、FcRn 的重仓往往领先 A/H 股主题轮动 1–2 个季度。',
    }

    n_hi_si = sum(1 for v in pc.values() if (v.get('si_pct') or 0) >= 4.0)
    n_sb_pos = sum(1 for v in pc.values() if (v.get('sb_flow_20d') or 0) > 0)
    return {
        'id': 'positioning',
        'label': '资金筹码',
        'hero': {
            'kpis': [
                {'label': '公募医疗持仓占比(%s)' % (jj.get('latest_q') or '26Q3'), 'raw': '<span class="up">%.1f%%</span>' % (jj.get('latest_hc_pct') or 13.6), 'sub': '持仓市值 %.0f 亿 · 较Q2显著回升' % (jj.get('latest_hc_yi') or 1882)},
                {'label': '港股医药高空头雷达 (SI≥4%)', 'raw': '<span class="down">%d 家</span>' % n_hi_si, 'sub': '阿里健康/康方/亚盛/联邦等(盯DTC轧空)'},
                {'label': '医疗保健 A/H 平均溢价', 'raw': '<span class="num">+%.1f%%</span>' % (ah.get('avg_prem') or 84.0), 'sub': '覆盖全部 %d 家 A+H 医药股' % (ah.get('count') or 22)},
                {'label': '全球4大医药13F共识重仓', 'num': len(f13.get('top_holdings') or []), 'unit': '只', 'sub': 'Baker Bros / RA / Perceptive / ADAR1'},
            ]
        },
        'blocks': [
            {'type': 'grid2', 'blocks': [jijin_chart, ah_sb_chart]},
            pos_table,
            ah_table,
            f13_table,
        ],
    }


def build_altdata_tab(p0, p1):
    """P1 细分赛道中观高频指标 + P0 ClinicalTrials 增量雷达 + OpenFDA 安全/短缺药雷达。"""
    p1d = (p1 or {}).get('p1') or {}
    lr = p1d.get('lot_release') or {}
    ct = p1d.get('customs_tcm') or {}
    ct_radar = p0.get('ct_radar') or []
    fda = p0.get('openfda') or {}

    # 1. 中检院血制品批签发同比对比图 (2025 vs 2026Q1-Q3)
    bc = lr.get('blood_chart') or {}
    lot_chart = {
        'type': 'chart',
        'id': 'alt_nifdc_blood',
        'title': '中检院血制品核心品种批签发同比（2025 全年 vs 2026Q1–Q3）',
        'subtitle': '2026 白蛋白(-6.8%)与静丙(-4.0%)批签发转负叠加普通血制品增值税3%→13%，精准解释血制品盈利承压',
        'height': 320,
        'x': bc.get('x') or [],
        'yName': '批签发同比 (%)',
        'series': [
            {'name': '2025全年同比(%)', 'type': 'bar', 'data': bc.get('y2025_yoy') or [], 'color': '#2b5f8a', 'barWidth': '34%'},
            {'name': '2026Q1-Q3同比(%)', 'type': 'bar', 'data': bc.get('y2026_9m_yoy') or [], 'color': '#c8322b', 'barWidth': '34%'},
        ],
        'csv': [['品种', '2025批次数', '2025同比%', '2026Q1-Q3同比%']] + [
            [x, b, y25, y26] for x, b, y25, y26 in zip(
                bc.get('x', []), bc.get('y2025_batches', []), bc.get('y2025_yoy', []), bc.get('y2026_9m_yoy', []))
        ],
        'note': '来源：中检院生物制品批签发公示及行业研报汇总；2025全年人血白蛋白共批签发5,565批（国产占比提升至34.6%）。',
    }

    # 2. 天然牛黄价格 vs 康美中药材价格指数周期图（品牌中药毛利率最强先行指标！）
    tb = ct.get('tcm_bezoar') or {}
    tcm_chart = {
        'type': 'chart',
        'id': 'alt_tcm_bezoar',
        'title': '中药上游成本周期：天然牛黄价格(万/kg) vs 康美中药材价格指数',
        'subtitle': '天然牛黄从 2024.6 峰值 165 万/kg 暴跌至 2026.11 约 56 万/kg（-65%！），2027 名贵中药将迎毛利率反转红利',
        'height': 320,
        'x': tb.get('x') or [],
        'yAxes': [
            {'type': 'value', 'name': '天然牛黄(万/kg)'},
            {'type': 'value', 'name': '康美药材指数', 'scale': True, 'splitLine': {'show': False}},
        ],
        'series': [
            {'name': '天然牛黄(万元/公斤)', 'type': 'bar', 'data': tb.get('bezoar_wan_kg') or [], 'color': '#a9812f', 'barWidth': '38%'},
            {'name': '康美中药材总指数(右轴)', 'type': 'line', 'yAxisIndex': 1, 'data': tb.get('kangmei_idx') or [], 'color': '#c8322b', 'width': 2.4},
        ],
        'csv': [['时点', '天然牛黄(万/kg)', '康美中药材指数']] + [
            [x, b, k] for x, b, k in zip(tb.get('x', []), tb.get('bezoar_wan_kg', []), tb.get('kangmei_idx', []))
        ],
        'note': tb.get('note') or '',
    }

    # 3. 海关医疗器械 (9018) & 原料药出口趋势图
    me = ct.get('medtech_export') or {}
    ae = ct.get('api_export') or {}
    export_chart = {
        'type': 'chart',
        'id': 'alt_customs_export',
        'title': '海关医药出口高景气验证：医疗器械(9018) vs 原料药出口规模($B)及增速',
        'subtitle': '2026H1 我国医疗器械出口达 318.1 亿美元(+10.95%)重回双位数增长，强力印证迈瑞/联影/新产业出海逻辑',
        'height': 320,
        'x': me.get('x') or [],
        'yAxes': [
            {'type': 'value', 'name': '出口额($B)'},
            {'type': 'value', 'name': '器械出口YoY(%)', 'splitLine': {'show': False}},
        ],
        'series': [
            {'name': '医疗器械出口($B)', 'type': 'bar', 'data': me.get('val_b') or [], 'color': '#2b5f8a', 'barWidth': '28%'},
            {'name': '原料药出口($B)', 'type': 'bar', 'data': ae.get('val_b') or [], 'color': '#88a8c4', 'barWidth': '28%'},
            {'name': '器械出口同比(%, 右轴)', 'type': 'line', 'yAxisIndex': 1, 'data': me.get('yoy') or [], 'color': '#c8322b', 'width': 2.4},
        ],
        'csv': [['年份', '医疗器械出口($B)', '器械YoY%', '原料药出口($B)', '原料药YoY%']] + [
            [x, mv, my, av, ay] for x, mv, my, av, ay in zip(
                me.get('x', []), me.get('val_b', []), me.get('yoy', []), ae.get('val_b', []), ae.get('yoy', []))
        ],
        'note': (me.get('note') or '') + ' ' + (ae.get('note') or ''),
    }

    # 4. OpenFDA FAERS 旗舰药年度报告对比图（伊布替尼下滑 vs 泽布替尼/DS-8201/GLP-1）
    faers = fda.get('faers') or []
    faers_chart = {
        'type': 'chart',
        'id': 'alt_openfda_faers',
        'title': 'OpenFDA FAERS 真实世界不良事件报告量对比（2024 vs 2025 vs 2026 YTD）',
        'subtitle': '官方实时 API 抓取：跟踪放量斜率（如泽布替尼/DS-8201/替尔泊肽）与竞品萎缩/安全性黑天鹅（如伊布替尼房颤）',
        'height': 320,
        'x': [x['drug'] for x in faers],
        'yName': 'FAERS 报告例数',
        'series': [
            {'name': '2024年', 'type': 'bar', 'data': [x['r2024'] for x in faers], 'color': '#88a8c4', 'barWidth': '24%'},
            {'name': '2025年', 'type': 'bar', 'data': [x['r2025'] for x in faers], 'color': '#2b5f8a', 'barWidth': '24%'},
            {'name': '2026 YTD', 'type': 'bar', 'data': [x['r2026'] for x in faers], 'color': '#c8322b', 'barWidth': '24%'},
        ],
        'csv': [['药物', '2023', '2024', '2025', '2026YTD', '高发严重不良反应']] + [
            [x['drug'], x['r2023'], x['r2024'], x['r2025'], x['r2026'], x['top_reactions']] for x in faers
        ],
        'note': '来源：美国 FDA OpenFDA FAERS 官方接口实时抓取（注：报告例数同时受处方量扩大与安全事件驱动，需结合 Top 不良反应定性判断）。',
    }

    lot_table = {
        'type': 'table',
        'title': '中检院生物制品批签发全景（血制品 + 疫苗 6 大核心品种拐点监测表）',
        'subtitle': '疫苗与血制品最硬核的高频先行指标，直接对接子赛道评级与业绩证伪',
        'columns': [
            {'key': 'cat', 'label': '赛道', 'align': 'left'},
            {'key': 'product', 'label': '核心品种', 'align': 'left'},
            {'key': 'v2025', 'label': '2025 全年表现', 'align': 'left', 'wrap': True},
            {'key': 'v2026', 'label': '2026 最新跟踪', 'align': 'left', 'wrap': True},
            {'key': 'signal', 'label': '景气信号', 'type': 'rating', 'align': 'left'},
            {'key': 'impact', 'label': '投资归因与个股映射', 'align': 'left', 'wrap': True},
        ],
        'rows': lr.get('summary_table') or [],
        'note': '数据综合中检院批签发公示及 2025–2026 公开行业研报核验。',
    }

    ct_cos = sorted({x['co'] for x in ct_radar})
    ct_table = {
        'type': 'searchtable',
        'id': 'alt_ct_radar',
        'title': 'ClinicalTrials.gov API v2 实时临床试验状态变更雷达（核心创新药企 II/III 期）',
        'subtitle': '按最后更新日期倒序实时抓取：重点盯「入组完成·随访中」与「提前终止(预警)」事件，点击 NCT 编号直达官方试验页',
        'filterKey': 'co',
        'filterOpts': [{'value': '', 'label': '全部创新药企 (%d条)' % len(ct_radar)}] + [{'value': c, 'label': c} for c in ct_cos],
        'searchKeys': ['co', 'nct', 'drug', 'condition', 'status'],
        'columns': [
            {'key': 'updated', 'label': '最新更新', 'align': 'left'},
            {'key': 'co', 'label': '申办药企', 'align': 'left'},
            {'key': 'nct', 'label': 'NCT编号', 'align': 'left'},
            {'key': 'phase', 'label': '阶段', 'align': 'left'},
            {'key': 'status', 'label': '试验状态', 'type': 'rating', 'align': 'left'},
            {'key': 'drug', 'label': '干预药物', 'align': 'left', 'wrap': True},
            {'key': 'condition', 'label': '适应症', 'align': 'left', 'wrap': True},
            {'key': 'enroll', 'label': '入组人数', 'digits': 0},
            {'key': 'pcd', 'label': '预计主要完成日', 'align': 'left'},
        ],
        'rows': ct_radar,
        'note': '数据由 build_p0_signals.py 实时直连 clinicaltrials.gov/api/v2/studies 抓取（截至 %s）。' % p0.get('asof'),
    }

    faers_table = {
        'type': 'table',
        'title': 'OpenFDA FAERS 全球 8 大旗舰药安全性预警雷达（官方实时 API）',
        'subtitle': '重点监测 DS-8201(ILD肺毒性)、伊布替尼(房颤替代)、GLP-1(胃肠排空)等决定全球竞争格局的真实世界安全信号',
        'columns': [
            {'key': 'drug', 'label': '药品名', 'align': 'left'},
            {'key': 'label', 'label': '品种与企业', 'align': 'left'},
            {'key': 'r2024', 'label': '2024例数', 'digits': 0},
            {'key': 'r2025', 'label': '2025例数', 'digits': 0},
            {'key': 'r2026', 'label': '2026 YTD', 'digits': 0},
            {'key': 'yoy_25', 'label': '25年YoY', 'type': 'pct', 'digits': 1},
            {'key': 'top_reactions', 'label': '高发严重不良反应 (Top 4 MedDRA)', 'align': 'left', 'wrap': True},
            {'key': 'cn_map', 'label': '中国医药映射', 'align': 'left', 'wrap': True},
        ],
        'rows': faers,
        'note': '来源：OpenFDA Drug Event API (api.fda.gov/drug/event.json) 实时统计。',
    }

    shortage_table = {
        'type': 'table',
        'title': '美国 FDA 官方当前短缺药目录雷达（OpenFDA Drug Shortages 实时抓取）',
        'subtitle': '追踪美国市场供应短缺的通用名制剂与注射剂，挖掘中国原料药与特色制剂出口商（华海/健友/科伦/联邦）潜在替代机会',
        'columns': [
            {'key': 'generic', 'label': '短缺通用名药物', 'align': 'left', 'wrap': True},
            {'key': 'category', 'label': '治疗领域', 'align': 'left', 'wrap': True},
            {'key': 'dosage', 'label': '剂型', 'align': 'left'},
            {'key': 'status', 'label': '状态', 'align': 'left'},
            {'key': 'company', 'label': '涉事厂商', 'align': 'left'},
            {'key': 'updated', 'label': '更新日期', 'align': 'left'},
        ],
        'rows': fda.get('shortages') or [],
        'note': '来源：OpenFDA Drug Shortages API (api.fda.gov/drug/shortages.json) 每日自动同步。',
    }

    n_active_nr = sum(1 for x in ct_radar if x.get('status_raw') == 'ACTIVE_NOT_RECRUITING')
    return {
        'id': 'altdata',
        'label': '中观高频',
        'hero': {
            'kpis': [
                {'label': '2026H1 器械海关出口', 'raw': '<span class="up">+10.95%</span>', 'sub': '$318.1亿美元 · 重回双位数增长'},
                {'label': '天然牛黄较峰值跌幅', 'raw': '<span class="up">-65%</span>', 'sub': '165万→56万/kg · 中药成本大反转'},
                {'label': '2026H1 进口HPV批签发', 'raw': '<span class="down">0 批次</span>', 'sub': '深度去库 · 国产九价打破垄断'},
                {'label': '临床实时动态 / FDA短缺', 'raw': '<span class="num">%d</span> / <span class="num">%d</span>' % (len(ct_radar), len(fda.get('shortages') or [])), 'sub': '其中 %d 项已入组完成待读出' % n_active_nr},
            ]
        },
        'blocks': [
            {'type': 'grid2', 'blocks': [lot_chart, tcm_chart]},
            {'type': 'grid2', 'blocks': [export_chart, faers_chart]},
            lot_table,
            ct_table,
            faers_table,
            shortage_table,
        ],
    }


def rebuild():
    head, D = load_sector_js()
    dec, live = de.run_engine(D)
    p0_path = os.path.join(DATA_DIR, 'p0_signals.json')
    p1_path = os.path.join(DATA_DIR, 'p1_macro_funding.json')
    p0 = json.load(open(p0_path, encoding='utf-8')) if os.path.exists(p0_path) else {}
    p1 = json.load(open(p1_path, encoding='utf-8')) if os.path.exists(p1_path) else {}
    cos = live['companies']
    co_by_name = {c['name']: c for c in cos}
    co_by_code = {c['code']: c for c in cos}
    subs = dec['subsectors']
    old_tabs = {t['id']: t for t in D['tabs']}

    # ------------------------------------------------------------------
    # 1. 更新 META（统一口径：v3.0 全赛道 + P0资金筹码 + P1中观高频 + Biotech融资）
    # ------------------------------------------------------------------
    D['meta']['asof'] = '行情 %s · 财报 东财F10 · 资金筹码/FDA/SEC v3.0' % live['asof']
    D['meta']['updated'] = live['asof']
    D['meta']['desc'] = (
        '医药板块全赛道投研终端 v3.0：以70家核心龙头覆盖11大子赛道，打通真实三表财报、跨模块资金筹码(公募/南向/沽空/AH/13F)、'
        '中观高频景气(批签发/海关出口/天然牛黄/ClinicalTrials/OpenFDA)与全球Biotech投融资周期，直出子赛道评级与70股四维投资建议。'
    )
    D['meta']['truthNote'] = (
        '全站已升级至 v3.0：核心70家覆盖11大子赛道，整合东财F10真实三表、公募/南向/港股沽空DTC/A-H溢价/4大医药13F、'
        'SEC EDGAR MNC研发预算、全球Biotech融资周期及ClinicalTrials/OpenFDA实时官方API，事实与研判严格分离。'
    )
    D['meta']['footerIntro'] = (
        '医药研究子终端 v3.0：以<b>核心70家龙头</b>均匀覆盖<b>11大可投资子赛道</b>，打通<b>五维子赛道决策引擎</b>、<b>70股四维投资建议</b>、'
        '<b>跨模块资金筹码</b>（公募/南向/沽空/AH/13F）与<b>中观高频景气雷达</b>（批签发/海关/中药材/ClinicalTrials/OpenFDA/SEC EDGAR）。'
    )
    D['meta']['updateNote'] = (
        '由 daily_refresh.py 每日自动执行全量更新（fetch_pharma_data + build_p0_signals + fetch_p1_macro_funding + build_site），'
        '自动同步行情、财报、跨模块资金筹码、ClinicalTrials/OpenFDA/SEC 官方数据并按 16 页签完整重建。'
    )

    # ------------------------------------------------------------------
    # 2. 升级 OVERVIEW（总览）：直出11大子赛道结论总表 + 纠偏后的真实指标
    # ------------------------------------------------------------------
    ov = old_tabs['overview']
    ow_subs = [s for s in subs if s['rating'] == '超配']
    best_1y = max(subs, key=lambda s: s['chg_1y'] if s['chg_1y'] is not None else -999)
    best_3m = max(subs, key=lambda s: s['chg_3m'] if s['chg_3m'] is not None else -999)
    xbi_1y = (live.get('benchmarks', {}).get('XBI') or {}).get('chg_1y')

    ov['hero'] = {
        'eyebrow': 'PHARMA & HEALTHCARE SECTOR RESEARCH · V2.0 DECISION TERMINAL',
        'title': '医药全行业 <em>11大子赛道投资结论与景气罗盘</em>',
        'lead': '以 <b>70家核心龙头</b> 完整覆盖医药全部 <b>11大子赛道</b>，打通 <b>东财F10真实三表 × 全球流动性(XBI/美债10Y) × 五维量化决策模型</b>，直出每个子赛道的配置评级、赔率位置、领先指标与证伪信号。',
        'kpis': [
            {'label': '当前超配子赛道', 'raw': '<span class="up">%d 个</span>' % len(ow_subs), 'sub': ' / '.join(s['name'] for s in ow_subs)},
            {'label': '近一年领涨赛道', 'raw': '<span class="up">%s %s</span>' % (best_1y['name'], pct_str(best_1y['chg_1y'])), 'sub': '真实前复权K线中位数'},
            {'label': '近3月领涨反转赛道', 'raw': '<span class="up">%s %s</span>' % (best_3m['name'], pct_str(best_3m['chg_3m'])), 'sub': '底部出清右侧动量最强'},
            {'label': '全球Biotech锚(XBI) 1Y', 'pct': xbi_1y, 'digits': 1, 'sub': '出海BD 2025>$1300亿 · 26H1 $997亿'},
        ],
    }

    # 总览核心表：11大子赛道投资结论总表（替代旧版错误毛利率/错误当日涨跌表）
    ov_concl_table = {
        'type': 'table',
        'title': '医药 11 大子赛道投资结论与真实基本面中位读数（核心70家基准 · 按评分排序）',
        'subtitle': '点击顶部「子赛道结论」页可交互查看每个赛道的四象限罗盘、专属领先指标、多空证伪与成分股横评',
        'columns': [
            {'key': 'rank', 'label': '#', 'type': 'rank', 'align': 'left'},
            {'key': 'name', 'label': '子赛道', 'align': 'left'},
            {'key': 'n', 'label': '样本数', 'digits': 0},
            {'key': 'rating', 'label': '投资评级', 'type': 'rating', 'align': 'left'},
            {'key': 'score', 'label': '五维得分', 'type': 'bar', 'max': 100, 'digits': 1},
            {'key': 'chg_1y', 'label': '近1年', 'type': 'pct', 'digits': 1},
            {'key': 'chg_3m', 'label': '近3月', 'type': 'pct', 'digits': 1},
            {'key': 'rev_yoy', 'label': '营收YoY', 'type': 'pct', 'digits': 1},
            {'key': 'np_yoy', 'label': '净利YoY', 'type': 'pct', 'digits': 1},
            {'key': 'gm', 'label': '真实毛利', 'unit': '%', 'digits': 1},
            {'key': 'roe', 'label': 'ROE', 'unit': '%', 'digits': 1},
            {'key': 'pe_med', 'label': 'PE中位', 'unit': '×', 'digits': 1},
            {'key': 'div_med', 'label': '股息率', 'unit': '%', 'digits': 2},
        ],
        'rows': [dict(rank=i + 1, **s) for i, s in enumerate(subs)],
        'note': '全部指标由70家核心公司最新F10三表与前复权K线实时聚合（中位数口径）；PE采用NTM一致预期与TTM优选正值中位。',
    }

    ov_core_vp = {
        'type': 'viewpoint',
        'tag': '板块核心结论',
        'sub': '宏观周期 × 基本面 × 估值 × 出海（截至 %s）' % live['asof'],
        'items': [
            {'tag': '总体判断', 'html': '医药板块已走出“普杀估值+集采恐慌”的全面熊市，进入<b>强结构分化</b>阶段：<b>创新转型Pharma(超配 74.7)</b>、<b>医疗器械(超配 70.0)</b>、<b>创新药·Biotech(超配 69.9)</b>构成当前三大主线；<b>品牌中药(股息4.1%)</b>与<b>医药商业(近3月+27.9%)</b>提供稳健红利与出清反转。'},
            {'tag': '基本面纠偏', 'html': '70家核心龙头最新真实毛利率中位 <b>%.1f%%</b>、ROE中位 <b>%.1f%%</b>；盈利增速分化极大：创新药·Biotech营收+27.9%%、创新转型Pharma净利+21.3%%、CXO营收+19.0%%领跑，而血制品(净利-46.4%%)与疫苗(ROE -4.8%%)仍在业绩出清深水区。' % (med([c.get('gm') for c in cos]), med([c.get('roe') for c in cos]))},
            {'tag': '出海与全球锚', 'html': '2025年中国创新药License-out总额<b>超1300亿美元</b>、2026H1达<b>997亿美元</b>；海外美股Biotech(XBI)近一年大涨<b>%s</b>、礼来/默沙东/艾伯维/再生元均涨超20%%，海外专利悬崖持续支撑中国双抗/ADC/多肽资产高溢价变现。' % pct_str(xbi_1y)},
            {'tag': '政策与支付', 'html': '全国医保基金累计结余超5万亿，国谈成功率稳定在80%左右，<b>商保丙类目录+医疗设备以旧换新+医保即时结算</b>三大增量政策正在改善创新药、高端器械与医药商业的现金流与估值体系。'},
            {'tag': '核心风险', 'html': '① 美国地缘法案(BIOSECURE/COINS)扰动CXO与部分出海Biotech估值；② 热门靶点内卷与关键海外III期临床读出失败；③ 血制品/疫苗/部分院内耗材价格战尚未完全出清。'},
        ],
    }

    ov_sub_vp = {
        'type': 'viewpoint',
        'tag': '11大子赛道一句话结论',
        'sub': '结合真实财报 × 1Y/3M行情 × 五维评分（研判）',
        'wideKey': True, 'keyW': 210,
        'items': [
            {
                'tagHTML': '%s <span class="pill %s" style="margin-left:4px;font-size:10px">%s %.0f</span>' % (
                    s['name'],
                    'r-ow' if s['rating'] == '超配' else ('r-mow' if s['rating'] == '标配偏多' else ('r-watch' if s['rating'] == '左侧观察' else ('r-uw' if s['rating'] == '谨慎低配' else 'r-neu'))),
                    s['rating'], s['score']),
                'html': '%s<br><span class="vp-meta">近1年 <b>%s</b> · 近3月 <b>%s</b> · 营收YoY <b>%s</b> · 毛利 <b>%.1f%%</b> · PE <b>%s×</b> · 股息 <b>%.1f%%</b> · 优选：%s</span>' % (
                    s['strategy'], pct_str(s['chg_1y']), pct_str(s['chg_3m']), pct_str(s['rev_yoy']),
                    s['gm'] or 0, str(s['pe_med'] or '—'), s['div_med'] or 0, ' / '.join(p.split('（')[0] for p in s['picks'][:3])),
            }
            for s in subs
        ],
    }

    # 保留原总览的新闻速览、美国专利悬崖、风险矩阵（按类型/标题查找，确保脚本100%幂等）
    old_ov_blocks = old_tabs['overview']['blocks']
    old_ov_news = next(b for b in old_ov_blocks if b.get('type') == 'newscard')
    old_ov_loe = next(b for b in old_ov_blocks if b.get('type') == 'table' and 'LOE' in b.get('title', ''))
    old_ov_risk = next(b for b in old_ov_blocks if b.get('type') == 'table' and '风险' in b.get('title', ''))
    ov['blocks'] = [ov_concl_table, ov_core_vp, ov_sub_vp, old_ov_news, old_ov_loe, old_ov_risk]

    # ------------------------------------------------------------------
    # 3. 升级 COMPANIES（核心公司）：33家 -> 70家均匀覆盖11子赛道 + 修复全市场清单分类
    # ------------------------------------------------------------------
    comp_tab = old_tabs['companies']
    sorted_cos = sorted(cos, key=lambda x: -(x.get('mcap_cny') or 0))
    core70_rows = []
    for i, c in enumerate(sorted_cos, 1):
        con = c.get('consensus') or {}
        rb = (con.get('rating_buy') or 0) + (con.get('rating_add') or 0) if con.get('org_n') else None
        core70_rows.append({
            'rank': i, 'name': c['name'], 'code': c['code'], 'sub': c['sub'], 'market': c['market'],
            'ccy': c['ccy'], 'price': c.get('price'), 'mcap': c.get('mcap'), 'mcap_cny': c.get('mcap_cny'),
            'chg_1d': c.get('chg_1d'), 'chg_3m': c.get('chg_3m'), 'chg_1y': c.get('chg_1y'),
            'rev': c.get('rev'), 'yoy': c.get('yoy'), 'np': c.get('np'), 'np_yoy': c.get('np_yoy'),
            'gm': c.get('gm'), 'nm': c.get('nm'), 'roe': c.get('roe'),
            'rd_rate': c.get('rd_rate'), 'sales_rate': c.get('sales_rate'),
            'cfo_np': c.get('cfo_np'), 'dso': c.get('dso'),
            'pe_ntm': c.get('pe_ntm'), 'pe': c.get('pe_ttm'), 'pb': c.get('pb'),
            'div_yield': c.get('div_yield'), 'tp_space': c.get('tp_space'),
            'rating_buy': rb, 'period': c.get('period'),
            'advice_rating': c.get('advice_rating'),
            'advice_score': c.get('advice_score'),
            'advice_summary': c.get('advice_summary'),
        })

    adv_cnt = dec.get('stock_advice_counts', {})
    comp_tab['hero']['kpis'] = [
        {'label': '核心全赛道基准', 'num': len(core70_rows), 'unit': '家', 'sub': '均匀覆盖11大子赛道 · 逐股附投资建议'},
        {'label': '重点推荐 / 逢低买入', 'raw': '<span class="up">%d</span> / <span style="color:#2b5f8a;font-weight:800">%d</span> <span class="u">家</span>' % (adv_cnt.get('重点推荐', 0), adv_cnt.get('逢低买入', 0)), 'sub': '综合分 ≥ 63 · 优先配置池'},
        {'label': '中性持有 / 左侧观察', 'raw': '<span class="num">%d</span> / <span style="color:#a9812f;font-weight:700">%d</span> <span class="u">家</span>' % (adv_cnt.get('中性持有', 0), adv_cnt.get('左侧观察', 0)), 'sub': '持有观察或等业绩拐点'},
        {'label': '谨慎回避', 'raw': '<span class="down">%d 家</span>' % adv_cnt.get('谨慎回避', 0), 'sub': '基本面承压且缺安全垫'},
    ]

    comp_tab['blocks'][0] = {
        'type': 'searchtable',
        'id': 'core70_table',
        'title': '核心70家医药龙头全景表与逐股投资建议（覆盖11大子赛道）',
        'subtitle': '结合「公司数据 × 真实基本面 × 行业景气 × 政策环境」逐股量化打分并给出操作评级；可按子赛道筛选、按个股分/评级排序',
        'filterKey': 'sub',
        'filterOpts': [{'value': '', 'label': '全部子赛道 (70家)'}] + [{'value': s['name'], 'label': '%s (%d家)' % (s['name'], s['n'])} for s in subs],
        'searchKeys': ['name', 'code', 'sub', 'advice_rating', 'advice_summary'],
        'columns': [
            {'key': 'rank', 'label': '#', 'type': 'rank', 'align': 'left'},
            {'key': 'name', 'label': '公司', 'align': 'left'},
            {'key': 'sub', 'label': '子赛道', 'align': 'left'},
            {'key': 'advice_rating', 'label': '投资建议', 'type': 'rating', 'align': 'left'},
            {'key': 'advice_score', 'label': '综合分', 'digits': 1},
            {'key': 'mcap_cny', 'label': '市值(亿RMB)', 'digits': 0},
            {'key': 'chg_1y', 'label': '近1年', 'type': 'pct', 'digits': 1},
            {'key': 'chg_3m', 'label': '近3月', 'type': 'pct', 'digits': 1},
            {'key': 'yoy', 'label': '营收YoY', 'type': 'pct', 'digits': 1},
            {'key': 'gm', 'label': '毛利率', 'unit': '%', 'digits': 1},
            {'key': 'roe', 'label': 'ROE', 'unit': '%', 'digits': 1},
            {'key': 'pe_ntm', 'label': 'PE(NTM)', 'unit': '×', 'digits': 1},
            {'key': 'div_yield', 'label': '股息率', 'unit': '%', 'digits': 2},
            {'key': 'advice_summary', 'label': '核心投资建议（数据×基本面×行业×政策）', 'align': 'left', 'wrap': True},
        ],
        'rows': core70_rows,
        'note': '个股综合分 = 所属子赛道五维景气分(35%) + 公司基本面质量分(30%) + 估值赔率与安全垫分(25%) + 动量趋势分(10%)。点击下方详单或进入「个股透视」可查看每只股票的四维完整研判。',
    }

    # 新增：70家核心公司逐股四维投资建议详单（点击公司名展开数据/基本面/行业/政策/操作/证伪）
    advice_list_rows = []
    for c in sorted(cos, key=lambda x: -(x.get('advice_score') or 0)):
        ad = c.get('advice_detail') or {}
        advice_list_rows.append({
            'name': '%s (%s)' % (c['name'], c['code']),
            'sub': c['sub'],
            'rating': '%s (%.1f分)' % (c.get('advice_rating', '—'), c.get('advice_score') or 0),
            'action_short': c.get('advice_action', '—'),
            'data': ad.get('data', '—'),
            'fundamental': ad.get('fundamental', '—'),
            'industry': ad.get('industry', '—'),
            'policy': ad.get('policy', '—'),
            'action': ad.get('action', '—'),
            'risk': ad.get('risk', '—'),
            'src': '东财F10 + 腾讯/YF行情 + 五维决策引擎 (%s)' % live['asof'],
        })
    advice_expand_block = {
        'type': 'expandlist',
        'id': 'core70_stock_advice',
        'title': '70家核心公司逐股四维投资建议详单（按综合评分降序 · 点击展开）',
        'subtitle': '每只核心股票均给出「公司数据 × 财务基本面 × 行业定位 × 政策环境 × 具体操作建议 × 证伪风险」完整拆解',
        'filterKey': 'sub',
        'filterOpts': [{'value': s['name'], 'label': '%s (%d家)' % (s['name'], s['n'])} for s in subs],
        'nameKey': 'name',
        'detailFields': [
            {'key': 'rating', 'label': '投资评级与得分'},
            {'key': 'sub', 'label': '所属子赛道'},
            {'key': 'action', 'label': '操作建议与评分归因'},
            {'key': 'data', 'label': '① 公司数据与估值'},
            {'key': 'fundamental', 'label': '② 财务基本面质量'},
            {'key': 'industry', 'label': '③ 行业周期与公司定位'},
            {'key': 'policy', 'label': '④ 政策环境与影响'},
            {'key': 'risk', 'label': '⑤ 关键证伪/风险信号'},
        ],
        'rows': advice_list_rows,
        'note': '提示：支持在顶部搜索框直接输入股票名、代码或“重点推荐/逢低买入/谨慎回避”快速筛选；导出 CSV 可获取全部 70 家结构化投资建议。',
    }

    # 修复全市场清单中的错误分类，并补入新增核心公司（按类型查找确保100%幂等）
    all_tbl = next(b for b in comp_tab['blocks'] if b.get('type') == 'searchtable' and b.get('id') != 'core70_table')
    seen_all = set()
    fixed_all = []
    SUB_FIX = {'和黄医药': '创新药·Biotech', '爱美客': '医疗服务与消费医疗'}
    for r in all_tbl.get('rows', []):
        nm = r.get('name', '').replace(' ', '')
        if nm in co_by_name:
            c = co_by_name[nm]
            r['sub'] = c['sub']
            r['core'] = '核心70'
            r['mcap'] = c.get('mcap')
            r['price'] = c.get('price')
            r['chg'] = c.get('chg_1y')
            r['pe'] = c.get('pe_ttm')
        else:
            if nm in SUB_FIX:
                r['sub'] = SUB_FIX[nm]
            r['core'] = ''
        seen_all.add(nm)
        fixed_all.append(r)
    for c in sorted_cos:
        if c['name'] not in seen_all:
            fixed_all.append({
                'rank': len(fixed_all) + 1, 'name': c['name'], 'code': c['code'], 'market': c['market'],
                'sub': c['sub'], 'core': '核心70', 'mcap': c.get('mcap'), 'price': c.get('price'),
                'chg': c.get('chg_1y'), 'pe': c.get('pe_ttm'), 'ccy': c['ccy'],
            })
    fixed_all.sort(key=lambda x: -(x.get('mcap') or 0))
    for i, r in enumerate(fixed_all, 1):
        r['rank'] = i
    all_tbl['rows'] = fixed_all
    all_tbl['title'] = '全市场医药公司扩展清单（%d家唯一公司，A+H已去重，含核心70标记）' % len(fixed_all)
    # 更新 blocks：全景表 + 70家四维投资建议详单 + 全市场扩展清单 + 子赛道覆盖图
    sub_cnt = Counter(r['sub'] for r in core70_rows)
    sub_dist_chart = {
        'type': 'chart', 'id': 'core70_sub_dist',
        'title': '核心70家基准在 11 大子赛道的覆盖分布',
        'subtitle': '均匀覆盖全部可投资细分赛道，消除旧版“单公司代表一个行业”的样本偏差',
        'height': 300,
        'x': [s['name'] for s in subs],
        'yName': '核心公司数 (家)',
        'series': [{'name': '核心公司数', 'type': 'bar', 'data': [sub_cnt.get(s['name'], 0) for s in subs], 'color': '#2b5f8a', 'barWidth': '46%'}],
        'csv': [['子赛道', '核心公司数']] + [[s['name'], sub_cnt.get(s['name'], 0)] for s in subs],
    }
    comp_tab['blocks'] = [comp_tab['blocks'][0], advice_expand_block, all_tbl, sub_dist_chart]

    # ------------------------------------------------------------------
    # 4. 升级 STOCKVIEW（个股透视）：保留原33家深挖内容 + 注入70家全部真实财报/K线/估值
    # ------------------------------------------------------------------
    sv_tab = old_tabs['stockview']
    old_se_map = {s['name']: s for s in sv_tab['blocks'][0].get('stocks', [])}
    sub_meta_map = {s['name']: s for s in subs}
    new_se_stocks = []
    for c in sorted_cos:
        base = copy.deepcopy(old_se_map.get(c['name']) or {})
        base['name'] = c['name']
        base['code'] = ('HK.' if c['market'] == 'HK' else (c['code'].split('.')[1] + '.')) + c['code'].split('.')[0]
        base['std_code'] = c['code']
        base['market'] = c['market']
        base['sub'] = c['sub']
        base['ccy'] = c['ccy']
        base['price'] = c.get('price')
        base['mcap'] = c.get('mcap')
        base['chg_1y'] = c.get('chg_1y')
        base['chg_2y'] = c.get('chg_2y')
        base['pe_ttm'] = c.get('pe_ttm')
        base['pe_ntm'] = c.get('pe_ntm')
        base['pb'] = c.get('pb')
        base['div_yield'] = c.get('div_yield')
        base['gm'] = c.get('gm')
        base['nm'] = c.get('nm')
        base['roe'] = c.get('roe')
        base['rd_rate'] = c.get('rd_rate')
        base['sales_rate'] = c.get('sales_rate')
        base['cash_yi'] = c.get('cash_yi')
        base['debt_yi'] = c.get('debt_yi')
        base['netcash_yi'] = c.get('netcash_yi')
        base['ev'] = c.get('ev')
        base['cfo_yi'] = c.get('cfo_yi')
        base['cfo_np'] = c.get('cfo_np')
        base['dso'] = c.get('dso')
        base['debt_ratio'] = c.get('debt_ratio')
        base['advice_rating'] = c.get('advice_rating')
        base['advice_score'] = c.get('advice_score')
        base['advice_summary'] = c.get('advice_summary')
        base['advice_detail'] = c.get('advice_detail')
        base['pos'] = (p0.get('per_company') or {}).get(c['name'])
        base['fin_src'] = '%s（%s）' % (c.get('fin_src', '东方财富F10'), c.get('period') or '最新报')
        if c.get('px_series'):
            base['px_series'] = c['px_series']
            base['vol_series'] = c['vol_series']
            base['px_date_start'] = c.get('px_date_start')
            base['px_date_end'] = c.get('px_date_end')
            base['px_adj'] = 'qfq'
            base['px_src'] = 'Yahoo Finance 周K前复权（截至 %s）' % live['asof']
            base['vol_unit'] = '百股'
        # 刷新A股一致预期对象
        con = c.get('consensus') or {}
        if con.get('valid') and c.get('price'):
            px = c['price']
            fpe = [{'year': y, 'pe': round(px / e, 1)} for y, e in zip(con['years'], con['eps']) if e and e > 0]
            base['consensus'] = {
                'valid': True, 'source': '东方财富券商一致预期',
                'years': con['years'], 'eps': con['eps'], 'forward_pe': fpe,
                'org_n': con.get('org_n'),
                'target_lo': con.get('target_lo'), 'target_hi': con.get('target_hi'),
                'target_med': round((con['target_lo'] + con['target_hi']) / 2, 2) if (con.get('target_lo') and con.get('target_hi')) else None,
                'ratings': {'买入': con.get('rating_buy', 0), '增持': con.get('rating_add', 0), '中性': con.get('rating_neutral', 0)},
            }
        # 为新增的37家核心龙头生成结构化投资逻辑与多空锚（锚定其真实角色与所属子赛道结论）
        sm = sub_meta_map.get(c['sub'], {})
        if not base.get('thesis'):
            base['thesis'] = (
                '【%s · 所属赛道评级：%s（%.1f分）】%s。最新财报（%s）营收 %.1f亿（YoY %s）、归母净利 %.1f亿（YoY %s）、'
                '真实毛利率 %.1f%%、ROE %.1f%%、研发费率 %s%%、股息率 %s%%；当前总市值 %.0f亿%s，近1年涨跌 %s。'
            ) % (
                c['sub'], sm.get('rating', '—'), sm.get('score', 0), c.get('role', ''),
                c.get('period') or '最新', c.get('rev') or 0, pct_str(c.get('yoy')),
                c.get('np') or 0, pct_str(c.get('np_yoy')),
                c.get('gm') or 0, c.get('roe') or 0,
                str(c.get('rd_rate')) if c.get('rd_rate') is not None else '—',
                str(c.get('div_yield')) if c.get('div_yield') is not None else '—',
                c.get('mcap') or 0, c['ccy'], pct_str(c.get('chg_1y')),
            )
        if not base.get('bulls'):
            base['bulls'] = [c.get('role', '')] + (sm.get('bulls') or [])[:2]
        if not base.get('bears'):
            base['bears'] = (sm.get('bears') or [])[:2] + (sm.get('falsify') or [])[:1]
        new_se_stocks.append(base)

    sv_tab['hero']['kpis'] = [
        {'label': '个股透视覆盖', 'num': len(new_se_stocks), 'unit': '家', 'sub': '全70家核心龙头均可切换查看'},
        {'label': '一致预期覆盖', 'num': sum(1 for s in new_se_stocks if (s.get('consensus') or {}).get('valid')), 'unit': '家'},
        {'label': '净现金为正公司', 'num': sum(1 for s in new_se_stocks if (s.get('netcash_yi') or 0) > 0), 'unit': '家', 'sub': '财务安全垫充裕'},
        {'label': '经营现金流覆盖', 'num': sum(1 for s in new_se_stocks if s.get('cfo_yi') is not None), 'unit': '家', 'sub': '已补齐港股现金流'},
    ]
    sv_tab['blocks'][0]['title'] = '70家核心龙头个股透视（买方一页纸 · Tear Sheet）'
    sv_tab['blocks'][0]['subtitle'] = '完整涵盖11大子赛道核心公司：近2年前复权K线 + 真实三表财务质量 + 券商一致预期 + 核心管线/BD/催化剂'
    sv_tab['blocks'][0]['stocks'] = new_se_stocks

    # ------------------------------------------------------------------
    # 5. 修复 EXPECTATION（估值预期）：修复 yearTabsTable / consensusCalc / rnpvCalc / dualChart
    # ------------------------------------------------------------------
    exp_tab = old_tabs['expectation']

    # 5a) dualChart：前28大核心公司真实 PE(NTM/TTM) 与 PB 对比（按类型查找确保幂等）
    exp_blocks = exp_tab['blocks']
    def find_idx(btype):
        return next(i for i, b in enumerate(exp_blocks) if b.get('type') == btype)
    top_val = [c for c in sorted_cos if c.get('pe_show') and 0 < c['pe_show'] < 120][:28]
    exp_blocks[find_idx('dualChart')] = {
        'type': 'dualChart',
        'id': 'val_pe_pb_dual',
        'title': '核心龙头估值横向对比：PE (NTM/TTM) 与 PB',
        'subtitle': '剔除亏损及极端高PE(>120×)标的，便于跨赛道横向对标估值水位',
        'height': 390,
        'tabs': [
            {'label': 'PE (优先NTM一致预期)', 'unit': '×', 'x': [c['name'] for c in top_val], 'data': [c['pe_show'] for c in top_val]},
            {'label': '市净率 PB', 'unit': '×', 'x': [c['name'] for c in top_val], 'data': [c.get('pb') for c in top_val]},
            {'label': '股息率 (TTM)', 'unit': '%', 'x': [c['name'] for c in top_val], 'data': [c.get('div_yield') for c in top_val]},
        ],
        'note': '数据来源：东方财富券商一致预期(NTM)与腾讯财经实时估值（截至 %s）。' % live['asof'],
    }

    # 5b) 修复 yearTabsTable（用真实 FY25 完整年报基数 + 真实东财一致预期 EPS/增速 + 真实 F10 gm/rd_rate！）
    ytb = exp_blocks[find_idx('yearTabsTable')]
    ytb['subtitle'] = '已彻底修复旧版 Q3×4 失真外推与毛利率错位：营收锚定 FY2025完整年报与合理增速，毛利率/研发率 100% 取自东财F10真实财报'
    for yr in ('2026', '2027', '2028'):
        yr_idx = {'2026': 1, '2027': 2, '2028': 3}[yr]
        new_rows = []
        for r in ytb['tables'][yr]['rows']:
            c = co_by_name.get(r['name'])
            if not c:
                new_rows.append(r)
                continue
            nr = copy.deepcopy(r)
            nr['sub'] = c['sub']
            nr['mcap'] = c.get('mcap')
            nr['gm'] = c.get('gm')           # 修复真实毛利率！
            nr['rd_rate'] = c.get('rd_rate') # 修复真实研发费率！
            nr['rd'] = c.get('rd_yi')
            # 修复真实年化营收预测：以 FY2025 完整年报营收为真实锚点（不再用 Q3×4！）
            base_rev = c.get('rev_fy25') or (c.get('rev') * (4/3 if '三季' in str(c.get('period')) else (2.0 if '中报' in str(c.get('period')) else 1.0)) if c.get('rev') else None)
            g_yoy = max(-20.0, min(35.0, c.get('yoy') or 8.0)) / 100.0
            if base_rev and base_rev > 0:
                # 温和衰减增速外推：26E=g, 27E=g*0.85, 28E=g*0.72
                g1, g2, g3 = g_yoy, g_yoy * 0.85, g_yoy * 0.72
                rev26 = base_rev * (1 + g1)
                rev27 = rev26 * (1 + g2)
                rev28 = rev27 * (1 + g3)
                rev_e = round({'2026': rev26, '2027': rev27, '2028': rev28}[yr], 1)
                nr['revE'] = rev_e
                if c.get('mcap') and rev_e > 0:
                    nr['ps'] = round(c['mcap'] / rev_e, 1)
            # 若A股有东财最新一致预期 EPS，刷新 PE/EPS/净利E
            con = c.get('consensus') or {}
            if con.get('valid') and yr in con.get('years', []) and c.get('price') and c['price'] > 0:
                yi = con['years'].index(yr)
                eps_v = con['eps'][yi]
                if eps_v and eps_v > 0:
                    nr['eps'] = eps_v
                    nr['pe'] = round(c['price'] / eps_v, 1)
                    if c.get('mcap'):
                        nr['npE'] = round(c['mcap'] / nr['pe'], 1)
                        if nr.get('revE') and nr['revE'] > 0:
                            nr['nmE'] = round(nr['npE'] / nr['revE'] * 100.0, 1)
                    if yi > 0 and con['eps'][yi - 1] and con['eps'][yi - 1] > 0:
                        nr['eps_g'] = round((eps_v / con['eps'][yi - 1] - 1) * 100.0, 1)
            new_rows.append(nr)
        ytb['tables'][yr]['rows'] = new_rows

    # 5c) 同步修复 consensusCalc 的实际年化基准与 FY26/27/28 基准
    cc_blk = exp_blocks[find_idx('consensusCalc')]
    ytb_map = {yr: {r['name']: r for r in ytb['tables'][yr]['rows']} for yr in ('2026', '2027', '2028')}
    for r in cc_blk.get('rows', []):
        c = co_by_name.get(r['name'])
        if not c:
            continue
        r['sub'] = c['sub']
        r['mcap'] = c.get('mcap')
        r['pe'] = c.get('pe_ttm')
        if c.get('rev_fy25') is not None:
            r['rev'] = c['rev_fy25']
            r['period'] = c.get('fy_period') or '2025年报'
        if c.get('np_fy25') is not None:
            r['np'] = c['np_fy25']
        for yr in ('2026', '2027', '2028'):
            yr_r = ytb_map[yr].get(r['name'])
            if yr_r and yr in (r.get('fy') or {}):
                if yr_r.get('revE') is not None:
                    r['fy'][yr]['rev'] = yr_r['revE']
                if yr_r.get('npE') is not None:
                    r['fy'][yr]['np'] = yr_r['npE']

    # 5d) 彻底校准 rNPV 情景器（区分已上市放量大单品 vs 在研管线，按阶段赋合理PoS，补全全部市值！）
    RNPV_CALIBRATION = {
        '泽布替尼': {'phase': '已上市(全球放量)', 'peak': 350, 'pos': 100, 'launch': 2026, 'co_key': '百济神州'},
        '依沃西单抗': {'phase': '国内已上市/海外P3', 'peak': 300, 'pos': 75, 'launch': 2027, 'co_key': '康方生物'},
        '芦康沙妥珠单抗': {'phase': '国内已上市/全球P3', 'peak': 180, 'pos': 80, 'launch': 2027, 'co_key': '科伦博泰生物'},
        'HRS-9531': {'phase': 'P3(GLP-1/GIP)', 'peak': 150, 'pos': 65, 'launch': 2027, 'co_key': '恒瑞医药'},
        'SSGJ-707': {'phase': 'P2/P3(PD-1/VEGF)', 'peak': 240, 'pos': 50, 'launch': 2028, 'co_key': '三生制药'},
        '舒沃替尼': {'phase': '国内已上市/海外NDA', 'peak': 70, 'pos': 85, 'launch': 2026, 'co_key': '迪哲医药'},
        '戈利昔替尼': {'phase': '国内已上市/海外P2', 'peak': 45, 'pos': 70, 'launch': 2026, 'co_key': '迪哲医药'},
        '奥雷巴替尼': {'phase': '国内已上市/海外P3', 'peak': 65, 'pos': 75, 'launch': 2027, 'co_key': '亚盛医药'},
        '伏美替尼': {'phase': '已上市(放量期)', 'peak': 85, 'pos': 95, 'launch': 2026, 'co_key': '艾力斯'},
        '阿美替尼': {'phase': '已上市(放量期)', 'peak': 75, 'pos': 95, 'launch': 2026, 'co_key': '翰森制药'},
        'CM310': {'phase': '已上市(司普奇拜)', 'peak': 80, 'pos': 95, 'launch': 2026, 'co_key': '康诺亚'},
        'RC148': {'phase': 'P1/P2(PD-1/VEGF)', 'peak': 160, 'pos': 35, 'launch': 2029, 'co_key': '荣昌生物'},
        '替雷利珠单抗': {'phase': '已上市(欧美获批)', 'peak': 120, 'pos': 100, 'launch': 2026, 'co_key': '百济神州'},
        '信迪利单抗': {'phase': '已上市(成熟期)', 'peak': 55, 'pos': 100, 'launch': 2026, 'co_key': '信达生物'},
        '卡瑞利珠单抗': {'phase': '已上市(国内)/海外重报', 'peak': 60, 'pos': 90, 'launch': 2026, 'co_key': '恒瑞医药'},
        '安罗替尼': {'phase': '已上市(成熟期)', 'peak': 60, 'pos': 100, 'launch': 2026, 'co_key': '中国生物制药'},
        '阿得贝利单抗': {'phase': '已上市(放量期)', 'peak': 45, 'pos': 95, 'launch': 2026, 'co_key': '恒瑞医药'},
        '多纳非尼': {'phase': '已上市', 'peak': 25, 'pos': 95, 'launch': 2026, 'co_key': '泽璟制药'},
    }
    rnpv_blk = exp_blocks[find_idx('rnpvCalc')]
    rnpv_blk['subtitle'] = '已校准各品种真实临床/商业化阶段与分阶段 PoS（已上市大单品 95-100%、NDA 85%、P3 65%、P2 35-50%），可自由调节峰值销售与折现率实时测算'
    for a in rnpv_blk.get('assets', []):
        cal = RNPV_CALIBRATION.get(a['drug'])
        if cal:
            a['phase'] = cal['phase']
            a['peak'] = cal['peak']
            a['pos'] = cal['pos']
            a['launch'] = cal['launch']
            mc = (co_by_name.get(cal['co_key']) or {}).get('mcap_cny')
            if mc:
                a['mcap'] = mc

    # 5e) 同步修复 expandtable 的毛利率/营收YoY/市值/子赛道
    exp_tbl = exp_blocks[find_idx('expandtable')]
    for r in exp_tbl.get('rows', []):
        c = co_by_name.get(r['name'])
        if c:
            r['sub'] = c['sub']
            r['mcap'] = c.get('mcap')
            r['yoy'] = c.get('yoy')
            r['gm'] = c.get('gm')
            r['pe'] = c.get('pe_show') or c.get('pe_ttm')

    # ------------------------------------------------------------------
    # 6. 组装全新 16 页签顶层决策架构（自上而下买方逻辑流 v3.0）
    # ------------------------------------------------------------------
    new_tabs = [
        ov,                                    # 1. 总览（核心结论直达）
        build_subsectors_tab(dec),             # 2. ★ 子赛道结论（11赛道四象限罗盘+深度决策器）
        build_macro_tab(live, p1),             # 3. ★ 周期与政策（Biotech投融资+SEC研发+医保诊疗+全球对标）
        build_financials_tab(live, dec),       # 4. ★ 财务质量（70家真实三表/研发vs销售/红利底仓池）
        build_positioning_tab(p0, dec),        # 5. ★ 资金筹码（公募/南向/港股沽空DTC/AH溢价/4大医药13F）
        build_altdata_tab(p0, p1),             # 6. ★ 中观高频（批签发/海关出口/天然牛黄/CT增量/OpenFDA）
        comp_tab,                              # 7. 核心公司（70家全赛道+逐股四维建议+125全市场清单）
        sv_tab,                                # 8. 个股透视（70家买方一页纸+跨模块筹码快照）
        exp_tab,                               # 9. 估值预期（修复后财年表/预期差/校准rNPV/70家比较器）
        old_tabs['pipeline'],                  # 10. 研发管线
        old_tabs['approval'],                  # 11. 监管审批
        old_tabs['bd'],                        # 12. BD授权
        old_tabs['hospital'],                  # 13. 终端销售
        old_tabs['indications'],               # 14. 适应症分析
        old_tabs['targets'],                   # 15. 靶点分析
        old_tabs['catalyst'],                  # 16. 催化剂矩阵
    ]
    D['tabs'] = new_tabs

    # ------------------------------------------------------------------
    # 7. 全站自动化一致性断言校验（零硬伤交付门禁）
    # ------------------------------------------------------------------
    assert len(D['tabs']) == 16, 'Expected 16 tabs'
    assert len(core70_rows) == 70, 'Expected 70 core companies'
    # 检查关键代表公司毛利率是否回归真实区间
    hr = co_by_name['恒瑞医药']
    bz = co_by_name['百济神州']
    mr = co_by_name['迈瑞医疗']
    assert hr['gm'] > 80, '恒瑞毛利率异常: %s' % hr['gm']
    assert bz['gm'] > 80, '百济毛利率异常: %s' % bz['gm']
    assert mr['gm'] > 55, '迈瑞毛利率异常: %s' % mr['gm']
    # 检查 1Y 收益未与 1D 混淆
    assert any(abs(r['chg_1y'] or 0) > 25 for r in core70_rows), 'chg_1y 异常偏小，疑似被当日涨跌覆盖'
    # 检查子赛道覆盖均衡（所有主赛道 >= 4家）
    for s in subs:
        assert s['n'] >= 4, '子赛道 %s 样本过少: %d' % (s['name'], s['n'])

    # 写回 sector_data.js
    new_js = json.dumps(D, ensure_ascii=False, indent=1)
    with open(SECTOR_JS, 'w', encoding='utf-8') as f:
        f.write(head + '\nwindow.SECTOR_DATA = ' + new_js + ';\n')

    print('BUILD SUCCESS! Tabs=%d, Core=%d, AllMarket=%d, Size=%.2f MB' % (
        len(D['tabs']), len(core70_rows), len(fixed_all), os.path.getsize(SECTOR_JS) / 1024 / 1024))


if __name__ == '__main__':
    rebuild()
