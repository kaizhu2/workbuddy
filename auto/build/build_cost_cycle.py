# -*- coding: utf-8 -*-
"""汽车行业成本、利润率与单车经济性模块生成脚本。

数据源：
  1. 新浪财经期货日线 API（广期所碳酸锂 LC0 / 沪铝 AL0 / 沪铜 CU0），离线回退 metals/data/futures_hist.json
  2. 国家统计局 & 乘联分会：中国汽车制造业年度与 2026 月度销售利润率（含下游工业均线对比）
  3. InfoLink / 高工锂电 / 上海钢联公开均价：方形磷酸铁锂 / 三元动力电芯价格（元/Wh）
  4. 本站 equities_data.js + sales_data.js + brand_data.js：自动计算主流车企单车经济性（单车收入/毛利/研发/净利）与财务安全垫（净现金/OCF/FCF/负债率/应付天数）

输出：auto/data/cost_cycle_data.js (window.COST_CYCLE_DATA)
"""
import os, re, json, time, subprocess

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, "..", "data")
ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
OUT = os.path.join(DATA, "cost_cycle_data.js")
os.makedirs(DATA, exist_ok=True)


def load_js(name, var):
    p = os.path.join(DATA, name)
    if not os.path.exists(p):
        return None
    s = open(p, encoding="utf-8").read()
    m = re.search(r"window\." + var + r"\s*=\s*(\{.*\})\s*;", s, re.S)
    if not m:
        return None
    return json.loads(m.group(1))


def fetch_sina_fut(sym):
    """拉取新浪财经国内期货主力连续日线（返回 [{d, c}, ...]）。"""
    url = ("https://stock2.finance.sina.com.cn/futures/api/jsonp.php/"
           "var%20_x=/InnerFuturesNewService.getDailyKLine?symbol=" + sym)
    try:
        p = subprocess.run(
            ["curl", "-sL", "-m", "15", "-H", "Referer: https://finance.sina.com.cn",
             "-A", "Mozilla/5.0", url],
            stdout=subprocess.PIPE, stderr=subprocess.PIPE
        )
        txt = p.stdout.decode("utf-8", "ignore")
        m = re.search(r"\((\[.*\])\)", txt, re.S)
        if not m:
            return []
        arr = json.loads(m.group(1))
        out = []
        for r in arr:
            d = r.get("d")
            c = r.get("c")
            if d and c is not None:
                try:
                    out.append({"d": d, "c": round(float(c), 1)})
                except Exception:
                    pass
        # 保留 2024-01-01 起（或近 400 个交易日）
        out = [x for x in out if x["d"] >= "2024-01-01"]
        return out[-420:]
    except Exception:
        return []


def load_metals_fallback():
    fp = os.path.join(ROOT, "metals", "data", "futures_hist.json")
    if not os.path.exists(fp):
        return {}
    try:
        d = json.load(open(fp, encoding="utf-8"))
        out = {}
        for k in ("LC0", "AL0", "CU0"):
            bars = ((d.get("series") or {}).get(k) or {}).get("bars") or []
            out[k] = [{"d": b["d"], "c": round(float(b["c"]), 1)} for b in bars if b.get("d") and b.get("c") is not None]
        return out
    except Exception:
        return {}


def get_commodities():
    fb = load_metals_fallback()
    meta_map = {
        "LC0": {"name": "碳酸锂主力 (LC0)", "unit": "元/吨", "bom_bev60_t": 0.0372, "bom_phev20_t": 0.0124},
        "AL0": {"name": "沪铝主力 (AL0)",   "unit": "元/吨", "bom_bev60_t": 0.18,   "bom_phev20_t": 0.14},
        "CU0": {"name": "沪铜主力 (CU0)",   "unit": "元/吨", "bom_bev60_t": 0.08,   "bom_phev20_t": 0.055},
    }
    series = {}
    for sym, info in meta_map.items():
        bars = fetch_sina_fut(sym)
        if len(bars) < 60:
            bars = fb.get(sym, [])
        if not bars:
            continue
        cur = bars[-1]["c"]
        p60 = bars[-60]["c"] if len(bars) >= 60 else bars[0]["c"]
        p_ytd = next((b["c"] for b in bars if b["d"] >= "2026-01-01"), bars[0]["c"])
        low = min(b["c"] for b in bars)
        high = max(b["c"] for b in bars)
        series[sym] = {
            "name": info["name"],
            "unit": info["unit"],
            "last_date": bars[-1]["d"],
            "last": cur,
            "chg_60d": round((cur / p60 - 1) * 100, 1) if p60 else None,
            "chg_ytd": round((cur / p_ytd - 1) * 100, 1) if p_ytd else None,
            "low": low,
            "high": high,
            "bom_bev60_t": info["bom_bev60_t"],
            "bom_phev20_t": info["bom_phev20_t"],
            # 采样：每2天留1点+末点，控制文件体积
            "bars": [bars[i] for i in range(0, len(bars), 2)] + ([bars[-1]] if len(bars) % 2 == 0 else []),
        }
    return series


