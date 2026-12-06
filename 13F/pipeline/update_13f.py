#!/usr/bin/env python3
"""13F incremental updater:
1) detect new 13F filings per fund via SEC submissions;
2) parse + merge into holdings_raw;
3) extend quarter-end prices for the shifted 12-quarter window;
4) rebuild data.js (two-pass, analytics embedded);
5) write update_report.json for the front-end dialog.
Idempotent: exits with updated=[] when nothing new.
"""
import json,gzip,os,sys,datetime,concurrent.futures,subprocess,shutil
HERE=os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0,HERE)
import lib_sec,fetch_px
TOOL=os.path.abspath(HERE+'/..')            # 13F/
RAWGZ=HERE+'/holdings_raw.json.gz'
REPORT=TOOL+'/update_report.json'
NOW=datetime.datetime.now().strftime('%Y-%m-%d %H:%M')

def load_raw():
    return json.load(gzip.open(RAWGZ,'rt',encoding='utf-8'))

def save_raw(raw):
    tmp=HERE+'/holdings_raw.json'
    json.dump(raw,open(tmp,'w',encoding='utf-8'))
    with open(RAWGZ,'wb') as f:
        subprocess.run(['gzip','-6','-c',tmp],stdout=f,check=True)
    os.remove(tmp)

def canon_map():
    return json.load(gzip.open(HERE+'/cusip_map_named.json.gz','rt',encoding='utf-8'))

