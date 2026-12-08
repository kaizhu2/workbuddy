#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""把联接基金原始数据加工成看板口径：T+1 对齐 + 季度申赎 + 场外/场内曲线"""
import json, os

BASE = os.environ.get("ETF_HOME") or os.path.dirname(os.path.abspath(__file__))
RAW = os.path.join(BASE, "raw.json")
FD = os.path.join(BASE, "feeder_raw.json")

raw = json.load(open(RAW))
etf_close = {}      # code -> {date: close}
cat_funds = {}      # cat -> [code]
for _c in raw["cats"]:
    cat_funds[_c["key"]] = [f["code"] for f in _c["funds"]]
    for f in _c["funds"]:
        etf_close[f["code"]] = {r[0]: r[1] for r in f["series"]}


def nav_on(nav, date):
    out = None
    for d, v in nav:
        if d <= date:
            out = (d, v)
        else:
            break
    return out


def ret(nav, n=1):
    if len(nav) <= n:
        return 0.0
    a, b = nav[-1 - n][1], nav[-1][1]
    return round((b / a - 1) * 100, 3) if a else 0.0


def etf_ret(code, date, n=1):
    """对应 ETF 在 date 结束的 n 日涨幅 %（严格按交易日 join）"""
    m = etf_close.get(code, {})
    ds = [d for d in sorted(m) if d <= date]
    if len(ds) <= n:
        return None
    a, b = m[ds[-1 - n]], m[ds[-1]]
    return round((b / a - 1) * 100, 3) if a else None


def etf_norm(code, dates):
    m = etf_close.get(code, {})
    ds = [d for d in sorted(m) if d <= dates[-1]]
    if len(ds) < 2:
        return {}
    base = m[ds[0]]
    return {d: m[d] / base * 100 for d in ds if base}


def qdays(qtrend):
    """最近一个季度的交易日数（用于把季度净申购摊成日均）"""
    if len(qtrend) < 2:
        return 60
    q0, q1 = qtrend[-2][0], qtrend[-1][0]
    n = sum(1 for d in MASTER_REF if q0 < d <= q1)
    return n or 60


MASTER_REF = []


