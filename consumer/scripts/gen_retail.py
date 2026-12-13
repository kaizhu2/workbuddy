# -*- coding: utf-8 -*-
"""社零数据专项页：过去三年各分项 bar + 同比折线，标签切换分项，文字总结。"""
from gen_header import *
import re

RD=json.load(open('consumer_build/retail_detail.json'))
T=RD['tables']

# 分项标准名映射（表格行名 -> 展示名 + 简称）
ITEMS=[
 ('社会消费品零售总额','社零总额'),
 ('餐饮收入','餐饮收入'),
 ('商品零售额','商品零售'),
 ('其中：粮油、食品类','粮油食品'),
 ('饮料类','饮料'),
 ('烟酒类','烟酒'),
 ('服装、鞋帽、针纺织品类','服装鞋帽'),
 ('化妆品类','化妆品'),
 ('金银珠宝类','金银珠宝'),
 ('日用品类','日用品'),
 ('体育、娱乐用品类','体育娱乐'),
 ('家用电器和音像器材类','家用电器'),
 ('中西药品类','中西药品'),
 ('文化办公用品类','文化办公'),
 ('家具类','家具'),
 ('通讯器材类','通讯器材'),
 ('石油及制品类','石油制品'),
 ('汽车类','汽车'),
 ('建筑及装潢材料类','建材'),
]

def find_row(rows, key):
    for r in rows:
        if r[0].replace('　','').strip().lstrip('其中：')==key.lstrip('其中：') or r[0].strip()==key:
            return r
    # 宽松匹配
    for r in rows:
        if key.replace('其中：','') in r[0]:
            return r
    return None

def parse_num(s):
    try: return float(str(s).replace(',',''))
    except: return None

MONTHS=sorted(T.keys())
MLABEL=[m.replace('-','/') for m in MONTHS]

