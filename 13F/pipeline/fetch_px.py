"""Nasdaq price/market-cap fetch library (quarter-end history + latest snapshot)."""
import json,os,time,datetime,subprocess
BASE=os.path.dirname(os.path.abspath(__file__))
UA=['-A','Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/121.0 Safari/537.36',
    '-H','Accept: application/json','-H','Origin: https://www.nasdaq.com','-H','Referer: https://www.nasdaq.com/']

def get(url,tries=3):
    for i in range(tries):
        try:
            r=subprocess.run(['curl','-s','--max-time','25']+UA+[url],capture_output=True,timeout=30)
            if r.stdout:
                txt=r.stdout.decode('utf-8','replace')
                if txt.strip().startswith('{'):
                    return json.loads(txt)
        except Exception:
            pass
        time.sleep(0.6*(i+1))
    return None

def num(x):
    if x is None:return None
    try:return float(str(x).replace('$','').replace(',','').strip())
    except Exception:return None

def fetch_history(t,start,end=None):
    """-> {date: close} from Nasdaq historical API."""
    end=end or datetime.date.today().isoformat()
    d=get(f'https://api.nasdaq.com/api/quote/{t}/historical?assetclass=stocks&fromdate={start}&todate={end}&limit=1600')
    by={}
    if d and d.get('data') and d['data'].get('tradesTable') and d['data']['tradesTable'].get('rows'):
        for r in d['data']['tradesTable']['rows']:
            try:
                dt=datetime.datetime.strptime(r['date'],'%m/%d/%Y').date()
                px=num(r['close'])
                if px is not None:by[dt]=px
            except Exception:pass
    return by

def fetch_summary(t):
    """-> (latest close, mcap) or (None,None)."""
    d=get(f'https://api.nasdaq.com/api/quote/{t}/summary?assetclass=stocks')
    if d and d.get('data') and d['data'].get('summaryData'):
        sd=d['data']['summaryData']
        return num(sd.get('PreviousClose',{}).get('value')),num(sd.get('MarketCap',{}).get('value'))
    return None,None

def qclose(by,qe):
    """last close on or before quarter-end date qe (ISO str)."""
    qe=datetime.date.fromisoformat(qe)
    cands=[(dt,v) for dt,v in by.items() if dt<=qe]
    return round(max(cands)[1],2) if cands else None
