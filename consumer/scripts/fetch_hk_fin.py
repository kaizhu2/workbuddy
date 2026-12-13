# -*- coding: utf-8 -*-
"""抓取港股财务指标：LTM营收/净利率/ROE/股息率TTM/PB，补齐港股空缺。"""
import json, akshare as ak
from concurrent.futures import ThreadPoolExecutor, as_completed
from universe import ALL

def fetch(code6):
    try:
        df=ak.stock_hk_financial_indicator_em(symbol=code6)
        if df is None or len(df)==0: return None
        r=df.iloc[0]
        def g(k):
            v=r.get(k)
            try: return float(v) if v==v else None
            except: return None
        rev=g('营业总收入')  # 元
        return {'rev_ltm_yi':round(rev/1e8,1) if rev else None,
                'net_margin':g('销售净利率(%)'),
                'roe':g('股东权益回报率(%)'),
                'div_yield_ttm':g('股息率TTM(%)'),
                'payout':g('派息比率(%)'),
                'pb':g('市净率'),'pe':g('市盈率'),
                'dps_ttm':g('每股股息TTM(港元)')}
    except Exception:
        return None

if __name__=='__main__':
    out={}
    hk=[s for s in ALL if s['market']=='HK']
    with ThreadPoolExecutor(max_workers=4) as ex:
        futs={ex.submit(fetch,s['code'][2:]):s['code'] for s in hk}
        for fu in as_completed(futs):
            c=futs[fu]
            try:
                r=fu.result()
                if r: out[c]=r
            except: pass
    json.dump(out,open('consumer_build/hk_fin.json','w'),ensure_ascii=False,indent=1)
    print('HK fin coverage:',len(out),'/',len(hk))
    for c in ['hk09633','hk09992','hk00700']:
        print(c,out.get(c))
