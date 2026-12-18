# -*- coding: utf-8 -*-
"""生成 consumer/data/sector_data.js (v3 · 专业消费行业股票研究与投资决策终端)。
读取 .cache/consumer/analytics_v3.json + futures.json + repo_integrated.json + legacy.json。"""

import os, sys, json, math

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
CACHE_DIR = os.path.join(ROOT, '.cache', 'consumer')

A = json.load(open(os.path.join(CACHE_DIR, 'analytics_v3.json'), encoding='utf-8'))
FUT = json.load(open(os.path.join(CACHE_DIR, 'futures.json'), encoding='utf-8'))
REPO = json.load(open(os.path.join(CACHE_DIR, 'repo_integrated.json'), encoding='utf-8'))
LEGACY = json.load(open(os.path.join(CACHE_DIR, 'legacy.json'), encoding='utf-8'))

STOCKS = A['stocks']
SECTORS = A['sectors']
PORTFOLIOS = A['portfolios']
ASOF = A['asof']
MACRO = REPO.get('macro') or {}
FUNDS = REPO.get('funds') or {}
L3 = REPO.get('l3') or {}

# Order subsectors by total score descending on overview, keep stable logical order in nav
SECTOR_ORDER = ['食品饮料', '家用电器', '纺织服装', '商贸零售', '化妆品', '社会服务', '轻工制造', '农林牧渔']
SECTOR_ID = {s: SECTORS[s]['id'] for s in SECTOR_ORDER}
SECTOR_EN = {s: SECTORS[s]['en'] for s in SECTOR_ORDER}

RATING_COLOR = {
    'strong_buy': '#b01e18',
    'buy': '#c8322b',
    'accumulate': '#2b5f8a',
    'hold': '#8c96a2',
    'avoid': '#1f8a5f',
}

def pct_str(v, d=1):
    if v is None:
        return '—'
    return ('+' if v > 0 else '') + ('{:.{}f}%'.format(v, d))

def sec_stocks(sec):
    return sorted([r for r in STOCKS.values() if r['sector'] == sec], key=lambda x: x['scores']['total'], reverse=True)

def sourcebar(extra=None):
    items = [
        {'label': 'A/H实时行情与日K', 'src': '腾讯证券 qt.gtimg.cn / fqkline (500日)', 'level': 'free', 'date': ASOF},
        {'label': 'A股5年财报/现金流', 'src': '东财DataCenter RPT_F10_FINANCE_MAINFINADATA & CASHFLOW', 'level': 'free', 'date': '至2026Q3'},
        {'label': 'A股一致预期/修正/评级', 'src': '东财F10 ProfitForecast PageAjax', 'level': 'free', 'date': 'CY2026–28E'},
        {'label': 'A股3年历史估值分位', 'src': '东财 RPT_VALUEANALYSIS_DET (750交易日)', 'level': 'free', 'date': ASOF},
        {'label': '港股5年财报与估值', 'src': '东财港股F10 RPT_HKF10_FN_MAININDICATOR & push2', 'level': 'free', 'date': '至2026H1'},
        {'label': '港股券商一致预期/目标价', 'src': '经济通 ETNet (对齐自然年 CY26–28E + 汇率换算)', 'level': 'proxy', 'date': ASOF},
        {'label': '10大上游成本期货', 'src': '新浪财经国内主力连续日K (生猪/金/铜/铝/纸浆/棉/糖/豆粕/玉米/棕榈油)', 'level': 'free', 'date': ASOF},
        {'label': '宏观/流动性/社零', 'src': '国家统计局41期社零分项 + macro/data.json (CPI/PPI/M1-M2/10Y国债)', 'level': 'free', 'date': '2026-11'},
        {'label': '公募重仓与南向筹码', 'src': '1012只公募12季度重仓 (jijinzhongcang) + 港股通/沽空 (l3-snapshot)', 'level': 'free', 'date': '2026Q3 / 12-16'},
        {'label': '子行业与个股评分建议', 'src': '5维量化+基本面决策模型（C类研究判断，非投资承诺）', 'level': 'judge', 'date': ASOF},
    ]
    if extra:
        items = extra + items
    return {'type': 'sourcebar', 'title': '数据来源与口径（v3 全链路可溯源）', 'items': items}

def gradebox():
    return {
        'type': 'gradebox', 'title': '数据可靠度分级与研究纪律',
        'subtitle': '严格区分客观事实(A/B)与推演评级(C)，所有投资建议均可回溯至具体财务/估值/筹码指标',
        'grades': [
            {'level': 'A', 'name': '一手官方/财报数据', 'desc': '交易所行情/K线、上市公司定期报告(5年利润/现金流/周转)、国家统计局月度社零/CPI/PPI、期货连续合约、公募季报重仓与港股通披露', 'ex': '腾讯日K、东财财报库、统计局社零、1012只公募季报'},
            {'level': 'B', 'name': '权威卖方一致预期', 'desc': '机构分析师盈利预测聚合、EPS月度修正序列、港股券商目标价中位数与评级分布', 'ex': '东财F10一致预期、ETNet港股券商预测'},
            {'level': 'C', 'name': '模型测算与投资建议', 'desc': '5维子行业/个股量化打分、修复后Gordon DDM合理价、3年PE中枢估值锚、投资建议评级与策略篮子', 'ex': '强烈推荐/买入/增持/中性/谨慎回避、四象限配置结论'},
        ],
        'marks': [
            {'k': 'p', 't': '一致预期', 'd': 'CY2026–28E 为卖方预期中位数/均值，随财报动态修正'},
            {'k': 'j', 't': '研究建议', 'd': '基于量化打分+基本面红灯规则输出，仅供研究决策参考'},
            {'k': 'u', 't': '汇率对齐', 'd': '港股一致预期统一折算为港元口径（CNY×1.085 / USD×7.78），与港元股价匹配'},
        ],
        'note': '本站所有投资建议与目标区间均属于基于公开数据的研究模型输出（C类），不构成保本承诺或个性化投资顾问服务。'
    }

def build_yeartable(title, subtitle, rows):
    years = []
    for yr, label in [('2026', 'CY2026E'), ('2027', 'CY2027E'), ('2028', 'CY2028E')]:
        cols = [
            {'key': 'rank', 'label': '#', 'type': 'rank'},
            {'key': 'name', 'label': '公司', 'align': 'left', 'type': 'stocklink'},
            {'key': 'mkt', 'label': '市场', 'type': 'tag', 'tone': 'mkt_tone'},
            {'key': 'sub_track', 'label': '细分赛道', 'align': 'left'},
            {'key': 'score', 'label': '综合分', 'type': 'score'},
            {'key': 'rating', 'label': '投资建议', 'type': 'tag', 'tone': 'rat_tone'},
            {'key': 'price', 'label': '现价', 'digits': 2},
            {'key': 'chg', 'label': '涨跌%', 'type': 'heat', 'digits': 2},
            {'key': 'mcap', 'label': '市值(亿)', 'digits': 0},
            {'key': 'rev', 'label': '营收(亿)', 'digits': 1},
            {'key': 'ni', 'label': '净利(亿)', 'digits': 1},
            {'key': 'ni_growth', 'label': '净利YOY%', 'type': 'heat', 'digits': 1},
            {'key': 'pe', 'label': 'PE', 'unit': '×', 'digits': 1},
            {'key': 'pe_pct', 'label': '3Y分位%', 'digits': 0},
            {'key': 'roe', 'label': 'ROE%', 'digits': 1},
            {'key': 'gm', 'label': '毛利率%', 'digits': 1},
            {'key': 'ocf_ni', 'label': 'OCF/净利', 'digits': 2},
            {'key': 'div_yield', 'label': '股息%', 'digits': 2},
        ]
        trows = []
        for i, r in enumerate(rows):
            y = r['years'][yr]
            lf = r['latest_fin']
            trows.append({
                '_code': r['code'], 'rank': i + 1, 'name': r['name'],
                'mkt': '港股' if r['market'] == 'HK' else 'A股',
                'mkt_tone': 'hk' if r['market'] == 'HK' else 'a',
                'sub_track': r['sub_track'],
                'score': r['scores']['total'],
                'rating': r['rec']['label'], 'rat_tone': r['rec']['tone'],
                'price': r['price'], 'chg': r['chg'], 'mcap': r['mcap'],
                'rev': y.get('rev'), 'ni': y.get('ni'), 'ni_growth': y.get('ni_growth'),
                'pe': y.get('pe'), 'pe_pct': r.get('pe_pct_3y'),
                'roe': y.get('roe') if y.get('roe') is not None else lf.get('roe'),
                'gm': lf.get('gm'), 'ocf_ni': lf.get('ocf_ni'),
                'div_yield': y.get('div_yield') if y.get('div_yield') is not None else r.get('div_yield'),
            })
        years.append({
            'key': yr, 'label': label, 'columns': cols, 'rows': trows,
            'note': '点击任意公司行直接进入「个股深度诊断」一页纸。A股市值人民币亿、港股港元亿；港股一致预期EPS/净利已按财年对齐并折算港元。'
        })
    return {'type': 'yeartable', 'title': title, 'subtitle': subtitle, 'years': years,
            'note': '点击表头可任意排序，点击公司名或任意行跳转至「个股深度诊断」。'}

