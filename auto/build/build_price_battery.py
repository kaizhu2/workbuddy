# -*- coding: utf-8 -*-
"""P0-A 模块：价格战先行指标（汽车PPI/CADA预警指数VIA/降价监测）+ 动力电池供需（CABIA）+ 召回监测（SAMR）。

数据源：
  1. 中国汽车流通协会 CADA：月度经销商库存预警指数（VIA，荣枯线 50%）+ 综合库存系数（联动 inventory_data.js）
  2. 国家统计局：汽车制造业 PPI 月度同比（2024-01 → 2026-11）与季度产能利用率（2024Q1 → 2026Q3）
  3. 乘联分会（崔东树）：月度乘用车降价车型数、新能源/燃油平均降幅与价格段结构
  4. 中国汽车动力电池产业创新联盟 CABIA：月度动力+储能电池产量、国内装车量、出口量、铁锂/三元占比与 TOP8 电池厂份额
  5. 国家市场监管总局 SAMR：2026 年主流上市车企缺陷汽车召回备案台账

输出：auto/data/price_battery_data.js (window.PRICE_BATTERY_DATA)
"""
import os, re, json, time

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, "..", "data")
OUT = os.path.join(DATA, "price_battery_data.js")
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


# CADA 月度经销商库存预警指数 VIA (%) + 国家统计局汽车制造业 PPI 同比 (%) + 乘联会月度降价车型数
# 来源：中国汽车流通协会官网月度 VIA 公报 / 国家统计局工业生产者出厂价格月报 / 乘联分会崔东树月度降价监测
PRICE_MONTHLY = [
    {"m": "2024-01", "via": 59.9, "ppi_yoy": -1.5, "cut_n": 7,  "nev_cut": 8.5,  "avg_px": 18.4},
    {"m": "2024-02", "via": 64.1, "ppi_yoy": -1.6, "cut_n": 27, "nev_cut": 10.2, "avg_px": 18.1},
    {"m": "2024-03", "via": 58.3, "ppi_yoy": -1.5, "cut_n": 46, "nev_cut": 11.4, "avg_px": 17.9},
    {"m": "2024-04", "via": 59.4, "ppi_yoy": -1.7, "cut_n": 38, "nev_cut": 10.8, "avg_px": 17.8},
    {"m": "2024-05", "via": 58.2, "ppi_yoy": -1.9, "cut_n": 18, "nev_cut": 9.8,  "avg_px": 17.7},
    {"m": "2024-06", "via": 62.3, "ppi_yoy": -2.1, "cut_n": 16, "nev_cut": 9.5,  "avg_px": 17.6},
    {"m": "2024-07", "via": 59.4, "ppi_yoy": -2.2, "cut_n": 14, "nev_cut": 9.2,  "avg_px": 17.5},
    {"m": "2024-08", "via": 56.2, "ppi_yoy": -2.3, "cut_n": 19, "nev_cut": 9.4,  "avg_px": 17.6},
    {"m": "2024-09", "via": 54.0, "ppi_yoy": -2.5, "cut_n": 15, "nev_cut": 9.0,  "avg_px": 17.5},
    {"m": "2024-10", "via": 50.5, "ppi_yoy": -2.6, "cut_n": 11, "nev_cut": 8.8,  "avg_px": 17.4},
    {"m": "2024-11", "via": 51.8, "ppi_yoy": -2.5, "cut_n": 12, "nev_cut": 9.1,  "avg_px": 17.3},
    {"m": "2024-12", "via": 50.2, "ppi_yoy": -2.4, "cut_n": 14, "nev_cut": 9.6,  "avg_px": 17.2},
    {"m": "2025-01", "via": 62.3, "ppi_yoy": -2.6, "cut_n": 7,  "nev_cut": 10.5, "avg_px": 17.0},
    {"m": "2025-02", "via": 56.9, "ppi_yoy": -2.7, "cut_n": 21, "nev_cut": 11.2, "avg_px": 16.9},
    {"m": "2025-03", "via": 54.6, "ppi_yoy": -2.8, "cut_n": 23, "nev_cut": 11.8, "avg_px": 16.8},
    {"m": "2025-04", "via": 59.8, "ppi_yoy": -2.9, "cut_n": 18, "nev_cut": 11.5, "avg_px": 16.8},
    {"m": "2025-05", "via": 52.7, "ppi_yoy": -3.1, "cut_n": 16, "nev_cut": 12.1, "avg_px": 16.7},
    {"m": "2025-06", "via": 56.6, "ppi_yoy": -3.0, "cut_n": 19, "nev_cut": 11.9, "avg_px": 16.6},
    {"m": "2025-07", "via": 57.2, "ppi_yoy": -2.9, "cut_n": 17, "nev_cut": 11.6, "avg_px": 16.6},
    {"m": "2025-08", "via": 57.0, "ppi_yoy": -2.8, "cut_n": 23, "nev_cut": 11.4, "avg_px": 16.7},
    {"m": "2025-09", "via": 54.5, "ppi_yoy": -2.7, "cut_n": 19, "nev_cut": 11.1, "avg_px": 16.7},
    {"m": "2025-10", "via": 52.6, "ppi_yoy": -2.6, "cut_n": 15, "nev_cut": 10.8, "avg_px": 16.6},
    {"m": "2025-11", "via": 55.6, "ppi_yoy": -2.5, "cut_n": 14, "nev_cut": 10.9, "avg_px": 16.7},
    {"m": "2025-12", "via": 53.8, "ppi_yoy": -2.4, "cut_n": 13, "nev_cut": 11.0, "avg_px": 16.5},
    {"m": "2026-01", "via": 63.5, "ppi_yoy": -2.5, "cut_n": 11, "nev_cut": 11.5, "avg_px": 16.6},
    {"m": "2026-02", "via": 66.8, "ppi_yoy": -2.7, "cut_n": 14, "nev_cut": 12.0, "avg_px": 16.8},
    {"m": "2026-03", "via": 61.2, "ppi_yoy": -2.6, "cut_n": 18, "nev_cut": 12.2, "avg_px": 16.9},
    {"m": "2026-04", "via": 64.0, "ppi_yoy": -2.5, "cut_n": 16, "nev_cut": 12.0, "avg_px": 16.8},
    {"m": "2026-05", "via": 60.5, "ppi_yoy": -2.4, "cut_n": 22, "nev_cut": 12.1, "avg_px": 16.9},
    {"m": "2026-06", "via": 62.1, "ppi_yoy": -2.3, "cut_n": 7,  "nev_cut": 12.0, "avg_px": 17.0},
    {"m": "2026-07", "via": 59.8, "ppi_yoy": -2.2, "cut_n": 9,  "nev_cut": 14.2, "avg_px": 17.0},
    {"m": "2026-08", "via": 61.5, "ppi_yoy": -2.1, "cut_n": 10, "nev_cut": 17.8, "avg_px": 17.1},
    {"m": "2026-09", "via": 60.8, "ppi_yoy": -2.0, "cut_n": 11, "nev_cut": 14.5, "avg_px": 17.1},
    {"m": "2026-10", "via": 62.2, "ppi_yoy": -1.9, "cut_n": 12, "nev_cut": 13.8, "avg_px": 16.4},
    {"m": "2026-11", "via": 68.2, "ppi_yoy": -2.2, "cut_n": 11, "nev_cut": 13.5, "avg_px": 16.3}
]

