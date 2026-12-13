#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""抓取宏观金融数据：美元指数(DINIW)真实日线 + 各期现锚点。写入 data/macro.json。"""
import json, os, re, urllib.request, datetime
HERE=os.path.dirname(os.path.abspath(__file__))
D=os.path.normpath(os.path.join(HERE,'..','data'))
UA={'User-Agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36',
    'Referer':'https://finance.sina.com.cn/'}

def get(url, decode='gbk', timeout=20):
    req=urllib.request.Request(url,headers=UA)
    with urllib.request.urlopen(req,timeout=timeout) as r:
        return r.read().decode(decode,'ignore')

def fetch_dxy():
    url='https://vip.stock.finance.sina.com.cn/forex/api/jsonp.php/var%20t=/NewForexService.getDayKLine?symbol=DINIW'
    t=get(url)
    m=re.search(r'var t=\("(.*)"\)',t,re.S)
    if not m: return []
    out=[]
    for row in m.group(1).split('|'):
        p=row.split(',')
        if len(p)<5: continue
        try:
            out.append({'d':p[0],'o':float(p[1]),'l':float(p[2]),'h':float(p[3]),'c':float(p[4])})
        except: pass
    return out

def main():
    dxy=fetch_dxy()
    print('DXY bars:',len(dxy), 'last:', dxy[-1] if dxy else None)
    out={'meta':{'asof':datetime.datetime.now().strftime('%Y-%m-%d %H:%M'),
                 'note':'美元指数=新浪财经 DINIW 真实日线；其余宏观序列为公开锚点研究拟合(C类)。'},
         'dxy':dxy}
    p=os.path.join(D,'macro.json')
    json.dump(out,open(p,'w',encoding='utf-8'),ensure_ascii=False,separators=(',',':'))
    print('written',p,os.path.getsize(p),'bytes')

if __name__=='__main__': main()
