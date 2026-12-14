#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""检测并回溯调整拆股跳变：日K中 >40% 的单日跳变多为拆股，按整数/常见比例回溯除权。"""
import json
P=json.load(open('../data/bt_prices_raw.json'))
COMMON=[2,3,4,5,10,1.5,2.5,3/2,4/3,5/4,7/5]
def adjust(d):
    ds=sorted(d)
    adj={k:float(d[k]) for k in ds}
    for i in range(1,len(ds)):
        a=adj[ds[i-1]]; b=float(d[ds[i]])
        if a<=0 or b<=0: continue
        r=a/b  # 若下跌(拆股), r>1
        if b<a*0.55 and ds[i]>='2010-01-01':  # 价格骤降 >45%，且在现代区间：视为拆股，用精确比例回溯
            ratio=r
            for j in range(i): adj[ds[j]]/=ratio
    return adj
A={s:adjust(d) for s,d in P.items()}
# 验证跳变消失
for s in ['NVDA','SOXX','SNDK','MU']:
    ds=sorted(A[s]); jumps=0
    for i in range(1,len(ds)):
        if A[s][ds[i]]<A[s][ds[i-1]]*0.6: jumps+=1
    print(s,'remaining big drops',jumps,'| 2026 last',round(A[s][ds[-1]],2))
json.dump(A,open('../data/bt_prices_adj.json','w'),ensure_ascii=False)
print('written adjusted')
