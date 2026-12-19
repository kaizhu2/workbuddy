#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""补充标的行情与一致预期，合并进 market.json / ntm.json"""
import json, os, urllib.request, re
from bs4 import BeautifulSoup
HERE=os.path.dirname(os.path.abspath(__file__))
D=os.path.normpath(os.path.join(HERE,'..','data'))
UA={'User-Agent':'Mozilla/5.0','Referer':'https://finance.sina.com.cn'}

# (name, market, code, tx)
NEWA=[
 ('藏格矿业','A','000408','sz000408'),
 ('盛和资源','A','600392','sh600392'),
 ('横店东磁','A','002056','sz002056'),
 ('雅化集团','A','002497','sz002497'),
 ('中稀有色','A','600259','sh600259'),
 ('正海磁材','A','300224','sz300224'),
]
NEWH=[('五矿资源','HK','01208','hk01208')]

def fetch_quotes(syms):
    url='https://qt.gtimg.cn/q='+','.join(syms)
    raw=urllib.request.urlopen(urllib.request.Request(url,headers=UA),timeout=20).read().decode('gbk','ignore')
    out={}
    for line in raw.strip().split(';'):
        if '="' not in line: continue
        code=line.split('=')[0].replace('v_','').strip()
        p=line.split('"')[1].split('~')
        if len(p)<46: continue
        def f(i):
            try: return float(p[i])
            except: return None
        out[code]={'px':f(3),'chg':f(32),'pe':f(39),'mcap':f(46),'pe2':f(38),
                   'floatcap':f(45),'amp':f(43),'turn':f(38),'hi':f(33),'lo':f(34),'ts':p[30]}
    return out

def fetch_eps(code):
    url='http://basic.10jqka.com.cn/%s/worth.html'%code
    html=urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':'Mozilla/5.0'}),timeout=15).read().decode('gbk','ignore')
    s=BeautifulSoup(html,'html.parser')
    for t in s.find_all('table'):
        if '汇总--预测年报每股收益' in t.get_text(' ',strip=True):
            eps={}
            for tr in t.find_all('tr'):
                cells=[c.get_text(' ',strip=True) for c in tr.find_all(['td','th'])]
                if len(cells)>=4 and cells[0] in ('2026','2027','2028'):
                    try:
                        eps[cells[0]]={'orgs':int(cells[1]),'min':float(cells[2]),'mean':float(cells[3]),'max':float(cells[4])}
                    except: pass
            if len(eps)>=2: return eps
    return None

# 合并行情
mk=json.load(open(os.path.join(D,'market.json'),encoding='utf-8'))
syms=[x[3] for x in NEWA+NEWH]
q=fetch_quotes(syms)
for k,v in q.items(): mk['quotes'][k]=v
# 更新 universe 元数据(若存在)
if 'universe' in mk:
    for name,mkt,code,tx in NEWA+NEWH:
        mk['universe'].append({'name':name,'market':mkt,'code':code,'tx':tx})
json.dump(mk,open(os.path.join(D,'market.json'),'w',encoding='utf-8'),ensure_ascii=False,separators=(',',':'))
print('quotes merged:',list(q.keys()))

# 合并 NTM
ntm=json.load(open(os.path.join(D,'ntm.json'),encoding='utf-8'))
qall=mk['quotes']
for name,mkt,code,tx in NEWA:
    eps=fetch_eps(code)
    if not eps: print('no eps',code); continue
    px=qall[tx]['px']
    ntm_e={y:eps[y]['mean'] for y in eps}
    ntm['a'][tx]={'name':name,'px':px,'eps':eps,'ntm_eps':ntm_e.get('2027'),
                  'ntm_pe':round(px/ntm_e['2027'],2) if ntm_e.get('2027') else None,
                  'source':'同花顺F10','asof':(__import__('datetime').datetime.now(__import__('datetime').timezone(__import__('datetime').timedelta(hours=8)))).strftime('%Y-%m-%d')}
    print(code,'ntm_pe',ntm['a'][tx]['ntm_pe'])
# 港股五矿资源无一致预期，留空
json.dump(ntm,open(os.path.join(D,'ntm.json'),'w',encoding='utf-8'),ensure_ascii=False,separators=(',',':'))
print('done. A count',len(ntm['a']),'quotes',len(mk['quotes']))
