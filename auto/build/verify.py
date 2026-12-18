# -*- coding: utf-8 -*-
"""校验 auto/data/*.js 完整性与新鲜度，防止半截数据上线。"""
import os, re, sys, json

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, "..", "data")
ok = True


def load_js(name, var):
    p = os.path.join(DATA, name)
    if not os.path.exists(p):
        print("缺失", name); return None
    s = open(p, encoding="utf-8").read()
    m = re.search(r"window\." + var + r"\s*=\s*(\{.*\})\s*;", s, re.S)
    if not m:
        print("无法解析", name); return None
    body = m.group(1)
    try:
        return json.loads(body)
    except Exception:
        # auto_data.js 用无引号的 JS 键名（meta:/months: 等），转成 JSON 再解析
        try:
            import re as _re
            b = _re.sub(r"([{,]\s*)([A-Za-z_$][\w$]*)\s*:", r'\1"\2":', body)
            b = b.replace("'", '"')
            return json.loads(b)
        except Exception as e:
            print("JSON 解析失败", name, e); return None


b = load_js("brand_data.js", "BRAND_DATA")
if not b or len(b.get("brands", [])) < 15:
    print("✗ 品牌数据不足 15 个"); ok = False
else:
    print("✓ 品牌 %d 个，%s → %s（%d 个月）" % (len(b["brands"]), b["meta"]["months"][0],
          b["meta"]["months"][-1], len(b["meta"]["months"])))

a = load_js("auto_data.js", "AUTO_DATA")
if not a or len(a.get("months", [])) < 8:
    print("✗ 月度零售不足 8 个月"); ok = False
else:
    ms = sorted(a["months"], key=lambda d: (d.get("y", 0), d["m"]))
    print("✓ 月度零售 %d 个月 (%d-%02d → %d-%02d)" % (len(ms), ms[0]["y"], ms[0]["m"], ms[-1]["y"], ms[-1]["m"]))

w = load_js("auto_weekly_data.js", "AUTO_WEEKLY")
if not w or len(w.get("weeks", [])) < 15:
    print("✗ 周度数据不足 15 段"); ok = False
else:
    print("✓ 周度 %d 段 (至 %s)" % (len(w["weeks"]), w["weeks"][-1]["e"]))

o = load_js("weekly_orders_data.js", "WEEKLY_ORDERS")
if not o or len(o.get("weeks", [])) < 3:
    print("✗ 周订单不足 3 周"); ok = False
else:
    print("✓ 周订单 %d 周 (至第 %d 周)" % (len(o["weeks"]), o["weeks"][-1]["w"]))

e = load_js("export_data.js", "EXPORT_DATA")
if not e or len(e.get("macro", [])) < 8:
    print("✗ 出口宏观不足 8 个月"); ok = False
else:
    em = sorted(e["macro"], key=lambda d: (d.get("y", 0), d["m"]))
    print("✓ 出口宏观 %d 个月 (%d-%02d → %d-%02d), 分品牌 %d 期" % (
        len(em), em[0].get("y", 0), em[0]["m"], em[-1].get("y", 0), em[-1]["m"], len(e.get("brands", {}))))

md = load_js("model_data.js", "MODEL_DATA")
if not md or len(md.get("months", [])) < 8:
    print("✗ 分车型不足 8 个月"); ok = False
else:
    ms = md["months"]
    last = ms[-1]
    print("✓ 分车型 %d 个月 (至 %d-%02d, 最新 %d 款)" % (len(ms), last["y"], last["m"], len(last.get("rows", []))))

md = load_js("miit_data.js", "MIIT_DATA")
if not md or len(md.get("batches", [])) < 10:
    print("✗ 工信部备案批次不足 10"); ok = False
else:
    bs = md["batches"]
    tot = sum(len(b.get("models", [])) for b in bs)
    print("✓ 工信部备案 %d 批, 累计 %d 款 (至第 %d 批)" % (len(bs), tot, bs[-1]["batch"]))

