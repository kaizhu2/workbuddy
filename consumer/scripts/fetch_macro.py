# -*- coding: utf-8 -*-
"""高频/中频消费数据：生猪/玉米/豆粕/饲料价格、社零、CPI、票房等。"""
import json, time
import akshare as ak
import pandas as pd

def ser_dates(df, dcol, vcol, n=120):
    try:
        df=df[[dcol,vcol]].dropna().copy()
        df[dcol]=df[dcol].astype(str)
        df[vcol]=pd.to_numeric(df[vcol],errors='coerce')
        df=df.dropna().tail(n)
        return [[str(r[dcol]), round(float(r[vcol]),4)] for _,r in df.iterrows()]
    except Exception:
        return []

out={}
jobs={
 'hog_price': lambda: ser_dates(ak.spot_hog_lean_price_soozhu(),'日期','价格',180),
 'corn_price': lambda: ser_dates(ak.spot_corn_price_soozhu(),'日期','价格',180),
 'soybean_price': lambda: ser_dates(ak.spot_soybean_price_soozhu(),'日期','价格',180),
 'feed_price': lambda: ser_dates(ak.spot_mixed_feed_soozhu(),'日期','价格',180),
 'hog_index': lambda: ser_dates(ak.index_hog_spot_price(),'日期','指数',200),
}
for k,fn in jobs.items():
    try:
        out[k]=fn(); print(k,len(out[k]),out[k][-1] if out[k] else None)
    except Exception as e:
        out[k]=[]; print(k,'ERR',repr(e)[:120])
    time.sleep(0.5)

# 社零
try:
    df=ak.macro_china_consumer_goods_retail()
    df=df.iloc[::-1].tail(60)
    out['retail']=[[str(r['月份']),float(r['当月']),float(r['同比增长'])] for _,r in df.iterrows()]
    print('retail',len(out['retail']),out['retail'][-1])
except Exception as e: print('retail ERR',repr(e)[:120])

# CPI
try:
    df=ak.macro_china_cpi_monthly()
    df=df.iloc[::-1].tail(60)
    cols=df.columns.tolist()
    out['cpi']=[[str(r[cols[0]]),str(r[cols[1]])] for _,r in df.iterrows()]
    print('cpi',len(out['cpi']),out['cpi'][-1])
except Exception as e: print('cpi ERR',repr(e)[:120])

# 票房日度
try:
    df=ak.movie_boxoffice_daily()
    print('box cols',df.columns.tolist()[:12])
    out['box_raw']=df.head(5).to_dict('records')
except Exception as e: print('box ERR',repr(e)[:120])

json.dump(out,open('consumer_build/macro.json','w'),ensure_ascii=False,indent=1)
print('DONE macro.json')