def build_retail_tab():
    blocks=[]
    # 文案总结
    cur=T.get('2026-10')
    cur_total=find_row(cur,'社会消费品零售总额') if cur else None
    summary=(
      '<p><b>最新月份（2026年10月）：</b>社会消费品零售总额 <b>46,463 亿元</b>，同比 <b>+0.4%</b>；'
      '1—10月累计 416,464 亿元，同比 <b>+1.0%</b>，需求端仍处弱修复通道。'
      '结构上呈现"<b>必选稳、可选弱、新消费亮</b>"：粮油食品（10月 +0.5%）、烟酒（+2.5%）、通讯器材（+6.5%）保持正增长，'
      '而金银珠宝（<b>-28.7%</b>，高基数+金价高位）、汽车（<b>-21.4%</b>）大幅拖累，家电（+2.5%）在 low base 下转正。</p>'
      '<p><b>近三年趋势：</b>社零月度同比从 2024年6月的 +2.0% 回落至 2025年6月的 +4.8%（以旧换新政策脉冲），'
      '再降至 2026年10月的 +0.4%，整体呈"<b>政策刺激—透支—回归弱复苏</b>"的走势。'
      '可选消费品波动显著大于必选：化妆品从 2024-06 的 -14.6% 修复至 2025-12 的 +8.8% 后回落至 2026-10 的 +2.8%；'
      '家电在 2025-12 因高基数录得 -18.7%，2026 年逐步转正。必选的粮油食品三年均维持 +4%~+11% 的正增长，是防御底仓。</p>'
      '<p><b>研判（C类）：</b>消费总量缺乏弹性，机会在结构——关注通讯器材/烟酒等结构性高景气，警惕汽车/珠宝的高基数拖累；'
      '社零作为后验指标，需结合高频（客流、GMV、批价）领先验证。</p>'
    )
    blocks.append({'type':'prose','title':'社零数据解读 · 当前月份与近三年趋势','html':summary})
    # KPI
    blocks.append({'type':'kpi','items':[
      {'label':'社零总额(10月)','num':46463,'digits':0,'unit':'亿'},
      {'label':'当月同比','num':0.4,'digits':1,'unit':'%'},
      {'label':'累计同比(1-10月)','num':1.0,'digits':1,'unit':'%'},
      {'label':'分项覆盖','num':len(ITEMS),'digits':0,'unit':'项'},
    ]})
    # multichart: 标签切换分项，每个分项 bar(当月值) + line(同比)
    tabs=[]; charts={}
    for key,label in ITEMS:
        tk=re.sub(r'[^a-z0-9]','',label.lower()) or str(ITEMS.index((key,label)))
        tk='r_'+str(ITEMS.index((key,label)))
        vals=[]; yoys=[]
        for m in MONTHS:
            row=find_row(T[m],key)
            if row:
                vals.append(parse_num(row[1])); yoys.append(parse_num(row[2]))
            else:
                vals.append(None); yoys.append(None)
        tabs.append({'key':tk,'label':label})
        latest_yoy=[v for v in yoys if v is not None]
        latest=latest_yoy[-1] if latest_yoy else None
        charts[tk]={
          'x':MLABEL,
          'yAxes':[{'type':'value','name':'当月值(亿元)'},{'type':'value','name':'同比%'}],
          'series':[
            {'name':label+'当月值(亿元)','type':'bar','data':vals,'yAxisIndex':0,'color':'#9fb3c8','colorBySign':False},
            {'name':'同比%','type':'line','data':yoys,'yAxisIndex':1,'color':'#c8322b','symbolSize':6,'colorBySign':True},
          ],
          'height':380,'gridLeft':62,'boundaryGap':True,
          'note':f'来源：国家统计局月度社零发布页（分项绝对量与同比，A类）。{label}最新可得同比 {latest:+.1f}%。'
                 f'数据时点：{", ".join(MONTHS)}（共{len(MONTHS)}个时点，跨2024—2026三年）。注：统计局2025年起口径有修订，跨年比较需注意可比性。',
        }
    blocks.append({'type':'multichart','id':'retail_items','title':'社会消费品零售总额 · 分项趋势（点击标签切换）',
      'subtitle':f'2024—2026 共{len(MONTHS)}个时点｜柱=当月值(亿元)｜线=同比增速(%)｜红涨绿跌',
      'tabs':tabs,'charts':charts,'height':380,
      'note':'点击上方标签切换不同分项。柱为该分项当月绝对量（亿元），折线为当月同比增速（%）。数据来自国家统计局月度发布，A类一手数据。'})
    # 同比横向对比表（最新月各分项）
    rows=[]
    for key,label in ITEMS:
        row=find_row(T.get('2026-10',[]),key)
        if row:
            rows.append({'name':label,'val':parse_num(row[1]),'yoy':parse_num(row[2]),
                         'cum':parse_num(row[3]),'cum_yoy':parse_num(row[4])})
    rows.sort(key=lambda x:(x['yoy'] if x['yoy'] is not None else -999),reverse=True)
    blocks.append({'type':'heattable','title':'2026年10月社零分项横向对比','subtitle':'当月值与同比、1—10月累计｜按当月同比排序｜红涨绿跌',
      'columns':[
        {'key':'name','label':'分项','align':'left'},
        {'key':'val','label':'10月值(亿)','digits':0},
        {'key':'yoy','label':'当月同比%','type':'heat','digits':1},
        {'key':'cum','label':'1-10月(亿)','digits':0},
        {'key':'cum_yoy','label':'累计同比%','type':'heat','digits':1},
      ],'rows':rows,
      'note':'来源：国家统计局 2026年1—10月社零发布（A类）。金银珠宝、汽车当月同比大幅为负，受高基数与政策透支影响。'})
    # 数据纪律
    blocks.append(gradebox())
    src=sourcebar()
    # 补充社零专项来源
    src['items']=[{'label':'社零分项月度','src':'国家统计局月度发布页 zxfb/zxfbhjd','level':'free','date':', '.join(MONTHS)}]+src['items']
    blocks.append(src)
    return {'id':'retaildata','label':'社零数据','hero':{
      'eyebrow':'SOCIAL RETAIL DATA','title':'社会消费品零售 <em>三年分项看板</em>',
      'lead':'国家统计局月度一手数据（A类），覆盖 2024—2026 共8个时点、19个分项。点击标签切换分项，柱看规模、线看增速，交叉验证消费景气。',
      'kpis':[
        {'label':'社零总额(10月)','num':46463,'digits':0,'unit':'亿'},
        {'label':'当月同比','num':0.4,'digits':1,'unit':'%'},
        {'label':'分项数','num':len(ITEMS),'digits':0,'unit':'项'},
        {'label':'数据时点','num':len(MONTHS),'digits':0,'unit':'个'},
      ]},'blocks':blocks}

if __name__=='__main__':
    t=build_retail_tab()
    mc=[b for b in t['blocks'] if b['type']=='multichart'][0]
    print('tabs',len(mc['tabs']),[x['label'] for x in mc['tabs']][:6])
    print('sample chart x',mc['charts'][mc['tabs'][0]['key']]['x'])
    print('sample series data',mc['charts'][mc['tabs'][0]['key']]['series'][0]['data'])