cd = load_js("caam_data.js", "CAAM_DATA")
if not cd or len(cd.get("months", [])) < 12:
    print("✗ 中汽协数据不足 12 个月"); ok = False
else:
    ms = cd["months"]
    print("✓ 中汽协 %d 个月 (至 %d-%02d)" % (len(ms), ms[-1]["y"], ms[-1]["m"]))

hd = load_js("holdings_data.js", "HOLDINGS_DATA")
if not hd or len(hd.get("rows", [])) < 4:
    print("✗ 保有量数据不足 4 期"); ok = False
else:
    est = len([r for r in hd["rows"] if r.get("est")])
    print("✓ 保有量 %d 期 (至 %s，其中插值 %d 期)" % (len(hd["rows"]), hd["rows"][0]["date"], est))

ed = load_js("equities_data.js", "EQUITIES_DATA")
if not ed or len(ed.get("companies", [])) < 20:
    print("✗ 核心标的数据不足 20 家"); ok = False
else:
    nv = sum(len(v) for v in ed.get("valuation", {}).values())
    nq = len(ed.get("quarters", {}))
    yrs = sorted(ed.get("valuation", {}).keys())
    print("✓ 核心标的 %d 家，估值 %d 行（%s），季度序列 %d 家" % (
        len(ed["companies"]), nv, "/".join(yrs), nq))
    if nq < 15: print("  ! 季度覆盖不足 15 家"); ok = False
    if len(ed["companies"]) < 21: print("  ! 核心标的不足 21 家（已剔除商用车，应含小米汽车分部）"); ok = False
    if not any(c.get("code") == "XIAOMI-AUTO" for c in ed["companies"]):
        print("  ! 缺少小米汽车分部"); ok = False

sd = load_js("sales_data.js", "SALES_DATA")
if not sd or len(sd.get("rows", [])) < 20:
    print("✗ 销量与 ASP 数据不足 20 行"); ok = False
else:
    filled = sum(1 for r in sd["rows"] if any(v is not None for v in r.get("sales", [])))
    yrs = sd.get("meta", {}).get("years", [])
    print("✓ 销量与 ASP %d 行（有销量 %d 行），覆盖 %s → %s" % (
        len(sd["rows"]), filled, yrs[0] if yrs else "?", yrs[-1] if yrs else "?"))
    if filled < 14: print("  ! 有销量公司不足 15 家"); ok = False

bd = load_js("cpca_brand_data.js", "CPCA_BRAND_DATA")
if not bd or len(bd.get("brands", [])) < 20:
    print("✗ 分品牌月度数据不足 20 个品牌"); ok = False
else:
    ms = bd["meta"]["months"]
    print("✓ 分品牌月度 %d 品牌，%s → %s（%d 个月）" % (
        len(bd["brands"]), ms[0], ms[-1], len(ms)))
    if len(ms) < 20: print("  ! 分品牌月度不足 20 个月"); ok = False

od = load_js("overseas_data.js", "OVERSEAS_DATA")
if not od or len(od.get("factories", [])) < 60:
    print("✗ 出海工厂数据不足 60 个"); ok = False
else:
    fs = od["factories"]
    ms = od["export"]["months"]
    cov = sum(1 for a in od["export"]["series"].values() if sum(v is not None for v in a) >= 24)
    print("✓ 出海 %d 工厂 · %d 国 · 月度出口 %s→%s（%d 个月，%d 个集团覆盖≥24 月）" % (
        len(fs), len(set(f["country"] for f in fs)), ms[0], ms[-1], len(ms), cov))
    if len(ms) < 30: print("  ! 出海月度出口不足 30 个月"); ok = False

iv = load_js("inventory_data.js", "INVENTORY_DATA")
if not iv or not iv.get("national") or len(iv.get("brands", [])) < 20:
    print("✗ 库存数据缺失或品牌不足 20 个"); ok = False
