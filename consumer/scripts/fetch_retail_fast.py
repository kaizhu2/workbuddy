# -*- coding: utf-8 -*-
"""串行抓取已知URL的社零发布页表格（低并发避免限流）。"""
import requests, json, time
from bs4 import BeautifulSoup
HEAD={'User-Agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120'}

d=json.load(open('consumer_build/retail_detail.json'))
links=d['links']
tables=dict(d['tables'])

def parse(url):
    for t in range(3):
        try:
            r=requests.get(url,timeout=20,headers=HEAD)
            if r.status_code==200:
                r.encoding='utf-8'
                soup=BeautifulSoup(r.text,'html.parser')
                for table in soup.find_all('table'):
                    if '粮油' in table.get_text() and '社会消费品零售总额' in table.get_text():
                        rows=[]
                        for tr in table.find_all('tr'):
                            cells=[c.get_text(strip=True) for c in tr.find_all(['td','th'])]
                            if len(cells)>=5: rows.append(cells)
                        return rows
                return None
        except Exception as e:
            pass
        time.sleep(1)
    return None

for m,u in sorted(links.items()):
    if m in tables and tables[m]: continue
    print('fetch',m,flush=True)
    rows=parse(u)
    if rows:
        tables[m]=rows
        print('  OK rows',len(rows),flush=True)
    else:
        print('  FAIL',flush=True)
    time.sleep(0.4)

json.dump({'links':links,'tables':tables},open('consumer_build/retail_detail.json','w'),ensure_ascii=False,indent=1)
print('DONE tables',len(tables),sorted(tables),flush=True)
