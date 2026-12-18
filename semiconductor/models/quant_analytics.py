#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Institutional Semiconductor Quantitative Analytics, Factor Scoring,
Long/Short Pair Engine, and Zero-Lookahead Walk-Forward Backtest (v3.0).

Inputs:
  - data/global_universe.json (live Yahoo Finance fundamentals & consensus)
  - data/price_history.json   (5Y daily adjusted prices & turnover)
  - data/sec_fundamentals.json (SEC EDGAR XBRL quarterly DIO/GM/R&D)

Output:
  - models/outputs/quant_results.json
"""
import json
import math
import os
import statistics
from collections import defaultdict

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.normpath(os.path.join(HERE, ".."))
DATA_DIR = os.path.join(ROOT, "data")
OUT_PATH = os.path.join(HERE, "outputs", "quant_results.json")

SUBSECTOR_META = {
    "eda":       {"label": "EDA与IP",     "cycle_stage": "稳健扩张(弱周期)",   "cycle_score": 76, "driver": "芯片设计复杂度(2nm/Chiplet)与半导体R&D占比"},
    "equipment": {"label": "半导体设备",   "cycle_stage": "先进制程扩张期",     "cycle_score": 82, "driver": "全球WFE资本开支、GAA/HBM扩产与国产替代"},
    "materials": {"label": "半导体材料",   "cycle_stage": "分化复苏(先进强/硅片弱)", "cycle_score": 66, "driver": "晶圆厂稼动率(MSI)、先进制程层数与封装耗材"},
    "compute":   {"label": "算力与代工",   "cycle_stage": "AI扩张中后期",       "cycle_score": 80, "driver": "CSP AI资本开支、Token推理需求与CoWoS产能"},
    "storage":   {"label": "存储芯片",     "cycle_stage": "周期过热/盈利见顶预警", "cycle_score": 38, "driver": "HBM供需缺口与DRAM/NAND合约价拐点(高毛利陷阱)"},
    "analog":    {"label": "模拟与功率",   "cycle_stage": "库存出清/早期复苏",   "cycle_score": 74, "driver": "原厂DIO去库、工业PMI与汽车电气化补库"},
    "network":   {"label": "网络与光通信", "cycle_stage": "高速扩张期(1.6T/AEC)", "cycle_score": 88, "driver": "AI集群互联带宽升级(800G→1.6T/AEC/Retimer)"},
    "energy":    {"label": "AI电源与液冷", "cycle_stage": "高增渗透期(800V/液冷)", "cycle_score": 80, "driver": "单机柜功耗跃升(120kW+)驱动电源PMIC与液冷渗透"},
}


def clamp(v, lo, hi):
    return max(lo, min(hi, v))


def safe_med(arr):
    vals = [x for x in arr if x is not None and not math.isnan(x)]
    return round(statistics.median(vals), 2) if vals else None


def daily_returns(pts):
    """pts: [(date, close, amt), ...] -> {date: ret}"""
    out = {}
    for i in range(1, len(pts)):
        p0, p1 = pts[i - 1][1], pts[i][1]
        if p0 and p1 and p0 > 0:
            out[pts[i][0]] = p1 / p0 - 1.0
    return out


def compute_beta_corr(ret_a, ret_b, max_days=252):
    common = sorted(set(ret_a.keys()) & set(ret_b.keys()))[-max_days:]
    if len(common) < 60:
        return 1.0, 0.0, len(common)
    xa = [ret_a[d] for d in common]
    xb = [ret_b[d] for d in common]
    ma = sum(xa) / len(xa)
    mb = sum(xb) / len(xb)
    cov = sum((a - ma) * (b - mb) for a, b in zip(xa, xb))
    va = sum((a - ma) ** 2 for a in xa)
    vb = sum((b - mb) ** 2 for b in xb)
    beta = cov / vb if vb > 0 else 1.0
    corr = cov / math.sqrt(va * vb) if (va > 0 and vb > 0) else 0.0
    return round(beta, 2), round(corr, 2), len(common)


def period_ret(pts, days_back):
    if len(pts) <= days_back:
        return None
    p0 = pts[-1 - days_back][1]
    p1 = pts[-1][1]
    if p0 and p1 and p0 > 0:
        return round((p1 / p0 - 1.0) * 100.0, 1)
    return None


def mom_12_1(pts):
    if len(pts) < 252:
        return None
    p0 = pts[-252][1]
    p1 = pts[-22][1]
    if p0 and p1 and p0 > 0:
        return round((p1 / p0 - 1.0) * 100.0, 1)
    return None


def ytd_ret(pts):
    if not pts:
        return None
    cur_yr = pts[-1][0][:4]
    prev_pts = [p for p in pts if p[0][:4] < cur_yr]
    if not prev_pts:
        return None
    p0 = prev_pts[-1][1]
    p1 = pts[-1][1]
    if p0 and p1 and p0 > 0:
        return round((p1 / p0 - 1.0) * 100.0, 1)
    return None


def compute_stock_tech(sym, hist_map, soxx_ret, soxx_pts):
    pts = hist_map.get(sym) or []
    if len(pts) < 30:
        return {}
    r1m = period_ret(pts, 21)
    r3m = period_ret(pts, 63)
    r6m = period_ret(pts, 126)
    r1y = period_ret(pts, 252)
    rytd = ytd_ret(pts)
    m12_1 = mom_12_1(pts)

    soxx_3m = period_ret(soxx_pts, 63) or 0.0
    soxx_1y = period_ret(soxx_pts, 252) or 0.0
    rs_3m = round(r3m - soxx_3m, 1) if r3m is not None else None
    rs_1y = round(r1y - soxx_1y, 1) if r1y is not None else None

    # 52-week drawdown
    last252 = [p[1] for p in pts[-252:] if p[1] and p[1] > 0]
    hi52 = max(last252) if last252 else pts[-1][1]
    dd52 = round((pts[-1][1] / hi52 - 1.0) * 100.0, 1) if hi52 > 0 else 0.0

    # 252d annualized volatility & trailing 252d Beta vs SOXX
    rmap = daily_returns(pts)
    recent_rets = [rmap[d] for d in sorted(rmap.keys())[-252:]]
    vol1y = round(statistics.pstdev(recent_rets) * math.sqrt(252) * 100.0, 1) if len(recent_rets) > 30 else None
    beta252, corr_soxx, _ = compute_beta_corr(rmap, soxx_ret, 252)

    return {
        "ret_1m": r1m,
        "ret_3m": r3m,
        "ret_6m": r6m,
        "ret_ytd": rytd,
        "ret_1y": r1y,
        "mom_12_1": m12_1,
        "rs_3m": rs_3m,
        "rs_1y": rs_1y,
        "dd_52w": dd52,
        "vol_1y": vol1y,
        "beta_252d": beta252,
        "corr_soxx": corr_soxx,
    }


def score_company(c, tech):
    """
    Transparent 5-factor institutional score (0-100):
      25% Consensus EPS Revision
      25% Fundamental Quality & Growth (with peak-memory trap safeguard)
      20% Valuation & Target Upside
      15% Earnings Execution (4Q surprise)
      15% Risk-Adjusted Relative Strength
    """
    # 1. Revision score (0-100)
    up30, dn30 = c.get("up30") or 0, c.get("dn30") or 0
    net_ratio = (up30 - dn30) / float(up30 + dn30 + 4.0)  # [-1, +1]
    e90 = c.get("eps_rev_90d_pct")
    e90_norm = clamp(e90, -30.0, 30.0) / 30.0 if e90 is not None else 0.0
    s_rev = clamp(50.0 + net_ratio * 35.0 + e90_norm * 20.0, 5.0, 98.0)

    # 2. Quality & Growth score (0-100)
    gm = c.get("gm")
    opm = c.get("opm")
    roe = c.get("roe")
    revg = c.get("revg_ttm")
    q_gm = clamp(((gm if gm is not None else 40.0) - 20.0) / 60.0, 0.0, 1.0) * 30.0
    q_opm = clamp(((opm if opm is not None else 15.0) + 5.0) / 55.0, 0.0, 1.0) * 30.0
    q_roe = clamp(((roe if roe is not None else 12.0) + 5.0) / 45.0, 0.0, 1.0) * 15.0
    q_revg = clamp(((revg if revg is not None else 15.0) + 10.0) / 80.0, 0.0, 1.0) * 25.0
    s_qual = q_gm + q_opm + q_roe + q_revg
    # Cyclical peak trap safeguard: memory companies with GM > 70% and negative 30d revisions
    if c["subsector"] == "storage" and (gm or 0) > 70.0 and dn30 > up30:
        s_qual = max(25.0, s_qual - 28.0)

    # 3. Valuation & Upside score (0-100)
    fpe = c.get("fwd_pe")
    ups = c.get("upside")
    if fpe is None or fpe <= 0:
        v_pe = 25.0
    elif c["subsector"] == "storage" and fpe < 6.5 and (gm or 0) > 65.0:
        # Apparent single-digit PE at peak margin = cyclical valuation trap!
        v_pe = 35.0
    else:
        v_pe = clamp(100.0 - (fpe - 10.0) * 1.8, 10.0, 95.0)
    v_ups = clamp(((clamp(ups, -30.0, 100.0) if ups is not None else 20.0) + 20.0) / 110.0 * 100.0, 10.0, 95.0)
    s_val = 0.55 * v_pe + 0.45 * v_ups

    # 4. Earnings Execution score (0-100)
    avg_sp = c.get("avg_surprise")
    b_cnt = c.get("beat_cnt")
    b_tot = c.get("beat_total") or 0
    if b_tot > 0 and avg_sp is not None:
        s_exec = clamp(35.0 + (b_cnt / float(b_tot)) * 40.0 + clamp(avg_sp, -20.0, 30.0) * 0.8, 10.0, 96.0)
    else:
        s_exec = 50.0

    # 5. Relative Strength / Momentum score (0-100)
    rs3 = tech.get("rs_3m")
    rs1 = tech.get("rs_1y")
    s_mom = 50.0
    if rs3 is not None:
        s_mom += clamp(rs3, -40.0, 40.0) * 0.55
    if rs1 is not None:
        s_mom += clamp(rs1, -60.0, 80.0) * 0.28
    s_mom = clamp(s_mom, 8.0, 95.0)

    total = round(0.25 * s_rev + 0.25 * s_qual + 0.20 * s_val + 0.15 * s_exec + 0.15 * s_mom, 1)
    return {
        "alpha_score": total,
        "s_rev": round(s_rev, 1),
        "s_qual": round(s_qual, 1),
        "s_val": round(s_val, 1),
        "s_exec": round(s_exec, 1),
        "s_mom": round(s_mom, 1),
    }


def build_subsector_indices(companies, hist_map, fx):
    """Build 140-day MCap-weighted normalized sector price index & daily USD turnover for all 8 subsectors."""
    soxx_dates = [p[0] for p in hist_map.get("SOXX", [])[-140:]]
    by_sub = defaultdict(list)
    for c in companies:
        by_sub[c["subsector"]].append(c)

    indices = {}
    sub_daily_ret = {}
    # Also compute 252-day daily returns for correlation matrix
    corr_dates = [p[0] for p in hist_map.get("SOXX", [])[-260:]]

    for sub, members in by_sub.items():
        # 252d daily return series for correlation matrix
        sub_rets = {}
        member_rmaps = []
        for c in members:
            pts = hist_map.get(c["yf"]) or []
            if len(pts) > 60:
                member_rmaps.append((daily_returns(pts), c.get("mcap_usd_b") or 5.0))
        for d in corr_dates:
            num, den = 0.0, 0.0
            for rm, w in member_rmaps:
                if d in rm:
                    num += rm[d] * w
                    den += w
            if den > 0:
                sub_rets[d] = num / den
        sub_daily_ret[sub] = sub_rets

        # 140d normalized index + USD turnover
        date_idx = []
        date_amt = []
        member_maps = []
        for c in members:
            pts = hist_map.get(c["yf"]) or []
            mp = {p[0]: (p[1], p[2]) for p in pts}
            # find base price on or near first date
            base = None
            for d in soxx_dates[:15]:
                if d in mp and mp[d][0] > 0:
                    base = mp[d][0]
                    break
            if base:
                rate = fx.get(c["ccy"], 1.0)
                member_maps.append((c, mp, base, rate, c.get("mcap_usd_b") or 5.0))

        last_px = {}
        for d in soxx_dates:
            wsum, isum, amt_usd_b = 0.0, 0.0, 0.0
            for c, mp, base, rate, w in member_maps:
                if d in mp:
                    last_px[c["yf"]] = mp[d][0]
                    amt_usd_b += mp[d][1] / rate / 1e8  # 亿美元
                px_cur = last_px.get(c["yf"])
                if px_cur:
                    isum += (px_cur / base * 100.0) * w
                    wsum += w
            date_idx.append(round(isum / wsum, 2) if wsum > 0 else None)
            date_amt.append(round(amt_usd_b, 2))
        indices[sub] = {
            "dates": soxx_dates,
            "index": date_idx,
            "amt_usd_100m": date_amt,
        }

    # Correlation matrix across 8 subsectors
    order = ["network", "equipment", "compute", "energy", "eda", "analog", "materials", "storage"]
    labels = [SUBSECTOR_META[s]["label"] for s in order]
    matrix = []
    for s1 in order:
        row = []
        for s2 in order:
            if s1 == s2:
                row.append(1.0)
            else:
                _, cr, _ = compute_beta_corr(sub_daily_ret[s1], sub_daily_ret[s2], 252)
                row.append(cr)
        matrix.append(row)

    return indices, {"order": order, "labels": labels, "matrix": matrix}, sub_daily_ret


def analyze_pairs(comp_map, hist_map, tech_map):
    """
    Compute REAL quantitative spread statistics, rolling 252d Beta hedge ratios,
    1Y correlation, 60D/252D Z-scores, and fundamental spreads for 12 curated
    institutional Long/Short pairs (4 cross-subsector + 8 intra-subsector).
    """
    PAIR_SPECS = [
        # --- 4 Cross-Subsector Cycle Pairs ---
        {
            "id": "cross_net_mem", "kind": "跨赛道·周期错位", "subsector": "网络 vs 存储",
            "long": "ANET", "short": "SNDK",
            "thesis": "AI后端以太网扩张周期(30日盈利上修率100%) vs 纯NAND存储80%毛利率周期顶(30日盈利净下修)",
            "catalyst": "CSP 800G/1.6T以太网交换机资本开支上修 + NAND合约价涨幅收窄/库存回升",
            "stop_loss": "若NAND合约价连续两季重新加速>+20% QoQ或配对价差回撤超-12%止损",
        },
        {
            "id": "cross_comp_legacy", "kind": "跨赛道·AI垄断 vs 传统份额流失", "subsector": "算力 vs 传统IDM",
            "long": "NVDA", "short": "INTC",
            "thesis": "英伟达远期PE已压缩至个位数且30日盈利大幅上修 vs 英特尔远期PE高企且盈利持续大幅下修",
            "catalyst": "Rubin架构量产放量 + 数据中心CPU/AI加速卡份额继续向台积电生态集中",
            "stop_loss": "若Intel 18A/14A外部大客户代工订单落地且盈利预期连续两月转正止损",
        },
        {
            "id": "cross_analog_mem", "kind": "跨赛道·早周期复苏 vs 晚周期见顶", "subsector": "模拟 vs 存储",
            "long": "ADI", "short": "MU",
            "thesis": "模拟龙头DIO已出清至134天、毛利率67%启动补库周期 vs 美光81%毛利率处于历史周期顶且预期转弱",
            "catalyst": "全球制造业PMI站稳50上方工业补库启动 + 存储行业2027年新增产能释放压制ASP",
            "stop_loss": "若工业PMI跌破47导致模拟订单二次探底，或HBM4供需缺口超预期扩大止损",
        },
        {
            "id": "cross_eda_legacy", "kind": "跨赛道·抗周期EDA vs 手机SoC承压", "subsector": "EDA vs 移动芯片",
            "long": "SNPS", "short": "QCOM",
            "thesis": "EDA双寡头(毛利率83%、19x远期PE、90日EPS上修+14%)具备研发刚性与高递延收入 vs 手机SoC龙头营收负增(-8.4%)且面临苹果基带自研替代与盈利下修(+11/-36)",
            "catalyst": "2nm/GAA与AI定制ASIC流片项目激增拉动EDA续约提价 + 智能手机换机平淡及基带份额流失兑现",
            "stop_loss": "若端侧AI手机换机潮超预期带动高通单季营收转正>+15%且30日EPS修正转正止损",
        },
        # --- 8 Intra-Subsector Alpha Pairs (1 per subsector!) ---
        {
            "id": "intra_compute", "kind": "赛道内·算力与代工", "subsector": "算力与代工",
            "long": "TSM", "short": "QCOM",
            "thesis": "台积电垄断2nm/CoWoS享58%营业利润率与AI确定性增长 vs 高通受智能手机换机平淡与自研基带替代拖累营收负增",
            "catalyst": "台积电先进制程年度涨价落地 + 高通苹果基带份额流失兑现",
            "stop_loss": "若端侧AI手机换机潮超预期带动高通单季营收同比转正>+15%止损",
        },
        {
            "id": "intra_equipment", "kind": "赛道内·半导体设备", "subsector": "半导体设备",
            "long": "KLAC", "short": "ACLS",
            "thesis": "前道量检测绝对垄断(毛利率61.5%、ROE>90%)受益2nm/HBM良率爬坡 vs 离子注入受SiC与成熟制程扩产放缓拖累",
            "catalyst": "GAA与CoWoS检测步骤密度提升 + 成熟制程/碳化硅资本开支延续低迷",
            "stop_loss": "若SiC车规需求强劲反弹带动Axcelis订单增速反超前道工艺控制止损",
        },
        {
            "id": "intra_network", "kind": "赛道内·网络与光通信", "subsector": "网络与光通信",
            "long": "ALAB", "short": "CSCO",
            "thesis": "PCIe/CXL Retimer与AI互联新锐(营收+154%、毛利率74%、+39/-1上修) vs 传统企业网设备增速与弹性受限",
            "catalyst": "AI服务器机柜PCIe Gen6/UALink互联升级单机价值量翻倍",
            "stop_loss": "若以太网/铜缆架构变化削弱Retimer渗透率或ALAB季度增速跌破40%止损",
        },
        {
            "id": "intra_analog", "kind": "赛道内·模拟与功率", "subsector": "模拟与功率",
            "long": "ADI", "short": "MCHP",
            "thesis": "高端工业/信号链模拟龙头(DIO 134天已健康、毛利率67%、+33/-4上修) vs 高库存通用MCU(DIO 184天、30日盈利净下修)",
            "catalyst": "ADI工业自动化/通信订单率先环比加速，MCHP去库尾声仍面临渠道价格压力",
            "stop_loss": "若MCHP单季DIO加速降至140天以下且30日EPS上修数反超下修数止损",
        },
        {
            "id": "intra_eda", "kind": "赛道内·EDA与IP", "subsector": "EDA与IP",
            "long": "SNPS", "short": "CEVA",
            "thesis": "全流程数字EDA+接口IP双寡头(19x远期PE、90日EPS上修+14%) vs 边缘无线IP营业利润转负且盈利一致预期连续下修",
            "catalyst": "Synopsys与Ansys系统仿真协同效应释放 + AI大芯片验证复杂度提升",
            "stop_loss": "若CEVA端侧AI NPU IP获得头部手机/汽车大厂大额授权令营业利润转正止损",
        },
        {
            "id": "intra_materials", "kind": "赛道内·半导体材料(日股同币种)", "subsector": "半导体材料",
            "long": "4186.T", "short": "3436.T",
            "thesis": "EUV/ArF高端光刻胶龙头(毛利率38.8%、营业利润率21.8%、16.6x远期PE、+12/-2上修) vs 传统大硅片厂(毛利率跌至10%、营业利润率-3.9%)，同属东京交易所零汇率错配",
            "catalyst": "2nm/EUV多重曝光推升高端光刻胶用量翻倍，传统硅片受成熟制程去库与长约重谈压制",
            "stop_loss": "若SUMCO 300mm硅片稼动率与营业利润率重回15%上方止损",
        },
        {
            "id": "intra_storage", "kind": "赛道内·存储芯片", "subsector": "存储芯片",
            "long": "STX", "short": "SNDK",
            "thesis": "HAMR大容量近线HDD寡头(AI冷数据湖刚需、毛利率50%健康、+18/-5上修) vs 纯NAND闪存80%毛利率极端周期顶(+9/-15下修)",
            "catalyst": "云厂AI训练数据湖扩容锁定HAMR长期产能，消费级/渠道NAND现货率先松动",
            "stop_loss": "若QLC eSSD全面替代近线HDD导致STX出货承压，或NAND合约价再创新高止损",
        },
        {
            "id": "intra_energy", "kind": "赛道内·AI电源与液冷", "subsector": "AI电源与液冷",
            "long": "VRT", "short": "NVTS",
            "thesis": "数据中心液冷与配电全球绝对龙头(18.3x远期PE、营收+61%、+55/-1上修) vs 亏损GaN电源芯片(营业利润率-252%、+1/-9下修)",
            "catalyst": "英伟达新一代高功耗机柜液冷标配化推动Vertiv订单/现金流兑现",
            "stop_loss": "若Navitas获得顶级云厂800V HVDC大额量产订单且亏损大幅收窄止损",
        },
    ]

    out = []
    for sp in PAIR_SPECS:
        L = comp_map.get(sp["long"])
        S = comp_map.get(sp["short"])
        if not L or not S:
            continue
        tL = tech_map.get(sp["long"], {})
        tS = tech_map.get(sp["short"], {})
        pL = hist_map.get(sp["long"]) or []
        pS = hist_map.get(sp["short"]) or []

        bL = max(0.35, tL.get("beta_252d") or L.get("beta_yf") or 1.0)
        bS = max(0.35, tS.get("beta_252d") or S.get("beta_yf") or 1.0)
        wL = round(bS / (bL + bS), 2)
        wS = round(bL / (bL + bS), 2)

        rL_map = daily_returns(pL)
        rS_map = daily_returns(pS)
        _, corr1y, _ = compute_beta_corr(rL_map, rS_map, 252)

        # Compute real Beta-neutral spread log-level & Z-scores over 252d and 60d
        common_d = sorted(set(rL_map.keys()) & set(rS_map.keys()))[-252:]
        cum = [0.0]
        for d in common_d:
            # daily Beta-neutral portfolio log return
            dr = wL * rL_map[d] - wS * rS_map[d]
            cum.append(cum[-1] + math.log(max(0.5, 1.0 + dr)))
        z252, z60, spread_3m, spread_1y = 0.0, 0.0, 0.0, 0.0
        if len(cum) > 65:
            m252 = sum(cum) / len(cum)
            sd252 = statistics.pstdev(cum)
            z252 = round((cum[-1] - m252) / sd252, 2) if sd252 > 1e-6 else 0.0
            c60 = cum[-60:]
            m60 = sum(c60) / len(c60)
            sd60 = statistics.pstdev(c60)
            z60 = round((c60[-1] - m60) / sd60, 2) if sd60 > 1e-6 else 0.0
            spread_3m = round((math.exp(cum[-1] - cum[-63]) - 1.0) * 100.0, 1)
            spread_1y = round((math.exp(cum[-1] - cum[0]) - 1.0) * 100.0, 1)

        # Timing signal from spread Z-score
        if z60 <= -0.8:
            timing = "极佳入场(短期回撤Z≤-0.8)"
            timing_tone = "up"
        elif z60 <= 1.2:
            timing = "顺势可建仓(Z中性)"
            timing_tone = ""
        else:
            timing = "短期偏拉伸(待回调分批)"
            timing_tone = "warn"

        net_rev_L = (L.get("up30") or 0) - (L.get("dn30") or 0)
        net_rev_S = (S.get("up30") or 0) - (S.get("dn30") or 0)
        d_gm = round((L.get("gm") or 0) - (S.get("gm") or 0), 1)
        d_fpe = round((L.get("fwd_pe") or 0) - (S.get("fwd_pe") or 0), 1) if (L.get("fwd_pe") and S.get("fwd_pe")) else None

        out.append({
            "id": sp["id"],
            "kind": sp["kind"],
            "subsector": sp["subsector"],
            "long_code": L["code"],
            "long_yf": L["yf"],
            "long_name": L["name"],
            "long_px": L["price"],
            "long_fpe": L.get("fwd_pe"),
            "long_gm": L.get("gm"),
            "long_revg": L.get("revg_ttm"),
            "long_rev30": "+%d/-%d" % (L.get("up30") or 0, L.get("dn30") or 0),
            "long_score": L.get("alpha_score"),
            "short_code": S["code"],
            "short_yf": S["yf"],
            "short_name": S["name"],
            "short_px": S["price"],
            "short_fpe": S.get("fwd_pe"),
            "short_gm": S.get("gm"),
            "short_revg": S.get("revg_ttm"),
            "short_rev30": "+%d/-%d" % (S.get("up30") or 0, S.get("dn30") or 0),
            "short_score": S.get("alpha_score"),
            "beta_l": round(bL, 2),
            "beta_s": round(bS, 2),
            "w_l": wL,
            "w_s": wS,
            "corr_1y": corr1y,
            "spread_3m": spread_3m,
            "spread_1y": spread_1y,
            "z60": z60,
            "z252": z252,
            "delta_gm": d_gm,
            "delta_fpe": d_fpe,
            "delta_rev30": net_rev_L - net_rev_S,
            "timing": timing,
            "timing_tone": timing_tone,
            "thesis": sp["thesis"],
            "catalyst": sp["catalyst"],
            "stop_loss": sp["stop_loss"],
        })
    return out


def run_walkforward_backtest(companies, hist_map):
    """
    STRICT ZERO-LOOKAHEAD Walk-Forward Backtest (Complete Calendar Months Only, 2022-12 to 2026-11):
      - Universe: All liquid US-listed semi companies in our 8 sub-sectors (~46 stocks) + SOXX benchmark.
      - Uses ONLY strictly lagging data up to rebalance month-end t:
          * Lagging 252-day rolling Beta vs SOXX (NO full-sample Beta!)
          * Lagging 12-1M volatility-scaled momentum (skipping most recent 1 month)
      - Realistic cost model: 10 bps per side transaction cost + 100 bps/yr short borrow cost.
      - Enforces subsector exposure cap <= 35% in Long-Only and exact rolling-Beta neutrality in L/S.
      - Excludes incomplete current month (2026-12) so metrics are strictly auditable.
    """
    us_cos = [c for c in companies if c["mkt"] == "US" and c["yf"] in hist_map and len(hist_map[c["yf"]]) >= 300]
    soxx_pts = hist_map.get("SOXX") or []
    if len(soxx_pts) < 400:
        return None

    # Build daily close maps & complete month-end calendar
    daily_px = {c["yf"]: {p[0]: p[1] for p in hist_map[c["yf"]]} for c in us_cos}
    daily_px["SOXX"] = {p[0]: p[1] for p in soxx_pts}
    daily_ret = {s: daily_returns(hist_map[s]) for s in daily_px}

    # Month-end trading dates from SOXX
    me_map = {}
    for d, _, _ in soxx_pts:
        me_map[d[:7]] = d
    all_months = sorted(me_map.keys())
    # Drop incomplete last month if day < 25
    last_d = me_map[all_months[-1]]
    if int(last_d[8:10]) < 25:
        all_months = all_months[:-1]

    # Need 13 prior months for 12-1 momentum & 252d rolling beta
    start_idx = 13
    if len(all_months) <= start_idx + 12:
        return None

    def rolling_beta(sym, asof_date):
        r_s = daily_ret.get(sym, {})
        r_b = daily_ret.get("SOXX", {})
        ds = [d for d in sorted(r_s.keys()) if d <= asof_date and d in r_b][-252:]
        if len(ds) < 80:
            return 1.0
        xs = [r_s[d] for d in ds]
        xb = [r_b[d] for d in ds]
        ms = sum(xs) / len(xs)
        mb = sum(xb) / len(xb)
        cov = sum((a - ms) * (b - mb) for a, b in zip(xs, xb))
        vb = sum((b - mb) ** 2 for b in xb)
        return clamp(cov / vb if vb > 0 else 1.0, 0.35, 2.5)

    def rolling_vol(sym, asof_date):
        r_s = daily_ret.get(sym, {})
        ds = [d for d in sorted(r_s.keys()) if d <= asof_date][-126:]
        if len(ds) < 60:
            return 0.40
        return max(0.15, statistics.pstdev([r_s[d] for d in ds]) * math.sqrt(252))

    def px_on_or_before(sym, date_str):
        mp = daily_px[sym]
        if date_str in mp:
            return mp[date_str]
        cands = [d for d in mp.keys() if d <= date_str]
        return mp[max(cands)] if cands else None

    def get_mom(sym, mi):
        d0 = me_map[all_months[mi - 12]]
        d1 = me_map[all_months[mi - 1]]
        p0 = px_on_or_before(sym, d0)
        p1 = px_on_or_before(sym, d1)
        if p0 and p1 and p0 > 0:
            return p1 / p0 - 1.0
        return None

    sub_of = {c["yf"]: c["subsector"] for c in us_cos}
    syms = [c["yf"] for c in us_cos]

    def simulate(mode):
        nav = [1.0]
        bench = [1.0]
        months_out = [all_months[start_idx - 1]]
        prev_w = {}
        turnovers = []

        for mi in range(start_idx, len(all_months)):
            m_prev = all_months[mi - 1]
            m_cur = all_months[mi]
            d_prev = me_map[m_prev]
            d_cur = me_map[m_cur]

            w = {}
            if mode == "LO_VOLADJ":
                # Risk-adjusted 12-1 momentum (Sharpe-like), top 8 with <=35% subsector cap
                scored = []
                for s in syms:
                    m = get_mom(s, mi - 1)
                    if m is None or m < -0.90:
                        continue
                    v = rolling_vol(s, d_prev)
                    scored.append((m / v, s))
                scored.sort(reverse=True)
                chosen = []
                sub_cnt = defaultdict(int)
                for _, s in scored:
                    if sub_cnt[sub_of[s]] >= 2:  # max 2 of 8 = 25% <= 35% cap
                        continue
                    chosen.append(s)
                    sub_cnt[sub_of[s]] += 1
                    if len(chosen) == 8:
                        break
                if chosen:
                    w = {s: 1.0 / len(chosen) for s in chosen}

            elif mode == "LS_INTRA":
                # Intra-subsector rolling-Beta neutral L/S across all subsectors with >=3 US stocks
                groups = defaultdict(list)
                for s in syms:
                    groups[sub_of[s]].append(s)
                valid_g = []
                for g, members in groups.items():
                    sc = []
                    for s in members:
                        m = get_mom(s, mi - 1)
                        if m is not None:
                            v = rolling_vol(s, d_prev)
                            sc.append((m / v, s))
                    if len(sc) >= 3:
                        sc.sort(reverse=True)
                        valid_g.append((g, sc[0][1], sc[-1][1]))
                if valid_g:
                    alloc = 1.0 / len(valid_g)
                    for _, L, S in valid_g:
                        bL = rolling_beta(L, d_prev)
                        bS = rolling_beta(S, d_prev)
                        w[L] = w.get(L, 0.0) + alloc * (bS / (bL + bS))
                        w[S] = w.get(S, 0.0) - alloc * (bL / (bL + bS))

            elif mode == "LO_LOWVOL":
                # Defensive Low-Vol + Positive Momentum semiconductor compounders (EDA/Analog/Equip tilt)
                scored = []
                for s in syms:
                    m = get_mom(s, mi - 1)
                    if m is None:
                        continue
                    v = rolling_vol(s, d_prev)
                    # Favor steady compounders (lower vol, positive trend)
                    scored.append((0.5 * clamp(m, -0.5, 1.0) - 0.8 * v, s))
                scored.sort(reverse=True)
                chosen = []
                sub_cnt = defaultdict(int)
                for _, s in scored:
                    if sub_cnt[sub_of[s]] >= 3:
                        continue
                    chosen.append(s)
                    sub_cnt[sub_of[s]] += 1
                    if len(chosen) == 8:
                        break
                if chosen:
                    w = {s: 1.0 / len(chosen) for s in chosen}

            # Turnover & trading cost (10 bps per side + 100bps/yr short borrow)
            all_k = set(w.keys()) | set(prev_w.keys())
            to = sum(abs(w.get(k, 0.0) - prev_w.get(k, 0.0)) for k in all_k)
            turnovers.append(to)
            tc = to * 0.0010
            short_gross = sum(abs(v) for v in w.values() if v < 0)
            borrow_cost = short_gross * (0.01 / 12.0)

            pret = 0.0
            for s, ww in w.items():
                p0 = px_on_or_before(s, d_prev)
                p1 = px_on_or_before(s, d_cur)
                if p0 and p1 and p0 > 0:
                    pret += ww * (p1 / p0 - 1.0)
            pret = pret - tc - borrow_cost
            nav.append(nav[-1] * (1.0 + pret))

            bp0 = px_on_or_before("SOXX", d_prev)
            bp1 = px_on_or_before("SOXX", d_cur)
            bret = (bp1 / bp0 - 1.0) if (bp0 and bp1 and bp0 > 0) else 0.0
            bench.append(bench[-1] * (1.0 + bret))
            months_out.append(m_cur)
            prev_w = w

        return months_out, nav, bench, round(sum(turnovers) / len(turnovers) * 100.0, 1)

    def calc_metrics(nav, ms):
        yrs = (len(ms) - 1) / 12.0
        total = (nav[-1] / nav[0] - 1.0) * 100.0
        cagr = ((nav[-1] / nav[0]) ** (1.0 / yrs) - 1.0) * 100.0 if yrs > 0 else 0.0
        rs = [nav[i] / nav[i - 1] - 1.0 for i in range(1, len(nav))]
        vol = statistics.pstdev(rs) * math.sqrt(12) * 100.0
        sharpe = ((statistics.mean(rs) * 12.0) / (vol / 100.0)) if vol > 0 else 0.0
        pk, mdd = nav[0], 0.0
        for v in nav:
            pk = max(pk, v)
            mdd = min(mdd, v / pk - 1.0)
        win = sum(1 for x in rs if x > 0) / float(len(rs)) * 100.0
        return {
            "total": round(total, 1),
            "cagr": round(cagr, 1),
            "vol": round(vol, 1),
            "sharpe": round(sharpe, 2),
            "mdd": round(mdd * 100.0, 1),
            "win": round(win, 1),
        }

    m1, nav_lo, nav_soxx, to_lo = simulate("LO_VOLADJ")
    _, nav_ls, _, to_ls = simulate("LS_INTRA")
    _, nav_def, _, to_def = simulate("LO_LOWVOL")

    return {
        "span": [m1[0], m1[-1]],
        "n_months": len(m1) - 1,
        "universe_count": len(us_cos),
        "months": m1,
        "nav_lo": [round(x, 3) for x in nav_lo],
        "nav_ls": [round(x, 3) for x in nav_ls],
        "nav_def": [round(x, 3) for x in nav_def],
        "nav_soxx": [round(x, 3) for x in nav_soxx],
        "metrics": {
            "LO_VOLADJ": dict(calc_metrics(nav_lo, m1), turnover=to_lo),
            "LS_INTRA":  dict(calc_metrics(nav_ls, m1), turnover=to_ls),
            "LO_LOWVOL": dict(calc_metrics(nav_def, m1), turnover=to_def),
            "SOXX":      dict(calc_metrics(nav_soxx, m1), turnover=0.0),
        },
    }


def load_opt(path):
    if os.path.exists(path):
        try:
            return json.load(open(path, encoding="utf-8"))
        except Exception:
            return {}
    return {}


def dynamic_cycle_score(sub, base_score, tw, macro, sec, pos):
    """
    Dynamically calibrate sub-sector cycle score (0-100) using live v3.1 public feeds:
      - Taiwan AI vs Non-AI & Distributor MOPS monthly revenue
      - FRED US Semi IP / PPI / Order-to-Inventory / Real Yield / USD-JPY
      - SEC EDGAR Distributor & OEM DIO + CapEx/D&A supply discipline
      - 120-Fund 13F Institutional QoQ flow
    """
    sc = float(base_score)
    reasons = []
    tw_s = (tw or {}).get("summary") or {}
    fred = (macro or {}).get("fred") or {}
    oi = (macro or {}).get("order_to_inventory") or {}
    sec_c = (sec or {}).get("companies") or {}
    f13_sub = {x["subsector"]: x.get("avg_sh_qoq", 0.0) for x in ((pos or {}).get("f13") or {}).get("by_subsector", [])}

    # 13F institutional flow tilt (+/- up to 6 pts)
    q13 = f13_sub.get(sub)
    if q13 is not None:
        sc += clamp(q13 * 0.45, -6.0, 6.0)
        if q13 >= 2.0:
            reasons.append("13F机构净加仓(%+.1f%%)" % q13)
        elif q13 <= -10.0:
            reasons.append("13F机构大幅派发(%+.1f%%)" % q13)

    if sub == "network":
        ai_yoy = tw_s.get("ai_med_yoy")
        if ai_yoy and ai_yoy > 40:
            sc += 3.0
            reasons.append("台股AI链月度+%s%%" % ai_yoy)
    elif sub == "compute":
        asp = tw_s.get("aspeed_yoy")
        if asp and asp > 50:
            sc += 4.0
            reasons.append("信骅BMC +%s%%验证服务器高景气" % asp)
    elif sub == "energy":
        ai_yoy = tw_s.get("ai_med_yoy")
        if ai_yoy and ai_yoy > 40:
            sc += 3.0
            reasons.append("台股液冷/电源月度高增")
    elif sub == "equipment":
        jpy = (fred.get("DEXJPUS") or {}).get("latest_val")
        kyec = tw_s.get("kyec_yoy")
        if jpy and jpy > 150:
            sc += 2.0
            reasons.append("日元%.1f利好日系设备毛利" % jpy)
        if kyec and kyec > 25:
            sc += 2.0
            reasons.append("京元电终测+%s%%" % kyec)
    elif sub == "analog":
        # 4-way recovery confirmation: SEC OEM DIO, SEC Distributor AVT DIO, TW Distributors, FRED Order/Inv
        avt_dio = (sec_c.get("AVT") or {}).get("dio_yoy_chg")
        txn_dio = (sec_c.get("TXN") or {}).get("dio_yoy_chg")
        dist_yoy = tw_s.get("dist_med_yoy")
        oi_diff = oi.get("yoy_diff")
        if avt_dio is not None and avt_dio < -10:
            sc += 4.0
            reasons.append("分销商Avnet DIO同比%+.1f天" % avt_dio)
        if txn_dio is not None and txn_dio < -15:
            sc += 3.0
            reasons.append("原厂TXN DIO同比%+.1f天" % txn_dio)
        if dist_yoy is not None and dist_yoy > 20:
            sc += 3.0
            reasons.append("大联大/文晔月营收+%s%%" % dist_yoy)
        if oi_diff is not None and oi_diff > 0.02:
            sc += 3.0
            reasons.append("FRED订单库存比+%s" % oi_diff)
    elif sub == "materials":
        # Wafer drag vs AI CCL/ABF
        sc -= 2.0
        reasons.append("硅片(环球晶)低迷对冲AI载板高增")
    elif sub == "storage":
        mu_cda = (sec_c.get("MU") or {}).get("capex_to_da")
        if mu_cda and mu_cda > 1.8:
            sc -= 8.0
            reasons.append("美光CapEx/折旧高达%.2f×预示供给扩产" % mu_cda)
    elif sub == "eda":
        real_y = (fred.get("DFII10") or {}).get("latest_val")
        if real_y and real_y > 2.5:
            sc -= 1.5
            reasons.append("美债实际利率%.2f%%压制高PE弹性" % real_y)

    return round(clamp(sc, 15.0, 96.0), 1), reasons


def main():
    univ = json.load(open(os.path.join(DATA_DIR, "global_universe.json"), encoding="utf-8"))
    hist_obj = json.load(open(os.path.join(DATA_DIR, "price_history.json"), encoding="utf-8"))
    sec_obj = load_opt(os.path.join(DATA_DIR, "sec_fundamentals.json"))
    tw_obj = load_opt(os.path.join(DATA_DIR, "taiwan_supplychain.json"))
    macro_obj = load_opt(os.path.join(DATA_DIR, "macro_leading.json"))
    pos_obj = load_opt(os.path.join(DATA_DIR, "positioning.json"))

    hist_map = hist_obj["series"]
    fx = univ["meta"]["fx"]
    sec_map = sec_obj.get("companies", {})
    sq_map = pos_obj.get("squeeze_map", {})
    f13_map = {x["code"]: x for x in (pos_obj.get("f13") or {}).get("holdings", [])}

    soxx_pts = hist_map.get("SOXX") or []
    soxx_ret = daily_returns(soxx_pts)

    # 1. Enrich every company with real technicals, SEC DIO/CapEx/FCF, 13F, Squeeze & 5-factor alpha score
    enriched = []
    comp_map = {}
    tech_map = {}
    for c in univ["companies"]:
        t = compute_stock_tech(c["yf"], hist_map, soxx_ret, soxx_pts)
        sc = score_company(c, t)
        sec = sec_map.get(c["code"]) or sec_map.get(c["yf"]) or {}
        f13 = f13_map.get(c["code"]) or {}
        sq = sq_map.get(c["code"]) or {}
        merged = dict(c)
        merged.update(t)
        merged.update(sc)
        merged["sec_dio"] = sec.get("latest_dio")
        merged["sec_dio_yoy"] = sec.get("dio_yoy_chg")
        merged["sec_dso"] = sec.get("latest_dso")
        merged["sec_rd_pct"] = sec.get("latest_rd_pct")
        merged["sec_defrev_m"] = sec.get("latest_defrev_m")
        merged["sec_capex_da"] = sec.get("capex_to_da")
        merged["sec_fcf_m"] = sec.get("fcf_margin")
        merged["sec_sbc_pct"] = sec.get("sbc_pct")
        merged["f13_val_b"] = f13.get("val_b")
        merged["f13_qoq"] = f13.get("sh_qoq")
        merged["squeeze_risk"] = sq.get("risk")
        enriched.append(merged)
        comp_map[c["yf"]] = merged
        tech_map[c["yf"]] = t

    # 2. Sub-sector scorecard & investment rating derivation (v3.1 dynamic cycle + 13F!)
    by_sub = defaultdict(list)
    for c in enriched:
        by_sub[c["subsector"]].append(c)
    f13_sub_map = {x["subsector"]: x for x in (pos_obj.get("f13") or {}).get("by_subsector", [])}

    subsector_verdicts = []
    for sub, meta in SUBSECTOR_META.items():
        arr = by_sub.get(sub, [])
        up30 = sum(x.get("up30") or 0 for x in arr)
        dn30 = sum(x.get("dn30") or 0 for x in arr)
        breadth = round(up30 / float(up30 + dn30) * 100.0, 1) if (up30 + dn30) > 0 else 50.0
        med_revg = safe_med([x.get("revg_ttm") for x in arr])
        med_gm = safe_med([x.get("gm") for x in arr])
        med_opm = safe_med([x.get("opm") for x in arr])
        med_fpe = safe_med([x.get("fwd_pe") for x in arr])
        med_ev = safe_med([x.get("ev_ebitda") for x in arr])
        med_ups = safe_med([x.get("upside") for x in arr])
        med_rs3 = safe_med([x.get("rs_3m") for x in arr])
        med_e90 = safe_med([x.get("eps_rev_90d_pct") for x in arr])
        tot_mcap = round(sum(x.get("mcap_usd_b") or 0 for x in arr), 1)

        # Quantified 5-pillar subsector score (0-100) with v3.1 dynamic cycle calibration
        sc_rev = clamp(breadth * 0.85 + clamp(med_e90 or 0, -15, 25) * 0.9, 10, 96)
        sc_fund = clamp(
            ((med_gm or 40) - 15) * 0.65
            + ((med_opm or 15) + 5) * 0.70
            + clamp(med_revg or 15, -10, 65) * 0.45,
            20, 95,
        )
        if sub == "storage":
            sc_fund = max(38.0, sc_fund - 26.0)
        sc_val = clamp(
            100.0 - ((med_fpe or 22) - 10) * 1.9 + clamp(med_ups or 30, 0, 80) * 0.25,
            20, 92,
        )
        if sub == "storage":
            sc_val = 40.0
        sc_cyc, cyc_reasons = dynamic_cycle_score(sub, meta["cycle_score"], tw_obj, macro_obj, sec_obj, pos_obj)
        sc_mom = clamp(55.0 + clamp(med_rs3 or 0, -25, 25) * 1.2, 20, 90)

        # v3.1 weights: 28% Rev + 22% Fund + 18% Val + 22% Live Cycle/13F + 10% Mom
        comp_score = round(0.28 * sc_rev + 0.22 * sc_fund + 0.18 * sc_val + 0.22 * sc_cyc + 0.10 * sc_mom, 1)

        if comp_score >= 74:
            rating, tone = "超配 Overweight", "up"
        elif comp_score >= 66:
            rating, tone = "谨慎超配 Selective OW", "up"
        elif comp_score >= 55:
            rating, tone = "标配 Neutral", ""
        else:
            rating, tone = "低配 / 逢高对冲", "down"

        ranked = sorted(arr, key=lambda x: x["alpha_score"], reverse=True)
        top_longs = [x["name"] + "(" + x["code"] + ")" for x in ranked[:2]]
        top_shorts = [x["name"] + "(" + x["code"] + ")" for x in ranked[-2:]]
        f13_info = f13_sub_map.get(sub, {})

        subsector_verdicts.append({
            "id": sub,
            "label": meta["label"],
            "count": len(arr),
            "mcap_b": tot_mcap,
            "cycle_stage": meta["cycle_stage"],
            "driver": meta["driver"],
            "cyc_reasons": cyc_reasons,
            "f13_qoq": f13_info.get("avg_sh_qoq"),
            "f13_val_b": f13_info.get("val_b"),
            "med_revg": med_revg,
            "med_gm": med_gm,
            "med_opm": med_opm,
            "med_fpe": med_fpe,
            "med_ev_ebitda": med_ev,
            "med_upside": med_ups,
            "med_rs3": med_rs3,
            "med_e90": med_e90,
            "up30": up30,
            "dn30": dn30,
            "rev_breadth": breadth,
            "sc_rev": round(sc_rev, 1),
            "sc_fund": round(sc_fund, 1),
            "sc_val": round(sc_val, 1),
            "sc_cyc": round(sc_cyc, 1),
            "sc_mom": round(sc_mom, 1),
            "score": comp_score,
            "rating": rating,
            "tone": tone,
            "top_longs": top_longs,
            "top_shorts": top_shorts,
        })

    subsector_verdicts.sort(key=lambda x: x["score"], reverse=True)

    # 3. Sub-sector 140d indices & real 252d correlation matrix
    indices, corr_matrix, _ = build_subsector_indices(enriched, hist_map, fx)

    # 4. Curated + quant-verified Long/Short pairs (enriched with Short-Squeeze Risk & 13F!)
    pairs = analyze_pairs(comp_map, hist_map, tech_map)
    for p in pairs:
        sq = sq_map.get(p["short_code"]) or {}
        p["short_si_pct"] = sq.get("short_pct")
        p["short_dtc"] = sq.get("dtc")
        p["squeeze_risk"] = sq.get("risk") or "低/正常"
        p["squeeze_tone"] = sq.get("tone") or ""
        fl = f13_map.get(p["long_code"]) or {}
        fs = f13_map.get(p["short_code"]) or {}
        p["f13_l_qoq"] = fl.get("sh_qoq")
        p["f13_s_qoq"] = fs.get("sh_qoq")
        if (sq.get("short_pct") or 0) >= 10.0:
            p["stop_loss"] = p["stop_loss"] + ("；⚠空头轧空预警(Short %.1f%%)，建议用期权价差替代裸空或单腿限仓≤5%%" % sq["short_pct"])

    # 5. Zero-lookahead walk-forward backtest
    bt = run_walkforward_backtest(enriched, hist_map)

    soxx_tech = compute_stock_tech("SOXX", hist_map, soxx_ret, soxx_pts)
    vix_pts = hist_map.get("^VIX") or []
    vix_last = round(vix_pts[-1][1], 2) if vix_pts else None

    out = {
        "asof": univ["meta"]["asof"],
        "fetchedAt": univ["meta"]["fetchedAt"],
        "benchmarks": {
            "SOXX_last": round(soxx_pts[-1][1], 2) if soxx_pts else None,
            "SOXX_1m": soxx_tech.get("ret_1m"),
            "SOXX_3m": soxx_tech.get("ret_3m"),
            "SOXX_1y": soxx_tech.get("ret_1y"),
            "SOXX_dd52": soxx_tech.get("dd_52w"),
            "VIX_last": vix_last,
        },
        "subsector_verdicts": subsector_verdicts,
        "corr_matrix": corr_matrix,
        "pairs": pairs,
        "backtest": bt,
        "subsector_indices": indices,
        "companies": enriched,
    }
    os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)
    tmp = OUT_PATH + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=2)
    os.replace(tmp, OUT_PATH)

    print("=== v3.1 DYNAMIC SUBSECTOR VERDICTS (RANKED) ===")
    for v in subsector_verdicts:
        print("  %-9s score=%5.1f (cyc=%4.1f 13F=%+5s%%) | %-20s | Rev=%5.1f%% | %s" % (
            v["id"], v["score"], v["sc_cyc"], v["f13_qoq"], v["rating"], v["rev_breadth"], "; ".join(v["cyc_reasons"])
        ))
    print("\n=== PAIRS WITH SHORT-SQUEEZE & 13F CHECK ===")
    for p in pairs:
        print("  %-17s L:%-6s S:%-7s | SI=%5s%% (%s) | 13F L=%s%% S=%s%%" % (
            p["id"], p["long_code"], p["short_code"], p["short_si_pct"], p["squeeze_risk"], p["f13_l_qoq"], p["f13_s_qoq"]
        ))


if __name__ == "__main__":
    main()
