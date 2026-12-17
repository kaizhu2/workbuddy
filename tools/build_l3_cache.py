#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
L3 跨模块合成快照构建器 (tools/build_l3_cache.py)
从仓库现有本地数据源提炼轻量级 shared/l3-snapshot.json (< 500 KB)，供：
  - brief/index.html（每日投研晨报）
  - ticker/index.html（单股全景工作台）
  - portfolio/index.html（组合风控工作台）
极速加载（替代浏览器端下载 48MB events/data.js + 11.5MB short/data/hk.json + 9.6MB hkconnect/series.json）。
"""
import datetime
import json
import os
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "shared" / "l3-snapshot.json"
CN_TZ = datetime.timezone(datetime.timedelta(hours=8))


def load_json(rel):
    p = ROOT / rel
    if not p.exists():
        return {}
    try:
        return json.loads(p.read_text(encoding="utf-8"))
    except Exception:
        return {}


def norm_code(c):
    s = str(c or "").strip().upper()
    s = re.sub(r"\.(HK|SH|SZ|SS|US)$", "", s)
    if s.isdigit() and len(s) < 5:
        s = s.zfill(5)
    return s


def extract_si_shares(v):
    """兼容 short/data/hk.json 的 {'sh':..., 'hkd':...} 对象与纯数字两种格式。"""
    if v is None:
        return None
    if isinstance(v, dict):
        sh = v.get("sh")
        return float(sh) if sh is not None else None
    try:
        return float(v)
    except Exception:
        return None


def extract_si_hkd(v):
    if isinstance(v, dict) and v.get("hkd") is not None:
        try:
            return float(v["hkd"])
        except Exception:
            return None
    return None


def build_macro_snapshot():
    m = load_json("macro/data.json")
    if not m:
        return {}
    ind = m.get("ind") or {}
    derived = m.get("derived") or {}

    def last_ind(key):
        obj = ind.get(key)
        if not isinstance(obj, dict):
            return None
        val = obj.get("last")
        if val is None and obj.get("pts"):
            val = obj["pts"][-1][1]
        return {"v": round(float(val), 3) if val is not None else None, "d": obj.get("date") or ""}

    vix = last_ind("VIXCLS")
    us10y = last_ind("DGS10")
    real10y = last_ind("DFII10")
    t10y2y = last_ind("T10Y2Y")
    hy_oas = last_ind("BAMLH0A0HYM2")
    cpi_obj = derived.get("cpi_yoy") or {}
    cpi = {"v": round(float(cpi_obj["last"]), 2), "d": cpi_obj.get("date", "")} if cpi_obj.get("last") is not None else None

    cny_val = None
    cny = m.get("cny") or {}
    if isinstance(cny, dict) and cny.get("last") is not None:
        cny_val = round(float(cny["last"]), 4)
    elif isinstance(m.get("fx"), list):
        for x in m["fx"]:
            if "CNY" in str(x.get("en", "")).upper() or "CNY" in str(x.get("code", "")).upper():
                cny_val = x.get("price")
                break

    gold_val = None
    for x in (m.get("cmd") or []):
        if str(x.get("en", "")).lower() == "gold" or "黄金" in str(x.get("name", "")):
            gold_val = x.get("price")
            break

    # Macro regime heuristic
    vix_v = vix["v"] if vix and vix["v"] is not None else 16.0
    hy_v = hy_oas["v"] if hy_oas and hy_oas["v"] is not None else 3.5
    if vix_v >= 25 or hy_v >= 4.5:
        regime = {"tag": "Risk-Off (高波动避险)", "tone": "warn", "note": f"VIX {vix_v:.1f} / HY OAS {hy_v:.2f}%，建议压缩净敞口并防高 Beta 回撤"}
    elif vix_v >= 20 or hy_v >= 3.8:
        regime = {"tag": "Neutral-Cautious (震荡偏谨慎)", "tone": "neu", "note": f"VIX {vix_v:.1f} / HY OAS {hy_v:.2f}%，重视选股 Alpha 与对冲保护"}
    else:
        regime = {"tag": "Risk-On (低波顺周期)", "tone": "ok", "note": f"VIX {vix_v:.1f} / HY OAS {hy_v:.2f}%，风险偏好平稳"}

    return {
        "updated": m.get("updated_cn") or "",
        "regime": regime,
        "vix": vix,
        "us10y": us10y,
        "real10y": real10y,
        "t10y2y": t10y2y,
        "hy_oas": hy_oas,
        "cpi_yoy": cpi,
        "usdcny": cny_val,
        "gold": gold_val,
    }


def build_calendar_upcoming(today_iso):
    cal = load_json("calendar/data/calendar_data.json")
    evs = cal.get("events") or []
    t0 = datetime.date.fromisoformat(today_iso)
    out = []
    for e in evs:
        ds = str(e.get("date") or "")[:10]
        if len(ds) != 10:
            continue
        try:
            dd = (datetime.date.fromisoformat(ds) - t0).days
        except Exception:
            continue
        if 0 <= dd <= 14:
            out.append({
                "d": ds,
                "dd": dd,
                "cat": e.get("cat") or e.get("type") or "",
                "mkt": e.get("mkt") or e.get("market") or "",
                "title": (e.get("title") or e.get("name") or "")[:60],
                "code": e.get("code") or "",
                "imp": e.get("imp") or e.get("stars") or 0,
            })
    out.sort(key=lambda x: (x["dd"], -(x["imp"] or 0)))
    return out[:40]


def build_stocks_index():
    stocks = {}

    def touch(code, name=None):
        k = norm_code(code)
        if not k:
            return None
        if k not in stocks:
            stocks[k] = {"n": name or k}
        elif name and stocks[k].get("n") == k:
            stocks[k]["n"] = name
        return stocks[k]

    # 1. hkconnect meta + latest southbound ratio & 20d delta
    hk_meta = load_json("hkconnect/data/meta.json")
    for x in (hk_meta.get("stocks") or []):
        o = touch(x.get("c"), x.get("n"))
        if o:
            if x.get("s"):
                o["s"] = x["s"]
            if x.get("i"):
                o["i"] = x["i"]

    hk_ser = load_json("hkconnect/data/series.json")
    hk_dates = hk_ser.get("dates") or []
    hk_ratios = hk_ser.get("ratio") or {}
    if hk_dates and hk_ratios:
        for c, arr in hk_ratios.items():
            if not isinstance(arr, list) or not arr:
                continue
            last_r = next((v for v in reversed(arr) if v is not None), None)
            if last_r is None:
                continue
            prev20 = arr[-21] if len(arr) >= 21 and arr[-21] is not None else None
            o = touch(c)
            if o:
                o["hkc"] = round(float(last_r), 2)
                if prev20 is not None:
                    o["hkc20"] = round(float(last_r) - float(prev20), 2)

    # 2. short/data/hk.json — exact SI shares, SI%, HKD value, mcap(亿), latest SR%, DTC
    sh = load_json("short/data/hk.json")
    sh_names = sh.get("names") or {}
    si_last = sh.get("si_last") or {}
    si_prev = sh.get("si_prev") or {}
    mcap_map = sh.get("mcap") or {}
    px_map = sh.get("pxlast") or {}
    shares_map = sh.get("shares") or {}
    charts = sh.get("chart") or {}

    all_sh_codes = set(sh_names) | set(si_last) | set(charts)
    for c in all_sh_codes:
        o = touch(c, sh_names.get(c))
        if not o:
            continue
        px = px_map.get(c)
        if px is not None:
            o["px"] = round(float(px), 3)
        mc = mcap_map.get(c)
        if mc is not None and float(mc) > 0:
            # mcap in hk.json is raw HKD (>1e6); convert to 亿 HKD
            mc_f = float(mc)
            o["mc"] = round(mc_f / 1e8, 1) if mc_f > 1e6 else round(mc_f, 1)

        si_sh = extract_si_shares(si_last.get(c))
        si_prev_sh = extract_si_shares(si_prev.get(c))
        si_hkd = extract_si_hkd(si_last.get(c))
        tot_sh = shares_map.get(c)
        if si_sh is not None:
            o["si"] = round(si_sh / 1e4, 1)  # 万股
            if si_hkd is not None:
                o["siV"] = round(si_hkd / 1e8, 2)  # 亿港元
            if tot_sh and float(tot_sh) > 0:
                o["siPct"] = round(si_sh / float(tot_sh) * 100.0, 2)
                if si_prev_sh is not None:
                    o["siChg"] = round((si_sh - si_prev_sh) / float(tot_sh) * 100.0, 3)
            if si_prev_sh is not None:
                o["siP"] = round(si_prev_sh / 1e4, 1)

        arr = charts.get(c) or []
        if arr:
            last_sr = next((row[1] for row in reversed(arr) if len(row) > 1 and row[1] is not None), None)
            if last_sr is not None:
                o["sr"] = round(float(last_sr), 2)
            turns = [float(row[2]) for row in reversed(arr) if len(row) > 2 and row[2] and float(row[2]) > 0][:20]
            if turns and px and float(px) > 0 and si_sh is not None:
                avg_vol = (sum(turns) / len(turns)) / float(px)
                if avg_vol > 0:
                    o["dtc"] = round(si_sh / avg_vol, 1)

    # 3. events/data.js — extract up to 3 most recent key events per stock (only for stocks already in index or HK/A/US core)
    ev_path = ROOT / "events" / "data.js"
    if ev_path.exists():
        raw = ev_path.read_text(encoding="utf-8")
        eq = raw.find("=")
        if eq > 0:
            try:
                ev_obj = json.loads(raw[eq + 1:].strip().rstrip(";"))
                ev_map = ev_obj.get("events") or {}
                for c, node in ev_map.items():
                    k = norm_code(c)
                    if k not in stocks:
                        continue
                    evs = (node.get("ev") or []) if isinstance(node, dict) else []
                    if not evs:
                        continue
                    recent = sorted(evs, key=lambda x: str(x.get("d") or ""), reverse=True)[:3]
                    stocks[k]["ev"] = [[str(x.get("d") or ""), str(x.get("t") or ""), str(x.get("st") or "")[:24]] for x in recent]
            except Exception:
                pass

    # 4. compare/fin-data.json — attach cached fundamental snapshot (ROE, RevYoY, GrossMargin)
    cf = load_json("compare/fin-data.json")
    for c, rec in (cf.get("stocks") or {}).items():
        k = norm_code(c)
        if k not in stocks:
            continue
        if isinstance(rec, dict):
            val = {}
            for src_k, dst_k in [("roe", "roe"), ("revenueGrowth", "revG"), ("grossMargin", "gm"), ("netMargin", "nm")]:
                v = rec.get(src_k)
                if isinstance(v, (int, float)):
                    val[dst_k] = round(v * 100 if abs(v) <= 2 else v, 1)
            if val:
                stocks[k]["fin"] = val

    return stocks, sh.get("asof_daily") or "", sh.get("asof_si") or "", (hk_dates[-1] if hk_dates else "")


def build_l3_snapshot():
    now_cn = datetime.datetime.now(CN_TZ)
    today_iso = now_cn.strftime("%Y-%m-%d")
    macro = build_macro_snapshot()
    cal_upcoming = build_calendar_upcoming(today_iso)
    stocks, sh_daily, sh_si, hkc_asof = build_stocks_index()

    payload = {
        "generated_at": now_cn.strftime("%Y-%m-%d %H:%M"),
        "asof": {
            "short_daily": sh_daily,
            "short_si": sh_si,
            "hkconnect": hkc_asof,
            "macro": macro.get("updated") or "",
        },
        "macro": macro,
        "calendar_14d": cal_upcoming,
        "stocks": stocks,
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    sz_kb = OUT.stat().st_size / 1024
    print(f"[L3 Snapshot] Wrote {OUT} ({sz_kb:.1f} KB, {len(stocks)} stocks, {len(cal_upcoming)} upcoming cal events)")
    if "09903" in stocks:
        print("[L3 Snapshot] Sample 09903:", stocks["09903"])
    return payload


if __name__ == "__main__":
    build_l3_snapshot()
