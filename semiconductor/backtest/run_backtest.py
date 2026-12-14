#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""半导体美股 · 真实动量策略回测（月度网格 2018-01 ~ 2026-12）
A) Long-Only：每月末按 12-1 月动量选 Top6 等权
B) Long/Short：四大支柱内各选多空一对，beta 中性
基准 SOXX。所有价格=新浪美股前复权日K收盘。"""
import json,math,statistics
from collections import defaultdict
P=json.load(open('../data/bt_prices_adj.json'))
PILLAR={'NVDA':'算力','TSM':'算力','AMAT':'算力','LRCX':'算力','AVGO':'算力','ASML':'算力','INTC':'算力','AMD':'算力','MRVL':'算力','ARM':'算力',
'ALAB':'网络','CRDO':'网络','LITE':'网络','CSCO':'网络','ANET':'网络','COHR':'网络',
'SNDK':'存储','MU':'存储','WDC':'存储','STX':'存储','TXN':'能源','VRT':'能源','ON':'能源','MPWR':'能源'}
BENCH='SOXX'
# 建立月末价格网格
def month_end_map(dset):
    m={}
    for d in sorted(dset):
        m[d[:7]]=d
    return m
all_dates=sorted(set().union(*[set(P[s]) for s in P]))
mem=month_end_map(all_dates)
months=[m for m in sorted(mem) if '2017-12'<=m<='2026-12']
# 每月末的收盘价（缺失=None）
grid={}
for m in months:
    d=mem[m]
    grid[m]={s:(P[s].get(d) or P[s].get(max((x for x in P[s] if x<=d),default=''))) for s in P}
# beta（用共同区间日收益，2019起）
def beta_vs_bench(s):
    ds=sorted(set(P[s])&set(P[BENCH]))
    rs=[];rb=[]
    for i in range(1,len(ds)):
        if ds[i]<'2019-01-01': continue
        a=P[s][ds[i-1]];b=P[s][ds[i]]; ba=P[BENCH][ds[i-1]];bb=P[BENCH][ds[i]]
        if a>0 and ba>0: rs.append(b/a-1); rb.append(bb/ba-1)
    if len(rs)<150: return 1.0
    mv=statistics.mean(rb); var=sum((x-mv)**2 for x in rb)
    if var<=0:return 1.0
    mr=statistics.mean(rs)
    return round(sum((rs[j]-mr)*(rb[j]-mv) for j in range(len(rs)))/var,2)
BETA={s:beta_vs_bench(s) for s in PILLAR}

def px(s,m):
    return grid[m].get(s)
def mom(s,mi,look=12,skip=1):
    # mi: month index; 12-1 momentum
    if mi-look<0: return None
    m0=months[mi-look]; m1=months[mi-skip]
    a=px(s,m0); b=px(s,m1)
    if a and b and a>0: return b/a-1
    return None

def run(mode):
    navs=[1.0]; bnvs=[1.0]; out_months=[months[0]]
    for mi in range(1,len(months)):
        mprev=months[mi-1]; mcur=months[mi]
        # 在 mprev 月末调仓，持有到 mcur 月末
        w={}
        if mode=='LO':
            sc=[(mom(s,mi),s) for s in PILLAR]
            sc=[x for x in sc if x[0] is not None and x[0]>-0.95]
            sc.sort(reverse=True)
            top=[s for _,s in sc[:6]]
            if top: w={s:1/len(top) for s in top}
        else:
            groups=defaultdict(list)
            for s in PILLAR: groups[PILLAR[s]].append(s)
            for pil,mem_ in groups.items():
                sc=[(mom(s,mi),s) for s in mem_]
                sc=[x for x in sc if x[0] is not None]
                if len(sc)<3: continue
                sc.sort(reverse=True)
                L=sc[0][1]; S=sc[-1][1]
                bl=max(BETA.get(L,1),0.2); bs=max(BETA.get(S,1),0.2)
                sc_=1.0/len(groups)
                w[L]=w.get(L,0)+sc_*bs/(bl+bs)
                w[S]=w.get(S,0)-sc_*bl/(bl+bs)
        pr=0.0
        for s,ww in w.items():
            a=px(s,mprev); b=px(s,mcur)
            r=(b/a-1) if (a and b and a>0) else 0
            pr+=ww*r
        navs.append(navs[-1]*(1+pr))
        # bench
        ba=px(BENCH,mprev); bb=px(BENCH,mcur)
        br=(bb/ba-1) if (ba and bb and ba>0) else 0
        bnvs.append(bnvs[-1]*(1+br))
        out_months.append(mcur)
    return out_months,navs,bnvs

def metrics(nav,ms):
    y0=int(ms[0][:4])+int(ms[0][5:7])/12; y1=int(ms[-1][:4])+int(ms[-1][5:7])/12
    yrs=y1-y0
    cagr=(nav[-1]/nav[0])**(1/yrs)-1 if yrs>0 else 0
    r=[nav[i]/nav[i-1]-1 for i in range(1,len(nav))]
    vol=statistics.pstdev(r)*math.sqrt(12)
    sharpe=(statistics.mean(r)*12/vol) if vol>0 else 0
    pk=nav[0];mdd=0
    for v in nav: pk=max(pk,v);mdd=min(mdd,v/pk-1)
    win=sum(1 for x in r if x>0)/len(r)
    return dict(total=round((nav[-1]-1)*100,1),cagr=round(cagr*100,1),vol=round(vol*100,1),sharpe=round(sharpe,2),mdd=round(mdd*100,1),win=round(win*100,1))

res={}
for mode in ['LO','LS']:
    ms,nav,bnv=run(mode)
    res[mode]={'months':ms,'nav':[round(x,3) for x in nav],'bench':[round(x,3) for x in bnv],
               'metrics':metrics(nav,ms),'bench_metrics':metrics(bnv,ms)}
# 当前持仓（最后一个调仓月）
mi=len(months)-1
sc=[(mom(s,mi),s) for s in PILLAR]; sc=[x for x in sc if x[0] is not None]; sc.sort(reverse=True)
res['current_LO']=[{'code':s,'mom':round(m*100,1),'pillar':PILLAR[s],'beta':BETA.get(s,1),'price':px(s,months[mi])} for m,s in sc[:8]]
groups=defaultdict(list)
for s in PILLAR: groups[PILLAR[s]].append(s)
pairs=[]
for pil,mm in groups.items():
    sc=[(mom(s,mi),s) for s in mm]; sc=[x for x in sc if x[0] is not None]; sc.sort(reverse=True)
    if len(sc)>=3:
        L=sc[0][1];S=sc[-1][1];bl=max(BETA.get(L,1),0.2);bs=max(BETA.get(S,1),0.2)
        pairs.append({'pillar':pil,'long':L,'long_mom':round(sc[0][0]*100,1),'short':S,'short_mom':round(sc[-1][0]*100,1),
                      'w_long':round(bs/(bl+bs),2),'w_short':round(bl/(bl+bs),2),'beta_l':BETA.get(L,1),'beta_s':BETA.get(S,1)})
res['current_pairs']=pairs
res['beta']=BETA
res['asof']=months[-1]
res['span']=[months[0],months[-1]]
json.dump(res,open('../data/bt_result.json','w'),ensure_ascii=False)
print('span',months[0],'..',months[-1],'months',len(months))
for mode in ['LO','LS']:
    print(mode,res[mode]['metrics'],'bench',res[mode]['bench_metrics'])
print('current LO',[(x['code'],x['mom']) for x in res['current_LO']])
print('pairs',pairs)
