# -*- coding: utf-8 -*-
"""公共工具 + 数据加载 + 真实数据聚合。被 gen_site.py 引用。"""
import json, statistics as st

q=json.load(open('consumer_build/quotes.json'))
fc=json.load(open('consumer_build/forecast.json'))
FIN=json.load(open('consumer_build/financials_v2.json'))
M=json.load(open('consumer_build/macro.json'))
E=json.load(open('consumer_build/extra.json'))
try: EMW=json.load(open('consumer_build/emweb.json'))
except: EMW={}
try: HKFIN=json.load(open('consumer_build/hk_fin.json'))
except: HKFIN={}
try: RD=json.load(open('consumer_build/retail_detail.json'))
except: RD={'tables':{},'links':{}}
from universe import UNIVERSE, ALL

ASOF='2026-12-12'
SECTOR_EN={
 '食品饮料':'Food & Beverage','农林牧渔':'Agriculture','化妆品':'Cosmetics',
 '商贸零售':'Retail & Commerce','家用电器':'Home Appliances','纺织服装':'Textile & Apparel',
 '社会服务':'Social Services','轻工制造':'Light Manufacturing',
}
SECTOR_ID={
 '食品饮料':'foodbev','农林牧渔':'agri','化妆品':'cosmetics','商贸零售':'retail',
 '家用电器':'appliance','纺织服装':'apparel','社会服务':'services','轻工制造':'lightmfg',
}
SECTOR_ORDER=['食品饮料','家用电器','纺织服装','商贸零售','食品饮料','社会服务','轻工制造','化妆品','农林牧渔']
# 修正为 8 个唯一
SECTOR_ORDER=['食品饮料','农林牧渔','化妆品','商贸零售','家用电器','纺织服装','社会服务','轻工制造']

def sec_stocks(sec):
    return [FIN[x['code']] for x in ALL if x['sector']==sec and x['code'] in FIN]

def med(vals):
    vals=[v for v in vals if isinstance(v,(int,float))]
    return round(st.median(vals),1) if vals else None

def sec_stats(sec):
    rows=sec_stocks(sec)
    pe26=med([r['years']['2026']['pe'] for r in rows if r['years']['2026']['pe'] and 0<r['years']['2026']['pe']<150])
    pe27=med([r['years']['2027']['pe'] for r in rows])
    chg=med([r['chg'] for r in rows])
    g=[]
    for r in rows:
        a,b=r['years']['2026']['ni'],r['years']['2027']['ni']
        if a and b and a>0: g.append((b/a-1)*100)
    return {'n':len(rows),'pe26':pe26,'pe27':pe27,'chg':chg,'growth':med(g)}

def esc(s): return str(s)

def pct(n,d=1):
    if n is None: return '—'
    return ('+' if n>0 else '')+f'{n:.{d}f}%'

def sourcebar(extra=None):
    items=[
      {'label':'行情快照','src':'腾讯证券 qt.gtimg.cn','level':'free','date':'2026-12-11 收盘'},
      {'label':'A股一致预期','src':'同花顺 stock_profit_forecast_ths + 东方财富','level':'free','date':'CY2026/27/28'},
      {'label':'港股券商预测','src':'艾特财经 stock_hk_profit_forecast_et','level':'proxy','date':'CY2026/27/28'},
      {'label':'生猪/饲料现货','src':'搜猪网 spot_*_soozhu','level':'free','date':'2026-12-13'},
      {'label':'生猪价格指数','src':'搜猪网 index_hog_spot_price','level':'proxy','date':'2026-12-07'},
      {'label':'社会消费品零售','src':'akshare macro_china_consumer_goods_retail','level':'free','date':'2026-10'},
      {'label':'商品现货指数','src':'akshare macro_china_commodity_price_index','level':'proxy','date':'2026-12-12'},
      {'label':'A股营收/净利/ROE','src':'东财F10 PageAjax 分析师一致预期(真实预测)','level':'free','date':'CY2026/27/28'},
      {'label':'A股股息率','src':'东财分红明细 FY2025已宣告派息/现价','level':'free','date':'FY2025'},
      {'label':'港股财务/股息','src':'东财港股财务指标 LTM营收/净利率/股息率TTM','level':'proxy','date':'LTM'},
      {'label':'评级/目标价','src':'东财F10评级分布 + ET券商目标价','level':'proxy','date':'近六月'},
      {'label':'真实股本/估值','src':'东财 RPT_VALUEANALYSIS_DET','level':'free','date':'2026-12-11'},
      {'label':'景气/研判','src':'研究框架推演（C 类）','level':'judge','date':'2026-12-13'},
    ]
    if extra: items=items+extra
    return {'type':'sourcebar','title':'数据来源与口径','items':items}

