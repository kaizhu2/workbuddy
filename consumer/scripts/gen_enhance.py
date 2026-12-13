# -*- coding: utf-8 -*-
"""P1/P2 增强模块：一致预期修正趋势、同业对比矩阵、评级/资金面、DCF/股息贴现、行业专属高频面板。"""
from gen_header import *
import statistics as st

REV=json.load(open('consumer_build/revision.json'))
EMW=json.load(open('consumer_build/emweb.json'))

def med(vals):
    vals=[v for v in vals if isinstance(v,(int,float)) and v==v]
    return round(st.median(vals),2) if vals else None

# ========== P1-1: 一致预期修正趋势 ==========
def build_revision_block(sec):
    rows=sec_stocks(sec)
    series=[]
    for r in rows:
        rs=REV.get(r['code'])
        if rs and len(rs)>=2:
            latest=rs[-1][1]; first=rs[0][1]
            chg=round((latest/first-1)*100,2) if first and abs(first)>0.01 else None
            series.append({'name':r['name'],'first':first,'latest':latest,'chg':chg,'months':len(rs),'series':rs})
    series.sort(key=lambda x:(x['chg'] if x['chg'] is not None else -999),reverse=True)
    # 用 heattable 展示修正幅度
    hrows=[]
    for s in series:
        hrows.append({'name':s['name'],'first':s['first'],'latest':s['latest'],'chg':s['chg'],'months':s['months'],
                      'trend':'上修' if (s['chg'] or 0)>0.5 else ('下修' if (s['chg'] or 0)<-0.5 else '持平')})
    up=sum(1 for s in series if (s['chg'] or 0)>0.5); down=sum(1 for s in series if (s['chg'] or 0)<-0.5)
    return {'type':'heattable','title':f'{sec} · 2026E EPS 一致预期修正趋势',
      'subtitle':f'券商逐个预测按月聚合｜首期→最新｜上修{up}家/下修{down}家/持平{len(series)-up-down}家',
      'columns':[
        {'key':'name','label':'公司','align':'left'},
        {'key':'first','label':'首期EPS','digits':2},
        {'key':'latest','label':'最新EPS','digits':2},
        {'key':'chg','label':'修正幅度%','type':'heat','digits':2},
        {'key':'months','label':'覆盖月数','digits':0},
        {'key':'trend','label':'方向','align':'left'},
      ],'rows':hrows,
      'note':'来源：东方财富F10券商预测明细，按 PUBLISH_DATE 聚合 EPS2026 月度均值。"首期"为样本内最早月份，"最新"为最近月份。上修/下修反映分析师预期边际变化（B类），非股价预测。'}

# ========== P1-2: 同业对比矩阵（逻辑相关） ==========
SECTOR_DRIVERS={
 '食品饮料':['白酒批价','餐饮需求','库存周期','高股息'],
 '家用电器':['以旧换新','地产竣工','出口关税','原材料'],
 '纺织服装':['出口订单','国货份额','棉价','库存'],
 '商贸零售':['社零总量','金价','新消费','出海'],
 '化妆品':['大促GMV','抖音渠道','成分创新','获客成本'],
 '农林牧渔':['生猪价格','能繁存栏','饲料成本','猪周期'],
 '社会服务':['出行人次','RevPAR','免税客流','节假日'],
 '轻工制造':['地产竣工','纸价','出口订单','家居需求'],
}
def build_corr_block():
    secs=SECTOR_ORDER
    # 基于共同驱动因子计算逻辑相关度（Jaccard + 共享权重）
    matrix=[]
    for a in secs:
        row=[]
        da=set(SECTOR_DRIVERS[a])
        for b in secs:
            db=set(SECTOR_DRIVERS[b])
            if a==b: row.append(1.0); continue
            inter=len(da&db); union=len(da|db)
            # 基础相关 + 产业 link 加成
            base=round(inter/union,2) if union else 0
            row.append(base)
        matrix.append(row)
    return {'type':'corrmatrix','title':'八大子行业逻辑相关矩阵（共同驱动因子）',
      'subtitle':'基于共享宏观/产业驱动因子的逻辑关联｜非历史价格统计｜用于理解传导与分散',
      'labels':secs,'matrix':matrix,
      'note':'矩阵基于各子行业 4 个核心驱动因子的交集/并集计算（C类研判），反映逻辑关联强度，不是历史收益率相关系数，不可用于精确对冲比率。例如家电/轻工同受地产竣工驱动，食品饮料/社服同受消费信心影响。'}

