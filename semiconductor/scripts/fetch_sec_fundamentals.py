#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
SEC EDGAR XBRL Quarterly Fundamental & Inventory Cycle (DIO/DSO/R&D/GM/FCF) Fetcher
Pulls authentic first-hand 10-Q/10-K XBRL facts from data.sec.gov for key US
semiconductor leaders across all 8 sub-sectors (especially Analog DIO cycle,
WFE Equipment R&D/GM/Inventory, EDA recurring margin, Materials, Compute, Storage,
Network, AI Power).
"""
import json
import os
import time
from concurrent.futures import ThreadPoolExecutor, as_completed

import requests

HERE = os.path.dirname(os.path.abspath(__file__))
DATA_DIR = os.path.normpath(os.path.join(HERE, "..", "data"))
OUT_SEC = os.path.join(DATA_DIR, "sec_fundamentals.json")

HEADERS = {"User-Agent": "SemiconductorResearchTerminal/3.0 (research@hkresearchdesk.local)"}

TARGET_TICKERS = [
    # Analog & Power (DIO cycle core!)
    "TXN", "ADI", "NXPI", "MCHP", "ON", "MPWR",
    # Equipment (WFE)
    "AMAT", "LRCX", "KLAC", "TER", "ONTO", "ACLS",
    # EDA & IP
    "SNPS", "CDNS", "KEYS", "PDFS",
    # Materials
    "ENTG", "MKSI",
    # Compute & OSAT
    "NVDA", "AVGO", "AMD", "INTC", "QCOM", "MRVL", "AMKR",
    # Storage
    "MU", "WDC", "STX",
    # Network
    "ANET", "CSCO", "LITE", "COHR", "CRDO", "ALAB",
    # AI Power
    "VRT", "ETN",
]

REV_TAGS = [
    "RevenueFromContractWithCustomerExcludingAssessedTax",
    "RevenueFromContractWithCustomerIncludingAssessedTax",
    "Revenues",
    "SalesRevenueNet",
    "SalesRevenueGoodsNet",
]
COGS_TAGS = ["CostOfGoodsAndServicesSold", "CostOfRevenue", "CostOfGoodsSold"]
GP_TAGS = ["GrossProfit"]
OP_TAGS = ["OperatingIncomeLoss"]
RD_TAGS = ["ResearchAndDevelopmentExpense", "ResearchAndDevelopmentExpenseExcludingAcquiredInProcessCost"]
INV_TAGS = ["InventoryNet", "InventoryFinishedGoodsNetOfReserves"]
AR_TAGS = ["AccountsReceivableNetCurrent", "ReceivablesNetCurrent"]
OCF_TAGS = ["NetCashProvidedByUsedInOperatingActivities"]
CAPEX_TAGS = ["PaymentsToAcquirePropertyPlantAndEquipment", "CapitalExpendituresIncurredButNotYetPaid"]
DEFERRED_TAGS = ["ContractWithCustomerLiabilityCurrent", "DeferredRevenueCurrent"]


def get_cik_map(sess):
    r = sess.get("https://www.sec.gov/files/company_tickers.json", timeout=15)
    r.raise_for_status()
    mp = {}
    for v in r.json().values():
        mp[str(v["ticker"]).upper()] = str(v["cik_str"]).zfill(10)
    return mp


def extract_quarterly_flow(us_gaap, tags):
    """Extract quarterly (~75-105 day) flow values keyed by end date YYYY-MM-DD."""
    out = {}
    for tag in tags:
        node = us_gaap.get(tag)
        if not node:
            continue
        items = (node.get("units") or {}).get("USD") or []
        for it in items:
            if it.get("form") not in ("10-Q", "10-K", "10-Q/A", "10-K/A"):
                continue
            st, en = it.get("start"), it.get("end")
            if not st or not en or it.get("val") is None:
                continue
            try:
                y1, m1, d1 = [int(x) for x in st.split("-")]
                y2, m2, d2 = [int(x) for x in en.split("-")]
                days = (y2 - y1) * 365 + (m2 - m1) * 30 + (d2 - d1)
            except Exception:
                continue
            if 70 <= days <= 110:
                filed = it.get("filed", "")
                prev = out.get(en)
                if prev is None or filed >= prev[1]:
                    out[en] = (float(it["val"]), filed)
        if len(out) >= 6:
            break
    return {k: v[0] for k, v in out.items()}


def extract_quarterly_instant(us_gaap, tags):
    """Extract balance sheet instant values keyed by end date YYYY-MM-DD."""
    out = {}
    for tag in tags:
        node = us_gaap.get(tag)
        if not node:
            continue
        items = (node.get("units") or {}).get("USD") or []
        for it in items:
            if it.get("form") not in ("10-Q", "10-K", "10-Q/A", "10-K/A"):
                continue
            en = it.get("end")
            if not en or it.get("val") is None:
                continue
            filed = it.get("filed", "")
            prev = out.get(en)
            if prev is None or filed >= prev[1]:
                out[en] = (float(it["val"]), filed)
        if len(out) >= 6:
            break
    return {k: v[0] for k, v in out.items()}


def date_to_q(d):
    y, m = int(d[:4]), int(d[5:7])
    q = (m - 1) // 3 + 1
    return "%dQ%d" % (y, q)


def fetch_one(sess, ticker, cik):
    url = "https://data.sec.gov/api/xbrl/companyfacts/CIK%s.json" % cik
    for attempt in range(3):
        try:
            r = sess.get(url, timeout=18)
            if r.status_code == 200:
                j = r.json()
                us_gaap = (j.get("facts") or {}).get("us-gaap") or {}
                rev = extract_quarterly_flow(us_gaap, REV_TAGS)
                cogs = extract_quarterly_flow(us_gaap, COGS_TAGS)
                gp = extract_quarterly_flow(us_gaap, GP_TAGS)
                op = extract_quarterly_flow(us_gaap, OP_TAGS)
                rd = extract_quarterly_flow(us_gaap, RD_TAGS)
                inv = extract_quarterly_instant(us_gaap, INV_TAGS)
                ar = extract_quarterly_instant(us_gaap, AR_TAGS)
                defrev = extract_quarterly_instant(us_gaap, DEFERRED_TAGS)

                # Build unified recent 12 quarters sorted by date
                dates = sorted(set(rev.keys()) | set(inv.keys()))
                # Keep dates >= 2022-01-01 where rev exists
                dates = [d for d in dates if d >= "2022-06-01" and d in rev][-12:]
                quarters = []
                for d in dates:
                    rv = rev.get(d)
                    cg = cogs.get(d)
                    g = gp.get(d)
                    if g is None and rv is not None and cg is not None:
                        g = rv - cg
                    if cg is None and rv is not None and g is not None:
                        cg = rv - g
                    iv = inv.get(d)
                    arv = ar.get(d)
                    opv = op.get(d)
                    rdv = rd.get(d)
                    drv = defrev.get(d)
                    gm = round(g / rv * 100.0, 1) if (g is not None and rv and rv > 0) else None
                    opm = round(opv / rv * 100.0, 1) if (opv is not None and rv and rv > 0) else None
                    rd_pct = round(rdv / rv * 100.0, 1) if (rdv is not None and rv and rv > 0) else None
                    dio = round(iv / cg * 91.25, 1) if (iv is not None and cg and cg > 0) else None
                    dso = round(arv / rv * 91.25, 1) if (arv is not None and rv and rv > 0) else None
                    quarters.append({
                        "date": d,
                        "q": date_to_q(d),
                        "rev_m": round(rv / 1e6, 1) if rv is not None else None,
                        "gm": gm,
                        "opm": opm,
                        "rd_pct": rd_pct,
                        "inv_m": round(iv / 1e6, 1) if iv is not None else None,
                        "dio": dio,
                        "dso": dso,
                        "defrev_m": round(drv / 1e6, 1) if drv is not None else None,
                    })
                # Summary latest vs 4Q ago
                latest = quarters[-1] if quarters else {}
                prev4 = quarters[-5] if len(quarters) >= 5 else (quarters[0] if quarters else {})
                dio_chg = round(latest["dio"] - prev4["dio"], 1) if (latest.get("dio") is not None and prev4.get("dio") is not None) else None
                gm_chg = round(latest["gm"] - prev4["gm"], 1) if (latest.get("gm") is not None and prev4.get("gm") is not None) else None
                return ticker, {
                    "cik": cik,
                    "entity": j.get("entityName", ticker),
                    "latest_q": latest.get("q"),
                    "latest_date": latest.get("date"),
                    "latest_dio": latest.get("dio"),
                    "dio_yoy_chg": dio_chg,
                    "latest_dso": latest.get("dso"),
                    "latest_gm": latest.get("gm"),
                    "gm_yoy_chg": gm_chg,
                    "latest_opm": latest.get("opm"),
                    "latest_rd_pct": latest.get("rd_pct"),
                    "latest_defrev_m": latest.get("defrev_m"),
                    "quarters": quarters,
                }
        except Exception:
            pass
        time.sleep(0.5 * (attempt + 1))
    return ticker, None


def main():
    t0 = time.time()
    sess = requests.Session()
    sess.headers.update(HEADERS)
    cik_map = get_cik_map(sess)
    results = {}
    failed = []
    # Respect SEC 10 req/sec rate limit cleanly with 4 workers
    with ThreadPoolExecutor(max_workers=4) as ex:
        futs = []
        for tk in TARGET_TICKERS:
            cik = cik_map.get(tk)
            if not cik:
                failed.append(tk)
                continue
            futs.append(ex.submit(fetch_one, sess, tk, cik))
        for f in as_completed(futs):
            tk, res = f.result()
            if res and res["quarters"]:
                results[tk] = res
            else:
                failed.append(tk)
    out = {
        "source": "SEC EDGAR data.sec.gov XBRL (10-Q/10-K First-Hand A-Class)",
        "count": len(results),
        "companies": results,
    }
    with open(OUT_SEC, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=2)
    print("SEC EDGAR fetched: %d / %d (failed: %s) in %.1fs" % (len(results), len(TARGET_TICKERS), failed, time.time() - t0))
    for tk in ["TXN", "ADI", "MCHP", "ON", "NXPI", "MPWR", "KLAC", "LRCX", "SNPS", "CDNS", "ENTG", "NVDA", "MU"]:
        r = results.get(tk)
        if r:
            print("  %-5s q=%s DIO=%s (YoY %s) GM=%s%% R&D=%s%% DefRev=$%sM" % (
                tk, r["latest_q"], r["latest_dio"], r["dio_yoy_chg"], r["latest_gm"], r["latest_rd_pct"], r["latest_defrev_m"]
            ))


if __name__ == "__main__":
    main()
