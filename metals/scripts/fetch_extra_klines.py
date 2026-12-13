#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""补充抓取: 所有龙头 A股/港股 日K(腾讯 fqkline, 前复权) + 补全缺失港股行情快照
合并进 data/market.json 的 klines / quotes, 不破坏已有字段。
"""
import json, os, time, urllib.request
HERE=os.path.dirname(os.path.abspath(__file__))
D=os.path.normpath(os.path.join(HERE,'..','data'))
UA={'User-Agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36'}

# 全部龙头标的(Tencent 代码)。美股腾讯无完整历史,仅 A/HK。
EXTRA_KL = [
 # 黄金
 'sh601899','sh600547','sh600489','sh600988','sz000975','sz002155',
 'hk02899','hk01787','hk01818','hk02099','hk02259','hk03939','hk03330',
 # 铜
 'sh603993','sh600362','sz000630','sh601168','sh603979',
 'hk03993','hk00358','hk01258',
 # 铝
 'sh601600','sz000807','sz000933','sz002532','sh600219','hk02600','hk01378',
 # 锂
 'sz002460','sz002466','sz000792','sz002738','sz002756','sz000408','hk01772','hk09696',
 # 钨
 'sh600549','sz000657','sz002378','sz002842','hk01208','sh600392','sh600259',
 # 稀土
 'sh600111','sz000831','sz300748','sz000970','sh600366','sz002056','hk06680','sz300224',
]
EXTRA_Q = ['hk03939','hk03330','hk01208','sh600392','sh600259','sz002497','sz300224','hk02259']

def get(url, decode='utf-8', tries=3):
    for i in range(tries):
        try:
            req=urllib.request.Request(url,headers=UA)
            with urllib.request.urlopen(req,timeout=20) as r:
                return r.read().decode(decode,'ignore')
        except Exception as e:
            if i==tries-1: print('  FAIL',url[:70],repr(e)[:50]); return None
            time.sleep(1+i)

def fetch_kline(sym):
    url='https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param=%s,day,,,320,qfq'%sym
    t=get(url)
    if not t: return []
    try:
        d=json.loads(t); node=(d.get('data') or {}).get(sym,{})
        kl=node.get('qfqday') or node.get('day') or []
        out=[]
        for row in kl:
            # [date,o,c,h,l,vol,...]
            out.append({'d':row[0],'o':float(row[1]),'c':float(row[2]),'h':float(row[3]),'l':float(row[4])})
        return out
    except Exception as e:
        print('  kline parse',sym,repr(e)[:50]); return []

def fetch_quotes(syms):
    out={}
    for i in range(0,len(syms),30):
        chunk=syms[i:i+30]
        t=get('https://qt.gtimg.cn/q='+','.join(chunk),decode='gbk')
        if not t: continue
        for line in t.split('\n'):
            import re
            m=re.match(r'v_([A-Za-z0-9._]+)="([^"]*)"',line.strip())
            if not m: continue
            f=m.group(2).split('~')
            if len(f)<34: continue
            try:
                px=float(f[3]); chg=float(f[32])
            except: continue
            if px<=0: continue
            rec={'px':px,'chg':chg}
            for idx,key in [(39,'pe'),(46,'mcap'),(38,'pe2'),(45,'floatcap')]:
                try: rec[key]=float(f[idx])
                except: pass
            try: rec['hi']=float(f[33]); rec['lo']=float(f[34])
            except: pass
            rec['ts']=f[30] if len(f)>30 else ''
            out[m.group(1)]=rec
        time.sleep(0.2)
    return out

def main():
    path=os.path.join(D,'market.json')
    mk=json.load(open(path,encoding='utf-8'))
    kl=mk.setdefault('klines',{})
    print('已有 klines:',len(kl))
    added=0
    for sym in EXTRA_KL:
        k=fetch_kline(sym)
        if k and len(k)>60:
            kl[sym]=k; added+=1
        else:
            print('  跳过(数据不足)',sym,len(k))
        time.sleep(0.12)
    print('新增/更新 klines:',added,'总计',len(kl))
    # 补行情
    q=mk.setdefault('quotes',{})
    nq=fetch_quotes(EXTRA_Q)
    for k,v in nq.items():
        if k not in q: q[k]=v; print('  新增行情',k,v.get('px'))
    mk['meta']['note']=(mk['meta'].get('note','')+' | 补充龙头日K(腾讯fqkline前复权)')
    json.dump(mk,open(path,'w',encoding='utf-8'),ensure_ascii=False,separators=(',',':'))
    print('写入',path,os.path.getsize(path),'bytes; quotes:',len(q))

if __name__=='__main__': main()
