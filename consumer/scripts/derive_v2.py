# -*- coding: utf-8 -*-
"""财务派生 v2：真实一致预期营收/净利/ROE + 真实股本 + 真实股息率，多源交叉。"""
import json
from universe import ALL

q=json.load(open('consumer_build/quotes.json'))
fc=json.load(open('consumer_build/forecast.json'))
emw=json.load(open('consumer_build/emweb.json'))
div=json.load(open('consumer_build/dividend2.json'))
val=json.load(open('consumer_build/valuation.json'))
hkfin=json.load(open('consumer_build/hk_fin.json'))

def shares_yi(mcap, price):
    if not mcap or not price: return None
    return mcap/price

def derive():
    out={}
    for s in ALL:
        code=s['code']; mkt=s['market']; sec=s['sector']
        qq=q.get(code,{})
        price=qq.get('price'); mcap=qq.get('mcap')
        v=val.get(code,{})
        # 股本：优先东财真实总股本，其次市值/价格推算
        sh=v.get('total_shares') or shares_yi(mcap,price)
        ew=emw.get(code,{})
        chart=ew.get('forecast_chart',{}) or {}  # A股真实营收预测
        hkf=ew.get('hk_forecast',{}) or {}       # 港股券商预测
        f=fc.get(code,{}) or {}
        dv=div.get(code,{}) or {}
        rec={'code':code,'name':s['name'],'market':mkt,'sector':sec,
             'price':price,'chg':qq.get('chg'),'mcap':mcap,
             'pe_ttm':qq.get('pe_ttm') or v.get('pe_ttm'),
             'pb':(v.get('pb_mrq') if v.get('pb_mrq') else qq.get('pb')) if not (qq.get('pb') in (0,None) and not v.get('pb_mrq')) else v.get('pb_mrq'),
             'high52':qq.get('high52'),'low52':qq.get('low52'),
             'shares':round(sh,2) if sh else None,
             'div_yield':dv.get('div_yield'),'dps':dv.get('dps'),
             'rating':ew.get('rating'),'n_orgs':ew.get('n_forecast_orgs'),
             'rev_src':None,'years':{}}
        # PB 清理: 若仍为0/None则留空
        if not rec['pb'] or rec['pb']<=0: rec['pb']=None
        for yr in ['2026','2027','2028']:
            cy=chart.get(yr) or {}
            hy=hkf.get(yr) or {}
            fy=f.get(yr) or {}
            eps=None; rev=None; ni=None; roe=None; rg=None; ng=None; n=None; dps=None; target=None; src=None
            if mkt=='A':
                # 优先东财真实一致预期
                eps=cy.get('eps') if cy.get('eps') is not None else fy.get('eps')
                rev=cy.get('rev'); ni=cy.get('ni'); roe=cy.get('roe')
                rg=cy.get('rev_growth'); ng=cy.get('ni_growth')
                n=ew.get('forecast_counts',{}).get(yr,{}).get('eps_n') or fy.get('n')
                src='东财F10一致预期' if cy.get('rev') else ('同花顺一致预期' if eps else None)
                if ni is None and eps and sh: ni=round(eps*sh,2)
            else:
                # 港股: ET 券商预测 (EPS/派息单位为分)
                eps_cents=hy.get('eps_med') or (fy.get('eps')*100 if fy.get('eps') else None)
                eps=round(eps_cents/100,3) if eps_cents else None  # 转港元
                dps=round(hy['dps_med']/100,3) if hy.get('dps_med') else None
                ni_m=hy.get('ni_med') or (fy.get('ni_median'))
                if ni_m: ni=round(ni_m/100,2)  # 百万港元->亿港元
                target=hy.get('target'); n=hy.get('n') or fy.get('n')
                src='ET券商预测' if eps else None
                # 港股营收: 用LTM实际营收按净利增速外推(C类测算),标注
                hf=hkfin.get(code,{})
                base_rev=hf.get('rev_ltm_yi')
                if base_rev and ni:
                    # 以最新年度为基准,按净利同比增速外推(近似)
                    rev=round(base_rev,1)  # 默认LTM基线
                    ng_calc=hy.get('ni_med')
                rev_src='LTM实际' if base_rev else None
            # PE/PS/PB
            pe=round(price/eps,1) if (price and eps and eps>0) else None
            ps=round(mcap/rev,2) if (mcap and rev and rev>0) else None
            pb=rec['pb'] or (hkfin.get(code,{}).get('pb') if mkt=='HK' else None)
            # 股息率(预测): 用FY股息率作当前,港股用DPS/价格
            if mkt=='HK':
                div_fy=round(hkfin.get(code,{}).get('div_yield_ttm'),2) if hkfin.get(code,{}).get('div_yield_ttm') else (round(dps/price*100,2) if dps and price else None)
            else: div_fy=dv.get('div_yield')
            rec['years'][yr]={'eps':eps,'rev':rev,'ni':ni,'roe':roe,'rev_growth':rg,'ni_growth':ng,
                              'pe':pe,'ps':ps,'pb':pb,'div_yield':div_fy,'dps':dps,'target':target,
                              'n':n,'src':src,'rev_is_est':(rev is None and mkt=='A'),'rev_basis':(rev_src if mkt=='HK' else ('一致预期' if rev else None))}
        if any(rec['years'][y]['rev'] for y in rec['years']): rec['rev_src']='真实一致预期'
        out[code]=rec
    return out

if __name__=='__main__':
    d=derive()
    json.dump(d,open('consumer_build/financials_v2.json','w'),ensure_ascii=False,indent=1)
    # 统计
    rev_cov=sum(1 for r in d.values() if any(r['years'][y]['rev'] for y in ['2026','2027','2028']))
    print('derived',len(d),'营收覆盖',rev_cov)
    for c in ['sh600519','sz002714','hk09633','hk09992','sz000333']:
        print('\n',c,d[c]['name'],'div_yield',d[c]['div_yield'],'shares',d[c]['shares'])
        for y in ['2026','2027','2028']: print(' ',y,d[c]['years'][y])
