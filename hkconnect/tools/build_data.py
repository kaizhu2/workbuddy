#!/usr/bin/env python3
"""聚合港股通数据 -> 站点JSON + 板块显著性分析 + 信号回测与建议"""
import json, os, glob, math, statistics, datetime, collections

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SITE = os.path.join(ROOT, "data")
os.makedirs(SITE, exist_ok=True)

EM_END = "2025-12-04"     # 东财口径覆盖到此
HKX_START = "2025-12-05"  # HKEX 全量口径从此开始

# ---------- GICS 映射 ----------
TV2GICS = {
    "Energy Minerals": "能源", "Non-Energy Minerals": "原材料", "Utilities": "公用事业",
    "Consumer Durables": "可选消费", "Consumer Non-Durables": "必需消费",
    "Consumer Services": "可选消费", "Retail Trade": "可选消费",
    "Health Technology": "医疗保健", "Health Services": "医疗保健",
    "Finance": "金融", "Technology Services": "信息技术", "Electronic Technology": "信息技术",
    "Communications": "通讯服务", "Industrial Services": "工业", "Commercial Services": "工业",
    "Producer Manufacturing": "工业", "Process Industries": "工业", "Transportation": "工业",
    "Distribution Services": "工业", "Real Estate Development": "房地产",
    "Real Estate Management & Development": "房地产", "Equity Real Estate Investment Trusts (REITs)": "房地产",
}
HSIC2GICS = {
    "药品及生物科技": "医疗保健", "其他医疗保健": "医疗保健", "地产": "房地产",
    "工业工程": "工业", "公用事业": "公用事业", "工用运输": "工业", "食物饮品": "必需消费",
    "旅游及消闲设施": "可选消费", "软件服务": "信息技术", "其他金融": "金融", "银行": "金融",
    "一般金属及矿石": "原材料", "汽车": "可选消费", "资讯科技器材": "信息技术", "建筑": "工业",
    "纺织及服饰": "可选消费", "媒体及娱乐": "通讯服务", "家庭电器及用品": "可选消费",
    "保险": "金融", "专业零售": "可选消费", "石油及天然气": "能源", "原材料": "原材料",
    "煤炭": "能源", "支援服务": "工业", "电讯": "通讯服务", "综合企业": "工业",
    "半导体": "信息技术", "黄金及贵金属": "原材料", "农业产品": "必需消费",
    "消费者主要零售商": "可选消费", "工用支援": "工业",
}

# 中文 HSIC 行业名 → GICS 英文二级行业（用于无 TV 分类的标的，避免形成幽灵分组）
CN2IND = {
    "银行": "Major Banks", "保险": "Multi-Line Insurance", "其他金融": "Finance/Rental/Leasing",
    "药品及生物科技": "Pharmaceuticals: Other", "其他医疗保健": "Medical Specialties",
    "地产": "Real Estate Development", "工业工程": "Industrial Machinery",
    "工用支援": "Industrial Specialties", "公用事业": "Electric Utilities",
    "支援服务": "Miscellaneous Commercial Services", "旅游及消闲设施": "Hotels/Resorts/Cruise lines",
    "食物饮品": "Food: Major Diversified", "纺织及服饰": "Textiles", "煤炭": "Coal",
    "工用运输": "Other Transportation", "软件服务": "Packaged Software", "综合企业": "Miscellaneous Manufacturing",
    "电讯": "Major Telecommunications", "媒体及娱乐": "Media Conglomerates", "汽车": "Motor Vehicles",
    "消费者主要零售商": "Specialty Stores", "一般金属及矿石": "Other Metals/Minerals",
    "资讯科技器材": "Electronics/Appliances", "建筑": "Engineering & Construction",
    "专业零售": "Specialty Stores", "石油及天然气": "Integrated Oil", "黄金及贵金属": "Precious Metals",
    "农业产品": "Agricultural Commodities/Milling", "家庭电器及用品": "Electronics/Appliances",
    "半导体": "Semiconductors",
}

def load_tv():
    tv = json.load(open(f"{ROOT}/tv_all.json"))
    m = {}
    for d in tv:
        sym = d["s"].split(":")[1]
        name, sector, industry, mcap, typ = d["d"]
        m[sym] = {"name": name, "sector": sector, "industry": industry, "type": typ}
    return m

