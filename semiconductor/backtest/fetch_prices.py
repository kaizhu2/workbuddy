import urllib.request,re,json,time
from concurrent.futures import ThreadPoolExecutor,as_completed
UA={'User-Agent':'Mozilla/5.0','Referer':'https://finance.sina.com.cn'}
def fetch(sym):
    u='https://stock.finance.sina.com.cn/usstock/api/jsonp_v2.php/var%%20t=/US_MinKService.getDailyK?symbol=%s&___qn=3'%sym
    for k in range(3):
        try:
            t=urllib.request.urlopen(urllib.request.Request(u,headers=UA),timeout=25).read().decode('gbk','ignore')
            m=re.search(r'=\s*\((\[.*\])\)\s*;?\s*$',t.strip(),re.S)
            arr=json.loads(m.group(1))
            out={r['d'][:10]:float(r['c']) for r in arr if float(r.get('c') or 0)>0}
            return sym,out
        except Exception as e:
            time.sleep(1+k)
    return sym,{}
syms=['NVDA','ALAB','CRDO','SNDK','TSM','AMAT','LRCX','LITE','AVGO','CSCO','ASML','MU','INTC','WDC','TXN','VRT','ANET','ON','COHR','AMD','MRVL','MPWR','STX','ARM','SOXX','SMH']
res={}
with ThreadPoolExecutor(max_workers=6) as ex:
    futs={ex.submit(fetch,s):s for s in syms}
    for f in as_completed(futs):
        s,d=f.result(); res[s]=d
        print(s,len(d), max(d) if d else '-',flush=True)
json.dump(res,open('../data/bt_prices_raw.json','w'),ensure_ascii=False)
print('written',flush=True)
