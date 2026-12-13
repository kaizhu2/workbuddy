# -*- coding: utf-8 -*-
"""修正股息率：用最近12个月(2025-12至今)宣布的分红总额/现价，避免单期误读。"""
import json
import akshare as ak
from concurrent.futures import ThreadPoolExecutor, as_completed
from universe import ALL

q=json.load(open('consumer_build/quotes.json'))

def calc(code6, price):
    try:
        df=ak.stock_fhps_detail_em(symbol=code6)
        if df is None or len(df)==0: return None
        # 最近两个完整年度的分红（取报告期在2024-01-01之后，且已实施）
        df['报告期']=df['报告期'].astype(str)
        recent=df[df['报告期']>='2024-01-01'].copy()
        if len(recent)==0: return None
        # 现金分红比例 = 每10股派息(元)
        recent=recent[recent['现金分红-现金分红比例'].notna()]
        if len(recent)==0: return None
        # 按报告年度分组，取每年度合计派息
        recent['yr']=recent['报告期'].str[:4]
        byyear=recent.groupby('yr')['现金分红-现金分红比例'].sum()
        # 最近一个完整年度(2025)的每股派息
        last_yr=None; dps=None
        for yr in sorted(byyear.index,reverse=True):
            if yr<='2025':  # 只用已结束年度
                last_yr=yr; dps=byyear[yr]/10; break
        if last_yr is None:
            # 用2026年的（若有）
            if '2026' in byyear.index: last_yr='2026'; dps=byyear['2026']/10
            else: return None
        if not price or price<=0: return None
        dy=round(dps/price*100,2)
        return {'div_yield':dy,'dps':round(dps,3),'fy':last_yr,'payout_desc':f'FY{last_yr} 每股派息{dps:.2f}元'}
    except Exception:
        return None

if __name__=='__main__':
    out={}
    a=[s for s in ALL if s['market']=='A']
    with ThreadPoolExecutor(max_workers=5) as ex:
        futs={ex.submit(calc,s['code'][2:],q.get(s['code'],{}).get('price')):s['code'] for s in a}
        for fu in as_completed(futs):
            c=futs[fu]
            try:
                r=fu.result()
                if r: out[c]=r
            except: pass
    json.dump(out,open('consumer_build/dividend2.json','w'),ensure_ascii=False,indent=1)
    print('FY股息率覆盖:',len(out),'/',len(a))
    for c in ['sh600519','sz000333','sh600887','sz000651']:
        print(c,out.get(c))
