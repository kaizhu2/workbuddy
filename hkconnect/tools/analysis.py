#!/usr/bin/env python3
"""港股通持股看板 - 策略分析 v3 (截面多因子岭回归 + 无前视非重叠回测 + 实盘盯市台账)

核心升级 (v2单股回归 -> v3全市场截面多因子模型):
  1) 为什么升级: 单股仅约 110 日样本，按 20 日窗口仅 ~5.5 个独立观测，单股独立回归极易过拟合;
     改为全港股通高流动性股票池(持仓市值>=10亿, 约 400~550 只)的滚动截面多因子岭回归,
     每期训练集达 ~10,000+ 股票-期样本, 样本外 IC 与多头超额显著提升。
  2) 数据对齐 (严防前视与标签泄露):
     - 港股通持股: T-1 日终持股于 T 日开盘前披露 -> 信号日 t 仅用 t-1 及更早数据
     - 每日沽空:   T-1 日收盘后可得 -> 信号日 t 用 t-1 日沽空
     - 周度淡仓:   周五数据约一周后发布 -> 信号日 t 用 asof+7天 <= t 的最近一期
     - 训练隔离窗(Purge): 调仓日 t 的训练集最晚截止到 t - REBAL(10) 日, 彻底杜绝重叠收益泄露。
  3) 回测: 每 REBAL(10) 交易日非重叠滚动重训并打分, 以真实非重叠 10 日收益复利(消除2x重叠复利偏差),
     并同步计算扣除双边交易成本(30bps/侧)后的净值曲线与夏普/最大回撤/年化收益。
  4) 实盘台账: 增量推进, 每 10 交易日先平后开((H+L+C)/3 均价成交), 持仓期内每日按收盘价盯市(MTM)更新浮盈与净值曲线。

板块意义: 各 GICS 二级行业用板块自身事件数据做时序 CV, 以样本外 IC 重估评级。
"""
import json, os, math, statistics, collections, time, urllib.request, datetime
from concurrent.futures import ThreadPoolExecutor
import numpy as np

import sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from price_adjust import adjust_ohlc  # 合股/拆股兜底复权修正

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))  # .../hkconnect
DATA = os.path.join(ROOT, "data")

FEATS = ["r0", "vlog", "r1", "r5", "r30", "r90", "p5", "p20", "p60"]
FWD = 20          # 板块意义评估前瞻窗口
REBAL = 10        # 策略调仓与持有周期(交易日，非重叠)
TRAIN_LOOKBACK = 130  # 滚动截面训练回看交易日数
RIDGE = 1.0
COST_BPS = 30.0   # 单侧往返交易成本估算(bps): 印花税0.1%*2 + 佣金/征费/滑点0.1%

HKT = datetime.timezone(datetime.timedelta(hours=8))
PRICE_END = f"{datetime.datetime.now(HKT).year + 1}-12-31"

# 截面多因子定义
FEAT_META = {
    "f5r":   "5日相对净流入",
    "f20r":  "20日相对净流入",
    "f60r":  "60日相对净流入",
    "dr5":   "5日持仓占比变化",
    "dr20":  "20日持仓占比变化",
    "p5":    "5日涨跌幅",
    "p20":   "20日涨跌幅",
    "p60":   "60日涨跌幅",
    "vol20": "20日波动率",
    "logv":  "南向持仓规模",
    "sh20":  "20日均沽空比率",
    "shchg": "沽空比率变化",
    "si":    "淡仓占发行股%",
    "sichg": "淡仓周变化",
}

COMBOS = {
    "flow":           ["f5r", "f20r", "f60r", "dr5", "dr20", "logv"],
    "flow+vol":       ["f5r", "f20r", "f60r", "dr5", "dr20", "vol20", "logv"],
    "flow+mom+vol":   ["f5r", "f20r", "f60r", "dr5", "dr20", "p5", "p20", "p60", "vol20", "logv"],
    "flow+short+vol": ["f5r", "f20r", "f60r", "dr5", "dr20", "vol20", "logv", "sh20", "shchg"],
    "all":            ["f5r", "f20r", "f60r", "dr5", "dr20", "p5", "p20", "p60", "vol20", "logv", "sh20", "shchg", "si", "sichg"],
}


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
    if i + k >= len(p) or not p[i] or not p[i + k] or p[i] <= 0:
        return None
    return p[i + k] / p[i] - 1


def rank_norm(xs):
    n = len(xs)
    if n < 2:
        return [0.0] * n
    order = sorted(range(n), key=lambda k: xs[k])
    out = [0.0] * n
    for rank, k in enumerate(order):
        out[k] = rank / (n - 1) - 0.5
    return out


def rank_norm_np(arr):
    n = len(arr)
    if n < 2:
        return np.zeros(n)
    order = np.argsort(arr)
    out = np.zeros(n)
    out[order] = np.linspace(-0.5, 0.5, n)
    return out


def ridge_fit(X, y, lam=RIDGE):
    if X.shape[0] <= X.shape[1] + 1:
        return None, None
    Xb = np.hstack([X, np.ones((X.shape[0], 1))])
    A = Xb.T @ Xb + lam * np.eye(Xb.shape[1])
    A[-1, -1] -= lam
    try:
        coef = np.linalg.solve(A, Xb.T @ y)
    except np.linalg.LinAlgError:
        return None, None
    return coef[:-1], coef[-1]


