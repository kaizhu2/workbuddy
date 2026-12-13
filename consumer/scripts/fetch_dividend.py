# -*- coding: utf-8 -*-
"""批量抓取：A股股息率(东财分红) + 真实总股本/估值(RPT_VALUEANALYSIS_DET)。"""
import requests, json, time
from concurrent.futures import ThreadPoolExecutor, as_completed
import akshare as ak
from universe import ALL

HEAD={'User-Agent':'Mozilla/5.0'}

def fetch_a_dividend(code6):
    """A股最新年度股息率 + 分红比例"""
    try:
        df=ak.stock_fhps_detail_em(symbol=code6)
        if df is None or len(df)==0: return None
        # 取最近一个有股息率的记录
        sub=df[df['现金分红-股息率'].notna()]
        if len(sub)==0: return None
        r=sub.iloc[-1]
        return {'div_yield':round(float(r['现金分红-股息率'])*100,2),
                'payout_ratio':round(float(r['现金分红-现金分红比例']),2) if r['现金分红-现金分红比例']==r['现金分红-现金分红比例'] else None,
                'report_date':str(r['报告期']),'desc':str(r['现金分红-现金分红比例描述'])[:40]}
    except Exception:
        return None

def fetch_valuation(code6, market):
    """东财估值详情: 真实总股本, PE/PB/PS"""
    url='https://datacenter-web.eastmoney.com/api/data/v1/get'
    p={'reportName':'RPT_VALUEANALYSIS_DET','columns':'ALL','pageSize':1,'pageNumber':1,
       'source':'WEB','client':'WEB','filter':f'(SECURITY_CODE="{code6}")'}
    try:
        j=requests.get(url,params=p,timeout=12).json()
        d=(j.get('result') or {}).get('data') or []
        if d:
            r=d[0]
            return {'total_shares':round((r.get('TOTAL_SHARES') or 0)/1e8,2),
                    'pe_ttm':round(r['PE_TTM'],2) if r.get('PE_TTM') else None,
                    'pb_mrq':round(r['PB_MRQ'],2) if r.get('PB_MRQ') else None,
                    'ps_ttm':round(r['PS_TTM'],2) if r.get('PS_TTM') else None}
    except Exception:
        pass
    return None

if __name__=='__main__':
    div={}; val={}
    a_stocks=[s for s in ALL if s['market']=='A']
    with ThreadPoolExecutor(max_workers=5) as ex:
        futs={ex.submit(fetch_a_dividend,s['code'][2:]):s['code'] for s in a_stocks}
        for fu in as_completed(futs):
            code=futs[fu]
            try:
                r=fu.result()
                if r: div[code]=r
            except: pass
    print('A dividends:',len(div),'/',len(a_stocks),flush=True)
    with ThreadPoolExecutor(max_workers=6) as ex:
        futs={ex.submit(fetch_valuation,s['code'][2:],s['market']):s['code'] for s in ALL}
        for fu in as_completed(futs):
            code=futs[fu]
            try:
                r=fu.result()
                if r: val[code]=r
            except: pass
    print('valuations:',len(val),'/',len(ALL),flush=True)
    json.dump(div,open('consumer_build/dividend.json','w'),ensure_ascii=False,indent=1)
    json.dump(val,open('consumer_build/valuation.json','w'),ensure_ascii=False,indent=1)
    # 样例
    for c in ['sh600519','sz000333','sh600887']:
        print(c,'div',div.get(c),'val',val.get(c))
