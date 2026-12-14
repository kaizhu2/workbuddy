#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""扩展 SIA 月度抓取：覆盖 2016 至今所有新闻稿，多种句式 + 官方同比。"""
import urllib.request,re,json,time,os,importlib.util
spec=importlib.util.spec_from_file_location('f','semiconductor/scripts/fetch_sia_monthly.py')
f=importlib.util.module_from_spec(spec); spec.loader.exec_module(f)
UA=f.UA
MON=f.MON

def clean(t):
    return f.clean(t)

def extract(t):
    """返回 {ym: {'sales':x,'yoy':y}}。"""
    pts={}
    def add(ym,sales=None,yoy=None):
        v=pts.setdefault(ym,{'sales':None,'yoy':None})
        if sales is not None and v['sales'] is None: v['sales']=round(float(sales),2)
        if yoy is not None and v['yoy'] is None: v['yoy']=round(float(yoy),1)
    # 1) "$X billion for/during/in the month of Month YYYY" (老句式)
    for m in re.finditer(r'\$([\d,.]+)\s*billion\s+(?:for|during|in)\s+the\s+month\s+of\s+(\w+)\s+(\d{4})',t,re.I):
        mo=MON.get(m.group(2).lower()); yr=int(m.group(3))
        if mo: add(f'{yr:04d}-{mo:02d}', sales=m.group(1).replace(',',''))
    # 2) "sales reached/were/totaled $X billion in/during Month YYYY"
    for m in re.finditer(r'sales\s+(?:reached|were|was|totaled|of|increased to)\s*\$([\d,.]+)\s*billion\s+(?:in|during)\s+(\w+)\s+(\d{4})',t,re.I):
        mo=MON.get(m.group(2).lower()); yr=int(m.group(3))
        if mo: add(f'{yr:04d}-{mo:02d}', sales=m.group(1).replace(',',''))
    # 3) "$X billion during the month of Month YYYY"
    for m in re.finditer(r'\$([\d,.]+)\s*billion\s+during\s+the\s+month\s+of\s+(\w+)\s+(\d{4})',t,re.I):
        mo=MON.get(m.group(2).lower()); yr=int(m.group(3))
        if mo: add(f'{yr:04d}-{mo:02d}', sales=m.group(1).replace(',',''))
    # 4) "Sales in Month YYYY were $X billion"
    for m in re.finditer(r'Sales\s+in\s+(\w+)\s+(\d{4})\s+were\s*\$([\d,.]+)\s*billion',t,re.I):
        mo=MON.get(m.group(1).lower()); yr=int(m.group(2))
        if mo: add(f'{yr:04d}-{mo:02d}', sales=m.group(3).replace(',',''))
    # 5) "the Month YYYY total of $X billion"
    for m in re.finditer(r'the\s+(\w+)\s+(\d{4})\s+total\s+of\s*\$([\d,.]+)\s*billion',t,re.I):
        mo=MON.get(m.group(1).lower()); yr=int(m.group(2))
        if mo: add(f'{yr:04d}-{mo:02d}', sales=m.group(3).replace(',',''))
    # 官方同比: "X percent ... (higher|lower) than the Month YYYY total" / "an increase of X percent ... compared to the Month YYYY total"
    for m in re.finditer(r'(increase|growth|higher|up|decrease|decline|lower|down)\s+of\s*([\d.]+)\s*percent[^.]{0,60}?(?:than|compared to|from)\s+the\s+(\w+)\s+(\d{4})\s+total',t,re.I):
        mo=MON.get(m.group(3).lower()); yr=int(m.group(4))
        if not mo: continue
        ym=f'{yr:04d}-{mo:02d}'
        yoy=float(m.group(2)) * (-1 if m.group(1).lower() in ('decrease','decline','lower','down') else 1)
        add(ym, yoy=yoy)
    # "X percent higher/lower than the Month YYYY total" (无 of)
    for m in re.finditer(r'([\d.]+)\s*percent\s+(higher|lower)[^.]{0,60}?the\s+(\w+)\s+(\d{4})\s+total',t,re.I):
        mo=MON.get(m.group(3).lower()); yr=int(m.group(4))
        if not mo: continue
        ym=f'{yr:04d}-{mo:02d}'
        add(ym, yoy=float(m.group(1))*(-1 if m.group(2).lower()=='lower' else 1))
    # "Sales for the month of Month YYYY were/came in at/reached $X billion"
    for m in re.finditer(r'Sales\s+for\s+the\s+month\s+of\s+(\w+)\s+(\d{4})\s+(?:were|came in at|reached|totaled)\s*\$([\d,.]+)\s*billion',t,re.I):
        mo=MON.get(m.group(1).lower()); yr=int(m.group(2))
        if mo: add(f'{yr:04d}-{mo:02d}', sales=m.group(3).replace(',',''))
    # "Global sales for the month of Month YYYY reached/were $X billion"
    for m in re.finditer(r'Global\s+sales\s+for\s+the\s+month\s+of\s+(\w+)\s+(\d{4})\s+(?:were|reached|totaled|of)\s*\$([\d,.]+)\s*billion',t,re.I):
        mo=MON.get(m.group(1).lower()); yr=int(m.group(2))
        if mo: add(f'{yr:04d}-{mo:02d}', sales=m.group(3).replace(',',''))
    # "X percent more/less than sales from Month YYYY" / "over the Month YYYY total"
    for m in re.finditer(r'([\d.]+)\s*percent\s+(more|less|higher|lower)[^.]{0,50}?(?:than|over)\s+(?:sales\s+from\s+)?the\s+(\w+)\s+(\d{4})\s+total',t,re.I):
        mo=MON.get(m.group(3).lower()); yr=int(m.group(4))
        if mo: add(f'{yr:04d}-{mo:02d}', yoy=float(m.group(1))*(-1 if m.group(2).lower() in ('less','lower') else 1))
    for m in re.finditer(r'([\d.]+)\s*percent\s+(more|less)[^.]{0,50}?than\s+sales\s+from\s+(\w+)\s+(\d{4})',t,re.I):
        mo=MON.get(m.group(3).lower()); yr=int(m.group(4))
        if mo: add(f'{yr:04d}-{mo:02d}', yoy=float(m.group(1))*(-1 if m.group(2).lower()=='less' else 1))
    # "compared to the Month YYYY total of $Y billion" - 补充去年同月销售额
    for m in re.finditer(r'(\w+)\s+(\d{4})\s+total\s+of\s*\$([\d,.]+)\s*billion',t,re.I):
        mo=MON.get(m.group(1).lower()); yr=int(m.group(2))
        if mo: add(f'{yr:04d}-{mo:02d}', sales=m.group(3).replace(',',''))
    return pts

