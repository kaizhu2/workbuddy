#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""最终打分：单一实现，含因子检验 + 分层检验（修复历史资金强度前视偏差与动态类别门槛）"""
import json, os, sys
import numpy as np
BASE = os.environ.get("ETF_HOME") or os.path.dirname(os.path.abspath(__file__))
P = os.path.join(BASE, "dashboard.json")
D = json.load(open(P)); cats = D["cats"]; keys = [c["key"] for c in cats]; byk = {c["key"]: c for c in cats}

panel = {}
for c in cats:
    px = dict((d, p) for d, p in c["benches"][0]["series"]) if c["benches"] else {}
    amts_arr = c.get("amts") or [c["amt_daily"]] * len(c["dates"])
    panel[c["key"]] = dict(
        raw=px,
        fl=dict(zip(c["dates"], c["flows"])),
        am=dict(zip(c["dates"], amts_arr)),
        amt=c["amt_daily"],
    )

# 统一交易日轴：动态阈值（至少一半类别有当日价格，过滤周末）
min_cats = max(6, len(panel) // 2)
allp = sorted(set.union(*[set(v["raw"]) for v in panel.values()]))
dates = [d for d in allp if sum(1 for v in panel.values() if d in v["raw"]) >= min_cats]
for k, v in panel.items():
    px = {}; last = None
    for d in dates:                      # 前值填充（美股/加密节假日）
        if d in v["raw"]: last = v["raw"][d]
        px[d] = last
    v["px"] = px
print("交易日轴", dates[0], "→", dates[-1], len(dates), "天 (min_cats=%d)" % min_cats)

def zrank(d):
    ks = list(d); n = len(ks)
    if n < 2: return {k: 0.0 for k in ks}
    o = np.argsort(np.argsort([d[k] for k in ks]))
    return {k: float(o[j]) / (n - 1) * 2 - 1 for j, k in enumerate(ks)}

def factors(i):
    out = {}
    for k in keys:
        v = panel[k]; d0 = dates[i]
        p0 = v["px"].get(d0)
        if not p0: continue
        p20 = v["px"].get(dates[i - 20]); p5 = v["px"].get(dates[i - 5]); p60 = v["px"].get(dates[i - 60])
        if not (p20 and p5 and p60): continue
        win = dates[i - 19:i + 1]
        fls = [v["fl"].get(x, 0.0) for x in win]   # 休市日按 0 处理
        ams = [v["am"].get(x, 0.0) for x in win]   # 滚动 20 日实际成交额，消除静态 amt_daily 前视偏差
        t20 = sum(ams) or (v["amt"] * 20)
        ma60 = np.mean([v["px"].get(x) for x in dates[i - 59:i + 1] if v["px"].get(x)])
        out[k] = dict(m20=p0 / p20 - 1, m5=p0 / p5 - 1, fi=sum(fls) / t20 * 100 if t20 else 0.0, dev=p0 / ma60 - 1)
    return out

def fwd(i, h=20):
    j = min(i + h, len(dates) - 1)
    out = {}
    for k in keys:
        a = panel[k]["px"].get(dates[i]); b = panel[k]["px"].get(dates[j])
        if a and b: out[k] = b / a - 1
    return out

# ---- 单因子检验 ----
def csic(getter):
    ics = []; icsh = []
    for i in range(60, len(dates) - 20):
        f = getter(factors(i))
        if len(f) < min_cats: continue
        r = fwd(i)
        ks = [k for k in f if k in r]
        if len(ks) < min_cats: continue
        a = np.argsort(np.argsort([f[k] for k in ks])); b = np.argsort(np.argsort([r[k] for k in ks]))
        ics.append(np.corrcoef(a, b)[0, 1])
        icsh.append(np.corrcoef([f[k] for k in ks], [r[k] for k in ks])[0, 1])
    return float(np.mean(ics)), float(np.mean([x > 0 for x in ics])), float(np.mean(icsh)), len(ics)

def tercile(scoref):
    g = [[], [], []]; spread = []
    for i in range(60, len(dates) - 20):
        f = factors(i)
        if len(f) < min_cats: continue
        r = fwd(i); ks = [k for k in f if k in r]
        if len(ks) < min_cats: continue
        s = scoref(f, ks)
        ks.sort(key=lambda k: s[k]); n = len(ks); seg = n // 3
        parts = [ks[:seg], ks[seg:2 * seg], ks[2 * seg:]]
        means = [np.mean([r[k] for k in p]) for p in parts]
        for j in range(3): g[j].append(means[j])
        spread.append(means[2] - means[0])
    return [round(float(np.mean(x)) * 100, 2) for x in g], round(float(np.mean(spread)) * 100, 2), len(g[2])

FACTORS = {
    "20日动量": lambda f: {k: v["m20"] for k, v in f.items()},
    "5日动量": lambda f: {k: v["m5"] for k, v in f.items()},
    "20日资金强度": lambda f: {k: v["fi"] for k, v in f.items()},
    "偏离MA60": lambda f: {k: v["dev"] for k, v in f.items()},
}
# ---- 组合权重（按单因子 IC 配比；资金强度作轻度反向修正）----
W = dict(m20=.35, m5=.25, fi=-.10, dev=.40)

def scoref(f, ks):
    z20 = zrank({k: f[k]["m20"] for k in ks}); z5 = zrank({k: f[k]["m5"] for k in ks})
    zf = zrank({k: f[k]["fi"] for k in ks}); zd = zrank({k: f[k]["dev"] for k in ks})
    return {k: W["m20"] * z20[k] + W["m5"] * z5[k] + W["fi"] * zf[k] + W["dev"] * zd[k] for k in ks}

def _t(Wt):
    global W
    old = W; W = Wt
    r = tercile(scoref); W = old; return r

META = os.path.join(BASE, "score_meta.json")
DAILY = "--daily" in sys.argv            # 日常只更新数据，不重跑回测（IC / 分层）
prev = json.load(open(META)) if (DAILY and os.path.exists(META)) else None

if prev:
    tab = prev.get("factors", {})
    combo = prev.get("combo", {})
    if combo.get("weights"):
        W = combo["weights"]
    t, sp, npd = combo.get("terc", [0, 0, 0]), combo.get("spread", 0.0), combo.get("periods", 0)
    print(f"[daily] 跳过因子回测，沿用 {prev.get('asof', '—')} 的检验结果：{tab and 'IC 表已保留'}")
else:
    print("=== 单因子（未来20日收益）===")
    tab = {}
    for name, g in FACTORS.items():
        m, w, p, n = csic(g)
        tt, spx, npd = tercile(lambda f, ks, g=g: {k: g(f)[k] for k in ks})
        tab[name] = dict(ic=round(m, 3), win=round(w * 100), pear=round(p, 3), terc=tt, spread=spx)
        print(f"{name:12s} 截面IC={m:+.3f} 为正占比={w*100:3.0f}% 皮尔逊={p:+.3f} 三分组{tt} 价差={spx:+.2f}%")

    for Wt in [dict(m20=.35, m5=.25, fi=-.10, dev=.40), dict(m20=.45, m5=.20, fi=-.10, dev=.25),
               dict(m20=.40, m5=.20, fi=0, dev=.40), dict(m20=.50, m5=.20, fi=-.10, dev=.20),
               dict(m20=.55, m5=.20, fi=-.15, dev=-.10), dict(m20=.30, m5=.20, fi=-.10, dev=.40)]:
        tt, ss, nn = _t(Wt)
        print(f"  {Wt} -> 三分组{tt} 价差{ss:+.2f}% n={nn}")

    t, sp, npd = tercile(scoref)
    print(f"\n组合 {W}\n  三分组未来20日 {t}  多空价差 {sp:+.2f}%  期数 {npd}")
    json.dump(dict(asof=dates[-1], factors=tab,
                   combo=dict(weights=W, terc=t, spread=sp, periods=npd)),
              open(META, "w"), ensure_ascii=False)

# ---- 最新一期 ----
i = len(dates) - 1
f = factors(i); ks = list(f)
s = scoref(f, ks)
rank = sorted(ks, key=lambda k: -s[k])
for j, k in enumerate(rank):
    c = byk[k]; c["score"] = round(s[k], 3); c["srank"] = j + 1
    c["mom20"] = round(f[k]["m20"] * 100, 2); c["mom5"] = round(f[k]["m5"] * 100, 2)
    c["dev60"] = round(f[k]["dev"] * 100, 2)
    v = c["score"]
    c["verdict"], c["tone"] = (("偏多", "up") if v > 0.4 else ("温和偏多", "up") if v > 0.15 else
                               ("偏空", "down") if v < -0.4 else ("温和偏空", "down") if v < -0.15 else ("中性震荡", "flat"))
    c["conf"] = int(round(min(0.85, 0.30 + abs(v) * 0.85) * 100))

D["meta"]["factors"] = tab
D["meta"]["combo"] = dict(weights=W, terc=t, spread=sp, periods=npd)
json.dump(D, open(P, "w"), ensure_ascii=False)
print("\n=== 最新截面 ===")
for j, k in enumerate(rank):
    c = byk[k]
    print(f"#{j+1:2d} {c['short']:8s} score={c['score']:6.2f} {c['verdict']:5s} conf={c['conf']} "
          f"m20={c['mom20']:6.2f}% m5={c['mom5']:6.2f}% fi={c['intensity20']:6.1f}% dev60={c['dev60']:6.2f}%")
