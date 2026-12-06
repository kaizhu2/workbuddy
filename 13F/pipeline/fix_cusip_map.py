#!/usr/bin/env python3
"""Re-verify existing CUSIP->ticker mappings against authoritative name sources.
Match rule: significant-token sequence equality with abbreviation tolerance
(prefix >=4 chars or common abbrev pairs). Only override when exactly ONE
candidate ticker matches and it differs from the current mapping.
"""
import json,gzip,os,sys,datetime,re,subprocess
HERE=os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0,HERE)
import fetch_px

STOP={'COMMON','STOCK','ORDINARY','SHARES','SHS','ADS','ADR','SPONSORED','UNSPONSORED','CLASS','NEW','DEL','INC','INCORPORATED','CORP','CORPORATION','CO','LTD','LIMITED','LLC','PLC','ETF','TR','TRUST','COM','ETC','REG','REGISTERED','THE','A','B','C'}
ABBREV={'HLDGS':'HOLDINGS','INTL':'INTERNATIONAL','TECHN':'TECHNOLOGIES','TECH':'TECHNOLOGY','MFG':'MANUFACTURING','COMM':'COMMUNICATIONS','ENTR':'ENTERPRISES','FINL':'FINANCIAL','PHARM':'PHARMACEUTICALS','INDUS':'INDUSTRIES','MGMT':'MANAGEMENT','SYS':'SYSTEMS','SEMICONDUCTOR':'SEMICONDUCTORS','GRDN':'GARDEN','MMT':'MATERIALS'}

def norm(s):
    if not s:return ''
    s=re.sub(r'[^A-Za-z0-9 ]+',' ',s.upper())
    toks=[t for t in re.sub(r'\s+',' ',s).strip().split(' ') if t and t not in STOP]
    return toks

def toks_match(a,b):
    if a==b:return True
    if len(a)>=4 and len(b)>=4 and (b.startswith(a) or a.startswith(b)):return True
    return ABBREV.get(a)==b or ABBREV.get(b)==a

def names_match(ta,tb):
    if not ta or not tb or len(ta)!=len(tb):return False
    return all(toks_match(x,y) for x,y in zip(ta,tb))

def load_sec():
    p=HERE+'/sec_company_tickers.json'
    return json.load(open(p))

