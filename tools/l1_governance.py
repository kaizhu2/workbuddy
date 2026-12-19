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
4. Unified Freshness & Health Manifest across ALL 32 homepage modules:
   - Multi-path latest-commit resolution (takes the newest timestamp across all data files of a module)
   - Cadence-aware freshness thresholds (`live` / `daily` / `weekly` / `manual`) shared with frontend
   - Generates `shared/l1-governance.json` and syncs `updates.json`
"""
import datetime
import json
import re
import os
import re
import subprocess

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHARED_DIR = os.path.join(ROOT, "shared")
GOV_OUT = os.path.join(SHARED_DIR, "l1-governance.json")
UPDATES_OUT = os.path.join(ROOT, "updates.json")
CN_TZ = datetime.timezone(datetime.timedelta(hours=8))

# Cadence-aware freshness thresholds (days): (ok_max_days, warn_max_days)
# - live: browser real-time quote/financial fetch (always ok)
# - daily: ok <= 3d (covers Sat/Sun weekend + Mon before close), warn <= 7d, stale > 7d
# - weekly: ok <= 8d, warn <= 15d, stale > 15d
# - manual: ok <= 7d, warn <= 14d, stale > 14d
CADENCE_THRESHOLDS = {
    "live":   (None, None),
    "daily":  (3, 7),
    "weekly": (8, 15),
    "manual": (7, 14),
}

# Complete 32-module authoritative data manifest:
#   id -> (list_of_data_paths, workflow_file_or_None, cadence, display_title)
MODULE_SPECS = {
    # 1. 投研总览 (4)
    "brief":          (["shared/l3-snapshot.json"],                                                   "updates-manifest.yml",       "daily",  "每日投研晨报"),
    "macro":          (["macro/data.json"],                                                           "daily-data-update.yml",      "daily",  "全球宏观总览"),
    "conclusion":     (["conclusion/data/summary.json"],                                              "factor-21d-daily.yml",       "daily",  "21维综合结论"),
    "ticker":         (["shared/l3-snapshot.json"],                                                   "updates-manifest.yml",       "daily",  "单股全景工作台"),
    "portfolio":      (["shared/l3-snapshot.json"],                                                   "updates-manifest.yml",       "daily",  "组合风控工作台"),
    # 2. 资金与筹码 (6)
    "realtime":       (["realtime/universe-snapshot.json"],                                           None,                         "live",   "港A实时异动"),
    "etf":            (["ETF/data.js"],                                                               "etf-data-update.yml",        "daily",  "ETF资金流向"),
    "hkconnect":      (["hkconnect/data/meta.json", "hkconnect/data/summary.json"],                   "hkconnect-update.yml",       "daily",  "港股通资金流"),
    "ccass":          (["CCASS/data.js", "CCASS/live_picks.json"],                                    "ccass-daily-update.yml",     "daily",  "CCASS筹码异动"),
    "f13":            (["13F/data.js"],                                                               "update-13f.yml",             "weekly", "13F机构持仓"),
    "jijinzhongcang": (["jijinzhongcang/data.js"],                                                    "update-jijin.yml",           "weekly", "公募季报重仓"),
    # 3. 量化与信号 (6)
    "technical":      (["technical/scores.json"],                                                     "daily-scores-update.yml",    "daily",  "技术面因子"),
    "stock":          (["longshort/data.js"],                                                         "longshort-update.yml",       "daily",  "行业多空配对"),
    "option":         (["option/data/meta.json", "option/data/anomalies.json"],                       "options-radar-data.yml",     "daily",  "期权异动雷达"),
    "short":          (["short/data/hk.json", "short/data/halfday.json", "short/data/us.json"],       "short-update.yml",           "daily",  "港美做空信号"),
    "crowding":       (["crowding/data.js"],                                                          "crowding-update.yml",        "daily",  "板块拥挤度"),
    "ahpremium":      (["AHPremium/data/ah_data.js"],                                                 "ahpremium-update.yml",       "daily",  "AH溢价套利"),
    # 4. 估值与基本面 (5)
    "fundamental":    (["fundamental/meta.json", "shared/yf-consensus.json"],                         "fundamental-daily.yml",      "daily",  "深度基本面"),
    "onepager":       (["onepager/meta.json", "onepager/data/meta.json"],                             "onepager-daily.yml",         "daily",  "个股透视一页纸"),
    "revisions":      (["revisions/data/revisions.json"],                                             "factor-21d-daily.yml",       "daily",  "预期修正动量"),
    "peband":         (["peband/data/meta.json", "peband/data/yf-consensus.json"],                    "peband-foreign-ratings.yml", "daily",  "跨市场估值带"),
    "compare":        (["compare/price-data.json", "compare/fin-data.json", "shared/yf-consensus.json"], "compare-weekly.yml",      "live",   "同业财务对比"),
    "fraud":          (["fraud/sector.json", "fraud/model.json"],                                     "fraud-weekly.yml",           "live",   "财报质量排雷"),
    # 5. 事件与日历 (6)
    "calendar":       (["calendar/data/calendar_data.json"],                                          "calendar-data-update.yml",   "daily",  "全球财经日历"),
    "announcement":   (["announcement/data/events.js"],                                               "announcement-update.yml",    "daily",  "三地公告监控"),
    "lockup":         (["lockup/data/lockup-data.json"],                                              "lockup-data-update.yml",     "daily",  "限售解禁日历"),
    "ipo":            (["IPO/data/ipo.json", "IPO/data/meta.json"],                                   "ipo-update.yml",             "daily",  "全球IPO追踪"),
    "rutongfenxi":    (["rutongfenxi/data.js"],                                                       "rutongfenxi-daily.yml",      "daily",  "港股通调整复盘"),
    "events":         (["events/data.js"],                                                            "events-update.yml",          "daily",  "事件驱动复盘"),
    # 6. 行业研究 (6)
    "semiconductor":  (["semiconductor/data/sector_data.js"],                                         "semiconductor-daily.yml",    "daily",  "半导体行业研究"),
    "internet":       (["internet/data/sector_data.js"],                                              "internet-daily.yml",         "daily",  "互联网行业研究"),
    "pharma":         (["pharma/data/sector_data.js"],                                                "pharma-daily.yml",           "daily",  "医药行业研究"),
    "consumer":       (["consumer/data/sector_data.js"],                                              "consumer-daily.yml",         "daily",  "消费行业研究"),
    "metals":         (["metals/data/sector_data.js", "metals/data/market.json", "metals/data/futures_hist.json"], "metals-daily.yml",    "daily",  "有色金属研究"),
    "auto":           (["auto/data/auto_data.js"],                                                    "auto-data-update.yml",       "daily",  "汽车行业研究"),
}



def json_payload_time(rel_path):
    """Fallback: read generated_at / updated_at / asof from JSON payload when shallow clone lacks git history."""
    p = os.path.join(ROOT, rel_path)
    if not os.path.exists(p) or not rel_path.endswith(".json"):
        return ""
    try:
        with open(p, encoding="utf-8") as fh:
            head = fh.read(4096)
        for key in ("generated_at", "updated_at", "updated", "asof"):
            m = re.search(rf'"{key}"\s*:\s*"([^"]+)"', head)
            if m and re.match(r"^202\d-\d{2}-\d{2}", m.group(1)):
                val = m.group(1).strip()
                return val[:16] if len(val) >= 16 else (val[:10] + " 00:00")
    except Exception:
        pass
    return ""

def is_shallow_repo():
    try:
        out = subprocess.check_output(
            ["git", "rev-parse", "--is-shallow-repository"],
            cwd=ROOT, stderr=subprocess.DEVNULL,
        ).decode().strip().lower()
        return out == "true"
    except Exception:
        return False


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


def latest_path_time(paths, prev_ts="", shallow=False):
    """Return the latest YYYY-MM-DD HH:MM across all data paths of a module."""
    best = ""
    if not shallow:
        for p in paths:
            ap = os.path.join(ROOT, p)
            if os.path.exists(ap):
                t = git_time_cn(p)
                if t and t > best:
                    best = t
    if prev_ts and (shallow or prev_ts > best):
        best = prev_ts
    return best


def extract_unified_fx():
    """Extract authoritative FX rates from AHPremium/ETF/macro data."""
    hkdcny = 0.8563
    usdcny = 6.7017
    asof = datetime.datetime.now(CN_TZ).strftime("%Y-%m-%d")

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
            if m_h and hkdcny == 0.8563:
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


def compute_health(ts_str, now_cn, workflow, cadence="daily"):
    """Classify module freshness status: ok / warn / stale, respecting cadence."""
    if cadence == "live":
        return {"status": "ok", "age_days": 0, "label": "实时拉取"}
    if not ts_str:
        return {"status": "warn", "age_days": None, "label": "待更新"}
    try:
        dt = datetime.datetime.strptime(ts_str[:10], "%Y-%m-%d").replace(tzinfo=CN_TZ)
        age = max(0, (now_cn.date() - dt.date()).days)
    except Exception:
        return {"status": "warn", "age_days": None, "label": "未知"}
    ok_max, warn_max = CADENCE_THRESHOLDS.get(cadence, (3, 7))
    if age <= ok_max:
        return {"status": "ok", "age_days": age, "label": "最新"}
    if age <= warn_max:
        return {"status": "warn", "age_days": age, "label": f"滞后{age}天"}
    return {"status": "stale", "age_days": age, "label": f"滞后{age}天"}


def load_existing_updates():
    if not os.path.exists(UPDATES_OUT):
        return {}
    try:
        with open(UPDATES_OUT, "r", encoding="utf-8") as fh:
            d = json.load(fh)
        return d.get("items", {}) if isinstance(d, dict) else {}
    except Exception:
        return {}


def build_governance():
    os.makedirs(SHARED_DIR, exist_ok=True)
    now_cn = datetime.datetime.now(CN_TZ)
    fx = extract_unified_fx()
    shallow = is_shallow_repo()
    prev_items = load_existing_updates()

    updates_items = {}
    health_manifest = {}

    for did, (paths, wf, cadence, title) in MODULE_SPECS.items():
        ts = latest_path_time(paths, prev_ts=prev_items.get(did, ""), shallow=shallow)
        if not ts:
            ptimes = [json_payload_time(p) for p in paths]
            ptimes = [t for t in ptimes if t]
            if ptimes:
                ts = max(ptimes)
        updates_items[did] = ts or ""
        h = compute_health(ts, now_cn, wf, cadence)
        health_manifest[did] = {
            "title": title,
            "data_file": paths[0],
            "data_files": paths,
            "workflow": wf,
            "cadence": cadence,
            "updated_at": ts or "",
            "status": h["status"],
            "age_days": h["age_days"],
            "label": h["label"],
        }

    gov = {
        "schema_version": "1.1.0",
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
            "stale_warn_days": 3,
            "stale_critical_days": 7,
            "cadence_thresholds": {
                k: {"ok_days": v[0], "warn_days": v[1]}
                for k, v in CADENCE_THRESHOLDS.items()
            },
        },
        "health": health_manifest,
    }

    with open(GOV_OUT, "w", encoding="utf-8") as fh:
        json.dump(gov, fh, ensure_ascii=False, indent=2)
        fh.write("\n")

    with open(UPDATES_OUT, "w", encoding="utf-8") as fh:
        json.dump({"items": updates_items}, fh, ensure_ascii=False, indent=1)
        fh.write("\n")

    print(f"[L1 Governance] Generated {GOV_OUT} and {UPDATES_OUT} ({len(updates_items)} modules, shallow={shallow})")
    print(f"[L1 Governance] Unified FX: USDCNY={fx['USDCNY']}, HKDCNY={fx['HKDCNY']}, USDHKD={fx['USDHKD']} (asof {fx['asof']})")
    stale = [k for k, v in health_manifest.items() if v["status"] == "stale"]
    warn = [k for k, v in health_manifest.items() if v["status"] == "warn"]
    if warn:
        print(f"[L1 Governance] Warn modules: {', '.join(warn)}")
    if stale:
        print(f"[L1 Governance] Stale modules: {', '.join(stale)}")
    return gov


if __name__ == "__main__":
    build_governance()
