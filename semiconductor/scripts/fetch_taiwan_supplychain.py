#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Taiwan Semiconductor Supply Chain Monthly Revenue Barometer (v3.1)
Official TWSE (Listed) + TPEx (OTC) OpenAPI (MOPS monthly revenue, mandatory by 10th each month).
Splits 20 cornerstone Taiwan semiconductor supply-chain leaders into 3 buckets:
  - AI Chain (11): TSMC, ASE, KYEC, ASPEED(BMC), Elite Material(CCL), Unimicron(ABF),
                   AVC(Cooling), Auras(Cooling), Delta(Power), Quanta, Wiwynn
  - Non-AI / Mature Chain (7): UMC, Vanguard(VIS), PSMC, GlobalWafers, Novatek, Realtek, Parade
  - Channel Distributors (2): WPG(大联大), WT Micro(文晔)

Computes live AI vs Non-AI Monthly Revenue YoY Divergence Spread — leading US semi earnings by 30-45 days.
Output: semiconductor/data/taiwan_supplychain.json
"""
import datetime
import json
import os
import statistics
import time

import requests

HERE = os.path.dirname(os.path.abspath(__file__))
DATA_DIR = os.path.normpath(os.path.join(HERE, "..", "data"))
OUT_PATH = os.path.join(DATA_DIR, "taiwan_supplychain.json")

UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"}

TWSE_URL = "https://openapi.twse.com.tw/v1/opendata/t187ap05_L"
TPEX_URL = "https://www.tpex.org.tw/openapi/v1/mopsfin_t187ap05_O"

# (code, bucket, name_cn, role_cn, mapped_subsector)
TW_BASKET = [
    # AI Supply Chain (11)
    ("2330", "ai", "台积电",   "先进制程代工+CoWoS绝对垄断",        "compute"),
    ("5274", "ai", "信骅",     "全球服务器BMC垄断(服务器最准风向标)", "compute"),
    ("2449", "ai", "京元电",   "AI GPU终测核心风向标",               "equipment"),
    ("3711", "ai", "日月光",   "全球OSAT第一/CoWoS外溢核心",         "compute"),
    ("2383", "ai", "台光电",   "AI服务器高速CCL覆铜板龙头",          "materials"),
    ("3037", "ai", "欣兴",     "AI GPU ABF载板核心供应商",           "materials"),
    ("3017", "ai", "奇鋐",     "AI服务器液冷散热龙头",               "energy"),
    ("3324", "ai", "双鸿",     "AI液冷冷板/分液器核心",              "energy"),
    ("2308", "ai", "台达电",   "AI服务器电源与液冷全球第一",         "energy"),
    ("2382", "ai", "广达",     "北美CSP AI服务器整机龙头",           "compute"),
    ("6669", "ai", "纬颖",     "纯CSP云端AI服务器整机龙头",          "compute"),

    # Non-AI / Mature / Consumer Chain (7)
    ("2303", "nonai", "联电",     "28nm/成熟制程晶圆代工",           "compute"),
    ("5347", "nonai", "世界先进", "8英寸成熟制程/功率代工",          "analog"),
    ("6770", "nonai", "力积电",   "成熟制程代工+利基DRAM",           "storage"),
    ("6488", "nonai", "环球晶",   "全球第三大半导体硅片厂",          "materials"),
    ("3034", "nonai", "联咏",     "显示驱动IC(消费电子风向标)",      "analog"),
    ("2379", "nonai", "瑞昱",     "PC/网通消费芯片(非AI周期)",       "network"),
    ("4966", "nonai", "谱瑞-KY",  "PC/平板高速传输接口芯片",         "analog"),

    # Global Channel Distributors (2)
    ("3702", "dist", "大联大",   "亚洲第一大半导体分销商(渠道库存)", "analog"),
    ("3036", "dist", "文晔",     "全球最大半导体分销商之一(工业/车规)", "analog"),
]


def to_float(v):
    if v is None:
        return None
    s = str(v).replace(",", "").strip()
    if not s or s in ("-", "N/A", "null"):
        return None
    try:
        return float(s)
    except Exception:
        return None


def roc_ym_to_ad(ym_str):
    """Convert ROC year-month like '11511' -> '2026-11'."""
    s = str(ym_str or "").strip()
    if len(s) == 5 and s.isdigit():
        return "%04d-%02d" % (int(s[:3]) + 1911, int(s[3:]))
    if len(s) == 6 and s.isdigit():
        return "%s-%s" % (s[:4], s[4:])
    return s


def fetch_json(url):
    for attempt in range(3):
        try:
            r = requests.get(url, timeout=20, headers=UA)
            if r.status_code == 200:
                return r.json()
        except Exception:
            pass
        time.sleep(0.8 * (attempt + 1))
    return []


def safe_med(arr):
    vals = [x for x in arr if x is not None]
    return round(statistics.median(vals), 1) if vals else None


def main():
    t0 = time.time()
    twse_raw = fetch_json(TWSE_URL)
    tpex_raw = fetch_json(TPEX_URL)
    if not twse_raw and not tpex_raw:
        print("WARN: TWSE/TPEx unreachable, keeping existing file if present.")
        return

    by_code = {}
    for row in twse_raw:
        c = str(row.get("公司代號") or "").strip()
        if c:
            by_code[c] = (row, "TWSE")
    for row in tpex_raw:
        c = str(row.get("公司代號") or "").strip()
        if c and c not in by_code:
            by_code[c] = (row, "TPEx")

    items = []
    ym_seen = []
    for code, bucket, name_cn, role_cn, mapped_sub in TW_BASKET:
        tup = by_code.get(code)
        if not tup:
            continue
        r, board = tup
        ym = roc_ym_to_ad(r.get("資料年月"))
        if ym:
            ym_seen.append(ym)
        # Revenue values in TWSE/TPEx OpenAPI are in thousand TWD (千元)
        rev_k = to_float(r.get("營業收入-當月營收"))
        rev_ntd_b = round(rev_k / 1e6, 2) if rev_k is not None else None  # 十亿新台币
        mom = to_float(r.get("營業收入-上月比較增減(%)"))
        yoy = to_float(r.get("營業收入-去年同月增減(%)"))
        ytd_k = to_float(r.get("累計營業收入-當月累計營收"))
        ytd_ntd_b = round(ytd_k / 1e6, 1) if ytd_k is not None else None
        ytd_yoy = to_float(r.get("累計營業收入-前期比較增減(%)"))
        items.append({
            "code": code,
            "board": board,
            "bucket": bucket,
            "bucket_label": {"ai": "AI算力与散热链", "nonai": "非AI成熟/消费链", "dist": "全球渠道分销商"}[bucket],
            "name": name_cn,
            "role": role_cn,
            "subsector": mapped_sub,
            "ym": ym,
            "rev_ntd_b": rev_ntd_b,
            "mom": round(mom, 1) if mom is not None else None,
            "yoy": round(yoy, 1) if yoy is not None else None,
            "ytd_ntd_b": ytd_ntd_b,
            "ytd_yoy": round(ytd_yoy, 1) if ytd_yoy is not None else None,
        })

    if len(items) < 12:
        print("WARN: Too few Taiwan supply chain items (%d), skipping overwrite." % len(items))
        return

    ai_items = [x for x in items if x["bucket"] == "ai"]
    nonai_items = [x for x in items if x["bucket"] == "nonai"]
    dist_items = [x for x in items if x["bucket"] == "dist"]

    ai_med_yoy = safe_med([x["yoy"] for x in ai_items])
    nonai_med_yoy = safe_med([x["yoy"] for x in nonai_items])
    dist_med_yoy = safe_med([x["yoy"] for x in dist_items])
    ai_med_ytd = safe_med([x["ytd_yoy"] for x in ai_items])
    nonai_med_ytd = safe_med([x["ytd_yoy"] for x in nonai_items])
    spread_yoy = round(ai_med_yoy - nonai_med_yoy, 1) if (ai_med_yoy is not None and nonai_med_yoy is not None) else None

    latest_ym = max(ym_seen) if ym_seen else ""
    out = {
        "meta": {
            "ym": latest_ym,
            "fetchedAt": datetime.datetime.now().strftime("%Y-%m-%d %H:%M"),
            "source": "TWSE & TPEx Official OpenAPI (MOPS 公开资讯观测站一手月度营收)",
            "count": len(items),
        },
        "summary": {
            "ai_med_yoy": ai_med_yoy,
            "nonai_med_yoy": nonai_med_yoy,
            "dist_med_yoy": dist_med_yoy,
            "ai_nonai_spread_pp": spread_yoy,
            "ai_med_ytd_yoy": ai_med_ytd,
            "nonai_med_ytd_yoy": nonai_med_ytd,
            "aspeed_yoy": next((x["yoy"] for x in items if x["code"] == "5274"), None),
            "tsmc_yoy": next((x["yoy"] for x in items if x["code"] == "2330"), None),
            "kyec_yoy": next((x["yoy"] for x in items if x["code"] == "2449"), None),
        },
        "items": items,
    }

    tmp = OUT_PATH + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=2)
    os.replace(tmp, OUT_PATH)

    print("Taiwan Supply Chain (%s): %d/20 fetched in %.1fs" % (latest_ym, len(items), time.time() - t0))
    print("  AI Chain Med YoY: %+.1f%% | Non-AI Chain Med YoY: %+.1f%% | Spread: %+.1f pp | Distributors: %+.1f%%" % (
        ai_med_yoy or 0, nonai_med_yoy or 0, spread_yoy or 0, dist_med_yoy or 0
    ))
    for x in items:
        print("  [%5s] %-4s %-6s YoY=%+6s%% MoM=%+6s%% YTD=%+6s%% | %s" % (
            x["bucket"], x["code"], x["name"], x["yoy"], x["mom"], x["ytd_yoy"], x["role"]
        ))


if __name__ == "__main__":
    main()