def build(master):
    global MASTER_REF
    MASTER_REF = master
    fds = json.load(open(FD))
    bycat, navmap = {}, {}
    for f in fds:
        nav = f["nav"]
        if len(nav) < 30:
            continue
        navmap[f["code"]] = nav
        nav_date = nav[-1][0]
        scale = f["scale"][-1] if f["scale"] else [None, 0.0]
        qcat, qsub, qred, qsh = f["qcat"], f["qsub"], f["qred"], f["qshare"]
        qtrend = []
        for i, q in enumerate(qcat):
            s = qsub[i] if i < len(qsub) else 0.0
            r = qred[i] if i < len(qred) else 0.0
            p = nav_on(nav, q)
            nv = p[1] if p else nav[-1][1]
            qtrend.append([q, round((s - r) * nv, 2), round(s - r, 3)])
        last_q = qtrend[-1] if qtrend else [None, 0.0, 0.0]
        prev_q = qtrend[-2] if len(qtrend) > 1 else [None, 0.0, 0.0]
        # 与自身目标 ETF 对比（同一净值日），偏差主要来自仓位不足 100% 与现金拖累
        e1 = etf_ret(f["etf"], nav_date, 1)
        e20 = etf_ret(f["etf"], nav_date, 20)
        bycat.setdefault(f["cat"], []).append(dict(
            code=f["code"], name=f["name"], etf=f["etf"],
            nav=round(nav[-1][1], 4), nav_date=nav_date,
            chg1=ret(nav, 1), chg5=ret(nav, 5), chg20=ret(nav, 20),
            etf_chg1=e1, dev1=round((ret(nav, 1) - e1) * 100, 1) if e1 is not None else 0.0,
            dev20=round((ret(nav, 20) - e20) * 100, 1) if e20 is not None else 0.0,
            scale=round(scale[1], 2), scale_date=scale[0],
            q_end=last_q[0], qflow=last_q[1], qshare_flow=last_q[2],
            qflow_prev=prev_q[1], qtrend=qtrend[-4:],
            qsub=round(qsub[-1], 2) if qsub else 0.0,
            qred=round(qred[-1], 2) if qred else 0.0,
            total_share=round(qsh[-1], 2) if qsh else 0.0,
        ))

    out_cats = {}
    for cat, arr in bycat.items():
        arr.sort(key=lambda x: -x["scale"])
        nav_date = max(x["nav_date"] for x in arr)
        same = [x for x in arr if x["nav_date"] == nav_date]
        wsum = sum(x["scale"] for x in same) or 1.0
        out_cats[cat] = dict(
            key=cat, n=len(arr), nav_date=nav_date,
            scale=round(sum(x["scale"] for x in arr), 2),
            scale_date=arr[0]["scale_date"], q_end=arr[0]["q_end"],
            qflow=round(sum(x["qflow"] for x in arr), 2),
            qflow_prev=round(sum(x["qflow_prev"] for x in arr), 2),
            qtrend=[[arr[0]["qtrend"][i][0],
                     round(sum(a["qtrend"][i][1] for a in arr if len(a["qtrend"]) > i), 2)]
                    for i in range(len(arr[0]["qtrend"]))],
            qdays=qdays(arr[0]["qtrend"]),
            q_start=arr[0]["qtrend"][-2][0] if len(arr[0]["qtrend"]) > 1 else None,
            chg1=round(sum(x["chg1"] * x["scale"] for x in same) / wsum, 2),
            etf_chg1=round(sum((x["etf_chg1"] or 0) * x["scale"] for x in same) / wsum, 2),
            dev1=round(sum(x["dev1"] * x["scale"] for x in same) / wsum, 1),
            chg20=round(sum(x["chg20"] * x["scale"] for x in same) / wsum, 2),
            dev20=round(sum(x["dev20"] * x["scale"] for x in same) / wsum, 1),
            funds=arr,
        )

    mkt = {}
    for cat, c in out_cats.items():
        m = "HK" if cat.startswith("hk") else "CN"
        d = mkt.setdefault(m, dict(scale=0.0, qflow=0.0, qflow_prev=0.0, n=0, cats=[]))
        d["scale"] += c["scale"]; d["qflow"] += c["qflow"]
        d["qflow_prev"] += c["qflow_prev"]; d["n"] += c["n"]
        d["cats"].append(cat)
    for m in mkt:
        for k in ("scale", "qflow", "qflow_prev"):
            mkt[m][k] = round(mkt[m][k], 2)

    # 场外净值指数 vs 对应场内 ETF 指数（近 60 个交易日，按日期 join）
    curves = {}
    dates = master[-60:]
    for m, info in mkt.items():
        acc_n, acc_e = {d: [] for d in dates}, {d: [] for d in dates}
        for cat in info["cats"]:
            for f in out_cats[cat]["funds"][:3]:
                nav = navmap.get(f["code"])
                base = nav_on(nav, dates[0])
                en = etf_norm(f["etf"], dates)
                if not base or not en:
                    continue
                e0 = en.get(dates[0]) or list(en.values())[0]
                for d in dates:
                    p = nav_on(nav, d)
                    if p:
                        acc_n[d].append(p[1] / base[1] * 100)
                    if d in en:
                        acc_e[d].append(en[d] / e0 * 100)
        curves[m] = dict(
            dates=dates,
            nav=[round(sum(v) / len(v), 2) if v else None for v in acc_n.values()],
            etf=[round(sum(v) / len(v), 2) if v else None for v in acc_e.values()],
        )

    lag = 0
    if master and out_cats:
        allnav = max(c["nav_date"] for c in out_cats.values())
        lag = sum(1 for d in master if d > allnav)
    return out_cats, mkt, curves, lag


if __name__ == "__main__":
    import sys
    md = json.load(open(sys.argv[1]))
    c, m, cv, lag = build(md)
    for k, v in c.items():
        print(f"{k:10s} n={v['n']} scale={v['scale']:8.1f} q={v['qflow']:7.1f} "
              f"prev={v['qflow_prev']:7.1f} chg1={v['chg1']:+.2f} etf={v['etf_chg1']:+.2f} "
              f"dev1={v['dev1']:+.1f}bp dev20={v['dev20']:+.1f}bp")
    print(m)
    print("lag", lag)
    print("curve CN nav/etf tail", cv["CN"]["nav"][-3:], cv["CN"]["etf"][-3:])
