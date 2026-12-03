# -*- coding: utf-8 -*-
"""
生成港股估值看板的内置快照（v4）。

口径（全部为未来 12 个月 / NTM）：
  - 价格：CNBC 实时报价（market_data.PRICES）
  - Forward PE：stockanalysis.com 一致预期（NTM EPS）
  - Forward PS：NTM 每股营收 = TTM 每股营收 × (1 + 下一财年一致预期营收增速)；无营收共识时退回 EPS 增速近似
  - Forward PB：NTM 每股净资产 = TTM 每股净资产 × (1 + ROE × (1 − 分红率))，即留存收益滚存
  三个倍数都由同一份「每股 NTM 基本面」除以同一个价格得到，因此页面上
  股价 = 倍数 × 每股基本面 恒成立；价格刷新时倍数同步重算，不会出现两处打架。

历史估值带：用 CNBC 真实月收盘价（price_hist.py，61 个月）按当前 NTM 每股指标折算，
因此历史分位等价于「股价在过去 5 年的分位」，这一点在页面里写明，不谎称是历史 NTM 倍数分位。
"""
import json
import math, os
import market_data as M
import price_hist as PH
import real_data as R
from constants import HSI, HSTECH

AS_OF = "2026-12-03"


def quantile(sorted_arr, p):
    if not sorted_arr:
        return None
    idx = (len(sorted_arr) - 1) * p
    lo, hi = math.floor(idx), math.ceil(idx)
    if lo == hi:
        return sorted_arr[lo]
    return sorted_arr[lo] + (sorted_arr[hi] - sorted_arr[lo]) * (idx - lo)


def forward_multiples(code, price):
    """由 TTM 比率推出 NTM 比率。返回 (pe, ps, pb, eps_ntm, sps_ntm, bvps_ntm, notes)。"""
    f = M.FUND.get(code) or {}
    pe_ttm, fwd_pe = f.get("pe"), f.get("fwd_pe")
    ps, pb = f.get("ps"), f.get("pb")
    notes = []
    # 个别股票（汇丰、平安、招行、海尔）统计页 404，PB 用 Yahoo 兜底并注明
    if not pb:
        yh = R.YH.get(code)
        if yh and yh[3]:
            pb = yh[3]
            notes.append("PB 取自 Yahoo（该股统计页缺失）")
    # 控股型公司（如电能实业）营收极小，PS 无经济含义，不展示
    if ps and ps > 60:
        ps = None
    roe, payout = f.get("roe"), f.get("payout")

    # Forward PE：直接用一致预期（NTM EPS）
    pe_ntm = fwd_pe if (fwd_pe and fwd_pe > 0) else None

    # 一致预期 EPS 增速（由 TTM/forward PE 反推，等价于 EPS_NTM/EPS_TTM − 1）
    g_eps = None
    if pe_ttm and pe_ttm > 0 and fwd_pe and fwd_pe > 0:
        g_eps = max(-0.45, min(0.80, pe_ttm / fwd_pe - 1))

    # Forward PS：NTM 每股营收 = TTM × (1 + 一致预期营收增速)
    # 优先用分析师对下一财年营收增速的共识；缺失时退回 EPS 增速（假设净利率不变）
    g_rev = M.REV_GROWTH.get(code) if hasattr(M, "REV_GROWTH") else None
    if g_rev is not None:
        g_rev = max(-0.30, min(0.60, g_rev / 100.0))
        ps_note = "PS 按下一财年一致预期营收增速滚动"
    elif g_eps is not None:
        g_rev = max(-0.20, min(0.25, g_eps))
        ps_note = "PS 按一致预期 EPS 增速近似（无营收共识）"
    else:
        g_rev = 0.0
        ps_note = "PS 无营收共识，按 TTM 计"
    ps_ntm = None
    if ps and ps > 0:
        ps_ntm = ps / (1 + g_rev)
        notes.append(ps_note)

    # Forward PB：留存收益滚存 → 净资产增速 = ROE × (1 − 分红率)
    pb_ntm = None
    if pb and pb > 0:
        if roe is not None and payout is not None:
            g_book = max(-0.20, min(0.35, (roe / 100.0) * (1 - payout / 100.0)))
            pb_ntm = pb / (1 + g_book)
            notes.append("PB 按 ROE×(1−分红率) 滚存")
        else:
            pb_ntm = pb

    eps_ntm = round(price / pe_ntm, 4) if pe_ntm else None
    sps_ntm = round(price / ps_ntm, 4) if ps_ntm else None
    bvps_ntm = round(price / pb_ntm, 4) if pb_ntm else None
    return pe_ntm, ps_ntm, pb_ntm, eps_ntm, sps_ntm, bvps_ntm, notes


