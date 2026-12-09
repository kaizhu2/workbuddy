"""
分市场权重/异动标准训练研究 (research-only, 不覆盖生产数据).

背景
----
v4 回测显示"方向"信号与未来收益负相关 (bullish r10=-2.44%, bearish=-0.56%)，
全样本 r10=-1.56% 差于同期基准 -0.46%。本脚本做两件事：

1) 港股 (真实事件回测): 重扫 HKEX 归档，为每个候选保存可复算的因子分解
   [inten_n, rvol_n, prem_n, oi_n, flow_prem, oi_skew, pre5] 与未来 r1/r3/r5/r10。
   然后做"时间顺序样本外"网格搜索：
     - 权重 w=(intensity, rvol, size, oi) 归一化
     - 方向融合 share ∈ {0, .25, .5, .55, .75, 1}
     - 信号方向取正/取反 (flip)
     - score 门槛 / rvol 门槛 / 是否只看 OI 驱动
   目标：最大化样本外"多空价差"(bull 组 r10 − bear 组 r10) 且价差为正，
   并同时报告绝对收益 (能否通过 flip + 对冲转正)。

2) 美股 (无历史期权链, 无法做事件回测): 明确数据限制，输出基于当前快照
   特征的截面统计，供决定是否需要对美股单独设权重。

输出: scripts/research_out.json, 并在 stdout 打印关键结论。
本脚本只读，不修改 backtest.json / universe.json / 生产配置。
"""
import json
import math
import os
import sys
from datetime import datetime, timedelta

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build as B  # noqa: E402
import ivfactors as F  # noqa: E402

DATA = B.DATA
REPORT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "research_out.json")
STEP = 2
HORIZONS = (1, 3, 5, 10)
PRE = 5


def extract_features(rows, spot, mult, asof, bv, oi, tot, rvol):
    """与 composite_score / signal_flow 完全一致的因子分解。"""
    hits = B.detect_anomalies(rows, spot, mult, "HK", asof, bv, oi=oi, use_oi=True)
    strong = [h for h in hits if h["score"] >= 2.0][:5]
    if not strong:
        return None
    intensity = sum(h["score"] for h in strong) / len(strong)
    usd = tot / B.FX_HKD
    prem_n = min(math.log10(1 + usd / 1e6) / 2.5, 1.0)
    rvol_n = min(math.log2(max(rvol, 1.0)) / 3.0, 1.0)
    inten_n = min(intensity / 3.2, 1.0)
    oi_n = B.oi_signal(oi, bv) if oi else 0.0
    # 方向的两个来源（未融合）
    elig = []
    for r in rows:
        dte = (datetime.strptime(r["exp"], "%Y-%m-%d").date() - asof).days
        if dte < 3:
            continue
        money = r["strike"] / spot if spot else 1
        itm = (spot > r["strike"]) if r["cp"] == "C" else (spot < r["strike"])
        if itm and abs(money - 1) > 0.12:
            continue
        elig.append(r)
    c_all = sum(r["vol"] * r["last"] * mult for r in elig if r["cp"] == "C")
    p_all = sum(r["vol"] * r["last"] * mult for r in elig if r["cp"] == "P")
    flow_prem = (c_all - p_all) / (c_all + p_all or 1)
    oi_skew = oi.get("skew", 0.0) if oi else 0.0
    fac = F.snapshot(rows, spot, asof, mult=mult)
    out = {"inten_n": inten_n, "rvol_n": rvol_n, "prem_n": prem_n, "oi_n": oi_n,
           "flow_prem": flow_prem, "oi_skew": oi_skew,
           "n_strong": len(strong), "rvol": round(rvol, 2),
           "oi_driven": bool(oi and oi_n >= 0.45 and oi["fresh"] >= 4000)}
    out.update(fac)
    return out


