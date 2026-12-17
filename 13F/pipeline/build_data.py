import json,os,datetime,gzip,re,sys
BASE=os.path.dirname(os.path.abspath(__file__))
OUT=BASE+'/../data.js'
UA={'User-Agent':'Research Desk research@workbuddy.cn','Accept':'application/json'}

def get(url,tries=3):
    import gzip
    for i in range(tries):
        try:
            req=urllib.request.Request(url,headers=dict(UA,**{'Accept-Encoding':'gzip, deflate'}))
            with urllib.request.urlopen(req,timeout=30) as r:
                data=r.read()
                if r.headers.get('Content-Encoding')=='gzip':data=gzip.decompress(data)
                return data.decode('utf-8','replace')
        except Exception:
            if i==tries-1:return None
            import time;time.sleep(1+i)
    return None

raw=json.load(gzip.open(BASE+'/holdings_raw.json.gz','rt',encoding='utf-8'))
cmap=json.load(gzip.open(BASE+'/cusip_map_named.json.gz','rt',encoding='utf-8'))
ns=json.load(open(BASE+'/nasdaq_screener.json'))
nasdaq={}
for r in ns.get('data',{}).get('rows',[]):
    sym=r.get('symbol','')
    if sym: nasdaq[sym]={'name':r.get('name',''),'sector':r.get('sector',''),'country':r.get('country','')}
GICS={'Technology':'Information Technology','Finance':'Financials','Telecommunications':'Communication Services',
 'Basic Materials':'Materials','Consumer Cyclical':'Consumer Discretionary','Consumer Defensive':'Consumer Staples',
 'Healthcare':'Health Care','Health Care':'Health Care','Industrials':'Industrials','Energy':'Energy',
 'Utilities':'Utilities','Real Estate':'Real Estate','Miscellaneous':'其他'}
for k in nasdaq:
    if nasdaq[k].get('sector') in GICS: nasdaq[k]['sector']=GICS[nasdaq[k]['sector']]
sp={}
try:
    from bs4 import BeautifulSoup
    soup=BeautifulSoup(open(BASE+'/sp500.html',encoding='utf-8',errors='replace').read(),'html.parser')
    t=soup.find('table',{'id':'constituents'})
    for row in t.find_all('tr')[1:]:
        c=[x.get_text(strip=True) for x in row.find_all('td')]
        if len(c)>2: sp[c[0]]={'name':c[1],'sector':c[2]}
except: pass

QUARTS=[q for q in sorted({q for f in raw.values() for q in f.get('quarters',{})})]
QUARTS=QUARTS[-12:]
QLAB=[f'{q[:4]}Q{(int(q[5:7])-1)//3+1}' for q in QUARTS]
QDATE=[]
for q in QUARTS:
    y=int(q[:4]);m=int(q[5:7]);
    QDATE.append(f'{q[:4]}-{m:02d}-'+{3:'31',6:'30',9:'30',12:'31'}[m])

for k in sp:
    if sp.get(k,{}).get('sector') in GICS: sp[k]['sector']=GICS[sp[k]['sector']]

CN_KEY=['CHINA','CHINESE','SINO','BABA','ALIBABA','TENCENT','JD.COM','BAIDU','NIO','LI AUTO','XPENG','PDD','BILIBILI',
 'NETEASE','YUM CHINA','NEW ORIENTAL','TAL EDUCATION','BEIGENE','ZAI LAB','FUTU','TIGER BROKERS','LUCKIN','MINISO',
 'KEY HUA','CANDO','QIYI','WEIBO','SOHU','51JOB','ZTO','YTO','SHIPPING CHINA','SINA','GRACELL','LEGEND BIOTECH',
 'HONG KONG','HK ','AAC TECH','Lenovo','CHOW TAI','ANTA','LI NING','XIAOMI','MEITUAN','KUAISHOU','JIANGSU','SHANGHAI',
 'BEIJING','SHENZHEN','GUANGZHOU','CHINA MOBILE','CHINA UNICOM','PETROCHINA','SINOPEC','ICBC','BANK OF CHINA','PING AN']
