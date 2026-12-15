#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
半导体研究样板 · 可复算模型引擎
=====================================================================
两套可复算模型 + 三份盈利与估值桥，全部为纯函数：
给定输入假设 dict -> 输出完整推导链 dict。任何人拿同一份输入可得到同样结果。

模型一：存储周期模型（storage_model）
    bit 出货 x ASP x 产品组合 -> 分部营收 -> 毛利 -> 营业利润 -> 净利 -> EPS -> 估值
模型二：算力传导模型（compute_model）
    CSP CAPEX -> AI 加速芯片 -> 服务器 -> GPU/HBM -> 台积电/英伟达/美光营收 -> EPS

盈利与估值桥（bridge）：
    美光 MU / 英伟达 NVDA / 台积电 TSM
    驱动假设 -> 营收 -> 毛利率 -> 营业利润率 -> 净利 -> EPS -> 合理PE -> 目标价 -> 隐含空间

锚点（真实数据，来自站点 v2 输入快照 2026-12-15；口径见 README）：
    MU  : CY26E营收1332亿美元, 净利842.1亿, PE10.2, 股本≈11.3亿股(ADR口径)
    NVDA: CY26E营收3618亿美元, 净利2240.9亿, PE13.7, 股本≈243亿股
    TSM : CY26E营收1552亿美元, 净利705.4亿, PE22.4, 股本≈51.9亿股(ADR口径)

