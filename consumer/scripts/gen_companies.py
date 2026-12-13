# -*- coding: utf-8 -*-
"""生成核心公司 tab：110 家全量 yeartable + 估值分布图。"""
from gen_header import *

def build_companies_tab():
    rows=list(FIN.values())
    blocks=[]
    blocks.append({'type':'prose','title':'核心公司样本说明','html':
      '<p>本页合并全部 <b>110 家</b>核心公司（A股 76 / 港股 34），按八大子行业组织。财务以 <b>CY2026/27/28 分析师一致预期</b>为统一基准，'
      '切换上方年度标签查看不同年度的营收/净利/PE/PS/PB。净利与 PE 基于真实一致预期，营收为按行业净利率的 C 类测算（仅供框架演示）。</p>'
      '<p><b>口径：</b>A股 EPS 来自同花顺+东方财富一致预期；港股为券商预测中位数（EPS 由港仙换算为港元）；'
      '市值单位 A股=人民币亿元、港股=港元亿元，不跨币种加总。亏损年份 PE/PS/营收留空（—）。红涨绿跌。</p>'})
    blocks.append(yeartable('110 家核心公司 · 财务与估值（CY2026/27/28 一致预期）',
      '先选日历年 → 再看营收/增速/净利/PE/PS/PB｜行情 2026-12-11｜红涨绿跌',rows))
    # 估值分布 hist-like bar: 分行业 PE26/PE27
    blocks.append({'type':'chart','id':'co_pe','title':'八大子行业估值水位 · CY2026E / CY2027E PE 中位',
      'subtitle':'一致预期口径｜倍(×)｜切换年度见上表',
      'x':SECTOR_ORDER,'yAxes':[{'type':'value','name':'PE(×)'}],'boundaryGap':True,
      'series':[
        {'name':'CY2026E','type':'bar','data':[sec_stats(s)['pe26'] for s in SECTOR_ORDER],'color':'#9fb3c8'},
        {'name':'CY2027E','type':'bar','data':[sec_stats(s)['pe27'] for s in SECTOR_ORDER],'color':'#c8322b'},
      ],'height':320,'gridLeft':52,
      'csv':[['子行业','CY26E','CY27E']]+[[s,sec_stats(s)['pe26'],sec_stats(s)['pe27']] for s in SECTOR_ORDER],'csvName':'companies_pe.csv',
      'note':'来源：110 家标的分析师一致预期聚合取中位。C 类测算，非投资建议。'})
    # 覆盖度说明表
    cover=[]
    for s in SECTOR_ORDER:
        rs=sec_stocks(s)
        cov=sum(1 for r in rs if r['years']['2026']['eps'] is not None)
        cover.append({'name':s,'n':len(rs),'cov':cov,'rate':round(cov/len(rs)*100,0) if rs else 0})
    blocks.append({'type':'table','title':'一致预期覆盖度','subtitle':'各子行业有 CY2026E EPS 预测的标的数',
      'columns':[{'key':'name','label':'子行业','align':'left'},{'key':'n','label':'样本数','digits':0},
                 {'key':'cov','label':'有预测','digits':0},{'key':'rate','label':'覆盖率%','digits':0}],
      'rows':cover,'note':'覆盖度反映分析师关注程度；无预测标的的财务字段在表中留空。'})
    blocks.append(gradebox())
    blocks.append(sourcebar())
    return {'id':'companies','label':'核心公司','hero':{
      'eyebrow':'CORE COMPANIES','title':'核心公司 <em>财务与估值</em>',
      'lead':'110 家 A股/港股核心公司，CY2026/27/28 一致预期通过标签切换呈现，事实与测算分层标注。',
      'kpis':[{'label':'覆盖标的','num':110,'digits':0,'unit':'家'},{'label':'A股','num':76,'digits':0,'unit':'家'},
              {'label':'港股','num':34,'digits':0,'unit':'家'},{'label':'预测年度','num':3,'digits':0,'unit':'个'}]},
      'blocks':blocks}
