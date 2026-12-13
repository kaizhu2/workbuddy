# -*- coding: utf-8 -*-
"""抓取 2026/2027/2028 分析师一致预期（A股 EPS: THS；港股: ET 券商预测汇总）。"""
import json, time, sys
import akshare as ak
from universe import ALL

def code6(code): return code[2:]  # 去掉 sh/sz/hk 前缀

def fetch_a(code):
    c=code6(code)
    for attempt in range(2):
        try:
            df=ak.stock_profit_forecast_ths(symbol=c)
            if df is None or len(df)==0: return None
            res={}
            for _,row in df.iterrows():
                yr=str(row['年度'])
                if yr in ('2026','2027','2028'):
                    res[yr]={'eps':float(row['均值']) if row['均值']==row['均值'] else None,
                             'n':int(row['预测机构数']) if row['预测机构数']==row['预测机构数'] else None,
                             'min':float(row['最小值']) if row['最小值']==row['最小值'] else None,
                             'max':float(row['最大值']) if row['最大值']==row['最大值'] else None}
            return res if res else None
        except Exception:
            time.sleep(0.5)
    return None

def fetch_hk(code):
    c=code6(code)
    for attempt in range(2):
        try:
            df=ak.stock_hk_profit_forecast_et(symbol=c)
            if df is None or len(df)==0: return None
            df=df[df['财政年度'].astype(str).isin(['2026','2027','2028'])]
            if len(df)==0: return None
            res={}
            for yr,g in df.groupby(df['财政年度'].astype(str)):
                # 每股盈利列，剔除 NaN，取中位数与均值
                eps=g['每股盈利']
                if hasattr(eps,'astype'): eps=eps.astype(float)
                eps=eps[eps==eps]
                ni=g['纯利/亏损'].astype(float); ni=ni[ni==ni]
                res[yr]={
                    'eps':round(eps.median(),4) if len(eps) else None,
                    'eps_mean':round(eps.mean(),4) if len(eps) else None,
                    'ni_median':round(ni.median(),1) if len(ni) else None,  # 百万本币
                    'n':int(len(g))
                }
            return res if res else None
        except Exception:
            time.sleep(0.5)
    return None

if __name__=='__main__':
    out={}
    total=len(ALL)
    for i,stk in enumerate(ALL):
        code=stk['code']
        r = fetch_a(code) if stk['market']=='A' else fetch_hk(code)
        out[code]=r
        if (i+1)%10==0:
            print(f'{i+1}/{total} done',flush=True)
        time.sleep(0.15)
    json.dump(out,open('consumer_build/forecast.json','w'),ensure_ascii=False,indent=1)
    ok=sum(1 for v in out.values() if v and any(y in v for y in ['2026','2027','2028']))
    print('forecast ok',ok,'/',total)
