"""SEC EDGAR fetch library (shared by fetch & update)."""
import urllib.parse,json,os,time,re,gzip,urllib.request,concurrent.futures,threading
try:
    from bs4 import BeautifulSoup
except ImportError:
    BeautifulSoup=None
BASE=os.path.dirname(os.path.abspath(__file__))
CACHE=BASE+'/cache/filings'; os.makedirs(CACHE,exist_ok=True)
UA={'User-Agent':'Research Desk research@workbuddy.cn','Accept-Encoding':'gzip, deflate'}
QUARTERS=[]
for y in range(2023,2028):
    for q,md in [(1,'03-31'),(2,'06-30'),(3,'09-30'),(4,'12-31')]:
        QUARTERS.append(f'{y}-{md}')
QUARTERS=[q for q in QUARTERS if '2023-03-31'<=q<='2027-12-31']
lock=threading.Lock()

def get(url, cache=None, tries=3):
    if cache and os.path.exists(cache):
        try: return open(cache,encoding='utf-8').read()
        except: pass
    for i in range(tries):
        try:
            req=urllib.request.Request(url,headers=UA)
            with urllib.request.urlopen(req,timeout=30) as r:
                data=r.read()
                if r.headers.get('Content-Encoding')=='gzip': data=gzip.decompress(data)
                s=data.decode('utf-8','replace')
                if cache:
                    with lock:
                        tmp=cache+'.tmp'
                        open(tmp,'w',encoding='utf-8').write(s)
                        os.replace(tmp,cache)
                return s
        except Exception:
            if i==tries-1: return None
            time.sleep(1.0*(i+1))

def latest_filing(cik):
    """Newest 13F filing: (period, filingDate, accession) or None."""
    s=get(f'https://data.sec.gov/submissions/CIK{int(cik):010d}.json')
    if not s: return None
    try: d=json.loads(s)
    except: return None
    r=d.get('filings',{}).get('recent',{})
    best=None
    forms=r.get('form',[]); dates=r.get('filingDate',[]); reps=r.get('reportDate',[]); accs=r.get('accessionNumber',[])
    for i,f in enumerate(forms):
        if f in ('13F-HR','13F-HR/A') and i<len(reps) and reps[i] in QUARTERS:
            rank=(reps[i],dates[i])
            if best is None or rank>best[0]:
                best=(rank,reps[i],dates[i],accs[i])
    if not best: return None
    return {'quarter':best[1],'filed':best[2],'acc':best[3]}

def pick_filings(cik):
    s=get(f'https://data.sec.gov/submissions/CIK{int(cik):010d}.json',f'{CACHE}/sub_{cik}.json')
    if not s: return []
    try: d=json.loads(s)
    except: return []
    r=d.get('filings',{}).get('recent',{})
    out={}
    forms=r.get('form',[]); dates=r.get('filingDate',[]); reps=r.get('reportDate',[]); accs=r.get('accessionNumber',[])
    for i,f in enumerate(forms):
        if f in ('13F-HR','13F-HR/A') and i<len(reps) and reps[i] in QUARTERS:
            q=reps[i]
            rank=(dates[i], 0 if f=='13F-HR' else 1)
            if q not in out or rank>out[q][0]:
                out[q]=(rank,accs[i],f,dates[i])
    res=[]
    for q in QUARTERS:
        if q in out:
            _,acc,f,fd=out[q]
            res.append({'quarter':q,'acc':acc,'form':f,'filed':fd})
    return res

def parse_filing(cik,fl):
    if BeautifulSoup is None: return []
    acc=fl['acc'].replace('-','')
    url=f'https://www.sec.gov/Archives/edgar/data/{int(cik)}/{acc}/index.json'
    s=get(url,f'{CACHE}/idx_{int(cik)}_{acc}.json')
    if not s: return []
    try: items=json.loads(s)['directory']['item']
    except: return []
    xmls=[it['name'] for it in items if it['name'].lower().endswith('.xml') and 'primary' not in it['name'].lower()]
    if not xmls: return []
    xmls.sort(key=lambda n: int(next((it.get('size') or 0 for it in items if it['name']==n),0)),reverse=True)
    for fn in xmls[:2]:
        u=f'https://www.sec.gov/Archives/edgar/data/{int(cik)}/{acc}/{urllib.parse.quote(fn)}'
        x=get(u,f'{CACHE}/xml_{int(cik)}_{acc}_{fn}')
        if not x: continue
        try:
            soup=BeautifulSoup(x,'xml')
            rows=soup.find_all('infoTable')
            if not rows: rows=soup.find_all(re.compile('infoTable$'))
            if not rows: continue
            out=[]
            for r in rows:
                def tx(tag):
                    e=r.find(tag)
                    return e.get_text(strip=True) if e else ''
                cusip=tx('cusip')[:9]
                issuer=tx('nameOfIssuer')
                val=tx('value').replace(',','')
                sh=tx('shrsOrPrnAmt')
                m=re.match(r'([\d,\.]+)\s*(SH|PRN)?',sh)
                shares=m.group(1).replace(',','') if m else sh
                try: value=int(float(val))
                except: value=0
                try: shares=float(shares)
                except: shares=0
                if cusip and (value>0 or shares>0):
                    out.append({'c':cusip,'n':issuer,'t':tx('titleOfClass'),'v':value,'s':shares,'pc':tx('putCall')})
            if out: return out
        except Exception:
            continue
    return []