def main():
    sec=load_sec()
    sc=json.load(open(HERE+'/nasdaq_screener.json'))['data']['rows']
    # index: (token-count, first-token) -> list of (tokens, ticker); plus abbreviation heads
    def add_idx(idx,entries):
        for t,tk in entries:
            if not t:continue
            head=t[0]
            for h in {head, ABBREV.get(head,head), *[k for k,v in ABBREV.items() if v==head][:1]}:
                if h:idx.setdefault((len(t),h),[]).append((t,tk))
    sec_idx={}
    add_idx(sec_idx,[(norm(r['title']),r['t']) for r in sec])
    nas_idx={}
    add_idx(nas_idx,[(norm(r.get('name') or ''),r['symbol'].upper()) for r in sc if r.get('symbol')])

    cmap=json.load(gzip.open(HERE+'/cusip_map_named.json.gz','rt',encoding='utf-8'))
    raw=json.load(gzip.open(HERE+'/holdings_raw.json.gz','rt',encoding='utf-8'))
    names={}
    for _,f in raw.items():
        for q,rows in f.get('quarters',{}).items():
            for r in rows:
                c=r['c']
                if r.get('n'):
                    n=norm(r['n'])
                    if n:names.setdefault(c,[]).append(n)

    def candidates(nms):
        cands=set()
        for nm in nms:
            if not nm:continue
            for idx in (sec_idx,nas_idx):
                for head in (nm[0],):
                    for t,tk in idx.get((len(nm),head),[]):
                        if names_match(nm,t):cands.add(tk)
        return cands

    def valid_t(t):
        return bool(t) and re.match(r'^[A-Z][A-Z.\-]{0,7}$',str(t)) and t not in ('CASH','CASHUSD')

    def nms_lookup(names,c):
        return ' / '.join(sorted({' '.join(x) for x in names[c]}))[:60]

    overrides={}; fills={}
    # index current ticker -> its listed name, to guard against overriding good mappings
    tick_name={}
    for r in sc:
        if r.get('symbol'):tick_name[r['symbol'].upper()]=norm(r.get('name') or '')
    for r in sec:tick_name.setdefault(r['t'],norm(r['title']))
    for c,nms in names.items():
        cur=(cmap.get(c) or {}).get('t')
        cands={x for x in candidates(nms) if valid_t(x)}
        if not cands:continue
        if len(cands)==1:
            t=next(iter(cands))
            if valid_t(cur):
                if t!=cur:
                    cn=tick_name.get(cur)
                    if cn and any(names_match(nm,cn) for nm in nms):
                        continue  # old ticker's own name matches issuer -> keep it
                    overrides[c]=(cur,t)
            else:
                fills[c]=t

    print('overrides (wrong mapping fixed):',len(overrides))
    for c,(o,n) in list(sorted(overrides.items()))[:40]:
        print('  ',c,':',o,'->',n,'|',nms_lookup(names,c))
    print('fills (unmapped filled):',len(fills))
    for c,t in list(sorted(fills.items()))[:20]:
        print('  ',c,'->',t,'|',nms_lookup(names,c))

    allch={c:o[1] for c,o in overrides.items()}
    allch.update(fills)
    if allch and os.environ.get('WRITE')!='1':
        print('PREVIEW ONLY (set WRITE=1 to apply)');return
    if allch:
        for c,t in allch.items():
            cmap[c]={'t':t,'name':' '.join(sorted(names[c])[0]),'sec':''}
        with open(HERE+'/cusip_map_named.json.gz','wb') as f:
            subprocess.run(['gzip','-6','-c'],input=json.dumps(cmap,ensure_ascii=False).encode('utf-8'),stdout=f,check=True)
        print('cmap saved')
    if os.environ.get('WRITE')!='1':
        print('PREVIEW ONLY (set WRITE=1 to apply)');return

    ext=json.load(open(HERE+'/prices_ext.json'))
    allq=sorted({q for _,f in raw.items() for q in f.get('quarters',{})})
    target=allq[-12:]
    # backfill prices for EVERY valid ticker referenced by holdings but missing in ext
    val={}
    for _,f in raw.items():
        for r in f.get('quarters',{}).get(target[-1],[]):
            t=(cmap.get(r['c']) or {}).get('t')
            if valid_t(t):val[t]=val.get(t,0)+(r.get('v') or 0)
    ref=set(val)
    fixed_set=set(allch.values())
    prio=sorted(t for t in ref if t not in ext and t in fixed_set)
    rest=sorted((t for t in ref if t not in ext and t not in fixed_set),key=lambda t:-val.get(t,0))
    need=prio+rest
    print('tickers needing prices:',len(need),'(priority fixed:',len(prio),')')
    done=0
    def fetch_one(t):
        start=(datetime.date.fromisoformat(target[0])-datetime.timedelta(days=14)).isoformat()
        by=fetch_px.fetch_history(t,start)
        px,mcap=fetch_px.fetch_summary(t)
        qarr=[fetch_px.qclose(by,q) for q in target]
        if all(v is None for v in qarr) and px is None:return t,None
        return t,{'q':qarr,'px':px,'mcap':mcap,'pxDate':max(by).isoformat() if by else None}
    import concurrent.futures as cf
    with cf.ThreadPoolExecutor(max_workers=8) as exx:
        for tt,entry in exx.map(fetch_one,need):
            done+=1
            if entry is not None:ext[tt]=entry
            if done%100==0:
                print('  priced',done,'/',len(need),flush=True)
                json.dump(ext,open(HERE+'/prices_ext.json','w'))
                json.dump({t:v['q'][-12:] for t,v in ext.items() if len(v.get('q',[]))==12},open(HERE+'/prices.json','w'))
    print('  done',done,'tickers')
    ext={t:v for t,v in ext.items() if any(x is not None for x in v.get('q',[]))}
    json.dump(ext,open(HERE+'/prices_ext.json','w'))
    json.dump({t:v['q'][-12:] for t,v in ext.items() if len(v.get('q',[]))==12},open(HERE+'/prices.json','w'))
    print('prices saved, total tickers:',len(ext))

if __name__=='__main__':
    main()
