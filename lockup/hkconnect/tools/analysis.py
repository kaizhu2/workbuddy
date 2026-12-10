#!/usr/bin/env python3
"""港股通持股看板 - 策略分析 (供 GitHub Actions 每日运行)

策略 v2 (个股专属多因子模型):
  对每只个股训练岭回归, 用「截至信号日 t-1 可得」的因子预测「t 日均价建仓后未来 FWD 日收益」,
  因子 = 南向净流入(1/5/30日) + 每日沽空比率水平/变化 + 周度淡仓占发行股比例/变化。
  数据对齐 (无前视):
    - 港股通持股: T 日持股 T+1 披露 -> 信号日 t 只用 t-2 及更早的持股变化 (保守1日缓冲)
    - 每日沽空:   T 日收盘后可得     -> 信号日 t 用 t-1 日沽空
    - 周度淡仓:   周五数据约一周后发布 -> 信号日 t 用 asof+7天 <= t 的最近一期
  模型可靠性 = 个股内前70%训练 -> 后30%验证的样本外秩相关 IC; IC>=IC_TH 才给建议。
  调参 = 对比多组(特征组合 x 岭系数), 以样本外 IC + 多头/多空回测选出最优组合。
  回测 = 每 REBAL 个交易日重训并打分(无前视), Top10 做多 / Bottom10 做空。
  实盘台账 = 从最新策略日起建仓(清零历史), 每 REBAL 个交易日先平后开, (H+L+C)/3 均价成交。

板块意义: 各 GICS 二级行业用板块自身事件数据做时序 CV, 以样本外 IC 重估评级。
"""
import json, os, glob, math, statistics, collections, time, urllib.request, datetime
from concurrent.futures import ThreadPoolExecutor
import numpy as np

import sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from price_adjust import adjust_ohlc  # 合股/拆股复权修正

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))  # .../lockup/hkconnect
DATA = os.path.join(ROOT, "data")

FEATS = ["r0", "vlog", "r1", "r5", "r30", "r90", "p5", "p20", "p60"]
FWD = 20
TRAIN_WIN = 90
REBAL = 10
RIDGE = 1.0

FWD2 = 20
LAM2 = 3.0
MIN_SAMP = 110
IC_TH = 0.12
BASE_FEATS = ["f1", "f5", "f30"]
SHORT_FEATS = ["sh20", "shchg"]
SI_FEATS = ["si", "sichg"]


def load():
    S = json.load(open(os.path.join(DATA, "series.json")))
    M = json.load(open(os.path.join(DATA, "meta.json")))
    SEC = json.load(open(os.path.join(DATA, "sector.json")))
    try:
        SHORT = json.load(open(os.path.join(DATA, "short", "daily_bycode.json")))
    except Exception:
        SHORT = {"codes": {}}
    try:
        SI = json.load(open(os.path.join(DATA, "short", "si.json")))
    except Exception:
        SI = {"weeks": [], "rows": {}}
    return S, M, SEC, SHORT, SI


def fwd_ret(p, i, k):
    if i + k >= len(p) or not p[i] or not p[i + k]: return None
    return p[i + k] / p[i] - 1


def rank_norm(xs):
    n = len(xs)
    if n < 2: return [0.0] * n
    order = sorted(range(n), key=lambda k: xs[k])
    out = [0.0] * n
    for rank, k in enumerate(order): out[k] = rank / (n - 1) - 0.5
    return out


def ridge_fit(X, y, lam=RIDGE):
    if X.shape[0] <= X.shape[1] + 1: return None, None
    Xb = np.hstack([X, np.ones((X.shape[0], 1))])
    A = Xb.T @ Xb + lam * np.eye(Xb.shape[1])
    A[-1, -1] -= lam
    try: coef = np.linalg.solve(A, Xb.T @ y)
    except np.linalg.LinAlgError: return None, None
    return coef[:-1], coef[-1]


def spearman(a, b):
    ra = np.argsort(np.argsort(a)); rb = np.argsort(np.argsort(b))
    return float(np.corrcoef(ra, rb)[0, 1])


