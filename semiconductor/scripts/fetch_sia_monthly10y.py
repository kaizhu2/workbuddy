#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""SIA 全球半导体月度销售额 · 近十年（2016-11 起）数据构建器（按需运行，非每日）。
合并两套解析：sia_full.py（销售覆盖全）+ sia_v2.py（同比绑定当前月、准确），
缺失同比由相邻年份同月销售额补；2025-01 起用 sector_data.js 站点已核对值覆盖。
依赖同目录 fetch_sia_monthly.py / sia_full.py / sia_v2.py。
用法：python3 scripts/fetch_sia_monthly10y.py
"""
#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""合并两版 SIA 解析：销售取全句式版(覆盖全)，同比取按句版(绑定当前月、准确)，缺失同比用相邻年同月销售额计算。"""
import os,re,json,time,importlib.util
HERE=os.path.dirname(os.path.abspath(__file__))
def load(path,name):
    spec=importlib.util.spec_from_file_location(name,path)
    m=importlib.util.module_from_spec(spec); spec.loader.exec_module(m); return m
f=load(os.path.join(HERE,'fetch_sia_monthly.py'),'f')
broad=open(os.path.join(HERE,'sia_full.py'),encoding='utf-8').read()
v2=open(os.path.join(HERE,'sia_v2.py'),encoding='utf-8').read()
# dynamically define extract functions
import re as _re
ns={'re':_re,'MON':f.MON}
exec(broad.split('def main()')[0].replace("import urllib.request,re,json,time,os,importlib.util","").replace("spec=importlib.util.spec_from_file_location('f','semiconductor/scripts/fetch_sia_monthly.py')","").replace("f=importlib.util.module_from_spec(spec); spec.loader.exec_module(f)","").replace("UA=f.UA","").replace("MON=f.MON","").replace("def clean(t):\n    return f.clean(t)",""),ns)
extract_broad=ns['extract']
ns2={'re':_re,'MON':f.MON}
exec(v2.split('def main()')[0].replace("import urllib.request,re,json,time,importlib.util","").replace("spec=importlib.util.spec_from_file_location('f','semiconductor/scripts/fetch_sia_monthly.py')","").replace("f=importlib.util.module_from_spec(spec); spec.loader.exec_module(f)","").replace("MON=f.MON",""),ns2)
extract_v2=ns2['extract']

sitemap=f.get('https://www.semiconductors.org/post-sitemap.xml')
blocks=re.findall(r'<url>(.*?)</url>',sitemap,re.S)
urls=[lo.group(1) for bb in blocks if (lo:=re.search(r'<loc>([^<]+)</loc>',bb)) and 'sales' in lo.group(1).lower()]
sales={}; yoy={}; src={}
for i,u in enumerate(urls):
    t=f.clean(f.get(u) or '')
    if not t: continue
    for ym,v in extract_broad(t).items():
        if v['sales'] is not None and ym not in sales: sales[ym]=v['sales']; src[ym]=u
    for ym,v in extract_v2(t).items():
        if v['yoy'] is not None and ym not in yoy: yoy[ym]=v['yoy']
    if i%60==0: print('parsed',i,flush=True)
    time.sleep(0.04)
# site verified override 2025+
raw=open(os.path.join(HERE,'..','data','sector_data.js'),encoding='utf-8').read()
D=json.loads(re.search(r'window\.SECTOR_DATA\s*=\s*(\{.*\})\s*;?\s*$',raw,re.S).group(1))
g={t['id']:t for t in D['tabs']}['monthly']['blocks'][3]['charts']['global']
for x,s,y in zip(g['x'],g['series'][0]['data'],g['series'][1]['data']):
    sales[x]=round(s,2); yoy[x]=y; src[x]='sector_data.js'
# fill missing yoy from sales
for ym,s in sales.items():
    if ym not in yoy:
        yr,mo=int(ym[:4]),ym[5:]
        p=sales.get(f'{yr-1:04d}-{mo}')
        if p: yoy[ym]=round((s/p-1)*100,1)
# also fill missing sales in 10y from v2? broad already complete for 2016+
series={ym:{'sales':sales[ym],'yoy':yoy.get(ym),'src':src.get(ym,'')} for ym in sales}
ks=sorted(series)
win=[]; y,m=2016,11
for _ in range(120): win.append(f'{y:04d}-{m:02d}'); m+=1; (y:=y+1,m:=1) if m>12 else None
print('total months',len(ks),ks[0],'..',ks[-1])
print('10y missing sales',[k for k in win if k not in series or series[k]['sales'] is None])
print('10y missing yoy',[k for k in win if series[k]['yoy'] is None])
bad=[]
for k in win:
    v=series[k]; yr,mo=int(k[:4]),k[5:]; p=series.get(f'{yr-1:04d}-{mo}')
    if p and p['sales'] and v['yoy'] is not None:
        c=(v['sales']/p['sales']-1)*100
        if abs(c-v['yoy'])>3: bad.append((k,round(c,1),v['yoy']))
print('mismatch>3pp',len(bad),bad[:12])
json.dump({'meta':{'asof':ks[-1],'source':'SIA官方新闻稿(semiconductors.org) + 站点已核对值'},'series':{k:series[k] for k in ks}},
    open(os.path.join(HERE,'..','data','sia_monthly.json'),'w',encoding='utf-8'),ensure_ascii=False,separators=(',',':'))
print('written')