CN_NAMES={'BABA':'中概','BABAF':'中概','PDD':'中概','JD':'中概','BIDU':'中概','NIO':'中概','LI':'中概','XPEV':'中概',
 'BILI':'中概','NTES':'中概','YUMC':'中概','EDU':'中概','TAL':'中概','ONC':'中概','BGNE':'中概','ZLAB':'中概',
 'FUTU':'中概','TIGR':'中概','LKNCY':'中概','MNSO':'中概','IQ':'中概','WB':'中概','ZTO':'中概','SINA':'中概',
 'MCHI':'中概ETF','ASHR':'中概ETF','FXI':'中概ETF','KWEB':'中概ETF','CQQQ':'中概ETF','YINN':'中概ETF','YANG':'中概ETF',
 'GXC':'中概ETF','CHIQ':'中概ETF','CNXT':'中概ETF','ECNS':'中概ETF','PGJ':'中概ETF','CNYA':'中概ETF','MCHI':'中概ETF'}
A_SHARE={'600519':'A股','000858':'A股','601318':'A股','600036':'A股','000333':'A股','600887':'A股'}
HK_NAMES=['TENCENT','XIAOMI','MEITUAN','HANGSENG','AIA','HSBC','CK HUTCHISON','LI & FUNG','SWIRE','JARDINE','BOC HONG KONG']
def detect_cn(ticker,name,cusip):
    t=ticker.upper();n=(name or '').upper()
    if t in CN_NAMES:return CN_NAMES[t]
    if t in A_SHARE:return 'A股'
    if any(re.search(r'\b'+re.escape(k)+r'\b',n) for k in HK_NAMES):return '港股'
    if any(k in n for k in ['CHINA','CHINESE','SINO']) and t not in ('CHRW','CHDN','CHGG','CHKP','CHTR'):
        return '中概'
    if t in ('TCEHY','TCTZF'):return '中概'
    return ''

def ticker_info(c,nm):
    m=cmap.get(c) or {}
    ticker=(m.get('t') or c).upper()
    n=nasdaq.get(ticker)
    s=sp.get(ticker)
    name=n['name'] if n and n.get('name') else (m.get('name') or (s.get('name') if s else None) or nm or c)
    name=re.sub(r'\s+(Common Stock|Ordinary Shares|Class A|ADS|ADR|American Depositary Shares?).*$','',name,flags=re.I).strip()
    sector=(n.get('sector') if n and n.get('sector') else (s.get('sector') if s else '')) or '其他'
    country=(n.get('country') if n else '')
    cnType=detect_cn(ticker,name,c)
    return ticker,name,sector,country,cnType

tickers={}; cash_tickers=set()
for cik,f in raw.items():
    for q,rows in f.get('quarters',{}).items():
        for r in rows:
            c=r['c']
            if c not in tickers:
                t,nm,sec,country,cn=ticker_info(c,r['n'])
                if t == 'BYDIF' and 'ELECTRONIC ARTS' in (nm or '').upper(): t = 'EA'
                tickers[c]={'t':t,'name':nm,'sector':sec,'country':country,'cn':1 if cn else 0,'cnType':cn}
TICKINFO={}
for c,info in tickers.items():
    if info['t'] and info['t'] not in TICKINFO: TICKINFO[info['t']]=info

def agg_rows(rows):
    d={}
    for r in rows:
        info=tickers.get(r['c'],{'t':r['c'],'name':r['n'],'sector':'其他','country':'','cn':0,'cnType':''})
        t=info['t']
        if t in ('CASH','CASHUSD'):continue
        if not t:continue
        if t not in d:d[t]={'t':t,'v':0.0,'s':0.0}
        d[t]['v']+=r['v'];d[t]['s']+=r['s']
    return list(d.values())

funds=[]
for cik,f in raw.items():
    nav=[]
    for q in QUARTS:
        rows=f.get('quarters',{}).get(q)
        if rows:
            a=agg_rows(rows)
            nav.append(sum(x['v'] for x in a))
        else: nav.append(0)
    avail=[q for q in QUARTS if f.get('quarters',{}).get(q)]
    if not avail:continue
    lq=avail[-1]
    holdings=agg_rows(f['quarters'][lq])
    prev=agg_rows(f['quarters'][avail[-2]]) if len(avail)>=2 else []
    funds.append({'id':f['id'],'name':f['name'],'sec':f.get('sec_name',''),'source':f['source'],
      'cik':cik,'date':f.get('date',''),'period':QDATE[QUARTS.index(lq)],
      'nav':[round(x,0) for x in nav],
      'holdings':[{'t':x['t'],'v':round(x['v'],0),'s':round(x['s'],0)} for x in holdings if x['v']>0],
      'hprev':[{'t':x['t'],'v':round(x['v'],0),'s':round(x['s'],0)} for x in prev if x['v']>0],
      'tags':(f.get('sec_name','')+' '+f['name']).lower()})
funds.sort(key=lambda f:f['date'],reverse=True)