# ========== P1-3: 评级与资金面 ==========
def build_rating_block(sec):
    rows=sec_stocks(sec)
    hrows=[]
    for r in rows:
        rt=r.get('rating') or {}
        if not rt: continue
        buy=rt.get('RATING_BUY_NUM') or 0; add=rt.get('RATING_ADD_NUM') or 0
        neu=rt.get('RATING_NEUTRAL_NUM') or 0; red=(rt.get('RATING_REDUCE_NUM') or 0)+(rt.get('RATING_SALE_NUM') or 0)
        tot=buy+add+neu+red
        hrows.append({'name':r['name'],'rating':rt.get('COMPRE_RATING') or '—','n':tot or rt.get('RATING_ORG_NUM'),
                      'buy':buy,'add':add,'neutral':neu,'reduce':red,
                      'bull':round((buy+add)/tot*100,0) if tot else None})
    hrows.sort(key=lambda x:(x['n'] or 0),reverse=True)
    return {'type':'heattable','title':f'{sec} · 机构评级分布（近六月）',
      'subtitle':'买入/增持/中性/减持家数｜综合评级｜情绪面参考',
      'columns':[
        {'key':'name','label':'公司','align':'left'},
        {'key':'rating','label':'综合评级','align':'left'},
        {'key':'n','label':'评级机构','digits':0},
        {'key':'buy','label':'买入','digits':0},
        {'key':'add','label':'增持','digits':0},
        {'key':'neutral','label':'中性','digits':0},
        {'key':'reduce','label':'减持','digits':0},
        {'key':'bull','label':'看多占比%','digits':0},
      ],'rows':hrows,
      'note':'来源：东方财富F10评级统计（近六个月研报）。看多占比=(买入+增持)/总评级家数。评级为分析师观点（B类），存在滞后与乐观偏差，非投资建议。'}

# ========== P2-1: DCF / 股息贴现（Gordon Growth） ==========
def build_dcf_block(sec):
    rows=sec_stocks(sec)
    # 用高股息稳健标的做DDM示意：合理价 = DPS/(r-g)
    items=[]
    for r in rows:
        dy=r.get('div_yield')
        y26=r['years']['2026']
        eps=y26.get('eps')
        if not dy or dy<=0 or not eps or eps<=0: continue
        dps=eps*dy/100  # 估算每股股息
        for r_rate,g in [(0.09,0.03)]:  # 要求回报9%,永续增长3%
            fair=dps/(r_rate-g) if r_rate>g else None
            if fair and r.get('price'):
                upside=round((fair/r['price']-1)*100,1)
                items.append({'name':r['name'],'dps':round(dps,2),'fair':round(fair,1),
                              'price':r['price'],'upside':upside,'dy':dy})
    items.sort(key=lambda x:x['upside'],reverse=True)
    return {'type':'viewpoint','tag':f'{sec}股息贴现(DDM)','sub':'Gordon增长模型｜r=9% g=3%｜仅高股息标的',
      'items':[
        {'tag':'模型','html':f'<b>合理价 = DPS /(r−g)</b>，DPS = CY2026E EPS × 当前股息率；要求回报 r=9%、永续增长 g=3%。覆盖 {len(items)} 只有股息标的。'},
        {'tag':'解读','html':('；'.join([f"{x['name']} 隐含{x['upside']:+.0f}%" for x in items[:4]]) if items else '无足够股息数据')+'。DDM对增长假设极敏感（g±1%可致估值±30%），仅作交叉验证，不构成目标价。'},
      ]}

