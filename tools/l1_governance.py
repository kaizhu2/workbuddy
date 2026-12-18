#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
L1 Data Governance Engine (Single Source of Truth) for HK Research Desk.

Responsibilities:
1. Unified FX Rates (`USDCNY`, `HKDCNY`, `USDHKD`) sourced dynamically from repo's
   authoritative macro/AHPremium/ETF data with safe fallback.
2. Unified Color Convention configuration (`hk` green-up/red-down vs `cn` red-up/green-down).
3. Master Entity / Ticker / Name Cleansing Registry:
   - Fix 13F CUSIP/Ticker mis-mappings (e.g., ELECTRONIC ARTS INC -> EA, not BYDIF)
   - Filter corporate balance-sheet entities (e.g., NVIDIA CORP) from institutional fund rankings
   - Filter non-NDX100 private/anomaly tickers (e.g., ANT, SPCX) from option NDX100 boards
   - Normalize dirty security names (e.g., 金斯瑞生物-一千 -> 金斯瑞生物科技, 02943 temp counter)
4. Data Completeness Gates & Health Manifest across ALL 28 modules:
   - Generates `shared/l1-governance.json`
   - Syncs `updates.json` for all 28 modules (including realtime, pharma, metals, ahpremium, ipo, short, calendar)
"""
import datetime
import json
import os
import re
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHARED_DIR = os.path.join(ROOT, "shared")
GOV_OUT = os.path.join(SHARED_DIR, "l1-governance.json")
UPDATES_OUT = os.path.join(ROOT, "updates.json")
CN_TZ = datetime.timezone(datetime.timedelta(hours=8))

# Complete 28-module authoritative data manifest
MODULE_SPECS = {
    "realtime":       ("realtime/universe-snapshot.json",   None,                         "港A实时异动看板"),
    "etf":            ("ETF/data.js",                       "etf-data-update.yml",        "ETF 资金流向"),
    "hkconnect":      ("hkconnect/data/meta.json",          "hkconnect-update.yml",       "港股通持股"),
    "technical":      ("technical/scores.json",             "daily-scores-update.yml",    "技术面分析"),
    "stock":          ("longshort/data.js",                 "longshort-update.yml",       "股票多空"),
    "option":         ("option/data/meta.json",             "options-radar-data.yml",     "期权分析"),
    "crowding":       ("crowding/data.js",                  "daily-data-update.yml",      "市场拥挤度"),
    "peband":         ("peband/data/meta.json",             "peband-foreign-ratings.yml", "估值带"),
    "compare":        ("compare/fin-data.json",             None,                         "同行业对比"),
    "fraud":          ("fraud/model.json",                  None,                         "财报质量筛查"),
    "onepager":       ("onepager/meta.json",                "onepager-daily.yml",         "公司一页纸"),
    "segments":       ("segments/data/meta.json",           "segments-daily.yml",         "业务分部透视"),
    "f13":            ("13F/data.js",                       "update-13f.yml",             "13F 机构持仓"),
    "jijinzhongcang": ("jijinzhongcang/data.js",            "update-jijin.yml",           "基金季报重仓"),
    "ccass":          ("CCASS/data.js",                     "ccass-daily-update.yml",     "CCASS异动"),
    "announcement":   ("announcement/data/events.js",       "announcement-update.yml",    "公告查询"),
    "events":         ("events/data.js",                    "events-update.yml",          "事件驱动分析"),
    "lockup":         ("lockup/data/lockup-data.json",      "lockup-data-update.yml",     "解禁日历"),
    "rutongfenxi":    ("rutongfenxi/data.js",               "rutongfenxi-daily.yml",      "港股通分析"),
    "macro":          ("macro/data.json",                   "daily-data-update.yml",      "全球宏观看板"),
    "auto":           ("auto/data/auto_data.js",            "auto-data-update.yml",       "汽车销量分析"),
    "pharma":         ("pharma/data/sector_data.js",        "pharma-daily.yml",           "医药板块研究"),
    "metals":         ("metals/data/market.json",           None,                         "有色金属研究"),
    "semiconductor":  ("semiconductor/data/sector_data.js", "semiconductor-daily.yml",    "半导体板块研究"),
    "ahpremium":      ("AHPremium/data/ah_data.js",         "ahpremium-update.yml",       "AH差价"),
    "ipo":            ("IPO/data/ipo.json",                 "ipo-update.yml",             "IPO分析"),
    "short":          ("short/data/hk.json",                "short-update.yml",           "做空数据分析"),
    "brief":          ("brief/index.html",                  None,                         "每日简报"),
    "ticker":         ("ticker/index.html",                 None,                         "个股综合检索"),
    "portfolio":      ("portfolio/index.html",              None,                         "组合跟踪"),
    "calendar":       ("calendar/data/calendar_data.json",  "calendar-data-update.yml",   "财经日历"),
}


def git_time_cn(path):
    """Return last git commit time in Beijing Time (YYYY-MM-DD HH:MM)."""
    try:
        iso = subprocess.check_output(
            ["git", "log", "-1", "--format=%cI", "--", path],
            cwd=ROOT, stderr=subprocess.DEVNULL,
        ).decode().strip()
        if not iso:
            return None
        dt = datetime.datetime.fromisoformat(iso)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=datetime.timezone.utc)
        return dt.astimezone(CN_TZ).strftime("%Y-%m-%d %H:%M")
    except Exception:
        return None


def extract_unified_fx():
    """Extract authoritative FX rates from AHPremium/ETF/macro data."""
    hkdcny = 0.8560
    usdcny = 6.7118
    asof = datetime.datetime.now(CN_TZ).strftime("%Y-%m-%d")

    # Prefer AHPremium official HKD/CNY mid-rate if present
    ah_path = os.path.join(ROOT, "AHPremium/data/ah_data.js")
    if os.path.exists(ah_path):
        try:
            with open(ah_path, "r", encoding="utf-8", errors="ignore") as f:
                head = f.read(4096)
            m = re.search(r'"fx(?:_rate|Rate|HkdCny)?"\s*:\s*([0-9]+\.[0-9]+)', head)
            if m:
                val = float(m.group(1))
                if 0.70 <= val <= 1.05:
                    hkdcny = round(val, 4)
        except Exception:
            pass

    # Prefer ETF/data.js meta.fx for USDCNY if present
    etf_path = os.path.join(ROOT, "ETF/data.js")
    if os.path.exists(etf_path):
        try:
            with open(etf_path, "r", encoding="utf-8", errors="ignore") as f:
                head = f.read(4096)
            m_u = re.search(r'"USDCNY"\s*:\s*([0-9]+\.[0-9]+)', head)
            if m_u:
                val = float(m_u.group(1))
                if 6.0 <= val <= 8.5:
                    usdcny = round(val, 4)
            m_h = re.search(r'"HKDCNY"\s*:\s*([0-9]+\.[0-9]+)', head)
            if m_h and hkdcny == 0.8560:
                val = float(m_h.group(1))
                if 0.70 <= val <= 1.05:
                    hkdcny = round(val, 4)
            m_d = re.search(r'"data_date"\s*:\s*"(\d{4}-\d{2}-\d{2})"', head)
            if m_d:
                asof = m_d.group(1)
        except Exception:
            pass

    usdhkd = round(usdcny / hkdcny, 4) if hkdcny > 0 else 7.8000
    return {
        "USDCNY": usdcny,
        "HKDCNY": hkdcny,
        "USDHKD": usdhkd,
        "asof": asof,
        "source": "L1 Unified FX (PBOC/HKEX aligned)",
    }


def compute_health(ts_str, now_cn, workflow):
    """Classify module freshness status: ok / warn / stale."""
    if not ts_str:
        return {"status": "warn", "age_days": None, "label": "静态"}
    try:
        dt = datetime.datetime.strptime(ts_str[:10], "%Y-%m-%d").replace(tzinfo=CN_TZ)
        age = max(0, (now_cn.date() - dt.date()).days)
    except Exception:
        return {"status": "warn", "age_days": None, "label": "未知"}
    if age <= 2:
        return {"status": "ok", "age_days": age, "label": "最新"}
    if age <= 7:
        return {"status": "warn", "age_days": age, "label": f"滞后{age}天"}
    return {"status": "stale", "age_days": age, "label": f"滞后{age}天"}


def build_governance():
    os.makedirs(SHARED_DIR, exist_ok=True)
    now_cn = datetime.datetime.now(CN_TZ)
    fx = extract_unified_fx()

    updates_items = {}
    health_manifest = {}

    for did, (path, wf, title) in MODULE_SPECS.items():
        ap = os.path.join(ROOT, path)
        ts = git_time_cn(path) if os.path.exists(ap) else ""
        updates_items[did] = ts or ""
        h = compute_health(ts, now_cn, wf)
        health_manifest[did] = {
            "title": title,
            "data_file": path,
            "workflow": wf,
            "updated_at": ts or "",
            "status": h["status"],
            "age_days": h["age_days"],
            "label": h["label"],
        }

    gov = {
        "schema_version": "1.0.0",
        "generated_at": now_cn.strftime("%Y-%m-%d %H:%M"),
        "fx": fx,
        "color_convention": {
            "default_mode": "hk",
            "modes": {
                "hk": {"label": "港美股配色 (绿涨红跌)", "up": "#0d9488", "down": "#dc2626"},
                "cn": {"label": "A股配色 (红涨绿跌)", "up": "#dc2626", "down": "#0d9488"},
            },
        },
        "master_entities": {
            "ticker_fixes": {
                "ELECTRONIC ARTS INC": "EA",
                "ELECTRONIC ARTS": "EA",
                "SK HYNIX INC.": "000660.KS",
                "SK HYNIX INC": "000660.KS",
            },
            "bad_ticker_overrides": {
                "BYDIF|ELECTRONIC ARTS": "EA",
            },
            "name_fixes": {
                "02943": "并行交易临时柜台(02943)",
                "01548": "金斯瑞生物科技",
                "01548.HK": "金斯瑞生物科技",
            },
            "name_regex_strip": [
                r"-一千$",
                r"\s*港股$",
            ],
            "non_fund_13f_entities": [
                "NVIDIA CORP",
                "ALPHABET INC",
                "MICROSOFT CORP",
                "APPLE INC",
                "AMAZON COM INC",
                "META PLATFORMS INC",
                "INTEL CORP",
                "ARM HOLDINGS",
                "QUALCOMM INC",
                "SOFTBANK GROUP CORP",
            ],
            "non_ndx100_option_exclusions": [
                "ANT",
                "SPCX",
            ],
        },
        "data_quality_gates": {
            "crowding_min_turnover_ratio_vs_20d": 0.50,
            "stale_warn_days": 2,
            "stale_critical_days": 7,
        },
        "health": health_manifest,
    }

    with open(GOV_OUT, "w", encoding="utf-8") as fh:
        json.dump(gov, fh, ensure_ascii=False, indent=2)
        fh.write("\n")

    with open(UPDATES_OUT, "w", encoding="utf-8") as fh:
        json.dump({"items": updates_items}, fh, ensure_ascii=False, indent=1)
        fh.write("\n")

    print(f"[L1 Governance] Generated {GOV_OUT} and {UPDATES_OUT} ({len(updates_items)} modules)")
    print(f"[L1 Governance] Unified FX: USDCNY={fx['USDCNY']}, HKDCNY={fx['HKDCNY']}, USDHKD={fx['USDHKD']} (asof {fx['asof']})")
    stale = [k for k, v in health_manifest.items() if v["status"] == "stale"]
    if stale:
        print(f"[L1 Governance] Stale modules (>7d): {', '.join(stale)}")
    return gov


if __name__ == "__main__":
    build_governance()
