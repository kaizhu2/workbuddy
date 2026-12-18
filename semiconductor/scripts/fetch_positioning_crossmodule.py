#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Cross-Module Institutional Positioning, Short-Squeeze Risk & ETF Leverage Bridge (v3.1)
Unifies:
  1. Live Leveraged Semi ETF Crowding Gauge (SOXL / SOXS / SOXX / SMH via Yahoo Finance)
  2. US Semiconductor Short Interest, DTC & FINRA Daily Short Volume (Yahoo + repo short/data/us.json)
  3. HK Semiconductor Short Interest & Southbound HK Connect (repo short/data/hk.json + hkconnect/)
  4. Top Institutional 13F Holdings & Net Buying/Selling (repo 13F/pipeline/analytics.json)

Output: semiconductor/data/positioning.json (atomic write)
"""
import datetime
import json
import os
import time

import requests

HERE = os.path.dirname(os.path.abspath(__file__))
SEMI_ROOT = os.path.normpath(os.path.join(HERE, ".."))
REPO_ROOT = os.path.normpath(os.path.join(SEMI_ROOT, ".."))
DATA_DIR = os.path.join(SEMI_ROOT, "data")
OUT_PATH = os.path.join(DATA_DIR, "positioning.json")

UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"}


def fetch_etf_metrics():
    etfs = {}
    for sym in ["SOXX", "SMH", "SOXL", "SOXS"]:
        try:
            r = requests.get(
                "https://query1.finance.yahoo.com/v8/finance/chart/%s?range=6mo&interval=1d" % sym,
                timeout=12, headers=UA,
            )
            if r.status_code != 200:
                continue
            res = (r.json().get("chart", {}).get("result") or [None])[0]
            if not res:
                continue
            q = (res.get("indicators", {}).get("quote") or [{}])[0]
            cl = [x for x in (q.get("close") or []) if x is not None and x > 0]
            vl = q.get("volume") or []
            rcl = q.get("close") or []
            amts = []
            for c, v in zip(rcl, vl):
                if c and v and c > 0:
                    amts.append(c * v / 1e9)  # $B
            if len(cl) < 25:
                continue
            ret1m = round((cl[-1] / cl[-22] - 1.0) * 100.0, 1)
            ret3m = round((cl[-1] / cl[-64] - 1.0) * 100.0, 1) if len(cl) >= 64 else None
            avg_amt_5d = round(sum(amts[-5:]) / max(1, len(amts[-5:])), 2)
            avg_amt_20d = round(sum(amts[-20:]) / max(1, len(amts[-20:])), 2)
            etfs[sym] = {
                "last": round(cl[-1], 2),
                "ret_1m": ret1m,
                "ret_3m": ret3m,
                "amt_5d_b": avg_amt_5d,
                "amt_20d_b": avg_amt_20d,
                "vol_surge": round(avg_amt_5d / avg_amt_20d, 2) if avg_amt_20d > 0 else 1.0,
            }
        except Exception:
            pass
    # Retail leverage froth ratio: SOXL 5d avg $ turnover / SOXX 5d avg $ turnover
    soxl_ratio = None
    if "SOXL" in etfs and "SOXX" in etfs and etfs["SOXX"]["amt_5d_b"] > 0:
        soxl_ratio = round(etfs["SOXL"]["amt_5d_b"] / etfs["SOXX"]["amt_5d_b"], 2)
    return etfs, soxl_ratio


def load_us_short(univ_companies):
    """Combine Yahoo Finance short_pct/DTC with repo short/data/us.json FINRA daily short ratio."""
    us_short_path = os.path.join(REPO_ROOT, "short", "data", "us.json")
    finra_map = {}
    asof_finra = None
    if os.path.exists(us_short_path):
        try:
            u = json.load(open(us_short_path, encoding="utf-8"))
            asof_finra = u.get("asof_daily")
            chart = u.get("chart") or {}
            for sym, obj in chart.items():
                # chart[sym] may contain daily short volume ratio series
                if isinstance(obj, dict):
                    arr = obj.get("r") or obj.get("d") or []
                    vals = [x for x in arr if isinstance(x, (int, float))]
                    if vals:
                        finra_map[sym.upper()] = round(vals[-1], 1)
                elif isinstance(obj, list) and obj:
                    vals = [x for x in obj if isinstance(x, (int, float))]
                    if vals:
                        finra_map[sym.upper()] = round(vals[-1], 1)
        except Exception:
            pass

    rows = []
    for c in univ_companies:
        if c["mkt"] != "US":
            continue
        sp = c.get("short_pct")
        dtc = c.get("short_ratio")
        finra_r = finra_map.get(c["code"].upper())
        if sp is None and dtc is None and finra_r is None:
            continue
        if (sp or 0) >= 10.0 or (dtc or 0) >= 5.0:
            risk, tone = "高轧空风险", "warn"
        elif (sp or 0) >= 5.0 or (dtc or 0) >= 3.0:
            risk, tone = "中等空头", ""
        else:
            risk, tone = "正常/低拥挤", "down"
        rows.append({
            "code": c["code"],
            "name": c["name"],
            "subsector": c["subsector"],
            "short_pct": sp,
            "dtc": dtc,
            "finra_daily_r": finra_r,
            "risk": risk,
            "tone": tone,
        })
    rows.sort(key=lambda x: x["short_pct"] if x["short_pct"] is not None else -1, reverse=True)
    return rows, asof_finra


def load_hk_short():
    hk_path = os.path.join(REPO_ROOT, "short", "data", "hk.json")
    targets = [
        ("00981", "中芯国际(H)", "先进/成熟制程代工"),
        ("01347", "华虹半导体", "特色工艺代工"),
        ("00522", "ASMPT", "先进封装TCB设备"),
        ("03898", "时代电气(H)", "高压功率IGBT"),
    ]
    rows = []
    asof = None
    if not os.path.exists(hk_path):
        return rows, asof
    try:
        j = json.load(open(hk_path, encoding="utf-8"))
        asof = j.get("asof_si") or j.get("asof_daily")
        si_last = j.get("si_last") or {}
        si_prev = j.get("si_prev") or {}
        shares = j.get("shares") or {}
        px = j.get("pxlast") or {}
        for code, name, seg in targets:
            s_now_obj = si_last.get(code)
            s_prv_obj = si_prev.get(code)
            tot_sh = shares.get(code)
            p = px.get(code)
            if not s_now_obj:
                continue
            s_now = s_now_obj.get("sh") if isinstance(s_now_obj, dict) else s_now_obj
            hkd_now = s_now_obj.get("hkd") if isinstance(s_now_obj, dict) else (s_now * p if (s_now and p) else None)
            s_prv = s_prv_obj.get("sh") if isinstance(s_prv_obj, dict) else s_prv_obj
            if s_now is None:
                continue
            pct_sh = round(s_now / tot_sh * 100.0, 2) if (tot_sh and tot_sh > 0) else None
            chg_pct = round((s_now / s_prv - 1.0) * 100.0, 1) if (s_prv and s_prv > 0) else None
            val_hkd_b = round(hkd_now / 1e9, 2) if hkd_now else None
            rows.append({
                "code": code, "name": name, "seg": seg,
                "si_m": round(s_now / 1e6, 2),
                "si_pct": pct_sh,
                "si_wow": chg_pct,
                "val_hkd_b": val_hkd_b,
            })
    except Exception:
        pass
    return rows, asof


def load_13f_overlap(univ_companies):
    """Read 120-fund 13F institutional holdings & QoQ share changes from repo 13F/data.js."""
    p = os.path.join(REPO_ROOT, "13F", "data.js")
    us_set = {c["code"].upper(): c for c in univ_companies if c["mkt"] == "US"}
    if not os.path.exists(p):
        return {"lastQ": None, "nFunds": 0, "holdings": [], "by_subsector": []}
    try:
        raw_s = open(p, encoding="utf-8").read()
        j = json.loads(raw_s[raw_s.index("{"):raw_s.rindex("}") + 1])
        meta = j.get("meta") or {}
        stockQ = j.get("stockQ") or {}
        rows = []
        sub_agg = {}
        for tk, c in us_set.items():
            arr = stockQ.get(tk)
            if not arr or len(arr) < 2:
                continue
            cur = arr[-1]
            prv = arr[-2]
            if not cur or len(cur) < 2 or not cur[1]:
                continue
            sh_now, val_now = float(cur[0] or 0), float(cur[1] or 0)
            sh_prv = float(prv[0] or 0) if (prv and len(prv) >= 1) else 0.0
            sh_chg = round((sh_now / sh_prv - 1.0) * 100.0, 1) if sh_prv > 0 else None
            val_b = round(val_now / 1e9, 2)
            rows.append({
                "code": tk, "name": c["name"], "subsector": c["subsector"],
                "val_b": val_b, "sh_qoq": sh_chg,
                "dir": "13F加仓" if (sh_chg or 0) > 2.0 else ("13F减仓" if (sh_chg or 0) < -2.0 else "基本持平"),
                "tone": "up" if (sh_chg or 0) > 2.0 else ("down" if (sh_chg or 0) < -2.0 else ""),
            })
            sa = sub_agg.setdefault(c["subsector"], {"val_b": 0.0, "sh_chgs": [], "n": 0})
            sa["val_b"] += val_b
            sa["n"] += 1
            if sh_chg is not None:
                sa["sh_chgs"].append(sh_chg)
        rows.sort(key=lambda x: x["val_b"], reverse=True)
        by_sub = []
        for sub, sa in sub_agg.items():
            avg_c = round(sum(sa["sh_chgs"]) / len(sa["sh_chgs"]), 1) if sa["sh_chgs"] else 0.0
            by_sub.append({"subsector": sub, "n": sa["n"], "val_b": round(sa["val_b"], 1), "avg_sh_qoq": avg_c})
        by_sub.sort(key=lambda x: x["val_b"], reverse=True)
        return {"lastQ": meta.get("latestQ"), "nFunds": meta.get("nFunds", 120), "holdings": rows, "by_subsector": by_sub}
    except Exception:
        return {"lastQ": None, "nFunds": 0, "holdings": [], "by_subsector": []}


def main():
    t0 = time.time()
    univ_path = os.path.join(DATA_DIR, "global_universe.json")
    if not os.path.exists(univ_path):
        print("WARN: global_universe.json missing.")
        return
    univ = json.load(open(univ_path, encoding="utf-8"))
    cos = univ.get("companies", [])

    etfs, soxl_ratio = fetch_etf_metrics()
    us_short, asof_finra = load_us_short(cos)
    hk_short, asof_hk = load_hk_short()
    f13 = load_13f_overlap(cos)

    # Squeeze map by ticker for easy lookup in quant_analytics
    squeeze_map = {r["code"]: {"short_pct": r["short_pct"], "dtc": r["dtc"], "risk": r["risk"], "tone": r["tone"]} for r in us_short}

    out = {
        "meta": {
            "fetchedAt": datetime.datetime.now().strftime("%Y-%m-%d %H:%M"),
            "asof_finra": asof_finra,
            "asof_hk_si": asof_hk,
            "asof_13f": f13.get("lastQ"),
            "source": "Yahoo Finance ETF/SI + Repo Cross-Modules (short/us.json, short/hk.json, 13F/analytics.json)",
        },
        "etfs": etfs,
        "soxl_to_soxx_turnover": soxl_ratio,
        "us_short": us_short,
        "squeeze_map": squeeze_map,
        "hk_short": hk_short,
        "f13": f13,
    }

    tmp = OUT_PATH + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=2)
    os.replace(tmp, OUT_PATH)

    print("Positioning fetched in %.1fs | ETFs=%d SOXL/SOXX=%.2fx | US_Short=%d | HK_Short=%d | 13F_Stocks=%d (%s)" % (
        time.time() - t0, len(etfs), soxl_ratio or 0, len(us_short), len(hk_short),
        len(f13.get("holdings", [])), f13.get("lastQ")
    ))
    print("  Top 5 Short % US Semis:", [(r["code"], r["short_pct"], r["dtc"], r["risk"]) for r in us_short[:5]])
    print("  HK Semi Short:", [(r["code"], r["si_pct"], r["si_wow"], r["val_hkd_b"]) for r in hk_short])
    print("  13F By Subsector:", f13.get("by_subsector"))


if __name__ == "__main__":
    main()