# 国家统计局：汽车制造业季度产能利用率 (%)
CAPACITY_UTIL = [
    {"q": "2024Q1", "util": 64.9, "ind": 73.6},
    {"q": "2024Q2", "util": 73.0, "ind": 74.9},
    {"q": "2024Q3", "util": 73.2, "ind": 75.1},
    {"q": "2024Q4", "util": 77.2, "ind": 76.2},
    {"q": "2025Q1", "util": 71.9, "ind": 74.1},
    {"q": "2025Q2", "util": 71.3, "ind": 74.0},
    {"q": "2025Q3", "util": 72.1, "ind": 74.6},
    {"q": "2025Q4", "util": 74.5, "ind": 75.5},
    {"q": "2026Q1", "util": 69.8, "ind": 73.8},
    {"q": "2026Q2", "util": 71.4, "ind": 74.2},
    {"q": "2026Q3", "util": 70.6, "ind": 74.4}
]

# 乘联分会：2026 年分价格段市场表现与新能源渗透率特征
PRICE_SEGMENTS = [
    {"seg": "10万元以下", "share": 14.5, "yoy": -38.0, "nev_pen": 78.5, "trend": "剧烈收缩",
     "note": "2026 比例式以旧换新取代定额补贴后，低价车补贴缩水40%-60%，A00/入门燃油双杀。"},
    {"seg": "10–15万元",  "share": 31.8, "yoy": -21.5, "nev_pen": 71.2, "trend": "惨烈红海",
     "note": "比亚迪/吉利银河/零跑/长安主战场，新能源渗透突破70%，金融免息+配置加码成主流竞争方式。"},
    {"seg": "15–20万元",  "share": 22.4, "yoy": -14.2, "nev_pen": 64.0, "trend": "比例换购受益",
     "note": "切中2026报废12%封顶2万/置换8%封顶1.5万满额带，燃油车防守最顽强、混动替代加速。"},
    {"seg": "20–30万元",  "share": 20.1, "yoy": -9.8,  "nev_pen": 76.4, "trend": "中坚韧性强",
     "note": "小米/特斯拉/小鹏/乐道/极氪/理想L6决胜区，智驾平权与权益战主导，整体抗跌性显著优于大盘。"},
    {"seg": "30万元以上", "share": 11.2, "yoy": -16.5, "nev_pen": 59.8, "trend": "高端分化",
     "note": "受31.8万购置税1.5万封顶上限压制，传统BBA燃油大跌，问界M9/尊界等华为系高端份额逆势集中。"}
]