# ==================== 1. OVERVIEW TAB ====================
def build_overview():
    blocks = []
    ranked_secs = sorted(SECTOR_ORDER, key=lambda s: SECTORS[s]['scores']['total'], reverse=True)
    top_ow = [s for s in ranked_secs if SECTORS[s]['stance'] == '超配']
    mid_ow = [s for s in ranked_secs if SECTORS[s]['stance'] in ('标配偏多', '战术左侧')]
    cgb10 = (MACRO.get('CN_CGB10') or {}).get('last') or 1.56
    cpi = (MACRO.get('CN_CPI_YOY') or {}).get('last')
    ppi = (MACRO.get('CN_PPI_YOY') or {}).get('last')
    ret11 = (MACRO.get('CN_RETAIL_YOY') or {}).get('last') or 0.5
    m1 = (MACRO.get('CN_M1_YOY') or {}).get('last')
    m2 = (MACRO.get('CN_M2_YOY') or {}).get('last')

    # Overall rating counts
    n_sbuy = sum(1 for r in STOCKS.values() if r['rec']['code'] == 'strong_buy')
    n_buy = sum(1 for r in STOCKS.values() if r['rec']['code'] == 'buy')
    n_avoid = sum(1 for r in STOCKS.values() if r['rec']['code'] == 'avoid')
    med_div_all = round(sorted([r['div_yield'] for r in STOCKS.values() if r.get('div_yield') is not None])[len([r for r in STOCKS.values() if r.get('div_yield') is not None]) // 2], 2)

    stance_headline = '超配：' + '/'.join(top_ow) + ' · 标配偏多/左侧：' + '/'.join(mid_ow) + ' · 结构精选：商贸/食饮/美妆/社服'
    pillars = []
    sec_summaries = {
        '纺织服装': '<b>低估高息+运动龙头修复。</b>CY26E PE 仅14.0×、股息率4.87%（超国债+3.3pp），运动服饰去库尾声+制造出海稳健，赔率与胜率兼具。',
        '家用电器': '<b>高质量高息底仓+清洁出海。</b>ROE与现金流质量居八大行业之首（77.5分），铜铝近期回调缓解成本压力，白电稳红利+清洁电器享成长。',
        '轻工制造': '<b>纸浆大跌利好造纸+家居估值筑底。</b>纸浆期货同比-16.6%驱动造纸毛利改善；家居虽受地产拖累但高股息（4.49%）+低分位提供保护。',
        '农林牧渔': '<b>猪周期磨底左侧+禽链先行修复。</b>生猪期货8,775元/吨（-22.5% YoY）叠加豆粕3月大跌-17.9%，27E净利弹性+43.5%，适合左侧分批布局。',
        '食品饮料': '<b>高质高息防御，内部大幅分化。</b>大众品/零食/啤酒/茶饮（卫龙/燕京/东鹏/蜜雪）景气领先；白酒受批价与EPS下修压制，等待去库拐点。',
        '社会服务': '<b>餐饮现金流龙头与高增赛道突围。</b>海底捞高股息高ROE防御、达势/携程具成长弹性；传统景区与教培高负债标的需坚决回避。',
        '化妆品': '<b>国货高端与成分龙头强Alpha。</b>行业增速领跑（18.0%），毛戈平/上美/巨子/珀莱雅强分化，警惕获客成本攀升与二线品牌业绩下修。',
        '商贸零售': '<b>极度分化：新消费出海 vs 传统商超。</b>名创/泡泡玛特/老铺黄金/京东低估高质；传统百货商超盈利脆弱、预期大幅下修，严控仓位。',
    }
    for s in ranked_secs:
        st_s = SECTORS[s]
        pillars.append({
            'name': s, 'tab': st_s['id'], 'score': st_s['scores']['total'],
            'stance': st_s['stance'], 'tone': st_s['tone'],
            'view': sec_summaries[s],
            'industry': '社零对应 {} ｜ 27E净利增速 {}'.format(pct_str(st_s['retail_yoy']), pct_str(st_s['growth'])),
            'valuation': 'CY26E PE {}×（3Y分位{}%）｜ 股息 {}%'.format(st_s['pe26'], st_s['pe_pct'], st_s['div']),
            'top': ' / '.join(x['name'] for x in st_s['top_picks']),
        })

    blocks.append({
        'type': 'thesis', 'title': '消费行业投资总论 · 宏观 × 基本面 × 估值 × 筹码',
        'subtitle': '截至 {}｜覆盖 {} 家 A/H 核心标的｜10Y国债 {:.2f}% 下的红利与结构 Alpha'.format(ASOF, A['n_stocks'], cgb10),
        'stance': stance_headline, 'stanceTone': 'p-buy',
        'pillarsTitle': '八大子行业 · 综合得分排序与配置结论（点击子行业直达深度研究）',
        'summary': (
            '<p><b>核心结论：</b>截至 2026年12月，中国消费行业呈现<b>「宏观总量弱复苏（11月社零 +0.5%、CPI +0.6%）× 估值处近3年绝对洼地 × 10Y国债降至 {:.2f}% 放大高股息利差」</b>的典型结构性配置格局。'
            '与 2023–2024 年不同，当前八大子行业中位数股息率普遍达 <b>3.5%–4.9%</b>（显著高于国债 200–330bp），且上游铝（-20.5% 3M）、豆粕（-17.9%）、纸浆（-16.6% YoY）、铜（-13.6% 3M）等核心成本近期同步回落，为中下游消费龙头打开毛利率修复空间。</p>'
            '<p><b>配置策略（杠铃结构）：</b>① <b>左侧/底仓超配</b>综合评分领先、低估值高股息、现金流充沛的<b>纺织服装（63.4分）</b>与<b>家用电器（63.2分）</b>；'
            '② <b>顺成本/周期弹性</b>配置受益纸浆下行的<b>轻工造纸（61.2分）</b>及生猪磨底+饲料降本的<b>农林牧渔（61.1分）</b>；'
            '③ <b>结构强Alpha精选</b>食品饮料（软饮/零食/啤酒优于次高端白酒）、化妆品（高端彩妆/重组胶原优于传统品牌）、商贸零售（出海IP潮玩/平台龙头优于传统百货）与社服（高息餐饮/OTA）。</p>'
        ).format(cgb10),
        'points': [
            {'k': '1 · 宏观需求与流动性', 'v': '2026年11月社零同比 <b>+0.5%</b>、CPI <b>+0.6%</b>，总量仍属弱修复；但 M1 同比回升至 <b>+4.4%</b>（M1-M2 剪刀差收窄至 -2.7pp），企业活期资金边际改善。', 'src': '国家统计局 / 央行 · A'},
            {'k': '2 · 无风险利率与股息利差', 'v': '中国10年期国债收益率降至 <b>{:.2f}%</b>，消费全样本股息率中位达 <b>{:.2f}%</b>（纺服4.87%/家电4.65%/轻工4.49%/食饮3.92%），类债配置性价比创近年新高。'.format(cgb10, med_div_all), 'src': '中债 / 东财分红 · A'},
            {'k': '3 · 成本剪刀差边际转暖', 'v': '虽宏观PPI受上游结构拉动维持+5.3%，但消费直接相关的<b>铝(-20.5% 3M)、豆粕(-17.9%)、铜(-13.6%)、纸浆(-16.6% YoY)</b>显著回调，直接利好家电/造纸/养殖毛利。', 'src': '国内期货主力连续 · A'},
            {'k': '4 · 筹码出清与结构Alpha', 'v': '公募对传统大消费配置降至近3年偏低分位，筹码结构轻；全行业 119 股筛选出 <b>{} 只强烈推荐、{} 只买入</b>，同时精准识别 <b>{} 只谨慎回避</b>防雷标的。'.format(n_sbuy, n_buy, n_avoid), 'src': '1012只公募季报 / 评分引擎 · A/C'},
        ],
        'pillars': pillars,
        'note': '八大子行业综合分由「景气动量25% + 盈利修正20% + 财务质量20% + 估值安全20% + 筹码资金15%」实时数据加权算出，非主观臆断。'
    })

    # Subsector Quantitative Decision Matrix Table
    mrows = []
    for idx, s in enumerate(ranked_secs):
        st_s = SECTORS[s]
        sc = st_s['scores']
        mrows.append({
            '_tab': st_s['id'], 'rank': idx + 1, 'name': s, 'total': sc['total'],
            'stance': st_s['stance'], 'stance_tone': st_s['tone'], 'quad': st_s['quadrant'],
            'pros': sc['pros'], 'rev': sc['rev'], 'qual': sc['qual'], 'val': sc['val'], 'flow': sc['flow'],
            'pe26': st_s['pe26'], 'pe_pct': st_s['pe_pct'], 'growth': st_s['growth'],
            'roe': st_s['roe'], 'div': st_s['div'],
            'top': ' / '.join(x['name'] for x in st_s['top_picks'][:2]),
        })
    blocks.append({
        'type': 'heattable', 'title': '★ 八大子行业五维定量打分与投资结论矩阵（按综合分排序）',
        'subtitle': '点击子行业名称直达该板块深度页｜综合分 = 景气25% + 修正20% + 质量20% + 估值20% + 筹码15%',
        'columns': [
            {'key': 'rank', 'label': '#', 'type': 'rank'},
            {'key': 'name', 'label': '子行业', 'align': 'left', 'type': 'sectorlink'},
            {'key': 'total', 'label': '综合分', 'type': 'score'},
            {'key': 'stance', 'label': '配置结论', 'type': 'tag', 'tone': 'stance_tone'},
            {'key': 'quad', 'label': '象限归属', 'align': 'left'},
            {'key': 'pros', 'label': '景气分', 'digits': 1},
            {'key': 'rev', 'label': '修正分', 'digits': 1},
            {'key': 'qual', 'label': '质量分', 'digits': 1},
            {'key': 'val', 'label': '估值分', 'digits': 1},
            {'key': 'flow', 'label': '筹码分', 'digits': 1},
            {'key': 'pe26', 'label': 'CY26 PE', 'unit': '×', 'digits': 1},
            {'key': 'growth', 'label': '27E增速', 'type': 'heat', 'digits': 1},
            {'key': 'div', 'label': '股息%', 'digits': 2},
            {'key': 'top', 'label': '核心首选', 'align': 'left'},
        ], 'rows': mrows,
        'note': '数据截至 {}。估值分综合CY26E PE、3年历史PE分位与股息率；质量分综合ROE与OCF/净利现金流质量。'.format(ASOF)
    })

    # Quadrant Bubble Chart for 8 Subsectors
    qpts = []
    for s in ranked_secs:
        st_s = SECTORS[s]
        col = '#c8322b' if st_s['stance'] == '超配' else ('#2b5f8a' if st_s['stance'] == '标配偏多' else ('#a9812f' if st_s['stance'] == '战术左侧' else '#6b7580'))
        qpts.append({
            'name': s, 'x': st_s['quad_x'], 'y': st_s['quad_y'],
            'size': max(18, min(38, (st_s['div'] or 2.0) * 6.5)),
            'color': col, 'tab': st_s['id'], 'tag': st_s['stance'] + ' · ' + str(st_s['scores']['total']) + '分',
            'tip': '景气与修正: {}分 | 估值与质量: {}分<br>CY26E PE {}× | 27E增速 {} | 股息 {}%<br>首选: {}'.format(
                st_s['quad_x'], st_s['quad_y'], st_s['pe26'], pct_str(st_s['growth']), st_s['div'], '、'.join(x['name'] for x in st_s['top_picks'])),
            'clickHint': '点击气泡跳转至「' + s + '」深度研究页'
        })
    blocks.append({
        'type': 'scatter', 'id': 'ov_quad',
        'title': '★ 八大子行业「景气动量 × 估值质量」四象限配置图',
        'subtitle': '横轴=景气与预期修正分｜纵轴=估值性价比与财务质量分｜气泡大小=股息率｜右上角为最佳黄金配置区',
        'xName': '景气动量与预期修正得分 (0–100)', 'yName': '估值安全边际与财务质量得分 (0–100)',
        'xMid': 56, 'yMid': 64, 'xMin': 36, 'xMax': 74, 'yMin': 44, 'yMax': 82,
        'points': qpts, 'height': 390,
        'note': '右上象限（景气/修正强 + 估值/质量优）为高胜率配置区；左上象限（低估高质防御）适合底仓吃股息；右下象限（高弹性周期）适合左侧博弈。点击任意气泡可直达子行业页面。'
    })

    # Top Stock Picks Preview (Top 10 across entire consumer sector)
    top10 = sorted(STOCKS.values(), key=lambda x: x['scores']['total'], reverse=True)[:10]
    t10rows = []
    for i, r in enumerate(top10):
        t10rows.append({
            '_code': r['code'], 'rank': i + 1, 'name': r['name'], 'sector': r['sector'], 'sub_track': r['sub_track'],
            'score': r['scores']['total'], 'rating': r['rec']['label'], 'rat_tone': r['rec']['tone'],
            'pe26': r['years']['2026']['pe'], 'pe_pct': r['pe_pct_3y'], 'g27': r['ni_g27'],
            'roe': r['years']['2026'].get('roe') or r['latest_fin'].get('roe'),
            'ocf_ni': r['latest_fin'].get('ocf_ni'), 'div': r['div_yield'],
            'reason': r['rec']['bull'][0] if r['rec']['bull'] else r['rec']['one_liner'],
        })
    blocks.append({
        'type': 'heattable', 'title': '★ 全消费行业综合评分 TOP 10 精选标的（完整 119 股筛选见「选股建议」页）',
        'subtitle': '按 5 维综合分排序｜点击任意行进入「个股深度诊断」查看雷达图、2年K线、8年财报与多空逻辑',
        'columns': [
            {'key': 'rank', 'label': '#', 'type': 'rank'},
            {'key': 'name', 'label': '公司', 'align': 'left', 'type': 'stocklink'},
            {'key': 'sector', 'label': '子行业', 'align': 'left'},
            {'key': 'sub_track', 'label': '细分赛道', 'align': 'left'},
            {'key': 'score', 'label': '综合分', 'type': 'score'},
            {'key': 'rating', 'label': '投资建议', 'type': 'tag', 'tone': 'rat_tone'},
            {'key': 'pe26', 'label': 'CY26 PE', 'unit': '×', 'digits': 1},
            {'key': 'pe_pct', 'label': '3Y分位%', 'digits': 0},
            {'key': 'g27', 'label': '27E增速', 'type': 'heat', 'digits': 1},
            {'key': 'roe', 'label': 'ROE%', 'digits': 1},
            {'key': 'ocf_ni', 'label': 'OCF/净利', 'digits': 2},
            {'key': 'div', 'label': '股息%', 'digits': 2},
            {'key': 'reason', 'label': '核心多头逻辑', 'align': 'left'},
        ], 'rows': t10rows,
        'note': '完整 119 家标的实时筛选、四大策略组合（红利/GARP/周期反转/防雷回避）请前往顶部导航「选股建议」页面。'
    })

    # Real 1Y Return Correlation Matrix
    blocks.append({
        'type': 'corrmatrix', 'title': '八大子行业真实收益率相关系数矩阵（近1年日度收益率）',
        'subtitle': '基于 119 家成分股过去 220 个交易日等权日收益率实时计算（A类行情数据）｜替代旧版关键词主观矩阵',
        'labels': SECTOR_ORDER, 'matrix': A['corr_matrix'],
        'note': '数值越接近 1 代表同涨同跌程度越高；农林牧渔与可选消费相关性最低（约 0.3–0.5），具备良好组合分散与逆周期对冲属性。'
    })

    # Legacy Retail chart + Cycle Gauge + Falsify + Gradebox + Sourcebar
    if LEGACY.get('ov_retail'):
        blocks.append(LEGACY['ov_retail'])

    blocks.append({
        'type': 'falsify', 'title': '消费行业全局交易触发器 · 证伪清单',
        'subtitle': '当前真实读数 → 预警阈值 → 状态（用于动态调整仓位，非盲目预测）',
        'items': [
            {'sig': '社零月度同比转负', 'now': '2026-11 +0.5%', 'threshold': '连续2月同比 < 0%', 'status': '关注', 'src': '统计局 · A'},
            {'sig': 'CPI进入深度通缩', 'now': '2026-11 +0.6%', 'threshold': 'CPI同比 < -0.5% 且核心CPI下滑', 'status': '未触发', 'src': '统计局 · A'},
            {'sig': '上游成本全面反弹压缩毛利', 'now': '铝-20.5% / 纸浆-16.6% / 豆粕-17.9%', 'threshold': '铜/铝/纸浆/豆粕3M同步大涨 > +15%', 'status': '未触发', 'src': '期货主力 · A'},
            {'sig': '10Y国债利率大幅上行削弱红利', 'now': '10Y国债 {:.2f}%'.format(cgb10), 'threshold': '10Y国债突破 2.3% 且股息利差<150bp', 'status': '未触发', 'src': '中债 · A'},
            {'sig': '白酒批价与次高端去库失控', 'now': '食饮EPS修正分 37.4（承压）', 'threshold': '核心大单品批价跌破渠道成本且头部现金流转负', 'status': '关注', 'src': '东财一致预期 · B'},
            {'sig': '生猪产能去化停滞', 'now': '生猪期货 8,775元/吨 (-22.5% YoY)', 'threshold': '能繁母猪存栏连续3月回升且猪价<8,000', 'status': '关注', 'src': '大商所期货 · A'},
        ],
        'note': '当触发条件成立时，应回到对应子行业与「选股建议」页下调仓位或切换至防御红利篮子。'
    })
    blocks.append(gradebox())
    blocks.append(sourcebar())

    return {
        'id': 'overview', 'label': '总览',
        'hero': {
            'eyebrow': 'CONSUMER · INSTITUTIONAL INVESTMENT TERMINAL v3',
            'title': '消费行业研究 <em>子板块结论与个股决策终端</em>',
            'lead': '覆盖 A股 79 家 + 港股 40 家 = 119 家消费核心龙头 · 整合5年财报质量、CY26–28一致预期、3年历史估值分位、10大上游期货成本、41期社零分项(已并入宏观页)与1012只公募/南向筹码 · 直出八大子板块配置结论与逐股投资建议。',
            'kpis': [
                {'label': '覆盖核心标的', 'num': A['n_stocks'], 'digits': 0, 'unit': '家', 'sub': 'A股{} / 港股{}'.format(A['n_a'], A['n_hk'])},
                {'label': '强烈推荐 / 买入', 'value': '{} / {}家'.format(n_sbuy, n_buy), 'sub': '谨慎回避 {} 家'.format(n_avoid)},
                {'label': '全样本股息率中位', 'num': med_div_all, 'digits': 2, 'unit': '%', 'sub': 'vs 10Y国债 {:.2f}%'.format(cgb10)},
                {'label': '最新社零同比(11月)', 'num': ret11, 'digits': 1, 'unit': '%', 'sub': 'CPI +0.6% · 弱复苏'},
            ]
        },
        'blocks': blocks,
    }

# ==================== 2. PICKS / SCREENER TAB ====================
def build_picks_tab():
    blocks = []
    # 4 Model Portfolio Baskets using yeartable-style tabs (reusing yeartable component!)
    basket_defs = [
        ('dividend', '🛡 红利防御组合 (高息+强现金流)', '筛选条件：股息率 ≥ 3.5% 且 经营现金流/净利 ≥ 0.85 且 财务质量 ≥ 58分。在10Y国债1.56%环境下充当组合压舱石。'),
        ('garp', '🚀 GARP成长性价比组合', '筛选条件：CY27E净利增速 ≥ 14% 且 PEG ≤ 1.45 且 财务质量 ≥ 58分。兼顾高成长与估值安全边际。'),
        ('turnaround', '🔄 估值洼地与周期反转组合', '筛选条件：处于近3年历史PE洼地（≤25%分位）或农林牧渔/周期盈利高弹性标的，适合左侧分批博弈。'),
        ('avoid', '⚠️ 基本面防雷 / 谨慎回避清单', '触发高估值低增速、大幅业绩下修（<-15%）、现金流恶化、高负债（>75%）或低ROE陷阱的警示名单。'),
    ]
    b_years = []
    b_cols = [
        {'key': 'rank', 'label': '#', 'type': 'rank'},
        {'key': 'name', 'label': '公司', 'align': 'left', 'type': 'stocklink'},
        {'key': 'mkt', 'label': '市场', 'type': 'tag', 'tone': 'mkt_tone'},
        {'key': 'sector', 'label': '子行业', 'align': 'left'},
        {'key': 'sub_track', 'label': '细分赛道', 'align': 'left'},
        {'key': 'score', 'label': '综合分', 'type': 'score'},
        {'key': 'rating', 'label': '投资建议', 'type': 'tag', 'tone': 'rat_tone'},
        {'key': 'price', 'label': '现价', 'digits': 2},
        {'key': 'pe26', 'label': 'CY26 PE', 'unit': '×', 'digits': 1},
        {'key': 'pe_pct', 'label': '3Y分位%', 'digits': 0},
        {'key': 'g27', 'label': '27E增速', 'type': 'heat', 'digits': 1},
        {'key': 'roe', 'label': 'ROE%', 'digits': 1},
        {'key': 'ocf_ni', 'label': 'OCF/净利', 'digits': 2},
        {'key': 'div', 'label': '股息%', 'digits': 2},
        {'key': 'reason', 'label': '入选/警示逻辑', 'align': 'left'},
    ]
    for bk, blabel, bnote in basket_defs:
        rows = []
        for i, item in enumerate(PORTFOLIOS.get(bk) or []):
            rows.append({
                '_code': item['code'], 'rank': i + 1, 'name': item['name'],
                'mkt': item['mkt'], 'mkt_tone': 'hk' if item['mkt'] == '港股' else 'a',
                'sector': item['sector'], 'sub_track': item['sub_track'],
                'score': item['score'], 'rating': item['rating'], 'rat_tone': item['tone'],
                'price': item['price'], 'pe26': item['pe26'], 'pe_pct': item['pe_pct'],
                'g27': item['g27'], 'roe': item['roe'], 'ocf_ni': item['ocf_ni'],
                'div': item['div'], 'reason': item['reason'],
            })
        b_years.append({'key': bk, 'label': blabel, 'columns': b_cols, 'rows': rows, 'note': bnote})

    blocks.append({
        'type': 'yeartable', 'title': '四大实战策略组合篮子（一键切换：红利 / GARP / 洼地反转 / 防雷回避）',
        'subtitle': '完全由实时财务、估值分位与现金流规则自动生成｜点击任意行进入「个股深度诊断」',
        'years': b_years,
        'note': '组合篮子为规则化定量筛选演示（C类），实盘需结合仓位分散与流动性和个人风险承受能力。'
    })

    # Full 119-Stock Interactive Screener
    srows = []
    for r in sorted(STOCKS.values(), key=lambda x: x['scores']['total'], reverse=True):
        lf = r['latest_fin']
        y26 = r['years']['2026']
        srows.append({
            'code': r['code'], 'plain': r['plain'], 'name': r['name'],
            'mkt': '港股' if r['market'] == 'HK' else 'A股',
            'sector': r['sector'], 'sub_track': r['sub_track'],
            'score': r['scores']['total'], 'rating': r['rec']['label'], 'tone': r['rec']['tone'],
            'tags': r['rec']['tags'],
            'price': r['price'], 'pe26': y26.get('pe'), 'pe_pct': r.get('pe_pct_3y'),
            'g27': r.get('ni_g27'), 'roe': y26.get('roe') if y26.get('roe') is not None else lf.get('roe'),
            'ocf_ni': lf.get('ocf_ni'), 'div': r.get('div_yield'), 'upside': r.get('implied_upside'),
            'summary': (r['rec']['bull'][0].split('：')[0] + ('｜防:' + r['rec']['red_flags'][0] if r['rec']['red_flags'] else '')) if r['rec']['bull'] else '',
        })
    blocks.append({
        'type': 'screener', 'id': 'all_picks',
        'title': '★ 全行业 119 只消费股 · 实时选股与投资建议决策台',
        'subtitle': '支持按子行业、A/H市场、投资评级、策略标签与关键词多维筛选｜支持表头排序与 CSV 导出｜点击任意行深度诊断',
        'sectors': SECTOR_ORDER,
        'rows': srows,
        'note': '评级规则：强烈推荐(≥71分且质量≥65/估值≥58/ROE≥10%/无红灯)、买入(≥64分且质量≥56/ROE≥6%)、增持(≥56分)、中性观察(47–56分)、谨慎回避(<47分或触发重大红灯)。'
    })
    blocks.append(gradebox())

    n_sbuy = sum(1 for r in STOCKS.values() if r['rec']['code'] == 'strong_buy')
    n_buy = sum(1 for r in STOCKS.values() if r['rec']['code'] == 'buy')
    n_acc = sum(1 for r in STOCKS.values() if r['rec']['code'] == 'accumulate')
    n_avoid = sum(1 for r in STOCKS.values() if r['rec']['code'] == 'avoid')
    return {
        'id': 'picks', 'label': '投资建议',
        'hero': {
            'eyebrow': 'STOCK SCREENER & INVESTMENT RECOMMENDATIONS',
            'title': '全行业选股 <em>与逐股投资建议台</em>',
            'lead': '基于 5 维量化模型（成长25% + 财务质量25% + 估值安全25% + 预期修正15% + 筹码资金10%）叠加基本面防雷红灯规则，对 119 只消费核心股逐一给出明确投资建议与策略组合。',
            'kpis': [
                {'label': '强烈推荐', 'num': n_sbuy, 'digits': 0, 'unit': '家', 'sub': '基本面+估值+资金共振'},
                {'label': '买入评级', 'num': n_buy, 'digits': 0, 'unit': '家', 'sub': '综合性价比突出'},
                {'label': '增持 / 中性', 'value': '{} / {}家'.format(n_acc, A['n_stocks'] - n_sbuy - n_buy - n_acc - n_avoid)},
                {'label': '谨慎回避', 'num': n_avoid, 'digits': 0, 'unit': '家', 'sub': '触发防雷警示'},
            ]
        },
        'blocks': blocks,
    }

# ==================== 3. STOCKVIEW ONE-PAGER TAB ====================
def build_stockview_tab():
    return {
        'id': 'stockview', 'label': '个股透视',
        'hero': {
            'eyebrow': 'SINGLE-STOCK DEEP-DIVE ONE-PAGER',
            'title': '个股深度诊断 <em>买方一页纸</em>',
            'lead': '支持任意 119 只消费股快速切换：五维基本面雷达、核心多空逻辑与风险证伪、多锚估值区间（3Y PE中枢 + Gordon DDM + 券商目标价）、2年股价MA60、8年财报轨迹与12季度公募持仓趋势。',
        },
        'blocks': [
            {'type': 'stockview', 'id': 'main_sv'},
            sourcebar(),
        ]
    }

# ==================== 4. MACRO & COMMODITY COST HF TAB ====================
def build_macro_hf_tab():
    blocks = []
    cgb10 = (MACRO.get('CN_CGB10') or {}).get('last') or 1.56
    cpi_pts = (MACRO.get('CN_CPI_YOY') or {}).get('pts') or []
    ppi_pts = (MACRO.get('CN_PPI_YOY') or {}).get('pts') or []
    m1_pts = (MACRO.get('CN_M1_YOY') or {}).get('pts') or []
    m2_pts = (MACRO.get('CN_M2_YOY') or {}).get('pts') or []

    # 1. CPI vs PPI & Scissor Gap Chart
    if cpi_pts and ppi_pts:
        pmap = {d[:7]: v for d, v in ppi_pts}
        cmap = {d[:7]: v for d, v in cpi_pts}
        ms = sorted(set(cmap.keys()) & set(pmap.keys()))[-30:]
        cpi_v = [cmap[m] for m in ms]
        ppi_v = [pmap[m] for m in ms]
        gap_v = [round(cmap[m] - pmap[m], 2) for m in ms]
        blocks.append({
            'type': 'chart', 'id': 'mf_cpippi',
            'title': '宏观盈利剪刀差：CPI vs PPI 同比走势（下游消费毛利率领先指标）',
            'subtitle': '近30个月｜CPI-PPI 剪刀差走扩通常利好中下游必选消费毛利率扩张',
            'x': ms, 'yAxes': [{'type': 'value', 'name': '同比%'}],
            'series': [
                {'name': 'CPI同比%', 'type': 'line', 'data': cpi_v, 'color': '#c8322b', 'symbolSize': 4},
                {'name': 'PPI同比%', 'type': 'line', 'data': ppi_v, 'color': '#2b5f8a', 'symbolSize': 4},
                {'name': 'CPI−PPI剪刀差', 'type': 'bar', 'data': gap_v, 'colorBySign': True, 'barWidth': 10},
            ], 'height': 330,
            'csv': [['月份', 'CPI%', 'PPI%', 'CPI-PPI']] + [[m, c, p, g] for m, c, p, g in zip(ms, cpi_v, ppi_v, gap_v)],
            'csvName': 'macro_cpi_ppi.csv',
            'note': '来源：国家统计局（经 macro/data.json 整合，A类）。当PPI上行而CPI偏弱时，需重点筛选具备提价权的高端品牌或直接原材料跌价的细分赛道（如造纸/家电/养殖）。'
        })

    # 2. M1 vs M2 Liquidity Scissor
    if m1_pts and m2_pts:
        m1m = {d[:7]: v for d, v in m1_pts}
        m2m = {d[:7]: v for d, v in m2_pts}
        ms2 = sorted(set(m1m.keys()) & set(m2m.keys()))[-30:]
        m1_v = [m1m[m] for m in ms2]
        m2_v = [m2m[m] for m in ms2]
        mgap = [round(m1m[m] - m2m[m], 2) for m in ms2]
        blocks.append({
            'type': 'chart', 'id': 'mf_m1m2',
            'title': '流动性领先指标：M1 vs M2 同比与剪刀差（领先可选消费约 2–3 季度）',
            'subtitle': '近30个月｜M1 企稳回升（2026-10 达 +4.4%）反映企业与居民活期资金活化改善',
            'x': ms2, 'yAxes': [{'type': 'value', 'name': '同比%'}],
            'series': [
                {'name': 'M1同比%', 'type': 'line', 'data': m1_v, 'color': '#c8322b', 'symbolSize': 4},
                {'name': 'M2同比%', 'type': 'line', 'data': m2_v, 'color': '#2b5f8a', 'symbolSize': 4},
                {'name': 'M1−M2剪刀差', 'type': 'bar', 'data': mgap, 'colorBySign': True, 'barWidth': 10},
            ], 'height': 310,
            'csv': [['月份', 'M1%', 'M2%', 'M1-M2']] + [[m, a1, a2, g] for m, a1, a2, g in zip(ms2, m1_v, m2_v, mgap)],
            'csvName': 'macro_m1_m2.csv',
            'note': '来源：中国人民银行（A类）。历史上 M1-M2 剪刀差见底回升后 6–9 个月，白酒与可选消费估值往往迎来修复窗口。'
        })

    # 2b. 社零三块内容（结论 + 边际动量映射表 + 分项逐月趋势）并入 M1/M2 之后
    retail_src = os.path.join(ROOT, 'consumer', 'data', 'retail_source.json')
    if os.path.exists(retail_src):
        rs = json.load(open(retail_src, encoding='utf-8'))
        for key in ('conclusion', 'mapping', 'multichart'):
            if key in rs:
                blocks.append(json.loads(json.dumps(rs[key], ensure_ascii=False)))

    # 3. 10 Consumer Commodity Futures Cost Monitor Table + Interactive Multichart
    frows = []
    ftabs = []
    fcharts = {}
    for sym, fd in FUT.items():
        chg3 = fd.get('chg_3m')
        is_rev_driver = sym in ('LH0', 'AU0')
        if chg3 is None:
            imp = '中性'
        elif is_rev_driver:
            imp = '偏空(价格回落)' if chg3 < -5 else ('利多(价格走强)' if chg3 > 5 else '震荡中性')
        else:
            imp = '利好毛利(成本下降)' if chg3 < -3 else ('压缩毛利(成本抬升)' if chg3 > 5 else '成本温和')
        frows.append({
            'name': fd['name'], 'sym': sym, 'sector': fd['sector'], 'role': fd['role'],
            'last': fd['last'], 'unit': fd['unit'], 'date': fd['last_date'],
            'chg1m': fd['chg_1m'], 'chg3m': fd['chg_3m'], 'chg1y': fd['chg_1y'], 'imp': imp,
        })
        ftabs.append({'key': sym, 'label': fd['name'].replace('期货', '')})
        fcharts[sym] = {
            'x': [d[2:] for d in fd['dates']],
            'yAxes': [{'type': 'value', 'name': fd['unit']}],
            'series': [{'name': fd['name'] + '(' + fd['unit'] + ')', 'type': 'line', 'data': fd['closes'], 'color': '#2b5f8a', 'symbol': 'none', 'area': 0.08}],
            'note': '来源：国内主力连续期货日K（{}，A类）。{} → 影响板块：{}（{}）。近1月 {} / 近3月 {} / 近1年 {}。'.format(
                fd['last_date'], fd['name'], fd['sector'], fd['role'], pct_str(fd['chg_1m']), pct_str(fd['chg_3m']), pct_str(fd['chg_1y']))
        }

    blocks.append({
        'type': 'heattable', 'title': '★ 十大消费上游核心大宗商品期货监控看板（直接映射子行业成本与毛利）',
        'subtitle': '真实期货主力连续合约｜截至 {}｜红涨绿跌｜一眼看清各子板块成本顺风/逆风'.format(ASOF),
        'columns': [
            {'key': 'name', 'label': '期货品种', 'align': 'left'},
            {'key': 'sector', 'label': '关联子行业', 'align': 'left'},
            {'key': 'role', 'label': '传导环节', 'align': 'left'},
            {'key': 'last', 'label': '最新价', 'digits': 1},
            {'key': 'unit', 'label': '单位', 'align': 'left'},
            {'key': 'chg1m', 'label': '近1月%', 'type': 'heat', 'digits': 1},
            {'key': 'chg3m', 'label': '近3月%', 'type': 'heat', 'digits': 1},
            {'key': 'chg1y', 'label': '近1年%', 'type': 'heat', 'digits': 1},
            {'key': 'imp', 'label': '对下游盈利影响', 'align': 'left'},
        ], 'rows': frows,
        'note': '来源：上期所/大商所/郑商所主力连续合约（新浪财经，A类）。当前铝(-20.5% 3M)、豆粕(-17.9%)、铜(-13.6%)、纸浆(-16.6% YoY)显著回落，构成家电、造纸、饲料养殖的明确成本红利。'
    })

    if ftabs:
        blocks.append({
            'type': 'multichart', 'id': 'mf_fut_mc',
            'title': '上游商品期货近180交易日走势（点击标签切换 10 大品种）',
            'subtitle': '真实日度收盘价｜生猪/豆粕/玉米/黄金/铜/铝/纸浆/棉花/白糖/棕榈油',
            'tabs': ftabs, 'charts': fcharts, 'height': 340,
            'note': '点击上方品种标签切换查看近 180 个交易日走势，辅助判断各消费子行业毛利率拐点。'
        })

    # Include legacy hog long-term index chart if available
    lhf = LEGACY.get('highfreq_charts') or {}
    if 'hf_hogidx' in lhf:
        blocks.append(lhf['hf_hogidx'])
    blocks.append(sourcebar())

    return {
        'id': 'macro_hf', 'label': '宏观',
        'hero': {
            'eyebrow': 'MACRO · LIQUIDITY · RETAIL TRACKER',
            'title': '宏观消费时钟 <em>与社零分项动量监控</em>',
            'lead': '将宏观通胀剪刀差(CPI−PPI)、流动性(M1−M2)、无风险利率(10Y国债)、社零41期19分项景气动量与10大上游原材料期货实时联动，从总量到结构精准定位消费各子行业的景气拐点与毛利率变化。',
            'kpis': [
                {'label': 'CPI / PPI (11月)', 'value': '{:+.1f}% / {:+.1f}%'.format((MACRO.get('CN_CPI_YOY') or {}).get('last') or 0.6, (MACRO.get('CN_PPI_YOY') or {}).get('last') or 5.3)},
                {'label': '10Y国债收益率', 'num': cgb10, 'digits': 2, 'unit': '%', 'sub': '低利率利好红利估值'},
                {'label': '生猪期货(LH0)', 'num': (FUT.get('LH0') or {}).get('last') or 8775, 'digits': 0, 'unit': '元/吨', 'sub': '1Y ' + pct_str((FUT.get('LH0') or {}).get('chg_1y'))},
                {'label': '纸浆 / 沪铝 (3M)', 'value': '{} / {}'.format(pct_str((FUT.get('SP0') or {}).get('chg_3m')), pct_str((FUT.get('AL0') or {}).get('chg_3m'))), 'sub': '成本顺风'},
            ]
        },
        'blocks': blocks,
    }

# ==================== 5. RETAIL DATA TAB (ENHANCED LEGACY) ====================
def build_retail_tab():
    rt = LEGACY.get('retaildata_tab')
    if not rt:
        return {'id': 'retaildata', 'label': '社零分项', 'blocks': [sourcebar()]}
    # Add subsector mapping table right after KPI
    rl = A.get('retail_latest') or {}
    map_rows = []
    cat_to_sec = [
        ('粮油食品', '食品饮料 / 农林牧渔', '必选刚需底仓：伊利/海天/双汇/安琪'),
        ('烟酒', '食品饮料', '高端与区域白酒：茅台/五粮液/汾酒/古井'),
        ('饮料', '食品饮料', '软饮与现制茶饮：农夫山泉/东鹏/蜜雪/统一'),
        ('餐饮收入', '社会服务 / 食品饮料', '连锁餐饮与啤酒：海底捞/百胜/达势/燕京/华润'),
        ('化妆品', '化妆品', '国货美妆与胶原：毛戈平/上美/巨子/珀莱雅'),
        ('服装鞋帽', '纺织服装', '运动与羽绒品牌：安踏/李宁/波司登/361度'),
        ('体育娱乐', '纺织服装 / 商贸零售', '运动户外与情绪潮玩：安踏/泡泡玛特/名创'),
        ('家用电器', '家用电器', '白电与清洁出海：美的/海尔/格力/石头/科沃斯'),
        ('金银珠宝', '商贸零售', '古法与传统黄金：老铺黄金/周大福/老凤祥/潮宏基'),
        ('家具', '轻工制造', '定制与软体家居：欧派/顾家/索菲亚/匠心'),
        ('建材', '轻工制造', '地产后周期链条：民用电工(公牛)/家居卖场'),
    ]
    for cat, sec_str, reps in cat_to_sec:
        info = rl.get(cat) or {}
        map_rows.append({
            'cat': cat, 'sec': sec_str, 'latest': info.get('latest'), 'prev3': info.get('prev3'),
            'accel': info.get('accel'), 'reps': reps,
        })
    map_block = {
        'type': 'heattable', 'title': '★ 社零分项 → 消费子行业景气边际动量映射表',
        'subtitle': '最新单月同比 vs 前3月均值｜加速(>0)为红、减速(<0)为绿｜直接连接宏观社零与二级市场标的',
        'columns': [
            {'key': 'cat', 'label': '社零分项', 'align': 'left'},
            {'key': 'sec', 'label': '映射子行业', 'align': 'left'},
            {'key': 'latest', 'label': '最新同比%', 'type': 'heat', 'digits': 1},
            {'key': 'prev3', 'label': '前3期均值%', 'digits': 1},
            {'key': 'accel', 'label': '边际动量(pp)', 'type': 'heat', 'digits': 1},
            {'key': 'reps', 'label': '核心映射标的', 'align': 'left'},
        ], 'rows': map_rows,
        'note': '来源：国家统计局41期月度社零发布页（A类）。边际动量 = 最新同比 − 前3期同比均值，用于捕捉景气拐点。'
    }
    new_blocks = list(rt.get('blocks') or [])
    new_blocks.insert(2, map_block)
    return {'id': 'retaildata', 'label': '社零分项', 'hero': rt.get('hero'), 'blocks': new_blocks}

# ==================== 6. FUNDS & POSITIONING TAB (NEW!) ====================
def build_funds_tab():
    blocks = []
    qs = (FUNDS.get('meta') or {}).get('quarters') or []
    fsecs = FUNDS.get('sectors') or {}

    # 1. Sector Public Fund Holdings Trend (12 Quarters)
    colors = ['#c8322b', '#2b5f8a', '#1f8a5f', '#a9812f', '#7b61a8', '#d97706', '#0e7490', '#64748b']
    series = []
    for i, sec in enumerate(SECTOR_ORDER):
        fs = fsecs.get(sec) or {}
        series.append({'name': sec, 'type': 'line', 'data': fs.get('series_v') or [], 'color': colors[i % len(colors)], 'symbolSize': 4})
    blocks.append({
        'type': 'chart', 'id': 'fn_sec_trend',
        'title': '公募基金消费八大子行业重仓市值趋势（2023Q4–2026Q3 · 12个季度）',
        'subtitle': '1,012 只主动偏股公募基金前十大重仓汇总｜亿元｜观察机构审美变迁与筹码出清程度',
        'x': qs, 'yAxes': [{'type': 'value', 'name': '重仓市值(亿元)'}],
        'series': series, 'height': 370, 'gridLeft': 56,
        'csv': [['季度'] + SECTOR_ORDER] + [[qs[j]] + [(fsecs.get(s) or {}).get('series_v', [0]*len(qs))[j] for s in SECTOR_ORDER] for j in range(len(qs))],
        'csvName': 'consumer_fund_sector_trend.csv',
        'note': '来源：1,012 只主动公募基金季报重仓数据（jijinzhongcang，A类）。重仓市值处于12季度低分位代表筹码已充分出清，边际回升往往伴随主升行情。'
    })

    # 2. Subsector Crowding Summary Table
    srows = []
    for sec in SECTOR_ORDER:
        fs = fsecs.get(sec) or {}
        srows.append({
            '_tab': SECTOR_ID[sec], 'name': sec, 'val': fs.get('val_yi'), 'prev': fs.get('prev_val_yi'),
            'qoq': fs.get('qoq_pct'), 'npos': fs.get('n_pos'), 'dn': fs.get('dn_pos'),
            'crowd': fs.get('crowd_pct'),
            'sig': '低拥挤/出清' if (fs.get('crowd_pct') or 50) <= 30 else ('偏拥挤' if (fs.get('crowd_pct') or 50) >= 75 else '中性配置'),
        })
    srows.sort(key=lambda x: x['val'] or 0, reverse=True)
    blocks.append({
        'type': 'heattable', 'title': '八大子行业公募重仓规模、环比变化与 12 季度拥挤度分位',
        'subtitle': '2026Q3 vs 2026Q2｜点击子行业跳转深度页',
        'columns': [
            {'key': 'name', 'label': '子行业', 'align': 'left', 'type': 'sectorlink'},
            {'key': 'val', 'label': '26Q3持仓(亿)', 'digits': 1},
            {'key': 'prev', 'label': '26Q2持仓(亿)', 'digits': 1},
            {'key': 'qoq', 'label': '市值环比%', 'type': 'heat', 'digits': 1},
            {'key': 'npos', 'label': '重仓人次', 'digits': 0},
            {'key': 'dn', 'label': '人次变动', 'digits': 0},
            {'key': 'crowd', 'label': '12Q拥挤分位%', 'digits': 0},
            {'key': 'sig', 'label': '筹码状态', 'align': 'left'},
        ], 'rows': srows,
        'note': '12Q拥挤分位越低，表明当前机构配置仓位越轻、潜在增量买盘空间越大。'
    })

    # 3. Public Fund Top Holdings & Biggest Adds/Cuts in 2026Q3
    all_f = [r for r in STOCKS.values() if r['funds'].get('n', 0) > 0 or r['funds'].get('dn', 0) != 0]
    top_add = sorted(all_f, key=lambda x: x['funds'].get('dn', 0), reverse=True)[:15]
    top_cut = sorted(all_f, key=lambda x: x['funds'].get('dn', 0))[:15]
    def pack_f(lst):
        return [{
            '_code': r['code'], 'name': r['name'], 'sector': r['sector'], 'sub_track': r['sub_track'],
            'n': r['funds']['n'], 'dn': r['funds']['dn'], 'val': r['funds']['val_yi'],
            'dval': r['funds']['dval_yi'], 'crowd': r['funds']['crowd_pct'],
            'score': r['scores']['total'], 'rating': r['rec']['label'], 'rat_tone': r['rec']['tone'],
        } for r in lst]
    fcols = [
        {'key': 'name', 'label': '公司', 'align': 'left', 'type': 'stocklink'},
        {'key': 'sector', 'label': '子行业', 'align': 'left'},
        {'key': 'n', 'label': '26Q3基金数', 'digits': 0},
        {'key': 'dn', 'label': '环比增减(家)', 'digits': 0},
        {'key': 'val', 'label': '持仓市值(亿)', 'digits': 1},
        {'key': 'dval', 'label': '市值变动(亿)', 'digits': 1},
        {'key': 'crowd', 'label': '拥挤分位%', 'digits': 0},
        {'key': 'score', 'label': '综合分', 'type': 'score'},
        {'key': 'rating', 'label': '建议', 'type': 'tag', 'tone': 'rat_tone'},
    ]
    blocks.append({
        'type': 'yeartable', 'title': '2026Q3 公募基金消费股加仓 / 减仓 TOP 15（机构动向追踪）',
        'subtitle': '切换标签对比主动公募增持最多 vs 减持最多的消费标的｜点击行查看个股深度诊断',
        'years': [
            {'key': 'add', 'label': '▲ 26Q3 公募加仓 TOP 15', 'columns': fcols, 'rows': pack_f(top_add)},
            {'key': 'cut', 'label': '▼ 26Q3 公募减仓 TOP 15', 'columns': fcols, 'rows': pack_f(top_cut)},
        ]
    })

    # 4. HK Consumer Southbound & Short Selling Pressure Table
    hk_rows = []
    for r in STOCKS.values():
        if r['market'] == 'HK' and r.get('l3'):
            l = r['l3']
            hk_rows.append({
                '_code': r['code'], 'name': r['name'], 'sector': r['sector'], 'sub_track': r['sub_track'],
                'hkc': l.get('hkc'), 'hkc20': l.get('hkc20'), 'sr': l.get('sr'),
                'siPct': l.get('siPct'), 'dtc': l.get('dtc'),
                'score': r['scores']['total'], 'rating': r['rec']['label'], 'rat_tone': r['rec']['tone'],
            })
    hk_rows.sort(key=lambda x: x['hkc20'] if x['hkc20'] is not None else -99, reverse=True)
    blocks.append({
        'type': 'heattable', 'title': '港股消费核心标的：南向港股通 20 日资金流向与做空压力监控',
        'subtitle': '截至 2026-12-16｜按20日南向增持幅度排序｜识别「南向流入+低沽空」vs「高沽空拥挤」',
        'columns': [
            {'key': 'name', 'label': '港股标的', 'align': 'left', 'type': 'stocklink'},
            {'key': 'sector', 'label': '子行业', 'align': 'left'},
            {'key': 'sub_track', 'label': '细分赛道', 'align': 'left'},
            {'key': 'hkc', 'label': '港股通持股%', 'digits': 2},
            {'key': 'hkc20', 'label': '20日变动(pp)', 'type': 'heat', 'digits': 2},
            {'key': 'sr', 'label': '当日沽空比%', 'digits': 1},
            {'key': 'siPct', 'label': '累计淡仓%', 'digits': 2},
            {'key': 'dtc', 'label': '平仓天数DTC', 'digits': 1},
            {'key': 'score', 'label': '综合分', 'type': 'score'},
            {'key': 'rating', 'label': '投资建议', 'type': 'tag', 'tone': 'rat_tone'},
        ], 'rows': hk_rows,
        'note': '来源：港交所港股通持股与SFC淡仓/日度沽空数据（shared/l3-snapshot.json，A类）。沽空比 > 30% 且淡仓走高需警惕空头压制。'
    })
    blocks.append(sourcebar())

    tot_f_val = round(sum((fsecs.get(s) or {}).get('val_yi') or 0 for s in SECTOR_ORDER), 1)
    return {
        'id': 'funds', 'label': '资金筹码',
        'hero': {
            'eyebrow': 'INSTITUTIONAL FLOWS & POSITIONING',
            'title': '资金与筹码 <em>公募重仓 + 港股通 + 沽空</em>',
            'lead': '机构筹码决定弹性上限与回撤下限：整合 1,012 只主动公募基金 12 个季度持仓变迁、港股通南向 20 日净流向与香港做空比例，立体刻画消费股交易结构。',
            'kpis': [
                {'label': '样本公募重仓消费总计', 'num': tot_f_val, 'digits': 0, 'unit': '亿元', 'sub': '2026Q3 (1,012只基金)'},
                {'label': '持仓覆盖消费标的', 'num': len(all_f), 'digits': 0, 'unit': '家', 'sub': '含A/H双市场'},
                {'label': '港股通监控标的', 'num': len(hk_rows), 'digits': 0, 'unit': '家', 'sub': '含南向流向与沽空比'},
                {'label': '数据截止', 'value': '26Q3 / 12-16', 'sub': '季报 + 日度高频'},
            ]
        },
        'blocks': blocks,
    }

# ==================== 7. EIGHT SUBSECTOR DEEP-DIVE TABS ====================
SUBSECTOR_TRIGGERS = {
    '食品饮料': [('白酒批价破位', '高端/次高端批价承压', '核心单品批价跌破渠道成本线', '关注', '产业调研·B/C'),
                 ('大众品成本抬升', '白糖+1.7% / 棕榈油+10.9% YoY', '包材/油脂/糖价同比大涨>20%', '关注', '期货主力·A'),
                 ('社零餐饮加速', '餐饮同比温和修复', '社零餐饮连续2月同比>5%', '未触发', '统计局·A')],
    '家用电器': [('铜铝成本反弹', '沪铝-20.5% / 沪铜-13.6% (3M)', '铜铝价格3个月反弹>15%', '未触发', '上期所·A'),
                 ('以旧换新补贴退坡', '内需高基数消化中', '社零家电连续2季同比<-8%', '关注', '统计局·A'),
                 ('海外关税升级', '海外产能布局对冲', '欧美对东南亚/墨西哥产能加征关税', '关注', '政策追踪·B')],
    '纺织服装': [('郑棉大幅涨价', '郑棉15,335元/吨 (-4.4% 3M)', '棉价突破17,500元/吨', '未触发', '郑商所·A'),
                 ('运动品牌库存反弹', '库销比趋于健康', '头部品牌库销比回升>5个月', '未触发', '公司公告·A'),
                 ('外需代工砍单', '运动制造订单稳健', '海外核心客户库存同比转增>15%', '关注', '品牌财报·A')],
    '商贸零售': [('金价急跌冲击珠宝', '沪金797.5元/克 (-15.2% 3M)', '金价跌幅扩大导致珠宝加盟商去库', '关注', '上期所·A'),
                 ('平台电商补贴战升级', '局部即时零售竞争激烈', '头部平台核心利润率单季下滑>3pp', '关注', '公司季报·A'),
                 ('潮玩出海增速放缓', '泡泡玛特/名创高增', '海外同店或开店增速降至<15%', '未触发', '公司公告·A')],
    '化妆品': [('大促流量成本失控', '抖音渠道竞争加剧', '龙头销售费用率连续2季同比+3pp', '关注', '公司季报·A'),
               ('核心大单品生命周期见顶', '彩妆/重组胶原领跑', '主力品牌GMV连续2季同比负增', '关注', '三方数据·B'),
               ('社零美妆转负', '10月社零化妆品 +2.8%', '社零化妆品连续2月同比<0%', '未触发', '统计局·A')],
    '社会服务': [('酒店RevPAR持续下行', '商务需求温和修复', '头部酒店集团RevPAR连续2季同比<-5%', '关注', '公司经营数据·A'),
                 ('餐饮同店客单价下滑', '性价比消费趋势延续', '头部连锁餐饮翻台率/同店下滑>8%', '关注', '公司公告·A'),
                 ('离岛免税客流企稳', '免税仍处消化期', '海南离岛免税月度销售额同比转正', '未触发', '海关总署·A')],
    '轻工制造': [('纸浆价格反转大涨', '纸浆4,592元/吨 (-16.6% YoY)', '纸浆期货突破5,800元/吨压缩纸企毛利', '未触发', '上期所·A'),
                 ('地产竣工持续探底', '社零家具 -2.6% / 建材 -11.2%', '商品房竣工累计跌幅扩大至<-25%', '关注', '统计局·A'),
                 ('美国家居补库停滞', '出口家居订单具韧性', '美国成屋销售与家具进口连续转负', '未触发', '海关/宏调·A')],
    '农林牧渔': [('生猪产能去化停滞', '生猪期货 8,775元/吨 (-22.5% YoY)', '能繁母猪存栏连续3月回升', '关注', '农业部/大商所·A'),
                 ('饲料原料大涨', '豆粕-17.9% / 玉米-2.3% (3M)', '玉米+豆粕同步大涨推升完全成本>15元/kg', '未触发', '大商所·A'),
                 ('猪价反转突破成本线', '行业仍处磨底区间', '生猪均价连续4周站稳14元/kg以上', '未触发', '大商所/搜猪·A')],
}

def build_subsector_tab(sec):
    st_s = SECTORS[sec]
    rows = sec_stocks(sec)
    sc = st_s['scores']
    blocks = []

    # 1. Subsector Conclusion Thesis Card
    top_str = '、'.join('{}（{} {}分）'.format(x['name'], x['rating'], x['score']) for x in st_s['top_picks'])
    avoid_str = ('、'.join('{}（{} {}分）'.format(x['name'], x['rating'], x['score']) for x in st_s['avoid_list'])) if st_s['avoid_list'] else '暂无强警示标的'
    blocks.append({
        'type': 'thesis', 'title': '{} · 子行业投资结论与五维评估（综合 {} 分）'.format(sec, sc['total']),
        'subtitle': '象限：{} ｜ 样本 {} 家 ｜ CY26E PE中位 {}×（3Y分位 {}%）｜ 股息中位 {}%'.format(
            st_s['quadrant'], st_s['n'], st_s['pe26'], st_s['pe_pct'], st_s['div']),
        'stance': '{} · {}分'.format(st_s['stance'], sc['total']), 'stanceTone': st_s['tone'],
        'summary': (
            '<p><b>投资结论：</b>给予<b>{}「{}」</b>评级（五维得分：景气{} / 修正{} / 质量{} / 估值{} / 筹码{}）。'
            '当前板块 CY26E PE 中位 <b>{}×</b>（CY27E 降至 <b>{}×</b>），一致预期 27E 净利增速中位 <b>{}</b>，ROE 中位 <b>{}%</b>，现金流 OCF/净利中位 <b>{}×</b>，股息率中位 <b>{}%</b>。</p>'
            '<p><b>首选标的：</b>{} ｜ <b>谨慎/规避关注：</b>{}</p>'
        ).format(sec, st_s['stance'], sc['pros'], sc['rev'], sc['qual'], sc['val'], sc['flow'],
                 st_s['pe26'], st_s['pe27'], pct_str(st_s['growth']), st_s['roe'], st_s['ocf_ni'], st_s['div'],
                 top_str, avoid_str),
        'points': [
            {'k': '景气动量 ({}分)'.format(sc['pros']), 'v': '对应社零分项最新同比 <b>{}</b>，27E净利一致预期中位增速 <b>{}</b>，上游成本期货3M综合顺风度 <b>{}</b>。'.format(pct_str(st_s['retail_yoy']), pct_str(st_s['growth']), pct_str(st_s['cost_tailwind'])), 'src': '统计局 / 期货 / 一致预期 · A/B'},
            {'k': '财务质量 ({}分)'.format(sc['qual']), 'v': '行业 ROE 中位 <b>{}%</b>，毛利率中位 <b>{}%</b>，经营现金流/净利中位 <b>{}×</b>，盈利含金量与抗风险能力清晰可查。'.format(st_s['roe'], st_s['gm'], st_s['ocf_ni']), 'src': '东财5年财报库 · A'},
            {'k': '估值与分红 ({}分)'.format(sc['val']), 'v': 'CY26E PE 中位 <b>{}×</b>（近3年 <b>{}%</b> 分位），股息率中位 <b>{}%</b>（高于10Y国债 <b>{}pp</b>）。'.format(st_s['pe26'], st_s['pe_pct'], st_s['div'], pct_str(st_s['div_spread']).replace('%', '')), 'src': '东财估值与分红 · A'},
            {'k': '预期修正与筹码 ({}/{}分)'.format(sc['rev'], sc['flow']), 'v': '2026E EPS 上修 {} 家 / 下修 {} 家；26Q3 公募重仓市值 <b>{} 亿元</b>（环比 {}，12Q拥挤度 {}%）。'.format(st_s['rev_up'], st_s['rev_dn'], st_s['fund_val'], pct_str(st_s['fund_qoq']), st_s['fund_crowd']), 'src': '东财F10 / 1012只公募季报 · A/B'},
        ],
        'pillars': [],
        'note': '点击下方表格或气泡图中的任意公司，可直接跳转至「个股深度诊断」查看该股完整财务体检、估值锚与操作策略。'
    })

    # 2. Sub-Track Breakdown Table (CRITICAL for buy-side consumer research!)
    trows = []
    for tk in st_s['tracks']:
        trows.append({
            'track': tk['track'], 'n': tk['n'], 'score': tk['score'],
            'stance': tk['stance'], 'stance_tone': 'p-buy' if '超配' in tk['stance'] else ('p-sell' if '回避' in tk['stance'] else 'p-hold'),
            'pe26': tk['pe26'], 'g27': tk['g27'], 'roe': tk['roe'], 'div': tk['div'],
            'leader': '{} ({}分)'.format(tk['leader'], tk['leader_score']),
        })
    blocks.append({
        'type': 'heattable', 'title': '★ {} · 细分赛道拆解与配置排序（拒绝大类一刀切）'.format(sec),
        'subtitle': '按细分赛道内样本平均综合分排序｜揭示板块内部高景气与承压赛道的真实分化',
        'columns': [
            {'key': 'track', 'label': '细分赛道', 'align': 'left'},
            {'key': 'n', 'label': '样本数', 'digits': 0},
            {'key': 'score', 'label': '赛道均分', 'type': 'score'},
            {'key': 'stance', 'label': '赛道建议', 'type': 'tag', 'tone': 'stance_tone'},
            {'key': 'pe26', 'label': 'CY26 PE中位', 'unit': '×', 'digits': 1},
            {'key': 'g27', 'label': '27E增速中位', 'type': 'heat', 'digits': 1},
            {'key': 'roe', 'label': 'ROE中位%', 'digits': 1},
            {'key': 'div', 'label': '股息中位%', 'digits': 2},
            {'key': 'leader', 'label': '赛道最高分龙头', 'align': 'left'},
        ], 'rows': trows,
        'note': '消费子行业内部商业模式差异巨大，应先选对高景气/高壁垒细分赛道，再精选赛道内高评分龙头。'
    })

    # 3. Valuation vs Growth Scatter Bubble Chart for this Subsector
    spts = []
    for r in rows:
        pe = r['years']['2026'].get('pe')
        g = r.get('ni_g27')
        if pe and 0 < pe < 65 and g is not None and -40 < g < 120:
            spts.append({
                'name': r['name'], 'x': pe, 'y': g,
                'size': max(14, min(36, 12 + (r.get('div_yield') or 0) * 3.5)),
                'color': RATING_COLOR.get(r['rec']['code'], '#2b5f8a'),
                'stockCode': r['code'], 'tag': '{} · {}分'.format(r['rec']['label'], r['scores']['total']),
                'tip': '细分赛道: {}<br>CY26E PE {}× (3Y分位 {}%) | 27E净利增速 {}<br>ROE {}% | OCF/净利 {}× | 股息 {}%'.format(
                    r['sub_track'], pe, r['pe_pct_3y'], pct_str(g), r['years']['2026'].get('roe') or r['latest_fin'].get('roe'), r['latest_fin'].get('ocf_ni'), r['div_yield']),
                'clickHint': '点击气泡打开「' + r['name'] + '」深度诊断一页纸'
            })
    if len(spts) >= 3:
        blocks.append({
            'type': 'scatter', 'id': SECTOR_ID[sec] + '_scatter',
            'title': '{} · 个股「估值(PE) × 成长(27E增速) × 股息」性价比气泡图'.format(sec),
            'subtitle': '横轴=CY26E PE(越左越便宜)｜纵轴=CY27E净利增速(越上越快)｜气泡大小=股息率｜颜色=投资评级（左上角最优）',
            'xName': 'CY2026E PE (倍，越低越便宜)', 'yName': 'CY2027E 归母净利增速 (%)',
            'xMid': st_s['pe26'] or 18, 'yMid': st_s['growth'] or 12,
            'points': spts, 'height': 360,
            'note': '红=强烈推荐/买入，蓝=增持，灰=中性，绿=谨慎回避。左上象限（低PE + 高增速）与大尺寸气泡（高股息）代表最高性价比。点击气泡直达个股诊断！'
        })

    # 4. Main CY26/27/28 Consensus & Recommendation Yeartable
    blocks.append(build_yeartable(
        '{} · 核心公司全维度财务、估值与投资建议表（CY2026–28E）'.format(sec),
        '按综合分排序｜含细分赛道、3年PE分位、ROE、毛利率、OCF/净利与明确评级｜点击行直达个股诊断',
        rows
    ))

    # 5. Financial Quality & Cashflow Forensic Table (NEW!)
    qrows = []
    for r in rows:
        lf = r['latest_fin']
        qrows.append({
            '_code': r['code'], 'name': r['name'], 'sub_track': r['sub_track'],
            'period': lf.get('period') or '—',
            'rev_yoy': lf.get('rev_yoy'), 'ni_yoy': lf.get('ni_yoy'),
            'gm': lf.get('gm'), 'nm': lf.get('nm'), 'roe': lf.get('roe'),
            'ocf_ni': lf.get('ocf_ni'), 'inv': lf.get('inv_days'), 'ar': lf.get('ar_days'),
            'debt': lf.get('debt_ratio'), 'fcf_y': lf.get('fcf_yield'),
        })
    blocks.append({
        'type': 'heattable', 'title': '{} · 历史财务质量与现金流防雷体检表（A类真实财报）'.format(sec),
        'subtitle': '毛利率/净利率/ROE + 经营现金流/净利(OCF/NI) + 存货与应收周转天数 + 负债率｜识别真白马与假利润',
        'columns': [
            {'key': 'name', 'label': '公司', 'align': 'left', 'type': 'stocklink'},
            {'key': 'sub_track', 'label': '赛道', 'align': 'left'},
            {'key': 'period', 'label': '最新财报', 'align': 'left'},
            {'key': 'rev_yoy', 'label': '营收YOY%', 'type': 'heat', 'digits': 1},
            {'key': 'ni_yoy', 'label': '净利YOY%', 'type': 'heat', 'digits': 1},
            {'key': 'gm', 'label': '毛利率%', 'digits': 1},
            {'key': 'nm', 'label': '净利率%', 'digits': 1},
            {'key': 'roe', 'label': 'ROE%', 'digits': 1},
            {'key': 'ocf_ni', 'label': 'OCF/净利', 'digits': 2},
            {'key': 'inv', 'label': '存货天数', 'digits': 0},
            {'key': 'ar', 'label': '应收天数', 'digits': 0},
            {'key': 'debt', 'label': '负债率%', 'digits': 1},
        ], 'rows': qrows,
        'note': '来源：东财A股/港股F10历史财报库（A类）。消费股核心防雷红线：非周期类公司 OCF/净利长期 < 0.7 或 存货/应收周转天数异常攀升需高度警惕渠道压货风险。'
    })

    # 6. FIXED Dual-Anchor Valuation Table (Gordon DDM + 3Y PE Anchor + Broker Target)
    vrows = []
    for r in rows:
        ddm = r.get('ddm') or {}
        vrows.append({
            '_code': r['code'], 'name': r['name'], 'price': r['price'],
            'pe26': r['years']['2026']['pe'], 'pe_med': r.get('pe_med_3y'), 'pe_pct': r.get('pe_pct_3y'),
            'pe_fair': r.get('pe_fair_px'), 'div': r.get('div_yield'),
            'ddm_dps': ddm.get('dps'), 'ddm_fair': ddm.get('fair'), 'ddm_up': ddm.get('upside'),
            'tp': r.get('target_price'), 'upside': r.get('implied_upside'),
            'rating': r['rec']['label'], 'rat_tone': r['rec']['tone'],
        })
    blocks.append({
        'type': 'heattable', 'title': '{} · 多锚估值检验（已修复 Gordon DDM + 3年PE中枢 + 券商目标价）'.format(sec),
        'subtitle': 'DDM采用真实每股股息 DPS×(1+g)/(r−g)，r=8.5%、g=1.5%~4.5%｜交叉验证安全边际',
        'columns': [
            {'key': 'name', 'label': '公司', 'align': 'left', 'type': 'stocklink'},
            {'key': 'price', 'label': '现价', 'digits': 2},
            {'key': 'pe26', 'label': 'CY26 PE', 'unit': '×', 'digits': 1},
            {'key': 'pe_med', 'label': '3Y中位PE', 'unit': '×', 'digits': 1},
            {'key': 'pe_pct', 'label': '3Y分位%', 'digits': 0},
            {'key': 'pe_fair', 'label': 'PE中枢锚', 'digits': 2},
            {'key': 'div', 'label': '股息%', 'digits': 2},
            {'key': 'ddm_dps', 'label': '真实DPS', 'digits': 2},
            {'key': 'ddm_fair', 'label': 'DDM合理价', 'digits': 2},
            {'key': 'ddm_up', 'label': 'DDM空间%', 'type': 'heat', 'digits': 1},
            {'key': 'tp', 'label': '券商目标价', 'digits': 2},
            {'key': 'upside', 'label': '综合空间%', 'type': 'heat', 'digits': 1},
            {'key': 'rating', 'label': '建议', 'type': 'tag', 'tone': 'rat_tone'},
        ], 'rows': vrows,
        'note': '彻底修复旧版以 EPS×股息率 误算 DPS 的缺陷，现改用真实每股现金派息 DPS（A股FY2025/24实际派息，港股TTM DPS）测算，仅对股息率≥1.5%标的展示 DDM。C类估值测算，不构成目标价承诺。'
    })

    # 7. EPS Revision & Analyst Ratings (Side-by-side grid2)
    rev_rows = []
    for r in rows:
        if r.get('eps_rev_chg') is not None:
            rev_rows.append({
                '_code': r['code'], 'name': r['name'],
                'first': r.get('eps_rev_first'), 'latest': r.get('eps_rev_latest'),
                'chg': r['eps_rev_chg'], 'm': r.get('eps_rev_months'),
                'dir': '上修' if r['eps_rev_chg'] > 0.5 else ('下修' if r['eps_rev_chg'] < -0.5 else '持平'),
            })
    rev_rows.sort(key=lambda x: x['chg'], reverse=True)

    rat_rows = []
    for r in rows:
        rt = r.get('rating') or {}
        if rt.get('total'):
            rat_rows.append({
                '_code': r['code'], 'name': r['name'], 'mkt': '港股' if r['market'] == 'HK' else 'A股',
                'label': rt['label'], 'tot': rt['total'], 'buy': rt['buy'] + rt.get('add', 0),
                'neu': rt['neutral'], 'sell': rt['sell'], 'bull': rt['bull_pct'],
            })
    rat_rows.sort(key=lambda x: x['tot'], reverse=True)

    blocks.append({
        'type': 'grid2', 'blocks': [
            {
                'type': 'heattable', 'title': '{} · A股 2026E EPS 一致预期修正'.format(sec),
                'subtitle': '首期→最新月度均值｜上修 {} / 下修 {} 家'.format(st_s['rev_up'], st_s['rev_dn']),
                'columns': [
                    {'key': 'name', 'label': '公司', 'align': 'left', 'type': 'stocklink'},
                    {'key': 'first', 'label': '首期EPS', 'digits': 2},
                    {'key': 'latest', 'label': '最新EPS', 'digits': 2},
                    {'key': 'chg', 'label': '修正%', 'type': 'heat', 'digits': 1},
                    {'key': 'dir', 'label': '方向', 'align': 'left'},
                ], 'rows': rev_rows,
                'note': '来源：东财F10券商预测明细按月聚合（B类）。'
            },
            {
                'type': 'heattable', 'title': '{} · A/H 机构评级覆盖分布'.format(sec),
                'subtitle': 'A股东财近6月 + 港股ETNet券商评级',
                'columns': [
                    {'key': 'name', 'label': '公司', 'align': 'left', 'type': 'stocklink'},
                    {'key': 'label', 'label': '综合评级', 'align': 'left'},
                    {'key': 'tot', 'label': '机构数', 'digits': 0},
                    {'key': 'buy', 'label': '看多', 'digits': 0},
                    {'key': 'neu', 'label': '中性', 'digits': 0},
                    {'key': 'bull', 'label': '看多%', 'digits': 0},
                ], 'rows': rat_rows,
                'note': '包含A股与港股双市场机构评级，看多=(买入+增持)/总评级。'
            },
        ]
    })

    # 8. Subsector Falsification Checklist + Sourcebar
    trs = [{'sig': a, 'now': b, 'threshold': c, 'status': d, 'src': e} for a, b, c, d, e in SUBSECTOR_TRIGGERS.get(sec, [])]
    blocks.append({
        'type': 'falsify', 'title': '{} · 核心证伪与反转触发器'.format(sec),
        'subtitle': '盯紧核心先行变量，一旦触发阈值立即重估配置等级',
        'items': trs,
        'note': '触发器与阈值为买方研究纪律预案（C类），与实时数据持续对照。'
    })
    blocks.append(sourcebar())

    return {
        'id': SECTOR_ID[sec], 'label': sec,
        'hero': {
            'eyebrow': '{} · SUB-SECTOR INVESTMENT CONCLUSION'.format(SECTOR_EN[sec].upper()),
            'title': '{} <em>{} · {}分</em>'.format(sec, st_s['stance'], sc['total']),
            'lead': '细分赛道拆解 × 五维打分 × 历史财务质量防雷 × 修复后多锚估值 × 个股明确投资建议。覆盖 {} 家核心标的，首选：{}。'.format(
                st_s['n'], '、'.join(x['name'] for x in st_s['top_picks'])),
            'kpis': [
                {'label': '板块配置结论', 'value': '{} ({}分)'.format(st_s['stance'], sc['total']), 'sub': st_s['quadrant']},
                {'label': 'CY26E / 27E PE中位', 'value': '{}× / {}×'.format(st_s['pe26'], st_s['pe27']), 'sub': '3Y分位 {}%'.format(st_s['pe_pct'])},
                {'label': '27E净利增速中位', 'num': st_s['growth'], 'digits': 1, 'unit': '%', 'sub': 'ROE中位 {}%'.format(st_s['roe'])},
                {'label': '股息率中位', 'num': st_s['div'], 'digits': 2, 'unit': '%', 'sub': 'OCF/净利 {}×'.format(st_s['ocf_ni'])},
            ]
        },
        'blocks': blocks,
    }

# ==================== 8. FRAMEWORK TAB ====================
def build_framework_tab():
    blocks = [
        {
            'type': 'prose', 'title': '消费行业股票研究框架 v3（从数据到投资结论的完整闭环）',
            'html': (
                '<p><b>1 · 自上而下（决定子行业超配/低配）：</b>追踪<b>宏观消费时钟</b>（社零19分项动量、CPI−PPI剪刀差、M1−M2流动性、10Y国债收益率）与<b>10大上游期货成本</b>（生猪/豆粕/玉米/金/铜/铝/纸浆/棉/糖/棕榈油），'
                '将八大子行业定量拆解为 5 个维度（景气动量 25% + 盈利修正 20% + 财务质量 20% + 估值性价比 20% + 筹码资金 15%），投射至「景气 × 估值质量」四象限，杜绝主观拍脑袋配置。</p>'
                '<p><b>2 · 细分赛道拆解（拒绝大类一刀切）：</b>同一一级行业内商业模式截然不同（如商贸零售包含高壁垒出海IP潮玩、平台电商、黄金珠宝与承压传统商超；食品饮料包含高端白酒与软饮零食）。'
                '本站为全部 119 只标的打上精准细分赛道标签，先比赛道景气与壁垒，再选赛道内最优标的。</p>'
                '<p><b>3 · 自下而上（决定个股买卖评级）：</b>彻底补齐消费研究最核心的<b>5年真实历史财务质量</b>（ROE、毛利率、净利率、经营现金流/净利 OCF/NI、存货与应收周转天数、资产负债率、FCF）与<b>真实3年估值分位</b>，'
                '统一对齐 A/H 股 CY2026–28E 一致预期（港股已按财年对齐并折算港元），修复 Gordon DDM 公式并与 3Y PE 中枢、券商目标价构建三锚估值验证。</p>'
                '<p><b>4 · 消费股基本面防雷红线（一票降级机制）：</b>无论静态 PE 多低，只要触发重大红灯——如非周期股 OCF/净利 < 0.45（利润无现金支撑）、2026E 一致预期大幅下修 > 15%、资产负债率 > 75%、ROE < 5% 价值陷阱、港股沽空比 > 32% 或持续亏损无清晰拐点——模型将自动降级或列入「谨慎回避」警示清单。</p>'
            )
        },
        {
            'type': 'table', 'title': '个股五维评分权重与投资建议评级标准（100% 透明可复现）',
            'subtitle': '总分 = Σ(维度得分 × 权重)，叠加防雷红灯一票否决规则',
            'columns': [
                {'key': 'dim', 'label': '评分维度 / 评级', 'align': 'left'},
                {'key': 'w', 'label': '权重 / 门槛', 'align': 'left'},
                {'key': 'metrics', 'label': '核心计算指标（全部来自真实抓取数据）', 'align': 'left'},
                {'key': 'logic', 'label': '买方消费研究逻辑', 'align': 'left'},
            ],
            'rows': [
                {'dim': '① 成长动能', 'w': '25%', 'metrics': 'CY27E净利增速(45%) + CY28E增速(20%) + 最新财报营收/净利YOY(35%)', 'logic': '区分真成长、稳健复利与周期困境反转'},
                {'dim': '② 财务与现金流质量', 'w': '25%', 'metrics': 'ROE(38%) + 经营现金流/净利 OCF/NI(28%) + 相对同业毛利率(18%) + 负债率(16%)', 'logic': '消费白马最核心护城河检验，过滤渠道压货与假利润'},
                {'dim': '③ 估值与安全边际', 'w': '25%', 'metrics': '3年PE分位(26%) + 绝对PE(22%) + 股息率(20%) + PEG(18%) + 多锚隐含空间(14%)', 'logic': '在1.56%无风险利率下量化估值赔率与红利底线'},
                {'dim': '④ 预期修正与共识', 'w': '15%', 'metrics': 'A股EPS26月度修正幅度 + 港股券商目标价空间 + 机构看多度 + 实际盈利动量', 'logic': '捕捉基本面边际改善与卖方一致预期上修趋势'},
                {'dim': '⑤ 筹码资金与技术', 'w': '10%', 'metrics': '1012只公募26Q3加减仓与12Q拥挤分位 + 港股通20日流向 + 沽空比 + 3M趋势', 'logic': '避开机构过度拥挤踩踏，寻找低拥挤+资金流入共振'},
                {'dim': '评级：强烈推荐', 'w': '≥71分且无红灯', 'metrics': '同时要求：财务质量≥65、估值分≥58、ROE≥10%', 'logic': '基本面、估值与景气三重共振的核心重仓标的'},
                {'dim': '评级：买入', 'w': '64–70.9分', 'metrics': '同时要求：财务质量≥56、ROE≥6%、无严重红灯', 'logic': '综合性价比突出，逢回调分批配置'},
                {'dim': '评级：增持 / 中性', 'w': '56–63.9 / 47–55.9', 'metrics': '增持为稳健底仓/结构持有；中性为等待催化剂', 'logic': '控制组合节奏，不盲目追高也不随意割肉'},
                {'dim': '评级：谨慎回避', 'w': '<47分或重大红灯', 'metrics': '持续亏损无拐点 / 预期大跌 / 现金流恶化 / 高债高估', 'logic': '坚决规避基本面恶化与价值陷阱'},
            ]
        },
        gradebox(),
        sourcebar(),
    ]
    return {
        'id': 'framework', 'label': '方法论',
        'hero': {
            'eyebrow': 'METHODOLOGY & SCORING ENGINE v3',
            'title': '研究框架 <em>与量化基本面决策体系</em>',
            'lead': '告别“数据堆砌无结论”与“拍脑袋给评级”：把宏观、社零、上游成本、5年财报质量、估值分位与机构筹码统一进透明可验证的买方决策框架。',
            'kpis': [
                {'label': '打分维度', 'num': 5, 'digits': 0, 'unit': '维'},
                {'label': '防雷红线', 'num': 7, 'digits': 0, 'unit': '项'},
                {'label': '估值锚数', 'num': 3, 'digits': 0, 'unit': '重'},
                {'label': '数据分级', 'num': 3, 'digits': 0, 'unit': '级 (A/B/C)'},
            ]
        },
        'blocks': blocks,
    }

# ==================== 9. COMPACT STOCK DETAILS FOR STOCKVIEW ====================
def build_stock_details():
    out = {}
    for c, r in STOCKS.items():
        lf = r['latest_fin']
        km = r['kline']
        fd = r['funds']
        # 8Y financial timeline: up to 5 annual actuals + CY26E/27E/28E consensus
        fyr, frev, fni, fgm = [], [], [], []
        for h in (r.get('hist_annual') or [])[-5:]:
            fyr.append('FY' + h['date'][2:4])
            frev.append(h.get('rev'))
            fni.append(h.get('ni'))
            fgm.append(h.get('gm'))
        for yr in ('2026', '2027', '2028'):
            yy = r['years'][yr]
            fyr.append(yr[2:] + 'E')
            frev.append(yy.get('rev'))
            fni.append(yy.get('ni'))
            fgm.append(None)

        out[c] = {
            'code': c, 'plain': r['plain'], 'name': r['name'], 'mkt': r['market'],
            'sector': r['sector'], 'sub_track': r['sub_track'],
            'price': r['price'], 'chg': r['chg'], 'mcap': r['mcap'],
            'ytd': km.get('ytd'), 'dd52': km.get('dd52'),
            'scores': r['scores'], 'rec': r['rec'],
            'pe_pct': r.get('pe_pct_3y'), 'pe_med': r.get('pe_med_3y'), 'pe_fair': r.get('pe_fair_px'),
            'g27': r.get('ni_g27'), 'peg': r.get('peg'),
            'div': r.get('div_yield'), 'div_sp': r.get('div_spread'), 'payout': r.get('payout'),
            'ddm': r.get('ddm'), 'tp': r.get('target_price'), 'tp_up': r.get('target_upside'),
            'upside': r.get('implied_upside'),
            'rev_chg': r.get('eps_rev_chg'),
            'bull': (r.get('rating') or {}).get('bull_pct'), 'rn': (r.get('rating') or {}).get('total'),
            'y26': {'pe': r['years']['2026'].get('pe'), 'roe': r['years']['2026'].get('roe')},
            'y27': {'pe': r['years']['2027'].get('pe')},
            'y28': {'pe': r['years']['2028'].get('pe')},
            'lf': {
                'gm': lf.get('gm'), 'nm': lf.get('nm'), 'roe': lf.get('roe'),
                'ocf_ni': lf.get('ocf_ni'), 'fcf': lf.get('fcf'), 'debt': lf.get('debt_ratio'),
                'inv': lf.get('inv_days'), 'ar': lf.get('ar_days'),
            },
            'fn': fd.get('n'), 'fdn': fd.get('dn'),
            'fser': fd.get('series_v'), 'fnser': fd.get('series_n'),
            'l3': r.get('l3'),
            'seg': r.get('segments'),
            'kd': [d[2:] for d in (km.get('chart_dates') or [])],
            'kc': km.get('chart_close') or [],
            'kma': km.get('chart_ma60') or [],
            'fyr': fyr, 'frev': frev, 'fni': fni, 'fgm': fgm,
        }
    return out

def main():
    tabs = [
        build_overview(),
        build_picks_tab(),
        build_stockview_tab(),
        build_macro_hf_tab(),
        # 社零分项已并入宏观页（build_macro_hf_tab 内），不再单列标签页
        build_funds_tab(),
    ]
    for sec in SECTOR_ORDER:
        tabs.append(build_subsector_tab(sec))
    tabs.append(build_framework_tab())

    META = {
        'name': '消费板块研究终端 v3',
        'en': 'Consumer Sector Investment Terminal',
        'desc': 'A+H 119家消费行业深度研究与投资决策终端：八大子行业定量打分结论、119只个股多维评级与深度一页纸、5年真实财报质量、10大上游成本期货、41期社零分项（已并入宏观页）与公募/南向筹码监控。',
        'asof': ASOF, 'updated': ASOF,
        'footerIntro': '消费行业专业股票研究与投资决策终端（v3），打通「宏观·流动性·社零分项 → 八大子行业五维定量结论 → 119只A/H核心股逐股深度诊断与投资建议」全链路。',
        'sources': [
            {'name': '腾讯证券行情与日K', 'url': 'https://qt.gtimg.cn', 'note': 'A/H 119股行情+500日K线'},
            {'name': '东方财富DataCenter/F10', 'note': 'A/H 5年财报、现金流、分红、一致预期与3Y估值分位'},
            {'name': '经济通 ETNet', 'note': '港股券商一致预期与目标价'},
            {'name': '国家统计局 & 新浪期货', 'note': '41期社零分项、CPI/PPI/M1-M2、10大上游期货'},
            {'name': '公募季报与港股通', 'note': '1012只公募12Q重仓 + 南向资金/沽空'},
        ],
        'updateNote': '行情与期货更新至 {}；A股财报至2026Q3、港股至2026H1；公募重仓至2026Q3；港股通至2026-12-16。'.format(ASOF),
        'quoteNote': 'A股人民币、港股港元，市值不跨币种加总；港股一致预期统一折算港元；涨=红、跌=绿（A股习惯）。',
        'disclaimer': '网站内定量评分、估值锚与投资建议评级均属于基于公开数据的研究模型输出（C类），仅供研究参考，不构成个性化投资建议。',
        'version': '3.0',
    }

    def sanitize(obj):
        if isinstance(obj, float):
            return None if (math.isnan(obj) or math.isinf(obj)) else obj
        if isinstance(obj, list):
            return [sanitize(x) for x in obj]
        if isinstance(obj, dict):
            return {k: sanitize(v) for k, v in obj.items()}
        return obj

    D = sanitize({
        'meta': META,
        'sectorOrder': SECTOR_ORDER,
        'fundQuarters': (FUNDS.get('meta') or {}).get('quarters') or [],
        'tabs': tabs,
        'stockDetails': build_stock_details(),
    })

    out_path = os.path.join(ROOT, 'consumer', 'data', 'sector_data.js')
    txt = (
        '/* 消费板块研究终端 v3 · 数据文件\n'
        ' * 生成: consumer/scripts/gen_site_v3.py | 截至 ' + ASOF + '\n'
        ' * 覆盖: A股' + str(A['n_a']) + ' + 港股' + str(A['n_hk']) + ' = ' + str(A['n_stocks']) + '家 | 14个专业视图\n'
        ' */\nwindow.SECTOR_DATA = ' + json.dumps(D, ensure_ascii=False, separators=(',', ':'), allow_nan=False) + ';\n'
    )
    open(out_path, 'w', encoding='utf-8').write(txt)
    print('Wrote', out_path, len(txt), 'bytes ({:.2f} MB),'.format(len(txt) / 1048576.0), len(tabs), 'tabs')
    print('Tabs:', [(t['id'], t['label']) for t in tabs])

if __name__ == '__main__':
    main()
