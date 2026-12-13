# -*- coding: utf-8 -*-
"""合并行情+一致预期+财务摘要，推导 CY2026/27/28 营收/净利/PE/PS/PB。"""
import json, time, sys
import akshare as ak
import pandas as pd
from universe import ALL

q=json.load(open('consumer_build/quotes.json'))
fc=json.load(open('consumer_build/forecast.json'))

# EM 全市场一致预期（交叉验证 + 补缺）
print('fetching EM consensus...')
try:
    em=ak.stock_profit_forecast_em()
    em=em.set_index('代码')
    print('EM rows',len(em))
except Exception as e:
    em=pd.DataFrame(); print('EM ERR',repr(e)[:150])

def em_eps(code6, yr):
    if em.empty or code6 not in em.index: return None
    v=em.loc[code6, f'{yr}预测每股收益']
    try: return round(float(v),4)
    except: return None

# 财务摘要：营收/净利/毛利率/净利率（A股）
def get_abstract(code6):
    for fn in ['stock_financial_abstract_ths','stock_financial_abstract']:
        try:
            df=getattr(ak,fn)(symbol=code6) if fn=='stock_financial_abstract_ths' else getattr(ak,fn)(symbol=code6)
            if df is None or len(df)==0: continue
            # 找营业总收入/营业收入、净利润、毛利率、净利率 的最新年度值
            return df
        except Exception:
            continue
    return None

# 预抓取所有A股摘要（缓存到文件）
AB={}
try: AB=json.load(open('consumer_build/abstract.json'))
except: pass
a_codes=[x['code'] for x in ALL if x['market']=='A' and x['code'] not in AB]
print('fetch abstracts for',len(a_codes),'A stocks')
for i,code in enumerate(a_codes):
    c6=code[2:]
    df=get_abstract(c6)
    rec={}
    if df is not None:
        cols=df.columns.tolist()
        # THS abstract: 指标 in col?, 报告期 columns; EM abstract: 选项/指标 + date cols
        try:
            if '指标' in df.columns:
                datecols=[c for c in cols if str(c).isdigit() and len(str(c))==8]
                datecols=sorted(datecols,reverse=True)
                for _,row in df.iterrows():
                    ind=str(row.get('指标',''))
                    rc=str(row.get('选项',''))
                    key=None
                    if '营业总收入' in ind or ind=='营业收入': key='revenue'
                    elif ind=='净利润': key='ni'
                    elif '毛利率' in ind: key='gm'
                    elif '净利率' in ind: key='nm'
                    if key and datecols:
                        val=row[datecols[0]]
                        try: rec[key]=float(val)
                        except: pass
        except Exception: pass
    AB[code]=rec
    if (i+1)%15==0: print(' abs',i+1,'/',len(a_codes),flush=True)
    time.sleep(0.1)
json.dump(AB,open('consumer_build/abstract.json','w'),ensure_ascii=False,indent=1)
print('abstract done. sample:',json.dumps({k:AB[k] for k in list(AB)[:3]},ensure_ascii=False))