def main():
    sitemap=f.get('https://www.semiconductors.org/post-sitemap.xml')
    blocks=re.findall(r'<url>(.*?)</url>',sitemap,re.S)
    urls=[]
    for b in blocks:
        lo=re.search(r'<loc>([^<]+)</loc>',b)
        if lo and 'sales' in lo.group(1).lower(): urls.append(lo.group(1))
    print('releases',len(urls),flush=True)
    series={}
    for i,u in enumerate(urls):
        t=clean(f.get(u) or '')
        if not t: continue
        for ym,v in extract(t).items():
            cur=series.setdefault(ym,{'sales':None,'yoy':None,'src':''})
            if v['sales'] is not None and cur['sales'] is None: cur['sales']=v['sales']; cur['src']=u
            if v['yoy'] is not None and cur['yoy'] is None: cur['yoy']=v['yoy']
        if i%50==0: print(' parsed',i,flush=True)
        time.sleep(0.04)
    # 用站点已核对值覆盖 2025-01..2026-10
    raw=open('semiconductor/data/sector_data.js',encoding='utf-8').read()
    D=json.loads(re.search(r'window\.SECTOR_DATA\s*=\s*(\{.*\})\s*;?\s*$',raw,re.S).group(1))
    tabs={t['id']:t for t in D['tabs']}
    g=tabs['monthly']['blocks'][3]['charts']['global']
    for x,s,y in zip(g['x'],g['series'][0]['data'],g['series'][1]['data']):
        v=series.setdefault(x,{'sales':None,'yoy':None,'src':''})
        v['sales']=round(s,2); v['yoy']=y; v['src']='sector_data.js'
    # 由相邻年同月销售额补 yoy（仅当缺失）
    for ym,v in series.items():
        if v['yoy'] is None and v['sales']:
            yr,mo=int(ym[:4]),ym[5:]
            p=series.get(f'{yr-1:04d}-{mo}')
            if p and p['sales']: v['yoy']=round((v['sales']/p['sales']-1)*100,1)
    ks=sorted(series)
    from collections import Counter
    print('months',len(ks),ks[0],'..',ks[-1],flush=True)
    print('per year',dict(sorted(Counter(k[:4] for k in ks).items())),flush=True)
    # 目标10年窗口：2016-11 ~ 2026-10
    win=[]
    y,m=2016,11
    for _ in range(120):
        win.append(f'{y:04d}-{m:02d}'); m+=1
        if m>12:m=1;y+=1
    miss=[k for k in win if k not in series or series[k]['sales'] is None]
    missy=[k for k in win if k in series and series[k]['yoy'] is None]
    print('10y missing sales',len(miss),miss[:40],flush=True)
    print('10y missing yoy',len(missy),missy[:40],flush=True)
    json.dump({'meta':{'asof':ks[-1],'source':'SIA官方新闻稿(semiconductors.org) + 站点已核对值'},'series':{k:series[k] for k in ks}},
              open('semiconductor/data/sia_monthly.json','w',encoding='utf-8'),ensure_ascii=False,separators=(',',':'))
    print('written',flush=True)

if __name__=='__main__': main()