# 国家统计局 & 乘联分会：中国汽车制造业利润率周期（年度 + 2026 累计/单月）
INDUSTRY_MARGIN_ANNUAL = [
    {"period": "2019",     "auto_m": 6.3, "ind_m": 5.9, "rev_t": 8.09,  "profit_b": 5087, "note": "国五切国六去库尾声"},
    {"period": "2020",     "auto_m": 6.2, "ind_m": 6.1, "rev_t": 8.16,  "profit_b": 5094, "note": "疫情后需求反弹、缺芯初期"},
    {"period": "2021",     "auto_m": 6.1, "ind_m": 6.8, "rev_t": 8.67,  "profit_b": 5306, "note": "缺芯导致终端低折扣高毛利"},
    {"period": "2022",     "auto_m": 5.7, "ind_m": 6.1, "rev_t": 9.29,  "profit_b": 5320, "note": "碳酸锂飙升至60万/吨挤压利润"},
    {"period": "2023",     "auto_m": 5.0, "ind_m": 5.8, "rev_t": 10.10, "profit_b": 5086, "note": "特斯拉+比亚迪降价开启价格战"},
    {"period": "2024",     "auto_m": 4.3, "ind_m": 5.4, "rev_t": 10.65, "profit_b": 4623, "note": "价格战白热化，碳酸锂回落对冲部分压力"},
    {"period": "2025",     "auto_m": 4.1, "ind_m": 5.5, "rev_t": 11.18, "profit_b": 4580, "note": "营收破11万亿但增收不增利，60天账期启动"},
    {"period": "2026H1",   "auto_m": 3.8, "ind_m": 5.4, "rev_t": 5.14,  "profit_b": 1954, "note": "购置税减半+碳酸锂反弹，利润同比-20%"},
    {"period": "2026前10月", "auto_m": 3.2, "ind_m": 5.3, "rev_t": 8.96,  "profit_b": 2867, "note": "利润同比-26%，10月单月利润率仅1.9%历史极低"}
]

# 方形动力电芯均价趋势（InfoLink / GGII / 上海钢联公开季度均价，元/Wh）
BATTERY_CELL_PRICES = [
    {"q": "2023Q1", "lfp": 0.82, "ncm": 0.92, "lfp_share": 67.4},
    {"q": "2023Q2", "lfp": 0.66, "ncm": 0.78, "lfp_share": 68.5},
    {"q": "2023Q3", "lfp": 0.54, "ncm": 0.65, "lfp_share": 66.8},
    {"q": "2023Q4", "lfp": 0.44, "ncm": 0.52, "lfp_share": 67.3},
    {"q": "2024Q1", "lfp": 0.38, "ncm": 0.47, "lfp_share": 64.0},
    {"q": "2024Q2", "lfp": 0.36, "ncm": 0.45, "lfp_share": 70.1},
    {"q": "2024Q3", "lfp": 0.34, "ncm": 0.43, "lfp_share": 75.2},
    {"q": "2024Q4", "lfp": 0.32, "ncm": 0.42, "lfp_share": 78.9},
    {"q": "2025Q1", "lfp": 0.31, "ncm": 0.41, "lfp_share": 80.5},
    {"q": "2025Q2", "lfp": 0.30, "ncm": 0.40, "lfp_share": 81.4},
    {"q": "2025Q3", "lfp": 0.31, "ncm": 0.41, "lfp_share": 81.8},
    {"q": "2025Q4", "lfp": 0.33, "ncm": 0.43, "lfp_share": 82.0},
    {"q": "2026Q1", "lfp": 0.35, "ncm": 0.45, "lfp_share": 81.5},
    {"q": "2026Q2", "lfp": 0.37, "ncm": 0.47, "lfp_share": 81.2},
    {"q": "2026Q3", "lfp": 0.36, "ncm": 0.46, "lfp_share": 82.1},
    {"q": "2026Q4", "lfp": 0.35, "ncm": 0.45, "lfp_share": 82.5}
]


