#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Fetch 3-year China & US macro indicators + market benchmarks (CSI 300, HSI, SPY) + A-share OHLCV cache."""
import concurrent.futures
import csv
import datetime
import io
import json
import os
import sys
import urllib.parse
import urllib.request

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, REPO)
from tools.data_fetcher import UA, fetch_kline_unified, safe_write_json

HKT = datetime.timezone(datetime.timedelta(hours=8))
START_ISO = (datetime.datetime.now(HKT).date() - datetime.timedelta(days=365 * 3 + 90)).isoformat()


def http_get(url, timeout=15):
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read().decode("utf-8", errors="ignore")


def fetch_yf_daily(sym, rng="3y"):
    u = f"https://query1.finance.yahoo.com/v8/finance/chart/{urllib.parse.quote(sym)}?range={rng}&interval=1d"
    j = json.loads(http_get(u))
    res = j["chart"]["result"][0]
    ts = res.get("timestamp") or []
    closes = ((res.get("indicators") or {}).get("quote") or [{}])[0].get("close") or []
    out = []
    for t, c in zip(ts, closes):
        if c is not None and c > 0:
            dt = datetime.datetime.fromtimestamp(t, tz=datetime.timezone.utc).strftime("%Y-%m-%d")
            out.append([dt, round(float(c), 4)])
    return out


def fetch_tencent_idx(code="sh000300", days=900):
    u = f"https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param={code},day,,,{days},qfq"
    j = json.loads(http_get(u))
    node = (j.get("data") or {}).get(code) or {}
    bars = node.get("day") or node.get("qfqday") or []
    return [[str(b[0])[:10], round(float(b[2]), 4)] for b in bars if len(b) >= 3 and float(b[2]) > 0]


def fetch_fred_csv(sid, cosd="2023-06-01"):
    txt = http_get(f"https://fred.stlouisfed.org/graph/fredgraph.csv?id={sid}&cosd={cosd}")
    out = []
    for r in csv.reader(io.StringIO(txt)):
        if len(r) == 2 and r[0] != "DATE" and r[0] != "observation_date" and r[1] not in ("", "."):
            try:
                out.append([r[0][:10], float(r[1])])
            except ValueError:
                pass
    return out


def fetch_em_table(report_name, cols, page_size=1000, sort_col="REPORT_DATE"):
    u = (
        f"https://datacenter-web.eastmoney.com/api/data/v1/get"
        f"?reportName={report_name}&columns={cols}&pageNumber=1&pageSize={page_size}"
        f"&sortColumns={sort_col}&sortTypes=-1"
    )
    j = json.loads(http_get(u, timeout=20))
    return (j.get("result") or {}).get("data") or []