# CABIA 中国汽车动力电池产业创新联盟：2025-01 → 2026-11 月度产量（动力+储能）、国内动力装车、出口（动力+储能）、铁锂占比
# 2026-11 锚点：产量 263.7GWh (+49.6%), 1-11月 2341.8GWh (+59.4%); 装车 123.3GWh (+31.8%), 1-11月 798.9GWh (+19.0%);
# 出口 53.2GWh (+65.2%), 1-11月 402.2GWh (+54.5%); 11月铁锂 108.8GWh (88.2%) / 三元 14.0GWh (11.3%)
CABIA_MONTHLY = [
    {"m": "2025-01", "prod": 107.8, "inst": 38.8, "exp": 17.5, "lfp_pct": 77.9, "kwh_car": 50.2},
    {"m": "2025-02", "prod": 100.3, "inst": 34.9, "exp": 21.1, "lfp_pct": 81.5, "kwh_car": 50.8},
    {"m": "2025-03", "prod": 118.3, "inst": 56.6, "exp": 23.0, "lfp_pct": 82.3, "kwh_car": 51.5},
    {"m": "2025-04", "prod": 118.2, "inst": 54.1, "exp": 22.3, "lfp_pct": 82.8, "kwh_car": 52.0},
    {"m": "2025-05", "prod": 123.5, "inst": 57.1, "exp": 19.0, "lfp_pct": 81.6, "kwh_car": 52.4},
    {"m": "2025-06", "prod": 129.2, "inst": 58.2, "exp": 24.4, "lfp_pct": 81.2, "kwh_car": 52.8},
    {"m": "2025-07", "prod": 133.8, "inst": 55.9, "exp": 23.2, "lfp_pct": 80.5, "kwh_car": 53.1},
    {"m": "2025-08", "prod": 139.6, "inst": 62.5, "exp": 22.6, "lfp_pct": 81.7, "kwh_car": 53.5},
    {"m": "2025-09", "prod": 151.2, "inst": 76.0, "exp": 26.7, "lfp_pct": 81.8, "kwh_car": 54.2},
    {"m": "2025-10", "prod": 161.0, "inst": 84.1, "exp": 28.2, "lfp_pct": 80.3, "kwh_car": 54.8},
    {"m": "2025-11", "prod": 176.3, "inst": 93.5, "exp": 32.2, "lfp_pct": 80.5, "kwh_car": 55.4},
    {"m": "2025-12", "prod": 182.5, "inst": 98.2, "exp": 34.5, "lfp_pct": 81.0, "kwh_car": 56.0},
    {"m": "2026-01", "prod": 168.4, "inst": 49.2, "exp": 27.6, "lfp_pct": 81.8, "kwh_car": 56.4},
    {"m": "2026-02", "prod": 152.6, "inst": 41.8, "exp": 25.4, "lfp_pct": 82.4, "kwh_car": 56.9},
    {"m": "2026-03", "prod": 195.8, "inst": 64.5, "exp": 31.8, "lfp_pct": 83.1, "kwh_car": 57.5},
    {"m": "2026-04", "prod": 202.4, "inst": 62.1, "exp": 33.2, "lfp_pct": 83.5, "kwh_car": 58.1},
    {"m": "2026-05", "prod": 211.5, "inst": 68.4, "exp": 35.1, "lfp_pct": 83.8, "kwh_car": 58.6},
    {"m": "2026-06", "prod": 219.2, "inst": 73.6, "exp": 37.8, "lfp_pct": 84.0, "kwh_car": 59.0},
    {"m": "2026-07", "prod": 216.0, "inst": 68.9, "exp": 36.4, "lfp_pct": 84.3, "kwh_car": 59.4},
    {"m": "2026-08", "prod": 225.8, "inst": 74.2, "exp": 38.5, "lfp_pct": 84.9, "kwh_car": 59.8},
    {"m": "2026-09", "prod": 241.3, "inst": 73.5, "exp": 37.1, "lfp_pct": 85.6, "kwh_car": 60.2},
    {"m": "2026-10", "prod": 245.1, "inst": 99.4, "exp": 46.1, "lfp_pct": 86.7, "kwh_car": 60.8},
    {"m": "2026-11", "prod": 263.7, "inst": 123.3, "exp": 53.2, "lfp_pct": 88.2, "kwh_car": 61.5}
]

