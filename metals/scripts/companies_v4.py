#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""v4: 8家公司/金属(多金属跨页) + 预期PE 5x5敏感性数据
预期PE模型(透明、可核查):
  NP_base(Y)   = EPS_consensus(Y) × 总股本 = 一致预期EPS(Y) × (总市值/现价)   [亿元]
  GP_embedded  = cap(Y) × (P0 − full_cost) × factor  (P0=现价, 基准产能, 嵌入一致预期)
  其他业务净利 = NP_base(Y) − GP_embedded × (1−tax)
  GP(P,Y)      = cap'(Y) × (P − full_cost) × factor   (情景产能/价格)
  NP(P,Y)      = 其他业务净利 + GP(P,Y) × (1−tax)                              [亿元]
  PE(P,Y)      = 总市值 / NP(P,Y)   (NP<=0 显示"亏损")
即: 以一致预期净利润为锚，剥离其中"现价下该金属嵌入毛利"后，按情景产能与价格×完全成本
重建该金属税后利润，再加回得到预期净利润，以市值反推预期PE。
完全成本真实进入 GP(现价与情景两者)计算，决定盈亏平衡与利润弹性(不会被差额抵消)。
"""
import json, os
HERE=os.path.dirname(os.path.abspath(__file__))
D=os.path.normpath(os.path.join(HERE,'..','data'))
Q=json.load(open(os.path.join(D,'market.json'),encoding='utf-8'))['quotes']
NTM=json.load(open(os.path.join(D,'ntm.json'),encoding='utf-8'))
ASOF=(__import__('datetime').datetime.now(__import__('datetime').timezone(__import__('datetime').timedelta(hours=8)))).strftime('%Y-%m-%d')
TAX=0.25  # 中国企业所得税基准; 海外公司实际税率不同,统一用25%并在页面注明

# ============ 金属元数据 ============
METAL_META={
 'gold':     {'name':'黄金','px':793.94,'pxUnit':'元/克','capUnit':'吨','factor':0.01,'costUnit':'元/克(AISC)','priceKey':'沪金主力'},
 'copper':   {'name':'铜','px':94220,'pxUnit':'元/吨','capUnit':'万吨','factor':0.0001,'costUnit':'元/吨','priceKey':'沪铜主力'},
 'aluminum': {'name':'铝','px':19900,'pxUnit':'元/吨','capUnit':'万吨','factor':0.0001,'costUnit':'元/吨','priceKey':'沪铝主力'},
 'lithium':  {'name':'锂','px':85940,'pxUnit':'元/吨','capUnit':'万吨LCE','factor':0.0001,'costUnit':'元/吨','priceKey':'碳酸锂主力'},
 'tungsten': {'name':'钨','px':56,'pxUnit':'万元/吨(APT)','capUnit':'万吨(APT)','factor':1,'costUnit':'万元/吨','priceKey':'APT现货'},
 'rareearth':{'name':'稀土','px':73.37,'pxUnit':'万元/吨(镨钕氧)','capUnit':'万吨(氧化物)','factor':1,'costUnit':'万元/吨','priceKey':'氧化镨钕现货'},
}

# ============ 敏感性公司池(每金属8家) ============
# cap: 各年该金属权益产能/产量; cost: 完全成本(单位同px); tx: 行情代码(算市值/EPS); e: 一致预期来源
# 多金属公司(如紫金/洛钼)在多个金属池出现, 但每池只计该金属产能(避免重复计入同一利润池)
SENS_POOL={
 'gold':[
  {'name':'紫金矿业','tx':'sh601899','cap':{'2026':105,'2027':115,'2028':125},'cost':336,'note':'矿产金指引;AISC 1452$折元/克'},
  {'name':'紫金黄金国际','tx':'hk02899','cap':{'2026':58.7,'2027':65,'2028':70},'cost':347,'note':'2026指引58.7吨;用紫金A股EPS代理','epsTx':'sh601899'},
  {'name':'山东黄金','tx':'sh600547','cap':{'2026':55,'2027':62,'2028':70},'cost':290,'note':'境内龙头+海域增量;AISC估'},
  {'name':'赤峰黄金','tx':'sh600988','cap':{'2026':16,'2027':18,'2028':20},'cost':494,'note':'26前三季AISC 494元/克'},
  {'name':'山金国际','tx':'sz000975','cap':{'2026':8,'2027':9,'2028':10},'cost':209,'note':'AISC 902$折元/克'},
  {'name':'招金矿业','tx':'hk01818','cap':{'2026':22,'2027':30,'2028':38},'cost':300,'note':'海域金矿爬坡;无一致预期PE,用PB代理','noConsensus':True},
  {'name':'中金黄金','tx':'sh600489','cap':{'2026':18,'2027':19,'2028':20},'cost':320,'note':'央企金矿;AISC估'},
  {'name':'湖南黄金','tx':'sz002155','cap':{'2026':4.5,'2027':5,'2028':5.5},'cost':330,'note':'金+锑+钨;黄金部分AISC估'},
 ],
 'copper':[
  {'name':'洛阳钼业','tx':'sh603993','cap':{'2026':70,'2027':75,'2028':80},'cost':45000,'note':'TFM/KFM放量;权益铜'},
  {'name':'紫金矿业','tx':'sh601899','cap':{'2026':120,'2027':130,'2028':140},'cost':48000,'note':'矿产铜指引;金铜双轮'},
  {'name':'江西铜业','tx':'sh600362','cap':{'2026':21,'2027':22,'2028':23},'cost':50000,'note':'矿端自产铜(冶炼另计)'},
  {'name':'西部矿业','tx':'sh601168','cap':{'2026':16,'2027':17,'2028':18},'cost':45000,'note':'玉龙铜矿扩产'},
  {'name':'铜陵有色','tx':'sz000630','cap':{'2026':20,'2027':22,'2028':24},'cost':47000,'note':'米拉多二期;自产矿含铜'},
  {'name':'金诚信','tx':'sh603979','cap':{'2026':15,'2027':20,'2028':24},'cost':48000,'note':'矿服+自有铜矿爬坡'},
  {'name':'中国有色矿业','tx':'hk01258','cap':{'2026':10,'2027':11,'2028':12},'cost':42000,'note':'赞比亚铜矿;无一致预期,PE用TTM代理','noConsensus':True},
  {'name':'Freeport','tx':'usFCX','cap':{'2026':180,'2027':185,'2028':190},'cost':42000,'note':'Grasberg爬坡;美股ForwardPE'},
 ],
 'aluminum':[
  {'name':'中国铝业','tx':'sh601600','cap':{'2026':780,'2027':800,'2028':820},'cost':16500,'note':'原铝产量;一体化'},
  {'name':'中国宏桥','tx':'hk01378','cap':{'2026':630,'2027':640,'2028':650},'cost':15500,'note':'全球最大电解铝;无一致预期,PE用TTM代理','noConsensus':True},
  {'name':'云铝股份','tx':'sz000807','cap':{'2026':300,'2027':310,'2028':315},'cost':15000,'note':'水电铝低成本'},
  {'name':'天山铝业','tx':'sz002532','cap':{'2026':125,'2027':130,'2028':135},'cost':15800,'note':'新疆能源优势'},
  {'name':'神火股份','tx':'sz000933','cap':{'2026':170,'2027':170,'2028':170},'cost':14000,'note':'煤电铝一体化;水电铝'},
  {'name':'南山铝业','tx':'sh600219','cap':{'2026':90,'2027':95,'2028':100},'cost':16000,'note':'铝加工+电解铝'},
  {'name':'Alcoa','tx':'usAA','cap':{'2026':235,'2027':240,'2028':245},'cost':17000,'note':'海外一体化;美股ForwardPE'},
  {'name':'中国铝业(H)','tx':'hk02600','cap':{'2026':780,'2027':800,'2028':820},'cost':16500,'note':'H股;A/H同一公司,用A股EPS','epsTx':'sh601600'},
 ],
 'lithium':[
  {'name':'赣锋锂业','tx':'sz002460','cap':{'2026':22,'2027':26,'2028':30},'cost':60000,'note':'2025销量18.48万吨LCE'},
  {'name':'天齐锂业','tx':'sz002466','cap':{'2026':15,'2027':17,'2028':18},'cost':45000,'note':'格林布什低成本'},
  {'name':'盐湖股份','tx':'sz000792','cap':{'2026':6,'2027':7,'2028':8},'cost':35000,'note':'察尔汗盐湖提锂'},
  {'name':'中矿资源','tx':'sz002738','cap':{'2026':7,'2027':8,'2028':9},'cost':55000,'note':'锂辉石自给'},
  {'name':'永兴材料','tx':'sz002756','cap':{'2026':3,'2027':3.5,'2028':4},'cost':43000,'note':'锂云母提锂成本优'},
  {'name':'藏格矿业','tx':'sz000408','cap':{'2026':2.5,'2027':3,'2028':3.5},'cost':35000,'note':'盐湖提锂+巨龙铜业权益'},
  {'name':'Albemarle','tx':'usALB','cap':{'2026':22,'2027':24,'2028':26},'cost':65000,'note':'全球锂龙头;美股ForwardPE'},
  {'name':'SQM','tx':'usSQM','cap':{'2026':22,'2027':24,'2028':26},'cost':40000,'note':'智利盐湖;美股ForwardPE'},
 ],
 'tungsten':[
  {'name':'厦门钨业','tx':'sh600549','cap':{'2026':4.5,'2027':4.8,'2028':5.0},'cost':46,'note':'APT产能4.5万吨全球第一'},
  {'name':'中钨高新','tx':'sz000657','cap':{'2026':3.0,'2027':3.2,'2028':3.5},'cost':44,'note':'可控钨资源120万吨'},
  {'name':'章源钨业','tx':'sz002378','cap':{'2026':1.5,'2027':1.6,'2028':1.7},'cost':47,'note':'钨资源国内前三'},
  {'name':'翔鹭钨业','tx':'sz002842','cap':{'2026':0.8,'2027':0.85,'2028':0.9},'cost':48,'note':'钨深加工'},
  {'name':'洛阳钼业','tx':'sh603993','cap':{'2026':0.7,'2027':0.75,'2028':0.8},'cost':40,'note':'三道庄伴生钨;全球第二钨企'},
  {'name':'湖南黄金','tx':'sz002155','cap':{'2026':0.3,'2027':0.32,'2028':0.35},'cost':45,'note':'伴生钨+锑;钨部分估'},
  {'name':'五矿资源','tx':'hk01208','cap':{'2026':0.5,'2027':0.55,'2028':0.6},'cost':45,'note':'钨+铜锌;无一致预期PE用TTM代理','noConsensus':True},
  {'name':'广晟有色','tx':'sh600392','cap':{'2026':0.4,'2027':0.45,'2028':0.5},'cost':47,'note':'钨+稀土;业务部分估'},
 ],
 'rareearth':[
  {'name':'北方稀土','tx':'sh600111','cap':{'2026':3.5,'2027':4.0,'2028':4.5},'cost':52,'note':'轻稀土龙头;配额52.5%'},
  {'name':'中国稀土','tx':'sz000831','cap':{'2026':1.5,'2027':1.7,'2028':1.9},'cost':55,'note':'中重稀土央企平台'},
  {'name':'金力永磁','tx':'sz300748','cap':{'2026':4.5,'2027':5.0,'2028':5.5},'cost':58,'note':'高性能钕铁硼;按氧化物等价'},
  {'name':'中科三环','tx':'sz000970','cap':{'2026':2.0,'2027':2.2,'2028':2.5},'cost':58,'note':'钕铁硼磁材;按氧化物等价'},
  {'name':'宁波韵升','tx':'sh600366','cap':{'2026':1.8,'2027':2.0,'2028':2.2},'cost':58,'note':'晶界渗透降重稀土;等价'},
  {'name':'横店东磁','tx':'sz002056','cap':{'2026':1.5,'2027':1.7,'2028':2.0},'cost':57,'note':'磁材+光伏;稀土部分估'},
  {'name':'盛和资源','tx':'sh600392','cap':{'2026':1.2,'2027':1.4,'2028':1.6},'cost':54,'note':'稀土冶炼+独居石'},
  {'name':'MP Materials','tx':'usMP','cap':{'2026':4.0,'2027':5.0,'2028':6.0},'cost':45,'note':'美国唯一稀土矿;当前亏损(PE为负),NP用正常化盈利代理','noConsensus':True,'npManual':{'2026':1.5,'2027':3.0,'2028':5.0}},
 ],
}

# ============ 多金属公司KPI映射 (跨页展示用) ============
# 每家公司列出其涉及的金属及该金属的核心KPI(简短版),点击展开显示所有品类
MULTI_METAL={
 '紫金矿业':{'metals':['gold','copper','lithium'],'kpi':{
    'gold':'矿产金 105→125吨(26-28) · AISC 1452$/oz · 资源>3,000吨',
    'copper':'矿产铜 120→140万吨 · 资源3,358万吨 · 卡莫阿/TFM权益',
    'lithium':'锂(LCE) 2.55→12万吨 · 阿根廷3Q盐湖/刚果金锂'}},
 '洛阳钼业':{'metals':['copper','tungsten'],'kpi':{
    'copper':'铜 70→80万吨 · TFM/KFM · 资源3,358万吨',
    'tungsten':'钨 0.7万吨/年(三道庄伴生) · 全球第二大钨企 · 资源17万吨'}},
 '山东黄金':{'metals':['gold'],'kpi':{'gold':'矿产金 55→70吨 · 三山岛/焦家 · 海域金矿增量'}},
 '中国铝业':{'metals':['aluminum'],'kpi':{'aluminum':'原铝780→820万吨 · 铝土矿27.32亿吨 · 自给率66%'}},
 '中国宏桥':{'metals':['aluminum'],'kpi':{'aluminum':'电解铝630→650万吨 · 全球第一 · 山东+云南水电铝'}},
 '赣锋锂业':{'metals':['lithium'],'kpi':{'lithium':'锂盐22→30万吨LCE · 权益资源3,072万吨 · 全球布局'}},
 '天齐锂业':{'metals':['lithium'],'kpi':{'lithium':'锂盐15→18万吨LCE · 格林布什 · 自给率近100%'}},
 '厦门钨业':{'metals':['tungsten','rareearth'],'kpi':{
    'tungsten':'APT 4.5万吨全球第一 · 钨资源37万吨 · 光伏钨丝市占65%',
    'rareearth':'稀土冶炼分离+磁性材料 · 福建资源 · 2025净利23亿'}},
 '湖南黄金':{'metals':['gold','tungsten'],'kpi':{
    'gold':'矿产金4.5→5.5吨 · 黄金+锑双主业',
    'tungsten':'伴生钨0.3万吨 · 锑钨资源'}},
 '藏格矿业':{'metals':['lithium','copper'],'kpi':{
    'lithium':'碳酸锂2.5→3.5万吨 · 察尔汗 · 麻米错成本3.1万/吨',
    'copper':'巨龙铜业权益(30.78%) · 铜矿投资收益'}},
 '广晟有色':{'metals':['rareearth','tungsten'],'kpi':{
    'rareearth':'中重稀土+冶炼分离 · 广东资源',
    'tungsten':'钨矿+硬质合金 · 业务部分'}},
 '五矿资源':{'metals':['copper','tungsten'],'kpi':{
    'copper':'铜(赞比亚/澳洲) · Dugald River锌',
    'tungsten':'钨相关业务(五矿集团体系)'}},
}

def _np_base(tx, epsTx=None, noConsensus=False):
    """返回 {2026,2027,2028: 一致预期净利润(亿元)}; 无一致预期用TTM/25代理并标注"""
    use=epsTx or tx
    q=Q.get(tx,{})
    px=q.get('px'); mc=q.get('floatcap')
    out={}
    if not noConsensus and use in NTM.get('a',{}) and px and mc:
        eps=NTM['a'][use].get('eps',{})
        for y in ('2026','2027','2028'):
            if y in eps and eps[y].get('mean'):
                out[y]=round(eps[y]['mean']*mc/px,2)  # 一致预期净利润=EPS×股本(股本=市值/价)
        if out: return out,'一致预期EPS×总股本(A股F10)'
    # 美股: 用 stockanalysis 前瞻PE(ntm['us'])反推各年NP, 假设盈利年增12%(2026<2027<2028)
    if tx in NTM.get('us',{}) and NTM['us'][tx].get('ntm_pe') and px and mc:
        fpe=NTM['us'][tx]['ntm_pe']
        if fpe>0:
            np27=mc/fpe
            grow={'2026':-0.10,'2027':0.0,'2028':0.12}  # 相对2027的盈利增长假设
            for y,g in grow.items(): out[y]=round(np27*(1+g),2)
            return out,'美股Forward PE反推NP(2027锚,±增长假设,C类)'
    # 无一致预期(含港股/部分A股): 用TTM PE反推净利润
    if px and mc:
        pe=q.get('pe') or 25
        if pe and pe>0:
            npr=mc/pe
            for y in ('2026','2027','2028'): out[y]=round(npr,2)
            return out,'TTM PE反推净利润(无逐年一致预期,代理口径)'
    # 兜底
    return {y:None for y in ('2026','2027','2028')},'无可靠盈利数据'

def build_sensitivity(mid):
    meta=METAL_META[mid]
    P0=meta['px']; F=meta['factor']
    comps=[]
    for c in SENS_POOL[mid]:
        if c.get('npManual'):
            npb=dict(c['npManual']); src='正常化盈利代理(公司当前亏损/无可靠预期,C类)'
        else:
            npb,src=_np_base(c['tx'],c.get('epsTx'),c.get('noConsensus',False))
        mcap=Q.get(c['tx'],{}).get('floatcap')
        # 金属利润权重 w: 基准毛利(税后)/一致预期净利润, 限幅[0.15,0.85]
        # 用于经营杠杆: 金属毛利变化对净利润的放大倍数; 高成本公司(P0-cost小)价格弹性更大
        w=None
        np27=npb.get('2027') if npb else None
        gp27=c['cap']['2027']*(P0-c['cost'])*F
        if np27 and np27>0 and gp27>0:
            w=round(min(0.85,max(0.15,gp27*(1-TAX)/np27)),3)
        comps.append({'name':c['name'],'tx':c['tx'],'cap':c['cap'],'cost':c['cost'],
                      'note':c['note'],'npBase':npb,'npSrc':src,'mcap':mcap,'weight':w})
    return {'type':'pe_sensitivity','id':mid+'_pe_sens',
            'title':meta['name']+' · 核心公司预期PE敏感性（5×5）',
            'subtitle':'年份2026/2027/2028切换｜行=金属价格情景 列=产能情景｜输出预期PE',
            'metal':meta['name'],'px':P0,'pxUnit':meta['pxUnit'],'capUnit':meta['capUnit'],
            'costUnit':meta['costUnit'],'priceKey':meta['priceKey'],'factor':F,'tax':TAX,
            'companies':comps,
            'note':('模型(透明可核查·经营杠杆法)：NP_base(Y)=一致预期EPS(Y)×总股本(市值/现价)；'
                    '金属利润权重w=基准毛利(税后)/一致预期净利(限幅0.15~0.85，反映该金属占盈利比重)；'
                    'GP0=基准产能×(现价−完全成本)×系数，GP情景=情景产能×(情景价−完全成本)×系数；'
                    'NP=NP_base×[1+w×(GP情景/GP0−1)]；预期PE=总市值/NP，NP≤0显示"亏损"。'
                    '完全成本进入GP0与GP情景的分母分子，高成本公司价格弹性更大(经营杠杆)，不会被差额抵消。'
                    '系数为量纲换算(金:吨×元/克×0.01；铜/铝/锂:万吨×元/吨×0.0001；钨/稀土:万吨×万元/吨×1)。'
                    '多数A股NP_base来自同花顺一致预期(A口径,B类预测)；标注"无一致预期"者用TTM PE反推(代理口径)。'
                    '多金属公司在该页仅计该金属产能变动，不重复计入其他金属利润。静态测算，不构成投资建议。')}

def build_multi_kpi(mid, metal_name):
    """8家公司可展开KPI卡片; 多金属公司展开显示所有品类KPI"""
    comps=SENS_POOL[mid]
    cards=[]
    seen=set()
    for c in comps:
        nm=c['name']
        if nm in seen: continue
        seen.add(nm)
        mm=MULTI_METAL.get(nm)
        if mm and len(mm['metals'])>1:
            # 多金属公司: 显示所有品类KPI
            kpilines=''.join('<div class="gc-ec-r"><span class="gc-ec-k">%s</span><span class="gc-ec-v">%s</span><span class="gc-ec-s">多金属 · A/B</span></div>'
                             % (METAL_META[m]['name'],mm['kpi'][m]) for m in mm['metals'] if m in mm['kpi'])
            tag=' · '.join(METAL_META[m]['name'] for m in mm['metals'])
            badge='多金属'
        else:
            kpilines='<div class="gc-ec-r"><span class="gc-ec-k">%s</span><span class="gc-ec-v">%s</span><span class="gc-ec-s">公司披露/行业 · A/B</span></div>' % (metal_name,c['note'])
            tag=metal_name+'业务'; badge=''
        q=Q.get(c['tx'],{})
        hl={'现价':str(q.get('px','—')),'总市值':str(q.get('floatcap','—'))+'亿',
            'NTM PE':str(NTM.get('a',{}).get(c['tx'],{}).get('ntm_pe') or (round(q.get('px',0)/q['pe'],1) if q.get('pe') else '—')),
            '产能26':str(c['cap']['2026'])+' '+METAL_META[mid]['capUnit'],'完全成本':str(c['cost'])+' '+METAL_META[mid]['costUnit']}
        hlhtml=''.join('<div class="gc-hl"><div class="gc-hl-v">%s</div><div class="gc-hl-k">%s</div></div>'%(v,k) for k,v in hl.items())
        card_html = (
          '<div class="gc-card" data-co="%s">'
          '<div class="gc-head" onclick="this.parentElement.classList.toggle(\'open\')">'
            '<div class="gc-head-l"><span class="gc-name">%s</span><span class="gc-code">%s</span><span class="gc-tag">%s</span>%s</div>'
            '<div class="gc-head-r"><span class="gc-mkt">%s</span><span class="gc-toggle">展开详情 ▾</span></div>'
          '</div>'
          '<div class="gc-body"><div class="gc-hls">%s</div>'
            '<div class="gc-sec-t">核心KPI（%s）</div><div class="gc-econ">%s</div>'
            '<div class="gc-src">行情：腾讯证券 %s；产能/成本：公司指引与行业估算（B/C）</div>'
          '</div></div>'
        ) % (nm,nm,c['tx'],tag,('<span class="gc-tag">%s</span>'%badge) if badge else '',
             'A/HK/US' if c['tx'][:2] in ('sh','sz') else ('HK' if c['tx'][:2]=='hk' else 'US'),
             hlhtml, '全部品类金属' if badge else metal_name, kpilines, ASOF)
        cards.append(card_html)
    intro=('<p class="gc-intro">%s板块<b>8家重点公司</b>核心KPI。点击展开查看资源/产量/产能/成本与估值；'
           '标注"<b>多金属</b>"的公司（如紫金、洛钼、厦钨、藏格）在各自页面展开时<b>显示全部品类金属的核心KPI</b>。'
           '行情为腾讯证券收盘快照，产能/成本为公司指引或研究估算（B/C）。</p>'%metal_name)
    return {'type':'raw','id':mid+'_companies_v4','title':metal_name+' · 重点公司核心KPI（8家·点击展开）',
            'subtitle':'%d 家 A/HK/US｜多金属公司跨页展示全品类KPI｜%s'%(len(cards),ASOF),
            'html':'<div class="card goldcompany">'+intro+''.join(cards)+'</div>',
            'note':'行情来源腾讯证券；产能/成本来自公司公告/指引与行业估算，带"估/C"为研究判断，不构成投资建议。'}
