#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
SEC EDGAR XBRL Quarterly Fundamental, Inventory Cycle & CapEx Discipline Fetcher (v3.1)
Pulls authentic first-hand 10-Q/10-K XBRL facts from data.sec.gov for 38 US
semiconductor leaders + 2 global channel distributors (ARW Arrow, AVT Avnet):
  - Revenue, Gross Margin, Operating Margin, R&D Intensity
  - Working Capital Cycle: DIO (Inventory Days) & DSO (Receivable Days)
  - Visibility: Deferred Revenue / Contract Liability
  - v3.1 NEW: CapEx / Depreciation Ratio (Supply Overheating Gauge!),
              FCF Margin & Cash Conversion, SBC % of Revenue!

Output: semiconductor/data/sec_fundamentals.json (atomic write)
"""
import datetime
import json
import os
import time
from concurrent.futures import ThreadPoolExecutor, as_completed

import requests

HERE = os.path.dirname(os.path.abspath(__file__))
DATA_DIR = os.path.normpath(os.path.join(HERE, "..", "data"))
OUT_SEC = os.path.join(DATA_DIR, "sec_fundamentals.json")

HEADERS = {"User-Agent": "SemiconductorResearchTerminal/3.1 (research@hkresearchdesk.local)"}

TARGET_TICKERS = [
    # Analog & Power OEMs (DIO cycle core!)
    "TXN", "ADI", "NXPI", "MCHP", "ON", "MPWR",
    # Global Channel Distributors (Lead Analog OEMs by 1-2 quarters!)
    "ARW", "AVT",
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
NI_TAGS = ["NetIncomeLoss"]
RD_TAGS = ["ResearchAndDevelopmentExpense", "ResearchAndDevelopmentExpenseExcludingAcquiredInProcessCost"]
INV_TAGS = ["InventoryNet", "InventoryFinishedGoodsNetOfReserves"]
AR_TAGS = ["AccountsReceivableNetCurrent", "ReceivablesNetCurrent"]
OCF_TAGS = ["NetCashProvidedByUsedInOperatingActivities"]
CAPEX_TAGS = ["PaymentsToAcquirePropertyPlantAndEquipment", "PaymentsToAcquireProductiveAssets"]
DA_TAGS = ["DepreciationDepletionAndAmortization", "DepreciationAndAmortization", "Depreciation"]
SBC_TAGS = ["ShareBasedCompensation", "AllocatedShareBasedCompensationExpense"]
DEFERRED_TAGS = ["ContractWithCustomerLiabilityCurrent", "DeferredRevenueCurrent"]


def get_cik_map(sess):
    r = sess.get("https://www.sec.gov/files/company_tickers.json", timeout=15)
    r.raise_for_status()
    mp = {}
    for v in r.json().values():
        mp[str(v["ticker"]).upper()] = str(v["cik_str"]).zfill(10)
    return mp


def extract_flow(us_gaap, tags, min_days=70, max_days=110):
    """Extract flow values within a duration window keyed by end date YYYY-MM-DD."""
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
            if min_days <= days <= max_days:
                filed = it.get("filed", "")
                prev = out.get(en)
                if prev is None or filed >= prev[1]:
                    out[en] = (float(it["val"]), filed)
        if len(out) >= 4:
            break
    return {k: v[0] for k, v in out.items()}


def extract_instant(us_gaap, tags):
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


def latest_val(mp):
    if not mp:
        return None
    return mp[max(mp.keys())]


def fetch_one(sess, ticker, cik):
    url = "https://data.sec.gov/api/xbrl/companyfacts/CIK%s.json" % cik
    for attempt in range(3):
        try:
            r = sess.get(url, timeout=18)
            if r.status_code == 200:
                j = r.json()
                us_gaap = (j.get("facts") or {}).get("us-gaap") or {}
                rev = extract_flow(us_gaap, REV_TAGS, 70, 110)
                cogs = extract_flow(us_gaap, COGS_TAGS, 70, 110)
                gp = extract_flow(us_gaap, GP_TAGS, 70, 110)
                op = extract_flow(us_gaap, OP_TAGS, 70, 110)
                rd = extract_flow(us_gaap, RD_TAGS, 70, 110)
                inv = extract_instant(us_gaap, INV_TAGS)
                ar = extract_instant(us_gaap, AR_TAGS)
                defrev = extract_instant(us_gaap, DEFERRED_TAGS)

                # Annual (10-K ~350-380d) cash flow & CapEx/D&A discipline ratios
                rev_fy = extract_flow(us_gaap, REV_TAGS, 340, 385)
                ni_fy = extract_flow(us_gaap, NI_TAGS, 340, 385)
                ocf_fy = extract_flow(us_gaap, OCF_TAGS, 340, 385)
                capex_fy = extract_flow(us_gaap, CAPEX_TAGS, 340, 385)
                da_fy = extract_flow(us_gaap, DA_TAGS, 340, 385)
                sbc_fy = extract_flow(us_gaap, SBC_TAGS, 340, 385)

                # Compute latest annual discipline ratios
                capex_v = latest_val(capex_fy)
                da_v = latest_val(da_fy)
                ocf_v = latest_val(ocf_fy)
                rev_v_fy = latest_val(rev_fy)
                ni_v_fy = latest_val(ni_fy)
                sbc_v = latest_val(sbc_fy)

                capex_to_da = round(abs(capex_v) / da_v, 2) if (capex_v is not None and da_v and da_v > 0) else None
                capex_intensity = round(abs(capex_v) / rev_v_fy * 100.0, 1) if (capex_v is not None and rev_v_fy and rev_v_fy > 0) else None
                fcf_v = (ocf_v - abs(capex_v)) if (ocf_v is not None and capex_v is not None) else None
                fcf_margin = round(fcf_v / rev_v_fy * 100.0, 1) if (fcf_v is not None and rev_v_fy and rev_v_fy > 0) else None
                fcf_conv = round(fcf_v / ni_v_fy * 100.0, 0) if (fcf_v is not None and ni_v_fy and ni_v_fy > 0) else None
                sbc_pct = round(sbc_v / rev_v_fy * 100.0, 1) if (sbc_v is not None and rev_v_fy and rev_v_fy > 0) else None

                dates = sorted(set(rev.keys()) | set(inv.keys()))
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
                    "capex_to_da": capex_to_da,
                    "capex_intensity": capex_intensity,
                    "fcf_margin": fcf_margin,
                    "fcf_conv": fcf_conv,
                    "sbc_pct": sbc_pct,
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

    if len(results) < 20:
        print("WARN: Too few SEC records (%d), keeping previous file." % len(results))
        return

    out = {
        "source": "SEC EDGAR data.sec.gov XBRL (10-Q/10-K First-Hand A-Class, v3.1)",
        "fetchedAt": datetime.datetime.now().strftime("%Y-%m-%d %H:%M"),
        "count": len(results),
        "companies": results,
    }
    tmp = OUT_SEC + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=2)
    os.replace(tmp, OUT_SEC)

    print("SEC EDGAR fetched: %d / %d (failed: %s) in %.1fs" % (len(results), len(TARGET_TICKERS), failed, time.time() - t0))
    for tk in ["ARW", "AVT", "TXN", "ADI", "MCHP", "ON", "MU", "KLAC", "LRCX", "SNPS", "INTC"]:
        r = results.get(tk)
        if r:
            print("  %-5s q=%s DIO=%s(YoY %s) CapEx/DA=%sx FCFm=%s%% SBC=%s%%" % (
                tk, r["latest_q"], r["latest_dio"], r["dio_yoy_chg"], r["capex_to_da"], r["fcf_margin"], r["sbc_pct"]
            ))


if __name__ == "__main__":
    main()
