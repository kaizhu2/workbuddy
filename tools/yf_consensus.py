#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Yahoo Finance 财务数据与一致预期拉取引擎 (tools/yf_consensus.py)
作为全站财务预期（Forward EPS / Forward Revenue / NTM PE / 目标价 / 评级 / 前复权收盘价）的
首选权威来源，供 compare/fetch_valforecast.py、peband、onepager 与 GitHub Actions 自动调用。

支持从 shared/universe.json 自动读取三地统一股票池（沪深300+创业板指+科创50 / 港股通ADT>1000万 / SPX500+NDX100）。
"""
import datetime
import json
import os
import re
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

import requests

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "shared" / "yf-consensus.json"
PEBAND_OUT = ROOT / "peband" / "data" / "yf-consensus.json"
PEBAND_META = ROOT / "peband" / "data" / "meta.json"
UNIVERSE_FILE = ROOT / "shared" / "universe.json"
UA = "Mozilla/5.0 (compatible; Google-Agent; +https://developers.google.com/crawling/docs/crawlers-fetchers/google-agent)"
CN_TZ = datetime.timezone(datetime.timedelta(hours=8))


def to_yf_symbol(code, mkt=None):
    """将站内代码 (00700 / 600519 / NVDA / HK:00700 / A:600519 / US:NVDA) 转为 Yahoo Finance 代码。"""
    s = str(code or "").strip().upper()
    if ":" in s:
        mkt, s = s.split(":", 1)
    if re.search(r"\.(HK|SS|SZ)$", s):
        return s
    if s.endswith(".SH"):
        return s[:-3] + ".SS"
    if mkt == "HK" or (mkt is None and s.isdigit() and len(s) <= 5):
        n = str(int(s)).zfill(4)
        return f"{n}.HK"
    if mkt == "A" or (mkt is None and s.isdigit() and len(s) == 6):
        suf = "SS" if s.startswith(("6", "9")) else "SZ"
        return f"{s}.{suf}"
    return s.replace(".", "-")


class YahooSession:
    def __init__(self):
        self.sess = requests.Session()
        self.sess.headers.update({"User-Agent": UA})
        self.crumb = None

    def ensure_crumb(self):
        if self.crumb:
            return self.crumb
        try:
            self.sess.get("https://fc.yahoo.com", timeout=10)
            r = self.sess.get("https://query2.finance.yahoo.com/v1/test/getcrumb", timeout=10)
            if r.status_code == 200 and r.text.strip():
                self.crumb = r.text.strip()
        except Exception:
            self.crumb = None
        return self.crumb

    def fetch_one(self, yf_sym):
        """抓取单只标的 Yahoo Finance 一致预期 + 核心财务指标。"""
        crumb = self.ensure_crumb()
        modules = "price,financialData,defaultKeyStatistics,earningsTrend,summaryDetail"
        url = f"https://query2.finance.yahoo.com/v10/finance/quoteSummary/{yf_sym}?modules={modules}"
        if crumb:
            url += f"&crumb={requests.utils.quote(crumb)}"
        try:
            r = self.sess.get(url, timeout=10)
            if r.status_code == 200:
                res = ((r.json().get("quoteSummary") or {}).get("result") or [None])[0]
                if res:
                    return self._normalize_summary(yf_sym, res)
        except Exception:
            pass
        return None

    @staticmethod
    def _raw(obj, key):
        v = (obj or {}).get(key)
        if isinstance(v, dict):
            return v.get("raw")
        return v

    def _normalize_summary(self, yf_sym, res):
        fd = res.get("financialData") or {}
        ks = res.get("defaultKeyStatistics") or {}
        sd = res.get("summaryDetail") or {}
        pr = res.get("price") or {}
        et = (res.get("earningsTrend") or {}).get("trend") or []

        q_est = []
        y_est = {}
        for item in et:
            per = item.get("period")
            ee = item.get("earningsEstimate") or {}
            re_ = item.get("revenueEstimate") or {}
            entry = {
                "period": per,
                "endDate": item.get("endDate"),
                "epsAvg": self._raw(ee, "avg"),
                "epsGrowth": self._raw(ee, "growth"),
                "revAvg": self._raw(re_, "avg"),
                "revGrowth": self._raw(re_, "growth"),
                "nAnalysts": self._raw(ee, "numberOfAnalysts"),
            }
            if per in ("0q", "+1q"):
                q_est.append(entry)
            elif per in ("0y", "+1y"):
                y_est[per] = entry

        return {
            "yf": yf_sym,
            "source": "Yahoo Finance",
            "currency": fd.get("financialCurrency") or sd.get("currency") or pr.get("currency") or "",
            "price": self._raw(fd, "currentPrice") or self._raw(pr, "regularMarketPrice"),
            "marketCap": self._raw(pr, "marketCap") or self._raw(sd, "marketCap"),
            "forwardPE": self._raw(ks, "forwardPE") or self._raw(sd, "forwardPE"),
            "trailingPE": self._raw(sd, "trailingPE"),
            "priceToBook": self._raw(ks, "priceToBook"),
            "priceToSales": self._raw(sd, "priceToSalesTrailing12Months"),
            "evToEbitda": self._raw(ks, "enterpriseToEbitda"),
            "forwardEps": self._raw(ks, "forwardEps"),
            "trailingEps": self._raw(ks, "trailingEps"),
            "revenueGrowth": self._raw(fd, "revenueGrowth"),
            "earningsGrowth": self._raw(fd, "earningsGrowth"),
            "roe": self._raw(fd, "returnOnEquity"),
            "grossMargin": self._raw(fd, "grossMargins"),
            "operatingMargin": self._raw(fd, "operatingMargins"),
            "freeCashflow": self._raw(fd, "freeCashflow"),
            "targetMean": self._raw(fd, "targetMeanPrice"),
            "targetHigh": self._raw(fd, "targetHighPrice"),
            "targetLow": self._raw(fd, "targetLowPrice"),
            "nAnalysts": self._raw(fd, "numberOfAnalystOpinions"),
            "recMean": self._raw(fd, "recommendationMean"),
            "recKey": fd.get("recommendationKey"),
            "quarters": q_est,
            "years": y_est,
        }


def load_universe_codes():
    codes = []
    seen = set()
    if UNIVERSE_FILE.exists():
        uni = json.loads(UNIVERSE_FILE.read_text(encoding="utf-8"))
        for x in uni.get("hk", []):
            c = str(x["code"]).zfill(5)
            if c not in seen:
                seen.add(c); codes.append(c)
        for x in uni.get("us", []):
            c = str(x["code"]).upper()
            if c not in seen:
                seen.add(c); codes.append(c)
        for x in uni.get("a", []):
            c = str(x["raw_code"]).zfill(6)
            if c not in seen:
                seen.add(c); codes.append(c)
    return codes


def build_core_cache(codes=None, max_workers=20):
    """刷新全量统一股票池的 Yahoo Finance 一致预期缓存到 shared/yf-consensus.json 及 peband/data/yf-consensus.json。"""
    if codes is None:
        codes = load_universe_codes()
        if not codes:
            codes = [
                "00700", "09988", "03690", "01810", "09618", "09888", "09999", "01211",
                "NVDA", "AAPL", "MSFT", "AMZN", "GOOGL", "META", "TSLA", "AVGO", "TSM",
                "600519", "300750", "601318", "600036", "000858", "002594", "688981",
            ]

    existing = {}
    if OUT.exists():
        try:
            existing = (json.loads(OUT.read_text(encoding="utf-8")).get("stocks") or {})
        except Exception:
            existing = {}

    ys = YahooSession()
    crumb = ys.ensure_crumb()
    print(f"[YF Consensus] Starting fetch for {len(codes)} stocks (crumb={'OK' if crumb else 'NONE'})...")
    results = dict(existing)
    fetched = 0

    def work(c):
        yf_sym = to_yf_symbol(c)
        data = ys.fetch_one(yf_sym)
        return c, data

    with ThreadPoolExecutor(max_workers=max_workers) as ex:
        futs = [ex.submit(work, c) for c in codes]
        for i, f in enumerate(as_completed(futs), 1):
            c, data = f.result()
            if data:
                results[c] = data
                fetched += 1
            if i % 300 == 0:
                print(f"  progress: {i}/{len(codes)} (fetched={fetched})")

    now_cn = datetime.datetime.now(CN_TZ).strftime("%Y-%m-%d %H:%M")
    now_utc = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    payload = {
        "source": "Yahoo Finance (quoteSummary / unified universe)",
        "generated_at": now_cn,
        "count": len(results),
        "stocks": results,
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"[YF Consensus] Updated {OUT} ({fetched} live fetched, {len(results)} total cached, {OUT.stat().st_size/1024:.0f} KB)")

    # Sync into peband/data/yf-consensus.json preserving existing peband fields (e.g. splits)
    if PEBAND_OUT.exists():
        try:
            pb = json.loads(PEBAND_OUT.read_text(encoding="utf-8"))
            pb_stocks = pb.get("stocks") or {}
            merged_new = 0
            for c, d in results.items():
                if c in pb_stocks and isinstance(pb_stocks[c], dict):
                    pb_stocks[c].update({k: v for k, v in d.items() if v is not None})
                else:
                    pb_stocks[c] = d
                    merged_new += 1
            pb["generated_at"] = now_cn
            pb["updated_utc"] = now_utc
            pb["count"] = len(pb_stocks)
            pb["stocks"] = pb_stocks
            PEBAND_OUT.write_text(json.dumps(pb, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
            print(f"[PEBand YF] Synced {PEBAND_OUT}: +{merged_new} new -> {len(pb_stocks)} total")
            if PEBAND_META.exists():
                pm = json.loads(PEBAND_META.read_text(encoding="utf-8"))
                pm["generated_at"] = now_cn
                pm["updated_utc"] = now_utc
                pm["yf_count"] = len(pb_stocks)
                pm["yf_live_fetched"] = fetched
                PEBAND_META.write_text(json.dumps(pm, ensure_ascii=False, indent=2), encoding="utf-8")
        except Exception as e:
            print(f"[PEBand YF] sync err: {e}")

    return payload


if __name__ == "__main__":
    build_core_cache()
