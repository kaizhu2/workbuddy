#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
WorkBuddy Multi-Card Unified PIT Scoring Interface (tools/factor_api.py)

Usage:
    from tools.factor_api import FactorAPI
    api = FactorAPI()
    res = api.get_score("00700", "2026-12-18")
    hist = api.get_history("NVDA", start="2024-01-01", end="2026-12-18")

CLI:
    python3 tools/factor_api.py 00700 2026-12-18
    python3 tools/factor_api.py 600519.SH 2025-06-30
"""
import json
import os
import re
import sys

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA_DIR = os.path.join(REPO, "conclusion", "data")


def normalize_ticker(ticker):
    s = str(ticker or "").strip().upper()
    s = re.sub(r"^(HK|SH|SZ|SS|US):", "", s)
    s = re.sub(r"\.(HK|SH|SZ|SS|US)$", "", s)
    if s.isdigit() and len(s) <= 5:
        return s.zfill(5)
    return s


class FactorAPI:
    def __init__(self, data_dir=DATA_DIR):
        self.data_dir = data_dir
        self._summary = None
        self._stock_map = None
        self._hist_cache = {}

    def _ensure_summary(self):
        if self._summary is None:
            p = os.path.join(self.data_dir, "summary.json")
            self._summary = json.load(open(p, encoding="utf-8"))
            self._stock_map = {r["c"]: r for r in self._summary.get("stocks", [])}
        return self._summary

    def _load_hist(self, market):
        mk = market.upper()
        if mk not in self._hist_cache:
            p = os.path.join(self.data_dir, f"hist_{mk.lower()}.json")
            self._hist_cache[mk] = json.load(open(p, encoding="utf-8"))
        return self._hist_cache[mk]

    def get_score(self, ticker, date=None):
        """Return PIT scores for `ticker` as of `date` (YYYY-MM-DD, strictly <= date)."""
        summ = self._ensure_summary()
        cid = normalize_ticker(ticker)
        meta = self._stock_map.get(cid)
        if not meta:
            return {"error": f"Ticker {ticker} (normalized={cid}) not in unified 1,501-stock universe"}

        dates = summ["dates"]
        target_date = str(date)[:10] if date else dates[-1]
        # Binary search latest date <= target_date
        lo, hi, idx = 0, len(dates) - 1, -1
        while lo <= hi:
            mid = (lo + hi) // 2
            if dates[mid] <= target_date:
                idx = mid
                lo = mid + 1
            else:
                hi = mid - 1
        if idx < 0:
            return {"error": f"No PIT data available on or before {target_date} (earliest={dates[0]})"}

        hist = self._load_hist(meta["m"])
        st = (hist.get("stocks") or {}).get(cid) or {}
        dim_meta = {d["key"]: d for d in summ["dimensions"]}
        scores = {}
        for dk, arr in st.items():
            if dk == "comp":
                continue
            val = arr[idx] if idx < len(arr) else None
            if val is not None:
                dm = dim_meta.get(dk, {})
                scores[dk] = {
                    "score": val,
                    "name": dm.get("name", dk),
                    "card": dm.get("card", ""),
                    "freq": dm.get("freq", ""),
                    "lag": dm.get("lag", ""),
                }
        comp = st.get("comp", [None])[idx] if st.get("comp") and idx < len(st["comp"]) else None
        return {
            "ticker": cid,
            "display_code": meta["dc"],
            "name": meta["n"],
            "market": meta["m"],
            "sector": meta["s"],
            "requested_date": target_date,
            "pit_asof_date": dates[idx],
            "composite_score": comp,
            "active_dimensions": len(scores),
            "scores": scores,
        }

    def get_history(self, ticker, start=None, end=None, dims=None):
        """Return 3-year PIT score time series for `ticker`."""
        summ = self._ensure_summary()
        cid = normalize_ticker(ticker)
        meta = self._stock_map.get(cid)
        if not meta:
            return {"error": f"Ticker {ticker} not found"}
        hist = self._load_hist(meta["m"])
        dates = hist["dates"]
        st = (hist.get("stocks") or {}).get(cid) or {}
        idxs = [i for i, d in enumerate(dates) if (not start or d >= start) and (not end or d <= end)]
        out_series = {}
        keys = dims if dims else list(st.keys())
        for k in keys:
            if k in st:
                out_series[k] = [st[k][i] for i in idxs]
        return {
            "ticker": cid,
            "name": meta["n"],
            "market": meta["m"],
            "dates": [dates[i] for i in idxs],
            "series": out_series,
        }


if __name__ == "__main__":
    api = FactorAPI()
    t = sys.argv[1] if len(sys.argv) > 1 else "00700"
    d = sys.argv[2] if len(sys.argv) > 2 else None
    print(json.dumps(api.get_score(t, d), ensure_ascii=False, indent=2))
