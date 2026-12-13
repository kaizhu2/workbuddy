# -*- coding: utf-8 -*-
"""批量抓取东财 F10 盈利预测：真实营收/净利/ROE一致预期、股本、评级、预测修正、目标价。"""
import requests, json, time
from concurrent.futures import ThreadPoolExecutor, as_completed
from universe import ALL

HEAD={'Referer':'https://emweb.securities.eastmoney.com/','User-Agent':'Mozilla/5.0'}

def em_code(code):
    """腾讯代码 -> 东财 F10 code"""
    c=code[2:]
    if code.startswith('hk'): return 'HK'+c
    return ('SH' if code.startswith('sh') else 'SZ')+c

def fetch_one(stk):
    code=stk['code']; ec=em_code(code)
    out={'code':code,'market':stk['market']}
    # A股 F10
    if stk['market']=='A':
        url=f'https://emweb.securities.eastmoney.com/PC_HSF10/ProfitForecast/PageAjax?code={ec}'
        try:
            r=requests.get(url,timeout=15,headers=HEAD)
            j=r.json()
            # yctj_chart: 一致预期汇总 (EPS/营收/净利/ROE/增速)
            chart={}
            for row in j.get('yctj_chart') or []:
                yr=str(row.get('YEAR'))
                if yr in ('2026','2027','2028'):
                    chart[yr]={
                        'eps':round(row['EPS'],3) if row.get('EPS') is not None else None,
                        'rev':round((row['TOTAL_OPERATE_INCOME'] or 0)/1e8,1) if row.get('TOTAL_OPERATE_INCOME') else None,
                        'ni':round((row['PARENT_NETPROFIT'] or 0)/1e8,2) if row.get('PARENT_NETPROFIT') else None,
                        'roe':round(row['ROE'],2) if row.get('ROE') is not None else None,
                        'rev_growth':round(row['TOTAL_OPERATE_INCOME_RATIO'],2) if row.get('TOTAL_OPERATE_INCOME_RATIO') is not None else None,
                        'ni_growth':round(row['PARENT_NETPROFIT_RATIO'],2) if row.get('PARENT_NETPROFIT_RATIO') is not None else None,
                        'mark':row.get('YEAR_MARK'),
                    }
            out['forecast_chart']=chart
            # yctj_list: 机构数
            counts={}
            for row in j.get('yctj_list') or []:
                yr=str(row.get('YEAR'))
                if yr in ('2026','2027','2028'):
                    counts[yr]={'rev_n':row.get('TOTAL_OPERATE_INCOME_COUNT'),
                                'ni_n':row.get('PARENT_NETPROFIT_COUNT'),
                                'eps_n':row.get('EPS_COUNT')}
            out['forecast_counts']=counts
            # pjtj: 评级分布(最近一月)
            pj=j.get('pjtj') or []
            if pj:
                out['rating']={k:pj[0].get(k) for k in ['COMPRE_RATING','RATING_ORG_NUM','RATING_BUY_NUM','RATING_ADD_NUM','RATING_NEUTRAL_NUM','RATING_REDUCE_NUM','RATING_SALE_NUM']}
            # ycmx: 券商逐家预测 -> 计算近30天修正趋势
            mx=j.get('ycmx') or []
            if mx:
                # 按发布日期排序，取最近一条 vs 30天前一条的 EPS2026 均值
                def pdate(r):
                    d=r.get('PUBLISH_DATE') or ''
                    return d[:10]
                srt=sorted(mx,key=pdate)
                recent=srt[-1] if srt else None
                out['forecast_latest_date']=pdate(recent) if recent else None
                # 近六个月平均行 (ORG_NAME_ABBR='近六月平均') 提供一致预期
                avg=[r for r in mx if '平均' in str(r.get('ORG_NAME_ABBR',''))]
                out['n_forecast_orgs']=len(set(r.get('ORG_NAME_ABBR') for r in mx))
        except Exception as e:
            out['err']=repr(e)[:100]
    else:
        # 港股: ET 接口已有 forecast; 这里补充派息/评级/目标价
        try:
            import akshare as ak
            df=ak.stock_hk_profit_forecast_et(symbol=code[2:])
            if df is not None and len(df):
                byyr={}
                for yr,g in df.groupby(df['财政年度'].astype(str)):
                    if yr in ('2026','2027','2028'):
                        eps=g['每股盈利'].astype(float); eps=eps[eps==eps]
                        dps=g['每股派息'].astype(float); dps=dps[dps==dps]
                        ni=g['纯利/亏损'].astype(float); ni=ni[ni==ni]
                        tp=g['目标价'].astype(float); tp=tp[tp==tp]
                        byyr[yr]={'eps_med':round(eps.median(),3) if len(eps) else None,
                                  'dps_med':round(dps.median(),2) if len(dps) else None,
                                  'ni_med':round(ni.median(),1) if len(ni) else None,
                                  'target':round(tp.median(),2) if len(tp) else None,
                                  'n':len(g)}
                out['hk_forecast']=byyr
        except Exception as e:
            out['err']=repr(e)[:100]
    return out

if __name__=='__main__':
    results={}
    with ThreadPoolExecutor(max_workers=6) as ex:
        futs={ex.submit(fetch_one,s):s['code'] for s in ALL}
        for i,fu in enumerate(as_completed(futs)):
            r=fu.result(); results[r['code']]=r
            if (i+1)%20==0: print(i+1,'/',len(ALL),flush=True)
    json.dump(results,open('consumer_build/emweb.json','w'),ensure_ascii=False,indent=1)
    ok=sum(1 for v in results.values() if v.get('forecast_chart'))
    print('A-share forecast_chart ok:',ok,'/',sum(1 for s in ALL if s['market']=='A'))
    hk=sum(1 for v in results.values() if v.get('hk_forecast'))
    print('HK forecast ok:',hk,'/',sum(1 for s in ALL if s['market']=='HK'))
