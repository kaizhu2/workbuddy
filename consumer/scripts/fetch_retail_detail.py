# -*- coding: utf-8 -*-
"""抓取统计局月度社零发布页，提取各分项当月值+同比，构建近三年序列。稳健版。"""
import requests, re, json, time
from bs4 import BeautifulSoup
from concurrent.futures import ThreadPoolExecutor, as_completed
from urllib.parse import urljoin

HEAD={'User-Agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'}

def get_with_retry(url, tries=3):
    for t in range(tries):
        try:
            r=requests.get(url,timeout=18,headers=HEAD)
            if r.status_code==200:
                r.encoding='utf-8'; return r.text
        except Exception:
            pass
        time.sleep(0.6*(t+1))
    return None

def collect_links():
    links={}
    # 顺序遍历分页0..45，低并发
    urls=['https://www.stats.gov.cn/sj/zxfb/']+[f'https://www.stats.gov.cn/sj/zxfb/index_{i}.html' for i in range(1,46)]
    def get(url):
        html=get_with_retry(url)
        if not html: return []
        soup=BeautifulSoup(html,'html.parser')
        found=[]
        for a in soup.find_all('a'):
            t=a.get_text(strip=True); h=a.get('href')
            if '社会消费品零售总额' in t and h:
                found.append(urljoin(url,h))
        return found
    with ThreadPoolExecutor(max_workers=2) as ex:
        for fu in as_completed([ex.submit(get,u) for u in urls]):
            for h in fu.result():
                m=re.search(r'/(\d{4})(\d{2})/t\d+_',h)  # URL 路径年月
                if m:
                    y,mo=int(m.group(1)),int(m.group(2))
                    # 只保留2024年至今
                    if y>=2024: links[(y,mo)]=h
    return links

def parse_page(url):
    html=get_with_retry(url)
    if not html: return None
    soup=BeautifulSoup(html,'html.parser')
    for table in soup.find_all('table'):
        txt=table.get_text()
        if '粮油' in txt and '社会消费品零售总额' in txt:
            rows=[]
            for tr in table.find_all('tr'):
                cells=[c.get_text(strip=True) for c in tr.find_all(['td','th'])]
                if len(cells)>=5: rows.append(cells)
            return rows
    return None

if __name__=='__main__':
    print('collecting links...',flush=True)
    links=collect_links()
    print('found months:',len(links),sorted(links)[:3],'...',sorted(links)[-3:],flush=True)
    out={}
    keys=sorted(links.keys())
    with ThreadPoolExecutor(max_workers=3) as ex:
        futs={ex.submit(parse_page,links[k]):k for k in keys}
        for fu in as_completed(futs):
            k=futs[fu]
            try:
                rows=fu.result()
                if rows: out[f'{k[0]}-{k[1]:02d}']=rows
            except: pass
    json.dump({'links':{f'{k[0]}-{k[1]:02d}':v for k,v in links.items()},'tables':out},
              open('consumer_build/retail_detail.json','w'),ensure_ascii=False,indent=1)
    print('parsed tables:',len(out),'months:',sorted(out),flush=True)
