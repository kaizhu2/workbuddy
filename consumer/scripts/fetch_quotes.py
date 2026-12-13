# -*- coding: utf-8 -*-
"""批量抓取腾讯行情：现价/涨跌/市值/PE/PB/52周高低。A/HK 分开批量。"""
import requests, json, time
from universe import ALL

def fetch_batch(codes):
    out={}
    for i in range(0,len(codes),30):
        chunk=codes[i:i+30]
        url='https://qt.gtimg.cn/q='+','.join(chunk)
        r=None
        for attempt in range(3):
            try:
                r=requests.get(url,timeout=15); r.encoding='gbk'; break
            except Exception:
                time.sleep(1)
        if r is None: continue
        for line in r.text.strip().split('\n'):
            if '="' not in line: continue
            key=line.split('=')[0].strip().replace('v_','')
            f=line.split('"')[1].split('~')
            try:
                is_a=not key.startswith('hk')
                def ff(idx):
                    try: return float(f[idx]) if f[idx] else None
                    except: return None
                out[key]={
                    'name':f[1].replace(' ',''),
                    'price':ff(3),'prev':ff(4),'chg':ff(32),
                    'pe_ttm':ff(39),'mcap':ff(45),
                    'pb':ff(46) if is_a else ff(47),
                    'turnover':ff(38),
                    'high52':ff(47) if is_a else ff(48),
                    'low52':ff(48) if is_a else ff(49),
                    'quote_time':f[30] if len(f)>30 else None,
                }
            except Exception: pass
    return out

if __name__=='__main__':
    a=[x['code'] for x in ALL if x['market']=='A']
    hk=[x['code'] for x in ALL if x['market']=='HK']
    q={}; q.update(fetch_batch(a)); q.update(fetch_batch(hk))
    json.dump(q,open('consumer_build/quotes.json','w'),ensure_ascii=False,indent=1)
    ok=sum(1 for x in ALL if q.get(x['code'],{}).get('price'))
    print('fetched',len(q),'with price',ok,'/',len(ALL))
    for c in [x['code'] for x in ALL if x['market']=='HK'][:5]:
        print(c,q.get(c))