def collect_hk():
    uni = json.load(open(os.path.join(DATA, "universe.json"), encoding="utf-8"))["items"]
    hk = {x["code"]: x for x in uni if x["market"] == "HK"}
    bars = {}
    for code in hk:
        h = B.hk_history("hk" + code)
        if len(h) > 60:
            bars[code] = h

    d = datetime.now(B.timezone(timedelta(hours=8))).date()
    dates = []
    for _ in range(420):
        if d.weekday() < 5:
            dates.append(d)
        d -= timedelta(days=1)
    dates = sorted(dates[::STEP])

    recs = []
    vh = {"hk": {}, "us": {}}
    for dd in dates:
        ymd = dd.strftime("%y%m%d")
        lines = B.fetch_hkex_report("dqe", ymd)
        if not lines:
            continue
        classes, summary = B.parse_hkex_stock_options(lines)
        day = dd.strftime("%Y-%m-%d")
        snap = {}
        cands = []
        for c in classes:
            info = B.hkex_class_table_cached().get(c["ats"], {})
            sehk = info.get("sehk")
            if not sehk or sehk not in bars or not c["rows"]:
                continue
            spot = c["close"]
            if not spot:
                continue
            mult = info.get("mult") or 1000
            sm = summary.get(c["ats"], {})
            tot_oi = sm.get("oi") or sum(r["oi"] for r in c["rows"])
            tot_vol = sm.get("vol") or sum(r["vol"] for r in c["rows"])
            snap[sehk] = tot_vol
            bv = B.base_volume(vh, "HK", sehk, tot_oi, day)
            rvol = tot_vol / max(bv, 1)
            oi = B.oi_change_stats(c["rows"], tot_oi)
            tot = sum(r["vol"] * r["last"] * mult for r in c["rows"])
            # cheap prefilter mirroring build's gates
            oi_n = B.oi_signal(oi, bv)
            oidrv = bool(oi_n >= 0.45 and oi["fresh"] >= 4000)
            hits = B.detect_anomalies(c["rows"], spot, mult, "HK", dd, bv, oi=oi, use_oi=True)
            strong = [h for h in hits if h["score"] >= 2.0][:12]
            qual = len(strong) >= 1 if oidrv else (len(strong) >= 2 and (len(strong) >= 3 or rvol >= 3.5))
            if not qual:
                continue
            usd = tot / B.FX_HKD
            vol_ok = oidrv or rvol >= 1.8 or (usd >= 2.5e7 and rvol >= 1.2)
            floor = 0.0 if oidrv else 8e5
            if not (vol_ok and tot >= floor):
                continue
            feat = extract_features(c["rows"], spot, mult, dd, bv, oi, tot, rvol)
            if not feat:
                continue
            hb = bars[sehk]
            idx = None
            for i in range(len(hb) - 1, -1, -1):
                if hb[i]["d"] <= day:
                    idx = i
                    break
            if idx is None or idx < PRE or idx + 10 >= len(hb):
                continue
            base = hb[idx]["c"]
            if not base:
                continue
            r = {"d": day, "code": sehk, "name": hk[sehk]["name"]}
            for hz in HORIZONS:
                r[f"r{hz}"] = round((hb[idx + hz]["c"] / base - 1) * 100, 2)
            r["pre5"] = round((base / hb[idx - PRE]["c"] - 1) * 100, 2)
            r.update(feat)
            cands.append(r)
        vh["hk"][day] = snap
        # keep top-8 by current composite score so grid search has a pool
        cands.sort(key=lambda x: -(0.25 * x["inten_n"] + 0.16 * x["rvol_n"] +
                                   0.14 * x["prem_n"] + 0.45 * x["oi_n"]))
        recs.extend(cands[:8])
    return recs