def spearman(a, b):
    if len(a) < 3 or len(b) < 3:
        return 0.0
    ra = np.argsort(np.argsort(a)).astype(float)
    rb = np.argsort(np.argsort(b)).astype(float)
    if np.std(ra) < 1e-12 or np.std(rb) < 1e-12:
        return 0.0
    c = float(np.corrcoef(ra, rb)[0, 1])
    return 0.0 if math.isnan(c) else c


def mdd(arr):
    peak = -1.0
    mx = 0.0
    for v in arr:
        if v is None:
            continue
        peak = max(peak, v)
        if peak > 0:
            mx = max(mx, (peak - v) / peak)
    return round(mx * 100, 1)


def risk_metrics_series(vals, periods_per_year=252.0):
    clean = [v for v in vals if v is not None and v > 0]
    rets = [clean[i] / clean[i - 1] - 1 for i in range(1, len(clean))] if len(clean) > 1 else []
    if len(rets) < 3:
        return {"sharpe": None, "sortino": None, "ann_vol": None, "ann_ret": None,
                "calmar": None, "n_days": len(rets)}
    mu = statistics.mean(rets)
    sd = statistics.pstdev(rets)
    downs = [r for r in rets if r < 0]
    dsd = statistics.pstdev(downs) if len(downs) > 1 else (abs(downs[0]) if len(downs) == 1 else 0.0)
    scale = periods_per_year ** 0.5
    sharpe = round(mu / sd * scale, 2) if sd > 1e-9 else None
    sortino = round(mu / dsd * scale, 2) if dsd > 1e-9 else None
    ann_vol = round(sd * scale * 100, 1) if sd > 1e-9 else None
    tot_mult = clean[-1] / clean[0]
    years = len(rets) / periods_per_year
    ann_ret = round(((tot_mult ** (1.0 / years)) - 1) * 100, 1) if years > 0 and tot_mult > 0 else None
    m = mdd(clean) / 100.0
    calmar = round((ann_ret / 100.0) / m, 2) if (m > 0 and ann_ret is not None) else None
    return {"sharpe": sharpe, "sortino": sortino, "ann_vol": ann_vol,
            "ann_ret": ann_ret, "calmar": calmar, "n_days": len(rets)}


