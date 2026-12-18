# -*- coding: utf-8 -*-
"""生成 consumer/data/sector_data.js (v4 · 专业消费行业股票研究与投资决策终端)。
已全面接入 Yahoo Finance 119股一致预期（港股主源 + A股内外资对照）、真实近12个月回购与总股东回报率、
销售费用率/合同负债防雷、境外营收出海敞口、一线四城房价与海关出口宏观领先指标；
并完成全站内容去重、信息层级重组与图表防重叠视觉优化。"""

import os, sys, json, math

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
CACHE_DIR = os.path.join(ROOT, '.cache', 'consumer')

A = json.load(open(os.path.join(CACHE_DIR, 'analytics_v3.json'), encoding='utf-8'))
FUT = json.load(open(os.path.join(CACHE_DIR, 'futures.json'), encoding='utf-8'))
REPO = json.load(open(os.path.join(CACHE_DIR, 'repo_integrated.json'), encoding='utf-8'))
LEGACY = json.load(open(os.path.join(CACHE_DIR, 'legacy.json'), encoding='utf-8'))
V4 = json.load(open(os.path.join(CACHE_DIR, 'v4_enrich.json'), encoding='utf-8'))

STOCKS = A['stocks']
SECTORS = A['sectors']
PORTFOLIOS = A['portfolios']
ASOF = A['asof']
MACRO = REPO.get('macro') or {}
MACRO_V4 = V4.get('macro_v4') or {}
FUNDS = REPO.get('funds') or {}
FR_ALL = V4.get('foreign_ratings') or {}

SECTOR_ORDER = ['食品饮料', '家用电器', '纺织服装', '商贸零售', '化妆品', '社会服务', '轻工制造', '农林牧渔']
SECTOR_ID = {s: SECTORS[s]['id'] for s in SECTOR_ORDER}
SECTOR_EN = {s: SECTORS[s]['en'] for s in SECTOR_ORDER}

RATING_COLOR = {
    'strong_buy': '#b01e18', 'buy': '#c8322b', 'accumulate': '#2b5f8a',
    'hold': '#8c96a2', 'avoid': '#1f8a5f',
}

def pct_str(v, d=1):
    if v is None: return '—'
    return ('+' if v > 0 else '') + ('{:.{}f}%'.format(v, d))

def sec_stocks(sec):
    return sorted([r for r in STOCKS.values() if r['sector'] == sec], key=lambda x: x['scores']['total'], reverse=True)

def sourcebar(extra=None):
    items = [
        {'label': 'A/H实时行情与500日K', 'src': '腾讯证券 qt.gtimg.cn / fqkline', 'level': 'free', 'date': ASOF},
        {'label': 'Yahoo Finance一致预期', 'src': 'Yahoo v10 quoteSummary (119/119：港股主源营收/EPS/EV-EBITDA/30D修正 + A股内外资对照)', 'level': 'free', 'date': ASOF},
        {'label': 'A股一致预期与5年财报', 'src': '东财F10 ProfitForecast / MAINFINADATA / INCOME / BALANCE / CASHFLOW', 'level': 'free', 'date': '至2026Q3'},
        {'label': '港股5年财报与估值', 'src': '东财港股F10 RPT_HKF10_FN_MAININDICATOR & INCOME_PC & push2 + ETNet', 'level': 'free', 'date': '至2026H1'},
        {'label': '真实回购与海外敞口', 'src': '东财A股回购 RPTA_WEB_GETHGLIST_NEW + 港股回购 RPT_HK_BUYBACK + 主营地区构成', 'level': 'free', 'date': ASOF},
        {'label': '10大上游成本期货', 'src': '新浪国内主力连续日K (生猪/豆粕/玉米/金/铜/铝/纸浆/棉/糖/棕榈油)', 'level': 'free', 'date': ASOF},
        {'label': '宏观与41期社零分项', 'src': '统计局41期社零 + 一线四城房价/海关出口/固投/CPI-PPI/M1-M2/10Y国债', 'level': 'free', 'date': '2026-11'},
        {'label': '机构筹码与外资研报', 'src': '1012只公募12Q重仓 + 港股通/沽空(l3) + 华尔街/港股大行评级(foreign-ratings)', 'level': 'free', 'date': '26Q3 / 12-17'},
        {'label': '子行业与个股投资建议', 'src': 'v4 五维量化+基本面防雷模型（C类研究判断，非投资承诺）', 'level': 'judge', 'date': ASOF},
    ]
    if extra: items = extra + items
    return {'type': 'sourcebar', 'title': '数据来源与口径（v4 全链路可溯源）', 'items': items}

def gradebox():
    return {
        'type': 'gradebox', 'title': '数据可靠度分级与研究纪律',
        'subtitle': '严格区分客观事实(A)、卖方一致预期(B)与量化推演评级(C)',
        'grades': [
            {'level': 'A', 'name': '一手官方与财报事实', 'desc': '行情/日K、5年利润/现金流/销售费用率/合同负债、近12个月回购、统计局41期社零/一线房价/海关出口、10大期货、公募重仓与港股通', 'ex': '东财财报库、港交所回购、统计局/海关、1012只公募季报'},
            {'level': 'B', 'name': '权威卖方一致预期', 'desc': 'Yahoo Finance 国际一致预期（港股主源营收/净利/目标价/30D修正 + A股外资对照）+ 东财F10国内券商3年一致预期', 'ex': 'Yahoo Finance v10、东财F10、stockanalysis大行评级'},
            {'level': 'C', 'name': '模型评分与投资建议', 'desc': '五维子行业/个股定量打分、总股东回报估值、修复后Gordon DDM、3Y PE中枢锚与明确评级建议', 'ex': '强烈推荐/买入/增持/中性观察/谨慎回避'},
        ],
        'marks': [
            {'k': 'p', 't': 'YF+东财双源', 'd': '港股全面采用Yahoo Finance真实营收与利润增速；A股以东财3年为主、YF做外资预期差对照'},
            {'k': 'j', 't': '总股东回报', 'd': '股息率 + 近12个月真实回购收益率，避免低估高回购注销型消费龙头'},
            {'k': 'u', 't': '防雷红灯', 'd': '自动监控OCF/净利、销售费用率暴增、白酒合同负债骤降、存货积压与30D集中下修'},
        ],
        'note': '本站所有投资建议与目标区间均属研究模型输出（C类），仅供研究参考，不构成个性化投资建议。'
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
            {'key': 'mcap', 'label': '市值(亿)', 'digits': 0},
            {'key': 'rev', 'label': '营收(亿)', 'digits': 1},
            {'key': 'rev_growth', 'label': '营收YOY%', 'type': 'heat', 'digits': 1},
            {'key': 'ni', 'label': '净利(亿)', 'digits': 1},
            {'key': 'ni_growth', 'label': '净利YOY%', 'type': 'heat', 'digits': 1},
            {'key': 'pe', 'label': 'PE', 'unit': '×', 'digits': 1},
            {'key': 'ev', 'label': 'EV/EBITDA', 'unit': '×', 'digits': 1},
            {'key': 'roe', 'label': 'ROE%', 'digits': 1},
            {'key': 'tot_y', 'label': '总回报%', 'digits': 2},
            {'key': 'ov', 'label': '出海%', 'digits': 0},
        ]
        trows = []
        for i, r in enumerate(rows):
            y = r['years'][yr]; lf = r['latest_fin']
            trows.append({
                '_code': r['code'], 'rank': i + 1, 'name': r['name'],
                'mkt': '港股' if r['market'] == 'HK' else 'A股', 'mkt_tone': 'hk' if r['market'] == 'HK' else 'a',
                'sub_track': r['sub_track'], 'score': r['scores']['total'],
                'rating': r['rec']['label'], 'rat_tone': r['rec']['tone'],
                'price': r['price'], 'mcap': r['mcap'],
                'rev': y.get('rev'), 'rev_growth': y.get('rev_growth'),
                'ni': y.get('ni'), 'ni_growth': y.get('ni_growth'),
                'pe': y.get('pe'), 'ev': r.get('ev_ebitda'),
                'roe': y.get('roe') if y.get('roe') is not None else lf.get('roe'),
                'tot_y': r.get('total_yield'), 'ov': r.get('overseas_pct'),
            })
        years.append({
            'key': yr, 'label': label, 'columns': cols, 'rows': trows,
            'note': '港股 CY26E/27E 营收、净利与增速已全面升级为 Yahoo Finance 一致预期并折算港元；总回报% = 股息率 + 近12M真实回购率；点击任意行进入个股诊断。'
        })
    return {'type': 'yeartable', 'title': title, 'subtitle': subtitle, 'years': years}

