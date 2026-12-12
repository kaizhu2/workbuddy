"""Helpers for jijinzhongcang updater: eastmoney/tencent fetching + skill & accum math."""
import json,re,os,time,gzip,datetime,urllib.request,concurrent.futures,threading
HERE=os.path.dirname(os.path.abspath(__file__))
UA={'User-Agent':'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/121.0 Safari/537.36',
    'Referer':'http://fundf10.eastmoney.com/'}
lock=threading.Lock()

def http_get(url,headers=None,tries=3,binary=False):
    for i in range(tries):
        try:
            req=urllib.request.Request(url,headers=headers or UA)
            with urllib.request.urlopen(req,timeout=30) as r:
                data=r.read()
                if r.headers.get('Content-Encoding')=='gzip':data=gzip.decompress(data)
                return data if binary else data.decode('utf-8','replace')
        except Exception:
            if i==tries-1:return None
            time.sleep(1+i)

def _json_after(s,marker):
    i=s.find(marker)
    if i<0:return None
    j=s.find('{',i)
    if j<0:return None
    # strip eastmoney '!!' placeholders which break floats
    seg=s[j:].replace('!!','')
    try:
        obj,_=json.JSONDecoder().raw_decode(seg)
        return obj
    except Exception:
        return None

def fetch_pingzhongdata(code):
    s=http_get(f'https://fund.eastmoney.com/pingzhongdata/{code}.js',
               headers={'User-Agent':UA['User-Agent']})
    if not s:return None
    aa=_json_after(s,'var Data_assetAllocation = ')
    # Data_netWorthTrend 是数组, 必须用 _arr_after (找 '[') 解析;
    # 用 _json_after(找 '{') 只会拿到第一个元素(dict), 迭代出 str key 导致下游 .get() 崩溃。
    nw=_arr_after(s,'var Data_netWorthTrend = ')
    nm=re.search(r'var fS_name = "([^"]+)"',s)
    return {'name':nm.group(1) if nm else '','asset':aa,'nw':nw}

def next_quarter(label):
    y=int(label[:4]);q=int(label[-1])
    q+=1
    if q>4:q=1;y+=1
    return f'{y}Q{q}'

def qend(label):
    y=int(label[:4]);q=int(label[-1])
    return f'{y}-{[0,3,6,9,12][q]:02d}-{[0,31,30,30,31][q]:02d}'

def fetch_jjcc(code,year):
    """-> list of {'end':date,'h':[{code,name,r,s,v}]} for the year, max date first.
    表结构随年份不同（早年 7 列、近年 9 列），故按"单元格内容"定位而非固定列号；
    年报披露全部持仓，统一按占净值比取前 10 大重仓。"""
    url=(f'https://fundf10.eastmoney.com/FundArchivesDatas.aspx?type=jjcc&code={code}'
         f'&topline=10&year={year}&month=12&dt=14')
    s=http_get(url)
    if not s:return []
    m=re.search(r'content:"(.*?)",arr',s,re.S)
    if not m:return []
    content=m.group(1)
    out=[]
    for end,body in re.findall(r"截止至：<font class='px12'>([\d-]+)</font>(.*?)</table>",content,re.S):
        rows=[]
        for row in re.findall(r'<tr>(.*?)</tr>',body,re.S):
            cells=[re.sub(r'<[^>]+>','',c).replace('&nbsp;','').strip()
                   for c in re.findall(r"<td[^>]*>(.*?)</td>",row,re.S)]
            if len(cells)<6:continue
            ci=next((i for i,c in enumerate(cells[:4]) if re.fullmatch(r'[0-9A-Z]{4,6}',c)),None)
            if ci is None or ci+1>=len(cells):continue
            scode=cells[ci];name=cells[ci+1]
            ri=next((i for i,c in enumerate(cells) if c.endswith('%')),None)
            if ri is None or ri+2>=len(cells):continue
            def fnum(x):
                try:return float(x.replace(',','').replace('%',''))
                except:return 0.0
            r_pct=fnum(cells[ri])
            if r_pct<=0:continue
            rows.append({'code':scode,'name':name,'r':r_pct,
                         's':fnum(cells[ri+1]),'v':fnum(cells[ri+2])})
        if rows:
            rows.sort(key=lambda x:-x['r'])
            out.append({'end':end,'h':rows[:10]})
    out.sort(key=lambda x:x['end'],reverse=True)
    return out

