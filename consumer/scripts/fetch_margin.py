# -*- coding: utf-8 -*-
"""并行抓取 A股 最新年度净利率(THS abstracts)，补强营收回推的锚。"""
import json, time
import akshare as ak
from concurrent.futures import ThreadPoolExecutor, as_completed
from universe import ALL
q=json.load(open('consumer_build/quotes.json'))
a_stocks=[x for x in ALL if x['market']=='A']
# 按市值取前 60
a_stocks=sorted(a_stocks,key=lambda x:q.get(x['code'],{}).get('mcap') or 0,reverse=True)[:60]

def fetch(code):
    c6=code[2:]
    try:
        df=ak.stock_financial_abstract_ths(symbol=c6)
        if df is None or len(df)==0: return code,None
        # columns: 报告期, 净利润, 营业总收入, ... ; rows are dates
        cols=df.columns.tolist()
        # find net profit margin row/col
        rec={}
        # THS abstract_ths format: first col '报告期', metrics as columns
        for col in ['净利润','营业总收入','销售净利率','净利润/营业总收入']:
            if col in cols:
                vals=df[col].dropna()
                if len(vals): rec[col]=vals.iloc[0]
        # 计算净利率
        if '净利润' in rec and '营业总收入' in rec and rec['营业总收入']:
            rec['nm']=round(float(rec['净利润'])/float(rec['营业总收入']),4)
        return code,rec
    except Exception:
        return code,None

out={}
with ThreadPoolExecutor(max_workers=8) as ex:
    futs={ex.submit(fetch,s['code']):s['code'] for s in a_stocks}
    for fu in as_completed(futs):
        c,r=fu.result()
        if r: out[c]=r
json.dump(out,open('consumer_build/margins.json','w'),ensure_ascii=False,indent=1)
print('margins fetched',len(out))
for k in list(out)[:8]: print(k,out[k])
