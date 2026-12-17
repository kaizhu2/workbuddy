"""Compute the two analytics blocks embedded into data.js:
1) buys20  - last quarter net share additions / shares outstanding, with price performance
2) funds20 - fund timing skill: composite of (A) next-quarter performance of
             quarter-end holdings and (B) return attributable to rebalancing.
"""
import json, os, gzip
BASE=os.path.dirname(os.path.abspath(__file__))
OUT=BASE+'/analytics.json'

raw=json.load(gzip.open(BASE+'/holdings_raw.json.gz','rt',encoding='utf-8'))
cmap=json.load(gzip.open(BASE+'/cusip_map_named.json.gz','rt',encoding='utf-8'))
ext=json.load(open(BASE+'/prices_ext.json'))
oldpx=json.load(open(BASE+'/prices.json'))
s=open(BASE+'/../data.js',encoding='utf-8').read()
meta=json.loads(s[len('window.F13_DATA='):-1])['meta']
QLAB=meta['quarters']                # display labels 2023Q4 ...
QDATE=meta['qdates']                 # ISO quarter ends == raw keys
N=len(QLAB); LAST=N-1

def canon(c):
    m=cmap.get(c) or {}
    t=(m.get('t') or c)
    return t.upper() if t else ''

# merge price sources
PRICE={}
for t,v in oldpx.items():
    PRICE[t]={'q':list(v)+[None]*(N-len(v)) if len(v)<N else list(v),'px':None,'mcap':None,'pxDate':None}
for t,v in ext.items():
    q=list(v.get('q') or [])
    if len(q)<N:q=q+[None]*(N-len(q))
    cur=PRICE.get(t,{'q':[None]*N,'px':None,'mcap':None,'pxDate':None})
    for i in range(N):
        if q[i] is not None:cur['q'][i]=q[i]
    cur['px']=v.get('px') or cur['px']
    cur['mcap']=v.get('mcap') or cur['mcap']
    cur['pxDate']=v.get('pxDate') or cur['pxDate']
    PRICE[t]=cur

def p(i,t):
    v=PRICE.get(t)
    return v['q'][i] if v and 0<=i<N else None

# price-consistency filter: exclude tickers whose 13F implied price differs
# sharply from the Nasdaq quarter-end close (sign of CUSIP mis-mapping).
sdata=json.loads(s[len('window.F13_DATA='):-1])
VALID=set()
for t,arr in sdata.get('stockQ',{}).items():
    sh,val=(arr[-1] if arr and arr[-1] else (0,0))
    pv=PRICE.get(t,{})
    px,cur,mcap=p(LAST,t),pv.get('px'),pv.get('mcap')
    if not (sh>0 and val>0 and px and cur and mcap):continue
    if not (0.85 <= val/sh/px <= 1.15):continue
    if sh > 0.6*mcap/cur:continue
    VALID.add(t)
print('valid tickers',len(VALID),'of',len(sdata.get('stockQ',{})))

def agg2(rows):
    """ticker -> [market value, shares]"""
    d={}
    for r in rows or []:
        t=canon(r['c'])
        if not t or t in ('CASH','CASHUSD'):continue
        if t not in d:d[t]=[0.0,0.0]
        d[t][0]+=(r.get('v') or 0)
        d[t][1]+=(r.get('s') or 0)
    return d

def rowsat(quarters,i):
    return quarters.get(QDATE[i])

# ---------- 1) fund timing accuracy — two-part composite ----------
# 时间衰减：近期季度权重更高，指数半衰期 HALF_LIFE 个季度。
HALF_LIFE=4.0
HOLD_W=0.5      # A) 持仓表现权重
TRADE_W=0.5     # B) 调仓收益权重
def tw(i):
    return 0.5 ** ((LAST-i)/HALF_LIFE)