def tx_prefix(code,hk):
    if hk:return 'hk'+code
    if code.startswith(('6','5','9')):return 'sh'+code
    return 'sz'+code

def kline_close(code,hk,start,end):
    """quarter-end close via Tencent kline (港股用 hkfqkline 前复权)."""
    p=tx_prefix(code,hk)
    api='hkfqkline' if hk else 'fqkline'
    url=(f'https://ifzq.gtimg.cn/appstock/app/{api}/get?param={p},day,{start},{end},60,qfq')
    s=http_get(url,headers={'User-Agent':UA['User-Agent']})
    if not s:return None
    try:
        d=json.loads(s)['data'][p]
        rows=d.get('qfqday') or d.get('day') or []
        endd=datetime.date.fromisoformat(end)
        best=None
        for r in rows:
            dt=datetime.date.fromisoformat(r[0][:10])
            if dt<=endd and (best is None or dt>best[0]):best=(dt,float(r[2]))
        return round(best[1],3) if best else None
    except Exception:
        return None

def batch_quotes(prefixed_codes):
    """-> {code: {'px':float,'cap':float|None}} via qt.gtimg.cn (60 per request)."""
    out={}
    def one(batch):
        s=http_get('https://qt.gtimg.cn/q='+','.join(batch),
                   headers={'User-Agent':UA['User-Agent']})
        if not s:return
        for seg in s.strip().split(';'):
            m=re.search(r'v_(\w+)="([^"]+)"',seg)
            if not m:continue
            code=m.group(1);parts=m.group(2).split('~')
            if len(parts)<6:continue
            try:px=float(parts[3])
            except:continue
            cap=None
            for idx in (45,44):
                try:
                    cap=float(parts[idx])
                    if cap>0:break
                    cap=None
                except Exception:cap=None
            out[code[2:] if code.startswith(('sh','sz')) else code[2:]]={'px':px,'cap':cap}
    batches=[prefixed_codes[i:i+60] for i in range(0,len(prefixed_codes),60)]
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as ex:
        list(ex.map(one,batches))
    return out

# ---------- 定期报告公布日期（更新时间） ----------
def report_pubinfo(code,end=None):
    """返回最新定期报告（季报/中报/年报）的公布日期与标题。
    次新基金（上市未满一季、尚无季报）回退到《上市交易公告书》的披露日，
    因为其持仓数据本就来自该公告书。"""
    def rows_of(t):
        s=http_get(f'https://api.fund.eastmoney.com/f10/JJGG?fundCode={code}&pageIndex=1&pageSize=50&type={t}')
        if not s:return []
        return ((_json_after(s,'{') or {}).get('Data') or [])
    rows=rows_of(3)
    toks=[]
    if end and len(end)>=7:
        y=int(end[:4]);q=(int(end[5:7])-1)//3+1
        toks=[f'{y}年第{q}季度报告']
        if q==2:toks.append(f'{y}年中期报告')
        if q==4:toks.append(f'{y}年年度报告')
    hit=None
    for r in rows:
        t=r.get('TITLE') or ''
        if any(k in t for k in toks):hit=r;break
    if not hit:
        for r in rows:
            t=r.get('TITLE') or ''
            if '季度报告' in t or '中期报告' in t or '年度报告' in t:hit=r;break
    if hit:return {'pub':hit.get('PUBLISHDATEDesc'),'title':hit.get('TITLE') or ''}
    for t in (0,1):
        for r in rows_of(t):
            ti=r.get('TITLE') or ''
            if '上市交易公告书' in ti:
                return {'pub':r.get('PUBLISHDATEDesc'),'title':ti}
    return None

def report_pubdate(code,end=None):
    """返回最新定期报告（季报/中报/年报）的公布日期 YYYY-MM-DD。"""
    v=report_pubinfo(code,end)
    return v.get('pub') if v else None

# ---------- skill (two-part composite, same as 13F) ----------
HOLD_W=0.5;TRADE_W=0.5;HALF=4.0;MIN_Q=6;MIN_COV=10.0