def grid_search(recs):
    """时间顺序样本外: train = 前 70%, test = 后 30%。"""
    recs = sorted(recs, key=lambda x: x["d"])
    split = int(len(recs) * 0.7)
    train, test = recs[:split], recs[split:]
    out = {"n_train": len(train), "n_test": len(test),
           "train_window": [train[0]["d"], train[-1]["d"]] if train else None,
           "test_window": [test[0]["d"], test[-1]["d"]] if test else None}

    # same-window baseline (all HK names over test window) approximations:
    # use unconditional r10 of the pooled candidate set as a proxy.
    base10 = sum(r["r10"] for r in recs) / len(recs) if recs else 0

    def evaluate(rows, w, share, flip, min_score, min_rvol, only_oi):
        picks = []
        for r in rows:
            if r["score_w"] < min_score or r["rvol"] < min_rvol:
                continue
            if only_oi and not r["oi_driven"]:
                continue
            flow = (1 - share) * r["flow_prem"] + share * r["oi_skew"]
            if flip:
                flow = -flow
            if abs(flow) <= 0.12:
                continue
            picks.append((flow, r["r10"]))
        bull = [x for _, x in picks if False]  # placeholder
        b = [x for f, x in picks if f > 0]
        s = [x for f, x in picks if f < 0]
        mb = sum(b) / len(b) if b else 0
        ms = sum(s) / len(s) if s else 0
        return {"n": len(picks), "bull_n": len(b), "bear_n": len(s),
                "bull_r10": round(mb, 2), "bear_r10": round(ms, 2),
                "spread": round(mb - ms, 2),
                "avg_r10": round((sum(b) + sum(s)) / len(picks), 2) if picks else 0}

    # attach default weighted score to each record
    for r in recs:
        r["score_w"] = 10 * (0.25 * r["inten_n"] + 0.16 * r["rvol_n"] +
                             0.14 * r["prem_n"] + 0.45 * r["oi_n"])

    configs = []
    # weight grid (must sum to 1); focus on oi vs intensity tradeoff
    wgrid = [
        (0.25, 0.16, 0.14, 0.45),  # current v4
        (0.15, 0.10, 0.10, 0.65),  # oi-heavy
        (0.10, 0.10, 0.05, 0.75),
        (0.40, 0.20, 0.15, 0.25),  # volume-heavy (legacy-ish)
        (0.20, 0.20, 0.20, 0.40),
        (0.30, 0.10, 0.10, 0.50),
        (0.10, 0.15, 0.05, 0.70),
        (0.05, 0.05, 0.05, 0.85),
    ]
    shares = [0.0, 0.25, 0.55, 0.75, 1.0]
    flips = [False, True]
    out["base10_proxy"] = round(base10, 2)

    results = []
    for w in wgrid:
        for r in recs:
            r["score_w"] = 10 * (w[0] * r["inten_n"] + w[1] * r["rvol_n"] +
                                 w[2] * r["prem_n"] + w[3] * r["oi_n"])
        for share in shares:
            for flip in flips:
                for min_score in (0, 5.5, 7.0):
                    for only_oi in (False, True):
                        tr = evaluate(train, w, share, flip, min_score, 0, only_oi)
                        if tr["n"] < 20:
                            continue
                        te = evaluate(test, w, share, flip, min_score, 0, only_oi)
                        results.append({"w": w, "share": share, "flip": flip,
                                        "min_score": min_score, "only_oi": only_oi,
                                        "train": tr, "test": te,
                                        "train_spread": tr["spread"], "test_spread": te["spread"]})

    # rank by train spread>0 first, then test spread; report both
    pos = [r for r in results if r["train_spread"] > 0]
    pos.sort(key=lambda x: -x["train_spread"])
    out["best_by_train_positive"] = pos[:10]
    # also best by combined (train+test) spread
    combos = sorted(results, key=lambda x: -(x["train_spread"] + x["test_spread"]))[:10]
    out["best_by_combined"] = combos
    out["current_v4"] = [r for r in results if r["w"] == wgrid[0] and r["share"] == 0.55
                         and not r["flip"] and r["min_score"] == 0 and not r["only_oi"]][:1]
    out["n_configs"] = len(results)
    return out


FACTORS = ("iv_skew_25d", "term_slope", "pcr_vol", "pcr_oi",
           "pcr_doi", "pcr_oi_delta", "gex_per_oi")

# A factor is only allowed into the live score if it adds predictive power on
# top of the v5 signal (pure OI skew, contrarian). Sign convention: positive
# `flow` => predicted bearish. A factor whose high values precede HIGH returns
# must therefore enter with a NEGATIVE coefficient (more bullish flow).
FACTOR_SIGN = {"iv_skew_25d": -1, "term_slope": 1,
               "pcr_vol": -1, "pcr_oi": -1, "pcr_doi": -1,
               "pcr_oi_delta": -1, "gex_per_oi": -1}


def incremental_test(recs):
    """Does a factor improve the v5 OOS long/short spread when blended into
    the direction signal?  v5 flow = oi_skew; we test flow' = oi_skew +
    alpha * z(factor) with z a cross-sectional rank score in [-1,1] over the
    sample. Report OOS spread for alpha in {0,.25,.5,1}. Only a factor whose
    OOS spread rises monotonically (or clearly at best alpha) and beats the
    alpha=0 baseline is worth carrying into production.
    """
    recs = sorted(recs, key=lambda x: x["d"])
    split = int(len(recs) * 0.7)
    train, test = recs[:split], recs[split:]

    def zmap(rows, key):
        vals = sorted(r[key] for r in rows if r.get(key) is not None)
        if not vals:
            return {}
        lo, hi = vals[0], vals[-1]
        span = hi - lo or 1
        return {id(r): (2 * (r[key] - lo) / span - 1) for r in rows
                if r.get(key) is not None}

    def spread(rows, key, alpha, zm):
        picks = []
        for r in rows:
            base = r.get("oi_skew", 0) or 0
            z = zm.get(id(r), 0)
            flow = base + alpha * FACTOR_SIGN.get(key, 1) * z
            if abs(flow) <= 0.12 or r.get("r10") is None:
                continue
            picks.append((flow, r["r10"]))
        b = [x for f, x in picks if f > 0]   # bearish
        s = [x for f, x in picks if f < 0]   # bullish
        mb = sum(b) / len(b) if b else 0
        ms = sum(s) / len(s) if s else 0
        return {"n": len(picks), "spread": round(mb - ms, 2),
                "bull_r10": round(ms, 2), "bear_r10": round(mb, 2)}

    out = {"n_train": len(train), "n_test": len(test), "factors": {}}
    for key in FACTORS:
        # fit z-normalisation on train, apply to both (no look-ahead in scale)
        zm = zmap(train, key)
        row = {}
        for alpha in (0, 0.25, 0.5, 1.0):
            row[f"a{alpha}"] = {"train": spread(train, key, alpha, zm),
                                "test": spread(test, key, alpha, zm)}
        out["factors"][key] = row
    return out