NON_FUND_13F_PREFIXES = (
    'NVIDIA CORP', 'ALPHABET INC', 'MICROSOFT CORP', 'APPLE INC',
    'AMAZON COM INC', 'META PLATFORMS INC', 'INTEL CORP',
    'ARM HOLDINGS', 'QUALCOMM INC', 'SOFTBANK GROUP CORP',
)
funds=[]
for cik,f in raw.items():
    _fname = str(f.get('name', '')).upper().strip()
    if any(_fname.startswith(p) for p in NON_FUND_13F_PREFIXES):
        continue
    quarters=f.get('quarters',{})
    hn=ht=hd=0.0; gross=0.0; nq=0; perq=[]
    for i in range(1,N):
        cr=rowsat(quarters,i)
        if not cr:continue
        pr=rowsat(quarters,i-1)
        is_now=(i==LAST)               # 最新季度用「季末至今」验证
        cv=agg2(cr); pv=agg2(pr or [])
        w=tw(i)
        # --- A) 持仓表现：季度末持仓在下一验证期的市值加权收益 ---
        hv=0.0; hret=0.0
        for t,(val,sh) in cv.items():
            if t not in VALID or val<=0:continue
            p0=p(i,t)
            p1=PRICE.get(t,{}).get('px') if is_now else p(i+1,t)
            if p1 is None:p1=PRICE.get(t,{}).get('px')
            if not p0 or not p1 or p0<=0:continue
            hret+=val*(p1/p0-1); hv+=val
        if hv<=0:continue
        hold_q=hret/hv
        # --- B) 调仓收益：当季增减持股数×季末价，在下一验证期的加权收益 ---
        tn=td=0.0
        for t,(val,sh) in cv.items():
            if t not in VALID:continue
            dsh=sh-pv.get(t,[0,0])[1]
            if not dsh:continue
            p0=p(i,t)
            p1=PRICE.get(t,{}).get('px') if is_now else p(i+1,t)
            if p1 is None:p1=PRICE.get(t,{}).get('px')
            if not p0 or not p1 or p0<=0:continue
            dv=dsh*p0
            tn+=dv*(p1/p0-1); td+=abs(dv); gross+=abs(dv)
        if td<=0:continue
        trade_q=tn/td
        comp_q=HOLD_W*hold_q+TRADE_W*trade_q
        hn+=w*hold_q; ht+=w*trade_q; hd+=w; nq+=1
        perq.append({'q':(QLAB[LAST]+'至今' if is_now else QLAB[i+1]),
                     'w':round(w,3),'h':round(hold_q,2),'t':round(trade_q,2),
                     'c':round(comp_q,2),'now':is_now})
    # latest-quarter operation count
    avail=[i for i in range(N) if rowsat(quarters,i)]
    nops=0
    if len(avail)>=2:
        ps,cs=agg2(rowsat(quarters,avail[-2])),agg2(rowsat(quarters,avail[-1]))
        nops=sum(1 for t,(v,sh) in cs.items() if abs(sh-ps.get(t,[0,0])[1])>0)
    if nq>=4 and hd>0:
        holdRet=hn/hd; tradeRet=ht/hd
        comp=HOLD_W*holdRet+TRADE_W*tradeRet
        funds.append({'id':f['id'],'name':f['name'],'ret':comp,
                      'holdRet':holdRet,'tradeRet':tradeRet,'gross':gross,
                      'nq':nq,'nops':nops,'source':f.get('source',''),'perq':perq})
funds.sort(key=lambda x:-x['ret'])
funds20=funds[:20]
for i,x in enumerate(funds20,1):x['rank']=i

# ---------- 2) high-ratio accumulation / reduction stocks (ETFs excluded) ----------
ETF={t for t,o in sdata.get('tickers',{}).items() if o.get('etf')}
print('etf tickers excluded',len(ETF))
dshsum={};nfunds={}
for cik,f in raw.items():
    quarters=f.get('quarters',{})
    cr=rowsat(quarters,LAST)
    pr=rowsat(quarters,LAST-1)
    if not cr:continue
    cs,ps=agg2(cr),agg2(pr or [])
    for t,(val,sh) in cs.items():
        if t not in VALID or t in ETF:continue
        dsh=sh-ps.get(t,[0,0])[1]
        if not dsh:continue
        # 两季价格一致性：13F 申报隐含价(v/s)若与季末收盘价偏离过大，说明该季股数映射异常，剔除
        ok=True
        for i,vv,ss in ((LAST,val,sh),(LAST-1,ps.get(t,[0,0])[0],ps.get(t,[0,0])[1])):
            pq=p(i,t)
            if not pq or ss<=0:continue
            imp=(vv or 0)/ss
            if imp>0 and not (0.85<=imp/pq<=1.15):ok=False;break
        if not ok:continue
        px=p(LAST,t)
        if not px:continue
        dshsum[t]=dshsum.get(t,0)+dsh
        nfunds[t]=nfunds.get(t,0)+1

def ratio_rows(sign):
    rows=[]
    for t,dsh in dshsum.items():
        if sign*dsh<=0:continue
        pv=PRICE.get(t,{})
        px0,px1,cur,mcap=p(LAST-1,t),p(LAST,t),pv.get('px'),pv.get('mcap')
        if not px0 or not px1 or not cur or not mcap:continue
        shares_out=mcap/cur                     # 当前总股本（股）
        if shares_out<=0:continue
        rows.append({'t':t,'addShares':dsh,'buy':dsh*px1,'mcap':shares_out*px1,
                     'ratio':sign*dsh/shares_out*100,   # 正数：占比幅度
                     'perfQ':(px1/px0-1)*100,'perfSince':(cur/px1-1)*100,
                     'n':nfunds.get(t,0)})
    rows.sort(key=lambda x:-x['ratio'])
    rows=rows[:20]
    for i,x in enumerate(rows,1):x['rank']=i
    return rows
buys20=ratio_rows(1)
sells20=ratio_rows(-1)

pdates=[v['pxDate'] for v in PRICE.values() if v.get('pxDate')]
out={'generated_at':meta['generated_at'],'priceDate':max(pdates) if pdates else '',
     'lastQ':QLAB[LAST],'funds20':funds20,'buys20':buys20,'sells20':sells20,
     'halfLife':HALF_LIFE,'holdW':HOLD_W,'tradeW':TRADE_W,
     'nEligible':len(funds)}
json.dump(out,open(OUT,'w'),ensure_ascii=False,indent=1)
print('eligible funds',len(funds),'funds20',len(funds20),'buys20',len(buys20),'sells20',len(sells20),'priceDate',out['priceDate'])
print('top funds',[(x['name'],round(x['ret']*100,2),round(x['holdRet']*100,1),round(x['tradeRet']*100,1)) for x in funds20[:8]])
print('top buys',[(x['t'],round(x['addShares']/10000,1),round(x['ratio'],3),round(x['perfQ'],1)) for x in buys20[:8]])
print('top sells',[(x['t'],round(x['addShares']/10000,1),round(x['ratio'],3),round(x['perfQ'],1)) for x in sells20[:8]])
