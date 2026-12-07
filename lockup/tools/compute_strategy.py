#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
解禁策略计算 (阶段2): 读取 cache/bt_events.json + K线缓存
- 平均CAR曲线 (市场×类型)
- 因子分组统计 (解禁规模占比 / 个股市值 / 解禁前涨跌幅 / 换手率·量能)
- 网格搜索策略: 事前规避 / 事后抄底 / 事前做空
- 对未来一周解禁个股输出预计影响 / 跌幅范围 / 交易方向 / 持有期限
输出: data/strategy-data.json
"""
import argparse, datetime as dt, json, os, re, sys
import concurrent.futures as cf
import requests

HERE = os.path.dirname(os.path.abspath(__file__))
CACHE = os.path.join(HERE, "cache")
sys.path.insert(0, HERE)
from backtest import load, save, kline_market, BENCH, add_months, peer_bench  # noqa

UA_EMW = {"User-Agent": "Mozilla/5.0 Chrome/120", "Referer": "https://emweb.securities.eastmoney.com/"}
SIZE_BUCKETS = [(0, 3, "<3%"), (3, 8, "3~8%"), (8, 15, "8~15%"), (15, 999, ">15%")]
CAP_BUCKETS = [(0, 50, "<50亿"), (50, 200, "50~200亿"), (200, 1000, "200~1000亿"), (1000, 1e9, ">1000亿")]
RUNUP_BUCKETS = [(-999, -10, "前期跌>10%"), (-10, 0, "前期跌0~10%"), (0, 15, "前期涨0~15%"), (15, 999, "前期涨>15%")]
TURN_BUCKETS = [(0, 1, "换手<1%"), (1, 3, "换手1~3%"), (3, 7, "换手3~7%"), (7, 999, "换手>7%")]


def bucket_of(v, buckets):
    if v is None:
        return None
    for lo, hi, name in buckets:
        if lo <= v < hi:
            return name
    return None


def tstat(x):
    n = len(x)
    if n < 3:
        return 0
    m = sum(x) / n
    var = sum((t - m) ** 2 for t in x) / (n - 1)
    if var <= 0:
        return 0
    return m / (var / n) ** 0.5


def ret_at(rows, i0, i1):
    try:
        return (rows[i1]["c"] / rows[i0]["c"] - 1) * 100
    except Exception:
        return None


def maxdd(rows, i0, i1):
    try:
        peak, dd = rows[i0]["c"], 0.0
        for k in range(i0, i1 + 1):
            c = rows[k]["c"]
            peak = max(peak, c)
            dd = min(dd, c / peak - 1)
        return dd * 100
    except Exception:
        return None


def locate(rows, ev_date):
    dates = [r["d"] for r in rows]
    if ev_date in dates:
        return dates.index(ev_date)
    after = [k for k, d in enumerate(dates) if d >= ev_date]
    return after[0] if after else None


def car_curve(rows, bench_rows, ev_date, lo=-20, hi=40):
    """解禁前后累计超额收益曲线。
    基准 = 解禁日(T0)前一交易日收盘, 即曲线在 T-1 处为 0, T0 点即为解禁当日的超额收益。
    (旧版本以 T0 收盘为 0 点, 会把解禁当天的冲击吃掉, 低估解禁效应)"""
    i = locate(rows, ev_date)
    if i is None:
        return None
    b0 = i - 1                                  # 基准下标: 解禁前一交易日
    if b0 + lo < 0 or i + hi >= len(rows):
        return None
    bd = [r["d"] for r in bench_rows]
    bc = [r["c"] for r in bench_rows]
    bmap = {d: k for k, d in enumerate(bd)}
    bi = bmap.get(rows[i]["d"])
    if bi is None:
        cand = [k for k, d in enumerate(bd) if d >= rows[i]["d"]]
        if not cand:
            return None
        bi = cand[0]
    bb = bi - 1                                 # 基准对应基准指数的前一日
    if bb < 0 or bi + hi >= len(bc) or bi + lo < 0:
        return None
    out = []
    for k in range(lo, hi + 1):                 # k = 相对 T0 的交易日偏移
        sr = rows[i + k]["c"] / rows[b0]["c"] - 1
        br = bc[bi + k] / bc[bb] - 1
        out.append(round((sr - br) * 100, 2))
    return out


def get_hk_total_shares(codes):
    c = load("hk_ts2.json") or {}
    todo = [x for x in codes if x not in c]
    for i in range(0, len(todo), 20):
        for code in todo[i:i + 20]:
            try:
                r = requests.get("https://datacenter.eastmoney.com/securities/api/data/v1/get", headers=UA_EMW,
                                 params=dict(reportName="RPT_HKF10_INFO_EQUITY", columns="ALL", pageSize=200,
                                             pageNumber=1, filter=f'(SECUCODE="{code}.HK")',
                                             source="HSF10", client="PC"), timeout=15).json()
                rows = ((r.get("result") or {}).get("data")) or []
                if rows:
                    latest = max(rows, key=lambda x: x.get("CHANGE_DATE") or "")
                    if latest.get("TOTAL_SHARES"):
                        c[code] = int(latest["TOTAL_SHARES"])
            except Exception:
                pass
    if todo:
        save("hk_ts2.json", c)
    return c


def get_us_caps(codes):
    """美股市值(亿, USD) —— stockanalysis.com 个股页; 仅缓存成功, 失败自动重试"""
    c = load("us_caps.json") or {}
    todo = [x for x in codes if x not in c]

    def dl(t):
        try:
            txt = requests.get(f"https://stockanalysis.com/stocks/{t.lower()}/",
                               headers={"User-Agent": "Mozilla/5.0 Chrome/120"}, timeout=20).text
            i = txt.find("market-cap/")
            m = re.search(r">([0-9.]+)\s*([TBM])\b", txt[i:i + 1500]) if i >= 0 else None
            if m:
                mult = {"T": 1e4, "B": 10.0, "M": 0.01}[m.group(2)]
                return t, round(float(m.group(1)) * mult, 2)
        except Exception:
            pass
        return t, None

    if todo:
        with cf.ThreadPoolExecutor(6) as ex:
            for t, v in ex.map(dl, todo):
                if v:
                    c[t] = v
        save("us_caps.json", c)
    return c


def enrich(events):
    """补充因子: 个股市值 / 解禁占比(占流通or总) / 换手率"""
    hk_codes = sorted({e["code"] for e in events if e["market"] == "hk"})
    hk_ts = get_hk_total_shares(hk_codes) if hk_codes else {}
    us_codes = sorted({e["code"] for e in events if e["market"] == "us"})
    us_caps = get_us_caps(us_codes) if us_codes else {}
    for e in events:
        mkt = e["market"]
        rows = e.get("_rows") or []
        i = e.get("_i")
        px = e.get("px") or (rows[i - 1]["c"] if rows and i and i > 0 else None)
        # 个股市值(亿, 本币)
        if mkt == "a":
            if e.get("ratioTotal") and e["ratioTotal"] > 0.05 and e.get("sharesWan"):
                total_shares_wan = e["sharesWan"] / (e["ratioTotal"] / 100)
                e["capYi"] = total_shares_wan * px / 1e4 if px else None
        elif mkt == "hk":
            ts = hk_ts.get(e["code"])
            if ts and px:
                e["capYi"] = ts * px / 1e8
        else:  # us: stockanalysis 个股页市值
            e["capYi"] = us_caps.get(e["code"])
        # 解禁规模占比: 解禁市值/个股市值
        if e.get("capYi") and e.get("mcapWan"):
            e["sizeRatio"] = round(e["mcapWan"] / 1e4 / e["capYi"] * 100, 2)
        elif mkt == "a" and e.get("ratioFloat"):
            e["sizeRatio"] = e["ratioFloat"]
        elif e.get("ratioTotal"):
            e["sizeRatio"] = e["ratioTotal"]
        # 换手率: 解禁前5日均换手 (A股: 量(手)*100/流通股(万股)*1e4)
        if mkt == "a" and rows and i and e.get("floatWan"):
            try:
                v5 = sum(r["v"] for r in rows[i - 5:i]) / 5
                e["turn5"] = round(v5 * 100 / (e["floatWan"] * 1e4) * 100, 2)
            except Exception:
                pass
        elif mkt == "hk" and rows and i and hk_ts.get(e["code"]):
            try:
                v5 = sum(r["v"] for r in rows[i - 5:i]) / 5
                e["turn5"] = round(v5 / hk_ts[e["code"]] * 100, 2)
            except Exception:
                pass
        # 量能尖峰: 解禁后5日均量/前20日均量
        if rows and i:
            try:
                v20 = sum(r["v"] for r in rows[i - 20:i]) / 20
                e["volspike"] = round(sum(r["v"] for r in rows[i:i + 5]) / 5 / v20, 2) if v20 > 0 else None
            except Exception:
                pass
    return events


def group_stats(evs, label, factor=None):
    """一组事件的统计: n, 胜率(d20<0), d0/d5/d20均值中位, 最大回撤, t值。
    收益一律用相对基准的超额(x*), 缺失时回退绝对收益(d*); 基准价=解禁前一交易日收盘"""
    def collect(key, alt=None):
        vals = [e[key] for e in evs if e.get(key) is not None]
        if not vals and alt:
            vals = [e[alt] for e in evs if e.get(alt) is not None]
        return vals
    d0 = collect("x0", "d0")
    d5, d20, dd = collect("x5", "d5"), collect("x20", "d20"), collect("dd20x", "dd20")
    pre5 = collect("pre5")
    n = len(evs)
    if n == 0:
        return None
    med = lambda v: sorted(v)[len(v) // 2] if v else None
    return {
        "label": label, "factor": factor or "all", "n": n,
        "winD20": round(sum(1 for x in d20 if x < 0) / len(d20) * 100, 1) if d20 else None,
        "avgD0": round(sum(d0) / len(d0), 2) if d0 else None,
        "avgD5": round(sum(d5) / len(d5), 2) if d5 else None,
        "avgD20": round(sum(d20) / len(d20), 2) if d20 else None,
        "medD20": round(med(d20), 2) if d20 else None,
        "p25D20": round(sorted(d20)[max(0, int(len(d20) * .25))], 2) if d20 else None,
        "p75D20": round(sorted(d20)[min(len(d20) - 1, int(len(d20) * .75))], 2) if d20 else None,
        "avgDD20": round(sum(dd) / len(dd), 2) if dd else None,
        "tD20": round(tstat(d20), 2) if d20 else None,
        "avgPre5": round(sum(pre5) / len(pre5), 2) if pre5 else None,
    }


def build_groups(events):
    """因子分组: 市场×类型, 再按规模/市值/涨跌幅/换手分桶"""
    groups = []
    for mkt in ("a", "hk", "us"):
        seg = [e for e in events if e["market"] == mkt]
        base = group_stats(seg, {"a": "A股全部", "hk": "港股全部", "us": "美股全部"}[mkt])
        if base:
            base.update(market=mkt, catKey="all")
            groups.append(base)
        for ck in sorted({e["catKey"] for e in seg}):
            sub = [e for e in seg if e["catKey"] == ck]
            g = group_stats(sub, ck)
            if g and g["n"] >= 15:
                g.update(market=mkt, catKey=ck)
                groups.append(g)
        # 因子分桶 (固定类型=全部, 避免碎片化)
        mkt_name = {"a": "A股", "hk": "港股", "us": "美股"}[mkt]
        for fac, buckets, key in (("size", SIZE_BUCKETS, "sizeRatio"), ("cap", CAP_BUCKETS, "capYi"),
                                  ("runup", RUNUP_BUCKETS, "runup20"), ("turn", TURN_BUCKETS, "turn5")):
            for lo, hi, name in buckets:
                sub = [e for e in seg if e.get(key) is not None and lo <= e[key] < hi]
                g = group_stats(sub, name, factor=fac)
                if g and g["n"] >= 20:
                    g.update(market=mkt, catKey="all", factorRange=[lo, hi])
                    groups.append(g)
    return groups


def optimize_strategies(events, groups):
    """网格搜索: 每个市场×类型段, 寻找显著优于持有的策略"""
    strategies = []
    HOLD_OPTIONS = [(1, 5), (1, 10), (1, 20), (2, 10), (3, 20), (5, 20), (5, 40), (10, 20)]
    for mkt in ("a", "hk", "us"):
        seg = [e for e in events if e["market"] == mkt]
        mkt_name = {"a": "A股", "hk": "港股", "us": "美股"}[mkt]
        segs = [("all", seg)] + [(ck, [e for e in seg if e["catKey"] == ck]) for ck in sorted({e["catKey"] for e in seg})]
        # 细分: 类型×规模占比
        fine = []
        for ck, sub in segs:
            for lo, hi, name in SIZE_BUCKETS:
                s2 = [e for e in sub if e.get("sizeRatio") is not None and lo <= e["sizeRatio"] < hi]
                if len(s2) >= 30:
                    fine.append((f"{ck}|size:{name}", s2))
        for ck, sub in segs:
            for lo, hi, name in RUNUP_BUCKETS:
                s2 = [e for e in sub if e.get("runup20") is not None and lo <= e["runup20"] < hi]
                if len(s2) >= 30:
                    fine.append((f"{ck}|runup:{name}", s2))
        for tag, sub in fine + segs:
            if len(sub) < 30:
                continue
            # 1) 事前规避: T-5卖, T+10买回 → 价值 = -(T-5→T+10收益)
            avoid = []
            for e in sub:
                i = e["_i"]
                r = ret_at(e["_rows"], i - 5, min(i + 10, len(e["_rows"]) - 1))
                if r is not None:
                    avoid.append(-r)
            if len(avoid) >= 30 and tstat(avoid) > 1.8 and sum(avoid) / len(avoid) > 1.5:
                strategies.append({
                    "market": mkt, "mktName": mkt_name, "segment": tag,
                    "id": f"avoid_{mkt}_{tag}", "name": "事前规避", "direction": "减仓/回避",
                    "rule": "解禁日前5个交易日卖出, 解禁后10个交易日买回",
                    "entry": "T-5卖出", "hold": 10,
                    "n": len(avoid), "avgRet": round(sum(avoid) / len(avoid), 2),
                    "winRate": round(sum(1 for x in avoid if x > 0) / len(avoid) * 100, 1),
                    "medRet": round(sorted(avoid)[len(avoid) // 2], 2),
                    "t": round(tstat(avoid), 2),
                })
            # 2) 事后抄底: T+k买, 持有h日
            best_buy = None
            for k, h in HOLD_OPTIONS:
                rs = []
                for e in sub:
                    i = e["_i"]
                    r = ret_at(e["_rows"], min(i + k, len(e["_rows"]) - 1), min(i + k + h, len(e["_rows"]) - 1))
                    if r is not None:
                        rs.append(r)
                if len(rs) < 30:
                    continue
                m = sum(rs) / len(rs)
                t = tstat(rs)
                cand = {"k": k, "h": h, "n": len(rs), "avgRet": round(m, 2), "winRate": round(sum(1 for x in rs if x > 0) / len(rs) * 100, 1),
                        "medRet": round(sorted(rs)[len(rs) // 2], 2), "t": round(t, 2)}
                if best_buy is None or (cand["t"] > 1.8 and m > (best_buy["avgRet"] if best_buy["t"] > 1.8 else -99)):
                    if t > 1.5 and m > 1.0:
                        best_buy = cand if (best_buy is None or m > best_buy["avgRet"]) else best_buy
            if best_buy and best_buy["t"] > 1.8:
                strategies.append({
                    "market": mkt, "mktName": mkt_name, "segment": tag,
                    "id": f"dip_{mkt}_{tag}", "name": "事后抄底", "direction": "买入",
                    "rule": f"解禁后第{best_buy['k']}个交易日收盘买入, 持有{best_buy['h']}个交易日",
                    "entry": f"T+{best_buy['k']}买入", "hold": best_buy["h"],
                    **best_buy,
                })
            # 3) 事前做空 (港股/美股可行, A股融券受限标注)
            if mkt in ("hk", "us"):
                short_pnl = []
                for e in sub:
                    i = e["_i"]
                    r = ret_at(e["_rows"], i - 5, min(i + 1, len(e["_rows"]) - 1))
                    if r is not None:
                        short_pnl.append(-r)
                if len(short_pnl) >= 30 and tstat(short_pnl) > 1.8 and sum(short_pnl) / len(short_pnl) > 1.0:
                    strategies.append({
                        "market": mkt, "mktName": mkt_name, "segment": tag,
                        "id": f"short_{mkt}_{tag}", "name": "事前做空", "direction": "做空",
                        "rule": "解禁日前5个交易日做空, 解禁次日回补",
                        "entry": "T-5做空", "hold": 1,
                        "n": len(short_pnl), "avgRet": round(sum(short_pnl) / len(short_pnl), 2),
                        "winRate": round(sum(1 for x in short_pnl if x > 0) / len(short_pnl) * 100, 1),
                        "medRet": round(sorted(short_pnl)[len(short_pnl) // 2], 2),
                        "t": round(tstat(short_pnl), 2),
                        "note": "需融券/期货工具, 注意借券成本" if mkt == "hk" else "",
                    })
    strategies.sort(key=lambda s: -s.get("t", 0))
    return strategies


def predict_upcoming(ld_path, events, strategies):
    """未来一周解禁个股 → 应用最优策略给出判断"""
    d = json.load(open(ld_path))
    today = dt.date.today()
    week_end = today + dt.timedelta(days=7)
    def match_strat(mkt, ck, size_b, runup_b):
        """选择与个股特征(类型/规模桶/前期涨跌桶)对齐的最优策略: 特异性优先, 再按t值"""
        best = None
        for s in strategies:
            if s.get("t", 0) <= 1.8 or s["market"] != mkt:
                continue
            parts = s["segment"].split("|")
            seg_ck, conds = parts[0], parts[1:]
            if seg_ck not in ("all", ck):
                continue
            ok = True
            for c in conds:
                if c.startswith("size:") and c[5:] != size_b:
                    ok = False
                elif c.startswith("runup:") and c[6:] != runup_b:
                    ok = False
            if not ok:
                continue
            score = (len(conds), s.get("t", 0))      # 条件越具体越优先
            if best is None or score > (len(best["segment"].split("|")) - 1, best.get("t", 0)):
                best = s
        return best
    seg_stats = {}
    for g in groups_cache:
        seg_stats[(g.get("market"), g.get("catKey"), g.get("factor"), g.get("label"))] = g

    out = []
    all_evs = events
    for mkt in ("a", "hk", "us"):
        for e in d[mkt]:
            try:
                ed = dt.date.fromisoformat(e["date"])
            except Exception:
                continue
            if not (today <= ed <= week_end):
                continue
            rows = kline_market(("sz" if mkt == "a" and e["code"][0] in "03" else
                                 "sh" if mkt == "a" else
                                 "hk" if mkt == "hk" else "us") + e["code"], mkt,
                                (today - dt.timedelta(days=365 * 2)).isoformat(), today.isoformat())
            i = locate(rows, e["date"]) if rows else None
            if rows and i is None:
                i = len(rows) - 1          # 未来事件: 以最新收盘为特征锚点
            # 特征
            runup = volspike = turn = None
            capYi = e.get("mcapYi")
            if rows and i and i >= 21:
                runup = round((rows[i - 1]["c"] / rows[i - 21]["c"] - 1) * 100, 2)
                try:
                    v20 = sum(r["v"] for r in rows[i - 20:i]) / 20
                    volspike = round(sum(r["v"] for r in rows[i:i + 5]) / 5 / v20, 2) if v20 > 0 else None
                except Exception:
                    pass
            if mkt == "a" and e.get("ratioTotal"):
                sizeRatio = e.get("ratioTotal")
            else:
                sizeRatio = e.get("ratioTotal")
            if e.get("mcapWan") and capYi:
                sizeRatio = round(e["mcapWan"] / 1e4 / capYi * 100, 2)
            # 匹配段
            ck = e.get("catKey") or "other"
            size_b = bucket_of(sizeRatio, SIZE_BUCKETS)
            runup_b = bucket_of(runup, RUNUP_BUCKETS)
            g_base = seg_stats.get((mkt, ck, "all", None)) or seg_stats.get((mkt, "all", "all", None)) or \
                     next((g for g in groups_cache if g.get("market") == mkt and g.get("factor") == "all"), None)
            g_size = next((g for g in groups_cache if g.get("market") == mkt and g.get("factor") == "size"
                           and g.get("label") == size_b and (g.get("catKey") == ck or g.get("catKey") == "all")), None) or \
                     next((g for g in groups_cache if g.get("market") == mkt and g.get("factor") == "size" and g.get("label") == size_b), None)
            g = g_size or g_base
            # 策略: 与个股类型/规模/前期涨跌特征对齐
            best = match_strat(mkt, ck, size_b, runup_b)
            # 方向与持有
            reasons = []
            if g and g.get("avgD20") is not None and g["factor"] == "size":
                reasons.append(f"历史同类({g['label']}规模)解禁后20日均值{g['avgD20']}%")
            elif g and g.get("avgD20") is not None:
                reasons.append(f"历史同类解禁后20日均值{g['avgD20']}%")
            if best and best["name"] == "事前规避":
                direction = "解禁前减仓/规避" if best["avgRet"] > 3 else "谨慎持有"
                hold = f"解禁后{best['hold']}个交易日再考虑回补"
                reasons.append(f"规避策略历史增益{best['avgRet']}%(胜率{best['winRate']}%)")
            elif best and best["name"] == "事后抄底":
                direction = f"解禁后{best['entry']}抄底" if best["avgRet"] > 2 else "观望"
                hold = f"持有{best['hold']}个交易日"
                reasons.append(f"抄底策略历史均值{best['avgRet']}%(胜率{best['winRate']}%)")
            elif best and best["name"] == "事前做空":
                direction = "可做空(专业工具)"
                hold = f"约{best['hold']}个交易日"
                reasons.append(f"做空窗口历史均值{best['avgRet']}%(胜率{best['winRate']}%)")
            else:
                direction = "无明显规律, 持有/观望"
                hold = "—"
            # 跌幅范围
            drop = None
            if g and g.get("p25D20") is not None:
                lo, hi_ = min(g["p25D20"], g["p75D20"]), max(g["p25D20"], g["p75D20"])
                drop = [round(lo, 1), round(hi_, 1)] if g["p75D20"] < 0 or g["p25D20"] < 0 else [round(g["p25D20"], 1), round(g["p75D20"], 1)]
            impact = "负面" if (g and (g.get("avgD20") or 0) < -1.5) else ("中性偏负" if (g and (g.get("avgD20") or 0) < 0) else "中性/无明显压制")
            n = g["n"] if g else 0
            conf = "高" if n >= 100 and abs(g.get("tD20") or 0) > 2 else ("中" if n >= 40 else "低(样本少)")
            out.append({
                "market": mkt, "code": e["code"], "name": e["name"], "date": e["date"],
                "cat": e.get("cat"), "catKey": ck,
                "sharesWan": e.get("sharesWan"), "ratioTotal": e.get("ratioTotal"),
                "mcapWan": e.get("mcapWan"), "price": e.get("price"),
                "sizeBucket": size_b, "runup20": runup, "sizeRatio": sizeRatio,
                "impact": impact, "dropRange": drop,
                "direction": direction, "hold": hold,
                "confidence": conf, "segN": n, "reasons": reasons,
                "segAvgD20": g.get("avgD20") if g else None,
                "segMedD20": g.get("medD20") if g else None,
                "segWin": g.get("winD20") if g else None,
                "strategy": {"name": best["name"], "rule": best["rule"], "id": best["id"]} if best else None,
            })
    return out


groups_cache = []


def main():
    global groups_cache
    ap = argparse.ArgumentParser()
    ap.add_argument("--outdir", default=os.path.join(HERE, "..", "data"))
    ap.add_argument("--ld", default=os.path.join(HERE, "..", "data", "lockup-data.json"))
    args = ap.parse_args()
    events = load("bt_events.json")
    if not events:
        print("先运行 backtest.py 生成 cache/bt_events.json")
        return
    today = dt.date.today()
    start = (today - dt.timedelta(days=365 * 5)).isoformat()

    # 重新挂载K线 (阶段1缓存)
    print("[K线] 挂载缓存...", flush=True)
    for e in events:
        mkt = e["market"]
        pfx = "sz" if mkt == "a" and e["code"][0] in "03" else ("sh" if mkt == "a" else ("hk" if mkt == "hk" else "us"))
        rows = kline_market(pfx + e["code"], mkt, start, today.isoformat())
        i = locate(rows, e["date"]) if rows else None
        e["_rows"] = rows
        e["_i"] = i if (i and i >= 21 and i + 45 < len(rows)) else None

    # 只保留完整窗口事件用于统计
    full = [e for e in events if e["_i"]]
    print(f"[样本] 完整窗口事件 {len(full)}/{len(events)}", flush=True)

    print("[因子] 补充市值/换手率...", flush=True)
    enrich(full)

    print("[曲线] 计算CAR...", flush=True)
    bench = {}
    for m in ("a", "hk", "us"):
        seen, rl = set(), []
        for e in full:
            if e["market"] == m and e["code"] not in seen and e.get("_rows"):
                seen.add(e["code"]); rl.append(e["_rows"])
        bench[m] = peer_bench(rl) if len(rl) >= 30 else kline_market(BENCH[m], m, start, today.isoformat())
        print(f"  [基准] {m}: 同池等权 {len(rl)} 只", flush=True)
    curves = {}
    labels = list(range(-20, 41))
    for mkt in ("a", "hk", "us"):
        seg = [e for e in full if e["market"] == mkt and e["market"] == mkt]
        curves[mkt] = {"labels": labels, "n": len(seg)}
        # 全部 + 按类型
        pool = [("all", seg)] + [(ck, [e for e in seg if e["catKey"] == ck])
                                 for ck in {e["catKey"] for e in seg} if sum(1 for e in seg if e["catKey"] == ck) >= 20]
        for tag, sub in pool:
            cs = []
            for e in sub:
                c = car_curve(e["_rows"], bench[mkt], e["date"])
                if c and len(c) == len(labels):
                    cs.append(c)
            if cs:
                avg = [round(sum(x[k] for x in cs) / len(cs), 2) for k in range(len(labels))]
                med = [round(sorted(x[k] for x in cs)[len(cs) // 2], 2) for k in range(len(labels))]
                p25 = [round(sorted(x[k] for x in cs)[max(0, int(len(cs) * .25))], 2) for k in range(len(labels))]
                p75 = [round(sorted(x[k] for x in cs)[min(len(cs) - 1, int(len(cs) * .75))], 2) for k in range(len(labels))]
                key = "all" if tag == "all" else tag
                curves[mkt][key] = {"avg": avg, "med": med, "p25": p25, "p75": p75, "n": len(cs)}

    print("[分组] 统计...", flush=True)
    groups_cache = build_groups(full)

    print("[策略] 网格搜索...", flush=True)
    strats = optimize_strategies(full, groups_cache)

    print("[预测] 未来一周...", flush=True)
    upcoming = predict_upcoming(args.ld, full, strats)

    data = {
        "meta": {
            "generatedAt": dt.datetime.now().strftime("%Y-%m-%d %H:%M"),
            "generatedDate": today.isoformat(),
            "period": f"{start} ~ {(today - dt.timedelta(days=75)).isoformat()}",
            "samples": {m: sum(1 for e in full if e["market"] == m) for m in ("a", "hk", "us")},
            "note": "事件研究法, 收益基准价=解禁日前一交易日收盘(故解禁后收益包含解禁当日涨跌), 相对各市场同池等权基准(样本股各自自首个交易日归一后等权平均,消除大小盘风格差)的超额收益; 美股解禁默认按IPO+180天惯例, 手工登记的特殊解禁安排(如阶梯式解禁)以实际日期计; 策略回测含幸存者偏差与流动性假设, 仅供研究参考",
        },
        "curves": curves,
        "groups": groups_cache,
        "strategies": strats,
        "upcoming": upcoming,
    }
    os.makedirs(args.outdir, exist_ok=True)
    out = os.path.join(args.outdir, "strategy-data.json")
    with open(out, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False)
    print(f"[done] -> {out} | 策略 {len(strats)} 个, 未来一周 {len(upcoming)} 条", flush=True)


if __name__ == "__main__":
    main()