def build_series(code, price):
    rows = PH.PRICE_HIST.get(code) or []
    series = [{"date": f"{d[:4]}-{d[4:]}-01", "price": round(p, 4)} for d, p in rows]
    if not series:
        return []
    series[-1] = {"date": AS_OF, "price": round(price, 4)}
    return series


def build_eps(price, eps_ntm, eps_ttm, analysis):
    """EPS 图数据。

    一致性优先：
      - 历史季度只有 7 只有真实披露值，且按「近 4 季之和 = TTM EPS」归一，
        避免披露币种（人民币）与页面价格（港币）口径打架；
      - 未来两季一律由 NTM EPS 均分（epsNTM/4），保证 4×单季 = NTM EPS，
        与 Forward PE 完全自洽（否则会出现「PE 10.6 但 4×下季 EPS 只有 25」的矛盾）。
    """
    hist = list(analysis["hist"]) if analysis else []
    eps_quarterly = []
    if hist:
        k = 1.0
        ok = True
        last4 = hist[-4:]
        if len(last4) == 4 and eps_ttm and eps_ttm > 0:
            s4 = sum(v for _, v in last4)
            if s4 > 0:
                k = eps_ttm / s4
                # 披露口径（币种/股本）与 TTM 差太多时，宁可不画，也不拼出一条断层的曲线
                ok = 0.85 <= k <= 1.18
        if ok:
            eps_quarterly = [{"date": d, "eps": round(v * k, 4), "src": "actual"} for d, v in hist]

    fq = []
    if eps_ntm:
        for i, d in enumerate(("2026-12", "2027-03")):
            q = round(eps_ntm / 4, 4)
            prev = eps_quarterly[-4 + i] if len(eps_quarterly) >= 4 else None
            yoy = round((q / prev["eps"] - 1) * 100, 1) if prev and prev["eps"] else None
            fq.append({"date": d, "eps": q, "yoy": yoy, "src": "derived"})

    forecast_h = None
    if fq:
        forecast_h = {"date": "2027-06", "eps": round(sum(x["eps"] for x in fq), 4), "yoy": None, "src": "derived"}

    return {
        "epsTTM": round(eps_ttm, 4) if eps_ttm else None,
        "epsNTM": eps_ntm,
        "epsQuarterly": eps_quarterly,
        "forecastQ": fq,
        "forecastH": forecast_h,
        "hasRealAnalysis": bool(eps_quarterly),
    }


def build_bands(series, price, mult):
    """单个口径的估值带：当前倍数 + 历史（按当前每股指标折算）分位。"""
    if not mult or mult <= 0 or not series:
        return None
    vals = sorted((p["price"] / price) * mult for p in series if p["price"] > 0)
    if not vals:
        return None
    cnt = sum(1 for v in vals if v <= mult)
    return {
        "current": round(mult, 2),
        "percentile": round(cnt / len(vals) * 100),
        "bands": {
            "p10": round(quantile(vals, .10), 2), "p25": round(quantile(vals, .25), 2),
            "p50": round(quantile(vals, .50), 2), "p75": round(quantile(vals, .75), 2),
            "p90": round(quantile(vals, .90), 2),
        },
    }


all_codes, seen = [], set()
for c, n, w in HSI + HSTECH:
    if c not in seen:
        seen.add(c)
        all_codes.append(c)

