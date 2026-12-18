#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Yahoo Finance 财务数据与一致预期拉取引擎 (tools/yf_consensus.py)
作为全站财务预期（Forward EPS / Forward Revenue / NTM PE / 目标价 / 评级 / 前复权收盘价）的
首选权威来源，供 compare/fetch_valforecast.py、peband、onepager 与 GitHub Actions 自动调用。

支持两种运行模式：
  1) 优先使用已安装的 `yfinance` 库；
  2) 若无 `yfinance`，自动降级为 Yahoo Finance v10 quoteSummary 直连（带 cookie + crumb 会话）。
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
UA = "Mozilla/5.0 (compatible; Google-Agent; +https://developers.google.com/crawling/docs/crawlers-fetchers/google-agent)"
CN_TZ = datetime.timezone(datetime.timedelta(hours=8))


def to_yf_symbol(code, mkt=None):
    """将站内代码 (00700 / 600519 / NVDA / HK:00700 / A:600519 / US:NVDA) 转为 Yahoo Finance 代码。"""
    s = str(code or "").strip().upper()
    if ":" in s:
        mkt, s = s.split(":", 1)
    if re.search(r"\.(HK|SS|SZ)$", s):
        return s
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
        """抓取单只标的 Yahoo Finance 一致预期 + 核心财务指标（优先 v10 quoteSummary 完整字段）。"""
        # 1) Direct Yahoo Finance v10 quoteSummary with crumb（含完整 quarters / years / epsTrend / financialCurrency）
        crumb = self.ensure_crumb()
        modules = "price,financialData,defaultKeyStatistics,earningsTrend,summaryDetail"
        url = f"https://query2.finance.yahoo.com/v10/finance/quoteSummary/{yf_sym}?modules={modules}"
        if crumb:
            url += f"&crumb={requests.utils.quote(crumb)}"
        try:
            r = self.sess.get(url, timeout=12)
            if r.status_code == 200:
                res = ((r.json().get("quoteSummary") or {}).get("result") or [None])[0]
                if res:
                    return self._normalize_summary(yf_sym, res)
        except Exception:
            pass

        # 2) Fallback to yfinance if installed
        try:
            import yfinance as yf  # type: ignore
            t = yf.Ticker(yf_sym)
            info = t.info or {}
            if info and (info.get("forwardEps") is not None or info.get("forwardPE") is not None or info.get("targetMeanPrice") is not None):
                return self._normalize_info(yf_sym, info)
        except Exception:
            pass
        return None

    @staticmethod
    def _raw(obj, key):
        v = (obj or {}).get(key)
        if isinstance(v, dict):
            return v.get("raw")
        return v

    def _normalize_info(self, yf_sym, info):
        return {
            "yf": yf_sym,
            "source": "Yahoo Finance",
            "currency": info.get("financialCurrency") or info.get("currency") or "",
            "price": info.get("currentPrice") or info.get("regularMarketPrice"),
            "forwardPE": info.get("forwardPE"),
            "trailingPE": info.get("trailingPE"),
            "priceToBook": info.get("priceToBook"),
            "priceToSales": info.get("priceToSalesTrailing12Months"),
            "evToEbitda": info.get("enterpriseToEbitda"),
            "forwardEps": info.get("forwardEps"),
            "trailingEps": info.get("trailingEps"),
            "revenueGrowth": info.get("revenueGrowth"),
            "earningsGrowth": info.get("earningsGrowth"),
            "roe": info.get("returnOnEquity"),
            "grossMargin": info.get("grossMargins"),
            "operatingMargin": info.get("operatingMargins"),
            "freeCashflow": info.get("freeCashflow"),
            "targetMean": info.get("targetMeanPrice"),
            "targetHigh": info.get("targetHighPrice"),
            "targetLow": info.get("targetLowPrice"),
            "nAnalysts": info.get("numberOfAnalystOpinions"),
            "recMean": info.get("recommendationMean"),
            "recKey": info.get("recommendationKey"),
        }

    def _normalize_summary(self, yf_sym, res):
        fd = res.get("financialData") or {}
        ks = res.get("defaultKeyStatistics") or {}
        sd = res.get("summaryDetail") or {}
        et = (res.get("earningsTrend") or {}).get("trend") or []

        # Extract NTM (+1y / 0y) EPS & Revenue estimates from earningsTrend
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
            "currency": fd.get("financialCurrency") or sd.get("currency") or "",
            "price": self._raw(fd, "currentPrice"),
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


def build_core_cache(codes=None, max_workers=6):
    """刷新核心股票池的 Yahoo Finance 一致预期缓存到 shared/yf-consensus.json。"""
    if codes is None:
        # Default core watchlist across HK / US / A
        codes = [
            "00700", "09988", "03690", "01810", "09618", "09888", "09999", "01211",
            "02015", "09868", "00981", "01024", "02318", "00941", "00883", "01088",
            "02899", "00939", "03968", "01299", "00005", "00388", "02269", "06160",
            "09903", "02525",
            "NVDA", "AAPL", "MSFT", "AMZN", "GOOGL", "META", "TSLA", "AVGO", "TSM",
            "AMD", "MU", "ASML", "LLY", "BABA", "PDD", "BIDU", "JD", "NTES",
            "600519", "300750", "601318", "600036", "000858", "002594", "688981",
        ]

    # Preserve existing cache entries if Yahoo rate-limits a ticker
    existing = {}
    if OUT.exists():
        try:
            existing = (json.loads(OUT.read_text(encoding="utf-8")).get("stocks") or {})
        except Exception:
            existing = {}

    ys = YahooSession()
    ys.ensure_crumb()
    results = dict(existing)
    fetched = 0

    def work(c):
        yf_sym = to_yf_symbol(c)
        data = ys.fetch_one(yf_sym)
        return c, data

    with ThreadPoolExecutor(max_workers=max_workers) as ex:
        futs = [ex.submit(work, c) for c in codes]
        for f in as_completed(futs):
            c, data = f.result()
            if data:
                results[c] = data
                fetched += 1

    now_cn = datetime.datetime.now(CN_TZ).strftime("%Y-%m-%d %H:%M")
    payload = {
        "source": "Yahoo Finance (quoteSummary / yfinance)",
        "generated_at": now_cn,
        "count": len(results),
        "stocks": results,
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(payload, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"[YF Consensus] Updated {OUT} ({fetched} live fetched, {len(results)} total cached)")
    return payload


if __name__ == "__main__":
    build_core_cache()
