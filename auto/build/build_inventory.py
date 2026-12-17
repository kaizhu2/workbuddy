# -*- coding: utf-8 -*-
"""国内汽车库存估算 · 预计算脚本

方法（详见工作区《库存测算方法论.md》）：

A. 全国（乘联会自洽口径，三者均为狭义乘用车）：
     渠道库存月度增量 = 在榜厂商批发(CPCA meta.total, 含出口) − 乘联会乘用车出口 − 乘联会终端零售
     厂家库存月度增量 = 中汽协产量 − 中汽协销量
   用近 12 个月滚动累计作为"库存水位相对变化"，叠加锚点库存系数 1.2 得库存月份：
     库存月份 = (1.2 × 近3月均零售 + 近12月滚动累计增量) ÷ 近3月均零售

B. 分品牌（估算/方向性指标，非公司披露）：
     品牌出口占比 = 该品牌分品牌新能源出口(万辆) ÷ 品牌批售(万辆)，按品牌名映射，取可得月份均值；
                    无出口榜数据的品牌（多为合资）按全国出口占比×0.4 的经验值估计。
     品牌国内批发 = 品牌批售 × (1 − 出口占比)
     品牌渠道库存增量 = 全国渠道库存增量 × 品牌国内批发份额
     品牌库存月份 = (1.2 × 品牌近3月均国内批发 + 近12月滚动累计增量) ÷ 品牌近3月均国内批发

口径说明：分品牌无零售明细，库存为"批零节奏错配"估算；出口榜为新能源乘用车口径，
会低估燃油出口大厂；所有库存月份以 1.2 合理库存系数为锚点，仅供方向性参考。

数据源：CPCA_BRAND_DATA / AUTO_DATA / EXPORT_DATA / CAAM_DATA
输出：data/inventory_data.js（window.INVENTORY_DATA）
"""
import os, re, json, time

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, "..", "data")
OUT = os.path.join(DATA, "inventory_data.js")
WINDOW = 12          # 滚动累计窗口（月）
ANCHOR = 1.2         # 合理库存系数锚点（月）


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


