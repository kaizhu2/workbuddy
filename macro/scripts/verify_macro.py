#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Schema & sanity gate for macro/data.json (v2.0 institutional format).
Run after fetch_data.py in daily-data-update.yml and backtest-macro.yml
so scheduled CI updates always preserve every v2.0 page, chart, and model input.
"""
import json
import sys


def main():
    path = sys.argv[1] if len(sys.argv) > 1 else "macro/data.json"
    with open(path, encoding="utf-8") as fh:
        d = json.load(fh)

    errs = []
    ind = d.get("ind") or {}
    der = d.get("derived") or {}
    cn = d.get("cn") or {}
    cni = cn.get("ind") or {}
    cnd = cn.get("derived") or {}
    bond = d.get("bond") or {}
    stock = d.get("stock") or {}
    oilf = d.get("oilFund") or {}
    qt = d.get("quad_trail") or {}

    # 1. Core + v2.0 US FRED series
    req_us = [
        "DGS2", "DGS10", "DFII10", "T10Y2Y", "BAMLH0A0HYM2", "VIXCLS",
        "WALCL", "WTREGEN", "RRPONTSYD", "WRESBAL", "PCEPILFE", "PAYEMS",
        "SAHMREALTIME", "DRTSCILM", "STLFSI4", "ISRATIO", "BUSINV",
        "PERMIT", "TOTBKCR", "DRCCLACBS", "PSAVERT", "GFDEBTN", "FYFSGDA188S", "CP",
    ]
    miss_us = [k for k in req_us if k not in ind]
    if miss_us:
        errs.append("missing US FRED series: %s" % ",".join(miss_us))

    # 2. Core + v2.0 China series & M1-M2 sign sanity
    req_cn = [
        "CN_PMI_MFG", "CN_CPI_YOY", "CN_PPI_YOY", "CN_M1_YOY", "CN_M2_YOY",
        "CN_CREDIT", "CN_CGB10", "CN_US_10Y_BP",
        "CN_EXPORTS_YOY", "CN_IMPORTS_YOY", "CN_TRADE_BAL", "CN_FAI_YOY", "CN_HOUSE_YOY",
    ]
    miss_cn = [k for k in req_cn if k not in cni]
    if miss_cn:
        errs.append("missing CN series: %s" % ",".join(miss_cn))

    m1 = (cni.get("CN_M1_YOY") or {}).get("last")
    m2 = (cni.get("CN_M2_YOY") or {}).get("last")
    m1m2 = (cnd.get("CN_M1M2_PP") or {}).get("last")
    if m1 is not None and m2 is not None and m1m2 is not None:
        if abs((m1 - m2) - m1m2) > 0.35:
            errs.append("CN_M1M2_PP sign mismatch: M1=%.2f M2=%.2f M1M2=%.2f" % (m1, m2, m1m2))

    # 3. Bonds: ACM Term Premium (not fitted yield!), MOVE, TIC, Liquidity Buffer, US/CN backtests
    tp10 = ((bond.get("us") or {}).get("US_TP10") or {}).get("last")
    if tp10 is None or not (-2.5 < tp10 < 3.0):
        errs.append("US_TP10 out of ACM Term Premium bounds: %s" % tp10)
    if not ((bond.get("us") or {}).get("US_MOVE") or {}).get("pts"):
        errs.append("missing bond.us.US_MOVE")
    if not ((bond.get("tic") or {}).get("months")):
        errs.append("missing bond.tic.months")
    elif (bond["tic"]["months"][0] or "") < "2025-01":
        errs.append("stale bond.tic: %s" % bond["tic"]["months"][0])
    for k in ("us", "cn"):
        if k not in (bond.get("bt") or {}):
            errs.append("missing bond.bt.%s" % k)

    # 4. Stocks: Breadth, SOX, CN indices, 22 GICS sectors, 3 backtests
    for k in ("US_SP500", "US_NDX", "US_RSP_SPY", "US_IWM_SPY", "US_SOX", "US_CAPE", "US_ERP"):
        if k not in (stock.get("us") or {}):
            errs.append("missing stock.us.%s" % k)
    for k in ("CN_CSI300", "CN_CHINEXT", "CN_HSI", "CN_A_PE", "CN_ERP", "CN_MARGIN"):
        if k not in (stock.get("cn") or {}):
            errs.append("missing stock.cn.%s" % k)
    for k in ("us", "cn", "hk"):
        if k not in (stock.get("bt") or {}):
            errs.append("missing stock.bt.%s" % k)
    sc = stock.get("sectors") or {}
    if len(sc.get("us") or []) < 11 or len(sc.get("cn") or []) < 11:
        errs.append("incomplete GICS sectors: us=%d cn=%d" % (len(sc.get("us") or []), len(sc.get("cn") or [])))

    # 5. Oil 3-2-1 crack spread & 12M quadrant trails
    if not (oilf.get("crack321") or {}).get("ok"):
        errs.append("missing oilFund.crack321")
    if len(qt.get("us") or []) < 6 or len(qt.get("cn") or []) < 6:
        errs.append("incomplete quad_trail: us=%d cn=%d" % (len(qt.get("us") or []), len(qt.get("cn") or [])))

    if errs:
        print("[FAIL] macro v2.0 schema check failed:", file=sys.stderr)
        for e in errs:
            print("  - " + e, file=sys.stderr)
        sys.exit(1)

    print("[OK] macro/data.json v2.0 schema verified: updated=%s series=%d stock=%d bond=%d crack=%.2f move=%.1f m1m2=%.1f" % (
        d.get("updated_cn"), (d.get("counts") or {}).get("series", 0),
        (d.get("counts") or {}).get("stock", 0), (d.get("counts") or {}).get("bond", 0),
        oilf["crack321"]["last"], bond["us"]["US_MOVE"]["last"], m1m2 or 0.0,
    ))


if __name__ == "__main__":
    main()
