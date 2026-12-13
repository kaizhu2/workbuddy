# -*- coding: utf-8 -*-
"""生成 consumer/data/sector_data.js —— 消费行业研究终端完整数据。"""
import json
from gen_header import *
from gen_pillars import build_pillar_tab
from gen_companies import build_companies_tab
from gen_enhance import (build_revision_block, build_corr_block, build_rating_block, build_dcf_block, build_hf_panel_block)
from gen_retail import build_retail_tab

META={
 'name':'消费板块研究','en':'Consumer Sector Research',
 'desc':'A股+港股消费行业八大子行业研究终端：CY2026/27/28分析师一致预期切换、高频中频数据交叉验证、事实与研判分离。仅供研究参考，不构成投资建议。',
 'asof':ASOF,'updated':'2026-12-13',
 'footerIntro':'消费板块研究子终端，覆盖食品饮料/农林牧渔/化妆品/商贸零售/家用电器/纺织服装/社会服务/轻工制造八大子行业，以 CY2026/27/28 一致预期为统一基准，结合高频中频数据做交叉验证。',
 'sources':[
   {'name':'腾讯证券行情','url':'https://qt.gtimg.cn','note':'A股/港股快照'},
   {'name':'同花顺/东方财富','note':'A股一致预期'},
   {'name':'搜猪网','note':'生猪/饲料现货'},
 ],
 'updateNote':'行情为 2026-12-11 收盘快照；一致预期、高频数据抓取于 2026-12-13；预测年度为分析师一致预期，非公司披露。',
 'quoteNote':'A股人民币、港股港元，市值不跨币种加总；涨=红、跌=绿（A股习惯）。',
 'disclaimer':'数据仅供研究框架演示，不构成投资建议。',
 'version':'1.0',
}