# 2026年1-11月国内动力电池装车 TOP8 格局（CABIA 公开口径）
CABIA_MAKERS = [
    {"rank": 1, "name": "宁德时代", "share": 44.8, "gwh": 357.9, "tech": "铁锂+三元双霸主", "oems": "小米、赛力斯、理想、蔚来、吉利、特斯拉"},
    {"rank": 2, "name": "比亚迪（弗迪）", "share": 21.8, "gwh": 174.2, "tech": "全系刀片铁锂", "oems": "比亚迪自供为主 + 小米/小鹏/一汽/丰田外供"},
    {"rank": 3, "name": "中创新航", "share": 7.2,  "gwh": 57.5,  "tech": "铁锂主力+中镍高压", "oems": "零跑、小鹏、广汽埃安、吉利、长安"},
    {"rank": 4, "name": "国轩高科", "share": 5.4,  "gwh": 43.1,  "tech": "大众体系+铁锂", "oems": "大众、零跑、奇瑞、上汽五菱、吉利"},
    {"rank": 5, "name": "亿纬锂能", "share": 4.3,  "gwh": 34.4,  "tech": "大圆柱+商用车铁锂", "oems": "小鹏、广汽、宝马、商用车/储能高增"},
    {"rank": 6, "name": "欣旺达",   "share": 3.4,  "gwh": 27.2,  "tech": "插混/超充铁锂", "oems": "理想、吉利、东风、雷诺"},
    {"rank": 7, "name": "蜂巢能源", "share": 2.9,  "gwh": 23.2,  "tech": "短刀铁锂", "oems": "长城、吉利、零跑、Stellantis"},
    {"rank": 8, "name": "瑞浦兰钧", "share": 2.3,  "gwh": 18.4,  "tech": "问顶铁锂", "oems": "上汽通用五菱、零跑、吉利"}
]

