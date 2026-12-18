#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Global Semiconductor Universe Live Data Fetcher (v3.0)
Fetches live fundamentals, analyst consensus, EPS revisions, earnings surprises,
and multi-year daily adjusted prices for 104 global semiconductor companies across
8 sub-sectors (EDA/IP, Equipment, Materials, Compute/Foundry, Storage, Analog/Power,
Network/Optical, AI Power/Cooling) + market benchmarks & FX rates via Yahoo Finance.

Compatible with Python 3.6+ and GitHub Actions Python 3.11+.
"""
import datetime
import json
import math
import os
import sys
import time
from concurrent.futures import ThreadPoolExecutor, as_completed

import requests

HERE = os.path.dirname(os.path.abspath(__file__))
DATA_DIR = os.path.normpath(os.path.join(HERE, "..", "data"))
OUT_UNIV = os.path.join(DATA_DIR, "global_universe.json")
OUT_HIST = os.path.join(DATA_DIR, "price_history.json")

UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"

# (subsector, yf_symbol, code_display, mkt, name_cn, seg_cn)
UNIVERSE = [
    # 1. EDA & IP (9)
    ("eda", "SNPS", "SNPS", "US", "新思科技", "EDA龙头/数字芯片+IP"),
    ("eda", "CDNS", "CDNS", "US", "楷登电子", "EDA龙头/模拟+系统仿真"),
    ("eda", "ARM", "ARM", "US", "Arm控股", "CPU架构IP垄断"),
    ("eda", "KEYS", "KEYS", "US", "是德科技", "高速仿真EDA/射频测试"),
    ("eda", "PDFS", "PDFS", "US", "PDF Solutions", "晶圆良率分析软件"),
    ("eda", "CEVA", "CEVA", "US", "CEVA", "端侧AI/无线DSP IP"),
    ("eda", "301269.SZ", "301269", "A", "华大九天", "国产全流程EDA龙头"),
    ("eda", "688206.SS", "688206", "A", "概伦电子", "国产器件建模/SPICE仿真"),
    ("eda", "301095.SZ", "301095", "A", "广立微", "国产良率提升EDA/WAT"),

    # 2. Semiconductor Equipment / WFE (19)
    ("equipment", "ASML", "ASML", "US", "阿斯麦", "EUV/DUV光刻机垄断"),
    ("equipment", "AMAT", "AMAT", "US", "应用材料", "平台型WFE设备龙头"),
    ("equipment", "LRCX", "LRCX", "US", "泛林集团", "刻蚀/沉积/HBM受益"),
    ("equipment", "KLAC", "KLAC", "US", "科磊 KLA", "前道量检测绝对龙头"),
    ("equipment", "TER", "TER", "US", "泰瑞达", "SoC/存储ATE测试设备"),
    ("equipment", "ONTO", "ONTO", "US", "Onto Innovation", "CoWoS先进封装量测"),
    ("equipment", "ACLS", "ACLS", "US", "Axcelis", "离子注入/SiC成熟制程"),
    ("equipment", "ASM.AS", "ASM", "EU", "ASM国际", "ALD原子层沉积/GAA龙头"),
    ("equipment", "BESI.AS", "BESI", "EU", "BE半导体", "混合键合Hybrid Bonding龙头"),
    ("equipment", "8035.T", "8035", "JP", "东京电子", "涂胶显影/刻蚀/沉积龙头"),
    ("equipment", "6857.T", "6857", "JP", "爱德万测试", "AI GPU/HBM测试垄断"),
    ("equipment", "6146.T", "6146", "JP", "迪思科 Disco", "减薄/划片/HBM封装设备"),
    ("equipment", "7735.T", "7735", "JP", "迪恩士 SCREEN", "单片清洗设备全球龙头"),
    ("equipment", "002371.SZ", "002371", "A", "北方华创", "国产平台型WFE龙头"),
    ("equipment", "688012.SS", "688012", "A", "中微公司", "国产刻蚀/MOCVD龙头"),
    ("equipment", "688072.SS", "688072", "A", "拓荆科技", "国产PECVD/薄膜沉积龙头"),
    ("equipment", "688082.SS", "688082", "A", "盛美上海", "国产清洗/电镀设备龙头"),
    ("equipment", "688037.SS", "688037", "A", "芯源微", "国产涂胶显影/临时键合"),
    ("equipment", "0522.HK", "00522", "HK", "ASMPT", "TCB热压键合/固晶封测"),

    # 3. Semiconductor Materials (15)
    ("materials", "ENTG", "ENTG", "US", "英特格 Entegris", "先进制程过滤/特种材料"),
    ("materials", "MKSI", "MKSI", "US", "MKS仪器", "封装化学品/真空光子子系统"),
    ("materials", "LIN", "LIN", "US", "林德 Linde", "全球电子大宗与特种气体"),
    ("materials", "4063.T", "4063", "JP", "信越化学", "300mm硅片+光刻胶全球第一"),
    ("materials", "3436.T", "3436", "JP", "胜高 SUMCO", "300mm大硅片全球第二"),
    ("materials", "4186.T", "4186", "JP", "东京应化", "EUV/ArF光刻胶全球龙头"),
    ("materials", "4062.T", "4062", "JP", "揖斐电 Ibiden", "AI GPU ABF载板核心"),
    ("materials", "4004.T", "4004", "JP", "力森诺科", "先进封装材料/EMC/粘结胶"),
    ("materials", "6488.TWO", "6488", "TW", "环球晶", "全球第三大硅片制造商"),
    ("materials", "688019.SS", "688019", "A", "安集科技", "国产CMP抛光液/功能湿化学品"),
    ("materials", "300054.SZ", "300054", "A", "鼎龙股份", "国产CMP抛光垫/PI/光刻胶"),
    ("materials", "688126.SS", "688126", "A", "沪硅产业", "国产300mm大硅片龙头"),
    ("materials", "002409.SZ", "002409", "A", "雅克科技", "国产前驱体/电子特气龙头"),
    ("materials", "300666.SZ", "300666", "A", "江丰电子", "国产高纯溅射靶材龙头"),
    ("materials", "603650.SS", "603650", "A", "彤程新材", "国产KrF/ArF光刻胶龙头"),

    # 4. Compute, Foundry & OSAT (16)
    ("compute", "NVDA", "NVDA", "US", "英伟达", "AI GPU/CUDA全栈垄断"),
    ("compute", "AVGO", "AVGO", "US", "博通", "AI定制ASIC+以太网交换芯片"),
    ("compute", "TSM", "TSM", "US", "台积电", "先进制程代工+CoWoS垄断"),
    ("compute", "AMD", "AMD", "US", "超威半导体", "AI GPU+服务器CPU第二极"),
    ("compute", "MRVL", "MRVL", "US", "迈威尔科技", "定制ASIC+光互联DSP"),
    ("compute", "INTC", "INTC", "US", "英特尔", "x86 CPU+晶圆代工转型"),
    ("compute", "QCOM", "QCOM", "US", "高通", "移动SoC+端侧AI/车机"),
    ("compute", "AMKR", "AMKR", "US", "安靠 Amkor", "美系OSAT先进封装龙头"),
    ("compute", "2454.TW", "2454", "TW", "联发科", "旗舰手机SoC+云端ASIC"),
    ("compute", "3711.TW", "3711", "TW", "日月光投控", "全球OSAT/CoWoS外溢第一"),
    ("compute", "2317.TW", "2317", "TW", "鸿海", "GB200/Rubin AI服务器代工"),
    ("compute", "688256.SS", "688256", "A", "寒武纪", "国产AI训练/推理芯片"),
    ("compute", "688041.SS", "688041", "A", "海光信息", "国产x86 CPU+DCU加速器"),
    ("compute", "688981.SS", "688981", "A", "中芯国际", "国产先进/成熟制程代工龙头"),
    ("compute", "1347.HK", "01347", "HK", "华虹半导体", "特色工艺/成熟制程代工"),
    ("compute", "600584.SS", "600584", "A", "长电科技", "中国OSAT先进封装龙头"),

    # 5. Memory / Storage (10)
    ("storage", "005930.KS", "005930", "KR", "三星电子", "DRAM/NAND全品类+代工"),
    ("storage", "000660.KS", "000660", "KR", "SK海力士", "HBM全球市占第一/纯存储"),
    ("storage", "MU", "MU", "US", "美光科技", "美系DRAM/HBM/NAND龙头"),
    ("storage", "SNDK", "SNDK", "US", "闪迪", "纯NAND Flash/企业级SSD"),
    ("storage", "WDC", "WDC", "US", "西部数据", "近线HDD大容量存储龙头"),
    ("storage", "STX", "STX", "US", "希捷科技", "HAMR近线HDD核心龙头"),
    ("storage", "688525.SS", "688525", "A", "佰维存储", "国产存储模组+封测一体"),
    ("storage", "603986.SS", "603986", "A", "兆易创新", "NOR Flash/利基DRAM/MCU"),
    ("storage", "301308.SZ", "301308", "A", "江波龙", "国产企业级SSD/存储模组"),
    ("storage", "688008.SS", "688008", "A", "澜起科技", "DDR5内存接口RCD/MRCD垄断"),

    # 6. Analog, MCU & Power Silicon (15)
    ("analog", "TXN", "TXN", "US", "德州仪器", "300mm模拟芯片IDM全球龙头"),
    ("analog", "ADI", "ADI", "US", "亚德诺", "高端工业/通信信号链模拟龙头"),
    ("analog", "NXPI", "NXPI", "US", "恩智浦", "汽车MCU/雷达/模拟龙头"),
    ("analog", "MCHP", "MCHP", "US", "微芯科技", "通用MCU+模拟(高库存周期)"),
    ("analog", "ON", "ON", "US", "安森美", "碳化硅SiC/汽车功率与图像"),
    ("analog", "STM", "STM", "US", "意法半导体", "欧洲汽车SiC/工业MCU"),
    ("analog", "IFX.DE", "IFX", "EU", "英飞凌", "全球功率半导体/汽车MCU第一"),
    ("analog", "6723.T", "6723", "JP", "瑞萨电子", "车规MCU/模拟与电源管理"),
    ("analog", "300661.SZ", "300661", "A", "圣邦股份", "国产信号链+电源管理模拟龙头"),
    ("analog", "688052.SS", "688052", "A", "纳芯微", "国产车规隔离/传感器模拟"),
    ("analog", "688536.SS", "688536", "A", "思瑞浦", "国产信号链+车规模拟芯片"),
    ("analog", "603501.SS", "603501", "A", "韦尔股份", "车载/高端CIS图像传感器+模拟"),
    ("analog", "600460.SS", "600460", "A", "士兰微", "国产功率IDM/IGBT/SiC"),
    ("analog", "603290.SS", "603290", "A", "斯达半导", "国产车规IGBT/SiC模块"),
    ("analog", "688187.SS", "688187", "A", "时代电气", "轨交/电网/车规高压IGBT"),

    # 7. Network & Optical Interconnect (12)
    ("network", "ANET", "ANET", "US", "Arista网络", "AI后端以太网交换机绝对龙头"),
    ("network", "CSCO", "CSCO", "US", "思科", "企业网/硅光交换机+AI集群"),
    ("network", "CRDO", "CRDO", "US", "Credo", "AEC有源铜缆/高速SerDes龙头"),
    ("network", "ALAB", "ALAB", "US", "Astera Labs", "PCIe/CXL Retimer+交换芯片"),
    ("network", "LITE", "LITE", "US", "Lumentum", "EML/CW激光器光芯片龙头"),
    ("network", "COHR", "COHR", "US", "Coherent", "800G/1.6T光模块+激光器"),
    ("network", "FN", "FN", "US", "Fabrinet", "800G/1.6T光模块精密代工龙头"),
    ("network", "300308.SZ", "300308", "A", "中际旭创", "全球800G/1.6T光模块第一"),
    ("network", "300502.SZ", "300502", "A", "新易盛", "高毛利800G/1.6T光模块龙头"),
    ("network", "300394.SZ", "300394", "A", "天孚通信", "光引擎/无源光器件龙头"),
    ("network", "603083.SS", "603083", "A", "剑桥科技", "高速光模块/数通设备"),
    ("network", "002281.SZ", "002281", "A", "光迅科技", "国产光芯片+数通/电信光模块"),

    # 8. AI Power Delivery & Liquid Cooling (8)
    ("energy", "MPWR", "MPWR", "US", "Monolithic Power", "AI GPU主板供电芯片PMIC龙头"),
    ("energy", "VRT", "VRT", "US", "Vertiv", "AI数据中心液冷/UPS全球龙头"),
    ("energy", "ETN", "ETN", "US", "伊顿 Eaton", "数据中心配电/高压变压器龙头"),
    ("energy", "NVTS", "NVTS", "US", "Navitas", "GaN/SiC AI数据中心电源芯片"),
    ("energy", "2308.TW", "2308", "TW", "台达电", "AI服务器电源+液冷全球第一"),
    ("energy", "002851.SZ", "002851", "A", "麦格米特", "英伟达供应链AI服务器电源"),
    ("energy", "002837.SZ", "002837", "A", "英维克", "国产数据中心液冷温控龙头"),
    ("energy", "3898.HK", "03898", "HK", "时代电气(H)", "高压功率半导体港股折价标的"),
]

BENCHMARKS = ["SOXX", "SMH", "^SOX", "^VIX", "SPY"]
FX_SYMS = {
    "CNY": "CNY=X",
    "JPY": "JPY=X",
    "HKD": "HKD=X",
    "TWD": "TWD=X",
    "KRW": "KRW=X",
    "EUR": "EUR=X",
}


def raw(obj, key, default=None):
    if not isinstance(obj, dict):
        return default
    v = obj.get(key)
    if isinstance(v, dict):
        return v.get("raw", default)
    return v if v is not None else default


def make_session():
    s = requests.Session()
    s.headers.update({"User-Agent": UA})
    try:
        s.get("https://fc.yahoo.com", timeout=10)
        r = s.get("https://query2.finance.yahoo.com/v1/test/getcrumb", timeout=10)
        crumb = r.text.strip() if r.status_code == 200 else None
    except Exception:
        crumb = None
    return s, crumb


def fetch_fx(sess):
    fx = {"USD": 1.0, "CNY": 7.20, "JPY": 152.0, "HKD": 7.78, "TWD": 32.0, "KRW": 1380.0, "EUR": 0.92}
    for ccy, sym in FX_SYMS.items():
        try:
            r = sess.get(
                "https://query1.finance.yahoo.com/v8/finance/chart/%s?range=5d&interval=1d" % requests.utils.quote(sym),
                timeout=10,
            )
            if r.status_code == 200:
                meta = (r.json().get("chart", {}).get("result") or [{}])[0].get("meta", {})
                p = meta.get("regularMarketPrice")
                if p and p > 0:
                    fx[ccy] = round(float(p), 4)
        except Exception:
            pass
    return fx


def fetch_summary(sess, crumb, item):
    sub, sym, code, mkt, name, seg = item
    mods = "price,summaryDetail,financialData,defaultKeyStatistics,earningsTrend,earningsHistory,calendarEvents"
    url = "https://query2.finance.yahoo.com/v10/finance/quoteSummary/%s?modules=%s" % (
        requests.utils.quote(sym), mods
    )
    if crumb:
        url += "&crumb=" + requests.utils.quote(crumb)

    data = None
    for attempt in range(3):
        try:
            r = sess.get(url, timeout=14)
            if r.status_code == 200:
                res = (r.json().get("quoteSummary", {}).get("result") or [None])[0]
                if res:
                    data = res
                    break
        except Exception:
            pass
        time.sleep(0.5 * (attempt + 1))

    if not data:
        return sym, None

    pr = data.get("price") or {}
    sd = data.get("summaryDetail") or {}
    fd = data.get("financialData") or {}
    ks = data.get("defaultKeyStatistics") or {}
    et = (data.get("earningsTrend") or {}).get("trend") or []
    eh = (data.get("earningsHistory") or {}).get("history") or []
    ce = (data.get("calendarEvents") or {}).get("earnings") or {}

    ccy = pr.get("currency") or fd.get("financialCurrency") or "USD"
    fin_ccy = fd.get("financialCurrency") or ccy
    px = raw(pr, "regularMarketPrice") or raw(fd, "currentPrice")
    chg_pct = raw(pr, "regularMarketChangePercent")
    if chg_pct is not None:
        chg_pct = round(chg_pct * 100.0, 2)
    mcap = raw(pr, "marketCap") or raw(sd, "marketCap")
    ev = raw(ks, "enterpriseValue")
    rev_ttm = raw(fd, "totalRevenue")
    fcf = raw(fd, "freeCashflow")
    ocf = raw(fd, "operatingCashflow")
    cash = raw(fd, "totalCash")
    debt = raw(fd, "totalDebt")

    gm = raw(fd, "grossMargins")
    opm = raw(fd, "operatingMargins")
    pm = raw(fd, "profitMargins")
    roe = raw(fd, "returnOnEquity")
    roa = raw(fd, "returnOnAssets")
    revg_ttm = raw(fd, "revenueGrowth")
    earng_ttm = raw(fd, "earningsGrowth")

    # Parse earningsTrend for 0y and +1y
    t0y, t1y, t0q = {}, {}, {}
    for x in et:
        p = x.get("period")
        if p == "0y":
            t0y = x
        elif p == "+1y":
            t1y = x
        elif p == "0q":
            t0q = x

    rev_0y = raw((t0y.get("revenueEstimate") or {}), "avg")
    rev_1y = raw((t1y.get("revenueEstimate") or {}), "avg")
    revg_0y = raw((t0y.get("revenueEstimate") or {}), "growth")
    revg_1y = raw((t1y.get("revenueEstimate") or {}), "growth")
    eps_0y = raw((t0y.get("earningsEstimate") or {}), "avg")
    eps_1y = raw((t1y.get("earningsEstimate") or {}), "avg")
    epsg_0y = raw((t0y.get("earningsEstimate") or {}), "growth")
    epsg_1y = raw((t1y.get("earningsEstimate") or {}), "growth")

    # EPS revisions (combine 0y + 1y for robustness)
    up30 = (raw(t0y.get("epsRevisions") or {}, "upLast30days") or 0) + (raw(t1y.get("epsRevisions") or {}, "upLast30days") or 0)
    dn30 = (raw(t0y.get("epsRevisions") or {}, "downLast30days") or 0) + (raw(t1y.get("epsRevisions") or {}, "downLast30days") or 0)
    up7 = (raw(t0y.get("epsRevisions") or {}, "upLast7days") or 0) + (raw(t1y.get("epsRevisions") or {}, "upLast7days") or 0)

    # 90d EPS trend change % for +1y (or 0y fallback)
    et_src = t1y.get("epsTrend") or t0y.get("epsTrend") or {}
    eps_cur = raw(et_src, "current")
    eps_30d = raw(et_src, "30daysAgo")
    eps_90d = raw(et_src, "90daysAgo")
    eps_rev_30d_pct = round((eps_cur / eps_30d - 1.0) * 100.0, 2) if (eps_cur and eps_30d and eps_30d > 0) else None
    eps_rev_90d_pct = round((eps_cur / eps_90d - 1.0) * 100.0, 2) if (eps_cur and eps_90d and eps_90d > 0) else None

    # Earnings surprise history (past 4 quarters)
    surprises = []
    for h in eh:
        sp = raw(h, "surprisePercent")
        if sp is not None:
            surprises.append(round(sp * 100.0, 1))
    avg_surprise = round(sum(surprises) / len(surprises), 1) if surprises else None
    beat_cnt = sum(1 for x in surprises if x > 0) if surprises else None

    # Cross-check Forward PE carefully (fix split anomalies in Yahoo's raw forwardPE!)
    fwd_pe_raw = raw(sd, "forwardPE") or raw(ks, "forwardPE")
    trail_pe = raw(sd, "trailingPE") or raw(ks, "trailingPE")
    fwd_eps_ks = raw(ks, "forwardEps")
    fwd_pe = fwd_pe_raw
    # Sanity check against px / eps_1y when currencies match
    if px and eps_1y and eps_1y > 0 and ccy == fin_ccy:
        calc_pe = px / eps_1y
        if fwd_pe is None or fwd_pe <= 0 or (abs(fwd_pe / calc_pe - 1.0) > 0.35 and 3.0 < calc_pe < 250.0):
            fwd_pe = calc_pe
    elif px and eps_0y and eps_0y > 0 and ccy == fin_ccy and (fwd_pe is None or fwd_pe <= 0):
        fwd_pe = px / eps_0y
    if fwd_pe is not None and (fwd_pe <= 0 or fwd_pe > 500):
        fwd_pe = None
    if trail_pe is not None and (trail_pe <= 0 or trail_pe > 500):
        trail_pe = None

    tgt_mean = raw(fd, "targetMeanPrice")
    tgt_high = raw(fd, "targetHighPrice")
    tgt_low = raw(fd, "targetLowPrice")
    n_analysts = raw(fd, "numberOfAnalystOpinions")
    rec_mean = raw(fd, "recommendationMean")
    rec_key = fd.get("recommendationKey")
    upside = round((tgt_mean / px - 1.0) * 100.0, 1) if (tgt_mean and px and px > 0) else None

    pb = raw(ks, "priceToBook")
    ps = raw(sd, "priceToSalesTrailing12Months")
    ev_ebitda = raw(ks, "enterpriseToEbitda")
    ev_rev = raw(ks, "enterpriseToRevenue")
    beta_yf = raw(sd, "beta") or raw(ks, "beta")
    short_pct = raw(ks, "shortPercentOfFloat")
    short_ratio = raw(ks, "shortRatio")
    div_yield = raw(sd, "dividendYield")
    w52_high = raw(sd, "fiftyTwoWeekHigh")
    w52_low = raw(sd, "fiftyTwoWeekLow")
    earn_dates = ce.get("earningsDate") or []
    next_earn = earn_dates[0].get("fmt") if earn_dates else None

    rec = {
        "subsector": sub,
        "yf": sym,
        "code": code,
        "mkt": mkt,
        "name": name,
        "seg": seg,
        "ccy": ccy,
        "fin_ccy": fin_ccy,
        "price": round(px, 2) if px is not None else None,
        "chg1d": chg_pct,
        "mcap_local": mcap,
        "ev_local": ev,
        "rev_ttm_local": rev_ttm,
        "rev_0y_local": rev_0y,
        "rev_1y_local": rev_1y,
        "fcf_local": fcf,
        "ocf_local": ocf,
        "cash_local": cash,
        "debt_local": debt,
        "gm": round(gm * 100.0, 1) if gm is not None else None,
        "opm": round(opm * 100.0, 1) if opm is not None else None,
        "pm": round(pm * 100.0, 1) if pm is not None else None,
        "roe": round(roe * 100.0, 1) if roe is not None else None,
        "roa": round(roa * 100.0, 1) if roa is not None else None,
        "revg_ttm": round(revg_ttm * 100.0, 1) if revg_ttm is not None else None,
        "revg_0y": round(revg_0y * 100.0, 1) if revg_0y is not None else None,
        "revg_1y": round(revg_1y * 100.0, 1) if revg_1y is not None else None,
        "eps_0y": round(eps_0y, 2) if eps_0y is not None else None,
        "eps_1y": round(eps_1y, 2) if eps_1y is not None else None,
        "epsg_0y": round(epsg_0y * 100.0, 1) if epsg_0y is not None else None,
        "epsg_1y": round(epsg_1y * 100.0, 1) if epsg_1y is not None else None,
        "fwd_pe": round(fwd_pe, 1) if fwd_pe is not None else None,
        "trail_pe": round(trail_pe, 1) if trail_pe is not None else None,
        "pb": round(pb, 2) if (pb is not None and 0 < pb < 300) else None,
        "ps": round(ps, 2) if (ps is not None and 0 < ps < 200) else None,
        "ev_ebitda": round(ev_ebitda, 1) if (ev_ebitda is not None and 0 < ev_ebitda < 200) else None,
        "ev_rev": round(ev_rev, 2) if (ev_rev is not None and 0 < ev_rev < 150) else None,
        "fcf_margin": round(fcf / rev_ttm * 100.0, 1) if (fcf is not None and rev_ttm and rev_ttm > 0) else None,
        "target_mean": round(tgt_mean, 2) if tgt_mean is not None else None,
        "target_high": round(tgt_high, 2) if tgt_high is not None else None,
        "target_low": round(tgt_low, 2) if tgt_low is not None else None,
        "upside": upside,
        "n_analysts": int(n_analysts) if n_analysts is not None else 0,
        "rec_mean": round(rec_mean, 2) if rec_mean is not None else None,
        "rec_key": rec_key,
        "up30": int(up30),
        "dn30": int(dn30),
        "up7": int(up7),
        "eps_rev_30d_pct": eps_rev_30d_pct,
        "eps_rev_90d_pct": eps_rev_90d_pct,
        "surprises": surprises,
        "avg_surprise": avg_surprise,
        "beat_cnt": beat_cnt,
        "beat_total": len(surprises),
        "beta_yf": round(beta_yf, 2) if beta_yf is not None else None,
        "short_pct": round(short_pct * 100.0, 2) if short_pct is not None else None,
        "short_ratio": round(short_ratio, 1) if short_ratio is not None else None,
        "div_yield": round(div_yield * 100.0, 2) if div_yield is not None else None,
        "w52_high": round(w52_high, 2) if w52_high is not None else None,
        "w52_low": round(w52_low, 2) if w52_low is not None else None,
        "next_earn": next_earn,
    }
    return sym, rec


def fetch_chart(sess, sym, rng="5y"):
    url = "https://query1.finance.yahoo.com/v8/finance/chart/%s?range=%s&interval=1d&events=div,splits" % (
        requests.utils.quote(sym), rng
    )
    for attempt in range(3):
        try:
            r = sess.get(url, timeout=14)
            if r.status_code == 200:
                res = (r.json().get("chart", {}).get("result") or [None])[0]
                if not res:
                    return sym, None
                ts = res.get("timestamp") or []
                q = (res.get("indicators", {}).get("quote") or [{}])[0]
                adj = (res.get("indicators", {}).get("adjclose") or [{}])[0].get("adjclose")
                closes = adj if (adj and len(adj) == len(ts)) else q.get("close") or []
                raw_closes = q.get("close") or closes
                vols = q.get("volume") or [0] * len(ts)
                pts = []
                for t, ac, rc, v in zip(ts, closes, raw_closes, vols):
                    if ac is None or ac <= 0:
                        continue
                    d = datetime.datetime.utcfromtimestamp(t).strftime("%Y-%m-%d")
                    rc_val = rc if (rc and rc > 0) else ac
                    amt_local = (v or 0) * rc_val
                    pts.append((d, round(float(ac), 4), round(float(amt_local), 0)))
                return sym, pts
        except Exception:
            pass
        time.sleep(0.4 * (attempt + 1))
    return sym, None


def main():
    t0 = time.time()
    sess, crumb = make_session()
    print("Crumb:", "OK" if crumb else "NONE")
    fx = fetch_fx(sess)
    print("FX rates (per 1 USD):", fx)

    # 1. Fetch fundamentals concurrently
    records = {}
    failed_sum = []
    with ThreadPoolExecutor(max_workers=10) as ex:
        futs = [ex.submit(fetch_summary, sess, crumb, item) for item in UNIVERSE]
        for f in as_completed(futs):
            sym, rec = f.result()
            if rec:
                # Convert key currency metrics to USD billions ($B)
                rate = fx.get(rec["ccy"], 1.0)
                fin_rate = fx.get(rec["fin_ccy"], rate)
                rec["mcap_usd_b"] = round(rec["mcap_local"] / rate / 1e9, 2) if rec["mcap_local"] else None
                rec["ev_usd_b"] = round(rec["ev_local"] / rate / 1e9, 2) if rec["ev_local"] else None
                rec["rev_ttm_usd_b"] = round(rec["rev_ttm_local"] / fin_rate / 1e9, 2) if rec["rev_ttm_local"] else None
                rec["rev_0y_usd_b"] = round(rec["rev_0y_local"] / fin_rate / 1e9, 2) if rec["rev_0y_local"] else None
                rec["rev_1y_usd_b"] = round(rec["rev_1y_local"] / fin_rate / 1e9, 2) if rec["rev_1y_local"] else None
                rec["fcf_usd_b"] = round(rec["fcf_local"] / fin_rate / 1e9, 2) if rec["fcf_local"] is not None else None
                if rec["fcf_usd_b"] is not None and rec["mcap_usd_b"] and rec["mcap_usd_b"] > 0:
                    rec["fcf_yield"] = round(rec["fcf_usd_b"] / rec["mcap_usd_b"] * 100.0, 2)
                else:
                    rec["fcf_yield"] = None
                records[sym] = rec
            else:
                failed_sum.append(sym)
    print("Summaries fetched: %d / %d (failed: %s)" % (len(records), len(UNIVERSE), failed_sum))

    # 2. Fetch 5-year daily adjusted price history for all symbols + benchmarks
    all_syms = [x[1] for x in UNIVERSE] + BENCHMARKS
    hist = {}
    failed_ch = []
    with ThreadPoolExecutor(max_workers=12) as ex:
        futs = [ex.submit(fetch_chart, sess, s, "5y") for s in all_syms]
        for f in as_completed(futs):
            sym, pts = f.result()
            if pts and len(pts) > 20:
                hist[sym] = pts
            else:
                failed_ch.append(sym)
    print("Price charts fetched: %d / %d (failed: %s)" % (len(hist), len(all_syms), failed_ch))

    # Preserve canonical order
    ordered = [records[item[1]] for item in UNIVERSE if item[1] in records]
    now_str = datetime.datetime.now().strftime("%Y-%m-%d %H:%M")
    asof_str = datetime.datetime.now().strftime("%Y-%m-%d")

    out_univ = {
        "meta": {
            "asof": asof_str,
            "fetchedAt": now_str,
            "count": len(ordered),
            "fx": fx,
            "source": "Yahoo Finance v10 quoteSummary + v8 chart (Live)",
        },
        "benchmarks": {
            b: {
                "last_date": hist[b][-1][0],
                "last_close": hist[b][-1][1],
                "points": len(hist[b]),
            }
            for b in BENCHMARKS if b in hist
        },
        "companies": ordered,
    }

    if len(ordered) < int(len(UNIVERSE) * 0.70) or len(hist) < int(len(all_syms) * 0.70):
        print("WARN: Partial Yahoo fetch (summaries=%d/%d, charts=%d/%d); keeping previous good snapshot." % (
            len(ordered), len(UNIVERSE), len(hist), len(all_syms)
        ))
        sys.exit(2)

    tmp_u = OUT_UNIV + ".tmp"
    with open(tmp_u, "w", encoding="utf-8") as f:
        json.dump(out_univ, f, ensure_ascii=False, indent=2)
    os.replace(tmp_u, OUT_UNIV)

    tmp_h = OUT_HIST + ".tmp"
    with open(tmp_h, "w", encoding="utf-8") as f:
        json.dump({"asof": asof_str, "fx": fx, "series": hist}, f, ensure_ascii=False)
    os.replace(tmp_h, OUT_HIST)

    print("Saved %s and %s in %.1fs" % (OUT_UNIV, OUT_HIST, time.time() - t0))


if __name__ == "__main__":
    main()