else:
    n = iv["national"]; ms = n["months"]
    nim = sum(1 for v in n["invMon"] if v is not None)
    nq = sum(1 for v in n.get("invQty", []) if v is not None)
    bok = sum(1 for b in iv["brands"] if iv["brandSeries"].get(b, {}).get("invMon") and
              iv["brandSeries"][b]["invMon"][-1] is not None)
    last_im = n["invMon"][-1] if n["invMon"] else None
    print("✓ 库存 %d 月（%s→%s，CADA 官方库存月份 %d 期·库存量 %d 期）· %d 品牌估算（最新月有值 %d）" % (
        len(ms), ms[0], ms[-1], nim, nq, len(iv["brands"]), bok))
    print("  最新月 %s 全国库存月份(CADA)=%s 个月（合理 0.8–1.2 / 警戒 1.5）" % (ms[-1], last_im))
    if len(ms) < 20: print("  ! 库存月度不足 20 个月"); ok = False
    if nim < 20: print("  ! 全国库存月份不足 20 期"); ok = False
    # v2 防回归：官方库存系数应在合理量级（1.0–2.5 月），不得再回到 0.8 的低估
    if last_im is not None and not (1.0 <= last_im <= 2.5):
        print("  ! 最新月库存月份 %.2f 超出 CADA 合理量级(1.0–2.5)，疑似回退到错误算法" % last_im); ok = False

# 海外渠道库存估算
ov = load_js("overseas_inventory_data.js", "OVERSEAS_INVENTORY_DATA")
if not ov or not ov.get("countries") or len(ov["countries"]) < 6:
    print("✗ 海外库存数据缺失或国家不足 6 个"); ok = False
else:
    cs = ov["countries"]
    gA = sum(1 for r in cs if r.get("grade") == "A")
    gB = sum(1 for r in cs if r.get("grade") == "B")
    gC = sum(1 for r in cs if r.get("grade") == "C")
    stocked = sum(1 for r in cs if r.get("estStock") is not None)
    cNoStock = sum(1 for r in cs if r.get("grade") == "C" and r.get("estStock") is None)
    print("✓ 海外库存 %d 国（A %d / B %d / C %d，水位估算 %d 国）· %s" % (
        len(cs), gA, gB, gC, stocked, ov["meta"]["period"]))
    if gA < 3: print("  ! A 级市场不足 3 个"); ok = False
    # C 级转口枢纽不应给水位绝对值（防误用）
    if gC > 0 and cNoStock != gC:
        print("  ! 存在 C 级市场给出库存水位绝对值，与口径不符"); ok = False
    has_flow = all(r.get("netFlow") is not None for r in cs)
    if not has_flow: print("  ! 部分国家缺净流量"); ok = False

# 中国品牌海外销量 TOP20 国家
oc = load_js("overseas_country_data.js", "OVERSEAS_COUNTRY_DATA")
if not oc or not oc.get("countries") or len(oc["countries"]) < 20:
    print("✗ 海外分国销量数据缺失或国家不足 20 个"); ok = False
else:
    cts = oc["countries"]
    bad = [r["country"] for r in cts if len(r.get("series", [])) != 4]
    if bad: print("  ! 以下国家期间数不为 4:", bad); ok = False
    # 市占率须等于 销量/总销量（±0.15pp 容差，防口径串用）
    off = [r["country"] for r in cts for s in r["series"]
           if abs(s["share"] - s["sales"] / s["total"] * 100) > 0.15]
    if off: print("  ! 市占率与销量/总销量不一致:", sorted(set(off))); ok = False
    # 逐年份额不得为负或超过 100
    rng = [r["country"] for r in cts for s in r["series"] if not (0 <= s["share"] <= 100)]
    if rng: print("  ! 市占率越界:", sorted(set(rng))); ok = False
    print("✓ 海外分国销量 %d 国 · 4 期（2023/2024/2025/2026YTD）· 2026YTD 合计 %.1f 万辆、加权份额 %.1f%%" % (
        len(cts), oc["summary"]["salesYtd"], oc["summary"]["shareYtd"]))