def build_unit_economics():
    """结合 equities_data.js + sales_data.js + brand_data.js 计算主流乘用车企单车经济性与财务安全垫。"""
    eq = load_js("equities_data.js", "EQUITIES_DATA") or {}
    sd = load_js("sales_data.js", "SALES_DATA") or {}
    bd = load_js("brand_data.js", "BRAND_DATA") or {}

    val26 = {r["code"]: r for r in (eq.get("valuation") or {}).get("2026", [])}
    health = eq.get("health") or {}
    quarters = eq.get("quarters") or {}
    s_years = (sd.get("meta") or {}).get("years") or []
    y25_idx = s_years.index("2025") if "2025" in s_years else None
    y26_idx = s_years.index("2026E") if "2026E" in s_years else None

    sales_by_code = {}
    for r in sd.get("rows", []):
        sales_by_code[r["code"]] = r
        for al in r.get("aliases") or []:
            sales_by_code[al] = r

    # 品牌月度近12月滚动销量（万辆，用于估算最新TTM销量）
    brand_ttm = {}
    for b in bd.get("brands", []):
        ms = [v for v in (b.get("monthly") or []) if v is not None]
        if len(ms) >= 12:
            # 过滤偶发0值异常（如BYD 2025-12）
            nz = [v for v in ms[-12:] if v > 0]
            if len(nz) >= 10:
                brand_ttm[b["name"]] = round(sum(nz) / len(nz) * 12 / 10000.0, 2)

    # 核心乘用车企去重清单（优先主上市主体，避免A+H重复计入单车经济性图）
    TARGETS = [
        ("002594.SZ", "比亚迪",    "比亚迪",    "垂直整合龙头（电池+整车）", "自主龙头"),
        ("00175",     "吉利汽车",  "吉利汽车",  "多品牌均衡（银河+极氪+领克）", "自主龙头"),
        ("601633.SH", "长城汽车",  "长城汽车",  "高单价硬派越野+俄巴本地出海", "自主龙头"),
        ("600104.SH", "上汽集团",  "上汽集团",  "合资承压+MG出海大盘", "传统国企"),
        ("000625.SZ", "长安汽车",  "长安汽车",  "深蓝/阿维塔+华为引望协同", "传统国企"),
        ("601238.SH", "广汽集团",  "广汽集团",  "合资失血+埃安转型承压", "传统国企"),
        ("601127.SH", "赛力斯",    "问界",      "华为鸿蒙智行高端增程标杆", "智驾高端"),
        ("02015",     "理想汽车-W", "理想汽车", "增程家庭旗舰+极厚现金垫", "新势力"),
        ("09868",     "小鹏汽车-W", "小鹏汽车", "端到端智驾+MONA放量减亏", "新势力"),
        ("09866",     "蔚来-SW",   "蔚来",      "换电高端+乐道多品牌冲量", "新势力"),
        ("09863",     "零跑汽车",  "零跑汽车",  "极致品价比+Stellantis轻资产出海", "新势力"),
        ("XIAOMI-AUTO", "小米汽车", "小米汽车", "生态流量爆款+25万级高ASP（现金/现金流为母公司1810.HK口径）", "新势力"),
        ("600733.SH", "北汽蓝谷",  "北汽蓝谷",  "极狐+华为享界双线突围", "智驾高端"),
    ]

    # 补充2026年TTM销量（若brand_data缺失则用sales_data 2025/2026E）
    BRAND_MAP_ALIAS = {
        "比亚迪": "比亚迪", "问界": "问界", "理想汽车": "理想", "小鹏汽车": "小鹏",
        "蔚来": "蔚来", "零跑汽车": "零跑", "小米汽车": "小米",
    }

    rows = []
    for code, name, bkey, desc, grp in TARGETS:
        vr = val26.get(code, {})
        hl = health.get(code, {})
        qs = [r for r in quarters.get(code, []) if not r.get("f")]
        half = bool(qs) and any(r.get("hy") for r in qs[-2:])
        nq = 2 if half else 4

        def ttm_sum(k):
            arr = [r.get(k) for r in qs if r.get(k) is not None][-nq:]
            return round(sum(arr), 2) if len(arr) == nq else None

        rev = vr.get("rev") or ttm_sum("rev")
        gp = ttm_sum("gp")
        rd = ttm_sum("rd")
        np_ttm = ttm_sum("np")
        if np_ttm is None:
            np_ttm = vr.get("np")
        gm = round(gp / rev * 100, 1) if (rev and gp is not None and rev > 0) else None
        if gm is None and qs:
            gms = [r.get("gm") for r in qs[-nq:] if r.get("gm") is not None]
            gm = round(sum(gms) / len(gms), 1) if gms else None
        nm = round(np_ttm / rev * 100, 1) if (rev and np_ttm is not None and rev > 0) else None
        rd_r = round(rd / rev * 100, 1) if (rev and rd is not None and rev > 0) else None

        # 销量（万辆）：优先品牌12月滚动或2025实际
        sr = sales_by_code.get(code, {})
        vol_ttm = brand_ttm.get(BRAND_MAP_ALIAS.get(bkey, bkey))
        s_arr = sr.get("sales") or []
        vol_25 = s_arr[y25_idx] if (y25_idx is not None and y25_idx < len(s_arr)) else None
        vol_26e = s_arr[y26_idx] if (y26_idx is not None and y26_idx < len(s_arr)) else None
        vol = vol_ttm or vol_25
        # 上汽/广汽/长安含合资非并表销量，单车经济性注明集团口径
        is_jv_group = code in ("600104.SH", "601238.SH", "000625.SZ")

        asp_cur = sr.get("asp25") or sr.get("asp24")
        rev_per_car = round(rev / vol, 2) if (rev and vol and vol > 0 and not is_jv_group) else asp_cur
        gp_per_car = round(rev_per_car * gm / 100.0, 2) if (rev_per_car and gm is not None) else None
        if gp_per_car is None and gp is not None and vol and vol > 0 and not is_jv_group:
            gp_per_car = round(gp / vol, 2)
        np_per_car = round(np_ttm / vol, 2) if (np_ttm is not None and vol and vol > 0 and not is_jv_group) else None
        rd_per_car = round(rd / vol, 2) if (rd is not None and vol and vol > 0 and not is_jv_group) else None

        mcap = vr.get("mcap")
        nc = hl.get("net_cash")
        nc_mcap = round(nc / mcap * 100, 1) if (nc is not None and mcap and mcap > 0) else None

        rows.append({
            "code": code,
            "name": name,
            "grp": grp,
            "desc": desc,
            "is_jv_group": is_jv_group,
            "vol_wan": round(vol, 1) if vol else None,
            "vol_26e": vol_26e,
            "rev_ttm": round(rev, 1) if rev else None,
            "gm": gm,
            "nm": nm,
            "rd_ratio": rd_r,
            "asp": round(rev_per_car, 2) if rev_per_car is not None else None,
            "gp_car": gp_per_car,
            "rd_car": rd_per_car,
            "np_car": np_per_car,
            "cash": hl.get("cash"),
            "debt": hl.get("debt"),
            "net_cash": nc,
            "nc_mcap": nc_mcap,
            "debt_ratio": hl.get("debt_ratio"),
            "ap_days": hl.get("ap_days"),
            "ocf": hl.get("ocf_ttm"),
            "fcf": hl.get("fcf_ttm"),
            "roe": hl.get("roe"),
        })
    return rows