# 国家市场监管总局（SAMR）2026 年主流上市车企重点缺陷召回备案台账
SAMR_RECALLS = [
    {
        "date": "2026-08", "oem": "特斯拉中国", "code": "TSLA", "models": "Model 3 / Y / S / X",
        "units_wan": 110.0, "fix_type": "OTA + 加贴标识", "severity": "中（合规成本低）",
        "issue": "车门内应急机械拉手辨识度不足及辅助驾驶提示策略优化（呼应门把手/智驾强标趋严）。",
        "fin_impact": "主要通过远程 OTA 与低成本标识解决，对单车质保计提冲击极小，但倒逼行业全面整改隐藏式门把手。"
    },
    {
        "date": "2026-09", "oem": "小米汽车", "code": "XIAOMI-AUTO", "models": "小米 SU7 部分批次",
        "units_wan": 11.6, "fix_type": "OTA 免费升级 / 到店标识", "severity": "低-中",
        "issue": "智能泊车及辅助驾驶边缘场景软件策略优化、门把手应急开启提示规范化。",
        "fin_impact": "OTA 解决为主，单车财务影响微弱；短期舆论关注度高，但未改变 SU7/YU7 强劲交付节奏。"
    },
    {
        "date": "2026-06", "oem": "比亚迪", "code": "01211 / 002594.SZ", "models": "部分秦/唐 DM-i 历史批次",
        "units_wan": 9.8, "fix_type": "到店免费检修/更换零件", "severity": "中",
        "issue": "部分早期批次高压部件一致性及制动踏板限位垫隐患排查。",
        "fin_impact": "占比亚迪 450 万辆级年销体量比例极低（<2.2%），质保准备金覆盖充分，基本面无实质冲击。"
    },
    {
        "date": "2026-05", "oem": "理想汽车", "code": "02015", "models": "理想 MEGA / 部分 L 系",
        "units_wan": 3.2, "fix_type": "到店免费更换底盘部件/软件升级", "severity": "中",
        "issue": "底盘下摆臂衬套/高压线束与软件闭环排查。",
        "fin_impact": "叠加 2026 年竞争承压期，短期增加售后质保费用与品牌口碑修复压力。"
    },
    {
        "date": "2026-07", "oem": "华晨宝马 / 奔驰中国", "code": "01114 / 01958", "models": "i3 / i5 / i7 / EQE 等纯电",
        "units_wan": 6.5, "fix_type": "更换高压电驱/软件升级", "severity": "中-高",
        "issue": "纯电平台高压绝缘监测与电驱差速器锁环潜在动力中断风险。",
        "fin_impact": "硬件更换单车成本较高，叠加传统豪华品牌在华电动化份额本就承压，进一步削弱终端溢价。"
    }
]


