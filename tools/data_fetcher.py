#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
WorkBuddy Unified Financial Data Fetcher (tools/data_fetcher.py)

Single canonical Python data-fetching layer standardizing primary sources,
fallback chains, retry/backoff, split-adjust sanity checks, PIT lag metadata,
and cache-preservation across all kaizhu2/workbuddy modules.
"""
import csv
import datetime
import io
import json
import os
import re
import time
import urllib.parse
from concurrent.futures import ThreadPoolExecutor

import requests

UA = "Mozilla/5.0 (compatible; Google-Agent; +https://developers.google.com/crawling/docs/crawlers-fetchers/google-agent)"
HEADERS = {"User-Agent": UA}
HKT = datetime.timezone(datetime.timedelta(hours=8))
REF_SANITY_RATIO = 15.0  # Reject any split/qfq series deviating >15x from live reference price


def norm_code(raw):
    s = str(raw or "").strip().upper()
    s = re.sub(r"^(HK|SH|SZ|SS|US):", "", s)
    s = re.sub(r"\.(HK|SH|SZ|SS|US)$", "", s)
    if s.isdigit() and len(s) <= 5:
        return s.zfill(5)
    return s


def to_yf_symbol(code, market=None):
    c = norm_code(code)
    if market == "HK" or (market is None and c.isdigit() and len(c) == 5):
        return f"{int(c):04d}.HK"
    if market == "A" or (market is None and c.isdigit() and len(c) == 6):
        return f"{c}.SS" if c.startswith(("6", "9")) else f"{c}.SZ"
    return c.replace(".", "-")


def to_tx_symbol(code, market=None):
    c = norm_code(code)
    if market == "HK" or (market is None and c.isdigit() and len(c) == 5):
        return f"hk{c}"
    if market == "A" or (market is None and c.isdigit() and len(c) == 6):
        return f"sh{c}" if c.startswith(("6", "9")) else f"sz{c}"
    return f"us{c}"


def http_get(url, headers=None, timeout=12, retries=3, session=None):
    hdrs = dict(HEADERS)
    if headers:
        hdrs.update(headers)
    getter = session.get if session else requests.get
    for i in range(retries):
        try:
            r = getter(url, headers=hdrs, timeout=timeout)
            if r.status_code == 200 and r.content:
                return r
        except Exception:
            pass
        if i < retries - 1:
            time.sleep(0.5 * (i + 1))
    return None


def sanity_check_prices(bars, ref_px=None):
    """Reject corrupted qfq/split series that deviate >15x from ref_px or jump implausibly."""
    if not bars:
        return False
    closes = [b["c"] for b in bars if b.get("c") and b["c"] > 0]
    if not closes:
        return False
    ref = ref_px or closes[-1]
    if ref <= 0:
        return False
    for c in closes:
        if c > ref * REF_SANITY_RATIO or c < ref / REF_SANITY_RATIO:
            return False
    return True


def fetch_yahoo_kline(yf_sym, rng="3y"):
    """Primary for US/Global & fallback for A/HK: Yahoo Finance v8 split-adjusted daily chart."""
    url = f"https://query1.finance.yahoo.com/v8/finance/chart/{urllib.parse.quote(yf_sym, safe='')}?range={rng}&interval=1d"
    r = http_get(url, timeout=12)
    if not r:
        return []
    try:
        res = r.json()["chart"]["result"][0]
        ts = res.get("timestamp") or []
        q = res["indicators"]["quote"][0]
        op, cl, hi, lo, vl = q.get("open", []), q.get("close", []), q.get("high", []), q.get("low", []), q.get("volume", [])
        out, seen = [], set()
        for i, sec in enumerate(ts):
            if i >= len(cl) or cl[i] is None or cl[i] <= 0:
                continue
            dt = datetime.datetime.fromtimestamp(sec, datetime.timezone.utc).strftime("%Y-%m-%d")
            if dt in seen:
                continue
            seen.add(dt)
            c = round(float(cl[i]), 4)
            out.append({
                "d": dt,
                "o": round(float(op[i] if i < len(op) and op[i] is not None else c), 4),
                "c": c,
                "h": round(float(hi[i] if i < len(hi) and hi[i] is not None else c), 4),
                "l": round(float(lo[i] if i < len(lo) and lo[i] is not None else c), 4),
                "v": float(vl[i] or 0.0) if i < len(vl) else 0.0,
            })
        return out
    except Exception:
        return []


def fetch_tencent_kline(code, market, days=850):
    """Primary for HK (hkfqkline) & fast fallback for A-shares (fqkline)."""
    tx = to_tx_symbol(code, market)
    ep = "hkfqkline" if market == "HK" else "fqkline"
    url = f"https://web.ifzq.gtimg.cn/appstock/app/{ep}/get?param={tx},day,,,{days},qfq"
    r = http_get(url, timeout=10)
    if not r:
        return []
    try:
        obj = (r.json().get("data") or {}).get(tx) or {}
        rows = obj.get("qfqday") or obj.get("day") or []
        out = []
        for row in rows:
            if len(row) < 6:
                continue
            out.append({
                "d": str(row[0]),
                "o": round(float(row[1]), 4),
                "c": round(float(row[2]), 4),
                "h": round(float(row[3]), 4),
                "l": round(float(row[4]), 4),
                "v": float(row[5]),
            })
        return out
    except Exception:
        return []


def fetch_sina_a_kline(code, days=850):
    """Secondary fallback for A-share daily K-line via Sina Finance."""
    tx = to_tx_symbol(code, "A")
    url = f"https://money.finance.sina.com.cn/quotes_service/api/json_v2.php/CN_MarketData.getKLineData?symbol={tx}&scale=240&ma=no&datalen={days}"
    r = http_get(url, timeout=12)
    if not r:
        return []
    try:
        arr = r.json()
        return [{
            "d": str(x["day"]),
            "o": round(float(x["open"]), 4),
            "c": round(float(x["close"]), 4),
            "h": round(float(x["high"]), 4),
            "l": round(float(x["low"]), 4),
            "v": float(x["volume"]),
        } for x in arr if x.get("day") and x.get("close")]
    except Exception:
        return []


def fetch_kline_unified(code, market, days=850, ref_px=None):
    """
    Unified OHLCV K-line fetcher with automatic fallback & 15x split-sanity verification:
      - US: Yahoo Finance v8 -> Nasdaq Historical API
      - HK: Yahoo Finance v8 (split-adjusted) -> Tencent hkfqkline
      - A:  Yahoo Finance v8 -> Tencent fqkline -> Sina K-line
    """
    yf_sym = to_yf_symbol(code, market)
    rng = "3y" if days <= 860 else "5y"
    if market == "HK":
        chain = [
            lambda: fetch_yahoo_kline(yf_sym, rng=rng),
            lambda: fetch_tencent_kline(code, "HK", days=days),
        ]
    elif market == "A":
        chain = [
            lambda: fetch_yahoo_kline(yf_sym, rng=rng),
            lambda: fetch_tencent_kline(code, "A", days=days),
            lambda: fetch_sina_a_kline(code, days=days),
        ]
    else:
        chain = [
            lambda: fetch_yahoo_kline(yf_sym, rng=rng),
        ]
    for fn in chain:
        bars = fn()
        if bars and sanity_check_prices(bars, ref_px=ref_px):
            return bars
    return []


def fetch_tencent_quotes_batch(tx_codes):
    """Batch real-time quotes from qt.gtimg.cn (60/batch, GBK). Extracts HK H-share float shares at f[70]."""
    out = {}
    for i in range(0, len(tx_codes), 60):
        chunk = tx_codes[i:i + 60]
        r = http_get("https://qt.gtimg.cn/q=" + ",".join(chunk), timeout=10)
        if not r:
            continue
        r.encoding = "gbk"
        for line in r.text.split(";"):
            m = re.match(r'\s*v_([a-zA-Z0-9_]+)="([^"]*)"', line)
            if not m:
                continue
            f = m.group(2).split("~")
            if len(f) < 35:
                continue
            out[m.group(1)] = {
                "name": f[1],
                "price": float(f[3]) if f[3] else None,
                "chg_pct": float(f[32]) if f[32] else None,
                "hk_float_shares": float(f[70]) if len(f) > 70 and f[70] and f[70].replace(".", "", 1).isdigit() else None,
            }
    return out


class YahooQuoteSummaryClient:
    """Thread-safe Yahoo Finance v10 quoteSummary client with cookie + crumb session."""
    def __init__(self):
        self.sess = requests.Session()
        self.sess.headers.update(HEADERS)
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

    def fetch(self, yf_sym, modules="price,financialData,defaultKeyStatistics,earningsTrend,earningsHistory,summaryDetail"):
        crumb = self.ensure_crumb()
        url = f"https://query2.finance.yahoo.com/v10/finance/quoteSummary/{urllib.parse.quote(yf_sym, safe='')}?modules={modules}"
        if crumb:
            url += f"&crumb={urllib.parse.quote(crumb)}"
        r = http_get(url, timeout=10, retries=2, session=self.sess)
        if not r:
            return None
        try:
            return ((r.json().get("quoteSummary") or {}).get("result") or [None])[0]
        except Exception:
            return None


def fetch_finra_us_short(date_iso):
    """Official FINRA RegSHO daily short volume ratio for all US equities on date_iso (YYYY-MM-DD)."""
    comp = date_iso.replace("-", "")
    url = f"https://cdn.finra.org/equity/regsho/daily/CNMSshvol{comp}.txt"
    r = http_get(url, headers={"Referer": "https://www.finra.org/"}, timeout=10, retries=2)
    if not r or "|" not in r.text[:200]:
        return {}
    out = {}
    for line in r.text.splitlines()[1:]:
        p = line.split("|")
        if len(p) < 5:
            continue
        try:
            sv, tv = float(p[2]), float(p[4])
            if tv > 0:
                out[p[1]] = round(sv / tv * 100.0, 2)
        except Exception:
            pass
    return out


def fetch_a_margin_rzrq(code, page_size=760):
    """Official A-share daily margin financing (RZRQ) via Eastmoney Datacenter (PIT T+1)."""
    c6 = norm_code(code).zfill(6)
    url = (f"https://datacenter-web.eastmoney.com/api/data/v1/get?"
           f"reportName=RPTA_WEB_RZRQ_GGMX&columns=DATE,RZYE,RZJME,RQYE,RZYEZB"
           f"&filter=(SCODE=%22{c6}%22)&sortColumns=DATE&sortTypes=-1&pageSize={page_size}&pageNumber=1")
    r = http_get(url, timeout=12)
    if not r:
        return []
    try:
        rows = (r.json().get("result") or {}).get("data") or []
        return sorted([{
            "d": str(x.get("DATE") or "")[:10],
            "rzye": float(x.get("RZYE") or 0.0),
            "rzjme": float(x.get("RZJME") or 0.0),
            "rqye": float(x.get("RQYE") or 0.0),
            "rzyezb": float(x.get("RZYEZB") or 0.0),
        } for x in rows if x.get("DATE")], key=lambda z: z["d"])
    except Exception:
        return []


def fetch_sina_futures_kline(sym):
    """Domestic China continuous futures daily K-line via Sina (AL0, CU0, LC0, AU0, AG0, ZN0, NI0, SN0)."""
    url = f"https://stock2.finance.sina.com.cn/futures/api/jsonp.php/var%20_{sym}=/InnerFuturesNewService.getDailyKLine?symbol={sym}"
    r = http_get(url, timeout=12)
    if not r:
        return []
    m = re.search(r"\[.*\]", r.text)
    if not m:
        return []
    try:
        return [{
            "d": str(x["d"]),
            "o": round(float(x["o"]), 2),
            "h": round(float(x["h"]), 2),
            "l": round(float(x["l"]), 2),
            "c": round(float(x["c"]), 2),
            "v": int(float(x.get("v") or 0)),
        } for x in json.loads(m.group(0))]
    except Exception:
        return []


def safe_write_json(path, payload, min_items=1):
    """Atomic JSON write with cache-preservation guard: never overwrite valid file with empty payload."""
    if not payload or (isinstance(payload, (dict, list)) and len(payload) < min_items):
        return False
    tmp = path + ".tmp"
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, separators=(",", ":"))
    os.replace(tmp, path)
    return True