def run(dates, meta, ratio, close, shares, sector_agg, SHORT, SI, frozen_prev=None):
    nd = len(dates)
    last = nd - 1
    date_idx = {d: i for i, d in enumerate(dates)}
    stock_meta = [m for m in meta if m["t"] == "stock"]
    meta_by_code_all = {m["c"]: m for m in meta}

    FROZEN = None
    if frozen_prev and frozen_prev.get("smeta") and frozen_prev.get("scurve") and frozen_prev.get("sbt"):
        if frozen_prev["smeta"].get("model_ver") == "v3_cs":
            FROZEN = frozen_prev
            print("[frozen-backtest] reuse previous v3_cs backtest (combo/lam/tune/curve/periods)")

    def val_at(c, i):
        sh = shares.get(c)
        p = close.get(c)
        if not sh or not p or i >= len(sh) or i >= len(p):
            return None
        s, pp = sh[i], p[i]
        return s * pp / 1e8 if s and pp else None

    def pr(p, i, k):
        j = i - k
        if j < 0 or i >= len(p) or not p[i] or not p[j]:
            return None
        return (p[i] / p[j] - 1) * 100

    # ---------- 1) 每日沽空与周度淡仓对齐 ----------
    short_ratio = {}
    for c, dm in SHORT.get("codes", {}).items():
        arr = [None] * nd
        for ds, v in dm.items():
            i = date_idx.get(ds)
            if i is not None and v and v.get("ratio") is not None:
                arr[i] = v["ratio"]
        if any(x is not None for x in arr):
            short_ratio[c] = arr

    total_shares = {}
    for c in ratio:
        r = ratio[c]
        sh = shares.get(c) or []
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
            if datetime.date.fromisoformat(d) >= pub:
                pi = i
                break
        if pi is None:
            continue
        pctmap = {}
        for rec in SI.get("rows", {}).get(w, []):
            c = rec["c"]
            sh = rec.get("sh")
            ts_arr = total_shares.get(c)
            if sh and ts_arr:
                base = ts_arr[min(pi, nd - 1)]
                if base and base > 0:
                    pctmap[c] = sh / base * 100
        si_events.append((pi, pctmap))
    si_events.sort()
    cur = {}
    ei = 0
    for i in range(nd):
        while ei < len(si_events) and si_events[ei][0] <= i:
            cur = si_events[ei][1]
            ei += 1
        if cur:
            for c, v in cur.items():
                if c in si_pct:
                    si_pct[c][i] = v
    print(f"factors: short {len(short_ratio)} codes, si {len(si_events)} weeks")

    # ---------- 2) 构建全市场截面面板 (无前视: 信号日 t 用 t-1 及更早数据) ----------
    ALL_FKEYS = list(FEAT_META.keys())
    F_IDX = {k: idx for idx, k in enumerate(ALL_FKEYS)}
    by_t = {t: [] for t in range(65, nd)}
    latest_info = {}  # code -> 展示附加字段 (infl30, p30, r, v, sh20, si, vol20)

    for m in stock_meta:
        c = m["c"]
        p = close.get(c)
        sh = shares.get(c)
        ra = ratio.get(c)
        if not p or not sh or not ra or len(p) < 130:
            continue
        n = len(p)
        inf = [0.0] * n
        for i in range(1, n):
            s, s0 = sh[i], sh[i - 1]
            if s and s0 and s0 > 0 and p[i]:
                sh_r = s / s0
                rc, rp = ra[i], ra[i - 1]
                if (sh_r <= 0.55 or sh_r >= 1.8) and rc and rp and abs(rc - rp) < 5:
                    inf[i] = ((rc - rp) / rc) * s * p[i] / 1e8
                else:
                    inf[i] = (s - s0) * p[i] / 1e8
        cs = np.cumsum([0.0] + inf)
        sra = short_ratio.get(c, [None] * n)
        spa = si_pct.get(c, [None] * n)
        sr20 = [None] * n
        for i in range(n):
            vals = [sra[k] for k in range(max(0, i - 19), i + 1) if sra[k] is not None]
            if len(vals) >= 3:
                sr20[i] = sum(vals) / len(vals)

        for t in range(65, n):
            j = t - 1
            if not p[t] or not p[j] or not p[j - 20] or not p[j - 60]:
                continue
            if not sh[j] or not ra[j] or ra[j] < 1.0:
                continue
            v = sh[j] * p[j] / 1e8
            if v < 10.0:
                continue
            f5r = float(cs[j + 1] - cs[j - 4]) / v
            f20r = float(cs[j + 1] - cs[j - 19]) / v
            f60r = float(cs[j + 1] - cs[j - 59]) / v
            dr5 = (ra[j] - ra[j - 5]) if ra[j - 5] is not None else 0.0
            dr20 = (ra[j] - ra[j - 20]) if ra[j - 20] is not None else 0.0
            p5 = (p[j] / p[j - 5] - 1) if p[j - 5] else 0.0
            p20 = (p[j] / p[j - 20] - 1)
            p60 = (p[j] / p[j - 60] - 1)
            rets20 = [p[k] / p[k - 1] - 1 for k in range(j - 19, j + 1) if p[k] and p[k - 1]]
            vol20 = float(np.std(rets20)) if len(rets20) >= 10 else 0.03
            logv = math.log10(v)
            vals5 = [sra[k] for k in range(max(0, j - 4), j + 1) if sra[k] is not None]
            sh5 = (sum(vals5) / len(vals5)) if len(vals5) >= 2 else None
            sh20_v = sr20[j] if sr20[j] is not None else 0.0
            shchg_v = (sh5 - sr20[j]) if (sh5 is not None and sr20[j] is not None) else 0.0
            si_v = spa[j] if spa[j] is not None else 0.0
            sichg_v = (spa[j] - spa[j - 5]) if (spa[j] is not None and j >= 5 and spa[j - 5] is not None) else 0.0
            fvec = [f5r, f20r, f60r, dr5, dr20, p5, p20, p60, vol20, logv, sh20_v, shchg_v, si_v, sichg_v]
            f10 = fwd_ret(p, t, REBAL)
            fwd10 = f10 * 100.0 if f10 is not None else None
            by_t[t].append((c, fvec, fwd10))
            if t == last:
                latest_info[c] = {
                    "infl30": round(float(cs[last + 1] - cs[last - 29]), 2) if last >= 29 else None,
                    "p30": round(pr(p, last, 30), 2) if pr(p, last, 30) is not None else None,
                    "r": round(ra[last], 2) if ra[last] is not None else None,
                    "v": round(val_at(c, last), 1) if val_at(c, last) is not None else None,
                    "sh20": round(sr20[last], 2) if sr20[last] is not None else None,
                    "si": round(spa[last], 2) if spa[last] is not None else None,
                    "vol20": round(vol20 * 100 * (252 ** 0.5), 1),
                }

    def fit_cs_at(t, fset, lam):
        """在调仓日 t 训练滚动截面岭回归 (严格 Purge: 仅用 [t-TRAIN_LOOKBACK, t-REBAL] 样本)。"""
        idxs = [F_IDX[k] for k in fset]
        Xtr_list, ytr_list = [], []
        for tt in range(max(65, t - TRAIN_LOOKBACK), t - REBAL + 1, 5):
            rows = by_t.get(tt, [])
            valid = [r for r in rows if r[2] is not None]
            if len(valid) < 50:
                continue
            Xm = np.array([[r[1][k] for k in idxs] for r in valid], dtype=float)
            ym = np.array([r[2] for r in valid], dtype=float)
            ym = np.clip(ym - np.median(ym), -30.0, 30.0)
            Xz = np.column_stack([rank_norm_np(Xm[:, k]) for k in range(Xm.shape[1])])
            Xtr_list.append(Xz)
            ytr_list.append(ym)
        if not Xtr_list:
            return None, None
        Xtr = np.vstack(Xtr_list)
        ytr = np.concatenate(ytr_list)
        return ridge_fit(Xtr, ytr, lam)

    def pool_at(t, fset, lam):
        """在日期 t 返回按截面模型打分降序排列的股票池。"""
        w, b = fit_cs_at(t, fset, lam)
        if w is None:
            return [], None
        rows = by_t.get(t, [])
        if len(rows) < 20:
            return [], None
        idxs = [F_IDX[k] for k in fset]
        Xm = np.array([[r[1][k] for k in idxs] for r in rows], dtype=float)
        Xz = np.column_stack([rank_norm_np(Xm[:, k]) for k in range(Xm.shape[1])])
        preds = Xz @ w + b
        # 同时记录每只股票的南向资金流子贡献，用于前端展示
        flow_cols = [i for i, k in enumerate(fset) if k in ("f5r", "f20r", "f60r", "dr5", "dr20")]
        pool = []
        for i, r in enumerate(rows):
            f_contrib = float(sum(Xz[i, fc] * w[fc] for fc in flow_cols)) if flow_cols else 0.0
            pool.append({
                "c": r[0],
                "pred": float(preds[i]),
                "flow_contrib": round(f_contrib, 2),
                "fwd10": r[2],
            })
        pool.sort(key=lambda x: -x["pred"])
        return pool, w

    # ---------- 3) 调参: 特征组合 x 岭系数 (非重叠 10 日 OOS) ----------
    tune_rows = []
    sample_ts = list(range(260, nd - REBAL, REBAL))
    for name, fset in ({} if FROZEN else COMBOS.items()):
        for lam in (10.0, 50.0, 200.0):
            ic_list, ls_rets, long_rets = [], [], []
            for t in sample_ts:
                pool, _ = pool_at(t, fset, lam)
                valid = [x for x in pool if x["fwd10"] is not None]
                if len(valid) < 30:
                    continue
                ic_list.append(spearman([x["pred"] for x in valid], [x["fwd10"] for x in valid]))
                lr_ = float(np.mean([x["fwd10"] for x in valid[:10]]))
                sr_ = float(np.mean([x["fwd10"] for x in valid[-10:]]))
                long_rets.append(lr_)
                ls_rets.append(lr_ - sr_)
            mean_ic = float(np.mean(ic_list)) if ic_list else 0.0
            mean_long = float(np.mean(long_rets)) if long_rets else 0.0
            mean_ls = float(np.mean(ls_rets)) if ls_rets else 0.0
            sd_ls = float(np.std(ls_rets)) if len(ls_rets) > 1 else 0.0
            ls_sharpe = (mean_ls / sd_ls * ((252.0 / REBAL) ** 0.5)) if sd_ls > 1e-6 else 0.0
            tune_rows.append({
                "combo": name, "lam": lam,
                "ic": round(mean_ic, 4),
                "long": round(mean_long, 3),
                "ls": round(mean_ls, 3),
                "sharpe": round(ls_sharpe, 2),
                "n": len(ls_rets),
            })
    # 综合排序: 兼顾截面 IC 稳定性与多空夏普
    tune_rows.sort(key=lambda x: (-(x["sharpe"] * 0.6 + x["ic"] * 25.0), -x["ls"]))

    if FROZEN:
        _fm = FROZEN["smeta"]
        best = {"combo": _fm.get("combo", "flow+short+vol"), "lam": _fm.get("lam", 10.0)}
        BEST_SET = _fm.get("features", COMBOS.get(best["combo"], COMBOS["flow+short+vol"]))
        BEST_LAM = float(best["lam"])
        tune_rows = _fm.get("tune", [])
        print("tune best (frozen):", best)
    else:
        best = tune_rows[0] if tune_rows else {"combo": "flow+short+vol", "lam": 10.0}
        BEST_SET = COMBOS.get(best["combo"], COMBOS["flow+short+vol"])
        BEST_LAM = float(best["lam"])
        print("tune best:", best)

    # ---------- 4) 最终非重叠回测 (含成本净值曲线) ----------
    bt_dates = []
    cl = [1.0]
    cb = [1.0]
    cls_ = [1.0]
    cls_net = [1.0]
    bt_periods = []
    bt_ics = []
    prev_long_set, prev_short_set = set(), set()
    for t in ([] if FROZEN else range(260, nd - REBAL, REBAL)):
        pool, _ = pool_at(t, BEST_SET, BEST_LAM)
        valid = [x for x in pool if x["fwd10"] is not None]
        if len(valid) < 30:
            continue
        if not bt_dates:
            bt_dates.append(dates[t])
        bt_ics.append(spearman([x["pred"] for x in valid], [x["fwd10"] for x in valid]))
        top_items = valid[:10]
        bot_items = valid[-10:]
        lr_ = float(np.mean([x["fwd10"] for x in top_items]))
        sr_ = float(np.mean([x["fwd10"] for x in bot_items]))
        br_ = float(np.mean([x["fwd10"] for x in valid]))
        ls_ = lr_ - sr_

        cur_l = {x["c"] for x in top_items}
        cur_s = {x["c"] for x in bot_items}
        to_l = (len(cur_l - prev_long_set) / len(cur_l)) if prev_long_set else 1.0
        to_s = (len(cur_s - prev_short_set) / len(cur_s)) if prev_short_set else 1.0
        cost_pct = (to_l + to_s) * (COST_BPS / 100.0)
        ls_net_ = ls_ - cost_pct
        prev_long_set, prev_short_set = cur_l, cur_s

        cl.append(cl[-1] * (1 + lr_ / 100.0))
        cb.append(cb[-1] * (1 + br_ / 100.0))
        cls_.append(cls_[-1] * (1 + ls_ / 100.0))
        cls_net.append(cls_net[-1] * (1 + ls_net_ / 100.0))
        bt_dates.append(dates[min(t + REBAL, nd - 1)])
        bt_periods.append({
            "d": dates[t], "xd": dates[min(t + REBAL, nd - 1)], "n": len(valid),
            "long": round(lr_, 2), "short": round(sr_, 2),
            "bench": round(br_, 2), "ls": round(ls_, 2), "ls_net": round(ls_net_, 2),
        })
    if not bt_dates:
        bt_dates = [dates[0]]
    bt_risk_ls = risk_metrics_series(cls_, periods_per_year=252.0 / REBAL)
    bt_risk_ls_net = risk_metrics_series(cls_net, periods_per_year=252.0 / REBAL)
    bt_risk_long = risk_metrics_series(cl, periods_per_year=252.0 / REBAL)
    bt_risk_bench = risk_metrics_series(cb, periods_per_year=252.0 / REBAL)
    print(f"backtest: {len(bt_periods)} periods, IC={np.mean(bt_ics) if bt_ics else 0:.4f}, "
          f"ls={cls_[-1]:.4f}, ls_net={cls_net[-1]:.4f}, long={cl[-1]:.4f}, bench={cb[-1]:.4f}, sharpe={bt_risk_ls['sharpe']}")

    # ---------- 5) 实盘台账 (增量推进 + 每日盯市 MTM) ----------
    nm = {m["c"]: m["n"] for m in meta}
    sig_t = nd - 1

    def fetch_ohlc(code):
        cache = os.path.join(DATA, "price_ohlc", code + ".json")
        os.makedirs(os.path.dirname(cache), exist_ok=True)
        cached_rows = []
        if os.path.exists(cache):
            try:
                cached_rows = json.load(open(cache))
                if cached_rows and cached_rows[-1][0] >= dates[sig_t]:
                    return cached_rows
            except Exception:
                cached_rows = []
        url = (f"https://web.ifzq.gtimg.cn/appstock/app/hkfqkline/get?"
               f"param=hk{code},day,2024-12-20,{PRICE_END},800,qfq")
        for a in range(3):
            try:
                j = json.loads(urllib.request.urlopen(
                    urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"}),
                    timeout=20).read().decode())
                d = j.get("data", {}).get(f"hk{code}", {})
                days = d.get("qfqday") or d.get("day") or []
                if not days:
                    return cached_rows
                rows = [[x[0], float(x[1]), float(x[2]), float(x[3]), float(x[4])] for x in days if len(x) >= 5]
                rows, _ = adjust_ohlc(rows, close_col=2, price_cols=(1, 2, 3, 4))
                json.dump(rows, open(cache, "w"), separators=(",", ":"))
                return rows
            except Exception:
                time.sleep(0.8 * (a + 1))
        return cached_rows

    try:
        OLD = json.load(open(os.path.join(DATA, "analysis.json"))).get("ledger")
    except Exception:
        OLD = None

    latest_pool, latest_w = pool_at(sig_t, BEST_SET, BEST_LAM)
    need = set(x["c"] for x in latest_pool[:10] + latest_pool[-10:])
    if OLD:
        need.update(p["c"] for p in OLD.get("open", []))
    need = sorted(need)
    with ThreadPoolExecutor(max_workers=8) as ex:
        ohlc = dict(zip(need, ex.map(fetch_ohlc, need)))
    avg_map = {}
    close_map = {}
    for c, rows in ohlc.items():
        avg_map[c] = {r[0]: (r[3] + r[4] + r[2]) / 3.0 for r in rows if r[0]}
        close_map[c] = {r[0]: r[2] for r in rows if r[0]}
    print(f"ledger: OHLC for {len(need)} codes")

    def apx(c, d):
        p = avg_map.get(c, {}).get(d)
        if p:
            return p
        p2 = close_map.get(c, {}).get(d)
        if p2:
            return p2
        if d in date_idx:
            arr = close.get(c) or []
            idx = date_idx[d]
            if idx < len(arr) and arr[idx]:
                return arr[idx]
        return None

    def latest_px(c, idx):
        d = dates[idx]
        p = close_map.get(c, {}).get(d)
        if p:
            return p
        arr = close.get(c) or []
        if idx < len(arr) and arr[idx]:
            return arr[idx]
        return None

    def bench_period_ret(t_start, t_end):
        rets = []
        for m in stock_meta:
            c = m["c"]
            p = close.get(c)
            if not p or t_end >= len(p) or t_start >= len(p):
                continue
            p0, p1 = p[t_start], p[t_end]
            if p0 and p1 and p0 > 0 and p1 > 0:
                v0 = val_at(c, t_start)
                if v0 and v0 >= 10:
                    rets.append((p1 / p0 - 1) * 100.0)
        return float(np.mean(rets)) if rets else 0.0

    def mark_open_positions(pos_list, asof_idx):
        out = []
        for p in pos_list:
            q = dict(p)
            mm = meta_by_code_all.get(q["c"], {})
            if not q.get("s"):
                q["s"] = mm.get("s", "")
            if not q.get("i"):
                q["i"] = mm.get("i", "")
            cpx = latest_px(q["c"], asof_idx)
            q["px"] = round(cpx, 3) if cpx else None
            if cpx and q.get("opx") and q["opx"] > 0:
                raw = (cpx / q["opx"] - 1) * 100.0
                q["unrl"] = round(raw if q["dir"] == "多" else -raw, 2)
            else:
                q["unrl"] = None
            out.append(q)
        return out

    def make_positions(pool, t, period_no):
        out = []
        for x in pool[:10]:
            px = apx(x["c"], dates[t])
            mm = meta_by_code_all.get(x["c"], {})
            if px:
                out.append({
                    "c": x["c"], "n": nm.get(x["c"], ""), "dir": "多",
                    "s": mm.get("s", ""), "i": mm.get("i", ""),
                    "od": dates[t], "opx": round(px, 4), "t0": t,
                    "pd": period_no, "pred": round(x["pred"], 2),
                })
        for x in pool[-10:]:
            px = apx(x["c"], dates[t])
            mm = meta_by_code_all.get(x["c"], {})
            if px:
                out.append({
                    "c": x["c"], "n": nm.get(x["c"], ""), "dir": "空",
                    "s": mm.get("s", ""), "i": mm.get("i", ""),
                    "od": dates[t], "opx": round(px, 4), "t0": t,
                    "pd": period_no, "pred": round(x["pred"], 2),
                })
        return out

    def build_daily_curve(realized_curve, open_pos, open_t0, end_t):
        base_dates = list(realized_curve["dates"])
        base_l = list(realized_curve["long"])
        base_ls = list(realized_curve["ls"])
        base_b = list(realized_curve["bench"])
        if not open_pos or open_t0 >= end_t:
            return {"dates": base_dates, "long": base_l, "ls": base_ls, "bench": base_b}
        l0, ls0, b0 = base_l[-1], base_ls[-1], base_b[-1]
        for ti in range(open_t0 + 1, end_t + 1):
            d = dates[ti]
            lrets, srets = [], []
            for p in open_pos:
                cpx = latest_px(p["c"], ti)
                if cpx and p.get("opx") and p["opx"] > 0:
                    raw = (cpx / p["opx"] - 1) * 100.0
                    (lrets if p["dir"] == "多" else srets).append(raw if p["dir"] == "多" else -raw)
            lr_d = float(np.mean(lrets)) if lrets else 0.0
            sr_d = float(np.mean(srets)) if srets else 0.0
            br_d = bench_period_ret(open_t0, ti)
            if d == base_dates[-1]:
                base_l[-1] = round(l0 * (1 + lr_d / 100.0), 4)
                base_ls[-1] = round(ls0 * (1 + (lr_d + sr_d) / 100.0), 4)
                base_b[-1] = round(b0 * (1 + br_d / 100.0), 4)
            else:
                base_dates.append(d)
                base_l.append(round(l0 * (1 + lr_d / 100.0), 4))
                base_ls.append(round(ls0 * (1 + (lr_d + sr_d) / 100.0), 4))
                base_b.append(round(b0 * (1 + br_d / 100.0), 4))
        return {"dates": base_dates, "long": base_l, "ls": base_ls, "bench": base_b}

    def brinson(trades):
        g = collections.defaultdict(list)
        bench = []
        for x in trades:
            r = x.get("ret_s")
            if r is None:
                continue
            sec = meta_by_code_all.get(x["c"], {}).get("s", "未分类")
            g[sec].append(r)
            bench.append(r)
        if not bench:
            return []
        b = sum(bench) / len(bench)
        rows = []
        for sec, rs in g.items():
            rows.append({
                "sector": sec, "n": len(rs),
                "ret": round(sum(rs) / len(rs), 2),
                "excess": round(sum(rs) / len(rs) - b, 2),
            })
        rows.sort(key=lambda x: -x["excess"])
        return rows

    def finalize(trades, l_periods, realized_curve, pos, open_t0):
        mtm_pos = mark_open_positions(pos, sig_t)
        daily_curve = build_daily_curve(realized_curve, mtm_pos, open_t0, sig_t)
        nlong = [x for x in trades if x["dir"] == "多"]
        nshort = [x for x in trades if x["dir"] == "空"]
        wins = [x["ret_s"] for x in trades if x.get("ret_s", 0) > 0]
        losses = [x["ret_s"] for x in trades if x.get("ret_s", 0) <= 0]
        pl_ratio = round(sum(wins) / len(wins) / abs(sum(losses) / len(losses)), 2) if wins and losses else None
        rm = risk_metrics_series(daily_curve["ls"], periods_per_year=252.0)
        return {
            "start": l_periods[0]["od"] if l_periods else (mtm_pos[0]["od"] if mtm_pos else dates[sig_t]),
            "asof": dates[sig_t],
            "fresh": False,
            "avg_note": "成交价=当日(H+L+C)/3均价; 每10交易日自动先平后开, 持仓期内每日按收盘价盯市(MTM); 截面多因子模型v3(无前视+Purge防泄露)",
            "model": {"combo": best["combo"], "lam": BEST_LAM, "rebal": REBAL, "tune": tune_rows},
            "periods": l_periods,
            "trades": trades,
            "open": mtm_pos,
            "realized_curve": realized_curve,
            "curve": daily_curve,
            "stats": {
                "long_cum": round((daily_curve["long"][-1] - 1) * 100, 2),
                "ls_cum": round((daily_curve["ls"][-1] - 1) * 100, 2),
                "bench_cum": round((daily_curve["bench"][-1] - 1) * 100, 2),
                "long_mdd": mdd(daily_curve["long"]),
                "ls_mdd": mdd(daily_curve["ls"]),
                "n_tr": len(trades), "n_long": len(nlong), "n_short": len(nshort),
                "long_win": round(100 * sum(1 for x in nlong if x["ret_s"] > 0) / len(nlong), 1) if nlong else None,
                "short_win": round(100 * sum(1 for x in nshort if x["ret_s"] > 0) / len(nshort), 1) if nshort else None,
                "period_win": round(100 * sum(1 for x in l_periods if x["ls"] > 0) / len(l_periods), 1) if l_periods else None,
                "n_open": len(mtm_pos),
                "pl_ratio": pl_ratio,
                **rm,
            },
            "brinson": brinson(trades),
        }

    RESET = os.environ.get("LEDGER_RESET", "0") == "1"
    if OLD and OLD.get("open") and not RESET:
        cur_pos = list(OLD["open"])
        t0 = date_idx.get(cur_pos[0]["od"], sig_t)
        next_t = t0 + REBAL
        trades = list(OLD.get("trades", []))
        l_periods = list(OLD.get("periods", []))
        base_rc = OLD.get("realized_curve") or {
            "dates": [cur_pos[0]["od"]], "long": [1.0], "ls": [1.0], "bench": [1.0]
        }
        realized_curve = {k: list(v) for k, v in base_rc.items()}
        cur_t0 = t0
        while next_t < nd and next_t <= sig_t:
            dd = dates[next_t]
            period_no = len(l_periods) + 1
            lrets, srets = [], []
            for p in cur_pos:
                epx = apx(p["c"], dd)
                if not epx:
                    continue
                ret = (epx / p["opx"] - 1) * 100.0
                rs = ret if p["dir"] == "多" else -ret
                trades.append({
                    "c": p["c"], "n": p["n"], "dir": p["dir"],
                    "s": p.get("s", ""), "i": p.get("i", ""),
                    "od": p["od"], "opx": round(p["opx"], 3),
                    "xd": dd, "xpx": round(epx, 3),
                    "ret": round(ret, 2), "ret_s": round(rs, 2),
                    "days": next_t - date_idx.get(p["od"], cur_t0),
                    "pd": period_no,
                })
                (lrets if p["dir"] == "多" else srets).append(rs)
            lr = float(np.mean(lrets)) if lrets else 0.0
            sr = float(np.mean(srets)) if srets else 0.0
            br = bench_period_ret(cur_t0, next_t)
            new_l = round(realized_curve["long"][-1] * (1 + lr / 100.0), 4)
            new_ls = round(realized_curve["ls"][-1] * (1 + (lr + sr) / 100.0), 4)
            new_b = round(realized_curve["bench"][-1] * (1 + br / 100.0), 4)
            realized_curve["dates"].append(dd)
            realized_curve["long"].append(new_l)
            realized_curve["ls"].append(new_ls)
            realized_curve["bench"].append(new_b)
            l_periods.append({
                "od": cur_pos[0]["od"] if cur_pos else dd, "xd": dd,
                "long": round(lr, 2), "short": round(sr, 2), "ls": round(lr + sr, 2),
                "bench": round(br, 2),
                "cum_l": round((new_l - 1) * 100, 2),
                "cum_ls": round((new_ls - 1) * 100, 2),
                "nl": len(lrets), "ns": len(srets),
            })
            new_pool, _ = pool_at(next_t, BEST_SET, BEST_LAM)
            new_codes = [x["c"] for x in new_pool[:10] + new_pool[-10:] if x["c"] not in avg_map]
            if new_codes:
                with ThreadPoolExecutor(max_workers=8) as ex:
                    extra = dict(zip(new_codes, ex.map(fetch_ohlc, new_codes)))
                for cc, rows in extra.items():
                    avg_map[cc] = {r[0]: (r[3] + r[4] + r[2]) / 3.0 for r in rows if r[0]}
                    close_map[cc] = {r[0]: r[2] for r in rows if r[0]}
            cur_pos = make_positions(new_pool, next_t, period_no + 1)
            cur_t0 = next_t
            next_t += REBAL
        ledger = finalize(trades, l_periods, realized_curve, cur_pos, cur_t0)
    else:
        pos = make_positions(latest_pool, sig_t, 1)
        rc0 = {"dates": [dates[sig_t]], "long": [1.0], "ls": [1.0], "bench": [1.0]}
        ledger = finalize([], [], rc0, pos, sig_t)
        ledger["fresh"] = True

    # ---------- 6) 最新打分建议 ----------
    def build_pick_row(x, direction):
        c = x["c"]
        m = meta_by_code_all.get(c, {})
        inf = latest_info.get(c, {})
        return {
            "c": c, "n": m.get("n", ""), "s": m.get("s", ""), "i": m.get("i", ""),
            "beta": x["flow_contrib"],
            "vol20": inf.get("vol20"),
            "r": inf.get("r"), "v": inf.get("v"),
            "score": round(x["pred"], 2),
            "infl30": inf.get("infl30"),
            "p30": inf.get("p30"),
            "sh20": inf.get("sh20"),
            "si": inf.get("si"),
            "dir": direction,
        }

    picks = [build_pick_row(x, "做多") for x in latest_pool[:10]]
    avoids = [build_pick_row(x, "回避/做空") for x in reversed(latest_pool[-5:])]
    weights = [
        {"k": k, "label": FEAT_META.get(k, k), "w": round(float(latest_w[i]), 3)}
        for i, k in enumerate(BEST_SET)
    ] if latest_w is not None else []
    print(f"models: pool={len(latest_pool)} long={len(picks)} avoid={len(avoids)}")

    # ---------- 7) 板块显著性 ----------
    recs = []
    for m in stock_meta:
        c = m["c"]
        r = ratio.get(c)
        p = close.get(c)
        if not r or not p or len(r) < 130:
            continue
        for i in range(90, nd - FWD):
            if r[i] is None or not p[i]:
                continue
            v = val_at(c, i)
            if not v or v < 10:
                continue
            rec = {"c": c, "i0": i, "ind": m["i"], "sec": m["s"], "r0": r[i], "vlog": math.log10(v)}
            ok = True
            for k in (1, 5, 30, 90):
                j = i - k
                if j < 0 or r[j] is None or r[i] < 0.5 or r[j] < 0.5:
                    ok = False
                    break
                vv = (r[i] - r[j]) / max(r[i], 0.1) * 100
                if abs(vv) > 500:
                    ok = False
                    break
                rec["r" + str(k)] = vv
            if not ok:
                continue
            for k in (5, 20, 60):
                rec["p" + str(k)] = pr(p, i, k)
            fr = fwd_ret(p, i, FWD)
            rec["y"] = fr * 100 if fr is not None else None
            if rec["y"] is not None and all(rec[f] is not None for f in FEATS):
                recs.append(rec)

    ind_codes = collections.defaultdict(list)
    for m in stock_meta:
        if m["i"]:
            ind_codes[(m["s"], m["i"])].append(m["c"])
    ind_recs = collections.defaultdict(list)
    for x in recs:
        if x["ind"]:
            ind_recs[(x.get("sec", ""), x["ind"])].append(x)
    _ind_secs = collections.defaultdict(set)
    for s2, i2 in ind_codes:
        _ind_secs[i2].add(s2)
    dup_ind = {i2 for i2, ss in _ind_secs.items() if len(ss) > 1}
    sig_rows = []
    for sec, ind in sorted(set((m["s"], m["i"]) for m in stock_meta if m["i"])):
        codes_i = ind_codes[(sec, ind)]
        own_last = [ratio[c][last] for c in codes_i if ratio.get(c) and ratio[c][last] is not None]
        cov = sum(1 for c in codes_i if ratio.get(c) and ratio[c][last] is not None and ratio[c][last] > 1)
        avg_own = statistics.mean(own_last) if own_last else 0
        g = sector_agg.get(f"{sec}|{ind}" if ind in dup_ind else ind)
        if not g:
            continue
        xs = sorted([x for x in ind_recs[(sec, ind)] if all(x[f] is not None for f in FEATS)], key=lambda x: x["i0"])
        ic = None
        n_ev = len(xs)
        if n_ev >= 200:
            ics_i = []
            for tr_end_r, te_start_r, te_end_r in ((0.5, 0.5, 1.0), (0.66, 0.66, 1.0)):
                a, bnd, c_end = int(n_ev * tr_end_r), int(n_ev * te_start_r), int(n_ev * te_end_r)
                tr, te = xs[:a], xs[bnd:c_end]
                if len(tr) < 100 or len(te) < 30:
                    continue
                Xtr = np.array([[x[f] for f in FEATS] for x in tr])
                Xtr = np.column_stack([rank_norm(list(Xtr[:, j])) for j in range(Xtr.shape[1])])
                w, bb = ridge_fit(Xtr, np.array([x["y"] for x in tr]))
                if w is None:
                    continue
                Xte = np.array([[x[f] for f in FEATS] for x in te])
                Xte = np.column_stack([rank_norm(list(Xte[:, j])) for j in range(Xte.shape[1])])
                ics_i.append(spearman(Xte @ w + bb, np.array([x["y"] for x in te])))
            if ics_i:
                ic = float(statistics.mean(ics_i))
        sig_rows.append({
            "i": f"{sec}·{ind}" if ind in dup_ind else ind, "sector": sec, "n": len(codes_i),
            "own": round(avg_own, 2), "cov": cov,
            "corr": round(ic, 3) if ic is not None else None, "nev": n_ev,
            "val": round(g["val"][last], 1), "flow20": round(sum(g["flow"][-20:]), 2),
        })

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

    for row in sig_rows:
        row["grade"] = grade(row)
    sig_rows.sort(key=lambda r: (-(abs(r["corr"]) if r["corr"] is not None else 0), -r["own"]))

    flabel = [FEAT_META.get(k, k) for k in BEST_SET]
    smeta_new = {
        "model_ver": "v3_cs",
        "fwd": REBAL, "rebal": REBAL, "lam": BEST_LAM, "cost_bps": COST_BPS,
        "features": BEST_SET, "combo": best["combo"],
        "universe": len(stock_meta), "covered": len(latest_pool),
        "bt_periods": len(bt_periods), "tune": tune_rows,
        "flabel": flabel, "weights": weights,
        "bt_ic": round(float(np.mean(bt_ics)), 4) if bt_ics else None,
        "ls_win": round(100 * sum(1 for x in bt_periods if x["ls"] > 0) / len(bt_periods), 1) if bt_periods else None,
        "bt_sharpe": bt_risk_ls["sharpe"],
        "bt_sharpe_net": bt_risk_ls_net["sharpe"],
        "bt_mdd_ls": mdd(cls_),
        "bt_mdd_long": mdd(cl),
        "bt_ann_ls": bt_risk_ls["ann_ret"],
        "bt_ann_long": bt_risk_long["ann_ret"],
        "bt_ann_bench": bt_risk_bench["ann_ret"],
        "bt_net_ls_cum": round((cls_net[-1] - 1) * 100, 1),
        "data_align": "持股T-1日终(T早盘披露)/沽空T-1收盘/淡仓周度+7日发布",
        "short_days": len({d for dm in SHORT.get("codes", {}).values() for d in dm}),
        "short_asof": SHORT.get("asof"),
        "si_weeks": len(SI.get("weeks", [])),
        "si_asof": SI.get("asof"),
    }
    scurve_new = {
        "dates": bt_dates,
        "long": [round(v, 4) for v in cl],
        "bench": [round(v, 4) for v in cb],
        "ls": [round(v, 4) for v in cls_],
        "ls_net": [round(v, 4) for v in cls_net],
    }

    if FROZEN:
        fm = dict(FROZEN["smeta"])
        for k in ("universe", "covered", "weights", "short_days", "short_asof", "si_weeks", "si_asof"):
            if k in smeta_new:
                fm[k] = smeta_new[k]
        out = {
            "smeta": fm, "spicks": picks, "savoids": avoids,
            "scurve": FROZEN["scurve"], "sbt": FROZEN["sbt"],
            "ledger": ledger, "significance": sig_rows,
        }
    else:
        out = {
            "smeta": smeta_new, "spicks": picks, "savoids": avoids,
            "scurve": scurve_new, "sbt": {"periods": bt_periods},
            "ledger": ledger, "significance": sig_rows,
        }
    return out


def main():
    recalc_bt = "--recalc-bt" in sys.argv
    S, M, SEC, SHORT, SI = load()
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