stocks, missing = {}, []
for code in all_codes:
    nm = next(n for c, n, w in HSI + HSTECH if c == code)
    price = M.PRICES.get(code)
    if not price:
        missing.append(code)
        continue
    pe, ps, pb, eps_ntm, sps_ntm, bvps_ntm, notes = forward_multiples(code, price)
    series = build_series(code, price)
    f = M.FUND.get(code) or {}
    eps = build_eps(price, eps_ntm, f.get("eps"), R.ANALYSIS.get(code))
    bands = {m: build_bands(series, price, v) for m, v in (("pe", pe), ("ps", ps), ("pb", pb))}

    hi, lo = (M.RANGE52.get(code) or [None, None])
    quote = {
        "name": nm,
        "price": round(price, 2),
        "currency": "HKD",
        "forwardPE": round(pe, 2) if pe else None,
        "ps": round(ps, 2) if ps else None,
        "pb": round(pb, 2) if pb else None,
        "peTTM": round(f["pe"], 2) if f.get("pe") else None,
        "psTTM": round(f["ps"], 2) if f.get("ps") else None,
        "pbTTM": round(f["pb"], 2) if f.get("pb") else None,
        "high52": hi, "low52": lo,
        "roe": f.get("roe"), "divYield": f.get("div_yield"),
        "asOf": AS_OF,
        "dataSource": f.get("src"),
        "notes": notes,
    }
    quote.update(eps)

    pvals = sorted(x["price"] for x in series)
    stocks[code] = {
        "symbol": code,
        "name": nm,
        "pricePercentile": round(sum(1 for x in pvals if x <= price) / len(pvals) * 100) if pvals else None,
        "quote": quote,
        "perShareNTM": {"eps": eps_ntm, "sales": sps_ntm, "book": bvps_ntm},
        "series": series,
        "bands": bands,
    }

# 同业分位：当前 NTM 倍数在 72 只样本横截面中的位置
for metric in ("pe", "ps", "pb"):
    vals = sorted(st["bands"][metric]["current"] for st in stocks.values() if st["bands"].get(metric))
    n = len(vals)
    for st in stocks.values():
        b = st["bands"].get(metric)
        if not b or not n:
            continue
        b["peerPercentile"] = round(sum(1 for x in vals if x <= b["current"]) / n * 100)
        b["peerMedian"] = round(quantile(vals, 0.5), 2)
        b["peerCount"] = n

snap = {
    "asOf": AS_OF,
    "source": "CNBC 实时报价 + stockanalysis.com 一致预期",
    "basis": "NTM",
    "note": ("价格：CNBC 实时报价；PE/PS/PB 均为未来 12 个月（NTM）口径，由同一份每股 NTM 基本面"
             "除以同一价格得到。Forward PE 为分析师一致预期；Forward PS 按一致预期 EPS 增速滚动"
             "（假设净利率不变）；Forward PB 按 ROE×(1−分红率) 的留存收益滚存。"
             "历史价格序列为 CNBC 真实月收盘价（61 个月）。"),
    "indices": {
        "hsi": {"name": "恒生指数", "constituents": [{"symbol": c, "name": n, "weight": round(w / 100, 6)} for c, n, w in HSI]},
        "hstech": {"name": "恒生科技指数", "constituents": [{"symbol": c, "name": n, "weight": round(w / 100, 6)} for c, n, w in HSTECH]},
    },
    "stocks": list(stocks.values()),
}

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, "..", "data") if os.path.basename(HERE) == "src" else os.path.join(HERE, "public", "data")
out = os.path.join(DATA, "snapshot.json")
os.makedirs(os.path.dirname(out), exist_ok=True)
with open(out, "w", encoding="utf-8") as fh:
    json.dump(snap, fh, ensure_ascii=False, separators=(",", ":"))
with open(os.path.join(DATA, "snapshot.js"), "w", encoding="utf-8") as fh:
    fh.write("window.__SNAPSHOT__=")
    json.dump(snap, fh, ensure_ascii=False, separators=(",", ":"))
    fh.write(";\n")

print("stocks:", len(stocks), "missing:", missing, "size KB:", round(os.path.getsize(out) / 1024, 1))
print("PE 覆盖:", sum(1 for s in stocks.values() if s["bands"].get("pe")),
      "PS:", sum(1 for s in stocks.values() if s["bands"].get("ps")),
      "PB:", sum(1 for s in stocks.values() if s["bands"].get("pb")))
