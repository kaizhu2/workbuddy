#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
半导体研究终端 v3.0 · 可复算模型引擎 (Reproducible Model Engine)
=====================================================================
两套行业传导模型 + 六大子赛道代表龙头盈利与估值桥（纯函数、可离线复算）：
  1. 存储周期模型 (storage_model): bit出货 × ASP × HBM结构 → 美光盈利
  2. 算力传导模型 (compute_model): CSP CAPEX → AI芯片 → GPU/HBM → 三巨头营收
  3. 六大盈利形态估值桥 (valuation_bridge):
     - NVDA (AI算力成长股)
     - TSM  (先进制程代工股)
     - MU   (存储周期陷阱股)
     - KLAC (半导体设备复利股)
     - SNPS (EDA抗周期SaaS股)
     - ADI  (模拟早周期复苏股)

v3.0 修复与升级：
  - 改为相对路径，跨平台(Windows/Linux/CI)一键复算
  - 从 data/global_universe.json 自动读取最新实时股价与财年营收/毛利率锚点
  - 修复原版 scenarios 中营业利润率公式笔误: (gm - opex) 严格与盈利桥勾稽
"""
import json
import os
from typing import Dict, Optional

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.normpath(os.path.join(HERE, ".."))
UNIV_PATH = os.path.join(ROOT, "data", "global_universe.json")
OUT_PATH = os.path.join(HERE, "outputs", "model_results.json")


def cagr(begin: float, end: float, years: int) -> float:
    if begin <= 0 or years <= 0:
        return 0.0
    return ((end / begin) ** (1.0 / years) - 1.0) * 100.0


def pct(a: float, b: float) -> float:
    if b == 0:
        return 0.0
    return (a / b - 1.0) * 100.0


def load_live_anchors() -> Dict:
    """从 global_universe.json 实时构建六大代表公司的真实锚点（单位：亿美元、美元、亿股）。"""
    fallback = {
        "MU":   {"name": "美光科技", "archetype": "存储强周期股", "price": 801.79, "rev": 1332.0, "shares": 11.35, "gm": 80.7, "seg": {"DRAM(含HBM)": 72, "NAND": 24, "其他": 4}},
        "NVDA": {"name": "英伟达",   "archetype": "AI算力成长股", "price": 123.28, "rev": 3618.0, "shares": 240.0, "gm": 74.9, "seg": {"数据中心": 88, "游戏": 6, "专业可视化": 4, "汽车": 2}},
        "TSM":  {"name": "台积电",   "archetype": "先进代工垄断", "price": 333.40, "rev": 1552.0, "shares": 51.86, "gm": 65.8, "seg": {"HPC高性能计算": 58, "智能手机": 25, "IoT": 8, "汽车": 5, "其他": 4}},
        "KLAC": {"name": "科磊 KLA", "archetype": "WFE设备复利股", "price": 140.91, "rev": 188.8,  "shares": 13.03, "gm": 61.5, "seg": {"前道量检测系统": 75, "服务与耗材": 21, "PCB/封测": 4}},
        "SNPS": {"name": "新思科技", "archetype": "EDA抗周期SaaS", "price": 451.12, "rev": 97.2,   "shares": 1.91,  "gm": 83.4, "seg": {"设计自动化EDA": 66, "接口与基础IP": 34}},
        "ADI":  {"name": "亚德诺",   "archetype": "模拟早周期复苏", "price": 339.24, "rev": 188.4,  "shares": 4.83,  "gm": 67.4, "seg": {"工业": 46, "汽车": 30, "通信": 12, "消费": 12}},
    }
    if not os.path.exists(UNIV_PATH):
        return fallback
    u = json.load(open(UNIV_PATH, encoding="utf-8"))
    cmap = {c["yf"]: c for c in u.get("companies", [])}
    asof = u.get("meta", {}).get("asof", "2026-12-17")
    anchors = {}
    for tk, fb in fallback.items():
        c = cmap.get(tk)
        if not c:
            anchors[tk] = dict(fb, asof=asof, note="离线默认锚点")
            continue
        px = c.get("price") or fb["price"]
        mcap_b = c.get("mcap_usd_b")
        shares = round((mcap_b * 10.0) / px, 2) if (mcap_b and px and px > 0) else fb["shares"]
        # Use 0y consensus rev (or TTM fallback) in 亿美元 (USD * 10)
        rev_b = c.get("rev_0y_usd_b") or c.get("rev_ttm_usd_b")
        rev_100m = round(rev_b * 10.0, 1) if rev_b else fb["rev"]
        gm = c.get("gm") if c.get("gm") is not None else fb["gm"]
        anchors[tk] = {
            "name": fb["name"],
            "archetype": fb["archetype"],
            "price": round(px, 2),
            "rev": rev_100m,
            "shares": shares,
            "gm": round(gm, 1),
            "seg": fb["seg"],
            "asof": asof,
            "note": "实时锚点(%s)：Yahoo Finance 0Y一致预期营收/现价，股本=市值÷现价反推" % asof,
        }
    return anchors


ANCHOR = load_live_anchors()


def storage_model(inp: Dict) -> Dict:
    rev0 = inp["base_rev"]
    bit = inp["bit_growth"] / 100.0
    asp = inp["asp_change"] / 100.0
    hbm = inp["hbm_share"] / 100.0
    drag = inp.get("nand_drag", 0.0) / 100.0

    eff_growth = ((1.0 + bit) * (1.0 + asp) - 1.0) + hbm * 0.5 + drag
    rev_2027 = rev0 * (1.0 + eff_growth)
    rev_2028 = rev_2027 * (1.0 + eff_growth * 0.55)

    gm = inp["gm_2027"] / 100.0
    opex = inp["opex_ratio"] / 100.0
    tax = inp["tax_rate"] / 100.0
    shares = inp["shares"]

    def derive(rev, gm_use=gm):
        gross = rev * gm_use
        op = rev * (gm_use - opex)
        net = op * (1.0 - tax)
        eps = net / shares
        return {
            "revenue": round(rev, 1),
            "gross_profit": round(gross, 1),
            "op_profit": round(op, 1),
            "net_income": round(net, 1),
            "eps": round(eps, 2),
        }

    d26 = derive(rev0, ANCHOR["MU"]["gm"] / 100.0)
    d27 = derive(rev_2027, gm)
    d28 = derive(rev_2028, max(0.55, gm - 0.06))
    fair_pe = inp["fair_pe"]
    price = ANCHOR["MU"]["price"]

    scenarios = []
    for name, gmul, gm_adj, pemul in [
        ("熊市(周期见顶)", 0.35, -0.10, 0.72),
        ("基准(软着陆)",   1.00,  0.00, 1.00),
        ("牛市(HBM紧缺)",  1.45, +0.04, 1.28),
    ]:
        r = rev0 * (1.0 + eff_growth * gmul)
        d = derive(r, gm + gm_adj)
        pe = fair_pe * pemul
        tp = d["eps"] * pe
        scenarios.append({
            "name": name, "rev": d["revenue"], "eps": d["eps"],
            "pe": round(pe, 1), "target": round(tp, 1),
            "upside": round(pct(tp, price), 1),
        })

    return {
        "model": "存储周期模型",
        "ticker": "MU",
        "assumptions": inp,
        "effective_growth_2027": round(eff_growth * 100.0, 1),
        "chain": [
            {"year": "2026E", **d26},
            {"year": "2027E", **d27},
            {"year": "2028E", **d28},
        ],
        "scenarios": scenarios,
        "cagr_rev_26_28": round(cagr(rev0, rev_2028, 2), 1),
        "anchor_check": {
            "model_2026_rev": d26["revenue"],
            "anchor_2026_rev": ANCHOR["MU"]["rev"],
            "base_year_matches": abs(d26["revenue"] - ANCHOR["MU"]["rev"]) < 2.0,
        },
    }


def compute_model(inp: Dict) -> Dict:
    capex = inp["csp_capex_2026"]
    g = inp["capex_growth"] / 100.0
    capex27 = capex * (1.0 + g)
    chip_share = inp["ai_chip_share"] / 100.0
    chip26 = capex * chip_share
    chip27 = capex27 * chip_share
    gpu26, gpu27 = chip26 * 0.75, chip27 * 0.75
    nvda26 = gpu26 * inp["nvda_share"] / 100.0
    nvda27 = gpu27 * inp["nvda_share"] / 100.0
    foundry26 = chip26 * 0.22
    foundry27 = chip27 * 0.22
    tsm26 = foundry26 * inp["tsm_foundry_share"] / 100.0
    tsm27 = foundry27 * inp["tsm_foundry_share"] / 100.0
    hbm26 = gpu26 * inp["hbm_intensity"] / 100.0
    hbm27 = gpu27 * inp["hbm_intensity"] / 100.0
    mu_hbm26 = hbm26 * inp["mu_hbm_share"] / 100.0
    mu_hbm27 = hbm27 * inp["mu_hbm_share"] / 100.0

    chain = [
        {"step": "九大CSP资本开支", "v2026": round(capex, 1), "v2027": round(capex27, 1), "unit": "十亿美元"},
        {"step": "AI加速芯片采购", "v2026": round(chip26, 1), "v2027": round(chip27, 1), "unit": "十亿美元"},
        {"step": "GPU/ASIC价值", "v2026": round(gpu26, 1), "v2027": round(gpu27, 1), "unit": "十亿美元"},
        {"step": "英伟达GPU隐含营收", "v2026": round(nvda26, 1), "v2027": round(nvda27, 1), "unit": "十亿美元"},
        {"step": "先进制程代工价值", "v2026": round(foundry26, 1), "v2027": round(foundry27, 1), "unit": "十亿美元"},
        {"step": "台积电先进制程隐含营收", "v2026": round(tsm26, 1), "v2027": round(tsm27, 1), "unit": "十亿美元"},
        {"step": "HBM需求规模", "v2026": round(hbm26, 1), "v2027": round(hbm27, 1), "unit": "十亿美元"},
        {"step": "美光HBM隐含营收", "v2026": round(mu_hbm26, 1), "v2027": round(mu_hbm27, 1), "unit": "十亿美元"},
    ]

    nvda_anchor = ANCHOR["NVDA"]["rev"] / 10.0
    tsm_anchor = ANCHOR["TSM"]["rev"] / 10.0
    checks = [
        {"metric": "英伟达数据中心隐含营收", "model": round(nvda26, 1),
         "anchor": round(nvda_anchor * 0.88, 1), "unit": "十亿美元",
         "note": "同口径2026E对照：锚点=最新CY26E营收×数据中心占比88%"},
        {"metric": "台积电先进制程隐含营收", "model": round(tsm26, 1),
         "anchor": round(tsm_anchor * 0.58, 1), "unit": "十亿美元",
         "note": "同口径2026E对照：锚点=最新CY26E营收×HPC占比58%"},
    ]
    for c in checks:
        c["deviation"] = round(pct(c["model"], c["anchor"]), 1)

    return {
        "model": "算力传导模型",
        "assumptions": inp,
        "chain": chain,
        "checks": checks,
        "note": "传导系数为可调假设；2026E模型值与实时营收锚点同口径勾稽，便于校准假设。",
    }


def valuation_bridge(ticker: str, inp: Dict) -> Dict:
    a = ANCHOR[ticker]
    price = a["price"]
    shares = inp.get("shares") or a["shares"]
    tax = inp["tax_rate"] / 100.0
    opex = inp["opex_ratio"] / 100.0

    rev = [a["rev"]]
    rev.append(rev[0] * (1.0 + inp["rev_growth_27"] / 100.0))
    rev.append(rev[1] * (1.0 + inp["rev_growth_28"] / 100.0))
    gms = [inp["gm_26"] / 100.0, inp["gm_27"] / 100.0, inp["gm_28"] / 100.0]

    years = ["2026E", "2027E", "2028E"]
    rows = []
    for i, y in enumerate(years):
        gross = rev[i] * gms[i]
        op = rev[i] * (gms[i] - opex)
        net = op * (1.0 - tax)
        eps = net / shares
        rows.append({
            "year": y,
            "revenue": round(rev[i], 1),
            "rev_growth": round(pct(rev[i], rev[i - 1]), 1) if i > 0 else None,
            "gm": round(gms[i] * 100.0, 1),
            "gross_profit": round(gross, 1),
            "op_profit": round(op, 1),
            "op_margin": round((gms[i] - opex) * 100.0, 1),
            "net_income": round(net, 1),
            "eps": round(eps, 2),
        })

    # Strict EPS reconciliation: start_eps + scale_effect + margin_effect == end_eps
    eps0 = rows[0]["eps"]
    eps2 = rows[2]["eps"]
    scale_eff = (rev[2] - rev[0]) * (gms[0] - opex) * (1.0 - tax) / shares
    margin_eff = rev[2] * (gms[2] - gms[0]) * (1.0 - tax) / shares
    bridge = {
        "start_eps_2026": eps0,
        "scale_effect": round(scale_eff, 2),
        "margin_effect": round(margin_eff, 2),
        "end_eps_2028": eps2,
    }
    eps_reconcile = round(eps0 + scale_eff + margin_eff, 2)

    fair_pe = inp["fair_pe"]
    target28 = eps2 * fair_pe
    val = [
        {"item": "2028E 推导EPS", "value": eps2, "unit": "美元"},
        {"item": "审慎合理PE", "value": fair_pe, "unit": "×"},
        {"item": "模型推导目标价", "value": round(target28, 1), "unit": "美元"},
        {"item": "最新现价(%s)" % a.get("asof", ""), "value": price, "unit": "美元"},
        {"item": "隐含空间", "value": round(pct(target28, price), 1), "unit": "%"},
    ]

    # FIXED scenario formula: op_margin = (gm - opex), matching earnings_bridge strictly!
    scenarios = []
    for name, gmul, pemul in [("熊市", 0.50, 0.75), ("基准", 1.00, 1.00), ("牛市", 1.45, 1.25)]:
        r28 = rev[0] * (1.0 + inp["rev_growth_27"] / 100.0 * gmul) * (1.0 + inp["rev_growth_28"] / 100.0 * gmul)
        e28 = r28 * (gms[2] - opex) * (1.0 - tax) / shares
        pe = fair_pe * pemul
        tp = e28 * pe
        scenarios.append({
            "name": name,
            "rev_2028": round(r28, 1),
            "eps_2028": round(e28, 2),
            "pe": round(pe, 1),
            "target": round(tp, 1),
            "upside": round(pct(tp, price), 1),
        })

    return {
        "ticker": ticker,
        "name": a["name"],
        "archetype": a["archetype"],
        "assumptions": inp,
        "segment": a["seg"],
        "price": price,
        "earnings_bridge": rows,
        "eps_bridge": bridge,
        "eps_bridge_reconcile": eps_reconcile,
        "valuation_bridge": val,
        "scenarios": scenarios,
        "anchor_note": a["note"],
    }


DEFAULT_INPUTS = {
    "storage": {
        "base_rev": ANCHOR["MU"]["rev"], "bit_growth": 14.0, "asp_change": -4.0,
        "hbm_share": 4.0, "nand_drag": -5.0, "gm_2027": 68.0,
        "opex_ratio": 10.0, "tax_rate": 15.0, "shares": ANCHOR["MU"]["shares"], "fair_pe": 8.0,
    },
    "compute": {
        "csp_capex_2026": 957.0, "capex_growth": 30.0, "ai_chip_share": 46.0,
        "nvda_share": 82.0, "tsm_foundry_share": 85.0,
        "hbm_intensity": 30.0, "mu_hbm_share": 22.0,
    },
    "bridge": {
        "NVDA": {"rev_growth_27": 26.0, "rev_growth_28": 16.0, "gm_26": ANCHOR["NVDA"]["gm"],
                 "gm_27": 72.0, "gm_28": 70.0, "opex_ratio": 10.0, "tax_rate": 16.0,
                 "shares": ANCHOR["NVDA"]["shares"], "fair_pe": 16.0},
        "TSM":  {"rev_growth_27": 22.0, "rev_growth_28": 16.0, "gm_26": ANCHOR["TSM"]["gm"],
                 "gm_27": 63.0, "gm_28": 61.5, "opex_ratio": 9.5, "tax_rate": 17.0,
                 "shares": ANCHOR["TSM"]["shares"], "fair_pe": 18.0},
        "MU":   {"rev_growth_27": 12.0, "rev_growth_28": -8.0, "gm_26": ANCHOR["MU"]["gm"],
                 "gm_27": 68.0, "gm_28": 58.0, "opex_ratio": 10.0, "tax_rate": 15.0,
                 "shares": ANCHOR["MU"]["shares"], "fair_pe": 8.0},
        "KLAC": {"rev_growth_27": 18.0, "rev_growth_28": 14.0, "gm_26": ANCHOR["KLAC"]["gm"],
                 "gm_27": 62.0, "gm_28": 62.5, "opex_ratio": 19.0, "tax_rate": 14.0,
                 "shares": ANCHOR["KLAC"]["shares"], "fair_pe": 22.0},
        "SNPS": {"rev_growth_27": 22.0, "rev_growth_28": 15.0, "gm_26": ANCHOR["SNPS"]["gm"],
                 "gm_27": 83.5, "gm_28": 84.0, "opex_ratio": 45.0, "tax_rate": 16.0,
                 "shares": ANCHOR["SNPS"]["shares"], "fair_pe": 25.0},
        "ADI":  {"rev_growth_27": 15.0, "rev_growth_28": 12.0, "gm_26": ANCHOR["ADI"]["gm"],
                 "gm_27": 69.0, "gm_28": 70.0, "opex_ratio": 27.0, "tax_rate": 13.0,
                 "shares": ANCHOR["ADI"]["shares"], "fair_pe": 21.0},
    },
}


def build_all(inputs: Optional[Dict] = None) -> Dict:
    inp = inputs or DEFAULT_INPUTS
    asof = ANCHOR["NVDA"].get("asof", "2026-12-17")
    bridges = {}
    for tk in ["NVDA", "TSM", "MU", "KLAC", "SNPS", "ADI"]:
        bridges[tk] = valuation_bridge(tk, inp["bridge"][tk])
    return {
        "asof": asof,
        "disclaimer": "可复算研究框架样板(v3.0)，输入假设公开可调，模型输出为研究锚，非一致预期或投资建议。",
        "storage_model": storage_model(inp["storage"]),
        "compute_model": compute_model(inp["compute"]),
        "bridges": bridges,
    }


if __name__ == "__main__":
    out = build_all()
    os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)
    with open(OUT_PATH, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=2)
    print("Output:", OUT_PATH)
    for tk, b in out["bridges"].items():
        eb = b["eps_bridge"]
        err = abs(b["eps_bridge_reconcile"] - eb["end_eps_2028"])
        print("  %-5s (%-10s) 26E->28E EPS: %.2f -> %.2f (reconcile err=%.3f) | TP=$%s vs Px=$%s (%+.1f%%)" % (
            tk, b["archetype"], eb["start_eps_2026"], eb["end_eps_2028"], err,
            b["valuation_bridge"][2]["value"], b["price"], b["valuation_bridge"][4]["value"]
        ))