# ---------- 总览 ----------
def build_overview():
    blocks=[]
    stats={s:sec_stats(s) for s in SECTOR_ORDER}
    stance='结构性超配：食品饮料/家电 · 标配纺织服装/轻工 · 战术农林牧渔/社会服务'
    blocks.append({'type':'thesis','title':'板块核心观点 · 事实与研判分离',
      'subtitle':f'截至 {ASOF}｜事实为 A/B 类，预测/测算为 C 类｜不构成投资建议',
      'stance':stance,'stanceTone':'p-buy',
      'summary':
        '<p><b>一句话：</b>消费板块的核心矛盾是<b>弱复苏的需求</b>与<b>低预期、低估值、高股息</b>之间的错位。'
        '2026 年社零累计同比维持约 1% 的弱增长（10 月当月 4.65 万亿、同比 +0.4%），需求端仍偏弱；'
        '但龙头公司现金流稳健、分红率抬升，CY2026E 一致预期下八大子行业 PE 中位数普遍落在 15–22× 区间，'
        '估值处于历史偏低分位。<b>配置主线：</b>以高股息、强现金流的食品饮料/家电为底仓，'
        '以出口韧性与国货崛起的纺织服装/化妆品为进攻，农林牧渔等待猪周期反转确认，社会服务关注出行链的高频改善。</p>',
      'points':[
        {'k':'1 · 需求弱复苏','v':'社零 2026 年 1–10 月累计 41.65 万亿元、累计同比约 +1.0%，单月同比在 -0.6%~+1.7% 区间波动，需求端仍处弱修复通道，缺乏总量弹性。','src':'国家统计局/akshare · A'},
        {'k':'2 · 估值低分位','v':f'八大子行业 CY2026E PE 中位数 15–22×（食品饮料 {stats["食品饮料"]["pe26"]}×、家电 {stats["家用电器"]["pe26"]}×、纺服 {stats["纺织服装"]["pe26"]}×），处于近年偏低区间，安全边际较高。','src':'一致预期测算 · B/C'},
        {'k':'3 · 盈利 FY26→27 修复','v':f'按一致预期，2027 相对 2026 净利增速中位数：农林牧渔 {stats["农林牧渔"]["growth"]}%（猪周期低基数）、商贸零售 {stats["商贸零售"]["growth"]}%、社会服务 {stats["社会服务"]["growth"]}%，盈利修复是主线。','src':'一致预期 · B'},
        {'k':'4 · 猪周期底部','v':'生猪现货 9.70 元/公斤（12-13），搜猪生猪价格指数 68.63（12-07）处于低位区间；玉米 2.14、配合饲料 2.68 元/公斤，成本端下移利好养殖利润修复。一致预期 2026 年牧原仍亏、2027 转正。','src':'搜猪网 · A/B'},
        {'k':'5 · 高股息防御','v':'白酒/家电龙头自由现金流充沛、分红率抬升，在弱需求+低利率环境下具类债防御属性；需警惕批价下行与库存周期对短期业绩的扰动。','src':'研究判断 · C'},
      ],
      'pillars':[
        {'name':'食品饮料','stance':'超配','tone':'p-buy','view':'<b>高股息底仓。</b>白酒需求与批价承压，但龙头现金流与分红提供防御；大众品温和修复。','industry':'社零餐饮温和；白酒批价下行压力','valuation':f'CY26E PE 中位 {stats["食品饮料"]["pe26"]}×','price':f'当日中位 {pct(stats["食品饮料"]["chg"])}'},
        {'name':'家用电器','stance':'超配','tone':'p-buy','view':'<b>以旧换新+出口韧性。</b>龙头海外产能布局对冲关税，估值低、股息高。','industry':'以旧换新政策延续；出口韧性','valuation':f'CY26E PE 中位 {stats["家用电器"]["pe26"]}×','price':f'当日中位 {pct(stats["家用电器"]["chg"])}'},
        {'name':'纺织服装','stance':'标配','tone':'p-hold','view':'<b>国货+出口双主线。</b>运动服饰库存去化接近尾声，制造龙头订单修复。','industry':'出口订单回暖；棉花价格平稳','valuation':f'CY26E PE 中位 {stats["纺织服装"]["pe26"]}×','price':f'当日中位 {pct(stats["纺织服装"]["chg"])}'},
        {'name':'商贸零售','stance':'标配','tone':'p-hold','view':'<b>结构分化。</b>新消费/情绪价值赛道高增，传统零售承压；黄金珠宝受金价支撑。','industry':'社零弱复苏；黄金珠宝韧性','valuation':f'CY26E PE 中位 {stats["商贸零售"]["pe26"]}×','price':f'当日中位 {pct(stats["商贸零售"]["chg"])}'},
        {'name':'化妆品','stance':'标配','tone':'p-hold','view':'<b>国货崛起。</b>大单品+多渠道驱动，玻尿酸/重组胶原等生物材料差异化。','industry':'大促节奏；抖音渠道红利','valuation':f'CY26E PE 中位 {stats["化妆品"]["pe26"]}×','price':f'当日中位 {pct(stats["化妆品"]["chg"])}'},
        {'name':'农林牧渔','stance':'战术','tone':'p-hold','view':'<b>猪周期底部布局。</b>供给去化+成本下移，2027 盈利弹性大，但反转时点不确定。','industry':'生猪价 9.70；能繁去化','valuation':f'CY27E PE 中位 {stats["农林牧渔"]["pe27"]}×','price':f'当日中位 {pct(stats["农林牧渔"]["chg"])}'},
        {'name':'社会服务','stance':'标配','tone':'p-hold','view':'<b>出行链高频改善。</b>旅游/餐饮/酒店修复，免税仍承压；关注暑期与节假日数据。','industry':'出行人次；酒店 RevPAR','valuation':f'CY26E PE 中位 {stats["社会服务"]["pe26"]}×','price':f'当日中位 {pct(stats["社会服务"]["chg"])}'},
        {'name':'轻工制造','stance':'标配','tone':'p-hold','view':'<b>地产链拖累 vs 出口韧性。</b>家居受地产竣工下行压制，造纸/包装竞争格局改善。','industry':'地产竣工；纸价','valuation':f'CY26E PE 中位 {stats["轻工制造"]["pe26"]}×','price':f'当日中位 {pct(stats["轻工制造"]["chg"])}'},
      ],
      'note':'研判为基于公开数据的研究判断（C 类），非公司披露、非投资建议。PE 为 CY2026E 一致预期口径。涨=红、跌=绿。'})

    # KPI
    blocks.append({'type':'kpi','items':[
      {'label':'社零累计同比(1-10月)','num':1.0,'digits':1,'unit':'%','pct':None,'sub':'弱复苏'},
      {'label':'生猪现货(12-13)','num':9.70,'digits':2,'unit':'元/kg'},
      {'label':'食品饮料 CY26E PE中位','num':stats['食品饮料']['pe26'],'digits':1,'unit':'×'},
      {'label':'覆盖标的','num':110,'digits':0,'unit':'家','sub':'A股76/港股34'},
    ]})

    # 子行业中位读数 heattable
    rows=[]
    for s in SECTOR_ORDER:
        stt=stats[s]
        rows.append({'name':s,'n':stt['n'],'chg':stt['chg'],'pe26':stt['pe26'],'pe27':stt['pe27'],'growth':stt['growth'],'stance':{'食品饮料':'超配','家用电器':'超配','纺织服装':'标配','商贸零售':'标配','化妆品':'标配','农林牧渔':'战术','社会服务':'标配','轻工制造':'标配'}[s]})
    blocks.append({'type':'heattable','title':'八大子行业中位读数（110 家统一基准）',
      'subtitle':'按子行业取中位数｜CY2026/27E 一致预期｜红涨绿跌',
      'columns':[
        {'key':'name','label':'子行业','align':'left'},{'key':'n','label':'样本','digits':0},
        {'key':'chg','label':'当日涨跌%','type':'heat','digits':2},
        {'key':'pe26','label':'CY26E PE','unit':'×','digits':1},
        {'key':'pe27','label':'CY27E PE','unit':'×','digits':1},
        {'key':'growth','label':'净利增速26→27%','digits':1},
        {'key':'stance','label':'研判','align':'left'},
      ],'rows':rows,
      'note':'来源：腾讯行情（当日涨跌）+ 同花顺/东财一致预期（PE/增速）。营收/净利为一致预期测算，研判为 C 类，不构成投资建议。'})

    # 社零月度 chart
    retail=M['retail'][-30:]
    blocks.append({'type':'chart','id':'ov_retail','title':'社会消费品零售总额 · 当月值与同比',
      'subtitle':'近 30 个月｜当月(亿元) 柱 + 同比(%) 线｜需求弱复苏',
      'x':[r[0].replace('年','-').replace('月份','') for r in retail],
      'yAxes':[{'type':'value','name':'当月(亿元)'},{'type':'value','name':'同比%'}],
      'series':[
        {'name':'社零当月(亿元)','type':'bar','data':[r[1] for r in retail],'colorBySign':False,'yAxisIndex':0},
        {'name':'同比%','type':'line','data':[r[2] for r in retail],'yAxisIndex':1,'color':'#c8322b','symbolSize':3},
      ],'height':340,'gridLeft':60,
      'csv':[['月份','当月亿元','同比%']]+[[r[0],r[1],r[2]] for r in retail],'csvName':'retail_monthly.csv',
      'note':'来源：akshare macro_china_consumer_goods_retail（国家统计局口径）。2026 年单月同比在 -0.6%~+1.7% 区间，需求弱复苏。'})

    # 周期定位仪
    blocks.append({'type':'cyclegauge','asof':ASOF,'score':32,
      'color':'#1f8a5f','labels':['底部','复苏','扩张','过热','见顶'],'position':1,
      'signals':[
        {'name':'社零当月同比(10月)','dir':'flat','value':'+0.4%（弱复苏）','src':'统计局 · 2026-10'},
        {'name':'社零累计同比(1-10月)','dir':'flat','value':'+1.0%','src':'统计局 · 2026-10'},
        {'name':'生猪现货','dir':'down','value':'9.70 元/kg（低位）','src':'搜猪网 · 12-13'},
        {'name':'生猪价格指数','dir':'down','value':'68.63（底部区间）','src':'搜猪网 · 12-07'},
        {'name':'商品现货指数','dir':'flat','value':'999（低位平稳）','src':'akshare · 12-12'},
        {'name':'消费板块估值','dir':'down','value':'CY26E PE 中位 15–22×','src':'一致预期 · B'},
      ],
      'note':'周期温度 32/100 = 需求弱复苏、估值低分位、成本端下移。消费为后周期防御板块，温度读数低不代表看空，而是"低预期+高股息"的配置窗口。领先指标为研究设定（C 类）。'})

    # 净利增速分布 chart（20-27 by sector）已由 heattable 覆盖，改做 PE 对比
    blocks.append({'type':'chart','id':'ov_pe','title':'八大子行业估值对比 · CY2026E vs CY2027E PE 中位',
      'subtitle':'一致预期口径｜倍(×)｜2027 盈利修复驱动估值下移',
      'x':SECTOR_ORDER,
      'yAxes':[{'type':'value','name':'PE(×)'}],
      'series':[
        {'name':'CY2026E PE','type':'bar','data':[stats[s]['pe26'] for s in SECTOR_ORDER],'color':'#9fb3c8'},
        {'name':'CY2027E PE','type':'bar','data':[stats[s]['pe27'] for s in SECTOR_ORDER],'color':'#c8322b'},
      ],'height':320,'boundaryGap':True,
      'csv':[['子行业','CY26E PE','CY27E PE']]+[[s,stats[s]['pe26'],stats[s]['pe27']] for s in SECTOR_ORDER],'csvName':'sector_pe.csv',
      'note':'来源：110 家标的分析师一致预期聚合取中位。CY2027E PE 普遍低于 CY2026E，反映盈利修复预期；周期为 C 类测算。'})

    # 子行业逻辑相关矩阵
    blocks.append(build_corr_block())

    # 传导链
    blocks.append({'type':'flowchain','title':'消费传导链 · 从宏观到利润池',
      'subtitle':'居民收入/信心 × 渠道库存 × 成本 → 环节利润再分配',
      'nodes':[
        {'name':'宏观变量','desc':'居民收入、消费信心、社零、利率','data':'社零累计同比 +1.0%；弱复苏','src':'统计局 · A'},
        {'name':'需求结构','desc':'必选稳健 vs 可选分化；出行链修复','data':'餐饮温和；出行高频改善','src':'统计局/平台数据 · B'},
        {'name':'渠道库存','desc':'白酒/纺服渠道去库，叠加电商大促节奏','data':'白酒批价下行；纺服库存去化','src':'产业调研 · B/C'},
        {'name':'成本端','desc':'生猪/玉米/饲料、原材料、运费','data':'生猪 9.70；饲料 2.68 下移','src':'搜猪网 · A'},
        {'name':'品牌/制造','desc':'品牌溢价、规模效应、出海产能','data':'龙头现金流稳、分红抬升','src':'公司公告 · A'},
        {'name':'利润池再分配','desc':'品牌端 > 渠道端；龙头 > 尾部','data':'集中度提升，龙头集中度提高','src':'研究判断 · C'},
        {'name':'权益映射','desc':'一致预期 EPS × 估值分位 × 股息率','data':'CY26E PE 中位 15–22×','src':'一致预期 · B'},
      ],'note':'框架推演（C 类）；引用的社零/生猪/饲料数据为公开源（A/B）。环节价值量与利润池为研究判断。'})

    # 评分卡
    blocks.append({'type':'scorecard','title':'消费板块配置持续性评分卡','subtitle':'6 维度证据/反证/观察｜满分 24，越高越可持续',
      'total':13,'max':4,'items':[
        {'name':'需求验证','score':2,'evidence':'社零累计 +1.0%，出行链高频改善','counter':'单月同比波动大，缺总量弹性','observe':'月度社零、节假日消费数据'},
        {'name':'成本/利润','score':3,'evidence':'生猪/饲料成本下移，养殖利润修复','counter':'原材料与运费反复','observe':'猪价、饲料价、毛利率'},
        {'name':'库存周期','score':2.5,'evidence':'白酒/纺服渠道去库推进','counter':'批价下行、去库时点不确定','observe':'批价、库存周转天数'},
        {'name':'估值/股息','score':3.5,'evidence':'CY26E PE 15–22×，龙头高股息','counter':'盈利若下修估值抬升','observe':'一致预期修正、分红率'},
        {'name':'政策/出海','score':2,'evidence':'以旧换新延续，出海产能对冲关税','counter':'关税与地缘扰动','observe':'政策续期、海外订单'},
        {'name':'市场情绪','score':0,'evidence':'板块估值低分位提供安全边际','counter':'消费配置意愿偏低、资金分歧','observe':'ETF 资金流、北向持仓'},
      ],'note':'评分是研究设定（C 类），基于上述公开证据/反证。合计 13/24 = 基本面稳健但需求与情绪偏弱，属"低预期+防御"配置窗口。'})

    # 证伪清单
    blocks.append({'type':'falsify','title':'交易触发器 · 证伪清单','subtitle':'当前值 → 阈值 → 状态 → 触发后动作（非预测，是预案）',
      'items':[
        {'sig':'社零同比转负','now':'10月 +0.4%','threshold':'连续 2 月同比 <0','status':'关注','src':'统计局 · A'},
        {'sig':'白酒批价持续下行','now':'龙头批价承压','threshold':'主力单品批价跌破成本线','status':'关注','src':'产业调研 · B/C'},
        {'sig':'猪周期反转落空','now':'生猪 9.70 元/kg','threshold':'猪价 <8 元且能繁去化停滞','status':'未触发','src':'搜猪网 · A'},
        {'sig':'一致预期下修','now':'CY26/27 盈利修复','threshold':'子行业净利增速转负>10%','status':'未触发','src':'一致预期 · B'},
        {'sig':'以旧换新政策退出','now':'政策延续','threshold':'补贴退坡或取消','status':'未触发','src':'政策 · A'},
        {'sig':'出口关税升级','now':'出海产能对冲','threshold':'加征关税覆盖主要品类','status':'关注','src':'政策 · B'},
      ],'note':'当前值/阈值来自公开源（A/B/C），触发后动作（减仓/对冲/重做模型）为研究设定（C 类），需结合仓位管理，非投资建议。'})

    # 事件轴
    blocks.append({'type':'timeline','title':'近期催化与事件轴','subtitle':'政策 / 数据 / 产业节点｜标注来源与可靠度',
      'events':[
        {'date':'2026-12-13','title':'生猪现货回升至 9.70 元/kg','dir':'利多','tone':'p-buy','who':'农林牧渔','impact':'成本端配合，养殖利润边际修复','src':'搜猪网 · A'},
        {'date':'2026-12-12','title':'商品现货指数 999，低位平稳','dir':'中性','tone':'p-hold','who':'成本端','impact':'原材料价格温和，利好中下游毛利','src':'akshare · B'},
        {'date':'2026-11','title':'10 月社零 4.65 万亿、同比 +0.4%','dir':'中性','tone':'p-hold','who':'全行业','impact':'需求弱复苏延续，期待政策提振','src':'统计局 · A'},
        {'date':'2026-Q4','title':'以旧换新政策延续预期','dir':'利多','tone':'p-buy','who':'家电','impact':'支撑家电内需，龙头受益','src':'政策预期 · C'},
        {'date':'2026-Q3','title':'白酒渠道去库推进、批价承压','dir':'利空','tone':'p-sell','who':'食品饮料','impact':'短期业绩扰动，长期看集中度提升','src':'产业调研 · B/C'},
        {'date':'2026-Q2','title':'运动服饰出口订单回暖','dir':'利多','tone':'p-buy','who':'纺织服装','impact':'制造龙头订单与产能利用率修复','src':'产业数据 · B'},
      ],'note':'事件来自公开信息，影响为研究判断（C 类）。'})

    blocks.append(gradebox())
    blocks.append(sourcebar())
    return {'id':'overview','label':'总览','hero':{
      'eyebrow':'CONSUMER · SECTOR RESEARCH','title':'消费板块 <em>八大子行业研究框架</em>',
      'lead':'食品饮料/农林牧渔/化妆品/商贸零售/家用电器/纺织服装/社会服务/轻工制造 · A股/港股 110 家统一基准 · CY2026/27/28 一致预期切换 · 高频中频交叉验证。事实数据与研究研判分离。',
      'kpis':[
        {'label':'覆盖标的','num':110,'digits':0,'unit':'家'},
        {'label':'子行业','num':8,'digits':0,'unit':'个'},
        {'label':'社零累计同比','num':1.0,'digits':1,'unit':'%'},
        {'label':'周期温度','num':32,'digits':0,'unit':'/100'},
      ]},'blocks':blocks}