def rolling_cum(arr, win=WINDOW):
    """近 win 月滚动累计；不足 win 月时用已有月数。"""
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
    total_w = B["meta"]["total"]                  # 辆, 在榜厂商批发合计(含出口)

    caam = {"%d-%02d" % (r["y"], r["m"]): r for r in C["months"]}
    auto = {"%d-%02d" % (r["y"], r["m"]): r["total"] for r in A["months"]}
    expm = {"%d-%02d" % (r["y"], r["m"]): r["exp"] for r in E["macro"]}

    # ============ A. 全国库存 ============
    nat = []
    for i, m in enumerate(months):
        c = caam.get(m, {}); retail = auto.get(m); exp_cpca = expm.get(m)
        prod = c.get("prod"); sale = c.get("sale"); exp = c.get("exp")
        domestic = c.get("domestic")
        if domestic is None and sale is not None and exp is not None:
            domestic = sale - exp
        whole = total_w[i] / 1e4 if i < len(total_w) else None  # 在榜批发(万辆)
        # 渠道库存增量：乘联会自洽口径（含出口批发 − 出口 − 零售）
        cd = (whole - exp_cpca - retail) if (whole is not None and exp_cpca is not None and retail is not None) else None
        # 厂家库存增量：中汽协 产量 − 销量
        fd = (prod - sale) if (prod is not None and sale is not None) else None
        nat.append({"m": m, "whole": whole, "prod": prod, "sale": sale, "exp": exp,
                    "exp_cpca": exp_cpca, "domestic": domestic, "retail": retail,
                    "cd": cd, "fd": fd})

    channel_delta = [r["cd"] for r in nat]
    factory_delta = [r["fd"] for r in nat]
    channel_cum = rolling_cum(channel_delta)      # 近12月滚动累计
    factory_cum = rolling_cum(factory_delta)

    nat_invmon = []
    for i, r in enumerate(nat):
        base = ma([x["retail"] for x in nat], i)
        if not base or base <= 0 or channel_cum[i] is None:
            nat_invmon.append(None); continue
        nat_invmon.append((ANCHOR * base + channel_cum[i]) / base)

    # ============ B. 分品牌库存估算 ============
    brands = B["brands"]
    # 出口榜品牌名 → 批售榜品牌名
    name_map = {
        "比亚迪": "比亚迪汽车", "吉利": "吉利汽车", "奇瑞": "奇瑞汽车",
        "长安": "长安汽车", "特斯拉": "特斯拉汽车", "零跑": "零跑汽车",
        "长城": "长城汽车", "五菱": "上汽通用五菱", "东风": "东风乘用车",
        "广汽埃安": "广汽埃安新能源", "小鹏": "小鹏汽车",
        "上汽": "上汽乘用车",
    }
    exp_series = {}                                # 批售榜品牌名 -> {ym: 万辆}
    for k, v in E["brands"].items():
        if not k.startswith("m") or not isinstance(v, dict):
            continue
        ym = "2026-%02d" % int(k[1:])
        for bn, val in v.items():
            key = name_map.get(bn, bn)
            exp_series.setdefault(key, {})[ym] = val

    def bw(b, i):
        r = (B["series"].get(b) or [])
        v = r[i]["v"] if i < len(r) else None
        return None if v is None else v / 1e4

    nat_exp_ratio = 0.30  # 全国出口/批发 大致比例，兜底
    brand_exp_ratio = {}
    for b in brands:
        ratios = []
        for i, m in enumerate(months):
            w = bw(b, i); ex = exp_series.get(b, {}).get(m)
            if w and w > 0 and ex is not None:
                ratios.append(min(ex / w, 0.9))
        brand_exp_ratio[b] = (sum(ratios) / len(ratios)) if ratios else None

    def domestic_w(b, i):
        w = bw(b, i)
        if w is None:
            return None
        er = brand_exp_ratio[b]
        if er is None:
            er = nat_exp_ratio * 0.4   # 无出口数据品牌（多为合资）：低出口假设
        return w * (1 - er)

    share_by_month = []
    for i in range(len(months)):
        vals = {b: domestic_w(b, i) for b in brands}
        s = sum(v for v in vals.values() if v is not None)
        share_by_month.append({b: (vals[b] / s if s and vals[b] is not None else None) for b in brands})

    brand_series = {}
    for b in brands:
        d_w = [domestic_w(b, i) for i in range(len(months))]
        inc = []
        for i in range(len(months)):
            sh = share_by_month[i].get(b); cd = channel_delta[i]
            inc.append(cd * sh if (sh is not None and cd is not None) else None)
        d_cum = rolling_cum(inc)
        d_invmon = []
        for i in range(len(months)):
            base = ma(d_w, i)
            if not base or base <= 0 or d_cum[i] is None:
                d_invmon.append(None); continue
            d_invmon.append((ANCHOR * base + d_cum[i]) / base)
        brand_series[b] = {
            "expRatio": r2(brand_exp_ratio[b]) if brand_exp_ratio[b] is not None else None,
            "dw": [r2(v) for v in d_w],
            "inc": [r2(v) for v in inc],
            "cum": [r2(v) for v in d_cum],
            "invMon": [r2(v) for v in d_invmon],
        }

    out = {
        "meta": {
            "generated": time.strftime("%Y-%m-%d %H:%M"),
            "unit": "万辆", "months": months, "asof": months[-1],
            "window": WINDOW, "anchor": ANCHOR,
            "source": "乘联分会 CPCA 分品牌厂商批售榜 / 全国乘用车零售 / 乘用车出口 · 中汽协 CAAM 产销 · 中商情报网厂商出口榜",
            "note": "全国渠道库存增量 = 在榜厂商批发(含出口) − 乘用车出口 − 终端零售（均为乘联会乘用车口径）；厂家库存增量 = 中汽协产量 − 销量。库存月份以 1.2 个月合理库存系数为锚点，用近 12 月滚动累计的批零差估算。分品牌库存为估算：分品牌无零售明细，按分品牌新能源出口占比调整批售得国内批发，再按国内批发份额分摊全国批零差增量。所有库存均为估算/方向性指标，非公司披露、非官方库存。",
            "method": {
                "channelDelta": "在榜厂商批发(含出口) − 乘联会乘用车出口 − 乘联会终端零售，乘联会乘用车自洽口径",
                "factoryDelta": "中汽协产量 − 销量，厂家库存线索",
                "brandEstimate": "品牌国内批发 = 批售×(1−出口占比)；分品牌库存增量 = 全国批零差增量×品牌国内批发份额",
                "invMonth": "(1.2 × 近3月均批发 + 近12月滚动累计批零差) ÷ 近3月均批发",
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
            "channelDelta": [r2(x) for x in channel_delta],
            "factoryDelta": [r2(x) for x in factory_delta],
            "channelCum": [r2(x) for x in channel_cum],
            "factoryCum": [r2(x) for x in factory_cum],
            "invMon": [r2(x) for x in nat_invmon],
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
    print("[INV] %s · %d 月 · 全国库存月份 %d 期 · %d 品牌估算(%d 有出口占比) · %d 字节" %
          (OUT, len(months), nm, len(brands), matched, len(s)))


if __name__ == "__main__":
    main()