def compute_skill(d):
    meta=d['meta'];QLAB=meta['quarters'];N=len(QLAB);LAST=N-1
    NOWQ=next_quarter(QLAB[LAST])
    stocks=d['stocks']
    def px(q,code):
        v=stocks.get(code)
        if not v:return None
        p=v.get('p',{}).get(q)
        return p if p and p>0 else None
    tw=lambda i:0.5**((LAST-i)/HALF)
    funds=[]
    for f in d['funds']:
        qs=f.get('quarters',{})
        hn=ht=hd=0.0;hc=1.0;nq=0;perq=[]
        for i in range(N):
            cur=qs.get(QLAB[i])
            if not cur:continue
            is_now=(i==LAST)
            h=cur.get('h') or []
            prev=qs.get(QLAB[i-1],{}).get('h',[]) if i>0 else []
            pw={x['code']:x['r'] for x in prev}
            lab=(QLAB[LAST]+'至今') if is_now else QLAB[i+1]
            w=tw(i)
            hv=hret=0.0
            for x in h:
                p0=px(QLAB[i],x['code'])
                if not p0:continue
                p1=px(NOWQ,x['code']) if is_now else px(QLAB[i+1],x['code'])
                if not p1:continue
                hv+=x['r'];hret+=x['r']*(p1/p0-1)
            if hv<MIN_COV or hv<=0:continue
            hold_q=hret/hv
            tn=td=0.0
            for x in h:
                p0=px(QLAB[i],x['code'])
                if not p0:continue
                p1=px(NOWQ,x['code']) if is_now else px(QLAB[i+1],x['code'])
                if not p1:continue
                dr=x['r']-pw.get(x['code'],0)
                if not dr:continue
                tn+=dr*(p1/p0-1);td+=abs(dr)
            if td<=0:continue
            trade_q=tn/td
            comp_q=HOLD_W*hold_q+TRADE_W*trade_q
            hn+=w*hold_q;ht+=w*trade_q;hd+=w;nq+=1
            hc*=(1+comp_q)**w          # 合计收益：加权复利（含Beta，仅参考）
            perq.append({'q':lab,'w':round(w,3),'h':round(hold_q*100,2),
                         't':round(trade_q*100,2),'c':round(comp_q*100,2),
                         'r':round(comp_q*100,2),'now':is_now})
        if nq>=MIN_Q and hd>0:
            holdRet=hn/hd;tradeRet=ht/hd
            ret=hc-1
            hit=sum(1 for q in perq if q['c']>0)/nq*100
            funds.append({'code':f['code'],'name':f['name'],'type':f.get('type',''),
                          'scale':f.get('scale'),'tag':f.get('tag'),
                          'ret':round(ret*100,2),'holdRet':round(holdRet*100,2),
                          'tradeRet':round(tradeRet*100,2),'now_ret':perq[-1]['c'],
                          'hit':round(hit,1),'nq':nq,
                          'gross_pp':0.0,'perq':perq})
    # 双引擎百分位综合得分（与前端一致）：持仓、调仓各自在全体基金中取百分位，等权合成，
    # 避免绝对相加时被单一行业 Beta 主导。
    def _pct_rank(vals):
        n=len(vals);order=sorted(range(n),key=lambda i:vals[i]);out=[0.0]*n
        for rank,i in enumerate(order):
            out[i]=rank/(n-1)*100 if n>1 else 50.0
        return out
    if funds:
        hr=_pct_rank([x['holdRet'] for x in funds]);tr=_pct_rank([x['tradeRet'] for x in funds])
        for x,a,b in zip(funds,hr,tr):
            x['hold']=x['holdRet'];x['trade']=x['tradeRet']
            x['hold_pct']=round(a,1);x['trade_pct']=round(b,1)
            x['score']=round(HOLD_W*a+TRADE_W*b,1)
    funds.sort(key=lambda x:-x.get('score',0))
    for i,x in enumerate(funds[:20],1):x['rank']=i
    return funds[:20],len(funds),NOWQ