def main():
    os.makedirs(os.path.join(REPO, "macro", "data"), exist_ok=True)
    os.makedirs(os.path.join(REPO, "shared"), exist_ok=True)
    os.makedirs(os.path.join(REPO, "conclusion", "data"), exist_ok=True)

    # 1. Benchmarks
    print("[Benchmarks] Fetching sh000300, ^HSI, SPY...")
    bench = {
        "generated_at": datetime.datetime.now(HKT).strftime("%Y-%m-%d %H:%M"),
        "A": fetch_tencent_idx("sh000300", 920),
        "HK": fetch_yf_daily("^HSI", "5y"),
        "US": fetch_yf_daily("SPY", "5y"),
    }
    safe_write_json(os.path.join(REPO, "shared", "benchmarks_3y.json"), bench, min_items=3)
    for k in ("A", "HK", "US"):
        print(f"  {k}: {len(bench[k])} bars ({bench[k][0][0]}..{bench[k][-1][0]})")

    # 2. China & US Macro (3Y complete coverage)
    print("[Macro] Fetching China macro (CN10Y, PMI, M1/M2, CPI/PPI, USDCNY) + US macro (VIX, HYG/LQD, 10Y-3M, DFII10)...")
    cn_bond = fetch_em_table("RPTA_WEB_TREASURYYIELD", "SOLAR_DATE,EMM00166466,EMG00001310", 950, "SOLAR_DATE")
    cn10y = sorted([[r["SOLAR_DATE"][:10], float(r["EMM00166466"])] for r in cn_bond if r.get("EMM00166466") is not None])
    us10y_em = sorted([[r["SOLAR_DATE"][:10], float(r["EMG00001310"])] for r in cn_bond if r.get("EMG00001310") is not None])
    cn_us_spread = sorted([[r["SOLAR_DATE"][:10], round(float(r["EMM00166466"]) - float(r["EMG00001310"]), 4)]
                           for r in cn_bond if r.get("EMM00166466") is not None and r.get("EMG00001310") is not None])

    pmi_rows = fetch_em_table("RPT_ECONOMY_PMI", "REPORT_DATE,MAKE_INDEX,NMAKE_INDEX", 60)
    pmi_mfg = sorted([[r["REPORT_DATE"][:10], float(r["MAKE_INDEX"])] for r in pmi_rows if r.get("MAKE_INDEX") is not None])
    pmi_svc = sorted([[r["REPORT_DATE"][:10], float(r["NMAKE_INDEX"])] for r in pmi_rows if r.get("NMAKE_INDEX") is not None])

    m_rows = fetch_em_table("RPT_ECONOMY_CURRENCY_SUPPLY", "REPORT_DATE,BASIC_CURRENCY_SAME,CURRENCY_SAME", 60)
    m1_m2 = sorted([[r["REPORT_DATE"][:10], round(float(r["CURRENCY_SAME"]) - float(r["BASIC_CURRENCY_SAME"]), 3)]
                    for r in m_rows if r.get("BASIC_CURRENCY_SAME") is not None and r.get("CURRENCY_SAME") is not None])
    m2_yoy = sorted([[r["REPORT_DATE"][:10], float(r["BASIC_CURRENCY_SAME"])] for r in m_rows if r.get("BASIC_CURRENCY_SAME") is not None])

    cpi_rows = fetch_em_table("RPT_ECONOMY_CPI", "REPORT_DATE,NATIONAL_SAME", 60)
    ppi_rows = fetch_em_table("RPT_ECONOMY_PPI", "REPORT_DATE,BASE_SAME", 60)
    cpi_map = {r["REPORT_DATE"][:10]: float(r["NATIONAL_SAME"]) for r in cpi_rows if r.get("NATIONAL_SAME") is not None}
    ppi_map = {r["REPORT_DATE"][:10]: float(r["BASE_SAME"]) for r in ppi_rows if r.get("BASE_SAME") is not None}
    ppi_cpi = sorted([[d, round(ppi_map[d] - cpi_map[d], 3)] for d in sorted(set(cpi_map) & set(ppi_map))])

    cny_fx = fetch_yf_daily("CNY=X", "5y")
    vix = fetch_yf_daily("^VIX", "5y")
    hyg = dict(fetch_yf_daily("HYG", "5y"))
    lqd = dict(fetch_yf_daily("LQD", "5y"))
    hyg_lqd = sorted([[d, round(hyg[d] / lqd[d], 5)] for d in sorted(set(hyg) & set(lqd)) if lqd[d] > 0])
    tnx = dict(fetch_yf_daily("^TNX", "5y"))
    irx = dict(fetch_yf_daily("^IRX", "5y"))
    t10y3m = sorted([[d, round(tnx[d] - irx[d], 4)] for d in sorted(set(tnx) & set(irx))])
    dfii10 = fetch_fred_csv("DFII10", "2023-06-01")

    macro_out = {
        "generated_at": datetime.datetime.now(HKT).strftime("%Y-%m-%d %H:%M"),
        "pit_rules": {
            "daily_cn": "T+1 (strictly < dt)",
            "daily_us": "T+1 (strictly < dt)",
            "cn_pmi": "monthly report_date + 35d (approx next-month 1st-5th release)",
            "cn_m1_m2": "monthly report_date + 45d (approx next-month 10th-15th release)",
            "cn_ppi_cpi": "monthly report_date + 40d (approx next-month 9th-12th release)",
        },
        "china": {
            "cn10y": cn10y,
            "cn_us_spread": cn_us_spread,
            "cny_fx": cny_fx,
            "pmi_mfg": pmi_mfg,
            "pmi_svc": pmi_svc,
            "m1_m2_gap": m1_m2,
            "m2_yoy": m2_yoy,
            "ppi_cpi_gap": ppi_cpi,
        },
        "us": {
            "vix": vix,
            "hyg_lqd": hyg_lqd,
            "t10y3m": t10y3m,
            "dfii10": dfii10,
            "us10y": us10y_em,
        },
    }
    safe_write_json(os.path.join(REPO, "macro", "data", "china_us_macro_3y.json"), macro_out, min_items=3)
    print(f"  CN: cn10y={len(cn10y)}, pmi={len(pmi_mfg)}, m1_m2={len(m1_m2)}, ppi_cpi={len(ppi_cpi)}, cny={len(cny_fx)}")
    print(f"  US: vix={len(vix)}, hyg_lqd={len(hyg_lqd)}, t10y3m={len(t10y3m)}, dfii10={len(dfii10)}")

    # 3. Cache A-share 3Y daily OHLCV (with high/low/open/close/vol for PEAD!)
    uni = json.load(open(os.path.join(REPO, "shared", "universe.json"), encoding="utf-8"))
    a_list = uni["a"]
    print(f"[A-share OHLCV] Fetching 3y daily bars for {len(a_list)} stocks...")

    def one(item):
        code = item["raw_code"]
        bars = fetch_kline_unified(code, "A", days=900)
        out = [
            [b["d"], round(float(b.get("o") or b["c"]), 4), round(float(b["c"]), 4), round(float(b.get("v") or 0.0) * float(b["c"]), 2)]
            for b in bars if b["d"] >= START_ISO and b.get("c", 0) > 0
        ]
        return code, out

    a_cache = {}
    with concurrent.futures.ThreadPoolExecutor(max_workers=24) as ex:
        for code, seq in ex.map(one, a_list):
            if seq:
                a_cache[code] = seq
    safe_write_json(os.path.join(REPO, "conclusion", "data", "_a_ohlcv_cache.json"), a_cache, min_items=100)
    print(f"[A-share OHLCV] Cached {len(a_cache)}/{len(a_list)} stocks.")


if __name__ == "__main__":
    main()