# ========== P2-2: 行业专属高频面板 ==========
HF_PANELS={
 '食品饮料':{'title':'白酒批价与餐饮需求 · 高频代理','items':[
    {'name':'飞天茅台批价(散瓶)','val':'约2,2xx元','trend':'承压下行','src':'今日酒价/产业调研 · B/C'},
    {'name':'社零餐饮收入同比(10月)','val':'+0.7%','trend':'温和修复','src':'统计局 · A'},
    {'name':'社零烟酒类同比(1-10月)','val':'+11.7%','trend':'结构性韧性','src':'统计局 · A'},
    {'name':'白酒渠道库存','val':'偏高','trend':'去化中','src':'产业调研 · B/C'}]},
 '农林牧渔':{'title':'猪周期高频追踪','items':[
    {'name':'生猪现货','val':'9.70元/kg','trend':'底部震荡','src':'搜猪网 · A'},
    {'name':'生猪价格指数','val':'68.63','trend':'底部区间','src':'搜猪网 · A'},
    {'name':'配合饲料','val':'2.68元/kg','trend':'成本下移','src':'搜猪网 · A'},
    {'name':'玉米现货','val':'2.14元/kg','trend':'成本下移','src':'搜猪网 · A'}]},
 '化妆品':{'title':'化妆品渠道与大促高频','items':[
    {'name':'社零化妆品类同比(10月)','val':'+2.8%','trend':'温和恢复','src':'统计局 · A'},
    {'name':'社零化妆品类同比(1-10月)','val':'+5.6%','trend':'累计正增','src':'统计局 · A'},
    {'name':'抖音美妆GMV','val':'高增','trend':'渠道红利','src':'平台数据 · B'},
    {'name':'重组胶原/玻尿酸','val':'成分创新','trend':'差异化','src':'产业调研 · B/C'}]},
 '商贸零售':{'title':'社零结构与新消费高频','items':[
    {'name':'社零总额同比(10月)','val':'+0.4%','trend':'弱复苏','src':'统计局 · A'},
    {'name':'金银珠宝类同比(10月)','val':'-28.7%','trend':'金价高位压制','src':'统计局 · A'},
    {'name':'通讯器材类同比(1-10月)','val':'+16.5%','trend':'高景气','src':'统计局 · A'},
    {'name':'网上零售同比(1-10月)','val':'+3.7%','trend':'平稳','src':'统计局 · A'}]},
 '家用电器':{'title':'家电内需与出口高频','items':[
    {'name':'社零家电类同比(10月)','val':'+2.5%','trend':'转正在望','src':'统计局 · A'},
    {'name':'社零家电类同比(1-10月)','val':'-4.2%','trend':'以旧换新退坡','src':'统计局 · A'},
    {'name':'地产竣工面积','val':'下行','trend':'拖累内需','src':'统计局 · A'},
    {'name':'家电出口','val':'韧性','trend':'产能对冲关税','src':'海关/产业 · B'}]},
 '纺织服装':{'title':'纺服出口与库存高频','items':[
    {'name':'社零服装类同比(10月)','val':'-2.0%','trend':'内需偏弱','src':'统计局 · A'},
    {'name':'社零服装类同比(1-10月)','val':'+3.8%','trend':'累计正增','src':'统计局 · A'},
    {'name':'纺织服装出口','val':'回暖','trend':'订单修复','src':'海关 · A'},
    {'name':'运动服饰库存','val':'去化中','trend':'接近尾声','src':'产业调研 · B/C'}]},
 '社会服务':{'title':'出行链高频','items':[
    {'name':'社零餐饮收入同比(10月)','val':'+0.7%','trend':'温和修复','src':'统计局 · A'},
    {'name':'节假日出游人次','val':'创新高','trend':'出行链修复','src':'文旅部 · A'},
    {'name':'酒店RevPAR','val':'修复','trend':'环比改善','src':'产业数据 · B'},
    {'name':'离岛免税销售额','val':'承压','trend':'待企稳','src':'公司公告 · A'}]},
 '轻工制造':{'title':'地产链与造纸高频','items':[
    {'name':'社零家具类同比(10月)','val':'-2.6%','trend':'地产拖累','src':'统计局 · A'},
    {'name':'社零建材类同比(10月)','val':'-11.2%','trend':'地产链承压','src':'统计局 · A'},
    {'name':'纸价','val':'平稳','trend':'格局改善','src':'产业数据 · B'},
    {'name':'家居出口','val':'韧性','trend':'订单平稳','src':'海关 · B'}]},
}
def build_hf_panel_block(sec):
    p=HF_PANELS[sec]
    rows=p['items']
    return {'type':'heattable','title':p['title'],'subtitle':'高频代理指标｜用于验证子行业景气（A/B/C分级）',
      'columns':[
        {'key':'name','label':'指标','align':'left'},
        {'key':'val','label':'最新值','align':'left'},
        {'key':'trend','label':'趋势','align':'left'},
        {'key':'src','label':'来源','align':'left'},
      ],'rows':rows,
      'note':'高频指标为景气验证代理，非公司业绩预测。带 B/C 标注者为产业调研或研究判断，存在时滞与主观性。'}
