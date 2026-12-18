#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Macro Leading Indicators (FRED Official Free CSV API) & BIS Semiconductor Policy Radar
(US Federal Register Official JSON API) — Zero API keys required!

Fetches:
  1. FRED Macro & Industry Series:
     - IPG3344S:        US Semiconductor & Electronic Component Industrial Production (Monthly)
     - PCU334413334413: US Semiconductor & Related Device Manufacturing PPI (Pricing Power, Monthly)
     - A34SNO:          US Computers & Electronic Products New Orders ($M, Monthly)
     - A34STI:          US Computers & Electronic Products Total Inventories ($M, Monthly)
     - DFII10:          US 10-Year Real Interest Rate (TIPS Yield %, Daily)
     - BAMLH0A0HYM2:    ICE BofA US High Yield Credit Spread (%, Daily — Neocloud/CapEx financing cost)
     - DEXJPUS:         USD/JPY Exchange Rate (Daily — Japan Equipment/Materials FX competitiveness)
  2. US BIS Export Control Policy Radar (Federal Register API):
     - Latest official semiconductor / export control filings from Bureau of Industry and Security (BIS).

Output: semiconductor/data/macro_leading.json
"""
import datetime
import json
import os
import time
from concurrent.futures import ThreadPoolExecutor, as_completed

import requests

HERE = os.path.dirname(os.path.abspath(__file__))
DATA_DIR = os.path.normpath(os.path.join(HERE, "..", "data"))
OUT_PATH = os.path.join(DATA_DIR, "macro_leading.json")

UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"}

FRED_SPECS = [
    ("IPG3344S",        "美国半导体工业产出指数",   "index", "monthly", "衡量美国本土晶圆制造与电子元件产出景气"),
    ("PCU334413334413", "美国半导体生产者价格PPI",  "index", "monthly", "直接衡量芯片出厂价通胀/通缩与定价权"),
    ("A34SNO",          "美国计算机与电子新订单",   "$M",    "monthly", "模拟与工业芯片需求先行指标"),
    ("A34STI",          "美国计算机与电子总库存",   "$M",    "monthly", "与新订单比值衡量美国科技渠道库存水位"),
    ("DFII10",          "美国10年期实际利率(TIPS)", "%",     "daily",   "高估值成长半导体(EDA/AI算力)折现率锚"),
    ("BAMLH0A0HYM2",    "美国高收益债信用利差(HY)", "%",     "daily",   "衡量AI Neocloud表外融资成本与市场风险偏好"),
    ("DEXJPUS",         "美元/日元汇率(USD/JPY)",   "JPY",   "daily",   "日元贬值利好日本半导体设备/材料商出口毛利"),
]


def fetch_fred(spec):
    sid, name, unit, freq, desc = spec
    url = "https://fred.stlouisfed.org/graph/fredgraph.csv?id=" + sid
    for attempt in range(3):
        try:
            r = requests.get(url, timeout=15, headers=UA)
            if r.status_code == 200 and "," in r.text:
                pts = []
                for line in r.text.strip().split("\n")[1:]:
                    parts = line.strip().split(",")
                    if len(parts) != 2 or parts[1] in ("", "."):
                        continue
                    try:
                        pts.append((parts[0], float(parts[1])))
                    except Exception:
                        continue
                if not pts:
                    continue
                # For daily series, downsample to month-end last 36 months + latest point
                if freq == "daily":
                    me = {}
                    for d, v in pts:
                        me[d[:7]] = (d, v)
                    ms = sorted(me.keys())[-36:]
                    series = [{"d": me[m][0][:7], "v": round(me[m][1], 3)} for m in ms]
                    latest_d, latest_v = pts[-1]
                    prev1m = pts[-22][1] if len(pts) > 22 else pts[0][1]
                    prev1y = pts[-252][1] if len(pts) > 252 else pts[0][1]
                    chg_1m = round(latest_v - prev1m, 3)
                    chg_1y = round(latest_v - prev1y, 3)
                    yoy_pct = round((latest_v / prev1y - 1.0) * 100.0, 2) if prev1y != 0 else None
                else:
                    last36 = pts[-36:]
                    series = [{"d": d[:7], "v": round(v, 2)} for d, v in last36]
                    latest_d, latest_v = pts[-1]
                    prev1m = pts[-2][1] if len(pts) >= 2 else latest_v
                    prev1y = pts[-13][1] if len(pts) >= 13 else pts[0][1]
                    chg_1m = round((latest_v / prev1m - 1.0) * 100.0, 2) if prev1m else None
                    chg_1y = round(latest_v - prev1y, 2)
                    yoy_pct = round((latest_v / prev1y - 1.0) * 100.0, 2) if prev1y else None

                return sid, {
                    "id": sid,
                    "name": name,
                    "unit": unit,
                    "freq": freq,
                    "desc": desc,
                    "latest_date": latest_d,
                    "latest_val": round(latest_v, 3 if freq == "daily" else 2),
                    "chg_1m": chg_1m,
                    "chg_1y": chg_1y,
                    "yoy_pct": yoy_pct,
                    "series": series,
                }
        except Exception:
            pass
        time.sleep(0.5 * (attempt + 1))
    return sid, None


def fetch_bis_policy():
    url = (
        "https://www.federalregister.gov/api/v1/documents.json"
        "?per_page=10&order=newest"
        "&conditions[agencies][]=industry-and-security-bureau"
        "&conditions[term]=semiconductor"
    )
    for attempt in range(3):
        try:
            r = requests.get(url, timeout=15, headers=UA)
            if r.status_code == 200:
                docs = r.json().get("results") or []
                out = []
                for d in docs[:8]:
                    title = d.get("title") or ""
                    tl = title.lower()
                    if any(k in tl for k in ("quantum", "advanced computing", "semiconductor", "entity list", "export")):
                        impact = "高关注·出口管制/先进节点"
                        tone = "warn"
                    else:
                        impact = "常规监管更新"
                        tone = ""
                    out.append({
                        "date": d.get("publication_date") or "",
                        "type": d.get("type") or "",
                        "title": title,
                        "abstract": (d.get("abstract") or "")[:180],
                        "url": d.get("html_url") or "",
                        "impact": impact,
                        "tone": tone,
                    })
                return out
        except Exception:
            pass
        time.sleep(0.6 * (attempt + 1))
    return []


def main():
    t0 = time.time()
    fred = {}
    with ThreadPoolExecutor(max_workers=6) as ex:
        futs = [ex.submit(fetch_fred, sp) for sp in FRED_SPECS]
        for f in as_completed(futs):
            sid, rec = f.result()
            if rec:
                fred[sid] = rec

    bis = fetch_bis_policy()

    if len(fred) < 4:
        print("WARN: FRED fetch incomplete (%d/7), preserving existing file." % len(fred))
        return

    # Derived indicator: US Electronics Order-to-Inventory Ratio (A34SNO / A34STI)
    order_inv_series = []
    if "A34SNO" in fred and "A34STI" in fred:
        o_map = {x["d"]: x["v"] for x in fred["A34SNO"]["series"]}
        i_map = {x["d"]: x["v"] for x in fred["A34STI"]["series"]}
        for d in sorted(set(o_map.keys()) & set(i_map.keys())):
            if i_map[d] > 0:
                order_inv_series.append({"d": d, "v": round(o_map[d] / i_map[d], 3)})

    out = {
        "meta": {
            "fetchedAt": datetime.datetime.now().strftime("%Y-%m-%d %H:%M"),
            "sources": [
                "FRED St. Louis Fed Official CSV (A类一手政府统计)",
                "US Federal Register BIS Export Control API (A类一手官方公报)",
            ],
        },
        "fred": fred,
        "order_to_inventory": {
            "latest_date": order_inv_series[-1]["d"] if order_inv_series else None,
            "latest_val": order_inv_series[-1]["v"] if order_inv_series else None,
            "yoy_diff": round(order_inv_series[-1]["v"] - order_inv_series[-13]["v"], 3) if len(order_inv_series) >= 13 else None,
            "series": order_inv_series,
        },
        "bis_policy": bis,
    }

    tmp = OUT_PATH + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=2)
    os.replace(tmp, OUT_PATH)

    print("FRED (%d/7) & BIS (%d docs) fetched in %.1fs" % (len(fred), len(bis), time.time() - t0))
    for sid, rec in fred.items():
        print("  %-16s latest=%-9s (%s) YoY=%s%% 1M=%s" % (sid, rec["latest_val"], rec["latest_date"], rec["yoy_pct"], rec["chg_1m"]))
    print("  Order/Inventory latest:", out["order_to_inventory"]["latest_val"], "YoY diff:", out["order_to_inventory"]["yoy_diff"])


if __name__ == "__main__":
    main()
