#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""SIA 月度数据 v2：按句解析，销售与同比都绑定到「当前报道月」，同比须引用去年同月。"""
import urllib.request,re,json,time,importlib.util
spec=importlib.util.spec_from_file_location('f','semiconductor/scripts/fetch_sia_monthly.py')
f=importlib.util.module_from_spec(spec); spec.loader.exec_module(f)
MON=f.MON

def extract(t):
    """返回 {ym: {'sales':x,'yoy':y}}，ym 均为当前报道月。"""
    pts={}
    def setv(ym,sales=None,yoy=None):
        v=pts.setdefault(ym,{'sales':None,'yoy':None})
        if sales is not None and v['sales'] is None: v['sales']=round(float(sales),2)
        if yoy is not None and v['yoy'] is None: v['yoy']=round(float(yoy),1)
    # 按句切分（保留月份锚点句）
    sents=re.split(r'(?<=[.])\s+',t)
    for sent in sents:
        # 当前报道月：优先 "for/during/in the month of Month YYYY"
        cur=None
        m=re.search(r'(?:for|during|in)\s+the\s+month\s+of\s+(\w+)\s+(\d{4})',sent,re.I)
        if m:
            mo=MON.get(m.group(1).lower()); yr=int(m.group(2))
            if mo and 2005<=yr<=2030: cur=(yr,mo)
        if not cur:
            m=re.search(r'(?:Sales|sales)\s+in\s+(\w+)\s+(\d{4})\s+(?:were|was|reached|totaled)',sent,re.I)
            if m:
                mo=MON.get(m.group(1).lower()); yr=int(m.group(2))
                if mo and 2005<=yr<=2030: cur=(yr,mo)
        if not cur: continue
        yr,mo=cur; ym=f'{yr:04d}-{mo:02d}'
        # 销售：该句内第一个 $X billion（当前月金额）
        sm=re.search(r'\$([\d,.]+)\s*billion',sent)
        if sm: setv(ym,sales=sm.group(1).replace(',',''))
        # 同比：引用去年同月 "X percent higher/lower/increase/decrease ... (than|over|compared to) the Month (yr-1) total"
        for ym_ in re.finditer(
            r'([\\d.]+)\s*(?:percent|%)[^.]{0,80}?(?:\w+\s+){0,6}?(\w+)\s+(\d{4})\s+total',sent,re.I):
            pass
        for ym2 in re.finditer(r'([\\d.]+)\s*percent[^.]{0,90}?(\w+)\s+(\d{4})\s+total',sent,re.I):
            pmo=MON.get(ym2.group(2).lower()); pyr=int(ym2.group(3))
            if pmo==mo and pyr==yr-1:
                # 判断方向：取该百分比前后的 increase/higher/more 或 decrease/lower/less
                seg=sent[max(0,ym2.start()-60):ym2.end()]
                if re.search(r'de crease|decrease|decline|lower|less|down|dip|fell|drop',seg,re.I):
                    sign=-1
                else:
                    sign=1
                setv(ym,yoy=float(ym2.group(1))*sign)
        # "increase/decrease of X percent ... compared to/over the Month (yr-1) total"
        for ym2 in re.finditer(r'(increase|decrease|growth|decline|higher|lower|more|less)\s+of\s+([\\d.]+)\s*percent[^.]{0,90}?(\w+)\s+(\d{4})\s+total',sent,re.I):
            pmo=MON.get(ym2.group(3).lower()); pyr=int(ym2.group(4))
            if pmo==mo and pyr==yr-1:
                sign=-1 if ym2.group(1).lower() in ('decrease','decline','lower','less') else 1
                setv(ym,yoy=float(ym2.group(2))*sign)
    return pts

def main():
    sitemap=f.get('https://www.semiconductors.org/post-sitemap.xml')
    blocks=re.findall(r'<url>(.*?)</url>',sitemap,re.S)
    urls=[lo.group(1) for b in blocks if (lo:=re.search(r'<loc>([^<]+)</loc>',b)) and 'sales' in lo.group(1).lower()]
    series={}
    for i,u in enumerate(urls):
        t=f.clean(f.get(u) or '')
        if not t: continue
        for ym,v in extract(t).items():
            cur=series.setdefault(ym,{'sales':None,'yoy':None,'src':''})
            if v['sales'] is not None and cur['sales'] is None: cur['sales']=v['sales']; cur['src']=u
            if v['yoy'] is not None and cur['yoy'] is None: cur['yoy']=v['yoy']
        if i%50==0: print(' parsed',i,flush=True)
        time.sleep(0.04)
    # 站点已核对值覆盖 2025-01..2026-10
    raw=open('semiconductor/data/sector_data.js',encoding='utf-8').read()
    D=json.loads(re.search(r'window\.SECTOR_DATA\s*=\s*(\{.*\})\s*;?\s*$',raw,re.S).group(1))
    tabs={t['id']:t for t in D['tabs']}
    g=tabs['monthly']['blocks'][3]['charts']['global']
    for x,s,y in zip(g['x'],g['series'][0]['data'],g['series'][1]['data']):
        v=series.setdefault(x,{'sales':None,'yoy':None,'src':''})
        v['sales']=round(s,2); v['yoy']=y; v['src']='sector_data.js'
    # 缺失同比由相邻年同月销售额补
    for ym,v in series.items():
        if v['yoy'] is None and v['sales']:
            yr,mo=int(ym[:4]),ym[5:]
            p=series.get(f'{yr-1:04d}-{mo}')
            if p and p['sales']: v['yoy']=round((v['sales']/p['sales']-1)*100,1)
    ks=sorted(series)
    from collections import Counter
    print('months',len(ks),ks[0],'..',ks[-1],flush=True)
    # 10y window
    win=[]; y,m=2016,11
    for _ in range(120):
        win.append(f'{y:04d}-{m:02d}')
        m+=1
        if m>12: m=1; y+=1
    print('10y missing sales',[k for k in win if k not in series or series[k]['sales'] is None],flush=True)
    print('10y missing yoy',[k for k in win if k not in series or series[k]['yoy'] is None],flush=True)
    # sanity
    bad=[]
    for k in win:
        v=series.get(k)
        if not v: continue
        yr,mo=int(k[:4]),k[5:]; p=series.get(f'{yr-1:04d}-{mo}')
        if p and p['sales'] and v['sales'] and v['yoy'] is not None:
            calc=(v['sales']/p['sales']-1)*100
            if abs(calc-v['yoy'])>3: bad.append((k,round(calc,1),v['yoy']))
    print('10y yoy/sales mismatch>3pp',len(bad),bad[:12],flush=True)
    json.dump({'meta':{'asof':ks[-1],'source':'SIA官方新闻稿(semiconductors.org) + 站点已核对值'},'series':{k:series[k] for k in ks}},
              open('semiconductor/data/sia_monthly.json','w',encoding='utf-8'),ensure_ascii=False,separators=(',',':'))
    print('written',flush=True)
if __name__=='__main__': main()
