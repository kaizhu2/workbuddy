#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""指标计算 + 研判评分 → dashboard.json"""
import json, math, os
import numpy as np

BASE = os.environ.get("ETF_HOME") or os.path.dirname(os.path.abspath(__file__))
RAW = os.path.join(BASE, "raw.json")
OUT = os.path.join(BASE, "dashboard.json")

def series_map(funds):
    """合并多只ETF的 (date -> flow, amount)"""
    agg = {}
    for f in funds:
        for row in f["series"]:
            d, fl = row[0], row[2]
            a = row[3] if len(row) > 3 else 0.0
            agg.setdefault(d, {"flow": 0.0, "amt": 0.0})
            agg[d]["flow"] += fl
            agg[d]["amt"] += a
    ds = sorted(agg)
    return ds, [round(agg[d]["flow"], 3) for d in ds], {d: agg[d]["amt"] for d in ds}

def bench_stats(series):
    px = [p for _, p in series]
    d = [x for x, _ in series]
    n = len(px)
    def ret(k):
        return (px[-1] / px[-1 - k] - 1) * 100 if n > k else 0.0
    ma = lambda k: float(np.mean(px[-k:])) if n >= k else float(np.mean(px))
    rets = [(px[i] / px[i - 1] - 1) for i in range(1, n)]
    vol = float(np.std(rets[-20:]) * math.sqrt(252) * 100) if len(rets) >= 20 else 0.0
    hi20, lo20 = max(px[-20:]), min(px[-20:])
    hi60, lo60 = max(px[-60:]), min(px[-60:])
    return dict(last=round(px[-1], 2), last_date=d[-1],
                r1=round(ret(1), 2), r5=round(ret(5), 2), r20=round(ret(20), 2),
                r60=round(ret(60), 2), r120=round(ret(120), 2),
                ma20=round(ma(20), 2), ma60=round(ma(60), 2),
                dev20=round((px[-1] / ma(20) - 1) * 100, 2),
                dev60=round((px[-1] / ma(60) - 1) * 100, 2),
                vol20=round(vol, 1), hi20=round(hi20, 2), lo20=round(lo20, 2),
                hi60=round(hi60, 2), lo60=round(lo60, 2))

def squash(x, k=1.0):
    return math.tanh(x * k)

def main():
    raw = json.load(open(RAW))
    cats = []
    for c in raw["cats"]:
        if not c["funds"]:
            continue
        ds, flows, amts = series_map(c["funds"])
        amts_list = [round(amts[d], 3) for d in ds]
        cum = list(np.cumsum(flows).round(2))
        amt_daily = sum(f["amt20"] for f in c["funds"])          # 日均成交额(亿元)
        # 严格按类别自身完整交易日窗口加总，确保与成分股 f1/f5/f20/f60 口径完全一致
        f1 = round(flows[-1], 2)
        f5 = round(sum(flows[-5:]), 2)
        f20 = round(sum(flows[-20:]), 2)
        f60 = round(sum(flows[-60:]), 2)
        turn1 = amts[ds[-1]]
        turn5 = sum(amts[d] for d in ds[-5:])
        turn20 = sum(amts[d] for d in ds[-20:])          # 近20日实际成交额合计
        turn60 = sum(amts[d] for d in ds[-60:])
        intensity1 = f1 / turn1 * 100 if turn1 else 0.0
        intensity5 = f5 / turn5 * 100 if turn5 else 0.0
        intensity20 = f20 / turn20 * 100 if turn20 else 0.0
        intensity60 = f60 / turn60 * 100 if turn60 else 0.0
        accel = intensity5 - intensity20
        pos_days = sum(1 for x in flows[-20:] if x > 0)
        bs = bench_stats(c["bench"][0]["series"]) if c["bench"] else None
        if bs is None:
            bs = dict(last=0, last_date=ds[-1], r1=0, r5=0, r20=0, r60=0, r120=0, ma20=0, ma60=0,
                      dev20=0, dev60=0, vol20=0, hi20=0, lo20=0, hi60=0, lo60=0)
        # ---- 初始评分（后续由 final_score.py 截面标准化覆盖） ----
        s_flow = squash(intensity20 / 15.0)
        s_mom = squash(bs["r20"] / 12.0)
        s_acc = squash(accel / 20.0)
        s_pos = squash(bs["dev20"] / 6.0)
        score = 0.38 * s_flow + 0.24 * s_mom + 0.20 * s_acc + 0.18 * s_pos
        if score > 0.28: verdict, tone = "偏多", "up"
        elif score > 0.10: verdict, tone = "温和偏多", "up"
        elif score < -0.28: verdict, tone = "偏空", "down"
        elif score < -0.10: verdict, tone = "温和偏空", "down"
        else: verdict, tone = "中性震荡", "flat"
        conf = round(min(0.86, 0.34 + abs(score) * 1.05) * 100)
        cats.append(dict(key=c["key"], name=c["name"], short=c["short"], mkt=c["mkt"],
                         dates=ds, flows=[round(x, 2) for x in flows], amts=amts_list, cum=cum,
                         f1=f1, f5=f5, f20=f20, f60=f60,
                         turn1=round(turn1, 1), turn5=round(turn5, 1),
                         turn20=round(turn20, 1), turn60=round(turn60, 1),
                         amt_daily=round(amt_daily, 2),
                         intensity1=round(intensity1, 1), intensity5=round(intensity5, 1),
                         intensity20=round(intensity20, 1), intensity60=round(intensity60, 1),
                         accel=round(accel, 1), pos_days=pos_days, bench=bs,
                         score=round(score, 3), verdict=verdict, tone=tone, conf=conf,
                         funds=[dict(code=f["code"], label=f["label"], px=f["px"], chg1=f["chg1"],
                                     f1=f["flow1"], f5=f["flow5"], f20=f["flow20"], f60=f["flow60"],
                                     amt20=f["amt20"],
                                     flow20avg=round(sum(x[2] for x in f["series"][-20:]) / len(f["series"][-20:]), 2)
                                        if f.get("series") else 0.0) for f in c["funds"]],
                         benches=[dict(code=b["code"], label=b["label"], px=b["px"],
                                       series=b["series"]) for b in c["bench"]]))
    # 横截面排名（资金强度）
    order = sorted(range(len(cats)), key=lambda i: -cats[i]["intensity20"])
    for rank, i in enumerate(order):
        cats[i]["rank"] = rank + 1
    out = dict(meta=dict(generated_at=raw["generated_at"], fx=raw["fx"], live=raw.get("live", {}),
                         n_cats=len(cats)), cats=cats)
    json.dump(out, open(OUT, "w"), ensure_ascii=False)
    for c in cats:
        b = c["bench"]
        print(f"{c['short']:8s} #{c['rank']:2d} f20={c['f20']:9.1f} 强度={c['intensity20']:6.1f}% "
              f"accel={c['accel']:6.1f} 上涨日={c['pos_days']:2d} r20={b['r20']:6.2f}% "
              f"dev20={b['dev20']:6.2f}% score={c['score']:6.2f} {c['verdict']} conf={c['conf']}")
    print("saved", OUT)

if __name__ == "__main__":
    main()