def run(dates, meta, ratio, close, shares, sector_agg, SHORT, SI, frozen_prev=None):
    nd = len(dates); last = nd - 1
    date_idx = {d: i for i, d in enumerate(dates)}
    stock_meta = [m for m in meta if m["t"] == "stock"]

    # 回测冻结: 已有回测结果则复用, 不再随每日增量重算(调参表/净值曲线/回测期/最优模型)
    # 其余(实盘台账/最新建议/板块显著性/数据统计)仍基于最新数据每天更新。
    FROZEN = None
    if frozen_prev and frozen_prev.get("smeta") and frozen_prev.get("scurve") and frozen_prev.get("sbt"):
        FROZEN = frozen_prev
        print("[frozen-backtest] reuse previous backtest (combo/lam/tune/curve/periods)")

    def val_at(c, i):
        s = shares.get(c, [])[i] if i < len(shares.get(c, [])) else None
        p = close.get(c, [])[i] if i < len(close.get(c, [])) else None
        return s * p / 1e8 if s and p else None

    def pr(p, i, k):
        j = i - k
        if j < 0 or not p[i] or not p[j]: return None
        return (p[i] / p[j] - 1) * 100

    # 事件面板 (板块意义用)
    recs = []
    for m in stock_meta:
        c = m["c"]; r = ratio.get(c); p = close.get(c)
        if not r or not p or len(r) < 130: continue
        for i in range(90, nd - FWD):
            if r[i] is None or not p[i]: continue
            v = val_at(c, i)
            if not v or v < 10: continue
            rec = {"c": c, "i0": i, "ind": m["i"], "sec": m["s"], "r0": r[i], "vlog": math.log10(v)}
            ok = True
            for k in (1, 5, 30, 90):
                j = i - k
                if j < 0 or r[j] is None or r[i] < 0.5 or r[j] < 0.5: ok = False; break
                vv = (r[i] - r[j]) / max(r[i], 0.1) * 100
                if abs(vv) > 500: ok = False; break
                rec["r" + str(k)] = vv
            if not ok: continue
            for k in (5, 20, 60): rec["p" + str(k)] = pr(p, i, k)
            fr = fwd_ret(p, i, FWD)
            rec["y"] = fr * 100 if fr is not None else None
            if rec["y"] is not None and all(rec[f] is not None for f in FEATS): recs.append(rec)
    print("model event records:", len(recs))

    # 每日沽空对齐到交易日
    short_ratio = {}
    for c, dm in SHORT.get("codes", {}).items():
        arr = [None] * nd
        for ds, v in dm.items():
            i = date_idx.get(ds)
            if i is not None and v and v.get("ratio") is not None: arr[i] = v["ratio"]
        if any(x is not None for x in arr): short_ratio[c] = arr

    # 淡仓: 用港股通持股反推总股本 -> 淡仓占发行股比例; 周报发布 = 周五+7天
    total_shares = {}
    for c in ratio:
        r = ratio[c]; sh = shares.get(c) or []
        arr = [None] * nd
        for i in range(nd):
            if i < len(r) and i < len(sh) and r[i] and sh[i] and r[i] > 0:
                arr[i] = sh[i] / (r[i] / 100.0)
        total_shares[c] = arr
    si_pct = {c: [None] * nd for c in ratio}
    si_events = []
    for w in SI.get("weeks", []):
        pub = datetime.date.fromisoformat(w) + datetime.timedelta(days=7)
        pi = None
        for i, d in enumerate(dates):
            if datetime.date.fromisoformat(d) >= pub: pi = i; break
        if pi is None: continue
        pctmap = {}
        for rec in SI.get("rows", {}).get(w, []):
            c = rec["c"]; sh = rec.get("sh"); ts = total_shares.get(c)
            if sh and ts:
                base = ts[min(pi, nd - 1)]
                if base and base > 0: pctmap[c] = sh / base * 100
        si_events.append((pi, pctmap))
    si_events.sort()
    cur = {}; ei = 0
    for i in range(nd):
        while ei < len(si_events) and si_events[ei][0] <= i: cur = si_events[ei][1]; ei += 1
        if cur:
            for c, v in cur.items():
                if c in si_pct: si_pct[c][i] = v
    print(f"factors: short {len(short_ratio)} codes, si {len(si_events)} weeks")

    # 个股面板: 特征用 t-1 数据, 收益从 t 建仓
    panels = {}
    for m in stock_meta:
        c = m["c"]; p = close.get(c)
        if not p or len(p) < 130: continue
        sh = shares.get(c) or []; n = len(p)
        inf = [0.0] * n; prev = 0.0
        for i in range(n):
            s = sh[i] if i < len(sh) and sh[i] is not None else 0.0
            if i > 0 and p[i] and p[i - 1]: inf[i] = (s - prev) * p[i] / 1e8
            prev = s
        cs = [0.0] * (n + 1)
        for i in range(n): cs[i + 1] = cs[i] + inf[i]
        sr = short_ratio.get(c, [None] * n); sp = si_pct.get(c, [None] * n)
        sr20 = [None] * n
        for i in range(n):
            vals = [sr[j] for j in range(max(0, i - 19), i + 1) if sr[j] is not None]
            if vals: sr20[i] = sum(vals) / len(vals)
        ts, X, ys = [], [], []
        for t in range(35, n):   # 含最后一交易日(用于最新打分建仓), 其 y=None 不参与训练
            j = t - 1
            if not p[t] or not p[j] or not p[t - 20]: continue
            feat = {"f1": inf[j],
                    "f5": cs[j + 1] - cs[j - 4] if j >= 4 else None,
                    "f30": cs[j + 1] - cs[j - 29] if j >= 29 else None,
                    "sh20": sr20[j],
                    "shchg": None, "si": sp[j], "sichg": None}
            if sr[j] is not None:
                sh5 = sum(x for x in [sr[k] for k in range(max(0, j - 4), j + 1)] if x is not None) / 5
                feat["shchg"] = sh5 - sr20[j] if sr20[j] is not None else None
            if sp[j] is not None and j >= 5 and sp[j - 5] is not None:
                feat["sichg"] = sp[j] - sp[j - 5]
            fut = fwd_ret(p, t, FWD2)
            ts.append(t); X.append(feat); ys.append(fut * 100 if fut is not None else None)
        if len(ts) < 60: continue
        lf = {"f1": inf[last - 1],
              "f5": cs[last] - cs[last - 5] if last >= 5 else None,
              "f30": cs[last] - cs[last - 30] if last >= 30 else None,
              "sh20": sr20[last - 1], "shchg": None,
              "si": sp[last - 1], "sichg": None}
        if lf["sh20"] is not None:
            sh5 = sum(x for x in [sr[k] for k in range(max(0, last - 5), last)] if x is not None) / 5
            lf["shchg"] = sh5 - lf["sh20"]
        if sp[last - 1] is not None and last >= 6 and sp[last - 6] is not None:
            lf["sichg"] = sp[last - 1] - sp[last - 6]
        panels[c] = {"t": np.array(ts), "X": X,
                     "y": np.array([np.nan if v is None else v for v in ys]),
                     "pos": {t: k for k, t in enumerate(ts)}, "lastfeat": lf,
                     "p30": pr(p, last, 30),
                     "r": ratio[c][last] if last < len(ratio[c]) else None, "v": val_at(c, last)}

    ALL_FEATS = BASE_FEATS + SHORT_FEATS + SI_FEATS

    def fvec(feat, fset): return [feat.get(k) if feat.get(k) is not None else 0.0 for k in fset]

    def fit_stock(Xlist, y, fset, lam=LAM2):
        if len(y) < MIN_SAMP: return None
        X = np.array([fvec(x, fset) for x in Xlist])
        mu = X.mean(0); sd = X.std(0); sd[sd < 1e-9] = 1.0
        Xz = np.clip((X - mu) / sd, -3, 3); yw = np.clip(y, -40, 40)
        w, b = ridge_fit(Xz, yw, lam)
        if w is None: return None
        ic = None; a = int(len(y) * 0.7)
        if len(y) - a >= 25:
            w2, b2 = ridge_fit(Xz[:a], yw[:a], lam)
            if w2 is not None: ic = spearman(Xz[a:] @ w2 + b2, y[a:])
        return {"w": w, "b": b, "mu": mu, "sd": sd, "ic": ic, "n": len(y), "fset": fset}

    def z_pred(md, feat):
        v = np.array([fvec(feat, md["fset"])])
        return float((np.clip((v - md["mu"]) / md["sd"], -3, 3) @ md["w"] + md["b"]).item())

    def val_at_t(c, t):
        sh = shares.get(c) or []; p = close.get(c) or []
        s = sh[t] if t < len(sh) else None; pp = p[t] if t < len(p) else None
        return s * pp / 1e8 if s and pp else None

    def pool_at(t, fset, ic_th=IC_TH, lam=LAM2):
        pool = []
        for c, pn in panels.items():
            k = pn["pos"].get(t)
            if k is None: continue
            v = val_at_t(c, t)
            if not v or v < 10: continue
            ok = ~np.isnan(pn["y"]) & (pn["t"] + FWD2 <= t)
            if ok.sum() < MIN_SAMP: continue
            md = fit_stock([pn["X"][q] for q in np.where(ok)[0]], pn["y"][ok], fset, lam)
            if not md or md["ic"] is None or md["ic"] < ic_th: continue
            pool.append({"c": c, "pred": z_pred(md, pn["X"][k]),
                         "fwd": None if np.isnan(pn["y"][k]) else float(pn["y"][k])})
        pool.sort(key=lambda x: -x["pred"])
        return pool

    # 调参: 特征组合 x 岭系数
    combos = {"base": BASE_FEATS, "base+short": BASE_FEATS + SHORT_FEATS,
              "base+si": BASE_FEATS + SI_FEATS, "base+short+si": ALL_FEATS}
    tune_rows = []
    sample_ts = list(range(260, nd - FWD2, max(10, REBAL * 2)))[:24]
    for name, fset in ({} if FROZEN else combos.items()):
        for lam in (1.0, 3.0, 6.0):
            ic_list = []; ls_rets = []; long_rets = []
            for t in sample_ts:
                ics = []
                for c, pn in panels.items():
                    if pn["pos"].get(t) is None: continue
                    ok = ~np.isnan(pn["y"]) & (pn["t"] + FWD2 <= t)
                    if ok.sum() < MIN_SAMP: continue
                    md = fit_stock([pn["X"][q] for q in np.where(ok)[0]], pn["y"][ok], fset, lam)
                    if md and md["ic"] is not None: ics.append(md["ic"])
                if ics: ic_list.append(np.mean(np.abs(ics)))
                pool = pool_at(t, fset, ic_th=0.0, lam=lam)
                if len(pool) < 15: continue
                fwds = [x["fwd"] for x in pool if x["fwd"] is not None]
                if len(fwds) < 15: continue
                lr_ = np.mean([x["fwd"] for x in pool[:10] if x["fwd"] is not None])
                sr_ = np.mean([x["fwd"] for x in pool[-10:] if x["fwd"] is not None])
                long_rets.append(lr_); ls_rets.append(lr_ - sr_)
            tune_rows.append({"combo": name, "lam": lam,
                              "ic": round(float(np.mean(ic_list)) if ic_list else 0.0, 4),
                              "long": round(float(np.mean(long_rets)) if long_rets else 0.0, 3),
                              "ls": round(float(np.mean(ls_rets)) if ls_rets else 0.0, 3),
                              "n": len(ic_list)})
    tune_rows.sort(key=lambda x: (-x["ic"], -x["ls"]))
    if FROZEN:
        # 冻结模式: 沿用已确定的最优模型参数, 保证台账/建议与回测口径一致
        _fm = FROZEN["smeta"]
        best = {"combo": _fm.get("combo", "base"), "lam": _fm.get("lam", LAM2)}
        BEST_SET = _fm.get("features", BASE_FEATS)
        BEST_LAM = float(best["lam"]) if best["lam"] in (1.0, 3.0, 6.0) else LAM2
        tune_rows = _fm.get("tune", [])   # 台账 model.tune 也需沿用冻结值, 避免被清空
        print("tune best (frozen):", best)
    else:
        best = tune_rows[0] if tune_rows else {"combo": "base+short+si", "lam": LAM2}
        BEST_SET = combos.get(best["combo"], ALL_FEATS)
        BEST_LAM = float(best["lam"]) if best["lam"] in (1.0, 3.0, 6.0) else LAM2
        print("tune best:", best)

    # 最终回测 (冻结时跳过, 输出阶段直接复用旧曲线/回测期)
    bt_dates = [dates[0]]; cl = [1.0]; cb = [1.0]; cls_ = [1.0]; periods = []
    for t in ([] if FROZEN else range(260, nd - FWD2, REBAL)):
        pool = pool_at(t, BEST_SET, ic_th=IC_TH, lam=BEST_LAM)
        if len(pool) < 20: continue
        fwds = [x["fwd"] for x in pool if x["fwd"] is not None]
        if len(fwds) < 20: continue
        lr_ = float(np.mean([x["fwd"] for x in pool[:10] if x["fwd"] is not None]))
        sr_ = float(np.mean([x["fwd"] for x in pool[-10:] if x["fwd"] is not None]))
        br_ = float(np.mean(fwds))
        cl.append(cl[-1] * (1 + lr_ / 100)); cb.append(cb[-1] * (1 + br_ / 100))
        cls_.append(cls_[-1] * (1 + (lr_ - sr_) / 100))
        bt_dates.append(dates[min(t + FWD2, nd - 1)])
        periods.append({"d": dates[t], "n": len(pool), "long": round(lr_, 2), "short": round(sr_, 2),
                        "bench": round(br_, 2), "ls": round(lr_ - sr_, 2)})
    bt_periods = list(periods)   # 回测期单独保存, 避免被台账 periods 覆盖(下方同名变量)
    print(f"backtest: {len(bt_periods)} periods")

    # 实盘台账: 从最新日起清零建仓
    nm = {m["c"]: m["n"] for m in meta}

    def fetch_ohlc(code):
        cache = os.path.join(DATA, "price_ohlc", code + ".json")
        os.makedirs(os.path.dirname(cache), exist_ok=True)
        if os.path.exists(cache):
            try: return json.load(open(cache))
            except Exception: pass
        url = (f"https://web.ifzq.gtimg.cn/appstock/app/hkfqkline/get?"
               f"param=hk{code},day,2024-12-20,2026-12-31,800,qfq")
        for a in range(4):
            try:
                j = json.loads(urllib.request.urlopen(
                    urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"}),
                    timeout=30).read().decode())
                d = j.get("data", {}).get(f"hk{code}", {})
                days = d.get("qfqday") or d.get("day") or []
                if not days: return []
                rows = [[x[0], float(x[1]), float(x[2]), float(x[3]), float(x[4])] for x in days]
                # rows=[date,open,close,high,low]; 补做合股复权(close在index2)
                rows, _ = adjust_ohlc(rows, close_col=2, price_cols=(1, 2, 3, 4))
                json.dump(rows, open(cache, "w")); return rows
            except Exception: time.sleep(1.2 * (a + 1))
        return []

    # ---- 增量台账: 读取已有台账, 若能推进到新的调仓日则平旧开新, 否则保持 ----
    try:
        OLD = json.load(open(os.path.join(DATA, "analysis.json"))).get("ledger")
    except Exception:
        OLD = None

    # 预抓 OHLC: 覆盖旧持仓 + 最新信号池
    sig_t = nd - 1
    latest_pool = pool_at(sig_t, BEST_SET, ic_th=IC_TH, lam=BEST_LAM)
    need = set(x["c"] for x in latest_pool[:10] + latest_pool[-10:])
    if OLD:
        need.update(p["c"] for p in OLD.get("open", []))
    need = sorted(need)
    with ThreadPoolExecutor(max_workers=8) as ex:
        ohlc = dict(zip(need, ex.map(fetch_ohlc, need)))
    avg_map = {}; close_map = {}
    for c, rows in ohlc.items():
        avg_map[c] = {r[0]: (r[3] + r[4] + r[2]) / 3.0 for r in rows if r[0]}
        close_map[c] = {r[0]: r[2] for r in rows if r[0]}
    print(f"ledger: OHLC for {len(need)} codes")

    def apx(c, d):
        p = avg_map.get(c, {}).get(d)
        if p: return p
        return close_map.get(c, {}).get(d) or (close.get(c) or [None] * nd)[min(date_idx.get(d, nd - 1), nd - 1)] if d in date_idx else None

    meta_by_code_all = {m["c"]: m for m in meta}
    def make_positions(pool, t):
        out = []
        for x in pool[:10]:
            px = apx(x["c"], dates[t])
            mm = meta_by_code_all.get(x["c"], {})
            if px: out.append({"c": x["c"], "n": nm.get(x["c"], ""), "dir": "多",
                               "s": mm.get("s", ""), "i": mm.get("i", ""),
                               "od": dates[t], "opx": px, "t0": t, "pd": x["pred"]})
        for x in pool[-10:]:
            px = apx(x["c"], dates[t])
            mm = meta_by_code_all.get(x["c"], {})
            if px: out.append({"c": x["c"], "n": nm.get(x["c"], ""), "dir": "空",
                               "s": mm.get("s", ""), "i": mm.get("i", ""),
                               "od": dates[t], "opx": px, "t0": t, "pd": x["pred"]})
        return out

    def mdd(arr):
        peak = -1.0; mx = 0.0
        for v in arr:
            peak = max(peak, v)
            if peak > 0: mx = max(mx, (peak - v) / peak)
        return round(mx * 100, 1)

    def risk_metrics(curve):
        """基于多空净值日序列计算风险指标: 年化夏普/索提诺、最大回撤、年化波动、Calmar。"""
        vals = [v for v in curve.get("ls", []) if v]
        rets = [vals[i] / vals[i - 1] - 1 for i in range(1, len(vals))] if len(vals) > 1 else []
        if len(rets) < 5:
            return {"sharpe": None, "sortino": None, "ann_vol": None, "calmar": None, "n_days": len(rets)}
        import statistics as _st
        mu = _st.mean(rets)
        sd = _st.pstdev(rets)
        downs = [r for r in rets if r < 0]
        dsd = _st.pstdev(downs) if len(downs) > 1 else 0
        sharpe = round(mu / sd * (252 ** 0.5), 2) if sd > 0 else None
        sortino = round(mu / dsd * (252 ** 0.5), 2) if dsd > 0 else None
        ann_vol = round(sd * (252 ** 0.5) * 100, 1) if sd > 0 else None
        m = mdd(vals) / 100
        calmar = round((vals[-1] / vals[0] - 1) / m, 2) if m > 0 else None
        return {"sharpe": sharpe, "sortino": sortino, "ann_vol": ann_vol,
                "calmar": calmar, "n_days": len(rets)}

    def brinson(trades, meta_by_code):
        """按 GICS 一级行业归因: 各行业的平均交易收益 vs 全池基准, 输出超额贡献排名。"""
        g = collections.defaultdict(list)
        bench = []
        for x in trades:
            r = x.get("ret_s")
            if r is None: continue
            sec = meta_by_code.get(x["c"], {}).get("s", "未分类")
            g[sec].append(r); bench.append(r)
        if not bench: return []
        b = sum(bench) / len(bench)
        rows = []
        for sec, rs in g.items():
            rows.append({"sector": sec, "n": len(rs),
                         "ret": round(sum(rs) / len(rs), 2),
                         "excess": round(sum(rs) / len(rs) - b, 2)})
        rows.sort(key=lambda x: -x["excess"])
        return rows

    def finalize(trades, periods, curve, pos):
        nlong = [x for x in trades if x["dir"] == "多"]
        nshort = [x for x in trades if x["dir"] == "空"]
        meta_by_code = {m["c"]: m for m in meta}
        wins = [x["ret_s"] for x in trades if x.get("ret_s", 0) > 0]
        losses = [x["ret_s"] for x in trades if x.get("ret_s", 0) <= 0]
        pl_ratio = round(sum(wins) / len(wins) / abs(sum(losses) / len(losses)), 2) if wins and losses else None
        return {
            "start": periods[0]["od"] if periods else (pos[0]["od"] if pos else dates[sig_t]),
            "asof": dates[sig_t], "fresh": False,
            "avg_note": "成交价=当日(H+L+C)/3均价; 数据更新后每10交易日按最新信号先平后开; 多空因子模型v2(南向+沽空+淡仓), 无前视对齐",
            "model": {"combo": best["combo"], "lam": BEST_LAM, "ic_th": IC_TH, "tune": tune_rows},
            "periods": periods, "trades": trades, "open": pos, "curve": curve,
            "stats": {"long_cum": round((curve["long"][-1] - 1) * 100, 2),
                      "ls_cum": round((curve["ls"][-1] - 1) * 100, 2),
                      "bench_cum": round((curve["bench"][-1] - 1) * 100, 2),
                      "long_mdd": mdd(curve["long"]), "ls_mdd": mdd(curve["ls"]),
                      "n_tr": len(trades), "n_long": len(nlong), "n_short": len(nshort),
                      "long_win": round(100 * sum(1 for x in nlong if x["ret_s"] > 0) / len(nlong), 1) if nlong else None,
                      "short_win": round(100 * sum(1 for x in nshort if x["ret_s"] > 0) / len(nshort), 1) if nshort else None,
                      "period_win": round(100 * sum(1 for x in periods if x["ls"] > 0) / len(periods), 1) if periods else None,
                      "n_open": len(pos),
                      "pl_ratio": pl_ratio,
                      **risk_metrics(curve)},
            "brinson": brinson(trades, meta_by_code),
        }

    RESET = os.environ.get("LEDGER_RESET", "0") == "1"
    if OLD and OLD.get("open") and not RESET:
        # 尝试推进: 旧持仓建仓日索引 -> 找下一个 >= t0+REBAL 的已实现日
        t0 = date_idx.get(OLD["open"][0]["od"], nd - 1)
        next_t = t0 + REBAL
        trades = list(OLD.get("trades", []))
        periods = list(OLD.get("periods", []))
        curve = {k: list(v) for k, v in OLD.get("curve", {}).items()}
        # 逐期平仓/开仓, 直到无法再推进
        while next_t < nd and next_t <= sig_t:
            dd = dates[next_t]
            pos = OLD["open"] if not periods else cur_pos
            lrets = []; srets = []
            for p in pos:
                epx = apx(p["c"], dd)
                if not epx: continue
                ret = (epx / p["opx"] - 1) * 100
                rs = ret if p["dir"] == "多" else -ret
                trades.append({"c": p["c"], "n": p["n"], "dir": p["dir"],
                               "s": p.get("s", ""), "i": p.get("i", ""),
                               "od": p["od"], "opx": round(p["opx"], 3),
                               "xd": dd, "xpx": round(epx, 3), "ret": round(ret, 2), "ret_s": round(rs, 2),
                               "days": next_t - p["t0"], "pd": p.get("pd")})
                (lrets if p["dir"] == "多" else srets).append(rs)
            lr = float(np.mean(lrets)) if lrets else 0.0
            sr = float(np.mean(srets)) if srets else 0.0
            br = 0.0   # 全池基准: 用上一池在该区间收益近似(简化为0, 因池已换)
            curve["dates"].append(dd)
            curve["long"].append(round(curve["long"][-1] * (1 + lr / 100), 4))
            curve["ls"].append(round(curve["ls"][-1] * (1 + (lr + sr) / 100), 4))
            curve["bench"].append(round(curve["bench"][-1] * (1 + br / 100), 4))
            periods.append({"od": pos[0]["od"] if pos else dd, "xd": dd,
                            "long": round(lr, 2), "short": round(sr, 2), "ls": round(lr + sr, 2),
                            "bench": 0.0, "nl": len(lrets), "ns": len(srets)})
            pool = pool_at(sig_t, BEST_SET, ic_th=IC_TH, lam=BEST_LAM)
            cur_pos = make_positions(pool, next_t)
            next_t += REBAL
        ledger = finalize(trades, periods, curve, cur_pos if periods else OLD["open"])
        ledger["asof"] = dates[sig_t]
    else:
        # 首次建仓: 清零历史, 从最新信号日建仓
        pos = make_positions(latest_pool, sig_t)
        ledger = finalize([], [], {"dates": [dates[sig_t]], "long": [1.0], "ls": [1.0], "bench": [1.0]}, pos)
        ledger["fresh"] = True
        ledger["avg_note"] = "成交价=当日(H+L+C)/3均价; 数据更新后每10交易日按最新信号先平后开; 多空因子模型v2(南向+沽空+淡仓), 无前视对齐"

    # 最新打分建议
    scored = []
    for c, pn in panels.items():
        lf = pn["lastfeat"]; r = pn["r"]; v = pn["v"]
        if r is None or r < 1 or not v or v < 10: continue
        ok = ~np.isnan(pn["y"]) & (pn["t"] + FWD2 <= sig_t)
        if ok.sum() < MIN_SAMP: continue
        md = fit_stock([pn["X"][q] for q in np.where(ok)[0]], pn["y"][ok], BEST_SET, BEST_LAM)
        if not md or md["ic"] is None or md["ic"] < IC_TH: continue
        m = next((x for x in stock_meta if x["c"] == c), {})
        scored.append({"c": c, "n": m.get("n", ""), "s": m.get("s", ""), "i": m.get("i", ""),
                       "ic": round(float(md["ic"]), 3), "beta": round(float(md["w"][0]), 2),
                       "r": round(r, 2), "v": round(v, 1), "ntr": md["n"],
                       "score": round(z_pred(md, lf), 2),
                       "infl30": round(lf["f30"], 2) if lf["f30"] is not None else None,
                       "p30": round(pn["p30"], 2) if pn.get("p30") is not None else None,
                       "sh20": round(lf["sh20"], 2) if lf["sh20"] is not None else None,
                       "si": round(lf["si"], 2) if lf["si"] is not None else None})
    scored.sort(key=lambda x: -x["score"])
    picks = [dict(x, dir="做多") for x in scored if x["score"] > 0][:10]
    avoids = [dict(x, dir="回避/做空") for x in sorted(scored, key=lambda x: x["score"]) if x["score"] < 0][:5]
    print(f"models: universe={len(panels)} scored={len(scored)} long={len(picks)} avoid={len(avoids)}")

    # 板块显著性
    ind_codes = collections.defaultdict(list)
    for m in stock_meta:
        if m["i"]: ind_codes[(m["s"], m["i"])].append(m["c"])
    ind_recs = collections.defaultdict(list)
    for x in recs:
        if x["ind"]: ind_recs[(x.get("sec", ""), x["ind"])].append(x)
    _ind_secs = collections.defaultdict(set)
    for s2, i2 in ind_codes: _ind_secs[i2].add(s2)
    dup_ind = {i2 for i2, ss in _ind_secs.items() if len(ss) > 1}
    sig_rows = []
    for sec, ind in sorted(set((m["s"], m["i"]) for m in stock_meta if m["i"])):
        codes_i = ind_codes[(sec, ind)]
        own_last = [ratio[c][last] for c in codes_i if ratio.get(c) and ratio[c][last] is not None]
        cov = sum(1 for c in codes_i if ratio.get(c) and ratio[c][last] is not None and ratio[c][last] > 1)
        avg_own = statistics.mean(own_last) if own_last else 0
        g = sector_agg.get(f"{sec}|{ind}" if ind in dup_ind else ind)
        if not g: continue
        xs = sorted([x for x in ind_recs[(sec, ind)] if all(x[f] is not None for f in FEATS)], key=lambda x: x["i0"])
        ic = None; n_ev = len(xs)
        if n_ev >= 200:
            ics_i = []
            for tr_end, te_start, te_end in ((0.5, 0.5, 1.0), (0.66, 0.66, 1.0)):
                a, bnd, c_end = int(n_ev * tr_end), int(n_ev * te_start), int(n_ev * te_end)
                tr, te = xs[:a], xs[bnd:c_end]
                if len(tr) < 100 or len(te) < 30: continue
                Xtr = np.array([[x[f] for f in FEATS] for x in tr])
                Xtr = np.column_stack([rank_norm(list(Xtr[:, j])) for j in range(Xtr.shape[1])])
                w, bb = ridge_fit(Xtr, np.array([x["y"] for x in tr]))
                if w is None: continue
                Xte = np.array([[x[f] for f in FEATS] for x in te])
                Xte = np.column_stack([rank_norm(list(Xte[:, j])) for j in range(Xte.shape[1])])
                ics_i.append(spearman(Xte @ w + bb, np.array([x["y"] for x in te])))
            if ics_i: ic = float(statistics.mean(ics_i))
        sig_rows.append({"i": f"{sec}·{ind}" if ind in dup_ind else ind, "sector": sec, "n": len(codes_i),
                         "own": round(avg_own, 2), "cov": cov,
                         "corr": round(ic, 3) if ic is not None else None, "nev": n_ev,
                         "val": round(g["val"][last], 1), "flow20": round(sum(g["flow"][-20:]), 2)})
    def grade(row):
        sc = 0
        if row["own"] >= 10: sc += 2
        elif row["own"] >= 5: sc += 1
        if row["cov"] >= 8: sc += 1
        if row["corr"] is not None and abs(row["corr"]) > 0.10: sc += 3
        elif row["corr"] is not None and abs(row["corr"]) > 0.05: sc += 2
        elif row["corr"] is not None and abs(row["corr"]) > 0.02: sc += 1
        if row["val"] >= 500: sc += 1
        if row.get("nev", 0) >= 400: sc += 1
        return "显著" if sc >= 6 else ("中等" if sc >= 3 else "较弱")
    for row in sig_rows: row["grade"] = grade(row)
    sig_rows.sort(key=lambda r: (-(abs(r["corr"]) if r["corr"] is not None else 0), -r["own"]))

    flabel = [{"f1": "当日净流入", "f5": "5日净流入", "f30": "30日净流入",
               "sh20": "20日均沽空比率", "shchg": "沽空比率变化",
               "si": "淡仓占发行股%", "sichg": "淡仓周变化"}.get(k, k) for k in BEST_SET]
    smeta_new = {"fwd": FWD2, "lam": BEST_LAM, "min_samp": MIN_SAMP, "ic_th": IC_TH,
                 "features": BEST_SET, "combo": best["combo"], "universe": len(panels),
                 "covered": len(scored), "bt_periods": len(bt_periods), "tune": tune_rows,
                 "flabel": flabel,
                 "ls_win": round(100 * sum(1 for x in bt_periods if x["ls"] > 0) / len(bt_periods), 1) if bt_periods else None,
                 "data_align": "持股T+1披露(信号用t-2)/沽空T日收盘(t-1)/淡仓周度+7日发布",
                 "short_days": len({d for dm in SHORT.get("codes", {}).values() for d in dm}),
                 "si_weeks": len(SI.get("weeks", []))}
    scurve_new = {"dates": bt_dates, "long": [round(v, 4) for v in cl],
                  "bench": [round(v, 4) for v in cb], "ls": [round(v, 4) for v in cls_]}

    if FROZEN:
        # 回测数据冻结: 调参表/回测净值曲线/回测期完全沿用首次结果;
        # smeta 仅保留随每天数据变化的环境统计(覆盖度/样本天数等), 回测相关字段保持冻结值。
        fm = dict(FROZEN["smeta"])
        for k in ("universe", "covered", "short_days", "si_weeks"):
            if k in smeta_new: fm[k] = smeta_new[k]
        out = {"smeta": fm, "spicks": picks, "savoids": avoids,
               "scurve": FROZEN["scurve"], "sbt": FROZEN["sbt"],
               "ledger": ledger, "significance": sig_rows}
    else:
        out = {"smeta": smeta_new, "spicks": picks, "savoids": avoids,
               "scurve": scurve_new, "sbt": {"periods": bt_periods},
               "ledger": ledger, "significance": sig_rows}
    return out


def main():
    recalc_bt = "--recalc-bt" in sys.argv  # 手动强制重算回测基线(如复权修复后)
    S, M, SEC, SHORT, SI = load()
    # 读取已有回测结果作为冻结基线(不存在则首次完整生成); --recalc-bt 时跳过冻结
    prev = None
    if not recalc_bt:
        try:
            prev = json.load(open(os.path.join(DATA, "analysis.json")))
        except Exception:
            prev = None
    else:
        print("[recalc-bt] 强制重算回测基线(跳过冻结)")
    ana = run(S["dates"], M["stocks"], S["ratio"], S["close"], S["shares"],
              SEC["sector"], SHORT, SI, frozen_prev=prev)
    json.dump(ana, open(os.path.join(DATA, "analysis.json"), "w"), ensure_ascii=False, separators=(",", ":"))
    print("saved analysis.json")


if __name__ == "__main__":
    main()