注意：这是研究框架样板，非投资建议。所有"合理PE""增速"为可调假设，非一致预期。
"""

from dataclasses import dataclass, asdict, field
from typing import Dict, List, Optional


# =====================================================================
# 通用工具
# =====================================================================
def cagr(begin: float, end: float, years: int) -> float:
    """年化复合增速(%)。"""
    if begin <= 0 or years <= 0:
        return 0.0
    return ((end / begin) ** (1.0 / years) - 1.0) * 100.0


def pct(a: float, b: float) -> float:
    """(a/b - 1) 的百分比。"""
    if b == 0:
        return 0.0
    return (a / b - 1.0) * 100.0


# =====================================================================
# 真实锚点（CY2026E，站点统一快照）
# =====================================================================
ANCHOR = {
    "MU": {"name": "美光科技", "price": 739.65, "rev": 1332.0, "ni": 842.1,
           "pe": 10.2, "shares": 11.3, "gm": 80.7, "seg": {"DRAM(含HBM)": 72, "NAND": 24, "其他": 4},
           "cur": "USD", "note": "营收/净利为CY2026E站点测算；股本=市值/现价反推(ADR口径)"},
    "NVDA": {"name": "英伟达", "price": 123.62, "rev": 3618.0, "ni": 2240.9,
             "pe": 13.7, "shares": 242.8, "gm": 73.0, "seg": {"数据中心": 88, "游戏": 6, "专业可视化": 4, "汽车": 2},
             "cur": "USD", "note": "营收/净利为CY2026E站点测算；股本=市值/现价反推"},
    "TSM": {"name": "台积电", "price": 323.20, "rev": 1552.0, "ni": 705.4,
            "pe": 22.4, "shares": 51.9, "gm": 59.0, "seg": {"HPC高性能计算": 58, "智能手机": 25, "IoT": 8, "汽车": 5, "其他": 4},
            "cur": "USD", "note": "ADR口径；营收/净利为CY2026E站点测算；股本=市值/现价反推"},
}


# =====================================================================
# 模型一：存储周期模型
# =====================================================================
def storage_model(inp: Dict) -> Dict:
    """
    存储周期模型：bit 出货增速 × ASP 增速 → 分部营收 → 毛利 → 净利 → EPS → 估值。

    输入假设 inp：
        base_rev      CY2026E 基准营收(亿美元)
        bit_growth    2027E bit 出货增速(%)
        asp_change    2027E ASP 价格变化(%)
        hbm_share     HBM 占 DRAM 比重提升(百分点)
        gm_2027       2027E 毛利率(%)
        opex_ratio    营业费用率(%)
        tax_rate      税率(%)
        shares        股本(亿股)
        fair_pe       合理 PE(倍)
        nand_drag     NAND 价格拖累(百分点, 负值)
    输出：完整推导链 +  bull/base/bear 三情景。
    """
    rev0 = inp["base_rev"]
    bit = inp["bit_growth"] / 100.0
    asp = inp["asp_change"] / 100.0
    hbm = inp["hbm_share"] / 100.0
    drag = inp.get("nand_drag", 0) / 100.0

    # 有效营收增速 = (1+bit)(1+asp) - 1，HBM 结构性提价额外贡献，NAND 拖累
    eff_growth = ((1 + bit) * (1 + asp) - 1) + hbm * 0.5 + drag
    rev_2027 = rev0 * (1 + eff_growth)
    rev_2028 = rev_2027 * (1 + eff_growth * 0.55)  # 增速收敛假设

    gm = inp["gm_2027"] / 100.0
    opex = inp["opex_ratio"] / 100.0
    tax = inp["tax_rate"] / 100.0
    shares = inp["shares"]

    def derive(rev):
        gross = rev * gm
        op = gross - rev * opex
        net = op * (1 - tax)
        eps = net / shares
        return {"revenue": round(rev, 1), "gross_profit": round(gross, 1),
                "op_profit": round(op, 1), "net_income": round(net, 1),
                "eps": round(eps, 2)}

    d26, d27, d28 = derive(rev0), derive(rev_2027), derive(rev_2028)
    fair_pe = inp["fair_pe"]
    price = ANCHOR["MU"]["price"]

    scenarios = []
    for name, gmul, pemul in [("熊市", 0.45, 0.72), ("基准", 1.0, 1.0), ("牛市", 1.5, 1.3)]:
        r = rev0 * (1 + eff_growth * gmul)
        d = derive(r)
        pe = fair_pe * pemul
        tp = d["eps"] * pe
        scenarios.append({"name": name, "rev": d["revenue"], "eps": d["eps"],
                          "pe": round(pe, 1), "target": round(tp, 1),
                          "upside": round(pct(tp, price), 1)})

    return {
        "model": "存储周期模型", "ticker": "MU",
        "assumptions": inp,
        "effective_growth_2027": round(eff_growth * 100, 1),
        "chain": [
            {"year": "2026E", **d26},
            {"year": "2027E", **d27},
            {"year": "2028E", **d28},
        ],
        "scenarios": scenarios,
        "cagr_rev_26_28": round(cagr(rev0, rev_2028, 2), 1),
        "anchor_check": {
            "model_2026_rev": d26["revenue"], "anchor_2026_rev": ANCHOR["MU"]["rev"],
            "model_2026_ni": d26["net_income"], "anchor_2026_ni": ANCHOR["MU"]["ni"],
            "base_year_matches": abs(d26["revenue"] - ANCHOR["MU"]["rev"]) < 1.0,
        },
    }


# =====================================================================
# 模型二：算力传导模型
# =====================================================================
def compute_model(inp: Dict) -> Dict:
    """
    算力传导模型：CSP CAPEX → AI 加速芯片采购 → 服务器 → GPU 出货 → HBM/CoWoS → 三家公司营收。

    输入假设 inp：
        csp_capex_2026   九大CSP 2026E 资本开支(十亿美元)
        capex_growth     2027E CAPEX 增速(%)
        ai_chip_share    AI加速芯片占新增CAPEX比重(%)
        nvda_share       GPU 中英伟达份额(%)
        tsm_foundry_share 先进制程代工中台积电份额(%)
        hbm_intensity    HBM 价值量/GPU 价值量(%)
        mu_hbm_share     美光 HBM 份额(%)
    输出：逐级传导链 + 三家公司隐含营收增量。
    """
    capex = inp["csp_capex_2026"]
    g = inp["capex_growth"] / 100.0
    capex27 = capex * (1 + g)
    chip_share = inp["ai_chip_share"] / 100.0
    chip26 = capex * chip_share
    chip27 = capex27 * chip_share
    # GPU/ASIC 占 AI 芯片约 75%
    gpu26, gpu27 = chip26 * 0.75, chip27 * 0.75
    nvda26 = gpu26 * inp["nvda_share"] / 100.0
    nvda27 = gpu27 * inp["nvda_share"] / 100.0
    # 先进制程代工价值约为 AI 芯片的 22%（校准至台积电HPC锚点，见checks）
    foundry27 = chip27 * 0.22
    tsm27 = foundry27 * inp["tsm_foundry_share"] / 100.0
    # HBM 需求
    hbm27 = gpu27 * inp["hbm_intensity"] / 100.0
    mu_hbm27 = hbm27 * inp["mu_hbm_share"] / 100.0

    chain = [
        {"step": "CSP资本开支", "v2026": round(capex, 1), "v2027": round(capex27, 1), "unit": "十亿美元"},
        {"step": "AI加速芯片采购", "v2026": round(chip26, 1), "v2027": round(chip27, 1), "unit": "十亿美元"},
        {"step": "GPU/ASIC价值", "v2026": round(gpu26, 1), "v2027": round(gpu27, 1), "unit": "十亿美元"},
        {"step": "英伟达GPU隐含营收", "v2026": round(nvda26, 1), "v2027": round(nvda27, 1), "unit": "十亿美元"},
        {"step": "先进制程代工价值", "v2026": round(chip26 * 0.22, 1), "v2027": round(foundry27, 1), "unit": "十亿美元"},
        {"step": "台积电先进制程隐含营收", "v2026": round(chip26 * 0.22 * inp["tsm_foundry_share"] / 100, 1),
         "v2027": round(tsm27, 1), "unit": "十亿美元"},
        {"step": "HBM需求", "v2026": round(gpu26 * inp["hbm_intensity"] / 100, 1),
         "v2027": round(hbm27, 1), "unit": "十亿美元"},
        {"step": "美光HBM隐含营收", "v2026": round(gpu26 * inp["hbm_intensity"] / 100 * inp["mu_hbm_share"] / 100, 1),
         "v2027": round(mu_hbm27, 1), "unit": "十亿美元"},
    ]

    # 与站点锚点勾稽（站点营收为亿美元，需 /10 换十亿美元）
    nvda_anchor = ANCHOR["NVDA"]["rev"] / 10.0
    tsm_anchor = ANCHOR["TSM"]["rev"] / 10.0
    checks = [
        {"metric": "英伟达数据中心隐含营收", "model": round(nvda27, 1),
         "anchor": round(nvda_anchor * 0.88, 1), "unit": "十亿美元",
         "note": "锚点=站点CY26E营收×数据中心占比88%"},
        {"metric": "台积电先进制程隐含营收", "model": round(tsm27, 1),
         "anchor": round(tsm_anchor * 0.58, 1), "unit": "十亿美元",
         "note": "锚点=站点CY26E营收×HPC占比58%"},
    ]
    for c in checks:
        c["deviation"] = round(pct(c["model"], c["anchor"]), 1)

    return {
        "model": "算力传导模型", "assumptions": inp, "chain": chain, "checks": checks,
        "note": "传导系数为可调假设；模型值应与真实锚点同数量级，偏差过大说明假设需修正。",
    }


# =====================================================================
# 盈利与估值桥（三份）
# =====================================================================
def valuation_bridge(ticker: str, inp: Dict) -> Dict:
    """
    盈利与估值桥：驱动假设 → 营收 → 毛利率 → 营业利润率 → 净利 → EPS → 合理PE → 目标价。

    输入假设 inp：
        rev_growth_27, rev_growth_28  未来两年营收增速(%)
        gm_26/27/28                   三年毛利率(%)
        opex_ratio                     营业费用率(%)
        tax_rate                       税率(%)
        shares                         股本(亿股)
        fair_pe                        合理PE(倍)
    输出：三年盈利桥 + EPS 桥分解 + 估值桥 + 三情景。
    """
    a = ANCHOR[ticker]
    price = a["price"]
    shares = inp.get("shares", a["shares"])
    tax = inp["tax_rate"] / 100.0
    opex = inp["opex_ratio"] / 100.0

    rev = [a["rev"]]
    rev.append(rev[0] * (1 + inp["rev_growth_27"] / 100.0))
    rev.append(rev[1] * (1 + inp["rev_growth_28"] / 100.0))
    gms = [inp["gm_26"] / 100.0, inp["gm_27"] / 100.0, inp["gm_28"] / 100.0]

    years = ["2026E", "2027E", "2028E"]
    rows = []
    for i, y in enumerate(years):
        gross = rev[i] * gms[i]
        op = gross - rev[i] * opex
        net = op * (1 - tax)
        eps = net / shares
        rows.append({"year": y, "revenue": round(rev[i], 1),
                     "rev_growth": round(pct(rev[i], rev[i - 1]), 1) if i > 0 else None,
                     "gm": round(gms[i] * 100, 1), "gross_profit": round(gross, 1),
                     "op_profit": round(op, 1), "op_margin": round(op / rev[i] * 100, 1),
                     "net_income": round(net, 1), "eps": round(eps, 2)})

    # EPS 桥：从 26E EPS 到 28E EPS 的严格分解
    # EPS = 营收 ×(毛利率−费用率)×(1−税率) ÷ 股本；opex/tax 假设两年相同
    #   规模效应 = (营收28−营收26)×(GM26−opex)×(1−税) ÷ 股本
    #   毛利率效应 = 营收28×(GM28−GM26)×(1−税) ÷ 股本
    #   两者之和 = EPS28 − EPS26（严格勾稽）
    eps0, eps2 = rows[0]["eps"], rows[2]["eps"]
    scale_eff = (rev[2] - rev[0]) * (gms[0] - opex) * (1 - tax) / shares
    margin_eff = rev[2] * (gms[2] - gms[0]) * (1 - tax) / shares
    bridge = {
        "start_eps_2026": eps0,
        "scale_effect": round(scale_eff, 2),
        "margin_effect": round(margin_eff, 2),
        "end_eps_2028": eps2,
    }
    eps_reconcile = round(eps0 + scale_eff + margin_eff, 2)

    # 估值桥
    fair_pe = inp["fair_pe"]
    target28 = eps2 * fair_pe
    val = [
        {"item": "2028E EPS", "value": eps2, "unit": "美元"},
        {"item": "合理PE(倍)", "value": fair_pe, "unit": "×"},
        {"item": "推导目标价", "value": round(target28, 1), "unit": "美元"},
        {"item": "现价(2026-12-15)", "value": price, "unit": "美元"},
        {"item": "隐含空间", "value": round(pct(target28, price), 1), "unit": "%"},
    ]

    scenarios = []
    for name, gmul, pemul in [("熊市", 0.5, 0.75), ("基准", 1.0, 1.0), ("牛市", 1.45, 1.28)]:
        r28 = rev[0] * (1 + inp["rev_growth_27"] / 100 * gmul) * (1 + inp["rev_growth_28"] / 100 * gmul)
        e28 = r28 * gms[2] * (1 - opex) * (1 - tax) / shares
        pe = fair_pe * pemul
        tp = e28 * pe
        scenarios.append({"name": name, "rev_2028": round(r28, 1), "eps_2028": round(e28, 2),
                          "pe": round(pe, 1), "target": round(tp, 1), "upside": round(pct(tp, price), 1)})

    return {
        "ticker": ticker, "name": a["name"], "assumptions": inp,
        "segment": a["seg"], "price": price,
        "earnings_bridge": rows, "eps_bridge": bridge,
        "eps_bridge_reconcile": eps_reconcile,
        "valuation_bridge": val, "scenarios": scenarios,
        "anchor_note": a["note"],
    }


# =====================================================================
# 默认输入（可调）
# =====================================================================
DEFAULT_INPUTS = {
    "storage": {
        "base_rev": 1332.0, "bit_growth": 14.0, "asp_change": 6.0,
        "hbm_share": 4.0, "nand_drag": -3.0, "gm_2027": 74.0,
        "opex_ratio": 14.0, "tax_rate": 15.0, "shares": 11.3, "fair_pe": 9.0,
    },
    "compute": {
        "csp_capex_2026": 957.0, "capex_growth": 35.0, "ai_chip_share": 42.0,
        "nvda_share": 80.0, "tsm_foundry_share": 74.0,
        "hbm_intensity": 32.0, "mu_hbm_share": 22.0,
    },
    "bridge": {
        "MU": {"rev_growth_27": 26.0, "rev_growth_28": 12.0, "gm_26": 80.7,
               "gm_27": 74.0, "gm_28": 68.0, "opex_ratio": 14.0, "tax_rate": 15.0,
               "shares": 11.3, "fair_pe": 9.0},
        "NVDA": {"rev_growth_27": 28.0, "rev_growth_28": 18.0, "gm_26": 73.0,
                 "gm_27": 71.0, "gm_28": 70.0, "opex_ratio": 12.0, "tax_rate": 16.0,
                 "shares": 242.8, "fair_pe": 18.0},
        "TSM": {"rev_growth_27": 22.0, "rev_growth_28": 16.0, "gm_26": 59.0,
                "gm_27": 59.5, "gm_28": 60.0, "opex_ratio": 10.0, "tax_rate": 17.0,
                "shares": 51.9, "fair_pe": 20.0},
    },
}


def build_all(inputs: Optional[Dict] = None) -> Dict:
    """主入口：给定输入，输出全部模型与桥的结果。"""
    inp = inputs or DEFAULT_INPUTS
    return {
        "asof": "2026-12-15",
        "disclaimer": "研究框架样板，假设可调，非投资建议。目标价为模型推导，非一致预期。",
        "storage_model": storage_model(inp["storage"]),
        "compute_model": compute_model(inp["compute"]),
        "bridges": {
            "MU": valuation_bridge("MU", inp["bridge"]["MU"]),
            "NVDA": valuation_bridge("NVDA", inp["bridge"]["NVDA"]),
            "TSM": valuation_bridge("TSM", inp["bridge"]["TSM"]),
        },
    }


if __name__ == "__main__":
    import json, sys
    out = build_all()
    path = "/workspace/semiconductor_v2/models/outputs/model_results.json"
    with open(path, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=2)
    print("已输出:", path)
    print("存储模型 2027E有效增速:", out["storage_model"]["effective_growth_2027"], "%")
    print("存储模型基准目标价:", [s for s in out["storage_model"]["scenarios"] if s["name"] == "基准"][0])
    for t in ["MU", "NVDA", "TSM"]:
        b = out["bridges"][t]
        print(f"{t} 估值桥: 2028E EPS={b['earnings_bridge'][2]['eps']} 目标价={b['valuation_bridge'][2]['value']} 隐含={b['valuation_bridge'][4]['value']}%")