def main():
    comms = get_commodities()
    ue = build_unit_economics()
    lc = comms.get("LC0") or {}
    lc_last = lc.get("last")
    lc_low = lc.get("low")
    bom_delta_bev = round((lc_last - lc_low) * 0.0372, 0) if (lc_last and lc_low) else None

    data = {
        "meta": {
            "generated_at": time.strftime("%Y-%m-%d %H:%M"),
            "source": "新浪财经期货主力连续（LC0/AL0/CU0）· 国家统计局/乘联分会（行业利润率）· InfoLink/GGII（电芯均价）· 东方财富F10 & Yahoo Finance（单车经济性与资产负债）",
            "lc_last": lc_last,
            "lc_date": lc.get("last_date"),
            "lc_low": lc_low,
            "bom_delta_bev60": bom_delta_bev,
            "summary_note": (
                "2026年中国汽车行业呈现典型的「两头挤压」格局：下游受购置税减半与价格战拖累，汽车制造业前10月销售利润率跌至 3.2%（10月单月仅 1.9%），创近十年新低；"
                "上游电池级碳酸锂自 2025 年低谷反弹，叠加储能抢装推高加工费，使 60kWh 纯电单车锂成本较周期低点抬升。"
                "在此背景下，具备电池自研/规模降本（比亚迪/吉利）、高毛利智驾溢价（赛力斯/小米）、或巨额净现金安全垫（理想/吉利/长城/零跑）的车企将穿越周期，尾部低毛利、负现金流厂商加速出清。"
            )
        },
        "commodities": comms,
        "industry_margin": INDUSTRY_MARGIN_ANNUAL,
        "battery_prices": BATTERY_CELL_PRICES,
        "unit_economics": ue,
    }
    s = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
    open(OUT, "w", encoding="utf-8").write(
        "/* 由 build_cost_cycle.py 自动生成。上游成本、行业利润率、电芯价格与车企单车经济性/现金安全垫 */\n"
        "window.COST_CYCLE_DATA = " + s + ";\n"
    )
    print("[COST] 写出 %s (%d bytes): 大宗商品 %d 种, 单车经济性 %d 家, LC0=%s (%s)" % (
        OUT, len(s), len(comms), len(ue), lc_last, lc.get("last_date")))


if __name__ == "__main__":
    main()