qTotal=[0.0]*len(QUARTS)
for f in funds:
    for i,v in enumerate(f['nav']):qTotal[i]+=v
totalValue=sum(f['nav'][-1] for f in funds)
prevTotal=sum(f['nav'][-2] for f in funds)

sectorHistory={}
for i,q in enumerate(QUARTS):
    d={}
    for cik,f in raw.items():
        rows=f.get('quarters',{}).get(q)
        if not rows:continue
        for x in agg_rows(rows):
            info=TICKINFO.get(x['t'],{'sector':'其他'})
            s=info['sector'] or '其他'
            d[s]=d.get(s,0)+x['v']
    for s,v in d.items():
        sectorHistory.setdefault(s,[0]*len(QUARTS))[i]=round(v,0)

stockQ={}
for i,q in enumerate(QUARTS):
    d={}
    for cik,f in raw.items():
        rows=f.get('quarters',{}).get(q)
        if not rows:continue
        for x in agg_rows(rows):
            if x['t'] not in d:d[x['t']]=[0.0,0.0]
            d[x['t']][0]+=x['s'];d[x['t']][1]+=x['v']
    for t,v in d.items():
        if t not in stockQ:stockQ[t]=[[0,0] for _ in QUARTS]
        stockQ[t][i]=[round(v[0],0),round(v[1],0)]

# ETF 标记：Nasdaq ETF screener 全量名录 + 强品牌关键词兜底（覆盖 SPY 等非 Nasdaq 挂牌 ETF）
# 供前端个股榜与 analytics 的加/减仓占比榜统一剔除 ETF。
ETFS=set()
try:
    ETFS=set(json.load(open(BASE+'/etf_tickers.json')).keys())
except Exception as _e:
    print('etf list skipped:',_e)
ETF_KW=re.compile(r'\b(ETF|ETN|SPDR|ISHARES|VANGUARD|VNGRD|INVESCO|PROSHARES|DIREXION|VANECK|WISDOMTREE|POWERSHARES|INDEX ETF|INDEX FUND|EXCHANGE TRADED)\b',re.I)
def is_etf(t,name,sector):
    if t in ETFS:return 1
    if sector=='其他' and ETF_KW.search(name or ''):return 1
    return 0

TICK={}
for c,info in tickers.items():
    t=info['t']
    if t not in TICK:
        TICK[t]={'name':info['name'],'sector':info['sector'],'country':info['country'],'cn':info['cn'],'cnType':info['cnType'],
                 'etf':is_etf(t,info['name'],info['sector'])}

PRICE_FILE=BASE+'/prices.json'
prices={}
if os.path.exists(PRICE_FILE):
    prices=json.load(open(PRICE_FILE))

meta={'generated_at':datetime.datetime.now().strftime('%Y-%m-%d %H:%M'),
      'quarters':QLAB,'qdates':QDATE,'latestQ':QLAB[-1],'prevQ':QLAB[-2],
      'nFunds':len(funds),'totalValue':totalValue,'prevTotalValue':prevTotal,
      'qTotal':[round(x,0) for x in qTotal]}

# 数据质量护栏：持仓市值超过公司总市值的标的视为映射错误，写入 meta.junk 供前端剔除
junk=[]
EXT=BASE+'/prices_ext.json'
if os.path.exists(EXT):
    try:
        _ext=json.load(open(EXT))
        _last=len(QUARTS)-1
        for _t,_arr in stockQ.items():
            _m=(_ext.get(_t) or {}).get('mcap') or 0
            _v=_arr[_last][1] if _last<len(_arr) else 0
            if _m>0 and _v>_m:
                junk.append(_t)
    except Exception as _e:
        print('junk scan skipped:',_e)
meta['junk']=junk
print('junk tickers (value>mcap):',len(junk))
analytics={}
AP=BASE+'/analytics.json'
if os.path.exists(AP):
    try: analytics=json.load(open(AP))
    except Exception: analytics={}
data={'meta':meta,'funds':funds,'tickers':TICK,'sectorHistory':sectorHistory,
      'stockQ':stockQ,'priceQ':prices,'analytics':analytics}
js='window.F13_DATA='+json.dumps(data,ensure_ascii=False,separators=(',',':'))+';'
open(OUT,'w',encoding='utf-8').write(js)
print('WROTE',os.path.abspath(OUT),'size',len(js)//1024,'KB')
print('funds',len(funds),'tickers',len(TICK),'sectors',len(sectorHistory),'quarters',len(QUARTS))
print('quarters',QLAB)
