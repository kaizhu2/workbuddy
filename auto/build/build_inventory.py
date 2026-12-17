# -*- coding: utf-8 -*-
"""国内汽车库存估算 · 预计算脚本（v2 · 以 CADA 官方库存系数为主口径）

【v2 修订说明 —— 修正 v1 的低估错误】
v1 用「在榜厂商批发 − 乘联会出口 − 终端零售」的滚动累计当作库存水位变化，
再叠加 1.2 锚点推算库存月份，结果仅 0.80 个月，与官方严重背离。经核查有两个错误：
  1) 锚点 1.2 是「合理库存系数中值」而非真实水位；官方库存系数常年 1.3–1.95。
  2) 批零差三者口径不一致（在榜厂商批发为约 30 家 TOP 榜，零售/出口为全国口径），
     其长期负值主要是口径差与统计时滞，并非真实去库；把它当库存累计会系统性低估。
v2 改为：
  A. 全国「库存月份」直接采用中国汽车流通协会（CADA）每月发布的经销商库存系数
     —— 该系数的定义即「期末库存 ÷ 月均销量」，单位就是「月」，是最权威的真实渠道库存水位。
     缺失月份用相邻月线性插值。库存绝对量 = 库存系数 × 近 3 月均零售。
  B. 批零差（批发−出口−零售）降级为「月度边际变化方向」辅助指标，不再用于推算绝对水位。
  C. 厂家库存增量 = 中汽协产量 − 销量（保留）。
  D. 分品牌无官方零售明细，仍为方向性估算：以全国官方库存系数为锚点，
     叠加各品牌相对全国的「批零节奏偏离」（跨品牌去均值），不产生系统性的绝对低估。

数据源：CADA 经销商库存系数 / CPCA_BRAND_DATA / AUTO_DATA / EXPORT_DATA / CAAM_DATA
输出：data/inventory_data.js（window.INVENTORY_DATA）
"""
import os, re, json, time

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, "..", "data")
OUT = os.path.join(DATA, "inventory_data.js")
WINDOW = 12
WARN_LINE = 1.5          # CADA 警戒线
REASON_HI = 1.2          # 合理区间上限
REASON_LO = 0.8          # 合理区间下限

# 中国汽车流通协会（CADA）经销商综合库存系数，逐月，官方发布值。
# 采集自 cada.cn「库存预警指数、系数」栏目（https://www.cada.cn/Data/list_85_*.html），
# 定义：期末库存量 ÷ 当期月均销量，单位「月」。缺失月由脚本线性插值。
CADA_COEF = {
    "2023-12": 1.20, "2024-02": 1.74, "2024-03": 1.56, "2024-04": 1.70,
    "2024-05": 1.44, "2024-06": 1.40, "2024-07": 1.50, "2024-08": 1.16,
    "2024-09": 1.29, "2024-10": 1.10, "2024-11": 1.11,
    "2025-01": 1.40, "2025-02": 1.61, "2025-03": 1.56, "2025-04": 1.41,
    "2025-05": 1.38, "2025-06": 1.42, "2025-07": 1.35, "2025-08": 1.31,
    "2025-09": 1.35, "2025-10": 1.17, "2025-11": 1.57, "2025-12": 1.31,
    "2026-02": 1.95, "2026-03": 1.76, "2026-04": 1.89, "2026-05": 1.63,
    "2026-06": 1.58, "2026-07": 1.48, "2026-08": 1.58, "2026-11": 1.59,
}


def load_js(name, var):
    p = os.path.join(DATA, name)
    if not os.path.exists(p):
        raise FileNotFoundError(name)
    s = open(p, encoding="utf-8").read()
    m = re.search(r"window\." + var + r"\s*=\s*(\{.*\})\s*;", s, re.S)
    if not m:
        raise ValueError("parse fail " + name)
    body = m.group(1)
    try:
        return json.loads(body)
    except Exception:
        b = re.sub(r"([{,]\s*)([A-Za-z_$][\w$]*)\s*:", r'\1"\2":', body)
        b = b.replace("'", '"')
        return json.loads(b)


def r2(x):
    return None if x is None else round(float(x), 2)


def interp_cada(months):
    """对站点月份序列输出 CADA 库存系数；缺失月用相邻已知月线性插值。"""
    keys = sorted(CADA_COEF.keys())
    out = []
    for m in months:
        if m in CADA_COEF:
            out.append(CADA_COEF[m]); continue
        lo = [k for k in keys if k < m]
        hi = [k for k in keys if k > m]
        if not lo or not hi:
            # 端点：取最近的一个已知值
            out.append(CADA_COEF[hi[0]] if hi else CADA_COEF[lo[-1]]); continue
        a, b = lo[-1], hi[0]
        va, vb = CADA_COEF[a], CADA_COEF[b]
        # 用月份序号线性插值
        def idx(s):
            y, mo = s.split("-"); return int(y) * 12 + int(mo)
        t = (idx(m) - idx(a)) / float(idx(b) - idx(a))
        out.append(va + (vb - va) * t)
    return out


