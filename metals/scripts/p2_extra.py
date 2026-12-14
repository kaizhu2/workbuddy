#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""P2 增量模块：行业成本曲线 / 多机构预测分歧 / 情景敏感性 / 资源国风险热力图。
这些为研究框架性内容，基于公开量级整理与情景假设，全部标注 C 类，不冒充精确统计。
输出标准 block 列表，由 build_data.py import 后加入「研究框架」页。
"""

# ============ 1. 行业成本曲线 ============
def cost_curve_block():
    # 各品种成本梯队（公开量级，元/单位；不同品种单位不同，分品种展示）
    # 采用 table + 分品种 multichart（柱状对比成本区间）
    cost_db = {
        'gold': ('黄金 AISC（美元/盎司）', [
            ('行业平均', 1250, 1400), ('中国头部矿企', 900, 1100),
            ('海外高成本矿', 1400, 1600), ('再生金', 1150, 1300)]),
        'copper': ('铜 C1 现金成本（美元/吨）', [
            ('全球平均', 4500, 5500), ('智利铜矿', 3500, 4800),
            ('非洲铜带（刚果金/赞比亚）', 2500, 4000), ('中国冶炼完全成本', 4800, 5800)]),
        'aluminum': ('电解铝完全成本（元/吨）', [
            ('行业平均', 15500, 17500), ('云南水电铝', 14000, 16000),
            ('新疆煤电铝', 13000, 15000), ('海外天然气铝', 18000, 22000)]),
        'lithium': ('碳酸锂完全成本（元/吨）', [
            ('锂辉石提锂', 65000, 85000), ('云母提锂', 70000, 95000),
            ('盐湖提锂', 35000, 55000), ('回收锂', 55000, 75000)]),
        'tungsten': ('钨精矿完全成本（元/吨标）', [
            ('行业平均', 85000, 105000), ('大型国有矿', 75000, 95000),
            ('小型民营矿', 95000, 120000), ('再生钨', 70000, 90000)]),
        'rareearth': ('稀土氧化物完全成本（元/吨）', [
            ('轻稀土（北方）', 28000, 40000), ('重稀土（离子吸附型）', 120000, 180000),
            ('独居石/氟碳铈矿', 35000, 50000), ('再生稀土', 60000, 90000)]),
    }
    tables = []
    charts = {}
    tabs = []
    for mid, (unit, rows) in cost_db.items():
        trs = [{'name': n, 'lo': lo, 'hi': hi, 'mid': round((lo+hi)/2)} for n, lo, hi in rows]
        tables.append({'type': 'table', 'id': 'p2_cost_'+mid,
                       'title': unit + ' · 成本梯队',
                       'subtitle': '公开量级整理（C 类）｜当前价格 vs 成本判断利润安全垫',
                       'columns': [
                           {'key':'name','label':'成本梯队','align':'left'},
                           {'key':'lo','label':'成本下限','digits':0},
                           {'key':'hi','label':'成本上限','digits':0},
                           {'key':'mid','label':'中值','digits':0},
                       ], 'rows': trs, 'csv': False,
                       'note': '成本为公开量级研究整理（C 类），非企业披露的精确成本，随价格/能源/汇率波动，仅供判断利润弹性与成本支撑位。'})
        # 成本区间条形对比（用 bar + markLine 近似区间：以中值柱 + 误差文本）
        charts[mid] = {
            'x': [r[0] for r in rows],
            'series': [{'name': '成本中值', 'type': 'bar', 'data': [round((lo+hi)/2) for _,lo,hi in rows],
                        'color': '#a9812f', 'barMaxWidth': 28}],
            'yAxes': [{'name': unit.split('（')[-1].rstrip('）') if '（' in unit else ''}],
            'height': 240,
            'note': unit + '：柱状为各梯队成本中值（区间见上表）。当前价格高于成本中值越多，该环节利润安全垫越厚。',
            'csv': [['梯队','成本中值']] + [[n, round((lo+hi)/2)] for n,lo,hi in rows],
        }
        tabs.append({'key': mid, 'label': {'gold':'黄金','copper':'铜','aluminum':'铝','lithium':'锂','tungsten':'钨','rareearth':'稀土'}[mid]})
    multi = {'type':'multichart','id':'p2_cost_chart',
             'title':'六大品种 · 行业成本梯队对比（点击切换）',
             'subtitle':'柱高=成本中值（C 类公开量级）｜对照当前价格判断利润安全垫',
             'tabs':tabs,'charts':charts,'height':240,
             'note':'点击标签切换品种。成本曲线是判断周期底部与利润弹性的核心：价格跌破高成本梯队将触发供给出清；价格远高于成本中值时加工/冶炼环节利润丰厚但易吸引复产。'}
    # 只返回总表 + 一个切换图（明细表太多，取汇总）
    summary_rows = []
    for mid,(unit,rows) in cost_db.items():
        allmid = [round((lo+hi)/2) for _,lo,hi in rows]
        summary_rows.append({'name':{'gold':'黄金','copper':'铜','aluminum':'铝','lithium':'锂','tungsten':'钨','rareearth':'稀土'}[mid],
                             'unit':unit, 'low':min(allmid), 'high':max(allmid), 'n':len(rows)})
    summary = {'type':'table','id':'p2_cost_summary',
               'title':'行业成本曲线 · 六品种成本区间总览',
               'subtitle':'各梯队成本中值区间（C 类公开量级整理）｜价格跌破高成本线触发出清',
               'columns':[{'key':'name','label':'品种','align':'left'},
                          {'key':'unit','label':'成本口径','align':'left'},
                          {'key':'low','label':'最低梯队中值','digits':0},
                          {'key':'high','label':'最高梯队中值','digits':0},
                          {'key':'n','label':'梯队数','digits':0}],
               'rows':summary_rows,
               'note':'成本为研究量级整理（C 类），不同品种单位不同不可横比，仅在本品种内判断价格相对成本的位置。'}
    return [summary, multi]


# ============ 2. 多机构预测分歧栏 ============
def forecast_divergence_block():
    rows = [
        {'metal':'铜','year':'2027E','inst':'ICSG（机构共识）','val':'过剩 36.8 万吨','stance':'偏空','src':'ICSG/钛媒体 · B'},
        {'metal':'铜','year':'2027E','inst':'本终端自建模型','val':'小幅短缺 ~15 万吨','stance':'偏多','src':'矿端资本开支约束推演 · C'},
        {'metal':'铜','year':'2026E','inst':'ICSG（机构共识）','val':'表观过剩 ~13 万吨','stance':'中性偏空','src':'ICSG · B'},
        {'metal':'黄金','year':'2026E','inst':'世界黄金协会','val':'央行购金 >1000 吨，缺口约130吨','stance':'偏多','src':'WGC · A'},
        {'metal':'黄金','year':'2026E','inst':'本终端自建模型','val':'供需缺口扩大至 ~100 吨','stance':'偏多','src':'公开数据拟合 · C'},
        {'metal':'铝','year':'2026E','inst':'安泰科/SMM','val':'国内产量触顶 4500 万吨','stance':'中性','src':'安泰科/SMM · B'},
        {'metal':'锂','year':'2026E','inst':'多家机构区间','val':'过剩 2–6 万吨 LCE','stance':'偏空','src':'SMM/高工锂电 · B'},
        {'metal':'稀土','year':'2026E','inst':'本终端自建模型','val':'缺口 ~1.3 万吨','stance':'偏多','src':'配额+需求推演 · C'},
    ]
    return {'type':'table','id':'p2_forecast_div',
            'title':'多机构预测分歧栏 · 供需平衡 2026E/2027E',
            'subtitle':'同一品种多家机构并列｜分歧本身是超额收益来源，也是证伪线索',
            'columns':[{'key':'metal','label':'品种','align':'left'},
                       {'key':'year','label':'年份','align':'left'},
                       {'key':'inst','label':'机构/口径','align':'left'},
                       {'key':'val','label':'预测值','align':'left'},
                       {'key':'stance','label':'方向','align':'left'},
                       {'key':'src','label':'来源','align':'left'}],
            'rows':rows,
            'note':'预测值与方向为公开来源整理 + 本终端推演（C 类），机构间口径（精炼铜 vs 铜矿、全球 vs 中国、悲观 vs 乐观假设）不同不可直接加总。'
                   '用法：当价格已price-in乐观共识、而分歧收窄时关注反向机会；当分歧扩大时降低单一预测的权重。'}


# ============ 3. 情景敏感性 ============
def scenario_sensitivity_block():
    # 双因子情景矩阵：以铜为例（价格 × TC），输出矿企盈利方向（相对评级）
    # 行=铜价情景，列=TC情景，单元格=盈利方向评分（-2~-1 承压 / 0 中性 / +1~+2 受益）
    labels = ['铜价-20%', '铜价-10%', '铜价持平', '铜价+10%', '铜价+20%']
    cols = ['TC深度负', 'TC低位', 'TC中位', 'TC回升']
    # 矿企盈利 = 价格弹性(正) + TC影响(矿企受益于TC低? 矿端TC低=矿紧=价强，对矿企正面，对冶炼负面)
    # 这里以「资源自给率高的矿企」为对象：铜价主导，TC低位反映矿紧也偏正面
    matrix = [
        [-2,-2,-1,-1],
        [-1,-1, 0, 0],
        [ 0, 0, 1, 1],
        [ 1, 1, 2, 2],
        [ 2, 2, 2, 2],
    ]
    # 黄金：金价 × 实际利率
    gold_labels = ['金价-15%','金价-5%','金价持平','金价+5%','金价+15%']
    gold_cols = ['实际利率+50bp','实际利率+25bp','实际利率持平','实际利率-25bp']
    gold_matrix = [
        [-2,-2,-1,-1],
        [-1,-1, 0, 0],
        [-1, 0, 0, 1],
        [ 0, 1, 1, 2],
        [ 1, 2, 2, 2],
    ]
    prose = ('<p>情景敏感性用于回答「如果关键变量变化 X，公司盈利/估值会怎样」。'
             '下方矩阵以<span class="pill">打分</span>表示盈利方向：<b>+2 强受益 / +1 受益 / 0 中性 / −1 承压 / −2 强承压</b>。</p>'
             '<p><b>铜（资源型矿企）：</b>铜价是盈利主导变量，TC 低位反映矿端紧张、对资源自给率高的矿企偏正面（对纯冶炼负面）。'
             '铜价上行 + TC 低位是最有利组合。</p>'
             '<p><b>黄金：</b>金价与实际利率负相关，金价上行 + 实际利率下行是最有利组合；'
             '若金价上涨但实际利率同步上行（如当下），则涨幅受估值压制、弹性打折。</p>'
             '<p>评分为研究假设（C 类），非量化模型输出；实际弹性取决于产量、成本、套保与汇率，不构成投资建议。</p>')
    blocks = [
        {'type':'prose','title':'情景敏感性 · 双因子矩阵说明','html':prose},
        {'type':'riskheat','id':'p2_scen_cu','title':'铜 · 矿企盈利敏感性矩阵（铜价 × TC）',
         'subtitle':'行=铜价情景｜列=TC情景｜评分 +2~−2（受益→承压）',
         'rowLabels':labels,'colLabels':cols,'matrix':matrix,'mode':'score',
         'note':'对象为资源自给率高的铜矿企；纯冶炼企业 TC 影响方向相反。评分为 C 类研究假设。'},
        {'type':'riskheat','id':'p2_scen_au','title':'黄金 · 矿企盈利敏感性矩阵（金价 × 实际利率）',
         'subtitle':'行=金价情景｜列=实际利率情景｜评分 +2~−2',
         'rowLabels':gold_labels,'colLabels':gold_cols,'matrix':gold_matrix,'mode':'score',
         'note':'金价与实际利率负相关；评分为 C 类研究假设，未计入产量/成本/套保差异。'},
    ]
    return blocks


# ============ 4. 资源国风险热力图 ============
def country_risk_block():
    # 行=资源国，列=风险维度，值=风险评分 1-5（5最高）
    countries = ['智利','秘鲁','刚果金','印尼','澳大利亚','中国','美国','俄罗斯']
    dims = ['政治稳定','税收/ royalty','出口管制','社区/环保','基建/物流']
    # 评分（C 类专家判断，5=风险最高）
    matrix = [
        [2,3,2,3,2],  # 智利
        [4,3,2,4,4],  # 秘鲁
        [5,4,4,3,5],  # 刚果金
        [3,4,5,3,3],  # 印尼（出口禁令）
        [1,2,2,3,2],  # 澳大利亚
        [1,2,3,3,1],  # 中国
        [1,1,3,2,1],  # 美国
        [5,4,5,3,4],  # 俄罗斯
    ]
    return {'type':'riskheat','id':'p2_country_risk',
            'title':'资源国风险热力图 · 主要金属供给国',
            'subtitle':'5 维度风险评分（1低→5高）｜铜矿/锂/镍钴/稀土供给集中度风险',
            'rowLabels':countries,'colLabels':dims,'matrix':matrix,'mode':'risk',
            'note':'评分为 C 类专家判断（政治/税收/出口/社区/基建），非量化模型；用于提示供给中断的尾部风险。'
                   '智利/秘鲁（铜）、刚果金（铜钴）、印尼（镍/锡出口管制）、俄罗斯（镍/钯）为高风险关注对象；'
                   '风险兑现通常通过 TC 飙升、价格跳涨传导。'}


def build_all():
    out = []
    for fn in (cost_curve_block, forecast_divergence_block, scenario_sensitivity_block, country_risk_block):
        try:
            b = fn()
            if b:
                out.extend(b if isinstance(b, list) else [b])
        except Exception as e:
            print('p2 %s ERR %s' % (fn.__name__, str(e)[:80]))
    return out


if __name__ == '__main__':
    for b in build_all():
        print(b.get('id', b.get('title','?')[:20]), b['type'])