def compute_accum(d):
    meta=d['meta'];QL=meta['quarters'];L=QL[-1];P=QL[-2]
    NOWQ=next_quarter(QL[-1])
    st=d['stocks']
    add={};trim={};sidehold={'add':{},'trim':{}}
    for f in d['funds']:
        cur={x['code']:x for x in f['quarters'].get(L,{}).get('h',[])}
        prev={x['code']:x for x in f['quarters'].get(P,{}).get('h',[])}
        for code,x in cur.items():
            o=prev.get(code)
            if not o:continue
            dv=x['v']-o['v']
            side='add' if dv>0 else ('trim' if dv<0 else None)
            if not side:continue
            a=(add if side=='add' else trim).setdefault(code,{'v':0.0,'n':0})
            a['v']+=abs(dv);a['n']+=1
            sidehold[side][code]=sidehold[side].get(code,0.0)+x['v']
    def build(side):
        src=add if side=='add' else trim
        out=[]
        for code,a in src.items():
            sm=st.get(code)
            if not sm:continue
            cap=sm.get('cap') or 0
            if cap<=0:continue
            mcap=cap*(0.92 if sm.get('hk') else 1)
            pL=sm['p'].get(L);pP=sm['p'].get(P);pN=sm['p'].get(NOWQ,sm.get('now'))
            if not pL or not pP or not pN:continue
            v_yi=a['v']/10000
            out.append({'code':code,'name':sm['name'],'hk':bool(sm.get('hk')),
                        'gics':sm.get('gics','其他'),'v':round(v_yi,3),'n':a['n'],
                        'ratio':round(v_yi/mcap*100,4),
                        'hold':round(sidehold[side].get(code,0)/10000,2),
                        'qret':round((pL/pP-1)*100,2),'tret':round((pN/pL-1)*100,2)})
        out.sort(key=lambda x:-x['ratio'])
        return out[:20]
    return {'add':build('add'),'trim':build('trim'),
            'note':{'latest':L,'prev':P,'cap':'港股总市值按 0.92 折算为人民币亿元',
                    'perf':f'上季度={P}→{L} 季末涨跌；上季度至今={L} 季末→现价'}}

# ======================================================================
# 纯线上数据源（build.py 使用）：基金列表 / 规模 / 净值 / K线 / 行业分类
# 说明：这里只放"取数"函数，任何数值都实时来自公开接口，不读本地快照。
# ======================================================================
def _arr_after(s,marker):
    """取 JS 里的数组字面量（pingzhongdata 的净值序列是数组，_json_after 只取对象）。"""
    i=s.find(marker)
    if i<0:return None
    j=s.find('[',i)
    if j<0:return None
    try:
        obj,_=json.JSONDecoder().raw_decode(s[j:])
        return obj
    except Exception:
        return None

def fund_list():
    """全市场公募基金清单（代码/简称/名称/类型），来源：天天基金 fundcode_search.js"""
    s=http_get('https://fund.eastmoney.com/js/fundcode_search.js',headers={'User-Agent':UA['User-Agent']})
    rows=re.findall(r'\["(\d{6})","([^"]*)","([^"]*)","([^"]*)"',s or '')
    return [{'code':a,'abbr':b,'name':d,'type':e} for a,b,d,e in rows]

def fund_scale(code):
    """最新一期基金规模（亿元），来源：天天基金 F10 规模变动表。"""
    s=http_get(f'https://fundf10.eastmoney.com/FundArchivesDatas.aspx?type=gmbd&code={code}')
    if not s:return 0.0
    m=re.findall(r"<td>(\d{4}-\d{2}-\d{2})</td>(?:<td[^>]*>[^<]*</td>){3}<td class='tor'>([\d,\.]+)</td>",s)
    if not m:
        m=re.findall(r"<td class='tor'>([\d,\.]+)</td>",s)
        if not m:return 0.0
        try:return float(m[0].replace(',',''))
        except Exception:return 0.0
    try:return float(m[0][1].replace(',',''))
    except Exception:return 0.0

def fund_nav(code):
    """全历史单位净值 [[YYYY-MM-DD, nav], ...] 升序，来源：天天基金 pingzhongdata。"""
    s=http_get(f'https://fund.eastmoney.com/pingzhongdata/{code}.js',headers={'User-Agent':UA['User-Agent']})
    if not s:return []
    arr=_arr_after(s,'var Data_netWorthTrend = ')
    out=[]
    for pt in arr or []:
        try:
            d=datetime.datetime.fromtimestamp(pt['x']/1000).date().isoformat()
            out.append([d,float(pt['y'])])
        except Exception:continue
    return out

