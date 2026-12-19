#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
WorkBuddy Standardized Factor Store & Unified Card Adapter Layer (tools/factor_store.py).

Provides two clean abstractions:
  1. CARD_REGISTRY + fetch_card_panel(dim_key, stocks, week_dates, repo):
     Unified interface to pull strict-PIT weekly factor panels directly from each card's
     data artifact (peband/data/backtest.json, fundamental/data/backtest.json,
     CCASS/data/ccass_3y.json, events/data/backtest.json, ETF/data/backtest.json, etc.).
  2. FactorStore:
     Standardized (ticker, date) -> {comp, dims...} storage in conclusion/data/factor_store/
     (manifest.json + panel_{a,hk,us}.jsonl.gz), supporting:
       - get_ticker_history(ticker, dims=None, start=None, end=None)
       - get_cross_section(date, market=None, dims=None)
       - upsert_date(date, market, rows)
       - sync_from_hist(repo)
"""
import datetime as dt
import gzip
import json
import math
import os
import sys

REPO_DEFAULT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# Declarative registry mapping each 24D dimension to its source card artifact & daily CI workflow
CARD_REGISTRY = {
    "ntm_val": {
        "card": "peband",
        "path": "peband/data/backtest.json",
        "scores_key": "scores",
        "dates_key": "dates",
        "workflow": "factor-21d-daily.yml (step 3f)",
        "scale": "score_0_100",
    },
    "fundamental": {
        "card": "fundamental",
        "path": "fundamental/data/backtest.json",
        "scores_key": "scores",
        "dates_key": "dates",
        "workflow": "fundamental-daily.yml + factor-21d-daily.yml (step 3g)",
        "scale": "z_from_score",
    },
    "ccass": {
        "card": "CCASS",
        "path": "CCASS/data/ccass_3y.json",
        "scores_key": "scores",
        "dates_key": "dates",
        "workflow": "ccass-daily-update.yml + factor-21d-daily.yml (step 3b)",
        "scale": "score_0_100",
    },
    "event_ann": {
        "card": "events",
        "path": "events/data/backtest.json",
        "scores_key": "scores",
        "dates_key": "dates",
        "workflow": "events-update.yml + factor-21d-daily.yml (step 3h)",
        "scale": "score_0_100",
    },
    "f13": {
        "card": "13F",
        "path": "13F/data/backtest.json",
        "scores_key": "scores",
        "dates_key": "dates",
        "workflow": "update-13f.yml + factor-21d-daily.yml (step 3j)",
        "scale": "score_0_100",
    },
    "jijin": {
        "card": "jijinzhongcang",
        "path": "jijinzhongcang/data/backtest.json",
        "scores_key": "scores",
        "dates_key": "dates",
        "workflow": "update-jijin.yml + factor-21d-daily.yml (step 3j)",
        "scale": "score_0_100",
    },
    "etf_flow": {
        "card": "ETF",
        "path": "ETF/data/backtest.json",
        "scores_key": "scores",
        "dates_key": "dates",
        "workflow": "etf-data-update.yml + factor-21d-daily.yml (step 3i)",
        "scale": "score_0_100",
    },
    "residual_momentum": {
        "card": "technical",
        "path": "technical/data/resmom_pead.json",
        "scores_key": "residual_momentum",
        "dates_key": "dates",
        "workflow": "factor-21d-daily.yml (step 3d)",
        "scale": "score_0_100",
    },
    "pead": {
        "card": "technical",
        "path": "technical/data/resmom_pead.json",
        "scores_key": "pead",
        "dates_key": "dates",
        "workflow": "factor-21d-daily.yml (step 3d)",
        "scale": "score_0_100",
    },
    "cov_disp": {
        "card": "revisions",
        "path": "revisions/data/cov_disp_3y.json",
        "scores_key": "scores",
        "dates_key": "dates",
        "workflow": "factor-21d-daily.yml (step 3d)",
        "scale": "score_0_100",
    },
    "hkconnect": {
        "card": "hkconnect",
        "path": "hkconnect/data/northbound.json",
        "scores_key": "scores",
        "dates_key": "dates",
        "workflow": "hkconnect-update.yml + factor-21d-daily.yml (step 3e)",
        "scale": "score_0_100",
    },
    "option": {
        "card": "option",
        "path": "option/data/hk_opt_hist.json",
        "scores_key": "scores",
        "dates_key": "dates",
        "workflow": "options-radar-data.yml + factor-21d-daily.yml (step 3b)",
        "scale": "score_0_100",
    },
    "a_margin": {
        "card": "short",
        "path": "short/data/a_margin.json",
        "scores_key": "scores",
        "dates_key": "dates",
        "workflow": "short-update.yml + factor-21d-daily.yml (step 3/7)",
        "scale": "score_0_100",
    },
    "macro_beta": {
        "card": "macro",
        "path": "macro/data/macro_beta.json",
        "scores_key": "scores",
        "dates_key": "dates",
        "workflow": "factor-21d-daily.yml (step 3/7)",
        "scale": "score_0_100",
    },
    "insider_buyback": {
        "card": "announcement",
        "path": "announcement/data/insider_buyback.json",
        "scores_key": "scores",
        "dates_key": "dates",
        "workflow": "announcement-update.yml + factor-21d-daily.yml (step 3/7)",
        "scale": "score_0_100",
    },
}


def fetch_card_panel(dim_key, stocks, week_dates, repo=REPO_DEFAULT):
    """
    Unified card adapter: fetches weekly strict-PIT factor values for `dim_key`
    aligned to `week_dates` and returns ({cid: [len(week_dates)]}, matched_count).
    """
    spec = CARD_REGISTRY.get(dim_key)
    if not spec:
        return {}, 0
    full_path = os.path.join(repo, spec["path"])
    if not os.path.exists(full_path):
        return {}, 0
    with open(full_path, "r", encoding="utf-8") as f:
        obj = json.load(f)
    src_dates = obj.get(spec["dates_key"]) or []
    src_scores = obj.get(spec["scores_key"]) or {}
    if not src_dates or not src_scores:
        return {}, 0

    dmap = {d: i for i, d in enumerate(src_dates)}
    n_w = len(week_dates)
    scale = spec.get("scale", "score_0_100")
    out = {}
    matched = 0
    for c in stocks:
        arr = src_scores.get(c)
        if not arr:
            continue
        row = [None] * n_w
        hit = False
        for wi, dts in enumerate(week_dates):
            si = dmap.get(dts)
            if si is not None and si < len(arr) and arr[si] is not None:
                v = float(arr[si])
                if not (math.isnan(v) or math.isinf(v)):
                    row[wi] = ((v - 50.0) / 15.0) if scale == "z_from_score" else v
                    hit = True
        if hit:
            out[c] = row
            matched += 1
    return out, matched


class FactorStore:
    """Standardized (ticker, date) -> {comp, dims} factor store backed by gzipped JSONL."""

    def __init__(self, repo=REPO_DEFAULT):
        self.repo = repo
        self.store_dir = os.path.join(repo, "conclusion", "data", "factor_store")
        os.makedirs(self.store_dir, exist_ok=True)

    def _panel_path(self, market):
        return os.path.join(self.store_dir, f"panel_{market.lower()}.jsonl.gz")

    def sync_from_hist(self):
        """Materialize standardized (ticker, date) JSONL.gz tables & manifest from conclusion/data/hist_*.json."""
        summ_path = os.path.join(self.repo, "conclusion", "data", "summary.json")
        summ = json.load(open(summ_path, "r", encoding="utf-8"))
        dates = summ.get("dates") or []
        schema_v = summ.get("schema_version") or "4.2.0"

        counts = {}
        dim_keys_all = set()
        for mkt in ("A", "HK", "US"):
            hpath = os.path.join(self.repo, "conclusion", "data", f"hist_{mkt.lower()}.json")
            if not os.path.exists(hpath):
                continue
            hobj = json.load(open(hpath, "r", encoding="utf-8"))
            h_dates = hobj.get("dates") or dates
            smap = hobj.get("stocks") or {}
            out_path = self._panel_path(mkt)
            n_rows = 0
            with gzip.open(out_path, "wt", encoding="utf-8", compresslevel=6) as gz:
                for ticker in sorted(smap.keys()):
                    so = smap[ticker]
                    comp_arr = so.get("comp") or []
                    dkeys = [k for k in so.keys() if k != "comp"]
                    dim_keys_all.update(dkeys)
                    for wi, dt_str in enumerate(h_dates):
                        cv = comp_arr[wi] if wi < len(comp_arr) else None
                        d_row = {}
                        for dk in dkeys:
                            arr = so[dk]
                            if wi < len(arr) and arr[wi] is not None:
                                d_row[dk] = arr[wi]
                        if cv is None and not d_row:
                            continue
                        rec = {"ticker": ticker, "market": mkt, "date": dt_str, "comp": cv, "dims": d_row}
                        gz.write(json.dumps(rec, ensure_ascii=False, separators=(",", ":")) + "\n")
                        n_rows += 1
            counts[mkt] = {
                "tickers": len(smap),
                "rows": n_rows,
                "file": f"conclusion/data/factor_store/panel_{mkt.lower()}.jsonl.gz",
                "size_kb": round(os.path.getsize(out_path) / 1024.0, 1),
            }

        manifest = {
            "schema_version": "factor-store-v1",
            "engine_schema_version": schema_v,
            "updated_at": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "date_range": [dates[0], dates[-1]] if dates else [],
            "n_dates": len(dates),
            "dimensions": sorted(dim_keys_all),
            "markets": counts,
            "card_registry": {
                k: {"card": v["card"], "path": v["path"], "workflow": v["workflow"]}
                for k, v in CARD_REGISTRY.items()
            },
        }
        mpath = os.path.join(self.store_dir, "manifest.json")
        with open(mpath, "w", encoding="utf-8") as f:
            json.dump(manifest, f, ensure_ascii=False, indent=2)
        print(f"[FactorStore] Synced manifest + 3 market (ticker, date) panels -> {self.store_dir}")
        for m, info in counts.items():
            print(f"  {m:2s}: {info['tickers']} tickers, {info['rows']} (ticker,date) rows ({info['size_kb']} KB)")
        return manifest

    def get_ticker_history(self, ticker, market=None, dims=None, start=None, end=None):
        """Return chronological list of {date, comp, dims} for a given ticker."""
        mkts = [market.upper()] if market else ["A", "HK", "US"]
        dim_set = set(dims) if dims else None
        out = []
        for m in mkts:
            p = self._panel_path(m)
            if not os.path.exists(p):
                continue
            with gzip.open(p, "rt", encoding="utf-8") as gz:
                for line in gz:
                    if f'"ticker":"{ticker}"' not in line:
                        continue
                    rec = json.loads(line)
                    if rec["ticker"] != ticker:
                        continue
                    d = rec["date"]
                    if start and d < start: continue
                    if end and d > end: continue
                    if dim_set is not None:
                        rec["dims"] = {k: v for k, v in rec["dims"].items() if k in dim_set}
                    out.append(rec)
            if out:
                break
        return out

    def get_cross_section(self, date, market=None, dims=None):
        """Return {ticker: {market, comp, dims}} cross-section for an exact date."""
        mkts = [market.upper()] if market else ["A", "HK", "US"]
        dim_set = set(dims) if dims else None
        out = {}
        needle = f'"date":"{date}"'
        for m in mkts:
            p = self._panel_path(m)
            if not os.path.exists(p):
                continue
            with gzip.open(p, "rt", encoding="utf-8") as gz:
                for line in gz:
                    if needle not in line:
                        continue
                    rec = json.loads(line)
                    if rec["date"] != date:
                        continue
                    d_map = {k: v for k, v in rec["dims"].items() if (dim_set is None or k in dim_set)}
                    out[rec["ticker"]] = {"market": rec["market"], "comp": rec["comp"], "dims": d_map}
        return out

    def upsert_date(self, date, market, rows):
        """Incrementally append or replace records for (market, date) without rebuilding prior dates."""
        p = self._panel_path(market)
        kept = []
        if os.path.exists(p):
            with gzip.open(p, "rt", encoding="utf-8") as gz:
                for line in gz:
                    if f'"date":"{date}"' not in line:
                        kept.append(line)
        for r in rows:
            rec = {"ticker": r["ticker"], "market": market.upper(), "date": date, "comp": r.get("comp"), "dims": r.get("dims") or {}}
            kept.append(json.dumps(rec, ensure_ascii=False, separators=(",", ":")) + "\n")
        with gzip.open(p, "wt", encoding="utf-8", compresslevel=6) as gz:
            gz.writelines(kept)
        return len(rows)


if __name__ == "__main__":
    fs = FactorStore()
    fs.sync_from_hist()
    # Quick self-test of query API
    sample_t = fs.get_ticker_history("00700", market="HK", dims=["ccass", "event_ann", "etf_flow", "fundamental"])
    print(f"[FactorStore Self-Test] 00700 history rows={len(sample_t)}, latest={sample_t[-1] if sample_t else None}")
    if sample_t:
        cs = fs.get_cross_section(sample_t[-1]["date"], market="HK", dims=["ccass", "etf_flow"])
        print(f"[FactorStore Self-Test] HK cross-section on {sample_t[-1]['date']}: {len(cs)} tickers")