# 政策与海外壁垒
pd = load_js("policy_data.js", "POLICY_DATA")
if not pd or len(pd.get("domestic", [])) < 12 or len(pd.get("overseas", [])) < 10:
    print("✗ 政策与壁垒数据不完整"); ok = False
else:
    print("✓ 政策与壁垒：国内 %d 项法规 · 海外 %d 大市场 · 车企冲击矩阵 %d 家" % (
        len(pd["domestic"]), len(pd["overseas"]), len(pd.get("oem_matrix", []))))

# 成本与单车盈利周期
cc = load_js("cost_cycle_data.js", "COST_CYCLE_DATA")
if not cc or len(cc.get("industry_margin", [])) < 6 or len(cc.get("unit_economics", [])) < 10:
    print("✗ 成本与盈利数据不完整"); ok = False
else:
    print("✓ 成本与盈利：大宗 %d 种 (LC0=%s) · 行业利润率 %d 期 · 单车经济性 %d 家" % (
        len(cc.get("commodities", {})), cc.get("meta", {}).get("lc_last"),
        len(cc["industry_margin"]), len(cc["unit_economics"])))

# P0 价格战与动力电池
pb = load_js("price_battery_data.js", "PRICE_BATTERY_DATA")
if not pb or len(pb.get("price_monthly", [])) < 24 or len(pb.get("cabia_monthly", [])) < 12:
    print("✗ 价格与电池数据不完整"); ok = False
else:
    sm = pb.get("meta", {}).get("summary", {})
    print("✓ 价格与电池：价格 %d 月 (VIA=%s%%, PPI=%s%%) · CABIA %d 月 (装车=%sGWh, 铁锂=%s%%) · 召回 %d 条" % (
        len(pb["price_monthly"]), sm.get("via_last"), sm.get("ppi_last"),
        len(pb["cabia_monthly"]), sm.get("bat_inst_m"), sm.get("lfp_pct_m"), len(pb.get("samr_recalls", []))))

# P0 交易面与筹码共振
tr = load_js("trading_data.js", "TRADING_DATA")
if not tr or len(tr.get("stocks", [])) < 20:
    print("✗ 交易与筹码数据不完整"); ok = False
else:
    sm = tr.get("meta", {}).get("summary", {})
    print("✓ 交易与筹码：%d 只标的 · 5年低位 %d 只 · 高空头 %d 只 · A/H历史 %d 对" % (
        len(tr["stocks"]), sm.get("low5y_cnt", 0), sm.get("squeeze_cnt", 0), len(tr.get("ah_history", []))))

# P1 全球对标与海关出口均价
gp = load_js("global_peers_data.js", "GLOBAL_PEERS_DATA")
if not gp or len(gp.get("peers", [])) < 12 or len(gp.get("customs_countries", [])) < 10:
    print("✗ 全球对标与海关数据不完整"); ok = False
else:
    b = gp.get("meta", {}).get("bench", {})
    print("✓ 全球对标：%d 家 (CN4 ROE=%s%%/PE=%s× vs 海外8巨头 ROE=%s%%) · 海关 %d 国" % (
        len(gp["peers"]), b.get("cn_top4_roe"), b.get("cn_top4_fpe"), b.get("glb8_roe"), len(gp["customs_countries"])))

# 投资策略与个股评级引擎
st = load_js("strategy_data.js", "STRATEGY_DATA")
if not st or not st.get("clock") or len(st.get("stocks", [])) < 20 or len(st["clock"].get("dims", [])) < 8:
    print("✗ 投资策略与个股评级数据不完整"); ok = False
else:
    cnts = st.get("meta", {}).get("counts", {})
    print("✓ 投资策略：8维行业总分 %.1f · 全覆盖 %d 只标的（买入 %d / 增持 %d / 中性 %d / 回避 %d）" % (
        st["clock"]["total_score"], len(st["stocks"]),
        cnts.get("买入", 0), cnts.get("增持", 0), cnts.get("中性", 0), cnts.get("回避", 0)))

print("校验", "通过" if ok else "失败")
sys.exit(0 if ok else 1)
