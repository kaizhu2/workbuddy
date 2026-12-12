#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""构建港股「公司行动 / 合股拆股」数据: data/stock/equity_actions.json
源: 东方财富港股F10 RPT_HKF10_INFO_EQUITY (CHANGE_DATE / CHANGE_REASON / TOTAL_SHARES)
合股/拆股由「资本重组」+ 相邻股本比例还原(N合1 / 1拆N)。
"""
import json,sys,time,requests,collections,math,os
from concurrent.futures import ThreadPoolExecutor
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))   # lockup/
CACHE = os.path.join(ROOT, "tools", "cache")
_ggt_path = os.path.join(CACHE, "ggt_list.json")
codes=[x["code"] for x in json.load(open(_ggt_path, encoding="utf-8"))]
names={x["code"]:x.get("name") for x in json.load(open(_ggt_path, encoding="utf-8"))}
H={"User-Agent":"Mozilla/5.0 Chrome/126","Referer":"https://emweb.securities.eastmoney.com/"}
def one(code):
    for att in range(3):
        try:
            r=requests.get("https://datacenter.eastmoney.com/securities/api/data/v1/get",headers=H,params=dict(
                reportName="RPT_HKF10_INFO_EQUITY",columns="ALL",pageSize=500,pageNumber=1,
                filter=f'(SECUCODE="{code}.HK")',source="HSF10",client="PC"),timeout=20).json()
            rows=((r.get("result") or {}).get("data")) or []
            return code, rows
        except Exception:
            time.sleep(1)
    return code, None
res={}
with ThreadPoolExecutor(max_workers=12) as ex:
    for i,(c,rows) in enumerate(ex.map(one,codes)):
        if rows is not None: res[c]=rows
        if i%150==0: print("fetch",i,"/",len(codes),flush=True)

def nearest_frac(r):
    """把股本比例转成 N合1 / 1拆N"""
    if r<=0: return None
    if r<1:
        inv=1/r
        n=round(inv)
        if n>=2 and abs(inv-n)/n<0.12: return ("consolidate",n)  # N合1
        return ("consolidate",None)
    else:
        n=round(r)
        if n>=2 and abs(r-n)/n<0.12: return ("split",n)  # 1拆N
        return ("split",None)

# 分类: 哪些事件类型带来锁定期/供给变化
LOCK_TYPES={"配售":"配售股份通常有90天禁售承诺","供股":"供股/包销股份","公开招股":"公开招股股份",
            "代价发行":"收购代价股份,常见锁定承诺","增发":"增发股份,常见锁定","可换股票据":"可转债/票据转股供给",
            "资本化发行":"资本化发行(红股)","红股发行(转增)":"送转股","以股代息":"以股代息新股","超额配售":"超额配售",
            "新股上市":"新股上市"}
out={}
event_count=0
for code,rows in res.items():
    rs=sorted(rows,key=lambda x:(x.get("CHANGE_DATE") or ""))
    evs=[]
    for i,r in enumerate(rs):
        date=(r.get("CHANGE_DATE") or "")[:10]
        reason=(r.get("CHANGE_REASON") or "").strip()
        if not date or not reason: continue
        cur=r.get("TOTAL_SHARES"); prev=rs[i-1].get("TOTAL_SHARES") if i>0 else None
        ratio=round(cur/prev,6) if (cur and prev) else None
        # 合股/拆股: 资本重组 + 比例显著变化
        parts=[p.strip() for p in reason.split(",") if p.strip()]
        ev_type=""; ev_label=""; lock=0; note=""
        if "资本重组" in parts and ratio and (ratio<0.9 or ratio>1.1):
            kind,n=nearest_frac(ratio)
            if kind=="consolidate":
                ev_type="consolidate"; ev_label=(f"{n}合1" if n else "合股")+"（资本重组）"
            else:
                ev_type="split"; ev_label=(f"1拆{n}" if n else "拆股")+"（资本重组）"
            note=f"股本 {prev:,} → {cur:,}（×{ratio}）"
        elif "资本重组" in parts:
            ev_type="restructure"; ev_label="资本重组"; note=f"股本比例×{ratio}" if ratio else ""
        else:
            # 取主类型(第一个)
            primary=parts[0]
            ev_type=primary
            ev_label=primary
            if primary in LOCK_TYPES:
                lock=1; note=LOCK_TYPES[primary]
            if len(parts)>1: note=(note+" · " if note else "")+"同时："+"/".join(parts[1:])
            if ratio and primary in ("配售","增发","供股","公开招股","代价发行","资本化发行","红股发行(转增)","以股代息","可换股票据","新股上市","超额配售"):
                note=(note+" · " if note else "")+f"股本×{ratio}"
        evs.append([date,ev_type,ev_label,lock,ratio,cur,note])
    if evs:
        out[code]={"n":names.get(code,code),"e":evs}
        event_count+=len(evs)

# 精简: 只保留有供给/锁定意义的事件类型
KEEP={"consolidate","split","restructure","配售","供股","公开招股","代价发行","增发","可换股票据",
      "资本化发行","红股发行(转增)","以股代息","新股上市","超额配售"}
out={code:{"n":v["n"],"e":[e for e in v["e"] if e[1] in KEEP]}
     for code,v in out.items() if any(e[1] in KEEP for e in v["e"])}
from collections import Counter
c=Counter(e[1] for v in out.values() for e in v["e"])
print("stocks",len(out),"events",event_count)
print("types",dict(c))
p=os.path.join(ROOT, "data", "stock", "equity_actions.json")
json.dump({"asof":time.strftime("%Y-%m-%d"),"n":len(out),"ev":event_count,"d":out},open(p,"w",encoding="utf-8"),ensure_ascii=False,separators=(",",":"))
import os
print("wrote",p,round(os.path.getsize(p)/1024),"KB")