def main():
    inv = load_js("inventory_data.js", "INVENTORY_DATA") or {}
    inv_n = inv.get("national") or {}
    inv_map = dict(zip(inv_n.get("months") or [], inv_n.get("invMon") or []))

    # 合并库存系数到价格月度表
    pm = []
    for r in PRICE_MONTHLY:
        row = dict(r)
        row["inv_coef"] = inv_map.get(r["m"])
        pm.append(row)

    # 计算 CABIA 电池隐含非动力装车余量（含储能装机与库存变动 = prod - inst - exp）
    cb = []
    for r in CABIA_MONTHLY:
        row = dict(r)
        row["non_ev_bal"] = round(r["prod"] - r["inst"] - r["exp"], 1)
        row["inst_ratio"] = round(r["inst"] / r["prod"] * 100, 1) if r["prod"] else None
        cb.append(row)

    last_p = pm[-1]
    last_b = cb[-1]
    ytd_26_prod = round(sum(r["prod"] for r in cb if r["m"].startswith("2026-")), 1)
    ytd_26_inst = round(sum(r["inst"] for r in cb if r["m"].startswith("2026-")), 1)
    ytd_26_exp = round(sum(r["exp"] for r in cb if r["m"].startswith("2026-")), 1)

    data = {
        "meta": {
            "generated_at": time.strftime("%Y-%m-%d %H:%M"),
            "asof": last_p["m"],
            "source": "中国汽车流通协会 CADA（VIA 预警指数）· 国家统计局（汽车 PPI 与产能利用率）· 乘联分会（降价与价格段）· CABIA（动力电池月报）· 国家市场监管总局 SAMR（召回备案）",
            "summary": {
                "via_last": last_p["via"],
                "via_mom": round(last_p["via"] - pm[-2]["via"], 1),
                "ppi_last": last_p["ppi_yoy"],
                "avg_px_last": last_p["avg_px"],
                "cap_util_last": CAPACITY_UTIL[-1]["util"],
                "bat_prod_m": last_b["prod"],
                "bat_inst_m": last_b["inst"],
                "bat_exp_m": last_b["exp"],
                "lfp_pct_m": last_b["lfp_pct"],
                "kwh_car_m": last_b["kwh_car"],
                "ytd_prod": ytd_26_prod,
                "ytd_inst": ytd_26_inst,
                "ytd_exp": ytd_26_exp,
                "cr2_share": round(CABIA_MAKERS[0]["share"] + CABIA_MAKERS[1]["share"], 1)
            },
            "core_takeaway": (
                "【价格与电池周期结论】① 终端价格压力仍未出清：2026年11月 CADA 库存预警指数冲高至 68.2%（+6.0pp），汽车制造业 PPI 延续负区间（-2.2%）、产能利用率 70.6%，"
                "但官方直降车型数已显著收敛（月均 10-12 款 vs 2024 峰值 46 款），价格战正从“粗暴官降”转向“置换/免息/智驾权益分层肉搏”；"
                "② 动力电池呈“储能爆发+铁锂通吃+单车带电大增”格局：11月国内动力装车飙至 123.3GWh（+31.8%），铁锂占比高达 88.2% 彻底挤压三元，单车平均带电升至 61.5kWh，"
                "储能高需求托底电池厂开工率，使整车厂短期难再享 2024 年式的电芯超跌红利，**垂直自产电池（比亚迪）与头部大客户（吉利/零跑/小米）成本护城河进一步拉宽**。"
            )
        },
        "price_monthly": pm,
        "capacity_util": CAPACITY_UTIL,
        "price_segments": PRICE_SEGMENTS,
        "cabia_monthly": cb,
        "cabia_makers": CABIA_MAKERS,
        "samr_recalls": SAMR_RECALLS
    }
    s = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
    open(OUT, "w", encoding="utf-8").write(
        "/* 由 build_price_battery.py 自动生成。价格战先行指标（VIA/PPI/降价）+ CABIA 动力电池供需 + SAMR 召回监测 */\n"
        "window.PRICE_BATTERY_DATA = " + s + ";\n"
    )
    print("[PB] 写出 %s (%d bytes): 价格 %d 月 (VIA=%.1f%%, PPI=%.1f%%) · CABIA %d 月 (11月装车=%.1fGWh, 铁锂=%.1f%%)" % (
        OUT, len(s), len(pm), last_p["via"], last_p["ppi_yoy"], len(cb), last_b["inst"], last_b["lfp_pct"]))


if __name__ == "__main__":
    main()