def gradebox():
    return {'type':'gradebox','title':'数据可靠度分级与标记体系','subtitle':'每个关键数字标注来源 + 日期 + 口径 + 可靠度',
      'grades':[
        {'level':'A','name':'一手数据','desc':'公司公告/交易所/官方统计原始披露','ex':'腾讯行情快照、社零官方月度、现货价格'},
        {'level':'B','name':'二手转述','desc':'权威机构经媒体/数据商转述的统计','ex':'同花顺/东方财富一致预期、券商预测汇总'},
        {'level':'C','name':'推演/测算','desc':'框架推演、机构预测、模型测算','ex':'营收回推、景气温度、评分卡、目标区间'},
      ],
      'marks':[
        {'k':'p','t':'预测','d':'机构一致预期，非已实现事实'},
        {'k':'j','t':'判断','d':'研究逻辑推演，非统计数据'},
        {'k':'u','t':'待核实','d':'单一二手源，尚未交叉验证'},
      ],
      'note':'事实（A/B）与推演（C）分层展示；所有 CY2026/27/28 财务为分析师一致预期（B）及基于其的模型测算（C），不得当作已实现数据。不构成投资建议。'}

def yeartable(title,subtitle,rows,extra_cols=False):
    """生成 CY2026/27/28 三标签财务表。rows=FIN(v2) 记录列表。真实营收/股息率接入。"""
    years=[]
    for yr,label in [('2026','CY2026E'),('2027','CY2027E'),('2028','CY2028E')]:
        columns=[
          {'key':'rank','label':'#','type':'rank'},
          {'key':'name','label':'公司','align':'left'},
          {'key':'mkt','label':'市场','type':'tag'},
          {'key':'code','label':'代码','align':'left'},
          {'key':'price','label':'现价','digits':2},
          {'key':'chg','label':'涨跌','type':'heat','digits':2},
          {'key':'mcap','label':'市值(亿)','digits':0},
          {'key':'eps','label':'EPS','digits':2},
          {'key':'rev','label':'营收(亿)','digits':1},
          {'key':'rev_growth','label':'营收YOY%','digits':1},
          {'key':'ni','label':'净利(亿)','digits':1},
          {'key':'ni_growth','label':'净利YOY%','digits':1},
          {'key':'pe','label':'PE','unit':'×','digits':1},
          {'key':'ps','label':'PS','unit':'×','digits':2},
          {'key':'pb','label':'PB','unit':'×','digits':2},
          {'key':'roe','label':'ROE%','digits':1},
          {'key':'div_yield','label':'股息%','digits':2},
          {'key':'n','label':'机构','digits':0},
        ]
        trows=[]
        sr=sorted(rows,key=lambda r:(r['mcap'] or 0),reverse=True)
        for i,r in enumerate(sr):
            y=r['years'][yr]
            trows.append({
              'rank':i+1,'name':r['name'],'mkt':('港股' if r['market']=='HK' else 'A股'),
              'mkt_tone':('hk' if r['market']=='HK' else 'a'),'code':r['code'][2:],
              'price':r['price'],'chg':r['chg'],'mcap':r['mcap'],
              'eps':y['eps'],'rev':y['rev'],'rev_growth':y.get('rev_growth'),
              'ni':y['ni'],'ni_growth':y.get('ni_growth'),
              'pe':y['pe'],'ps':y['ps'],'pb':y['pb'],'roe':y.get('roe'),
              'div_yield':y.get('div_yield'),'n':y['n'],
            })
        note=('口径：A股营收/净利/ROE来自东方财富F10分析师一致预期（真实预测，非倒推）；'
              '港股净利/EPS来自ET券商预测中位数，营收为LTM实际值(标注于悬停)；'
              '股息率A股为FY2025已宣告派息/现价、港股为TTM。PE=现价/EPS，PB为最新。'
              '市值A股人民币亿/港股港元亿不跨币种加总。红涨绿跌。')
        years.append({'key':yr,'label':label,'columns':columns,'rows':trows,'note':note})
    return {'type':'yeartable','title':title,'subtitle':subtitle,'years':years,
            'note':'切换上方 CY 标签查看不同预测年度；无一致预期覆盖的个股字段留空（—）。预测不构成投资建议。'}