# ---------- 高频数据 tab ----------
def build_highfreq():
    blocks=[]
    blocks.append({'type':'prose','title':'高频/中频数据体系','html':
      '<p>消费研究的核心在于<b>高频数据领先财务数据</b>。本页汇总可从公开源获取的真实高频/中频指标：'
      '<b>日度</b>（生猪/玉米/豆粕/配合饲料现货）、<b>周度</b>（生猪价格指数）、<b>月度</b>（社零）、'
      '<b>周度</b>（商品现货指数）。这些指标用于验证子行业景气与成本变化，而非直接等同于公司业绩。</p>'})
    # 生猪价格综合图
    hp=M['hog_price'][-15:]
    blocks.append({'type':'chart','id':'hf_hog','title':'生猪与饲料现货价格 · 日度',
      'subtitle':'近 15 日｜元/公斤｜成本端下移利好养殖利润',
      'x':[r[0][5:] for r in hp],
      'yAxes':[{'type':'value','name':'元/公斤'}],
      'series':[
        {'name':'生猪(搜猪)','type':'line','data':[r[1] for r in hp],'color':'#c8322b','symbolSize':4},
        {'name':'玉米','type':'line','data':[dict(M['corn_price'])[r[0]] if r[0] in dict(M['corn_price']) else None for r in hp],'color':'#2b5f8a','symbolSize':3},
        {'name':'配合饲料','type':'line','data':[dict(M['feed_price'])[r[0]] if r[0] in dict(M['feed_price']) else None for r in hp],'color':'#8a6d2b','symbolSize':3},
      ],'height':340,'gridLeft':54,
      'csv':[['日期','生猪','玉米','配合饲料']]+[[r[0],r[1],dict(M['corn_price']).get(r[0]),dict(M['feed_price']).get(r[0])] for r in hp],'csvName':'hog_feed_daily.csv',
      'note':'来源：搜猪网 spot_hog_lean_price_soozhu / spot_corn_price_soozhu / spot_mixed_feed_soozhu。搜猪网日度序列公开窗口约 15 天。'})
    # 生猪指数长周期
    hi=M['hog_index'][-104:]
    blocks.append({'type':'chart','id':'hf_hogidx','title':'生猪价格指数 · 周度长周期',
      'subtitle':'近 104 周｜指数｜底部区间震荡，产能去化中',
      'x':[r[0][2:] for r in hi],
      'yAxes':[{'type':'value','name':'指数'}],
      'series':[{'name':'生猪价格指数','type':'line','data':[r[1] for r in hi],'color':'#c8322b','symbol':'none','area':0.08}],
      'height':300,'gridLeft':50,
      'csv':[['日期','指数']]+[[r[0],r[1]] for r in hi],'csvName':'hog_index_weekly.csv',
      'note':'来源：搜猪网 index_hog_spot_price（含 4/6/12 月均线）。指数处于底部区间，印证猪周期磨底。'})
    # 商品指数
    ci=E['commodity_idx'][-80:]
    blocks.append({'type':'chart','id':'hf_comm','title':'大宗商品现货指数 · 周度',
      'subtitle':'近 80 周｜指数｜成本端温和',
      'x':[r[0][2:] for r in ci],
      'yAxes':[{'type':'value','name':'指数'}],
      'series':[{'name':'商品现货指数','type':'line','data':[r[1] for r in ci],'color':'#2b5f8a','symbol':'none'}],
      'height':280,'gridLeft':50,
      'csv':[['日期','指数']]+[[r[0],r[1]] for r in ci],'csvName':'commodity_index.csv',
      'note':'来源：akshare macro_china_commodity_price_index。指数 999，成本端温和，利好中下游毛利修复。'})
    # 高频快照表
    blocks.append({'type':'heattable','title':'高频价格快照','subtitle':'日度现货与月度社零｜截至 2026-12-13',
      'columns':[
        {'key':'name','label':'指标','align':'left'},{'key':'val','label':'最新值','digits':2},
        {'key':'unit','label':'单位','align':'left'},{'key':'date','label':'日期','align':'left'},
        {'key':'freq','label':'频率','align':'left'},{'key':'src','label':'来源','align':'left'},
      ],'rows':[
        {'name':'生猪现货','val':9.70,'unit':'元/公斤','date':'2026-12-13','freq':'日','src':'搜猪网'},
        {'name':'玉米现货','val':2.14,'unit':'元/公斤','date':'2026-12-13','freq':'日','src':'搜猪网'},
        {'name':'豆粕现货','val':3.40,'unit':'元/公斤','date':'2026-12-13','freq':'日','src':'搜猪网'},
        {'name':'配合饲料','val':2.68,'unit':'元/公斤','date':'2026-12-13','freq':'日','src':'搜猪网'},
        {'name':'生猪价格指数','val':68.63,'unit':'指数','date':'2026-12-07','freq':'周','src':'搜猪网'},
        {'name':'商品现货指数','val':999.0,'unit':'指数','date':'2026-12-12','freq':'周','src':'akshare'},
        {'name':'社零当月','val':46462.5,'unit':'亿元','date':'2026-10','freq':'月','src':'统计局'},
        {'name':'社零当月同比','val':0.4,'unit':'%','date':'2026-10','freq':'月','src':'统计局'},
      ],'note':'搜猪网日度序列公开窗口约 15 天；生猪指数为周度。数据用于景气观察，非公司业绩预测。'})
    blocks.append(sourcebar())
    return {'id':'highfreq','label':'高频数据','hero':{
      'eyebrow':'HIGH-FREQUENCY DATA','title':'高频 <em>中频数据看板</em>',
      'lead':'日度现货、周度指数、月度社零——用真实高频数据交叉验证消费子行业景气与成本变化，领先于财务数据。',
      'kpis':[{'label':'生猪现货','num':9.70,'digits':2,'unit':'元/kg'},{'label':'生猪指数','num':68.63,'digits':1,'unit':''},{'label':'社零同比(10月)','num':0.4,'digits':1,'unit':'%'},{'label':'商品指数','num':999,'digits':0,'unit':''}],
    },'blocks':blocks}

