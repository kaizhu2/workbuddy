#!/usr/bin/env python3
"""Fix share-class CUSIP mappings (BRK-A/BRK-B, GOOG/GOOGL, ...) via OpenFIGI.

Targets: multi-cusip families with explicit class tokens + dash-format mappings.
OpenFIGI /v3/mapping gives authoritative per-CUSIP tickers ('BRK/B' -> 'BRK.B').
Then backfills missing prices (priority: newly changed tickers, then by value).
"""
import json,gzip,os,sys,datetime,re,subprocess,time
import urllib.request
import concurrent.futures as cf
HERE=os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0,HERE)
import fetch_px

TARGETS=HERE+'/classfix_targets.json'

def norm_tick(t):
    t=(t or '').upper().strip()
    t=t.replace('/','.')
    return t if re.match(r'^[A-Z]{1,5}(\.[A-Z0-9]{1,4})?$',t) else None

def openfigi_batch(cusips):
    out={}
    for i in range(0,len(cusips),10):
        chunk=cusips[i:i+10]
        body=json.dumps([{'idType':'ID_CUSIP','idValue':c} for c in chunk])
        r=subprocess.run(['curl','-s','--max-time','30','-X','POST',
                          'https://api.openfigi.com/v3/mapping',
                          '-H','Content-Type: application/json',
                          '--data-binary',body],capture_output=True,timeout=40)
        try:
            res=json.loads(r.stdout.decode())
        except Exception:
            raise SystemExit('openfigi parse error: '+repr(r.stdout[:200]))
        for c,item in zip(chunk,res):
            d=item.get('data') or []
            best=None
            for e in d:
                if e.get('marketSector')!='Equity':continue
                if best is None or (e.get('exchCode')=='US' and best.get('exchCode')!='US'):best=e
            t=norm_tick((best or {}).get('securityDescription') or (best or {}).get('ticker'))
            nm=(best or {}).get('name')
            if t:out[c]=(t,nm)
        print(f'  batch {i//10+1}: +{len(out)} resolved',flush=True)
        if i+10<len(cusips):time.sleep(12)
    return out

def main():
    targets=json.load(open(TARGETS))
    print('targets:',len(targets))
    res=openfigi_batch(targets)
    print('resolved:',len(res))
    cmap=json.load(gzip.open(HERE+'/cusip_map_named.json.gz','rt',encoding='utf-8'))
    raw=json.load(gzip.open(HERE+'/holdings_raw.json.gz','rt',encoding='utf-8'))
    names={}
    for _,f in raw.items():
        for q,rows in f.get('quarters',{}).items():
            for r in rows:
                if r.get('n'):names.setdefault(r['c'],set()).add((r.get('n') or '').upper())
    changes={}
    for c in targets:
        if c not in cmap or c not in res:continue
        t,nm=res[c]
        cur=cmap[c].get('t')
        if t!=cur:
            changes[c]=(cur,t,nm)
    print('changes:',len(changes))
    for c,(o,n,nm) in sorted(changes.items()):
        print('  ',c,':',o,'->',n,'|',str(nm)[:45])
    if os.environ.get('WRITE')!='1':
        print('PREVIEW ONLY');return
    for c,(o,n,nm) in changes.items():
        cmap[c]={'t':n,'name':nm or sorted(names.get(c,['?']))[0],'sec':''}
    # unify any leftover dash tickers to dot (price API format)
    for c,v in cmap.items():
        t=v.get('t')
        if isinstance(t,str) and '-' in t:
            v['t']=t.replace('-','.')
    with open(HERE+'/cusip_map_named.json.gz','wb') as f:
        subprocess.run(['gzip','-6','-c'],input=json.dumps(cmap,ensure_ascii=False).encode('utf-8'),stdout=f,check=True)
    print('cmap saved')

    # backfill prices for referenced tickers missing in ext
    ext=json.load(open(HERE+'/prices_ext.json'))
    allq=sorted({q for _,f in raw.items() for q in f.get('quarters',{})})
    target=allq[-12:]
    val={}
    for _,f in raw.items():
        for r in f.get('quarters',{}).get(target[-1],[]):
            t=(cmap.get(r['c']) or {}).get('t')
            if isinstance(t,str) and re.match(r'^[A-Z]{1,5}(\.[A-Z0-9]{1,4})?$',t) and t not in ('CASH','CASHUSD'):
                val[t]=val.get(t,0)+(r.get('v') or 0)
    fixed_set={n for _,n,_ in changes.values()}|{t.replace('-','.') for _,o,_ in changes.values()}
    prio=sorted(t for t in val if t not in ext and t in fixed_set)
    rest=sorted((t for t in val if t not in ext and t not in fixed_set),key=lambda t:-val[t])
    need=prio+rest
    print('tickers needing prices:',len(need),'(priority:',len(prio),')')
    def fetch_one(t):
        start=(datetime.date.fromisoformat(target[0])-datetime.timedelta(days=14)).isoformat()
        by=fetch_px.fetch_history(t,start)
        px,mcap=fetch_px.fetch_summary(t)
        qarr=[fetch_px.qclose(by,q) for q in target]
        if all(v is None for v in qarr) and px is None:return t,None
        return t,{'q':qarr,'px':px,'mcap':mcap,'pxDate':max(by).isoformat() if by else None}
    done=0
    with cf.ThreadPoolExecutor(max_workers=8) as exx:
        for tt,entry in exx.map(fetch_one,need):
            done+=1
            if entry is not None:ext[tt]=entry
            if done%100==0:
                print('  priced',done,'/',len(need),flush=True)
                json.dump(ext,open(HERE+'/prices_ext.json','w'))
                json.dump({t:v['q'][-12:] for t,v in ext.items() if len(v.get('q',[]))==12},open(HERE+'/prices.json','w'))
    json.dump(ext,open(HERE+'/prices_ext.json','w'))
    json.dump({t:v['q'][-12:] for t,v in ext.items() if len(v.get('q',[]))==12},open(HERE+'/prices.json','w'))
    print('done, ext tickers:',len(ext))

if __name__=='__main__':
    main()
