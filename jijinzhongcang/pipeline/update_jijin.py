#!/usr/bin/env python3
"""jijinzhongcang incremental updater:
1) fetch pingzhongdata for all funds -> detect newly disclosed report quarters;
2) fetch new quarter top-10 holdings (FundArchivesDatas jjcc) + quarter-end NAV;
3) fetch quarter-end prices for the newly disclosed quarter + refresh current price/cap;
4) recompute skill (two-part composite) and accum tables; rewrite data.js;
5) write update_report.json for the front-end dialog.
"""
import json,os,sys,datetime,concurrent.futures,time
HERE=os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0,HERE)
import lib_jj as JJ
TOOL=os.path.abspath(HERE+'/..')            # jijinzhongcang/
DATA=TOOL+'/data.js'
REPORT=TOOL+'/update_report.json'
PRE=len('window.JJ_DATA=')
NOW=datetime.datetime.now()
NOWS=NOW.strftime('%Y-%m-%d %H:%M')

def main():
    s=open(DATA,encoding='utf-8').read()
    d=json.loads(s[PRE:-1])
    meta=d['meta']
    print('funds:',len(d['funds']),'| quarters:',meta['quarters'][0],'..',meta['quarters'][-1],flush=True)

    # ---- 1) detect new disclosures ----
    codes=[f['code'] for f in d['funds']]
    pzd={}
    def one(code):
        return code,JJ.fetch_pingzhongdata(code)
    with concurrent.futures.ThreadPoolExecutor(max_workers=10) as ex:
        futs={ex.submit(one,c):c for c in codes}
        done=0
        for fut in concurrent.futures.as_completed(futs):
            c=futs[fut]
            try:pzd[c]=fut.result()[1]
            except Exception:pzd[c]=None
            done+=1
            if done%100==0:print('pingzhongdata',done,'/',len(codes),flush=True)
    newq={}
    for f in d['funds']:
        p=pzd.get(f['code'])
        if not p or not p.get('asset'):continue
        cats=p['asset'].get('categories') or []
        if not cats:continue
        latest=max(cats)
        if str(latest)>str(f.get('updated','')) and f['code'] not in newq:
            newq[f['code']]={'end':str(latest)}
    print('funds with newly disclosed quarters:',len(newq),flush=True)

    updated=[]
    if newq:
        # ---- 2) fetch holdings + NAV for new quarters ----
        def fetch_fund(code,info):
            end=info['end']
            year=int(end[:4])
            boxes=JJ.fetch_jjcc(code,year)
            box=next((b for b in boxes if b['end']==end),None) or (boxes[0] if boxes else None)
            nw=pzd[code].get('nw') or []
            # 兼容上游偶发返回非数组/含字符串项: 统一成 dict 列表, 避免 pt.get() 崩溃
            if isinstance(nw, dict): nw=[nw]
            if not isinstance(nw, list): nw=[]
            nw=[pt for pt in nw if isinstance(pt, dict)]
            return code,end,box,nw
        with concurrent.futures.ThreadPoolExecutor(max_workers=8) as ex:
            futs=[ex.submit(fetch_fund,c,info) for c,info in newq.items()]
            done=0
            for fut in concurrent.futures.as_completed(futs):
                code,end,box,nw=fut.result()
                done+=1
                if done%50==0:print('jjcc',done,'/',len(newq),flush=True)
                if not box:continue
                f=next((x for x in d['funds'] if x['code']==code),None)
                if not f:continue
                lab=f'{end[:4]}Q{(int(end[5:7])-1)//3+1}'
                f['quarters'][lab]={'end':end,'h':box['h']}
                f['updated']=end
                f['fetched']=NOWS[:10]
                pub=JJ.report_pubdate(code,end)
                if pub:f['pub']=pub
                # navq: nav on/before quarter end (within 15 days)
                endd=datetime.date.fromisoformat(end)
                cand=[(pt['x'],pt['y']) for pt in nw if pt.get('x')]
                best=None
                for ts,y in cand:
                    dt=datetime.date.fromtimestamp(ts/1000)
                    if dt<=endd and (endd-dt).days<=15 and (best is None or dt>best[0]):
                        best=(dt,y)
                if best:f['navq'][lab]=best[1]
                # extend navs (weekly samples after last point)
                navs=f.get('navs') or []
                if navs and cand:
                    lastd=datetime.date.fromisoformat(navs[-1][0])
                    addpts={}
                    for ts,y in cand:
                        dt=datetime.date.fromtimestamp(ts/1000)
                        if dt>lastd:
                            wk=dt.strftime('%G-W%V')
                            addpts[wk]=[dt.isoformat(),y]  # keep last per week
                    for k in sorted(addpts,key=lambda k:addpts[k][0]):
                        navs.append(addpts[k])
                    f['navs']=navs[-140:]
                updated.append({'code':code,'name':f['name'],'period':end,'qlabel':lab})
        print('funds updated:',len(updated),flush=True)

        # ---- 3) quarter-end prices for newly disclosed quarters + window shift ----
        allq=sorted({lab for f in d['funds'] for lab in f.get('quarters',{})})
        new_window=allq[-12:]
        needq=[q for q in new_window if q not in meta['quarters']]
        print('quarters needing prices:',needq,flush=True)
        st=d['stocks']
        allcodes=[(c,sm.get('hk')) for c,sm in st.items()]
        # kline per (stock, quarter)
        pxmap={}
        def kq(c,hk,q):
            end=JJ.qend(q)
            start=(datetime.date.fromisoformat(end)-datetime.timedelta(days=100)).isoformat()
            return (c,q),JJ.kline_close(c,hk,start,end)
        with concurrent.futures.ThreadPoolExecutor(max_workers=10) as ex:
            futs=[ex.submit(kq,c,hk,q) for c,hk in allcodes for q in needq]
            done=0
            for fut in concurrent.futures.as_completed(futs):
                (c,q),v=fut.result()
                if v is not None:pxmap[(c,q)]=v
                done+=1
                if done%300==0:print('kline',done,'/',len(futs),flush=True)
        for c,sm in st.items():
            p=sm.setdefault('p',{})
            for q in needq:
                v=pxmap.get((c,q))
                if v is not None:p[q]=v
        meta['quarters']=new_window
        meta['latest']=new_window[-1];meta['prev']=new_window[-2]
    # ---- 3b) refresh now prices + cap for all stocks ----
    meta['quarters']=sorted({lab for f in d['funds'] for lab in f.get('quarters',{})})[-12:]
    NOWQ=JJ.next_quarter(meta['quarters'][-1])
    allcodes=[(c,sm.get('hk')) for c,sm in d['stocks'].items()]
    qm=JJ.batch_quotes([JJ.tx_prefix(c,hk) for c,hk in allcodes])
    for c,sm in d['stocks'].items():
        q=qm.get(c)
        if not q:continue
        p=sm.setdefault('p',{})
        if q.get('px'):p[NOWQ]=q['px']
        if q.get('px'):sm['now']=q['px']
        if q.get('cap'):sm['cap']=q['cap']
    print('now prices refreshed for',len(qm),'stocks; NOWQ',NOWQ,flush=True)

    # ---- 4) recompute skill & accum ----
    skill,total,nowq=JJ.compute_skill(d)
    meta['skill']=skill
    note=meta.get('skill_note') or {}
    note.update({'method':'双维度综合：持仓表现 = 季度末披露持仓(按占净值比加权)在验证期的平均涨跌；调仓收益 = Δ占净值比(pp)为权重乘验证区间涨跌(减持反向)；综合 = 50%持仓表现 + 50%调仓收益，近期季度指数衰减加权(半衰期4季)，纳入最新季度至今表现',
                 'min_q':JJ.MIN_Q,'total_funds':total,'half_life':JJ.HALF,
                 'hold_w':JJ.HOLD_W,'trade_w':JJ.TRADE_W,'latest':meta['quarters'][-1],
                 'now_ret_label':meta['quarters'][-1]+'调仓至今','cov_min_pp':JJ.MIN_COV})
    meta['skill_note']=note
    acc=JJ.compute_accum(d)
    meta['accum']=acc
    meta['accum_note']=acc['note']
    meta['generated_at']=NOWS

    open(DATA,'w',encoding='utf-8').write('window.JJ_DATA='+json.dumps(d,ensure_ascii=False,separators=(',',':'))+';')
    json.dump({'tool':'jijin','generated_at':NOWS,'nowQ':NOWQ,'updated':updated,
               'window':meta['quarters']},open(REPORT,'w'),ensure_ascii=False,indent=1)
    print('DONE updated',len(updated),'| skill funds',total,'| NOWQ',nowq)

if __name__=='__main__':
    main()