# ==================== 1. OVERVIEW TAB (DEDUPLICATED & DECISION-FIRST) ====================
def build_overview():
    blocks = []
    ranked_secs = sorted(SECTOR_ORDER, key=lambda s: SECTORS[s]['scores']['total'], reverse=True)
    top_ow = [s for s in ranked_secs if SECTORS[s]['stance'] == '超配']
    mid_ow = [s for s in ranked_secs if SECTORS[s]['stance'] in ('标配偏多', '战术左侧')]
    cgb10 = (MACRO.get('CN_CGB10') or {}).get('last') or 1.56
    ret11 = (MACRO.get('CN_RETAIL_YOY') or {}).get('last') or 0.5
    hp11 = (MACRO_V4.get('house_sec') or [['2026-11', 0.55]])[-1][1]
    exp11 = (MACRO_V4.get('exports_yoy') or [['2026-11', 30.2]])[-1][1]

    n_sbuy = sum(1 for r in STOCKS.values() if r['rec']['code'] == 'strong_buy')
    n_buy = sum(1 for r in STOCKS.values() if r['rec']['code'] == 'buy')
    n_avoid = sum(1 for r in STOCKS.values() if r['rec']['code'] == 'avoid')
    ty_vals = sorted([r['total_yield'] for r in STOCKS.values() if r.get('total_yield') is not None])
    med_ty = round(ty_vals[len(ty_vals) // 2], 2) if ty_vals else 3.8

    sec_summaries = {
        '家用电器': '<b>全球化出海+高回购底仓。</b>板块出海营收均占42.1%，乘出口+30.2%与铜铝回落双顺风；美的/海尔/格力大额回购推升总回报至4.75%，质量分居八大行业第一。',
        '轻工制造': '<b>纸浆大跌+一线房价转正。</b>纸浆同比-16.6%驱动造纸毛利改善；一线二手房价11月同比转正(+0.55%)叠加5.28%高总回报，估值修复赔率充足。',
        '纺织服装': '<b>低估高息+运动品牌修复。</b>CY26E PE仅14.1×、EV/EBITDA 9.6×、总回报5.17%，运动服饰去库尾声叠加出海代工韧性，胜率赔率俱佳。',
        '社会服务': '<b>高息餐饮与OTA突围。</b>海底捞7.59%高息高ROE防御、达势/携程具成长弹性；坚决规避高债教培标的。',
        '食品饮料': '<b>高质防御但白酒蓄水池承压。</b>大众零食/软饮(卫龙/盐津/东鹏)景气领先；白酒Q3合同负债显著收缩且预期下修，静待批价与打款企稳。',
        '农林牧渔': '<b>猪周期磨底左侧+禽链先行。</b>生猪期货-22.5% YoY叠加豆粕-17.9% 3M，27E盈利弹性+43.5%，禽链(圣农/益生)率先兑现上修。',
        '化妆品': '<b>国货高端强分化，警惕流量内卷。</b>毛戈平/上美/润本领跑；二线品牌销售费用率同比大增+3~4pp且预期下修，严选品牌力龙头。',
        '商贸零售': '<b>极度分化：出海IP高回购 vs 传统百货。</b>名创优品(总回报10%+YF30D净上修)/阿里/小商品城具配置价值；传统商超百货高债承压需规避。',
    }
    pillars = []
    for s in ranked_secs:
        st_s = SECTORS[s]
        pillars.append({
            'name': s, 'tab': st_s['id'], 'score': st_s['scores']['total'],
            'stance': st_s['stance'], 'tone': st_s['tone'], 'view': sec_summaries[s],
            'industry': '27E净利 {} ｜ 出海均值 {}%'.format(pct_str(st_s['growth']), st_s['overseas_avg']),
            'valuation': 'PE {}× / EV {}× ｜ 总回报 {}%'.format(st_s['pe26'], st_s['ev_ebitda'], st_s['total_yield']),
            'top': ' / '.join(x['name'] for x in st_s['top_picks']),
        })

    blocks.append({
        'type': 'thesis', 'title': '消费行业投资总论 · 宏观出海 × Yahoo一致预期 × 总股东回报',
        'subtitle': '截至 {}｜A+H {}家标的｜10Y国债 {:.2f}%｜一线二手房价 {:+.2f}%｜海关出口 {:+.1f}%'.format(ASOF, A['n_stocks'], cgb10, hp11, exp11),
        'stance': '超配：' + '/'.join(top_ow) + ' · 标配偏多/左侧：' + '/'.join(mid_ow), 'stanceTone': 'p-buy',
        'pillarsTitle': '八大子行业 · 综合得分排序与配置结论（点击子行业直达深度研究）',
        'summary': (
            '<p><b>一句话总论：</b>2026年末中国消费呈现<b>「内需弱修复（11月社零 +0.5%）vs 外需强爆发（11月出口 +30.2%）× 一线二手房价首现转正（{:+.2f}%）× 10Y国债 1.56% 下股息+回购总回报爆发」</b>的罕见分化窗口。'
            '接入 Yahoo Finance 119股一致预期与真实近12个月回购后，<b>44 家消费龙头实施真金白银回购</b>（美的151亿/百胜52亿/海尔36亿/泡泡玛特35亿/茅台30亿/阿里30亿），全样本总股东回报中位达 <b>{:.2f}%</b>，安全边际大幅抬升。</p>'
            '<p><b>配置主线（三箭齐发）：</b>① <b>超配出海+高回报龙头</b>：<b>家用电器（63.3分，出海42%）</b>与<b>纺织服装（61.8分，总回报5.17%）</b>；'
            '② <b>顺成本+地产企稳弹性</b>：<b>轻工制造（62.0分，纸浆-16.6%+一线房价转正）</b>及<b>农林牧渔（59.7分，左侧磨底+禽链先修）</b>；'
            '③ <b>精选强Alpha、坚决防雷</b>：回避销售费用率失控（美妆二线）、合同负债骤降（次高端白酒）及高债低ROE（传统商超教培）标的。</p>'
        ).format(hp11, med_ty),
        'points': [
            {'k': '1 · 外需强劲 vs 内需弱修', 'v': '11月海关出口同比 <b>+{:.1f}%</b> 远强于社零 <b>+{:.1f}%</b> 与固投 <b>-13.8%</b>；出海占比 ≥30% 的家电、代工、家居与IP零售业绩显著跑赢纯内需。'.format(exp11, ret11), 'src': '海关总署 / 统计局 · A'},
            {'k': '2 · 一线房价现企稳拐点', 'v': '北上广深一线二手房价 2026-11 同比 <b>{:+.2f}%</b> 率先转正，财富效应与地产后周期（家电/轻工家居）迎来左侧观察信号。'.format(hp11), 'src': '统计局70城 · A'},
            {'k': '3 · 股息+回购=高总回报', 'v': '10Y国债降至 <b>{:.2f}%</b>，44家消费龙头叠加真金回购后，轻工(5.28%)/纺服(5.17%)/商贸(4.80%)/家电(4.75%)总回报极具类债吸引力。'.format(cgb10), 'src': '东财回购+分红 · A'},
            {'k': '4 · 防雷指标精准排雷', 'v': '白酒Q3合同负债普遍收缩、二线美妆销售费用率暴增+3~4pp、Yahoo外资30D集中下修等防雷信号，已自动过滤出 <b>{} 家谨慎回避</b>标的。'.format(n_avoid), 'src': '财报防雷 / Yahoo v10 · A/B'},
        ],
        'pillars': pillars,
        'note': '八大子行业结论由五维定量打分（景气25%+修正20%+质量20%+估值总回报20%+筹码15%）自动驱动。'
    })

    # Subsector Decision Matrix
    mrows = []
    for idx, s in enumerate(ranked_secs):
        st_s = SECTORS[s]; sc = st_s['scores']
        mrows.append({
            '_tab': st_s['id'], 'rank': idx + 1, 'name': s, 'total': sc['total'],
            'stance': st_s['stance'], 'stance_tone': st_s['tone'], 'quad': st_s['quadrant'],
            'pros': sc['pros'], 'rev': sc['rev'], 'qual': sc['qual'], 'val': sc['val'], 'flow': sc['flow'],
            'pe26': st_s['pe26'], 'ev': st_s['ev_ebitda'], 'growth': st_s['growth'],
            'tot_y': st_s['total_yield'], 'ov': st_s['overseas_avg'],
        })
    blocks.append({
        'type': 'heattable', 'title': '★ 八大子行业五维定量打分与配置结论矩阵',
        'subtitle': '点击子行业跳转深度研究页｜融入 Yahoo 一致预期、EV/EBITDA、总股东回报(股息+回购)与出海敞口',
        'columns': [
            {'key': 'rank', 'label': '#', 'type': 'rank'},
            {'key': 'name', 'label': '子行业', 'align': 'left', 'type': 'sectorlink'},
            {'key': 'total', 'label': '综合分', 'type': 'score'},
            {'key': 'stance', 'label': '配置结论', 'type': 'tag', 'tone': 'stance_tone'},
            {'key': 'quad', 'label': '象限归属', 'align': 'left'},
            {'key': 'pros', 'label': '景气', 'digits': 1},
            {'key': 'rev', 'label': '修正', 'digits': 1},
            {'key': 'qual', 'label': '质量', 'digits': 1},
            {'key': 'val', 'label': '估值', 'digits': 1},
            {'key': 'flow', 'label': '筹码', 'digits': 1},
            {'key': 'pe26', 'label': 'CY26 PE', 'unit': '×', 'digits': 1},
            {'key': 'ev', 'label': 'EV/EBITDA', 'unit': '×', 'digits': 1},
            {'key': 'growth', 'label': '27E增速', 'type': 'heat', 'digits': 1},
            {'key': 'tot_y', 'label': '总回报%', 'digits': 2},
            {'key': 'ov', 'label': '出海%', 'digits': 0},
        ], 'rows': mrows,
        'note': '总回报% = 股息率 + 近12个月真实回购收益率；出海% = 子行业样本境外营收均值占比。'
    })

    # Quadrant Bubble Chart + Real Correlation Matrix side-by-side or cleanly stacked
    qpts = []
    for s in ranked_secs:
        st_s = SECTORS[s]
        col = '#c8322b' if st_s['stance'] == '超配' else ('#2b5f8a' if st_s['stance'] == '标配偏多' else ('#a9812f' if st_s['stance'] == '战术左侧' else '#6b7580'))
        qpts.append({
            'name': s, 'x': st_s['quad_x'], 'y': st_s['quad_y'],
            'size': max(18, min(38, (st_s['total_yield'] or 2.0) * 6.0)),
            'color': col, 'tab': st_s['id'], 'tag': '{} · {}分'.format(st_s['stance'], st_s['scores']['total']),
            'tip': '景气与修正: {}分 | 估值与质量: {}分<br>PE {}× / EV {}× | 27E增速 {} | 总回报 {}% | 出海 {}%<br>首选: {}'.format(
                st_s['quad_x'], st_s['quad_y'], st_s['pe26'], st_s['ev_ebitda'], pct_str(st_s['growth']),
                st_s['total_yield'], st_s['overseas_avg'], '、'.join(x['name'] for x in st_s['top_picks'])),
            'clickHint': '点击气泡跳转至「' + s + '」深度研究页'
        })
    blocks.append({
        'type': 'scatter', 'id': 'ov_quad',
        'title': '★ 八大子行业「景气动量 × 估值质量」四象限配置图',
        'subtitle': '横轴=景气与预期修正分｜纵轴=估值总回报与财务质量分｜气泡大小=总股东回报率(股息+回购)｜右上角最佳',
        'xName': '景气动量与预期修正得分 (0–100)', 'yName': '估值总回报与财务质量得分 (0–100)',
        'xMid': 53, 'yMid': 64, 'xMin': 36, 'xMax': 72, 'yMin': 44, 'yMax': 82,
        'points': qpts, 'height': 380,
        'note': '气泡自动防重叠排布；点击任意气泡直接跳转至对应子行业深度页面。'
    })

    # Top 10 Stock Picks Preview
    top10 = sorted(STOCKS.values(), key=lambda x: x['scores']['total'], reverse=True)[:10]
    t10rows = [{
        '_code': r['code'], 'rank': i + 1, 'name': r['name'], 'sector': r['sector'], 'sub_track': r['sub_track'],
        'score': r['scores']['total'], 'rating': r['rec']['label'], 'rat_tone': r['rec']['tone'],
        'pe26': r['years']['2026']['pe'], 'ev': r.get('ev_ebitda'), 'g27': r['ni_g27'],
        'roe': r['years']['2026'].get('roe') or r['latest_fin'].get('roe'),
        'tot_y': r['total_yield'], 'ov': r['overseas_pct'],
        'reason': r['rec']['bull'][0] if r['rec']['bull'] else r['rec']['one_liner'],
    } for i, r in enumerate(top10)]
    blocks.append({
        'type': 'heattable', 'title': '★ 全消费行业综合评分 TOP 10 精选标的（完整 119 股筛选见「选股建议」页）',
        'subtitle': '点击任意行直达「个股诊断」一页纸查看五维雷达、2年K线、8年财报与多空逻辑',
        'columns': [
            {'key': 'rank', 'label': '#', 'type': 'rank'},
            {'key': 'name', 'label': '公司', 'align': 'left', 'type': 'stocklink'},
            {'key': 'sector', 'label': '子行业', 'align': 'left'},
            {'key': 'sub_track', 'label': '细分赛道', 'align': 'left'},
            {'key': 'score', 'label': '综合分', 'type': 'score'},
            {'key': 'rating', 'label': '建议', 'type': 'tag', 'tone': 'rat_tone'},
            {'key': 'pe26', 'label': 'CY26 PE', 'unit': '×', 'digits': 1},
            {'key': 'ev', 'label': 'EV/EBITDA', 'unit': '×', 'digits': 1},
            {'key': 'g27', 'label': '27E增速', 'type': 'heat', 'digits': 1},
            {'key': 'tot_y', 'label': '总回报%', 'digits': 2},
            {'key': 'ov', 'label': '出海%', 'digits': 0},
            {'key': 'reason', 'label': '核心多头逻辑', 'align': 'left'},
        ], 'rows': t10rows,
    })

    # Real 1Y Correlation Matrix + Global Falsify
    blocks.append({
        'type': 'corrmatrix', 'title': '八大子行业真实收益率相关系数矩阵（近 220 交易日）',
        'subtitle': '基于 119 只成分股真实前复权日收益率计算（A类数据）｜辅助组合分散与对冲',
        'labels': SECTOR_ORDER, 'matrix': A['corr_matrix'],
        'note': '农林牧渔与可选消费相关性最低（0.3–0.5），具备优异的组合分散与逆周期对冲属性。'
    })
    blocks.append({
        'type': 'falsify', 'title': '消费行业全局证伪清单（交易纪律触发器）',
        'subtitle': '当前真实读数 → 预警阈值 → 状态（触发即重估仓位）',
        'items': [
            {'sig': '社零月度同比转负', 'now': '2026-11 +0.5%', 'threshold': '连续2月同比 < 0%', 'status': '关注', 'src': '统计局 · A'},
            {'sig': '一线二手房价重回深跌', 'now': '2026-11 {:+.2f}%（转正）'.format(hp11), 'threshold': '一线四城二手房价同比再次跌破 -4%', 'status': '未触发', 'src': '统计局70城 · A'},
            {'sig': '海关出口增速失速', 'now': '2026-11 {:+.1f}%（强劲）'.format(exp11), 'threshold': '出口同比连续2月转负', 'status': '未触发', 'src': '海关总署 · A'},
            {'sig': '上游成本全面反弹压缩毛利', 'now': '铝-20.5% / 豆粕-17.9% / 纸浆-16.6%', 'threshold': '铜/铝/纸浆/豆粕3M同步大涨 > +15%', 'status': '未触发', 'src': '期货主力 · A'},
            {'sig': '白酒合同负债与批价恶化', 'now': '茅台/老窖Q3合同负债同比大幅收缩', 'threshold': '核心大单品批价破位且现金流转负', 'status': '关注', 'src': '东财资产负债表 · A'},
            {'sig': '美妆/大众品流量费用内卷失控', 'now': '多只二线美妆销费率同比+3.5~3.9pp', 'threshold': '龙头销售费用率连续2季大增且净利率下滑', 'status': '关注', 'src': '东财利润表 · A'},
        ],
    })
    blocks.append(gradebox())
    blocks.append(sourcebar())

    return {
        'id': 'overview', 'label': '总览',
        'hero': {
            'eyebrow': 'CONSUMER · INSTITUTIONAL INVESTMENT TERMINAL v4',
            'title': '消费行业研究 <em>子板块结论与个股决策终端</em>',
            'lead': 'A+H 119 家消费龙头 · 接入 Yahoo Finance 一致预期（港股主源+A股外资对照）、近12M真实回购总股东回报、销售费用率/合同负债防雷、出海营收敞口与宏观一线房价/海关出口，直出子板块与逐股投资建议。',
            'kpis': [
                {'label': '强烈推荐 / 买入', 'value': '{} / {}家'.format(n_sbuy, n_buy), 'sub': '谨慎回避 {} 家 / 共{}家'.format(n_avoid, A['n_stocks'])},
                {'label': '总股东回报中位', 'num': med_ty, 'digits': 2, 'unit': '%', 'sub': '股息+回购 vs 国债{:.2f}%'.format(cgb10)},
                {'label': '海关出口 (11月)', 'pct': exp11, 'digits': 1, 'sub': '强外需利好出海消费'},
                {'label': '一线二手房价 (11月)', 'pct': hp11, 'digits': 2, 'sub': '地产财富效应转正拐点'},
            ]
        },
        'blocks': blocks,
    }

# ==================== 2. PICKS / SCREENER TAB ====================
def build_picks_tab():
    blocks = []
    basket_defs = [
        ('dividend', '🛡 高股东回报红利回购组合', '筛选：总股东回报率(股息+回购) ≥ 4.0% 且 OCF/净利 ≥ 0.85 且 财务质量 ≥ 58分。在1.56%国债环境下作组合压舱石。'),
        ('garp', '🚀 GARP成长性价比组合', '筛选：Yahoo/一致预期 CY27E 净利增速 ≥ 14% 且 PEG ≤ 1.45 且 财务质量 ≥ 56分。兼顾成长与估值安全边际。'),
        ('overseas', '🌍 全球化出海消费组合', '筛选：境外/海外营收占比 ≥ 25% 且综合分 ≥ 58分，充分受益中国+30.2%强出口与全球份额扩张。'),
        ('avoid', '⚠️ 基本面防雷 / 谨慎回避清单', '触发高估值低增速、大幅业绩下修、销售费用率失控、现金流恶化、高负债或低ROE陷阱的警示名单。'),
    ]
    b_cols = [
        {'key': 'rank', 'label': '#', 'type': 'rank'},
        {'key': 'name', 'label': '公司', 'align': 'left', 'type': 'stocklink'},
        {'key': 'mkt', 'label': '市场', 'type': 'tag', 'tone': 'mkt_tone'},
        {'key': 'sector', 'label': '子行业', 'align': 'left'},
        {'key': 'sub_track', 'label': '细分赛道', 'align': 'left'},
        {'key': 'score', 'label': '综合分', 'type': 'score'},
        {'key': 'rating', 'label': '建议', 'type': 'tag', 'tone': 'rat_tone'},
        {'key': 'pe26', 'label': 'CY26 PE', 'unit': '×', 'digits': 1},
        {'key': 'g27', 'label': '27E增速', 'type': 'heat', 'digits': 1},
        {'key': 'roe', 'label': 'ROE%', 'digits': 1},
        {'key': 'div', 'label': '总回报%', 'digits': 2},
        {'key': 'bb', 'label': '回购%', 'digits': 2},
        {'key': 'ov', 'label': '出海%', 'digits': 0},
        {'key': 'reason', 'label': '入选/警示逻辑', 'align': 'left'},
    ]
    b_years = []
    for bk, blabel, bnote in basket_defs:
        rows = [{
            '_code': it['code'], 'rank': i + 1, 'name': it['name'],
            'mkt': it['mkt'], 'mkt_tone': 'hk' if it['mkt'] == '港股' else 'a',
            'sector': it['sector'], 'sub_track': it['sub_track'],
            'score': it['score'], 'rating': it['rating'], 'rat_tone': it['tone'],
            'pe26': it['pe26'], 'g27': it['g27'], 'roe': it['roe'],
            'div': it['div'], 'bb': it['bb'], 'ov': it['ov'], 'reason': it['reason'],
        } for i, it in enumerate(PORTFOLIOS.get(bk) or [])]
        b_years.append({'key': bk, 'label': blabel, 'columns': b_cols, 'rows': rows, 'note': bnote})

    blocks.append({
        'type': 'yeartable', 'title': '四大实战策略组合篮子（高回报 / GARP / 全球化出海 / 基本面防雷）',
        'subtitle': '由实时财务、Yahoo一致预期、回购率与出海敞口自动生成｜点击任意行深度诊断',
        'years': b_years,
    })

    srows = []
    for r in sorted(STOCKS.values(), key=lambda x: x['scores']['total'], reverse=True):
        lf = r['latest_fin']; y26 = r['years']['2026']
        srows.append({
            'code': r['code'], 'plain': r['plain'], 'name': r['name'],
            'mkt': '港股' if r['market'] == 'HK' else 'A股',
            'sector': r['sector'], 'sub_track': r['sub_track'],
            'score': r['scores']['total'], 'rating': r['rec']['label'], 'tone': r['rec']['tone'],
            'tags': r['rec']['tags'], 'price': r['price'], 'pe26': y26.get('pe'), 'ev': r.get('ev_ebitda'),
            'g27': r.get('ni_g27'), 'roe': y26.get('roe') if y26.get('roe') is not None else lf.get('roe'),
            'ocf_ni': lf.get('ocf_ni'), 'tot_y': r.get('total_yield'), 'div': r.get('div_yield'),
            'bb': r.get('buyback_yield'), 'ov': r.get('overseas_pct'), 'upside': r.get('implied_upside'),
            'summary': (r['rec']['bull'][0].split('：')[0] + ('｜防:' + r['rec']['red_flags'][0] if r['rec']['red_flags'] else '')) if r['rec']['bull'] else '',
        })
    blocks.append({
        'type': 'screener', 'id': 'all_picks',
        'title': '★ 全行业 119 只消费股 · 实时选股与投资建议决策台',
        'subtitle': '多维筛选 + 表头排序 + CSV导出｜鼠标悬停「总回报%」查看股息与回购拆分｜点击任意行进入个股诊断',
        'sectors': SECTOR_ORDER, 'rows': srows,
        'note': '评级门槛：强烈推荐(≥69分且质量≥64/估值≥58/ROE≥10%/无红灯)、买入(≥63.5分且质量≥55/ROE≥6%)、增持(≥56分)、中性观察(47–56分)、谨慎回避(<47分或严重红灯)。'
    })

    n_sbuy = sum(1 for r in STOCKS.values() if r['rec']['code'] == 'strong_buy')
    n_buy = sum(1 for r in STOCKS.values() if r['rec']['code'] == 'buy')
    n_avoid = sum(1 for r in STOCKS.values() if r['rec']['code'] == 'avoid')
    n_bb = sum(1 for r in STOCKS.values() if (r.get('buyback_yield') or 0) > 0)
    return {
        'id': 'picks', 'label': '投资建议',
        'hero': {
            'eyebrow': 'STOCK SCREENER & RECOMMENDATIONS v4',
            'title': '全行业选股 <em>与逐股投资建议台</em>',
            'lead': '融合 Yahoo Finance 一致预期、EV/EBITDA、真实回购总股东回报、海外营收敞口与财报防雷指标，对 119 只消费股给出透明可回溯的投资建议。',
            'kpis': [
                {'label': '强烈推荐 / 买入', 'value': '{} / {}家'.format(n_sbuy, n_buy), 'sub': '优选核心标的'},
                {'label': '近12M真金回购', 'num': n_bb, 'digits': 0, 'unit': '家', 'sub': '纳入总股东回报'},
                {'label': '全球化出海(≥30%)', 'num': sum(1 for r in STOCKS.values() if (r.get('overseas_pct') or 0) >= 30), 'digits': 0, 'unit': '家', 'sub': '强出口受益标的'},
                {'label': '基本面防雷回避', 'num': n_avoid, 'digits': 0, 'unit': '家', 'sub': '触发防雷红灯'},
            ]
        },
        'blocks': blocks,
    }

# ==================== 3. STOCKVIEW ONE-PAGER TAB ====================
def build_stockview_tab():
    return {
        'id': 'stockview', 'label': '个股透视',
        'hero': {
            'eyebrow': 'SINGLE-STOCK DEEP-DIVE ONE-PAGER v4',
            'title': '个股深度诊断 <em>买方一页纸</em>',
            'lead': '支持 119 只消费股瞬时切换：五维基本面雷达、核心多空逻辑与防雷警示、3重估值锚、总股东回报(股息+回购)、销售费用率/合同负债/出海占比、外资大行最新研报、2年K线MA60与8年财报轨迹。',
        },
        'blocks': [{'type': 'stockview', 'id': 'main_sv'}],
    }

# ==================== 4. MACRO, EXPORT & COST HF TAB (REORGANIZED & DEDUPLICATED) ====================
def build_macro_hf_tab():
    blocks = []
    cgb10 = (MACRO.get('CN_CGB10') or {}).get('last') or 1.56
    hp_sec = MACRO_V4.get('house_sec') or []
    hp_new = MACRO_V4.get('house_new') or []
    fai = MACRO_V4.get('fai_yoy') or []
    exps = MACRO_V4.get('exports_yoy') or []
    imps = MACRO_V4.get('imports_yoy') or []

    # Row 1 (grid2): Property/FAI Cycle + Customs Export Cycle (NEW v4!)
    top_charts = []
    if hp_sec and fai:
        h2m = dict(hp_sec); h1m = dict(hp_new); fm = dict(fai)
        ms = sorted(set(h2m.keys()) | set(fm.keys()))[-26:]
        top_charts.append({
            'type': 'chart', 'id': 'mf_house_fai',
            'title': '地产财富效应与投资周期：一线四城房价 vs 固投同比',
            'subtitle': '北上广深二手房价11月转正(+0.55%)｜领先家电/轻工家居周期',
            'x': ms, 'yAxes': [{'type': 'value', 'name': '同比%'}],
            'series': [
                {'name': '一线二手房价%', 'type': 'line', 'data': [h2m.get(m) for m in ms], 'color': '#c8322b', 'symbolSize': 4},
                {'name': '一线新房价%', 'type': 'line', 'data': [h1m.get(m) for m in ms], 'color': '#a9812f', 'symbolSize': 3},
                {'name': '固定资产投资%', 'type': 'bar', 'data': [fm.get(m) for m in ms], 'colorBySign': True, 'barWidth': 8},
            ], 'height': 310,
            'csv': [['月份', '一线二手房%', '一线新房%', '固投%']] + [[m, h2m.get(m), h1m.get(m), fm.get(m)] for m in ms],
            'csvName': 'macro_house_fai.csv',
            'note': '来源：统计局70城房价 & 固投月报（东财Datacenter，A类，至2026-11）。'
        })
    if exps:
        em = dict(exps); im = dict(imps)
        ms_e = sorted(em.keys())[-26:]
        top_charts.append({
            'type': 'chart', 'id': 'mf_customs',
            'title': '外需景气验证：中国海关出口 vs 进口月度同比',
            'subtitle': '2026-11 出口同比 +30.2%｜强力验证出海消费(家电/代工/家居/IP)',
            'x': ms_e, 'yAxes': [{'type': 'value', 'name': '同比%'}],
            'series': [
                {'name': '出口同比%', 'type': 'bar', 'data': [em.get(m) for m in ms_e], 'colorBySign': True, 'barWidth': 9},
                {'name': '进口同比%', 'type': 'line', 'data': [im.get(m) for m in ms_e], 'color': '#2b5f8a', 'symbolSize': 4},
            ], 'height': 310,
            'csv': [['月份', '出口同比%', '进口同比%']] + [[m, em.get(m), im.get(m)] for m in ms_e],
            'csvName': 'macro_customs.csv',
            'note': '来源：海关总署月度进出口快报（东财Datacenter，A类，至2026-11）。'
        })
    if top_charts:
        blocks.append({'type': 'grid2', 'blocks': top_charts})

    # Row 2: CPI-PPI Scissor + M1-M2 Liquidity Scissor (top-level charts so verify_template.py locates M1 vs M2 cleanly!)
    cpi_pts = (MACRO.get('CN_CPI_YOY') or {}).get('pts') or []
    ppi_pts = (MACRO.get('CN_PPI_YOY') or {}).get('pts') or []
    if cpi_pts and ppi_pts:
        cmap = {d[:7]: v for d, v in cpi_pts}; pmap = {d[:7]: v for d, v in ppi_pts}
        ms = sorted(set(cmap.keys()) & set(pmap.keys()))[-26:]
        blocks.append({
            'type': 'chart', 'id': 'mf_cpippi',
            'title': '盈利剪刀差：CPI vs PPI 同比（消费毛利领先指标）',
            'subtitle': '近26个月｜CPI温和(+0.6%)，关注直接原料跌价细分赛道',
            'x': ms, 'yAxes': [{'type': 'value', 'name': '同比%'}],
            'series': [
                {'name': 'CPI%', 'type': 'line', 'data': [cmap[m] for m in ms], 'color': '#c8322b', 'symbolSize': 3},
                {'name': 'PPI%', 'type': 'line', 'data': [pmap[m] for m in ms], 'color': '#2b5f8a', 'symbolSize': 3},
                {'name': 'CPI−PPI', 'type': 'bar', 'data': [round(cmap[m] - pmap[m], 2) for m in ms], 'colorBySign': True, 'barWidth': 8},
            ], 'height': 300,
            'csv': [['月份', 'CPI%', 'PPI%', 'CPI-PPI']] + [[m, cmap[m], pmap[m], round(cmap[m]-pmap[m],2)] for m in ms],
            'csvName': 'macro_cpi_ppi.csv', 'note': '来源：国家统计局（A类）。'
        })
    m1_pts = (MACRO.get('CN_M1_YOY') or {}).get('pts') or []
    m2_pts = (MACRO.get('CN_M2_YOY') or {}).get('pts') or []
    if m1_pts and m2_pts:
        m1m = {d[:7]: v for d, v in m1_pts}; m2m = {d[:7]: v for d, v in m2_pts}
        ms2 = sorted(set(m1m.keys()) & set(m2m.keys()))[-26:]
        blocks.append({
            'type': 'chart', 'id': 'mf_m1m2',
            'title': '流动性领先指标：M1 vs M2 同比与剪刀差',
            'subtitle': 'M1回升至+4.4%｜剪刀差收窄领先可选消费约2–3季度',
            'x': ms2, 'yAxes': [{'type': 'value', 'name': '同比%'}],
            'series': [
                {'name': 'M1%', 'type': 'line', 'data': [m1m[m] for m in ms2], 'color': '#c8322b', 'symbolSize': 3},
                {'name': 'M2%', 'type': 'line', 'data': [m2m[m] for m in ms2], 'color': '#2b5f8a', 'symbolSize': 3},
                {'name': 'M1−M2', 'type': 'bar', 'data': [round(m1m[m] - m2m[m], 2) for m in ms2], 'colorBySign': True, 'barWidth': 8},
            ], 'height': 300,
            'csv': [['月份', 'M1%', 'M2%', 'M1-M2']] + [[m, m1m[m], m2m[m], round(m1m[m]-m2m[m],2)] for m in ms2],
            'csvName': 'macro_m1_m2.csv', 'note': '来源：中国人民银行（A类）。'
        })

    # Row 2.5: Merged 41-month 19-category NBS Retail blocks (directly after M1 vs M2 per 14-tab template!)
    rsrc_p = os.path.join(ROOT, 'consumer', 'data', 'retail_source.json')
    if os.path.exists(rsrc_p):
        rsrc = json.load(open(rsrc_p, encoding='utf-8'))
        blocks.extend([rsrc['conclusion'], rsrc['mapping'], rsrc['multichart']])

    # Row 3: 10 Consumer Commodity Futures Monitor + 180D Multichart (deduplicated: removed stale static hog chart)
    frows, ftabs, fcharts = [], [], {}
    for sym, fd in FUT.items():
        chg3 = fd.get('chg_3m'); is_rev = sym in ('LH0', 'AU0')
        imp = '中性' if chg3 is None else (('偏空(价格回落)' if chg3 < -5 else ('利多(价格走强)' if chg3 > 5 else '震荡中性')) if is_rev else ('利好毛利(成本下降)' if chg3 < -3 else ('压缩毛利(成本抬升)' if chg3 > 5 else '成本温和')))
        frows.append({'name': fd['name'], 'sector': fd['sector'], 'role': fd['role'], 'last': fd['last'], 'unit': fd['unit'],
                      'chg1m': fd['chg_1m'], 'chg3m': fd['chg_3m'], 'chg1y': fd['chg_1y'], 'imp': imp})
        ftabs.append({'key': sym, 'label': fd['name'].replace('期货', '')})
        fcharts[sym] = {
            'x': [d[2:] for d in fd['dates']], 'yAxes': [{'type': 'value', 'name': fd['unit']}],
            'series': [{'name': fd['name'] + '(' + fd['unit'] + ')', 'type': 'line', 'data': fd['closes'], 'color': '#2b5f8a', 'symbol': 'none', 'area': 0.08}],
            'note': '来源：国内主力连续期货日K（{}，A类）。{} → {}（{}）｜1M {} / 3M {} / 1Y {}。'.format(
                fd['last_date'], fd['name'], fd['sector'], fd['role'], pct_str(fd['chg_1m']), pct_str(fd['chg_3m']), pct_str(fd['chg_1y']))
        }
    blocks.append({
        'type': 'heattable', 'title': '★ 十大消费上游成本期货监控看板（直接映射子行业毛利率拐点）',
        'subtitle': '真实主力连续日K｜截至 2026-12-17｜铝/豆粕/铜/纸浆显著回落构成中下游明确成本顺风',
        'columns': [
            {'key': 'name', 'label': '期货品种', 'align': 'left'}, {'key': 'sector', 'label': '关联子行业', 'align': 'left'},
            {'key': 'role', 'label': '传导环节', 'align': 'left'}, {'key': 'last', 'label': '最新价', 'digits': 1},
            {'key': 'unit', 'label': '单位', 'align': 'left'}, {'key': 'chg1m', 'label': '近1月%', 'type': 'heat', 'digits': 1},
            {'key': 'chg3m', 'label': '近3月%', 'type': 'heat', 'digits': 1}, {'key': 'chg1y', 'label': '近1年%', 'type': 'heat', 'digits': 1},
            {'key': 'imp', 'label': '对下游盈利影响', 'align': 'left'},
        ], 'rows': frows,
    })
    if ftabs:
        blocks.append({
            'type': 'multichart', 'id': 'mf_fut_mc',
            'title': '上游商品期货近 180 交易日走势（点击标签切换 10 大品种）',
            'subtitle': '真实日度收盘价｜生猪/豆粕/玉米/黄金/铜/铝/纸浆/棉花/白糖/棕榈油',
            'tabs': ftabs, 'charts': fcharts, 'height': 330,
        })

    return {
        'id': 'macro_hf', 'label': '宏观',
        'hero': {
            'eyebrow': 'MACRO · LIQUIDITY · RETAIL · EXPORTS · COSTS',
            'title': '宏观消费时钟 <em>社零分项与出海成本监控</em>',
            'lead': '将一线房价/固投（地产链）、海关出口（出海链）、CPI−PPI/M1−M2、国家统计局41期19分项社零动量与10大上游期货集中于同一决策页。',
            'kpis': [
                {'label': '海关出口 (11月)', 'pct': (exps[-1][1] if exps else 30.2), 'digits': 1, 'sub': '出海消费强验证'},
                {'label': '一线二手房价 (11月)', 'pct': (hp_sec[-1][1] if hp_sec else 0.55), 'digits': 2, 'sub': '北上广深同比转正'},
                {'label': '10Y国债收益率', 'num': cgb10, 'digits': 2, 'unit': '%', 'sub': '放大高回报估值利差'},
                {'label': '沪铝 / 纸浆 (3M)', 'value': '{} / {}'.format(pct_str((FUT.get('AL0') or {}).get('chg_3m')), pct_str((FUT.get('SP0') or {}).get('chg_3m'))), 'sub': '中下游成本顺风'},
            ]
        },
        'blocks': blocks,
    }

# ==================== 5. RETAIL DATA TAB (CLEANED & DEDUPLICATED) ====================
def build_retail_tab():
    rt = LEGACY.get('retaildata_tab')
    if not rt: return {'id': 'retaildata', 'label': '社零分项', 'blocks': []}
    rl = A.get('retail_latest') or {}
    cat_to_sec = [
        ('粮油食品', '食品饮料 / 农林牧渔', '必选刚需：伊利/海天/双汇/安琪'),
        ('烟酒', '食品饮料', '高端与区域白酒：茅台/五粮液/汾酒/古井'),
        ('饮料', '食品饮料', '软饮与现制茶饮：农夫山泉/东鹏/蜜雪/统一'),
        ('餐饮收入', '社会服务 / 食品饮料', '连锁餐饮与啤酒：海底捞/百胜/达势/燕京'),
        ('化妆品', '化妆品', '国货美妆与胶原：毛戈平/上美/巨子/珀莱雅'),
        ('服装鞋帽', '纺织服装', '运动与羽绒品牌：安踏/李宁/波司登/361度'),
        ('体育娱乐', '纺织服装 / 商贸零售', '运动户外与潮玩：安踏/泡泡玛特/名创'),
        ('家用电器', '家用电器', '白电与清洁出海：美的/海尔/格力/石头/科沃斯'),
        ('金银珠宝', '商贸零售', '古法与传统黄金：老铺黄金/周大福/老凤祥/潮宏基'),
        ('家具', '轻工制造', '定制与软体家居：欧派/顾家/索菲亚/匠心'),
        ('建材', '轻工制造', '地产后周期链条：公牛集团/家居卖场'),
    ]
    map_rows = [{'cat': cat, 'sec': sec_str, 'latest': (rl.get(cat) or {}).get('latest'),
                 'prev3': (rl.get(cat) or {}).get('prev3'), 'accel': (rl.get(cat) or {}).get('accel'), 'reps': reps}
                for cat, sec_str, reps in cat_to_sec]
    map_block = {
        'type': 'heattable', 'title': '★ 社零分项 → 消费子行业边际动量映射表',
        'subtitle': '最新单月同比 vs 前3期均值｜加速(>0)为红、减速(<0)为绿',
        'columns': [
            {'key': 'cat', 'label': '社零分项', 'align': 'left'}, {'key': 'sec', 'label': '映射子行业', 'align': 'left'},
            {'key': 'latest', 'label': '最新同比%', 'type': 'heat', 'digits': 1}, {'key': 'prev3', 'label': '前3期均值%', 'digits': 1},
            {'key': 'accel', 'label': '边际动量(pp)', 'type': 'heat', 'digits': 1}, {'key': 'reps', 'label': '核心映射标的', 'align': 'left'},
        ], 'rows': map_rows,
    }
    # Deduplicate: drop repeated gradebox/sourcebar from legacy retaildata
    cleaned = [b for b in (rt.get('blocks') or []) if b.get('type') not in ('gradebox', 'sourcebar')]
    cleaned.insert(2, map_block)
    return {'id': 'retaildata', 'label': '社零分项', 'hero': rt.get('hero'), 'blocks': cleaned}

# ==================== 6. FUNDS, SOUTHBOUND & FOREIGN BROKER TAB ====================
def build_funds_tab():
    blocks = []
    qs = (FUNDS.get('meta') or {}).get('quarters') or []
    fsecs = FUNDS.get('sectors') or {}

    colors = ['#c8322b', '#2b5f8a', '#1f8a5f', '#a9812f', '#7b61a8', '#d97706', '#0e7490', '#64748b']
    series = [{'name': sec, 'type': 'line', 'data': (fsecs.get(sec) or {}).get('series_v') or [], 'color': colors[i % len(colors)], 'symbolSize': 4}
              for i, sec in enumerate(SECTOR_ORDER)]
    blocks.append({
        'type': 'chart', 'id': 'fn_sec_trend',
        'title': '公募基金消费八大子行业重仓市值趋势（2023Q4–2026Q3 · 12季度）',
        'subtitle': '1,012 只主动偏股公募前十大重仓汇总｜亿元｜顶部滚动图例可点击单选/隐藏',
        'x': qs, 'yAxes': [{'type': 'value', 'name': '重仓市值(亿元)'}],
        'series': series, 'height': 360, 'gridLeft': 56,
        'csv': [['季度'] + SECTOR_ORDER] + [[qs[j]] + [(fsecs.get(s) or {}).get('series_v', [0]*len(qs))[j] for s in SECTOR_ORDER] for j in range(len(qs))],
        'csvName': 'consumer_fund_sector_trend.csv',
        'note': '来源：1,012 只公募基金季报重仓数据（jijinzhongcang，A类）。'
    })

    srows = []
    for sec in SECTOR_ORDER:
        fs = fsecs.get(sec) or {}
        srows.append({
            '_tab': SECTOR_ID[sec], 'name': sec, 'val': fs.get('val_yi'), 'prev': fs.get('prev_val_yi'),
            'qoq': fs.get('qoq_pct'), 'npos': fs.get('n_pos'), 'dn': fs.get('dn_pos'), 'crowd': fs.get('crowd_pct'),
            'sig': '低拥挤/出清' if (fs.get('crowd_pct') or 50) <= 30 else ('偏拥挤' if (fs.get('crowd_pct') or 50) >= 75 else '中性配置'),
        })
    srows.sort(key=lambda x: x['val'] or 0, reverse=True)
    blocks.append({
        'type': 'heattable', 'title': '八大子行业公募重仓规模与 12 季度拥挤度分位',
        'subtitle': '2026Q3 vs 2026Q2｜点击子行业跳转深度页',
        'columns': [
            {'key': 'name', 'label': '子行业', 'align': 'left', 'type': 'sectorlink'},
            {'key': 'val', 'label': '26Q3持仓(亿)', 'digits': 1}, {'key': 'prev', 'label': '26Q2持仓(亿)', 'digits': 1},
            {'key': 'qoq', 'label': '环比%', 'type': 'heat', 'digits': 1}, {'key': 'npos', 'label': '重仓人次', 'digits': 0},
            {'key': 'dn', 'label': '人次变动', 'digits': 0}, {'key': 'crowd', 'label': '12Q拥挤%', 'digits': 0},
            {'key': 'sig', 'label': '筹码状态', 'align': 'left'},
        ], 'rows': srows,
    })

    all_f = [r for r in STOCKS.values() if r['funds'].get('n', 0) > 0 or r['funds'].get('dn', 0) != 0]
    def pack_f(lst):
        return [{'_code': r['code'], 'name': r['name'], 'sector': r['sector'], 'n': r['funds']['n'], 'dn': r['funds']['dn'],
                 'val': r['funds']['val_yi'], 'dval': r['funds']['dval_yi'], 'crowd': r['funds']['crowd_pct'],
                 'score': r['scores']['total'], 'rating': r['rec']['label'], 'rat_tone': r['rec']['tone']} for r in lst]
    fcols = [
        {'key': 'name', 'label': '公司', 'align': 'left', 'type': 'stocklink'}, {'key': 'sector', 'label': '子行业', 'align': 'left'},
        {'key': 'n', 'label': '26Q3基金数', 'digits': 0}, {'key': 'dn', 'label': '环比增减', 'digits': 0},
        {'key': 'val', 'label': '持仓(亿)', 'digits': 1}, {'key': 'dval', 'label': '变动(亿)', 'digits': 1},
        {'key': 'crowd', 'label': '拥挤%', 'digits': 0}, {'key': 'score', 'label': '综合分', 'type': 'score'},
        {'key': 'rating', 'label': '建议', 'type': 'tag', 'tone': 'rat_tone'},
    ]
    blocks.append({
        'type': 'yeartable', 'title': '2026Q3 公募基金消费股加仓 / 减仓 TOP 15',
        'subtitle': '切换标签对比主动公募增减持最显著标的｜点击行查看个股诊断',
        'years': [
            {'key': 'add', 'label': '▲ 26Q3 公募加仓 TOP 15', 'columns': fcols, 'rows': pack_f(sorted(all_f, key=lambda x: x['funds'].get('dn', 0), reverse=True)[:15])},
            {'key': 'cut', 'label': '▼ 26Q3 公募减仓 TOP 15', 'columns': fcols, 'rows': pack_f(sorted(all_f, key=lambda x: x['funds'].get('dn', 0))[:15])},
        ]
    })

    # Foreign Broker Latest Actions Table (NEW v4!)
    fr_rows = []
    for c, fr in FR_ALL.items():
        if c not in STOCKS: continue
        r = STOCKS[c]
        for act in (fr.get('actions') or [])[:3]:
            fr_rows.append({
                '_code': c, 'date': act.get('date'), 'name': r['name'], 'sector': r['sector'],
                'firm': act.get('firm'), 'action': act.get('action'), 'rat': act.get('rating'),
                'pt': act.get('ptNow'), 'px': r['price'],
                'up': round((act['ptNow'] / r['price'] - 1) * 100.0, 1) if (act.get('ptNow') and r.get('price')) else None,
            })
    fr_rows.sort(key=lambda x: x['date'] or '', reverse=True)
    if fr_rows:
        blocks.append({
            'type': 'heattable', 'title': '★ 外资大行最新消费股评级与目标价动态（高盛/大摩/小摩/花旗/美银）',
            'subtitle': '来源：stockanalysis.com (peband/data/foreign-ratings.json)｜点击行跳转个股诊断',
            'columns': [
                {'key': 'date', 'label': '日期', 'align': 'left'}, {'key': 'name', 'label': '公司', 'align': 'left', 'type': 'stocklink'},
                {'key': 'sector', 'label': '子行业', 'align': 'left'}, {'key': 'firm', 'label': '外资投行', 'align': 'left'},
                {'key': 'action', 'label': '动作', 'align': 'left'}, {'key': 'rat', 'label': '评级', 'align': 'left'},
                {'key': 'pt', 'label': '目标价(HK$)', 'digits': 2}, {'key': 'px', 'label': '现价', 'digits': 2},
                {'key': 'up', 'label': '空间%', 'type': 'heat', 'digits': 1},
            ], 'rows': fr_rows[:24],
        })

    hk_rows = []
    for r in STOCKS.values():
        if r['market'] == 'HK' and r.get('l3'):
            l = r['l3']
            hk_rows.append({
                '_code': r['code'], 'name': r['name'], 'sector': r['sector'], 'sub_track': r['sub_track'],
                'hkc': l.get('hkc'), 'hkc20': l.get('hkc20'), 'sr': l.get('sr'), 'siPct': l.get('siPct'), 'dtc': l.get('dtc'),
                'score': r['scores']['total'], 'rating': r['rec']['label'], 'rat_tone': r['rec']['tone'],
            })
    hk_rows.sort(key=lambda x: x['hkc20'] if x['hkc20'] is not None else -99, reverse=True)
    blocks.append({
        'type': 'heattable', 'title': '港股消费南向港股通 20 日流向与做空压力监控',
        'subtitle': '截至 2026-12-16｜按 20 日南向增持幅度排序',
        'columns': [
            {'key': 'name', 'label': '港股标的', 'align': 'left', 'type': 'stocklink'}, {'key': 'sector', 'label': '子行业', 'align': 'left'},
            {'key': 'hkc', 'label': '港股通%', 'digits': 2}, {'key': 'hkc20', 'label': '20D变动(pp)', 'type': 'heat', 'digits': 2},
            {'key': 'sr', 'label': '沽空比%', 'digits': 1}, {'key': 'siPct', 'label': '累计淡仓%', 'digits': 2},
            {'key': 'dtc', 'label': 'DTC天数', 'digits': 1}, {'key': 'score', 'label': '综合分', 'type': 'score'},
            {'key': 'rating', 'label': '建议', 'type': 'tag', 'tone': 'rat_tone'},
        ], 'rows': hk_rows,
    })

    tot_f_val = round(sum((fsecs.get(s) or {}).get('val_yi') or 0 for s in SECTOR_ORDER), 1)
    return {
        'id': 'funds', 'label': '资金筹码',
        'hero': {
            'eyebrow': 'INSTITUTIONAL FLOWS & FOREIGN BROKER ACTIONS',
            'title': '资金与筹码 <em>公募 + 港股通 + 外资大行</em>',
            'lead': '整合 1,012 只公募 12 季度消费重仓、38 只港股通南向流向与沽空比、以及华尔街/港股外资大行最新目标价动向。',
            'kpis': [
                {'label': '公募重仓消费总计', 'num': tot_f_val, 'digits': 0, 'unit': '亿元', 'sub': '2026Q3 (1,012只基金)'},
                {'label': '港股通监控标的', 'num': len(hk_rows), 'digits': 0, 'unit': '家', 'sub': '南向流向 + 沽空'},
                {'label': '外资大行动态追踪', 'num': len(FR_ALL), 'digits': 0, 'unit': '家龙头', 'sub': '高盛/大摩/小摩/花旗'},
                {'label': '回购披露家数', 'num': sum(1 for r in STOCKS.values() if r['buyback_yi'] > 0), 'digits': 0, 'unit': '家', 'sub': '近12M真金回购'},
            ]
        },
        'blocks': blocks,
    }

# ==================== 7. EIGHT SUBSECTOR DEEP-DIVE TABS (DEDUPLICATED & ENRICHED) ====================
SUBSECTOR_TRIGGERS = {
    '食品饮料': [('白酒合同负债与批价', '茅台/老窖Q3合同负债同比收缩', '批价跌破渠道成本线且合同负债持续大降', '关注', '东财资产负债表·A'),
                 ('大众品成本波动', '白糖+1.7% / 棕榈油+10.9% YoY', '糖/油脂/包材同比大涨>20%', '关注', '期货主力·A'),
                 ('社零餐饮加速', '餐饮同比温和修复', '社零餐饮连续2月同比>5%', '未触发', '统计局·A')],
    '家用电器': [('铜铝成本反弹', '沪铝-20.5% / 沪铜-13.6% (3M)', '铜铝3个月反弹>15%', '未触发', '上期所·A'),
                 ('外需出口与关税', '11月海关出口+30.2% / 板块出海42%', '欧美加征覆盖东南亚/墨西哥产能关税', '关注', '海关/政策·A/B'),
                 ('一线房价与内需', '一线二手房11月+0.55%转正', '社零家电连续2季同比<-8%', '未触发', '统计局·A')],
    '纺织服装': [('郑棉价格跳涨', '郑棉15,335元/吨 (-4.4% 3M)', '棉价突破17,500元/吨', '未触发', '郑商所·A'),
                 ('品牌库存与折扣', '头部库销比趋于健康', '库销比回升>5个月或折扣加深>3pp', '未触发', '公司公告·A'),
                 ('海外代工订单', '11月出口+30.2%支撑订单', '海外运动客户库存同比转增>15%', '关注', '海外财报·A')],
    '商贸零售': [('金价回撤冲击珠宝', '沪金797.5元/克 (-15.2% 3M)', '金价急跌引发加盟商去库、周大福YF 1上/12下', '关注', '上期所/YF·A/B'),
                 ('电商补贴内卷', '平台竞争加剧', '核心电商经营利润率单季下滑>3pp', '关注', '公司季报·A'),
                 ('IP潮玩出海增速', '名创/泡泡玛特高增且大额回购', '海外同店或开店增速降至<15%', '未触发', '公司公告·A')],
    '化妆品': [('销售费用率失控', '珀莱雅/丸美/水羊销费率同比+3.5~3.9pp', '龙头销费率连续2季大增且净利率下滑', '关注', '东财利润表·A'),
               ('外资预期集中下修', '上美股份YF30D 0上/14下', '主力单品大促GMV转负', '关注', 'Yahoo Finance·B'),
               ('社零美妆转负', '10月社零化妆品 +2.8%', '社零化妆品连续2月同比<0%', '未触发', '统计局·A')],
    '社会服务': [('酒店RevPAR走势', '商旅需求温和修复', '头部酒店RevPAR连续2季同比<-5%', '关注', '公司经营数据·A'),
                 ('餐饮同店与翻台', '性价比消费趋势延续', '头部餐饮同店客单或翻台下滑>8%', '关注', '公司公告·A'),
                 ('离岛免税企稳', '免税仍处消化期', '海南离岛免税月度销售额同比转正', '未触发', '海关总署·A')],
    '轻工制造': [('纸浆价格反转大涨', '纸浆4,592元/吨 (-16.6% YoY)', '纸浆期货突破5,800元/吨', '未触发', '上期所·A'),
                 ('地产价格与竣工', '一线二手房11月+0.55%率先转正', '一线房价再次转跌且竣工恶化<-25%', '关注', '统计局·A'),
                 ('家居出海订单', '匠心/顾家/敏华海外占36–99%', '美国房贷反弹压制补库订单', '未触发', '海关/财报·A')],
    '农林牧渔': [('生猪产能去化', '生猪期货 8,775元/吨 (-22.5% YoY)', '能繁母猪存栏连续3月回升', '关注', '农业部/大商所·A'),
                 ('饲料成本反弹', '豆粕-17.9% / 玉米-2.3% (3M)', '豆粕玉米大涨推升成本>15元/kg', '未触发', '大商所·A'),
                 ('猪价反转确认', '禽链(圣农/益生)率先上修', '生猪均价连续4周站稳14元/kg以上', '未触发', '大商所·A')],
}

def build_subsector_tab(sec):
    st_s = SECTORS[sec]; rows = sec_stocks(sec); sc = st_s['scores']
    blocks = []

    top_str = '、'.join('{}（{} {}分）'.format(x['name'], x['rating'], x['score']) for x in st_s['top_picks'])
    avoid_str = ('、'.join('{}（{} {}分）'.format(x['name'], x['rating'], x['score']) for x in st_s['avoid_list'])) if st_s['avoid_list'] else '暂无强警示标的'
    blocks.append({
        'type': 'thesis', 'title': '{} · 子行业投资结论与五维评估（综合 {} 分）'.format(sec, sc['total']),
        'subtitle': '象限：{} ｜ {}家样本 ｜ CY26E PE {}× / EV-EBITDA {}× ｜ 总回报 {}% ｜ 出海均值 {}%'.format(
            st_s['quadrant'], st_s['n'], st_s['pe26'], st_s['ev_ebitda'], st_s['total_yield'], st_s['overseas_avg']),
        'stance': '{} · {}分'.format(st_s['stance'], sc['total']), 'stanceTone': st_s['tone'],
        'summary': (
            '<p><b>投资结论：</b>给予<b>{}「{}」</b>评级（景气{} / 修正{} / 质量{} / 估值{} / 筹码{}）。'
            'CY26E PE 中位 <b>{}×</b>（EV/EBITDA <b>{}×</b>），Yahoo/一致预期 27E 净利增速 <b>{}</b>，ROE <b>{}%</b>，'
            '总股东回报率（股息+回购）中位 <b>{}%</b>，出海营收均值 <b>{}%</b>。</p>'
            '<p><b>首选标的：</b>{} ｜ <b>防雷/谨慎：</b>{}</p>'
        ).format(sec, st_s['stance'], sc['pros'], sc['rev'], sc['qual'], sc['val'], sc['flow'],
                 st_s['pe26'], st_s['ev_ebitda'], pct_str(st_s['growth']), st_s['roe'],
                 st_s['total_yield'], st_s['overseas_avg'], top_str, avoid_str),
        'points': [
            {'k': '景气与出海 ({}分)'.format(sc['pros']), 'v': '27E净利增速 <b>{}</b>，社零对应 <b>{}</b>，上游成本3M顺风 <b>{}</b>，出海均值 <b>{}%</b>。'.format(pct_str(st_s['growth']), pct_str(st_s['retail_yoy']), pct_str(st_s['cost_tailwind']), st_s['overseas_avg']), 'src': 'Yahoo/东财/期货 · A/B'},
            {'k': '质量与防雷 ({}分)'.format(sc['qual']), 'v': 'ROE 中位 <b>{}%</b>，毛利率 <b>{}%</b>，OCF/净利 <b>{}×</b>，已纳入销售费用率与合同负债监控。'.format(st_s['roe'], st_s['gm'], st_s['ocf_ni']), 'src': '5年财报防雷库 · A'},
            {'k': '估值与回报 ({}分)'.format(sc['val']), 'v': 'PE {}×（3Y分位{}%）、EV/EBITDA {}×，总股东回报 <b>{}%</b>（超10Y国债 {}pp）。'.format(st_s['pe26'], st_s['pe_pct'], st_s['ev_ebitda'], st_s['total_yield'], pct_str(st_s['div_spread']).replace('%','')), 'src': '东财+YF+回购 · A/B'},
            {'k': '修正与筹码 ({}/{}分)'.format(sc['rev'], sc['flow']), 'v': 'Yahoo近30日外资 <b>{}上/{}下</b>，内资EPS <b>{}上/{}下</b>；公募26Q3持仓 <b>{}亿</b>（12Q拥挤{}%）。'.format(st_s['yf_up'], st_s['yf_dn'], st_s['rev_up'], st_s['rev_dn'], st_s['fund_val'], st_s['fund_crowd']), 'src': 'YF/东财/公募 · A/B'},
        ],
        'pillars': [],
    })

    # 2. Sub-Track Breakdown + Scatter side-by-side or cleanly ordered
    trows = [{
        'track': tk['track'], 'n': tk['n'], 'score': tk['score'],
        'stance': tk['stance'], 'stance_tone': 'p-buy' if '超配' in tk['stance'] else ('p-sell' if '回避' in tk['stance'] else 'p-hold'),
        'pe26': tk['pe26'], 'g27': tk['g27'], 'roe': tk['roe'], 'div': tk['div'],
        'leader': '{} ({}分)'.format(tk['leader'], tk['leader_score']),
    } for tk in st_s['tracks']]
    blocks.append({
        'type': 'heattable', 'title': '★ {} · 细分赛道拆解与配置排序'.format(sec),
        'subtitle': '按细分赛道内样本平均综合分排序｜区分板块内部高景气与承压赛道',
        'columns': [
            {'key': 'track', 'label': '细分赛道', 'align': 'left'}, {'key': 'n', 'label': '样本', 'digits': 0},
            {'key': 'score', 'label': '赛道均分', 'type': 'score'}, {'key': 'stance', 'label': '赛道建议', 'type': 'tag', 'tone': 'stance_tone'},
            {'key': 'pe26', 'label': 'CY26 PE', 'unit': '×', 'digits': 1}, {'key': 'g27', 'label': '27E增速', 'type': 'heat', 'digits': 1},
            {'key': 'roe', 'label': 'ROE%', 'digits': 1}, {'key': 'div', 'label': '总回报%', 'digits': 2},
            {'key': 'leader', 'label': '赛道最高分龙头', 'align': 'left'},
        ], 'rows': trows,
    })

    # 3. Valuation vs Growth Scatter (with anti-overlap!)
    spts = []
    for r in rows:
        pe = r['years']['2026'].get('pe'); g = r.get('ni_g27')
        if pe and 0 < pe < 60 and g is not None and -40 < g < 110:
            spts.append({
                'name': r['name'], 'x': pe, 'y': g,
                'size': max(14, min(36, 12 + (r.get('total_yield') or 0) * 3.0)),
                'color': RATING_COLOR.get(r['rec']['code'], '#2b5f8a'),
                'stockCode': r['code'], 'tag': '{} · {}分'.format(r['rec']['label'], r['scores']['total']),
                'tip': '赛道: {} | 出海 {}%<br>CY26 PE {}× / EV {}× | 27E增速 {}<br>ROE {}% | 总回报 {}% (含回购 {}%) | YF30D {}上/{}下'.format(
                    r['sub_track'], r.get('overseas_pct') or '—', pe, r.get('ev_ebitda') or '—', pct_str(g),
                    r['years']['2026'].get('roe') or r['latest_fin'].get('roe'), r.get('total_yield') or '—',
                    r.get('buyback_yield') or 0, r['yf_meta']['up30'], r['yf_meta']['dn30']),
                'clickHint': '点击气泡打开「' + r['name'] + '」深度诊断一页纸'
            })
    if len(spts) >= 3:
        blocks.append({
            'type': 'scatter', 'id': SECTOR_ID[sec] + '_scatter',
            'title': '{} · 个股「估值(PE) × 成长(27E增速) × 总回报」气泡图'.format(sec),
            'subtitle': '横轴=CY26 PE(越左越便宜)｜纵轴=27E净利增速(越上越快)｜气泡大小=总股东回报(股息+回购)｜标签已启用防重叠',
            'xName': 'CY2026E PE (倍)', 'yName': 'CY2027E 归母净利增速 (%)',
            'xMid': st_s['pe26'] or 18, 'yMid': st_s['growth'] or 12,
            'points': spts, 'height': 360,
        })

    # 4. Consensus & Recommendation Yeartable (Yahoo Finance + Eastmoney)
    blocks.append(build_yeartable(
        '{} · 核心公司一致预期、估值与投资建议（CY2026–28E）'.format(sec),
        '港股主源已切换 Yahoo Finance（含真实营收/净利增速与EV/EBITDA）；总回报含近12M回购；点击任意行深度诊断',
        rows
    ))

    # 5. Forensic Financial Quality & Red-Flag Check Table (v4 UPGRADED: Sales Expense Ratio, Contract Liab, Inventory YoY!)
    is_fb = (sec == '食品饮料')
    qrows = []
    for r in rows:
        lf = r['latest_fin']; fo = r['forensic']
        qrows.append({
            '_code': r['code'], 'name': r['name'], 'sub_track': r['sub_track'],
            'rev_yoy': lf.get('rev_yoy'), 'gm': lf.get('gm'), 'nm': lf.get('nm'),
            'se': fo.get('sale_exp'), 'se_c': fo.get('sale_exp_chg'),
            'roe': lf.get('roe'), 'ocf_ni': lf.get('ocf_ni'),
            'cl_y': fo.get('contract_liab_yoy') if is_fb else fo.get('inv_yoy'),
            'inv': lf.get('inv_days'), 'debt': lf.get('debt_ratio'),
        })
    blocks.append({
        'type': 'heattable', 'title': '{} · 财务质量与深度防雷体检表（销售费用率 / {} / 现金流）'.format(sec, '合同负债同比' if is_fb else '存货同比'),
        'subtitle': '来源：东财A/H利润表与资产负债表（A类真实财报）｜精准捕捉费用内卷、渠道蓄水池变化与现金流隐患',
        'columns': [
            {'key': 'name', 'label': '公司', 'align': 'left', 'type': 'stocklink'},
            {'key': 'sub_track', 'label': '赛道', 'align': 'left'},
            {'key': 'rev_yoy', 'label': '营收YOY%', 'type': 'heat', 'digits': 1},
            {'key': 'gm', 'label': '毛利率%', 'digits': 1}, {'key': 'nm', 'label': '净利率%', 'digits': 1},
            {'key': 'se', 'label': '销费率%', 'digits': 1}, {'key': 'se_c', 'label': '销费变动pp', 'type': 'heat', 'digits': 1},
            {'key': 'roe', 'label': 'ROE%', 'digits': 1}, {'key': 'ocf_ni', 'label': 'OCF/净利', 'digits': 2},
            {'key': 'cl_y', 'label': '合同负债YOY%' if is_fb else '存货YOY%', 'type': 'heat', 'digits': 1},
            {'key': 'inv', 'label': '存货天数', 'digits': 0}, {'key': 'debt', 'label': '负债率%', 'digits': 1},
        ], 'rows': qrows,
    })

    # 6. Multi-Anchor Valuation & Shareholder Return Table (DDM + 3Y PE + Yahoo Target + Buyback)
    vrows = []
    for r in rows:
        ddm = r.get('ddm') or {}
        vrows.append({
            '_code': r['code'], 'name': r['name'], 'price': r['price'],
            'pe26': r['years']['2026']['pe'], 'pe_pct': r.get('pe_pct_3y'), 'ev': r.get('ev_ebitda'),
            'div': r.get('div_yield'), 'bb': r.get('buyback_yield'), 'tot_y': r.get('total_yield'),
            'ddm_fair': ddm.get('fair'), 'tp': r.get('target_price'), 'upside': r.get('implied_upside'),
            'rating': r['rec']['label'], 'rat_tone': r['rec']['tone'],
        })
    blocks.append({
        'type': 'heattable', 'title': '{} · 多锚估值与总股东回报检验（DDM + Yahoo目标价 + 真实回购）'.format(sec),
        'subtitle': '总回报% = 股息% + 近12M真实回购%｜DDM采用真实每股派息 DPS×(1+g)/(8.5%−g)',
        'columns': [
            {'key': 'name', 'label': '公司', 'align': 'left', 'type': 'stocklink'},
            {'key': 'price', 'label': '现价', 'digits': 2}, {'key': 'pe26', 'label': 'CY26 PE', 'unit': '×', 'digits': 1},
            {'key': 'pe_pct', 'label': '3Y分位%', 'digits': 0}, {'key': 'ev', 'label': 'EV/EBITDA', 'unit': '×', 'digits': 1},
            {'key': 'div', 'label': '股息%', 'digits': 2}, {'key': 'bb', 'label': '回购%', 'digits': 2},
            {'key': 'tot_y', 'label': '总回报%', 'digits': 2}, {'key': 'ddm_fair', 'label': 'DDM合理价', 'digits': 2},
            {'key': 'tp', 'label': 'Yahoo目标价', 'digits': 2}, {'key': 'upside', 'label': '综合空间%', 'type': 'heat', 'digits': 1},
            {'key': 'rating', 'label': '建议', 'type': 'tag', 'tone': 'rat_tone'},
        ], 'rows': vrows,
    })

    # 7. Dual-Source Consensus Revisions (Yahoo 30D Up/Down + Eastmoney Monthly + YF vs EM Divergence!)
    rev_rows = []
    for r in rows:
        yfm = r['yf_meta']
        if r.get('eps_rev_chg') is not None or (yfm.get('up30', 0) + yfm.get('dn30', 0) > 0):
            rev_rows.append({
                '_code': r['code'], 'name': r['name'], 'mkt': '港股' if r['market'] == 'HK' else 'A股',
                'yf_u': yfm.get('up30', 0), 'yf_d': yfm.get('dn30', 0), 'yf_net': yfm.get('rev_net'),
                'em_chg': r.get('eps_rev_chg'), 'diff': r.get('yf_em_diff'),
                'rn': (r.get('rating') or {}).get('total'),
            })
    rev_rows.sort(key=lambda x: (x['yf_net'] if x['yf_net'] is not None else -999), reverse=True)
    blocks.append({
        'type': 'heattable', 'title': '{} · 内外资一致预期修正与分歧监控（Yahoo 30D + 东财月度）'.format(sec),
        'subtitle': '全市场(A+H)追踪 Yahoo 30天外资EPS上/下修家数；A股同步对比「外资YF vs 国内券商」预期差%',
        'columns': [
            {'key': 'name', 'label': '公司', 'align': 'left', 'type': 'stocklink'},
            {'key': 'mkt', 'label': '市场', 'align': 'left'},
            {'key': 'yf_u', 'label': 'YF 30D上修', 'digits': 0}, {'key': 'yf_d', 'label': 'YF 30D下修', 'digits': 0},
            {'key': 'yf_net', 'label': '外资净上修%', 'type': 'heat', 'digits': 0},
            {'key': 'em_chg', 'label': '内资EPS修正%', 'type': 'heat', 'digits': 1},
            {'key': 'diff', 'label': '外资vs内资差%', 'type': 'heat', 'digits': 1},
            {'key': 'rn', 'label': '覆盖机构', 'digits': 0},
        ], 'rows': rev_rows,
        'note': '外资vs内资差% = (Yahoo 26E EPS / 东财 26E EPS − 1)×100%，负值表示外资比国内券商更谨慎，正值表示外资更乐观。'
    })

    # 8. Subsector Falsification Checklist (deduplicated: no giant repeated sourcebar on every subsector page!)
    trs = [{'sig': a, 'now': b, 'threshold': c, 'status': d, 'src': e} for a, b, c, d, e in SUBSECTOR_TRIGGERS.get(sec, [])]
    blocks.append({
        'type': 'falsify', 'title': '{} · 核心证伪与反转触发器'.format(sec),
        'subtitle': '盯紧核心先行变量，一旦触发阈值立即重估配置等级',
        'items': trs,
        'note': '数据截至 {}（完整数据源口径与可靠度分级见「总览」与「方法论」页）。'.format(ASOF)
    })

    return {
        'id': SECTOR_ID[sec], 'label': sec,
        'hero': {
            'eyebrow': '{} · SUB-SECTOR RESEARCH v4'.format(SECTOR_EN[sec].upper()),
            'title': '{} <em>{} · {}分</em>'.format(sec, st_s['stance'], sc['total']),
            'lead': '细分赛道拆解 × Yahoo一致预期 × 总股东回报(股息+回购) × 销售费用率/合同负债防雷。覆盖 {} 家龙头，首选：{}。'.format(
                st_s['n'], '、'.join(x['name'] for x in st_s['top_picks'])),
            'kpis': [
                {'label': '板块配置结论', 'value': '{} ({}分)'.format(st_s['stance'], sc['total']), 'sub': st_s['quadrant']},
                {'label': 'PE / EV-EBITDA', 'value': '{}× / {}×'.format(st_s['pe26'], st_s['ev_ebitda']), 'sub': '3Y分位 {}%'.format(st_s['pe_pct'])},
                {'label': '27E净利增速中位', 'num': st_s['growth'], 'digits': 1, 'unit': '%', 'sub': '出海营收均占 {}%'.format(st_s['overseas_avg'])},
                {'label': '总股东回报中位', 'num': st_s['total_yield'], 'digits': 2, 'unit': '%', 'sub': '股息+近12M回购'},
            ]
        },
        'blocks': blocks,
    }

# ==================== 8. FRAMEWORK TAB ====================
def build_framework_tab():
    blocks = [
        {
            'type': 'prose', 'title': '消费行业股票研究框架 v4（全链路数据驱动投资决策）',
            'html': (
                '<p><b>1 · 宏观与出海双驱动（子行业超配逻辑）：</b>在传统社零 41 期分项与 CPI−PPI / M1−M2 基础上，v4 补齐了<b>北上广深一线房价同比（地产财富效应）</b>与<b>中国海关出口同比（外需验证）</b>，并结合各子行业<b>真实境外营收占比</b>与<b>10大上游期货成本</b>，精准刻画「出海强于内需、成本顺风利好毛利」的结构性主线。</p>'
                '<p><b>2 · 一致预期全面升级（Yahoo Finance + 东财双源）：</b>港股 40 家标的已全面切换至 <b>Yahoo Finance v10 主源</b>，彻底补齐真实的 CY26E/27E 营收预测、盈利增速、EV/EBITDA、目标价与 30 日上/下修动量；A 股保留东财 3 年国内券商一致预期为主，同时接入 Yahoo Finance 构建<b>「外资 vs 内资预期差」</b>交叉验证。</p>'
                '<p><b>3 · 估值升级为「总股东回报率」与三锚检验：</b>在 1.56% 低无风险利率环境下，仅看股息率会低估美的、百胜中国、名创优品、泡泡玛特、阿里等真金回购龙头；v4 抓取近 12 个月 A/H 真实回购金额，将<b>总股东回报率（股息率 + 回购率）</b>与 <b>EV/EBITDA、3Y PE分位、修复后 Gordon DDM、Yahoo 目标价</b>共同纳入估值打分。</p>'
                '<p><b>4 · 买方防雷硬规则（一票降级）：</b>新增<b>销售费用率同比暴增（≥+3pp，识别美妆流量内卷）</b>、<b>白酒合同负债同比骤降（≤-25%，识别渠道蓄水池收缩）</b>、<b>存货增速远超营收（>28%）</b>、<b>Yahoo 外资 30D 集中下修</b>以及 OCF/净利<0.45、负债率>75%、ROE<5% 等 10 项防雷红线，触发严重红灯自动降级或列入谨慎回避。</p>'
            )
        },
        {
            'type': 'table', 'title': 'v4 个股五维评分权重与评级标准（100% 透明可复现）',
            'subtitle': '所有指标均源自可溯源公开数据，零黑箱',
            'columns': [
                {'key': 'dim', 'label': '维度 / 评级', 'align': 'left'},
                {'key': 'w', 'label': '权重 / 门槛', 'align': 'left'},
                {'key': 'metrics', 'label': '核心因子构成', 'align': 'left'},
                {'key': 'logic', 'label': '消费研究意义', 'align': 'left'},
            ],
            'rows': [
                {'dim': '① 成长动能', 'w': '25%', 'metrics': 'CY27E净利增速(42%) + CY27E营收增速(23%) + 28E增速(15%) + 最新营收YOY(20%)', 'logic': '港股采用Yahoo Finance真实营收/净利预测，避免无营收增长的伪成长'},
                {'dim': '② 财务与防雷质量', 'w': '25%', 'metrics': 'ROE(34%) + OCF/净利(25%) + 相对毛利率(16%) + 负债率(13%) + 销费率/合同负债防雷(12%)', 'logic': '识别真品牌壁垒，过滤流量内卷与渠道压货'},
                {'dim': '③ 估值与总回报', 'w': '25%', 'metrics': '3Y PE分位(22%) + 总股东回报[股息+回购](20%) + 绝对PE(18%) + EV/EBITDA(14%) + PEG(14%) + 多锚空间(12%)', 'logic': '全面刻画低利率时代下的现金回报与估值安全边际'},
                {'dim': '④ 内外资预期修正', 'w': '15%', 'metrics': '东财月度EPS修正(35%) + Yahoo 30D上/下修净占比(30%) + 目标价空间(20%) + 实际利润动量(15%)', 'logic': '同步追踪外资投行与国内券商的边际预期变化'},
                {'dim': '⑤ 筹码资金与技术', 'w': '10%', 'metrics': '1012只公募26Q3加减仓与12Q拥挤度 + 港股通20D流向 + 沽空比 + 3M趋势', 'logic': '规避拥挤踩踏，捕捉低拥挤+资金流入共振'},
                {'dim': '强烈推荐 / 买入', 'w': '≥69 / ≥63.5分', 'metrics': '强推须同时满足：质量≥64、估值≥58、ROE≥10%、0红灯', 'logic': '高胜率核心重仓与逢低配置标的'},
                {'dim': '增持 / 中性 / 回避', 'w': '56–63.5 / 47–56 / <47', 'metrics': '触发2项及以上红灯且综合分<52或无拐点亏损自动判谨慎回避', 'logic': '严格执行仓位纪律与风控排雷'},
            ]
        },
        gradebox(),
        sourcebar(),
    ]
    return {
        'id': 'framework', 'label': '方法论',
        'hero': {
            'eyebrow': 'METHODOLOGY & QUANT-FUNDAMENTAL ENGINE v4',
            'title': '研究框架 <em>与全链路决策方法论</em>',
            'lead': '宏观出海 × Yahoo Finance 一致预期 × 总股东回报 × 财报防雷红线，让每一个子板块配置结论与每一只股票投资建议都经得起数据推敲。',
            'kpis': [
                {'label': '打分维度', 'num': 5, 'digits': 0, 'unit': '维'},
                {'label': '防雷红线', 'num': 10, 'digits': 0, 'unit': '项'},
                {'label': '估值锚数', 'num': 4, 'digits': 0, 'unit': '重'},
                {'label': '数据分级', 'num': 3, 'digits': 0, 'unit': '级 (A/B/C)'},
            ]
        },
        'blocks': blocks,
    }

# ==================== 9. COMPACT STOCK DETAILS FOR STOCKVIEW ====================
def build_stock_details():
    out = {}
    for c, r in STOCKS.items():
        lf = r['latest_fin']; km = r['kline']; fd = r['funds']; fo = r['forensic']; yfm = r['yf_meta']
        fyr, frev, fni, fgm = [], [], [], []
        for h in (r.get('hist_annual') or [])[-5:]:
            fyr.append('FY' + h['date'][2:4]); frev.append(h.get('rev')); fni.append(h.get('ni')); fgm.append(h.get('gm'))
        for yr in ('2026', '2027', '2028'):
            yy = r['years'][yr]
            fyr.append(yr[2:] + 'E'); frev.append(yy.get('rev')); fni.append(yy.get('ni')); fgm.append(None)

        out[c] = {
            'code': c, 'plain': r['plain'], 'name': r['name'], 'mkt': r['market'],
            'sector': r['sector'], 'sub_track': r['sub_track'],
            'price': r['price'], 'chg': r['chg'], 'mcap': r['mcap'],
            'ytd': km.get('ytd'), 'dd52': km.get('dd52'),
            'scores': r['scores'], 'rec': r['rec'],
            'ev': r.get('ev_ebitda'), 'csrc': r['years']['2026'].get('src'),
            'pe_pct': r.get('pe_pct_3y'), 'pe_med': r.get('pe_med_3y'), 'pe_fair': r.get('pe_fair_px'),
            'g27': r.get('ni_g27'), 'peg': r.get('peg'),
            'div': r.get('div_yield'), 'bb': r.get('buyback_yield'), 'bb_yi': r.get('buyback_yi'),
            'tot_y': r.get('total_yield'), 'div_sp': r.get('div_spread'), 'payout': r.get('payout'),
            'ov': r.get('overseas_pct'), 'exp_tag': r.get('export_tag'),
            'se': fo.get('sale_exp'), 'se_c': fo.get('sale_exp_chg'),
            'cl': fo.get('contract_liab'), 'cl_y': fo.get('contract_liab_yoy'),
            'ddm': r.get('ddm'), 'tp': r.get('target_price'), 'tp_up': r.get('target_upside'), 'upside': r.get('implied_upside'),
            'rev_chg': r.get('eps_rev_chg'), 'yf_u': yfm.get('up30'), 'yf_d': yfm.get('dn30'), 'yf_diff': r.get('yf_em_diff'),
            'bull': (r.get('rating') or {}).get('bull_pct'), 'rn': (r.get('rating') or {}).get('total'),
            'fr': r.get('foreign_ratings'),
            'y26': {'pe': r['years']['2026'].get('pe'), 'roe': r['years']['2026'].get('roe')},
            'y27': {'pe': r['years']['2027'].get('pe')}, 'y28': {'pe': r['years']['2028'].get('pe')},
            'lf': {'gm': lf.get('gm'), 'nm': lf.get('nm'), 'roe': lf.get('roe'), 'ocf_ni': lf.get('ocf_ni'),
                   'fcf': lf.get('fcf'), 'debt': lf.get('debt_ratio'), 'inv': lf.get('inv_days'), 'ar': lf.get('ar_days')},
            'fn': fd.get('n'), 'fdn': fd.get('dn'), 'fser': fd.get('series_v'), 'fnser': fd.get('series_n'),
            'l3': r.get('l3'), 'seg': r.get('segments'),
            'kd': [d[2:] for d in (km.get('chart_dates') or [])], 'kc': km.get('chart_close') or [], 'kma': km.get('chart_ma60') or [],
            'fyr': fyr, 'frev': frev, 'fni': fni, 'fgm': fgm,
        }
    return out

def main():
    tabs = [
        build_overview(), build_picks_tab(), build_stockview_tab(),
        build_macro_hf_tab(), build_funds_tab(),
    ]
    for sec in SECTOR_ORDER:
        tabs.append(build_subsector_tab(sec))
    tabs.append(build_framework_tab())

    META = {
        'name': '消费板块研究终端 v4', 'en': 'Consumer Sector Investment Terminal',
        'desc': 'A+H 119家消费行业专业研究与投资决策终端 v4：Yahoo Finance一致预期、真实回购总股东回报、销售费用率/合同负债防雷、出海营收敞口、一线房价与海关出口宏观时钟、八大子行业定量结论与119股深度诊断。',
        'asof': ASOF, 'updated': ASOF,
        'footerIntro': '消费行业专业股票研究与投资决策终端（v4），融合 Yahoo Finance 一致预期、近12M真实回购、财报防雷指标与宏观出海数据，实现从子板块配置到个股买卖建议的完整闭环。',
        'sources': [
            {'name': 'Yahoo Finance v10', 'note': '119股一致预期/EV-EBITDA/30D修正/目标价'},
            {'name': '腾讯证券行情与日K', 'url': 'https://qt.gtimg.cn', 'note': 'A/H 119股行情+500日K线'},
            {'name': '东方财富DataCenter/F10', 'note': '5年财报/销售费用/合同负债/回购/出海营收'},
            {'name': '国家统计局 & 海关 & 新浪期货', 'note': '41期社零/一线房价/出口/10大期货'},
            {'name': '公募季报与港股通/外资研报', 'note': '1012只公募12Q重仓 + 南向沽空 + 华尔街大行'},
        ],
        'updateNote': 'Yahoo Finance一致预期、行情、回购与期货更新至 {}；一线房价/海关出口/社零至2026-11；公募重仓至2026Q3。'.format(ASOF),
        'quoteNote': 'A股人民币、港股港元，市值不跨币种加总；港股Yahoo一致预期已按财年对齐并折算港元；涨=红、跌=绿。',
        'disclaimer': '网站内定量评分、估值锚与投资建议评级均属于基于公开数据的研究模型输出（C类），仅供研究参考，不构成个性化投资建议。',
        'version': '4.0',
    }

    def sanitize(obj):
        if isinstance(obj, float): return None if (math.isnan(obj) or math.isinf(obj)) else obj
        if isinstance(obj, list): return [sanitize(x) for x in obj]
        if isinstance(obj, dict): return {k: sanitize(v) for k, v in obj.items()}
        return obj

    D = sanitize({
        'meta': META, 'sectorOrder': SECTOR_ORDER,
        'fundQuarters': (FUNDS.get('meta') or {}).get('quarters') or [],
        'tabs': tabs, 'stockDetails': build_stock_details(),
    })

    out_path = os.path.join(ROOT, 'consumer', 'data', 'sector_data.js')
    txt = (
        '/* 消费板块研究终端 v4 · 数据文件\n'
        ' * 生成: consumer/scripts/gen_site_v3.py | 截至 ' + ASOF + '\n'
        ' * 覆盖: A股' + str(A['n_a']) + ' + 港股' + str(A['n_hk']) + ' = ' + str(A['n_stocks']) + '家 | 15个专业视图 (Yahoo Finance + 防雷 + 回购 + 出海)\n'
        ' */\nwindow.SECTOR_DATA = ' + json.dumps(D, ensure_ascii=False, separators=(',', ':'), allow_nan=False) + ';\n'
    )
    open(out_path, 'w', encoding='utf-8').write(txt)
    print('Wrote', out_path, len(txt), 'bytes ({:.2f} MB),'.format(len(txt) / 1048576.0), len(tabs), 'tabs')
    print('Tabs:', [(t['id'], t['label']) for t in tabs])

if __name__ == '__main__':
    main()
