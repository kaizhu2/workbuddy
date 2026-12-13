# -*- coding: utf-8 -*-
"""计算一致预期修正趋势：按券商发布日期聚合 EPS2026 月度均值。"""
import requests, json, time
from concurrent.futures import ThreadPoolExecutor, as_completed
from universe import ALL
HEAD={'Referer':'https://emweb.securities.eastmoney.com/','User-Agent':'Mozilla/5.0'}

def fetch(stk):
    code=stk['code']
    if stk['market']!='A': return code,None
    c6=code[2:]; ec=('SH' if code.startswith('sh') else 'SZ')+c6
    url=f'https://emweb.securities.eastmoney.com/PC_HSF10/ProfitForecast/PageAjax?code={ec}'
    try:
        j=requests.get(url,timeout=12,headers=HEAD).json()
        mx=j.get('ycmx') or []
        bym={}
        for r in mx:
            if r.get('YEAR2')==2026 and r.get('EPS2'):
                d=(r.get('PUBLISH_DATE') or '')[:7]
                try: bym.setdefault(d,[]).append(float(r['EPS2']))
                except: pass
        series=[[m,round(sum(v)/len(v),3),len(v)] for m,v in sorted(bym.items())]
        return code,series
    except: return code,None

if __name__=='__main__':
    out={}
    a=[s for s in ALL if s['market']=='A']
    with ThreadPoolExecutor(max_workers=6) as ex:
        for fu in as_completed([ex.submit(fetch,s) for s in a]):
            c,r=fu.result()
            if r and len(r)>=2: out[c]=r
    json.dump(out,open('consumer_build/revision.json','w'),ensure_ascii=False,indent=1)
    print('revision series coverage:',len(out),'/',len(a))
    for c in ['sh600519','sz000333','sz002714']:
        print(c,out.get(c))