def load_days(kind, directory, ext=".json"):
    files = sorted(glob.glob(f"{ROOT}/{directory}/*{ext}"))
    days = {}
    for f in files:
        base = os.path.basename(f)
        if base.endswith(ext):
            day = base[:10]
            try:
                datetime.date.fromisoformat(day)
            except ValueError:
                continue
            days[day] = f
    return days

def classify(code, tv, hsic, name):
    key = code.lstrip("0") or "0"
    t = tv.get(key)
    typ, sector, industry = "stock", "其他", None
    if t:
        if t["type"] == "fund" or (t["industry"] and "Investment Trust" in (t["industry"] or "")):
            typ = "etf"
        if t["sector"] in TV2GICS:
            sector = TV2GICS[t["sector"]]
        elif t["industry"] and "Investment Trust" in t["industry"]:
            pass
        elif t["sector"]:
            sector = "其他"
        industry = t["industry"]
    if typ == "stock":
        h = hsic.get(name) or hsic.get(hsic_name_fix(name))
        if h:
            sector = h
            industry = hsic
    return typ, sector, industry

def hsic_name_fix(n): return n

def main():
    tv = load_tv()
    em_days = load_days("em", "data/daily")
    hkx_days = load_days("hkx", "data/hkex")
    all_dates = sorted(set(em_days) | set(hkx_days))
    print("dates:", len(all_dates), all_dates[0], "->", all_dates[-1])

    stocks = {}
    ratio = {}
    shares = {}
    name_src = {}
    hsic_of = {}
    # 东财期间
    name_day = {}   # code -> (day, name) 取最新一天的名字
    for day, f in em_days.items():
        di = all_dates.index(day)
        seen = set()
        for r in json.load(open(f)):
            if r.get("MUTUAL_TYPE") != "002":
                continue
            code = r["SECUCODE"][:5]
            if code.startswith("8") or code.startswith("9"):
                continue
            seen.add(code)
            hsic_of[code] = r.get("INDUSTRY")
            nm = r.get("SECURITY_NAME_ABBR")
            if nm and day >= name_day.get(code, ("",))[0]:
                name_day[code] = (day, nm)
            ratio.setdefault(code, {})[di] = r.get("HOLD_SHARES_RATIO")
            shares.setdefault(code, {})[di] = r.get("HOLD_SHARES")
    # HKEX 期间 (全量含ETF)
    hkx_last = None
    for day, f in hkx_days.items():
        di = all_dates.index(day)
        data = json.load(open(f))
        for r in data:
            code = r["c"]
            if code.startswith("8") or code.startswith("9"):
                continue
            if r["n"] and day >= name_day.get(code, ("",))[0]:
                name_day[code] = (day, r["n"])
            ratio.setdefault(code, {})[di] = r["p"]
            shares.setdefault(code, {})[di] = r["s"]
        hkx_last = data
    # 最新名称
    for c, (_, nm) in name_day.items():
        name_src[c] = "并行交易临时柜台(02943)" if (c == "02943" and nm == "02943") else nm

    codes = sorted(ratio.keys())
    print("stocks:", len(codes))

    # 分类
    tvd = tv
    meta = []
    for code in codes:
        name = name_src.get(code, code)
        typ = "etf" if code in ETF_CODES else None
        key = code.lstrip("0") or "0"
        t = tvd.get(key)
        t_ind = (t or {}).get("industry") or ""
        if typ is None:
            # 仅 TradingView type=fund 判为 ETF；
            # REITs ("Real Estate Investment Trusts") 是地产信托不是基金，禁止子串误匹配
            typ = "etf" if (t and t.get("type") == "fund") else "stock"
        if typ == "etf":
            sector, industry = "ETF", "ETF"
        elif "Real Estate Investment Trusts" in t_ind:
            sector, industry = "房地产", "Real Estate Investment Trusts"
        elif t and t.get("sector") in TV2GICS:
            sector = TV2GICS[t["sector"]]
            industry = t.get("industry") or HSIC2GICS.get(hsic_of.get(code), "") or None
        else:
            h = hsic_of.get(code)
            sector = HSIC2GICS.get(h, "其他")
            industry = CN2IND.get(h, h) or None   # 中文行业名归一到 GICS 英文二级，避免幽灵分组
        # GICS 修正: 房地产类行业一律归房地产
        if industry and "Real Estate" in industry:
            sector = "房地产"
        # 知名公司 GICS 覆盖
        ov = OVERRIDES.get(code)
        if ov:
            sector, industry = ov
        meta.append({"c": code, "n": name, "t": typ, "s": sector, "i": industry})

    # 价格
    price = {}
    for f in glob.glob(f"{ROOT}/data/price/*.json"):
        code = os.path.basename(f)[:-5]
        price[code] = json.load(open(f))
    price_map = {}
    for code, series in price.items():
        p = {}
        for d, c in series:
            p[d] = c
        price_map[code] = p

    nd = len(all_dates)
    date_idx = {d: i for i, d in enumerate(all_dates)}

    def to_arr(dct, fill=None):
        arr = []
        for i in range(nd):
            v = dct.get(i)
            arr.append(round(v, 4) if isinstance(v, (int, float)) else v)
        return arr

    def ffill(arr):
        """前向填充: 某交易日缺失披露/价格时用最近一次有效值。"""
        out, last = [], None
        for v in arr:
            if v is not None:
                last = v
            out.append(last)
        return out

    def backfill_head(arr):
        """用首个有效值回填序列开头的空档(首个有效日之前)。"""
        first = next((v for v in arr if v is not None), None)
        if first is None:
            return arr
        out, started = [], False
        for v in arr:
            if v is not None:
                started = True
            out.append(v if started else first)
        return out

    LEGACY_CUTOFF = "2025-12-31"  # 持股首日不晚于此=老标的(口径切换致早期缺数据), 可回填

    def is_legacy(arr):
        for i, v in enumerate(arr):
            if v is not None:
                return all_dates[i] <= LEGACY_CUTOFF
        return False

    # ETF / 未细分行业等标的东财口径(≤2025-12-04)不披露, 持股首日在 2025-12-05(HKEX全量起点)。
    # 这类老标的用其首个有效值回填早期空档, 使市值曲线从区间起点连续; 2026 年新纳入标的保留真实起点。
    raw_ratio = {m["c"]: to_arr(ratio[m["c"]]) for m in meta if m["c"] in ratio}
    raw_shares = {m["c"]: to_arr(shares[m["c"]]) for m in meta if m["c"] in shares}
    ratio_arr, shares_arr = {}, {}
    for c, arr in raw_ratio.items():
        legacy = is_legacy(raw_shares.get(c, arr))
        ratio_arr[c] = ffill(backfill_head(arr) if legacy else arr)
    for c, arr in raw_shares.items():
        legacy = is_legacy(arr)
        shares_arr[c] = ffill(backfill_head(arr) if legacy else arr)
    close_arr = {}
    for m in meta:
        c = m["c"]
        pm = price_map.get(c, {})
        arr = [pm.get(d) for d in all_dates]
        # 兼容腾讯K线日期与数据日期错位: 用就近日期映射; 老标的缺价用前收盘价填充
        legacy = is_legacy(raw_shares.get(c, []))
        cl = [round(x, 4) if x else None for x in arr]
        close_arr[c] = ffill(backfill_head(cl) if legacy else cl)

    # 保存 series
    json.dump({"dates": all_dates,
               "ratio": ratio_arr, "shares": shares_arr, "close": close_arr},
              open(f"{SITE}/series.json", "w"), ensure_ascii=False, separators=(",", ":"))
    json.dump({"stocks": meta}, open(f"{SITE}/meta.json", "w"), ensure_ascii=False, separators=(",", ":"))
    print("saved series/meta")

    # ---------- 板块聚合 ----------
    sec_val = collections.defaultdict(lambda: [0.0] * nd)   # 港股通持仓市值(亿港元)
    sec_den = collections.defaultdict(lambda: [0.0] * nd)   # 全市值分母
    sec_flow = collections.defaultdict(lambda: [0.0] * nd)  # 增持金额(亿)
    ind_of = {m["c"]: m for m in meta}

    # 跨一级重名的二级行业(如 可选消费 与 工业 下都有 Textiles)聚合键需带一级前缀, 防止数据被合并
    ind_secs = collections.defaultdict(set)
    for m in meta:
        if m["t"] == "stock" and m["i"]:
            ind_secs[m["i"]].add(m["s"])
    dup_ind = {i for i, ss in ind_secs.items() if len(ss) > 1}

    for m in meta:
        c = m["c"]
        if c not in shares_arr or c not in close_arr:
            continue
        g1 = m["s"]
        # g2 为二级分组; ETF(s=i='ETF')与未细分股(i=None→回退一级)的 g2 与 g1 相同,
        # 必须跳过第二次累加, 否则该分组市值/净流入被双倍计数
        g2 = (f"{m['s']}|{m['i']}" if m["i"] in dup_ind else m["i"]) or m["s"]
        for i in range(nd):
            s = shares_arr[c][i]
            p = close_arr[c][i]
            if not s or not p:
                continue
            v = s * p / 1e8
            sec_val["ALL"][i] += v
            sec_val[g1][i] += v
            sec_den[g1][i] += v / (ratio_arr[c][i] / 100) if ratio_arr[c][i] else v
            dv = None
            if i > 0:
                s0 = shares_arr[c][i - 1]
                if s0 is not None and s is not None and s0 > 0:
                    sh_ratio = s / s0
                    r_cur = ratio_arr[c][i]
                    r_prv = ratio_arr[c][i - 1]
                    is_corp_action = (sh_ratio <= 0.55 or sh_ratio >= 1.8) and r_cur and r_prv and abs(r_cur - r_prv) < 5
                    if is_corp_action:
                        dv = ((r_cur - r_prv) / r_cur) * s * p / 1e8
                    else:
                        dv = (s - s0) * p / 1e8
                    sec_flow["ALL"][i] += dv
                    sec_flow[g1][i] += dv
            if g2 != g1:
                sec_val[g2][i] += v
                sec_den[g2][i] += v / (ratio_arr[c][i] / 100) if ratio_arr[c][i] else v
                if dv is not None:
                    sec_flow[g2][i] += dv

    sector_agg = {g: {"val": [round(x, 2) for x in sec_val[g]],
                      "den": [round(x, 2) for x in sec_den[g]] if g in sec_den else None,
                      "flow": [round(x, 3) for x in sec_flow[g]]} for g in set(list(sec_val.keys()))}
    SEC_LIST = ["能源", "原材料", "工业", "可选消费", "必需消费", "医疗保健",
                "金融", "信息技术", "通讯服务", "公用事业", "房地产", "其他"]
    json.dump({"sector": sector_agg, "sectors": [s for s in SEC_LIST if s in sector_agg], "all": "ALL"},
              open(f"{SITE}/sector.json", "w"), ensure_ascii=False, separators=(",", ":"))
    print("saved sector agg:", len(sector_agg), "groups")

    print("build done (analysis handled by analysis.py)")