def main():
    raw=load_raw()
    s=open(TOOL+'/data.js',encoding='utf-8').read()
    D=json.loads(s[len('window.F13_DATA='):-1])
    cmap=canon_map()
    pre_quarters=sorted({q for _,f in raw.items() for q in f.get('quarters',{})})
    old_window=pre_quarters[-12:]
    print('funds in raw:',len(raw),'| quarters:',pre_quarters)

    # ---- 1) detect new filings per fund ----
    def detect(cik,fr):
        have=set(fr.get('quarters',{}))
        out={}
        for fl in lib_sec.pick_filings(int(cik)):
            if fl['quarter'] not in have:
                out[fl['quarter']]=fl
        return cik,out
    newq={}
    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as ex:
        futs={ex.submit(detect,cik,fr):cik for cik,fr in raw.items()}
        for i,fut in enumerate(concurrent.futures.as_completed(futs)):
            cik=futs[fut]
            try:
                _,nd=fut.result()
                for q,fl in nd.items(): newq.setdefault(cik,{})[q]=fl
            except Exception as e:
                print('detect ERR',cik,e,flush=True)
            if (i+1)%30==0: print('checked',i+1,'funds',flush=True)
    nfunds_new=sum(1 for v in newq.values() if v)
    print('funds with new filings:',nfunds_new,flush=True)
    if not newq:
        json.dump({'tool':'13F','generated_at':NOW,'updated':[]},open(REPORT,'w'),ensure_ascii=False,indent=1)
        print('NO-OP: no new filings');return

    # ---- 2) parse & merge ----
    def parse_one(cik,q,fl):
        rows=lib_sec.parse_filing(int(cik),fl)
        return cik,q,rows,fl['filed']
    updated=[]
    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as ex:
        futs=[]
        for cik,qs in newq.items():
            for q,fl in qs.items(): futs.append(ex.submit(parse_one,cik,q,fl))
        for fut in concurrent.futures.as_completed(futs):
            cik,q,rows,filed=fut.result()
            if rows:
                fr=raw[cik]
                fr['quarters'][q]=rows
                fr['date']=max(fr.get('date',''),filed)
                finfo=next((f for f in D['funds'] if str(f['cik'])==cik),{})
                updated.append({'id':finfo.get('id',''),'name':finfo.get('name',fr.get('name','')),
                                'cik':cik,'period':q,'qlabel':f'{q[:4]}Q{(int(q[5:7])-1)//3+1}',
                                'filingDate':filed})
    print('parsed quarters added:',len(updated),flush=True)
    updated.sort(key=lambda x:(x['period'],x['name']))

    # ---- 3) price alignment & fetch ----
    allq=sorted({q for _,f in raw.items() for q in f.get('quarters',{})})
    target=allq[-12:]
    needq=[q for q in target if q not in old_window]
    print('new quarters needing prices:',needq,flush=True)
    ext=json.load(open(HERE+'/prices_ext.json'))
    cand=set(json.load(open(HERE+'/cand_tickers.json')))
    # tickers introduced by new filings
    def canon(c):
        m=cmap.get(c) or {}
        return (m.get('t') or c).upper()
    newtick=set()
    for _,f in raw.items():
        for q in needq:
            for r in f.get('quarters',{}).get(q,[]):
                t=canon(r['c'])
                if re.match(r'^[A-Z.\-]{1,8}\$$',t) or (t.isalpha() and len(t)<=8):
                    if t not in ext: newtick.add(t)
    newtick={t for t in newtick if t and t not in ('CASH','CASHUSD')}
    cand|=newtick
    print('existing tickers',len(cand-newtick),'new tickers',len(newtick),flush=True)

    def fetch_ticker(t):
        need=[q for q in needq] if t not in newtick else target
        if not need:
            px,mcap=fetch_px.fetch_summary(t)
            entry=ext.get(t) or {'q':[None]*len(target),'px':None,'mcap':None,'pxDate':None}
            entry['px']=px or entry.get('px');entry['mcap']=mcap or entry.get('mcap')
            return t,entry
        if t in newtick:
            start=(datetime.date.fromisoformat(target[0])-datetime.timedelta(days=12)).isoformat()
        else:
            start=(datetime.date.fromisoformat(min(need))-datetime.timedelta(days=12)).isoformat()
        by=fetch_px.fetch_history(t,start)
        entry=ext.get(t) or {'q':[None]*len(target),'px':None,'mcap':None,'pxDate':None}
        # realign existing q array (was aligned to old_window)
        qarr=entry.get('q') or []
        aligned={}
        if len(qarr)==len(old_window):
            for i,q in enumerate(old_window): aligned[q]=qarr[i]
        for q in need:
            v=fetch_px.qclose(by,q)
            if v is not None: aligned[q]=v
        px,mcap=fetch_px.fetch_summary(t)
        newq_arr=[aligned.get(q) for q in target]
        if px is None:
            px=entry.get('px')
        out={'q':newq_arr,'px':px,'mcap':mcap or entry.get('mcap'),'pxDate':by and max(by).isoformat() or entry.get('pxDate')}
        return t,out

    ex2=concurrent.futures.ThreadPoolExecutor(max_workers=8)
    futs={ex2.submit(fetch_ticker,t):t for t in sorted(cand)}
    done=0
    for fut in concurrent.futures.as_completed(futs):
        t=futs[fut]
        try:
            tt,v=fut.result();ext[tt]=v
        except Exception as e:
            print('px ERR',t,e,flush=True)
        done+=1
        if done%100==0: print('prices',done,'/',len(cand),flush=True)
    ex2.shutdown()
    # drop tickers without any price info
    ext={t:v for t,v in ext.items() if any(x is not None for x in v.get('q',[]))}
    json.dump(ext,open(HERE+'/prices_ext.json','w'))
    json.dump(sorted(cand),open(HERE+'/cand_tickers.json','w'))
    # prices.json: 12-window slice for build_data
    json.dump({t:v['q'][-12:] for t,v in ext.items() if len(v.get('q',[]))==12},open(HERE+'/prices.json','w'))

    # ---- 4) two-pass build ----
    ap=HERE+'/analytics.json'
    apb=HERE+'/analytics.json.bak'
    if os.path.exists(ap): shutil.move(ap,apb)
    r=subprocess.run([sys.executable,HERE+'/build_data.py'],capture_output=True,text=True)
    print(r.stdout[-800:],r.stderr[-500:],flush=True)
    if r.returncode!=0: raise SystemExit('build pass1 failed')
    r=subprocess.run([sys.executable,HERE+'/compute_analytics.py'],capture_output=True,text=True)
    print(r.stdout[-800:],r.stderr[-500:],flush=True)
    if r.returncode!=0: raise SystemExit('analytics failed')
    r=subprocess.run([sys.executable,HERE+'/build_data.py'],capture_output=True,text=True)
    print(r.stdout[-800:],r.stderr[-500:],flush=True)
    if r.returncode!=0: raise SystemExit('build pass2 failed')
    if os.path.exists(apb): os.remove(apb)

    # ---- 5) report + state ----
    json.dump({'tool':'13F','generated_at':NOW,'updated':updated,
               'window':target},open(REPORT,'w'),ensure_ascii=False,indent=1)
    save_raw(raw)
    print('UPDATED',len(updated),'quarter entries; window',target)

import re
if __name__=='__main__':
    main()
