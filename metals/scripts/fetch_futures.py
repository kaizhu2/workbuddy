#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""有色金属研究终端 · 期货主力连续日线抓取（新浪 InnerFuturesNewService）"""
import json, os, re, time, urllib.request, datetime
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.normpath(os.path.join(HERE, '..', 'data', 'futures_hist.json'))
UA = {'User-Agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36',
      'Referer':'https://finance.sina.com.cn'}
SYMS = {'CU0':'沪铜主力','AL0':'沪铝主力','LC0':'碳酸锂主力','AU0':'沪金主力',
        'AG0':'沪银主力','NI0':'沪镍主力','SN0':'沪锡主力','ZN0':'沪锌主力'}

def fetch(sym, tries=3):
    url='https://stock2.finance.sina.com.cn/futures/api/jsonp.php/var%20t=/InnerFuturesNewService.getDailyKLine?symbol='+sym
    for i in range(tries):
        try:
            req=urllib.request.Request(url,headers=UA)
            with urllib.request.urlopen(req,timeout=25) as r:
                s=r.read().decode('utf-8','ignore')
            # JSONP: var t=([...])
            a=s.find('=(')
            b=s.rfind(')')
            if a<0 or b<0: return []
            raw=s[a+2:b].strip()
            d=json.loads(raw)
            out=[]
            for it in d:
                try:
                    out.append({'d':it['d'],'o':float(it['o']),'h':float(it['h']),
                                'l':float(it['l']),'c':float(it['c']),'v':int(float(it.get('v',0)))})
                except Exception: pass
            return out
        except Exception as e:
            if i==tries-1: print('  FAIL',sym,str(e)[:60]); return []
            time.sleep(1.5)

def main():
    out={'meta':{'asof':datetime.datetime.now().strftime('%Y-%m-%d %H:%M'),
                 'source':'新浪财经期货主力连续 InnerFuturesNewService.getDailyKLine',
                 'note':'主力连续合约换月跳空，价格用于趋势观察，非可交易连续序列'},'series':{}}
    for sym,name in SYMS.items():
        print('抓取',name,sym,'...',flush=True)
        k=fetch(sym)
        # 只保留近400个交易日
        out['series'][sym]={'name':name,'bars':k[-400:]}
        print('  ',len(k),'bars, last',k[-1] if k else None,flush=True)
        time.sleep(0.5)
    os.makedirs(os.path.dirname(OUT),exist_ok=True)
    json.dump(out,open(OUT,'w',encoding='utf-8'),ensure_ascii=False,separators=(',',':'))
    print('写入',OUT,os.path.getsize(OUT),'bytes')

if __name__=='__main__': main()