def main():
    tabs=[build_overview(),build_highfreq(),build_retail_tab()]
    for sec in SECTOR_ORDER:
        tabs.append(build_pillar_tab(sec))
    tabs.append(build_companies_tab())
    tabs.append(build_framework_tab())
    D={'meta':META,'tabs':tabs}
    out='/* 消费板块研究 · 数据文件\n * 生成: consumer_build/gen_site.py | 行情 2026-12-11\n * 可靠度: A一手 / B二手 / C推演 | 涨=红 跌=绿\n */\nwindow.SECTOR_DATA = '+json.dumps(D,ensure_ascii=False,separators=(',',':'))+';\n'
    open('consumer/data/sector_data.js','w').write(out)
    print('wrote sector_data.js',len(out),'bytes,',len(tabs),'tabs')
    print('tabs:',[t['id'] for t in tabs])

def build_framework_tab():
    blocks=[]
    blocks.append({'type':'prose','title':'研究框架方法论','html':
      '<p><b>1 · 统一口径：</b>A股人民币、港股港元，市值不跨币种加总。所有个股财务以 <b>CY2026/27/28 分析师一致预期</b>为统一基准，'
      '通过标签切换呈现；PE/PS/PB 均按对应年度测算。事实（行情/现货/社零）与研究研判分层标注。</p>'
      '<p><b>2 · 数据推导链：</b>行情（腾讯快照）→ 一致预期 EPS（同花顺/东财/ET）→ 净利 = EPS×股本 → 营收 = 净利÷行业净利率（C 类测算）→ '
      'PE = 价格÷EPS → 高速数据（生猪/饲料/社零/商品指数）验证景气。营收为框架演示测算，非公司披露。</p>'
      '<p><b>3 · 必选 vs 可选：</b>必选消费（食品饮料/农林牧渔）看需求刚性与成本周期；可选消费（家电/纺服/化妆品/零售/社服）看渠道库存与消费信心；'
      '制造属性（轻工/纺服制造）看出口订单与产能利用率。不同属性的估值方法不同：品牌看 PE/DCF，周期看 PB/正常化盈利。</p>'
      '<p><b>4 · 用证伪清单决策：</b>催化剂是可被证伪的命题。当社零转负、批价破位、猪价跌破成本、一致预期下修等信号出现时，'
      '应回到对应章节重做分析，而非简单加减仓。</p>'})
    blocks.append({'type':'viewpoint','tag':'数据纪律','sub':'事实(A/B) + 预测(B) + 测算(C) 分层',
      'items':[
        {'tag':'事实','html':'行情快照、社零、现货价格为公开可核查事实（A/B 类），标注来源与日期。'},
        {'tag':'预测','html':'CY2026/27/28 财务为分析师一致预期（B 类），是预测值而非已实现事实，随机构修正而变动。'},
        {'tag':'测算','html':'营收（净利÷行业净利率）、景气温度、评分卡、目标区间为框架测算/研判（C 类），仅供演示。'},
      ]})
    blocks.append(gradebox())
    blocks.append(sourcebar())
    return {'id':'framework','label':'研究框架','hero':{
      'eyebrow':'METHODOLOGY','title':'研究框架 <em>与数据纪律</em>',
      'lead':'统一口径、推导链条、必选可选分类、证伪清单——把事实与研判分层，让每一个数字可追溯。',
      'kpis':[{'label':'数据分级','num':3,'digits':0,'unit':'级'},{'label':'覆盖标的','num':110,'digits':0,'unit':'家'},{'label':'子行业','num':8,'digits':0,'unit':'个'},{'label':'预测年度','num':3,'digits':0,'unit':'个'}]},
      'blocks':blocks}

if __name__=='__main__':
    main()