def kline_map(code,hk,period='day',n=640):
    """腾讯行情 K 线 -> {YYYY-MM-DD: 收盘价}。period=day/week。
    A股用 fqkline（qfq 前复权）；港股必须用 hkfqkline——普通 fqkline 对 hk 代码
    忽略 qfq 参数只返回未复权 day，会导致拆股/合股处出现假断层。"""
    p=tx_prefix(code,hk)
    key='qfq'+period
    # 港股走专用复权接口；普通接口对港股无复权
    api='hkfqkline' if hk else 'fqkline'
    url=f'https://ifzq.gtimg.cn/appstock/app/{api}/get?param={p},{period},,,{n},qfq'
    s=http_get(url,headers={'User-Agent':UA['User-Agent']})
    if not s:return {}
    try:
        d=json.loads(s)['data'][p]
        # 港股优先 qfqday/qfqweek；部分港股腾讯不提供复权数据，此时回退 day
        # （这类股票实测无拆合股断层，未复权序列连续，安全）。A股同理。
        rows=d.get(key) or d.get(period) or []
        return {r[0][:10]:float(r[2]) for r in rows if len(r)>2}
    except Exception:
        return {}

# 东财行业/港股行业 -> GICS 一级（分类口径映射表，非数据快照；数值全部来自线上接口）
GICS_RULES=[
 (('半导体','电子','资讯科技','计算机','软件','硬件','光学','消费电子','电子零件'),'信息技术'),
 (('电讯','通讯','通信','媒体','传媒','互联网','游戏'),'通信服务'),
 (('银行','保险','证券','券商','金融','多元金融','信托','交易所'),'金融'),
 (('地产','房地产','物业','REIT'),'房地产'),
 (('医药','医疗','生物','制药','保健','健康'),'医疗保健'),
 (('食品','饮料','酒','乳','农','渔','牧','种植','烟草','日用消费'),'日常消费'),
 (('汽车','家电','服装','纺织','零售','餐饮','旅游','酒店','教育','耐用消费','娱乐','博彩','航空服务'),'可选消费'),
 (('煤炭','石油','天然气','油气','能源','燃气'),'能源'),
 (('电力','公用','水务','环保','燃气供应'),'公用事业'),
 (('化工','化学','材料','钢铁','有色','金属','建材','水泥','玻璃','造纸','包装','黄金'),'材料'),
 (('机械','设备','工程','建筑','运输','航运','港口','物流','国防','军工','工业','电气设备','电源设备','自动化'),'工业'),
]
def em_to_gics(em):
    s=(em or '').strip()
    if not s:return '其他'
    for keys,g in GICS_RULES:
        for k in keys:
            if k in s:return g
    return '其他'

def em_industry_a(codes):
    """A 股东财行业（EM2016 一级），批量查询，来源：东财 F10 基础资料。"""
    out={}
    def secid(c):
        if c.startswith('6'):return c+'.SH'
        if c.startswith(('0','3')):return c+'.SZ'
        if c.startswith(('4','8')):return c+'.BJ'
        return None
    ids=[(c,secid(c)) for c in codes if secid(c)]
    for i in range(0,len(ids),60):
        chunk=ids[i:i+60]
        filt='(SECUCODE in ('+','.join('"%s"'%s for _,s in chunk)+'))'
        url=('https://datacenter-web.eastmoney.com/api/data/v1/get?reportName=RPT_F10_BASIC_ORGINFO'
             '&columns=SECUCODE,EM2016&pageSize=100&filter='+urllib.parse.quote(filt,safe=''))
        s=http_get(url,headers={'User-Agent':UA['User-Agent'],'Referer':'https://emweb.securities.eastmoney.com/'})
        if not s:continue
        try:
            for r in (json.loads(s).get('result') or {}).get('data') or []:
                out[r['SECUCODE'].split('.')[0]]=r.get('EM2016') or ''
        except Exception:pass
    return out

def em_industry_hk(codes):
    """港股东财行业（BELONG_INDUSTRY），批量查询，来源：东财港股 F10 公司资料。"""
    out={}
    for i in range(0,len(codes),50):
        chunk=codes[i:i+50]
        filt='(SECUCODE in ('+','.join('"%s.HK"'%c for c in chunk)+'))'
        url=('https://datacenter.eastmoney.com/securities/api/data/v1/get?reportName=RPT_HKF10_INFO_ORGPROFILE'
             '&columns=SECUCODE,SECURITY_NAME_ABBR,BELONG_INDUSTRY&pageSize=100&filter='+urllib.parse.quote(filt,safe=''))
        s=http_get(url,headers={'User-Agent':UA['User-Agent'],'Referer':'https://emweb.securities.eastmoney.com/'})
        if not s:continue
        try:
            for r in (json.loads(s).get('result') or {}).get('data') or []:
                out[r['SECUCODE'].split('.')[0]]=r.get('BELONG_INDUSTRY') or ''
        except Exception:pass
    return out