def factor_analysis(recs):
    """Time-ordered OOS single-factor test: split 70/30, rank by each factor,
    compare top vs bottom quantile mean r10 (the same long/short spread
    objective used by grid_search), plus Spearman-style rank IC.

    Factors are computed exclusively from the archived session's own chain,
    so there is no look-ahead.  A factor is worth carrying into the live
    score only when the OOS spread is stable in sign and non-trivial.
    """
    recs = sorted(recs, key=lambda x: x["d"])
    split = int(len(recs) * 0.7)
    train, test = recs[:split], recs[split:]
    out = {"n_train": len(train), "n_test": len(test),
           "test_window": [test[0]["d"], test[-1]["d"]] if test else None,
           "factors": {}}

    def ic(rows, key):
        pairs = [(r[key], r["r10"]) for r in rows
                 if r.get(key) is not None and r.get("r10") is not None]
        if len(pairs) < 12:
            return None, 0
        xs = [p[0] for p in pairs]
        ys = [p[1] for p in pairs]

        def rank(v):
            order = sorted(range(len(v)), key=lambda i: v[i])
            rk = [0] * len(v)
            i = 0
            while i < len(order):
                j = i
                while j + 1 < len(order) and v[order[j + 1]] == v[order[i]]:
                    j += 1
                avg = (i + j) / 2 + 1
                for k in range(i, j + 1):
                    rk[order[k]] = avg
                i = j + 1
            return rk

        rx, ry = rank(xs), rank(ys)
        mx, my = sum(rx) / len(rx), sum(ry) / len(ry)
        num = sum((a - mx) * (b - my) for a, b in zip(rx, ry))
        den = (sum((a - mx) ** 2 for a in rx) * sum((b - my) ** 2 for b in ry)) ** 0.5
        return (round(num / den, 3) if den else None), len(pairs)

    def spread(rows, key):
        pairs = [(r[key], r["r10"]) for r in rows
                 if r.get(key) is not None and r.get("r10") is not None]
        if len(pairs) < 20:
            return None
        pairs.sort(key=lambda p: p[0])
        q = max(5, len(pairs) // 4)
        lo = [p[1] for p in pairs[:q]]
        hi = [p[1] for p in pairs[-q:]]
        mlo = sum(lo) / len(lo)
        mhi = sum(hi) / len(hi)
        return {"n": len(pairs), "low_mean": round(mlo, 2),
                "high_mean": round(mhi, 2), "spread": round(mhi - mlo, 2)}

    for key in FACTORS:
        tr_ic, tr_n = ic(train, key)
        te_ic, te_n = ic(test, key)
        out["factors"][key] = {
            "train_ic": tr_ic, "test_ic": te_ic, "test_n": te_n,
            "train_spread": spread(train, key), "test_spread": spread(test, key),
        }
    return out


def main():
    print("[research] extracting HK candidate features ...")
    recs = collect_hk()
    print(f"[research] collected {len(recs)} candidates")
    out = {"generated_at": datetime.now(B.timezone(timedelta(hours=8))).isoformat(timespec="seconds"),
           "hk": grid_search(recs), "hk_candidates": len(recs),
           "factors": factor_analysis(recs),
           "incremental": incremental_test(recs),
           "us_note": ("美股无公开历史期权链，无法做与港股同口径的事件回测；"
                       "oihist 快照自上线日起累积。美股权重只能依据当前截面特征与港股训练结论谨慎设定。")}
    with open(REPORT, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
    # Publish just the factor test to data/ so the static page can render it.
    fac_payload = {"generated_at": out["generated_at"],
                   "factors": out["factors"],
                   "incremental": out["incremental"],
                   "hk_candidates": len(recs),
                   "note": ("时间顺序 70/30 样本外；IC=Spearman 秩相关；"
                            "价差=因子最高四分位减最低四分位的平均 10 日收益；"
                            "增量检验=因子按 alpha 融入 v5 信号后的价差变化。")}
    with open(os.path.join(DATA, "research_factors.json"), "w", encoding="utf-8") as f:
        json.dump(fac_payload, f, ensure_ascii=False, separators=(",", ":"))
    print("[research] wrote", REPORT, "and data/research_factors.json")
    print(json.dumps({"hk_candidates": len(recs),
                      "base10_proxy": out["hk"].get("base10_proxy"),
                      "top_train_positive": out["hk"]["best_by_train_positive"][:3],
                      "current_v4": out["hk"].get("current_v4")}, ensure_ascii=False, indent=1))
    return 0


if __name__ == "__main__":
    sys.exit(main())