def rolling_cum(arr, win=WINDOW):
    out = []
    for i in range(len(arr)):
        lo = max(0, i - win + 1)
        s = 0.0; hit = False
        for j in range(lo, i + 1):
            if arr[j] is not None:
                s += arr[j]; hit = True
        out.append(s if hit else None)
    return out


def ma(arr, i, n=3):
    win = [arr[j] for j in range(max(0, i - n + 1), i + 1) if arr[j] is not None]
    return sum(win) / len(win) if win else None


def main():
    C = load_js("caam_data.js", "CAAM_DATA")
    A = load_js("auto_data.js", "AUTO_DATA")
    E = load_js("export_data.js", "EXPORT_DATA")
    B = load_js("cpca_brand_data.js", "CPCA_BRAND_DATA")

    months = B["meta"]["months"]
    total_w = B["meta"]["total"]
    cada = interp_cada(months)

    caam = {"%d-%02d" % (r["y"], r["m"]): r for r in C["months"]}
    auto = {"%d-%02d" % (r["y"], r["m"]): r["total"] for r in A["months"]}
    expm = {"%d-%02d" % (r["y"], r["m"]): r["exp"] for r in E["macro"]}

    # ============ A. 全国 ============
    nat = []
    for i, m in enumerate(months):
        c = caam.get(m, {}); retail = auto.get(m); exp_cpca = expm.get(m)
        prod = c.get("prod"); sale = c.get("sale"); exp = c.get("exp")
        domestic = c.get("domestic")
        if domestic is None and sale is not None and exp is not None:
            domestic = sale - exp
        whole = total_w[i] / 1e4 if i < len(total_w) else None
        # 批零差：仅作边际方向参考，口径不一致，不用于绝对水位
        cd = (whole - exp_cpca - retail) if (whole is not None and exp_cpca is not None and retail is not None) else None
        fd = (prod - sale) if (prod is not None and sale is not None) else None
        nat.append({"m": m, "whole": whole, "prod": prod, "sale": sale, "exp": exp,
                    "exp_cpca": exp_cpca, "domestic": domestic, "retail": retail,
                    "cd": cd, "fd": fd, "cada": cada[i]})

    channel_delta = [r["cd"] for r in nat]
    factory_delta = [r["fd"] for r in nat]
    channel_cum = rolling_cum(channel_delta)
    factory_cum = rolling_cum(factory_delta)

    # 全国库存月份 = CADA 官方系数；库存绝对量 = 系数 × 近3月均零售
    nat_invmon = [r2(r["cada"]) for r in nat]
    nat_invqty = []
    for i, r in enumerate(nat):
        base = ma([x["retail"] for x in nat], i)
        nat_invqty.append(r2(r["cada"] * base) if base else None)
    nat_rate = []  # 全国近12月批零差累计 / 近3月均零售（用于分品牌去均值）
    for i in range(len(nat)):
        base = ma([x["retail"] for x in nat], i)
        nat_rate.append((channel_cum[i] / base) if (base and channel_cum[i] is not None) else None)

    # ============ B. 分品牌（方向性估算）============
    brands = B["brands"]
    name_map = {
        "比亚迪": "比亚迪汽车", "吉利": "吉利汽车", "奇瑞": "奇瑞汽车",
        "长安": "长安汽车", "特斯拉": "特斯拉汽车", "零跑": "零跑汽车",
        "长城": "长城汽车", "五菱": "上汽通用五菱", "东风": "东风乘用车",
        "广汽埃安": "广汽埃安新能源", "小鹏": "小鹏汽车", "上汽": "上汽乘用车",
    }
    exp_series = {}
    for k, v in E["brands"].items():
        if not k.startswith("m") or not isinstance(v, dict):
            continue
        ym = "2026-%02d" % int(k[1:])
        for bn, val in v.items():
            exp_series.setdefault(name_map.get(bn, bn), {})[ym] = val

    def bw(b, i):
        r = (B["series"].get(b) or [])
        v = r[i]["v"] if i < len(r) else None
        return None if v is None else v / 1e4

    brand_exp_ratio = {}
    for b in brands:
        ratios = []
        for i, m in enumerate(months):
            w = bw(b, i); ex = exp_series.get(b, {}).get(m)
            if w and w > 0 and ex is not None:
                ratios.append(min(ex / w, 0.9))
        brand_exp_ratio[b] = (sum(ratios) / len(ratios)) if ratios else None

    nat_exp_ratio = 0.30
    def domestic_w(b, i):
        w = bw(b, i)
        if w is None: return None
        er = brand_exp_ratio[b] if brand_exp_ratio[b] is not None else nat_exp_ratio * 0.4
        return w * (1 - er)

    share_by_month = []
    for i in range(len(months)):
        vals = {b: domestic_w(b, i) for b in brands}
        s = sum(v for v in vals.values() if v is not None)
        share_by_month.append({b: (vals[b] / s if s and vals[b] is not None else None) for b in brands})

    # 先算各品牌相对水位偏离（批零节奏 - 全国批零节奏），再锚定官方系数
    brand_rate = {}
    for b in brands:
        d_w = [domestic_w(b, i) for i in range(len(months))]
        inc = []
        for i in range(len(months)):
            sh = share_by_month[i].get(b); cd = channel_delta[i]
            inc.append(cd * sh if (sh is not None and cd is not None) else None)
        cum = rolling_cum(inc)
        rate = []
        for i in range(len(months)):
            base = ma(d_w, i)
            rate.append((cum[i] / base) if (base and cum[i] is not None) else None)
        brand_rate[b] = {"dw": d_w, "inc": inc, "cum": cum, "rate": rate}

    # 跨品牌去均值：每个月的平均相对偏离 ≈ 0，使品牌均值锚定全国官方水位
    brand_series = {}
    for b in brands:
        br = brand_rate[b]
        invmon = []
        for i in range(len(months)):
            if br["rate"][i] is None or nat_rate[i] is None:
                invmon.append(None); continue
            dev = br["rate"][i] - nat_rate[i]
            dev = max(-0.6, min(0.8, dev))  # 限制极端值
            invmon.append(round(cada[i] + dev, 2))
        brand_series[b] = {
            "expRatio": r2(brand_exp_ratio[b]) if brand_exp_ratio[b] is not None else None,
            "dw": [r2(v) for v in br["dw"]],
            "inc": [r2(v) for v in br["inc"]],
            "cum": [r2(v) for v in br["cum"]],
            "invMon": invmon,
        }

    out = {
        "meta": {
            "generated": time.strftime("%Y-%m-%d %H:%M"),
            "unit": "万辆", "months": months, "asof": months[-1],
            "window": WINDOW, "warnLine": WARN_LINE,
            "reasonBand": [REASON_LO, REASON_HI],
            "source": "中国汽车流通协会 CADA 经销商库存系数（主口径） · 乘联分会 CPCA 批发/零售/出口 · 中汽协 CAAM 产销",
            "note": "全国库存月份采用中国汽车流通协会每月发布的经销商综合库存系数（定义=期末库存÷月均销量，单位「月」），为官方真实值，缺失月线性插值；库存绝对量=系数×近3月均零售。批零差(在榜批发−出口−零售)口径不一致，仅作月度边际方向参考，不再用于推算绝对水位。厂家库存增量=中汽协产量−销量。分品牌无官方零售明细：以全国官方系数为锚点，叠加相对全国的批零节奏偏离(跨品牌去均值)，为方向性估算。",
            "method": {
                "invMonth": "全国 = CADA 官方经销商库存系数；库存量 = 系数 × 近3月均零售",
                "cadaSource": "https://www.cada.cn/Data/list_85_1.html（库存预警指数、系数栏目）",
                "channelDelta": "在榜厂商批发(含出口) − 乘联会出口 − 终端零售（口径不一致，仅作边际方向参考）",
                "factoryDelta": "中汽协产量 − 销量",
                "brandEstimate": "品牌库存月份 = CADA 全国系数 + (品牌批零节奏 − 全国批零节奏)，跨品牌去均值",
                "revision": "v2：修正 v1 用批零差累计推算库存导致的大幅低估（0.80 vs 官方 1.59）",
            },
        },
        "national": {
            "months": months,
            "whole": [r2(x) for x in [r["whole"] for r in nat]],
            "prod": [r2(x) for x in [r["prod"] for r in nat]],
            "sale": [r2(x) for x in [r["sale"] for r in nat]],
            "exp": [r2(x) for x in [r["exp"] for r in nat]],
            "domestic": [r2(x) for x in [r["domestic"] for r in nat]],
            "retail": [r2(x) for x in [r["retail"] for r in nat]],
            "cadaCoef": [r2(x) for x in [r["cada"] for r in nat]],
            "channelDelta": [r2(x) for x in channel_delta],
            "factoryDelta": [r2(x) for x in factory_delta],
            "channelCum": [r2(x) for x in channel_cum],
            "factoryCum": [r2(x) for x in factory_cum],
            "invMon": nat_invmon,
            "invQty": nat_invqty,
        },
        "brands": brands,
        "brandSeries": brand_series,
    }

    s = json.dumps(out, ensure_ascii=False, separators=(",", ":"))
    open(OUT, "w", encoding="utf-8").write(
        "/* 由 build_inventory.py 自动生成，请勿手改。库存为估算值，单位：万辆。 */\n"
        "window.INVENTORY_DATA = " + s + ";\n")
    nm = sum(1 for x in nat_invmon if x is not None)
    matched = sum(1 for b in brands if brand_exp_ratio[b] is not None)
    print("[INV] %s · %d 月 · CADA 库存系数 %d 期 · %d 品牌估算(%d 有出口占比) · %d 字节" %
          (OUT, len(months), nm, len(brands), matched, len(s)))
    print("[INV] 最新月 %s 全国库存月份(CADA) %.2f · 库存量约 %s 万辆" %
          (months[-1], cada[-1], nat_invqty[-1]))


if __name__ == "__main__":
    main()