ETF_CODES = set()

# 少量知名公司的 GICS 对齐覆盖 (sector, industry)
OVERRIDES = {
    "00700": ("通讯服务", "Interactive Media & Services"),
    "01024": ("通讯服务", "Entertainment"),
    "09999": ("通讯服务", "Interactive Media & Services"),
    "09626": ("通讯服务", "Interactive Media & Services"),
    "03690": ("可选消费", "Broadline Retail"),
    "02015": ("可选消费", "Automobiles"),
    "09863": ("可选消费", "Automobiles"),
    "09868": ("可选消费", "Broadline Retail"),
    "01810": ("可选消费", "Consumer Electronics"),
    "09881": ("可选消费", "Consumer Electronics"),
}

def fwd_returns(close, i, k):
    if i + k >= len(close) or close[i] in (None, 0) or close[i + k] in (None, 0):
        return None
    return close[i + k] / close[i] - 1

def run_analysis(dates, meta, ratio, close, shares, sector_agg):
    nd = len(dates)
    last = nd - 1

    # 逐股信号与未来收益 (全历史)
    recs = []
    for m in meta:
        c = m["c"]
        if m["t"] == "etf":
            continue
        r = ratio.get(c)
        p = close.get(c)
        if not r or not p:
            continue
        for i in range(nd - 60):
            if r[i] is None or p[i] in (None, 0):
                continue
            def delta(k):
                j = i - k
                if j < 0 or r[j] is None:
                    return None
                return r[i] - r[j]
            d1, d5, d30, d90 = delta(1), delta(5), delta(30), delta(90)
            f5, f10, f20, f60 = (fwd_returns(p, i, k) for k in (5, 10, 20, 60))
            recs.append({"c": c, "s": m["s"], "i": m["i"], "i0": i,
                         "d1": d1, "d5": d5, "d30": d30, "d90": d90,
                         "f5": f5, "f10": f10, "f20": f20, "f60": f60})
    print("event records:", len(recs))

    def decile_stats(key, fwd):
        vals = [(x[key], x[fwd]) for x in recs if x.get(key) is not None and x.get(fwd) is not None]
        if len(vals) < 200:
            return None
        vals.sort()
        n = len(vals)
        q = max(5, n // 10)
        buckets = []
        for b in range(10):
            seg = vals[b * q: (b + 1) * q] if b < 9 else vals[9 * q:]
            rets = [v[1] for v in seg]
            buckets.append({
                "lo": seg[0][0], "hi": seg[-1][0],
                "mean": round(statistics.mean(rets) * 100, 2),
                "win": round(100 * sum(1 for x in rets if x > 0) / len(rets), 1),
                "n": len(rets)})
        spread = buckets[-1]["mean"] - buckets[0]["mean"]
        return {"buckets": buckets, "spread": round(spread, 2), "n": n}

    backtest = {}
    for sig in ("d1", "d5", "d30", "d90"):
        backtest[sig] = {fwd: decile_stats(sig, fwd) for fwd in ("f5", "f10", "f20", "f60")}
    best = []
    for sig in backtest:
        for fwd, st in backtest[sig].items():
            if st:
                best.append((abs(st["spread"]), sig, fwd, st["spread"], st["buckets"][0]["win"], st["buckets"][-1]["win"]))
    best.sort(reverse=True)
    print("top spreads:", best[:6])

    # 回测累计曲线: 每20交易日按 d5 信号 top10% 等权组合 (20日持有) vs 全样本等权
    curve_d = ["基准"]; curve_v = [1.0]; curve_b = [1.0]
    start_i = 120
    while start_i + 20 < nd:
        at = []
        bt = []
        for m in meta:
            if m["t"] == "etf":
                continue
            c = m["c"]; r = ratio.get(c); p = close.get(c)
            if not r or not p:
                continue
            if r[start_i] is None or p[start_i] in (None, 0) or p[start_i + 20] in (None, 0):
                continue
            j = start_i - 5
            if r[j] is None:
                continue
            at.append((r[start_i] - r[j], p[start_i + 20] / p[start_i] - 1))
            bt.append(p[start_i + 20] / p[start_i] - 1)
        if len(at) >= 100:
            at.sort(key=lambda x: -x[0])
            q = max(5, len(at) // 10)
            top = at[:q]
            curve_d.append(dates[start_i])
            curve_v.append(curve_v[-1] * (1 + statistics.mean(x[1] for x in top)))
            curve_b.append(curve_b[-1] * (1 + statistics.mean(bt)))
        start_i += 20
    curve = {"dates": curve_d, "top": [round(v, 4) for v in curve_v], "bench": [round(v, 4) for v in curve_b]}

    # 当前信号 → 建议
    stocks_now = []
    for m in meta:
        c = m["c"]
        if m["t"] == "etf":
            continue
        r = ratio.get(c); p = close.get(c)
        if not r or not p:
            continue
        rl = [x for x in r[last - 90:last + 1] if x is not None]
        if len(rl) < 60:
            continue
        def cur_delta(k):
            j = last - k
            if j < 0 or r[j] is None or r[last] is None:
                return None
            return round(r[last] - r[j], 2)
        d1, d5, d30, d90 = cur_delta(1), cur_delta(5), cur_delta(30), cur_delta(90)
        if d30 is None or d90 is None:
            continue
        stocks_now.append({"c": c, "n": m["n"], "s": m["s"], "i": m["i"],
                           "r": r[last], "d1": d1, "d5": d5, "d30": d30, "d90": d90})
    # 信号z合成 (简单标准化)
    def zscore(vals):
        mu = statistics.mean(vals); sd = statistics.pstdev(vals) or 1
        return [(v - mu) / sd for v in vals]
    z1 = zscore([s["d1"] for s in stocks_now])
    z5 = zscore([s["d5"] for s in stocks_now])
    z30 = zscore([s["d30"] for s in stocks_now])
    z90 = zscore([s["d90"] for s in stocks_now])
    for k, s in enumerate(stocks_now):
        s["z"] = 0.15 * z1[k] + 0.35 * z5[k] + 0.3 * z30[k] + 0.2 * z90[k]
    stocks_now.sort(key=lambda x: -x["z"])
    # 用回测最优信号组合生成建议的预期收益/胜率/期限
    hold_map = {"d1": (5, "1-2周"), "d5": (10, "2-4周"), "d30": (20, "1-2个月"), "d90": (60, "3-6个月")}
    bsig, bfwd = (best[0][1], best[0][2]) if best else ("d5", "f20")
    bstat = backtest.get(bsig, {}).get(bfwd)
    hold_days = hold_map.get(bsig, (10, "2-4周"))[1]
    def bucket_of(v):
        if not bstat:
            return None
        for b in bstat["buckets"]:
            if b["lo"] <= v <= b["hi"] or v >= b["hi"] and b is bstat["buckets"][-1] or v <= b["lo"] and b is bstat["buckets"][0]:
                return b
        return bstat["buckets"][5] if len(bstat["buckets"]) > 5 else None
    picks = []
    for s in stocks_now[:14]:
        b = bucket_of(s[bsig]) if bstat else None
        s2 = dict(s)
        s2["sig"] = bsig; s2["fwd"] = bfwd
        s2["exp"] = b["mean"] if b else None
        s2["win"] = b["win"] if b else None
        s2["hold"] = hold_days
        picks.append(s2)
    picks = picks[:10]

    # 板块显著性 (GICS 二级)
    sig_rows = []
    industries = sorted(set(m["i"] for m in meta if m["t"] == "stock" and m["i"]))
    ind_stocks = collections.defaultdict(list)
    for m in meta:
        if m["t"] == "stock" and m["i"]:
            ind_stocks[m["i"]].append(m["c"])
    # 每个行业的每日等权收益
    for ind in industries:
        codes_i = ind_stocks[ind]
        own_last = [ratio[c][last] for c in codes_i if ratio.get(c) and ratio[c][last] is not None]
        cov = sum(1 for c in codes_i if ratio.get(c) and ratio[c][last] is not None and ratio[c][last] > 1)
        avg_own = statistics.mean(own_last) if own_last else 0
        # 行业日均资金流占比 (flow/val 波动)
        g = sector_agg.get(ind)
        if not g:
            continue
        flows = g["flow"]
        vals = g["val"]
        # 信号-收益事件相关: 行业内个股 d5 与 f20 的Spearman(用Pearson近似)
        xs = [x for x in recs if x["i"] == ind and x.get("d5") is not None and x.get("f20") is not None]
        if len(xs) > 50:
            dx = [x["d5"] for x in xs]; dy = [x["f20"] for x in xs]
            mx, my = statistics.mean(dx), statistics.mean(dy)
            cov_xy = sum((a - mx) * (b - my) for a, b in zip(dx, dy)) / len(dx)
            vx = statistics.pstdev(dx) or 1e-9; vy = statistics.pstdev(dy) or 1e-9
            corr = cov_xy / (vx * vy)
        else:
            corr = None
        sig_rows.append({"i": ind, "sector": next((m["s"] for m in meta if m["i"] == ind and m["t"] == "stock"), ""),
                         "n": len(codes_i), "own": round(avg_own, 2), "cov": cov,
                         "corr": round(corr, 3) if corr is not None else None,
                         "val": round(vals[last], 1),
                         "flow20": round(sum(flows[-20:]), 2)})
    def grade(row):
        sc = 0
        if row["own"] >= 8: sc += 2
        elif row["own"] >= 4: sc += 1
        if row["cov"] >= 5: sc += 1
        if row["corr"] is not None and row["corr"] > 0.05: sc += 2
        elif row["corr"] is not None and row["corr"] > 0.015: sc += 1
        if row["val"] >= 500: sc += 1
        return "显著" if sc >= 4 else ("中等" if sc >= 2 else "较弱")
    for row in sig_rows:
        row["grade"] = grade(row)
    sig_rows.sort(key=lambda r: (-(r["corr"] or 0), -r["own"]))

    return {"backtest": backtest, "best": [{"sig": s, "fwd": f, "spread": sp, "win_low": wl, "win_high": wh}
                                            for _, s, f, sp, wl, wh in best[:8]],
            "picks": picks, "significance": sig_rows, "curve": curve}

if __name__ == "__main__":
    main()
