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

def _rows(d):
    return (((d or {}).get('data') or {}).get('tradesTable') or {}).get('rows') or []

def fetch_history(t,start,end=None):
    """-> {date: close} from Nasdaq historical API. 自动在 stocks/etf 间回退。"""
    end=end or datetime.date.today().isoformat()
    by={}
    for ac in ('stocks','etf'):
        d=get(f'https://api.nasdaq.com/api/quote/{t}/historical?assetclass={ac}&fromdate={start}&todate={end}&limit=1600')
        for r in _rows(d):
            try:
                dt=datetime.datetime.strptime(r['date'],'%m/%d/%Y').date()
                px=num(r['close'])
                if px is not None:by[dt]=px
            except Exception:pass
        if by:break
    return by

def fetch_summary(t):
    """-> (latest close, mcap) or (None,None). 自动在 stocks/etf 间回退。"""
    for ac in ('stocks','etf'):
        d=get(f'https://api.nasdaq.com/api/quote/{t}/summary?assetclass={ac}')
        if d and d.get('data') and d['data'].get('summaryData'):
            sd=d['data']['summaryData']
            px=num(sd.get('PreviousClose',{}).get('value'))
            mc=num(sd.get('MarketCap',{}).get('value'))
            if px is not None or mc is not None:
                return px,mc
    return None,None

def qclose(by,qe):
    """last close on or before quarter-end date qe (ISO str)."""
    qe=datetime.date.fromisoformat(qe)
    cands=[(dt,v) for dt,v in by.items() if dt<=qe]
    return round(max(cands)[1],2) if cands else None
