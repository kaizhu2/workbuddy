"""
Options radar data pipeline.

Sources
-------
HK  : HKEX daily derivatives reports (dqeYYMMDD.zip stock options,
      hsio/hhio/htio/mhioYYMMDD.zip index options) + HKEX contract-size table.
      Each report carries, per contract: expiry, strike, C/P, settlement price,
      IV%, day volume, open interest and change in open interest.
US  : Nasdaq public option chain API for China / HK ADRs with market cap >= USD 500m.
      Per contract: last, bid, ask, volume, open interest. IV solved from mid price.

Outputs (static JSON consumed by the browser)
---------------------------------------------
data/meta.json, data/universe.json, data/anomalies.json, data/backtest.json,
data/chains/<id>.json
"""
import csv
import io
import json
import math
import os
import re
import statistics
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone

import requests

import history as HIST
import ivfactors as F
import oi_snapshot as OI

CALIB = {"base_up": 0.5, "base_mean": 0.0, "buckets": {}, "window": None}

# radar groups: China assets (HK + China ADRs), Nasdaq-100 members, chain-only, index
GROUP_CN, GROUP_NDX, GROUP_SPX, GROUP_IDX = "cn", "ndx", "spx", "idx"

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, "data")
CHAINS = os.path.join(DATA, "chains")

UA = os.environ.get(
    "OPT_HTTP_UA",
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
)
H = {"User-Agent": UA, "Accept-Language": "en-US,en;q=0.9,zh-CN;q=0.8"}
HJ = {
    "User-Agent": UA,
    "Accept": "application/json, text/plain, */*",
    "Accept-Language": "en-US,en;q=0.9",
    "Origin": "https://www.nasdaq.com",
    "Referer": "https://www.nasdaq.com/",
}
try:
    from curl_cffi import requests as _CFFI_REQ
except Exception:
    _CFFI_REQ = None

HKEX = "https://www.hkex.com.hk/eng/stat/dmstat/dayrpt"
HKEX_CLASS_XLSX = ("https://www.hkex.com.hk/-/media/HKEX-Market/Products/Listed-Derivatives/"
                   "Single-Stock/Stock-Options/The-List-of-Stock-Option-Classes-Available-"
                   "for-Trading_20261113.xlsx")

SESSION = requests.Session()
SESSION.headers.update(H)
CACHE = os.path.join(os.path.dirname(ROOT), ".cache")
os.makedirs(CACHE, exist_ok=True)


def cache_path(name):
    return os.path.join(CACHE, name)


def cache_get(name, ttl_h=8):
    p = cache_path(name)
    if not os.path.exists(p):
        return None
    if time.time() - os.path.getmtime(p) > ttl_h * 3600:
        return None
    try:
        with open(p, encoding="utf-8") as f:
            return json.load(f)
    except Exception:                                             # noqa: BLE001
        return None


def cache_put(name, obj):
    try:
        with open(cache_path(name), "w", encoding="utf-8") as f:
            json.dump(obj, f)
    except Exception:                                             # noqa: BLE001
        pass


# ----------------------------------------------------------------- utilities
def log(*a):
    print(*a, flush=True)


def get(url, **kw):
    kw.setdefault("timeout", 35)
    use_cffi = ("api.nasdaq.com" in url and _CFFI_REQ is not None and not os.environ.get("OPT_HTTP_UA"))
    for attempt in range(3):
        try:
            if use_cffi:
                r = _CFFI_REQ.get(url, impersonate="chrome124", **kw)
            else:
                r = SESSION.get(url, **kw)
            if r.status_code == 200:
                return r
            if r.status_code in (403, 429) and _CFFI_REQ is not None and not use_cffi and not os.environ.get("OPT_HTTP_UA"):
                use_cffi = True
        except Exception as e:                                   # noqa: BLE001
            log("  retry", url[:80], e)
        time.sleep(1.2 * (attempt + 1))
    return None


def num(x, default=0.0):
    if x is None:
        return default
    s = str(x).replace(",", "").replace("$", "").replace("%", "").strip()
    if s in ("", "--", "-", "N/A"):
        return default
    try:
        return float(s)
    except ValueError:
        return default


def bs_iv(price, S, K, T, cp, r=0.04):
    """Implied vol from a mid price, bisection. cp: 'C' or 'P'."""
    if not (price > 0 and S > 0 and K > 0 and T > 0):
        return None
    intrinsic = max(0.0, S - K) if cp == "C" else max(0.0, K - S)
    if price <= intrinsic * 0.999:
        return None

    def npdf(x):
        return math.exp(-0.5 * x * x) / math.sqrt(2 * math.pi)

    def cdf(x):
        return 0.5 * (1 + math.erf(x / math.sqrt(2)))

    def theo(v):
        d1 = (math.log(S / K) + (r + 0.5 * v * v) * T) / (v * math.sqrt(T))
        d2 = d1 - v * math.sqrt(T)
        if cp == "C":
            return S * cdf(d1) - K * math.exp(-r * T) * cdf(d2)
        return K * math.exp(-r * T) * cdf(-d2) - S * cdf(-d1)

    lo, hi = 0.02, 4.0
    if theo(lo) > price or theo(hi) < price:
        return None
    for _ in range(40):
        mid = 0.5 * (lo + hi)
        if theo(mid) > price:
            hi = mid
        else:
            lo = mid
    return 0.5 * (lo + hi)


def parse_hk_expiry(s):
    """'04DEC26' -> date(2026,12,4)"""
    months = {m: i + 1 for i, m in enumerate(
        ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"])}
    m = re.match(r"^(\d{2})([A-Z]{3})(\d{2})$", s.strip())
    if not m:
        return None
    d, mon, y = int(m.group(1)), months.get(m.group(2)), 2000 + int(m.group(3))
    if not mon:
        return None
    return f"{y:04d}-{mon:02d}-{d:02d}"


def parse_hk_contract_month(s):
    """'DEC-26' / 'DEC 26' -> '2026-12' (month only, day filled later)"""
    months = {m: i + 1 for i, m in enumerate(
        ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"])}
    m = re.match(r"^([A-Z]{3})[- ]?(\d{2})$", s.strip().upper())
    if not m:
        return None
    mon, y = months.get(m.group(1)), 2000 + int(m.group(2))
    if not mon:
        return None
    return f"{y:04d}-{mon:02d}"


# ------------------------------------------------------------ HKEX archive
def hk_trading_days_back(n_days):
    """Last n_days weekdays ending yesterday (HK time). Holidays are skipped later."""
    today = datetime.now(timezone(timedelta(hours=8))).date()
    out, d = [], today
    while len(out) < n_days:
        if d.weekday() < 5:
            out.append(d)
        d -= timedelta(days=1)
    return out


def fetch_hkex_report(prefix, ymd):
    url = f"{HKEX}/{prefix}{ymd}.zip"
    r = get(url)
    if r is None or r.status_code != 200:
        return None
    try:
        import zipfile
        z = zipfile.ZipFile(io.BytesIO(r.content))
        return z.read(z.namelist()[0]).decode("utf-8", errors="ignore").splitlines()
    except Exception as e:                                        # noqa: BLE001
        log("  zip error", url, e)
        return None


def parse_hkex_stock_options(lines):
    """Full stock-option chain + per-class summary from a dqe report."""
    classes, cur = [], None
    hdr = re.compile(r'"CLASS ([A-Z0-9]+) - (.*?)",,,"CLOSING PRICE HK\$\s*([\d.,]+)"')
    summary = {}
    for ln in lines:
        s = ln.strip()
        if s.startswith('"HKATS CODE"'):
            continue
        if s.startswith('"CLASS'):
            m = hdr.match(s)
            if m:
                cur = {"ats": m.group(1), "name": m.group(2), "close": num(m.group(3)), "rows": []}
                classes.append(cur)
            else:
                cur = None
            continue
        if cur is not None and s and not s.startswith('"'):
            p = next(csv.reader([s]))
            if len(p) >= 12 and re.match(r"^\d{2}[A-Z]{3}\d{2}$", p[0]):
                exp = parse_hk_expiry(p[0])
                if not exp:
                    continue
                cur["rows"].append({
                    "exp": exp,
                    "strike": num(p[1]),
                    "cp": p[2].strip().upper()[:1],
                    "last": num(p[6]),
                    "chg": num(p[7]),
                    "iv": num(p[8]) / 100.0,
                    "vol": int(num(p[9])),
                    "oi": int(num(p[10])),
                    "doi": int(num(p[11])),
                })
            continue
        # summary block rows: ATS,"NAME",(CODE),tot,calls,puts,totOI,cOI,pOI,IV
        if not s.startswith('"') and re.match(r"^[A-Z0-9]{2,5},", s):
            p = next(csv.reader([s]))
            if len(p) >= 10 and p[0] and re.match(r"^[A-Z0-9]{2,5}$", p[0]):
                summary[p[0]] = {
                    "name": p[1],
                    "sehk": re.sub(r"[()]", "", p[2]) if len(p) > 2 else "",
                    "vol": int(num(p[3])), "cvol": int(num(p[4])), "pvol": int(num(p[5])),
                    "oi": int(num(p[6])), "coi": int(num(p[7])), "poi": int(num(p[8])),
                    "iv": num(p[9]) / 100.0,
                }
    return classes, summary


def parse_hkex_index_options(lines, mult):
    """Index option chain from hsio/hhio/htio/mhio report."""
    rows, started = [], False
    for ln in lines:
        s = ln.strip()
        if s.startswith('"CONTRACT MONTH"'):
            started = True
            continue
        if not started or not s or s.startswith('"'):
            continue
        p = next(csv.reader([s]))
        if len(p) < 20:
            continue
        mon = parse_hk_contract_month(p[0])
        if not mon:
            continue
        rows.append({
            "month": mon,
            "strike": num(p[1]),
            "cp": p[2].strip().upper()[:1],
            "last": num(p[11]),
            "chg": num(p[12]),
            "iv": num(p[13]) / 100.0,
            "vol": int(num(p[17])),
            "oi": int(num(p[18])),
            "doi": int(num(p[19])),
        })
    return rows


def month_expiry(month):
    """'2026-12' -> expiry date of an HK index option (business day before the
    last business day of the contract month)."""
    y, m = int(month[:4]), int(month[5:7])
    nxt = datetime(y + 1, 1, 1) if m == 12 else datetime(y, m + 1, 1)
    d = (nxt - timedelta(days=1)).date()
    while d.weekday() >= 5:
        d -= timedelta(days=1)
    d -= timedelta(days=1)
    while d.weekday() >= 5:
        d -= timedelta(days=1)
    return d.isoformat()


# product code, report prefix, contract multiplier, quote code, zh name, en name
HK_INDEX = [
    ("HSI", "hsio", 50, "hkHSI", "恒生指数", "Hang Seng Index"),
    ("MHI", "mhio", 10, "hkHSI", "小型恒生指数", "Mini-Hang Seng Index"),
    ("HSCEI", "hhio", 50, "hkHSCEI", "恒生中国企业指数", "HSCEI"),
    ("HSTECH", "htio", 50, "hkHSTECH", "恒生科技指数", "Hang Seng TECH"),
]


def hk_index_chains(ymd, quotes):
    """All HKEX index option classes for one session."""
    out = []
    for code, prefix, mult, qcode, name, en in HK_INDEX:
        lines = fetch_hkex_report(prefix, ymd)
        if not lines:
            log("  index report missing", prefix, ymd)
            continue
        rows = parse_hkex_index_options(lines, mult)
        if not rows:
            continue
        for r in rows:
            m = r.pop("month", None)
            r["exp"] = month_expiry(m) if m else None
        rows = [r for r in rows if r["exp"]]
        if not rows:
            continue
        qq = quotes.get(qcode) or {}
        spot = qq.get("price") or 0
        if not spot:                       # fall back to the busiest strike
            spot = max(rows, key=lambda r: r["oi"])["strike"]
        chg = qq.get("chg_pct", 0.0)
        nm = name if code == "MHI" else (qq.get("name") or name)
        out.append({"code": code, "name": nm, "name_en": en,
                    "mult": mult, "spot": spot, "chg": chg, "rows": rows})
        log("  index options", code, len(rows), "spot", spot)
    return out


def hkex_class_table():
    """SEHK code -> (ats, contract size, english name) from the official xlsx."""
    try:
        import pandas as pd
    except ImportError:
        return {}
    r = get(HKEX_CLASS_XLSX, timeout=60)
    if r is None:
        return {}
    out = {}
    try:
        df = pd.read_excel(io.BytesIO(r.content), sheet_name="Eng", header=None)
    except Exception as e:                                        # noqa: BLE001
        log("xlsx parse fail", e)
        return {}
    for _, row in df.iterrows():
        v = [("" if pd.isna(x) else str(x).strip()) for x in row.tolist()]
        if len(v) >= 5 and v[1].isdigit() and v[4].isdigit() and re.match(r"^[A-Z0-9]{2,5}$", v[3]):
            out[v[3]] = {"sehk": v[1].zfill(5), "name_en": v[2], "mult": int(v[4])}
    return out


CMAP = None


def hkex_class_table_cached():
    """Class table with 7-day disk cache + repo-persisted fallback if HKEX rotates the xlsx URL."""
    global CMAP
    if CMAP is None:
        fallback_p = os.path.join(DATA, "hkex_classes_cache.json")
        CMAP = cache_get("hkex_classes.json", ttl_h=24 * 7) or hkex_class_table()
        if CMAP:
            cache_put("hkex_classes.json", CMAP)
            try:
                with open(fallback_p, "w", encoding="utf-8") as f:
                    json.dump(CMAP, f, ensure_ascii=False, separators=(",", ":"))
            except Exception:
                pass
        elif os.path.exists(fallback_p):
            try:
                with open(fallback_p, encoding="utf-8") as f:
                    CMAP = json.load(f)
                log("hkex_class_table: loaded repo fallback", len(CMAP))
            except Exception:
                CMAP = {}
    return CMAP


# ---------------------------------------------------------------- HK quotes
def hk_quotes(codes):
    """Batch real-time quotes from Tencent (code list like hk00700)."""
    out = {}
    for i in range(0, len(codes), 40):
        chunk = codes[i:i + 40]
        r = get("https://qt.gtimg.cn/q=" + ",".join(chunk), timeout=25)
        if r is None:
            continue
        for line in r.text.strip().split("\n"):
            if "~" not in line:
                continue
            p = line.split("~")
            key = p[0].split("=")[0].replace("v_", "")
            if len(p) < 33:
                continue
            out[key] = {"name": p[1], "price": num(p[3]), "prev": num(p[4]),
                        "chg_pct": num(p[32]), "high": num(p[33]) if len(p) > 33 else 0,
                        "low": num(p[34]) if len(p) > 34 else 0}
    return out


def hk_history(code, bars=780):
    """Daily bars from Tencent, qfq. code like 'hk00700' or 'hkHSI'."""
    cached = cache_get(f"hkhist_{code}.json", ttl_h=12)
    if cached:
        return cached
    r = get(f"https://web.ifzq.gtimg.cn/appstock/app/hkfqkline/get?param={code},day,,,{bars},qfq",
            timeout=30)
    if r is None:
        return []
    try:
        d = r.json()["data"][code]
    except Exception:                                             # noqa: BLE001
        return []
    arr = d.get("qfqday") or d.get("day") or []
    out = []
    for row in arr:
        try:
            out.append({"d": row[0], "o": float(row[1]), "c": float(row[2]),
                        "h": float(row[3]), "l": float(row[4]), "v": float(row[5])})
        except Exception:                                         # noqa: BLE001
            continue
    cache_put(f"hkhist_{code}.json", out)
    return out


def us_history(sym, start="2023-01-01"):
    cached = cache_get(f"ushist_{sym}.json", ttl_h=12)
    if cached:
        return cached
    r = get(f"https://api.nasdaq.com/api/quote/{sym}/historical?assetclass=stocks"
            f"&fromdate={start}&limit=1200", headers=HJ, timeout=30)
    if r is None:
        return []
    try:
        rows = r.json()["data"]["tradesTable"]["rows"]
    except Exception:                                             # noqa: BLE001
        return []
    out = []
    for row in rows:
        try:
            m, d, y = row["date"].split("/")
            out.append({"d": f"{y}-{m}-{d}", "c": num(row["close"]), "o": num(row["open"]),
                        "h": num(row["high"]), "l": num(row["low"]), "v": num(row["volume"])})
        except Exception:                                         # noqa: BLE001
            continue
    out.sort(key=lambda x: x["d"])
    cache_put(f"ushist_{sym}.json", out)
    return out


# ---------------------------------------------------------------- US chains
def short_name(n):
    n = re.sub(r"\s+American Depositary Shares?.*$", "", n or "", flags=re.I)
    n = re.sub(r"\s+ADS$", "", n, flags=re.I)
    n = re.sub(r"\s+each representing.*$", "", n, flags=re.I)
    n = re.sub(r",?\s*Inc\.?$", "", n, flags=re.I)
    return n.strip()[:42] or (n or "")


def us_universe(min_cap=5e8):
    seen = {}
    for country in ("china", "hong kong"):
        r = get(f"https://api.nasdaq.com/api/screener/stocks?tableonly=true&limit=500&country={country}",
                headers=HJ, timeout=30)
        if r is None:
            continue
        try:
            rows = r.json()["data"]["table"]["rows"]
        except Exception:                                         # noqa: BLE001
            continue
        for x in rows:
            cap = num(x.get("marketCap"))
            if cap >= min_cap:
                seen[x["symbol"]] = {"code": x["symbol"], "name": short_name(x["name"]),
                                     "mcap": cap, "price": num(x.get("lastsale")),
                                     "chg": num(x.get("pctchange")), "country": country}
    return seen


def us_list(kind="nasdaq100"):
    """Nasdaq's public index-constituent list (nasdaq100)."""
    r = get(f"https://api.nasdaq.com/api/quote/list-type/{kind}", headers=HJ, timeout=30)
    if r is None:
        return {}
    try:
        rows = ((r.json().get("data") or {}).get("data") or {}).get("rows") or []
    except Exception:                                             # noqa: BLE001
        return {}
    out = {}
    for x in rows:
        sym = (x.get("symbol") or "").strip().upper()
        if not sym or not re.match(r"^[A-Z][A-Z.\-]{0,5}$", sym):
            continue
        out[sym] = {"code": sym, "name": short_name(x.get("companyName")),
                    "mcap": num(x.get("marketCap")), "price": num(x.get("lastSalePrice")),
                    "chg": num(x.get("percentageChange"))}
    return out


def us_large_caps(n=320, exclude=()):
    """Largest US-listed stocks by market cap, used only to widen the chain
    lookup beyond the two monitored groups (S&P 500 proxy)."""
    r = get("https://api.nasdaq.com/api/screener/stocks?tableonly=true&limit=1000&offset=0&download=true",
            headers=HJ, timeout=40)
    if r is None:
        return {}
    try:
        rows = ((r.json().get("data") or {}).get("rows")) or []
    except Exception:                                             # noqa: BLE001
        return {}
    cand = []
    for x in rows:
        sym = (x.get("symbol") or "").strip().upper()
        cap = num(x.get("marketCap"))
        if not re.match(r"^[A-Z]{1,5}$", sym) or sym in exclude or cap < 5e9:
            continue
        cand.append((cap, sym, x))
    cand.sort(reverse=True)
    out = {}
    for cap, sym, x in cand[:n]:
        out[sym] = {"code": sym, "name": short_name(x.get("name")),
                    "mcap": cap, "price": num(x.get("lastsale")),
                    "chg": num(x.get("pctchange"))}
    return out


def us_chain(sym, assetclass="stocks"):
    cached = cache_get(f"uschain_{sym}.json", ttl_h=6)
    if cached:
        return cached.get("last_trade"), cached["rows"]
    r = get(f"https://api.nasdaq.com/api/quote/{sym}/option-chain?assetclass={assetclass}"
            f"&limit=5000&fromdate=all&todate=all&excode=oprac&callput=callput"
            f"&money=all&type=all", headers=HJ, timeout=40)
    if r is None:
        return None, []
    try:
        data = r.json()["data"]
        rows = (data.get("table") or {}).get("rows") or []
        last_trade = data.get("lastTrade", "")
    except Exception:                                             # noqa: BLE001
        return None, []
    out = []
    for row in rows:
        strike = num(row.get("strike"))
        if strike <= 0:
            continue
        exp = None
        dd = row.get("drillDownURL") or ""
        m = re.search(r"--(\d{6})[cp](\d+)$", dd)
        if m:
            ymd = m.group(1)
            exp = f"20{ymd[0:2]}-{ymd[2:4]}-{ymd[4:6]}"
        else:
            grp = row.get("expirygroup") or ""
            try:
                exp = datetime.strptime(grp, "%B %d, %Y").strftime("%Y-%m-%d")
            except Exception:                                     # noqa: BLE001
                continue
        for cp, pre in (("C", "c_"), ("P", "p_")):
            vol = int(num(row.get(pre + "Volume")))
            oi = int(num(row.get(pre + "Openinterest")))
            last = num(row.get(pre + "Last"))
            bid, ask = num(row.get(pre + "Bid")), num(row.get(pre + "Ask"))
            if vol == 0 and oi == 0 and last == 0:
                continue
            out.append({"exp": exp, "strike": strike, "cp": cp, "last": last,
                        "bid": bid, "ask": ask, "vol": vol, "oi": oi, "doi": 0})
    cache_put(f"uschain_{sym}.json", {"last_trade": last_trade, "rows": out})
    return last_trade, out


def us_index_value(last_trade):
    """'LATEST INDEX VALUE: 27,367.56 (AS OF DEC 2, 2026)' -> 27367.56"""
    m = re.search(r"([\d,]+\.\d+)\s*\(AS OF", last_trade or "")
    return num(m.group(1)) if m else 0.0


def us_data_date(last_trade):
    """'LAST TRADE: $88.57 (AS OF DEC 2, 2026)' -> '2026-12-02'"""
    m = re.search(r"AS OF ([A-Z]{3} \d{1,2}, \d{4})", last_trade or "")
    if not m:
        return None
    try:
        return datetime.strptime(m.group(1), "%b %d, %Y").strftime("%Y-%m-%d")
    except Exception:                                             # noqa: BLE001
        return None


# ------------------------------------------------------------- analytics
def atm_iv(rows, spot):
    if not spot:
        return 0.0
    best = None
    for r in rows:
        if r["cp"] != "C" or r["iv"] <= 0:
            continue
        d = abs(r["strike"] / spot - 1)
        if best is None or d < best[0]:
            best = (d, r["iv"])
    return best[1] if best else 0.0


def max_pain(rows):
    """Strike with the smallest total payout to option holders at expiry."""
    strikes = sorted({r["strike"] for r in rows if r["oi"] > 0})
    if not strikes:
        return None
    best, best_val = None, None
    for k in strikes[:: max(1, len(strikes) // 60)]:
        pain = 0.0
        for r in rows:
            if r["oi"] <= 0:
                continue
            if r["cp"] == "C" and k > r["strike"]:
                pain += (k - r["strike"]) * r["oi"]
            elif r["cp"] == "P" and k < r["strike"]:
                pain += (r["strike"] - k) * r["oi"]
        if best_val is None or pain < best_val:
            best, best_val = k, pain
    return best


FX_HKD = 7.8          # premium is normalised to USD before scoring / ranking

# --------------------------------------------------------- volume baseline
# Relative volume is the core of the detector: a name is unusual when *its own*
# option volume jumps, not when its absolute premium is large.  Daily totals are
# kept in data/volhist.json (seeded from the HKEX archive by scripts/backtest.py,
# appended on every live build).
VOLHIST = os.path.join(DATA, "volhist.json")
# Previous session's per-contract open interest, used to derive a genuine
# day-over-day ΔOI for US names (Nasdaq publishes OI but not its change).
# HKEX reports CHANGE IN OI directly, so HK does not need this fallback.
OIHIST = os.path.join(DATA, "oihist.json")
VOL_PRIOR = {"US": 0.020, "HK": 0.025}   # daily option volume / open interest
VOL_FLOOR = {"US": 200, "HK": 500}

# Composite-score weights, trained separately per market (see
# research_out.json / RESEARCH_分市场回测.md):
#   HK 40/20/15/25 — walk-forward grid search found volume/turnover more
#                    predictive than ΔOI for HK names (OOS spread +3.65%).
#   US 25/16/14/45 — no historical option-chain archive exists for US names,
#                    so keep the v4 weights (ΔOI-led) until snapshots accumulate.
WEIGHTS_HK = {"intensity": 0.35, "rvol": 0.20, "size": 0.10, "oi": 0.35}
WEIGHTS_US = {"intensity": 0.25, "rvol": 0.16, "size": 0.14, "oi": 0.45}
WEIGHTS = WEIGHTS_HK  # backwards-compatible alias (HK is the backtested market)
OI_WEIGHT = WEIGHTS_US["oi"]

# Share of the direction signal that comes from OI skew (the rest is premium
# flow).  Walk-forward search on HK found 1.0 (pure OI skew) best; combined
# with the reversal of the signal this lifts OOS long/short spread to +3.58%.
OI_FLOW_SHARE = 1.0


def vol_prior(market, tot_oi):
    """Expected daily option volume before a name has its own history.

    A flat 2% of open interest is right for small caps but wildly low for mega
    caps: NVDA trades several times its open interest in a normal session, so a
    flat prior would turn every index member into a "10x day" and saturate the
    score at 10.  US turnover rises with the size of the book, so the prior is
    scaled with log10(OI) and capped at 11%.
    """
    oi = max(tot_oi or 0, 0)
    if market == "US":
        t = 0.020 + 0.022 * math.log10(max(oi, 1) / 1e4)
        return min(max(t, 0.015), 0.11) * oi
    return VOL_PRIOR.get(market, 0.025) * oi


def load_volhist():
    try:
        with open(VOLHIST, encoding="utf-8") as f:
            vh = json.load(f)
        vh.setdefault("hk", {})
        vh.setdefault("us", {})
        return vh
    except Exception:                                             # noqa: BLE001
        return {"hk": {}, "us": {}}


def save_volhist(vh):
    # keep ~90 sessions per market
    for m in ("hk", "us"):
        days = sorted(vh[m])
        for d in days[:-90]:
            vh[m].pop(d, None)
    try:
        with open(VOLHIST, "w", encoding="utf-8") as f:
            json.dump(vh, f, ensure_ascii=False, separators=(",", ":"))
    except Exception:                                             # noqa: BLE001
        pass


def load_skewhist():
    """Daily v5 OI-skew history per code: {code: [skew, ...]} (oldest first).
    Used to compute signal persistence (does today's skew agree with the last
    3 sessions?). Appended on every build; capped at 30 sessions.
    """
    p = os.path.join(DATA, "skewhist.json")
    if os.path.exists(p):
        try:
            with open(p, encoding="utf-8") as f:
                return json.load(f)
        except Exception:                                          # noqa: BLE001
            pass
    return {}


def save_skewhist(h):
    with open(os.path.join(DATA, "skewhist.json"), "w", encoding="utf-8") as f:
        json.dump(h, f, ensure_ascii=False, separators=(",", ":"))


IVHIST = os.path.join(DATA, "ivhist.json")


def load_ivhist():
    try:
        with open(IVHIST, encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return {}


def save_ivhist(h):
    try:
        with open(IVHIST, "w", encoding="utf-8") as f:
            json.dump(h, f, ensure_ascii=False, separators=(",", ":"))
    except Exception:
        pass


def iv_rank_pct(series, cur_iv):
    """Return (iv_rank_0_100, iv_pct_0_100, n_obs) from historical ATM IV list."""
    vals = [v for v in (series or []) if v and v > 0]
    if not cur_iv or cur_iv <= 0 or len(vals) < 5:
        return None, None, len(vals)
    lo, hi = min(vals), max(vals)
    ivr = round((cur_iv - lo) / (hi - lo) * 100.0, 1) if hi > lo else 50.0
    ivr = max(0.0, min(100.0, ivr))
    ivp = round(sum(1 for v in vals if v <= cur_iv) / len(vals) * 100.0, 1)
    return ivr, ivp, len(vals)


def persistence(hist, today_skew):
    """Fraction of the last 3 sessions whose skew sign agrees with today.

    hist is the list of PRIOR sessions' skew (oldest first, excludes today).
    Returns None when fewer than 2 prior sessions exist.
    """
    if not hist or len(hist) < 2:
        return None
    recent = hist[-3:]
    s = 1 if today_skew > 0 else -1 if today_skew < 0 else 0
    agree = sum(1 for x in recent if (1 if x > 0 else -1 if x < 0 else 0) == s)
    return round(agree / len(recent), 3)


def load_oihist():
    """Previous session's per-contract OI, keyed by (market, code, exp|strike|cp)."""
    try:
        with open(OIHIST, encoding="utf-8") as f:
            h = json.load(f)
        h.setdefault("us", {})
        h.setdefault("hk", {})
        return h
    except Exception:                                             # noqa: BLE001
        return {"us": {}, "hk": {}}


def save_oihist(h, chains, asof):
    """Persist each chain's current OI (and the ΔOI that produced it).

    ``oi`` becomes the baseline for the next build's US ΔOI.  ``doi`` is kept
    so a browser live-update that fetches the *same* data date can reuse the
    published ΔOI instead of diffing against itself and getting zero.  For US
    names we also keep ``prev_oi`` (the previous generation of OI levels) so a
    stale-date build that produced an all-zero ΔOI can self-heal on the next
    build instead of permanently poisoning the baseline.
    Stored as ``{sym: {d, oi: {key: oi}, doi: {key: doi}, prev_oi: {...}}}``.
    """
    # `h` is the us sub-dict (see build(): prev_oi_hist = load_oihist()["us"]),
    # but tolerate a full {asof, hk, us} payload too.
    if isinstance(h, dict) and set(h) & {"asof", "hk", "us"}:
        prior = h.get("us") or {}
    else:
        prior = h if isinstance(h, dict) else {}
    snap = {}
    for ch in chains.values():
        key = "hk" if ch["market"] == "HK" else "us"
        m = snap.setdefault(key, {})
        exps = ch["expiries"]
        per, per_doi = {}, {}
        for r in ch["rows"]:
            ck = exps[r[0]] + "|" + str(r[1]) + "|" + ("C" if r[2] == 0 else "P")
            per[ck] = r[5]
            per_doi[ck] = r[6]
        rec = {"d": ch["asof"], "oi": per}
        if key == "us":
            rec["doi"] = per_doi
            old = (prior.get(ch["code"]) or {})
            # Keep one prior OI generation for self-healing.  If the prior
            # snapshot already had prev_oi, shift it; otherwise use its oi.
            prev_levels = old.get("oi") or old.get("prev_oi") or {}
            if prev_levels:
                rec["prev_oi"] = prev_levels
        m[ch["code"]] = rec
    out = {"asof": asof, "hk": snap.get("hk", {}), "us": snap.get("us", {})}
    try:
        with open(OIHIST, "w", encoding="utf-8") as f:
            json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
    except Exception:                                             # noqa: BLE001
        pass


def apply_prev_doi(rows, prev):
    """Fill per-contract ΔOI for a US chain from the previous session's OI.

    ``prev`` is the full snapshot record ``{d, oi: {key: oi}, doi: {key: doi}}``
    written by :func:`save_oihist`.  Nasdaq publishes OI only as a level, so a
    genuine new session's ΔOI is ``today OI − previous OI``; a brand-new
    contract gets ``ΔOI = today OI`` (by definition a fresh build).

    ROBUSTNESS (root cause of the 2026-12-10 all-zero ΔOI incident): Nasdaq
    sometimes rolls the ``AS OF`` date forward while still serving the *prior*
    session's OI levels (stale edge cache / pre-settlement quote).  Diffing
    those identical levels yields all-zero ΔOI, which was then persisted as
    the new baseline and reused by every later build.  We therefore key off
    the OI LEVELS, not the date label: if almost no contract's OI moved, the
    feed is the same session re-labelled and we REUSE the previously published
    ΔOI instead of zeroing it.  The snapshot is only replaced with a fresh
    diff when the levels genuinely changed, so the baseline can never be
    poisoned by a stale quote.
    """
    if not prev:
        for r in rows:
            r["doi"] = 0
        return
    prev_oi = prev.get("oi") or {}
    prev_doi = prev.get("doi") or {}
    older_oi = prev.get("prev_oi") or {}     # one generation back (self-heal)

    def _diff(base):
        for r in rows:
            if not r.get("oi"):
                r["doi"] = 0
                continue
            ck = r["exp"] + "|" + str(r["strike"]) + "|" + r["cp"]
            r["doi"] = r["oi"] - int(base.get(ck, 0))

    def _nchanged(base):
        n = 0
        for r in rows:
            if not r.get("oi"):
                continue
            ck = r["exp"] + "|" + str(r["strike"]) + "|" + r["cp"]
            if ck not in base or int(r["oi"]) != int(base[ck]):
                n += 1
        return n

    changed = _nchanged(prev_oi)
    if changed >= 3:
        # Genuine new session (or recovery after a stale-date build): diff
        # against the most recent published OI levels.
        _diff(prev_oi)
        return
    # Levels unchanged vs the published snapshot: normal same-day rebuild, or
    # a POISONED baseline (correct levels but all-zero ΔOI).  If the published
    # ΔOI is real, reuse it.  Otherwise reconstruct from the older snapshot.
    if any(prev_doi.values()):
        for r in rows:
            ck = r["exp"] + "|" + str(r["strike"]) + "|" + r["cp"]
            r["doi"] = int(prev_doi.get(ck, 0))
        return
    if older_oi and _nchanged(older_oi) >= 3:
        _diff(older_oi)                      # self-heal the poisoned baseline
        return
    for r in rows:
        r["doi"] = 0


def apply_doi_archive(rows, arc, market, code, asof):
    """Derive ΔOI for a chain from the date-keyed OI snapshot archive.

    This is the systematic replacement for the fragile single-generation
    ``apply_prev_doi``.  The archive keeps the full OI level map for every
    recorded session, so:

    * a genuine new session is diffed against the **previous recorded day**
      (not a single mutable "baseline");
    * a stale "AS OF" rollover that re-serves identical OI levels produces no
      new snapshot and simply reuses the last published ΔOI — it can never
      zero out or poison future days;
    * every session is appended to the archive, so any past day's change is
      reproducible with :func:`oi_snapshot.daily_changes`.

    ``rows`` may be either dict rows (with exp/strike/cp/oi keys) or the
    compact list rows emitted by the chain packer.  Returns the ΔOI dict.
    """
    def _iter(r):
        if isinstance(r, dict):
            return r["exp"], r["strike"], r["cp"], r.get("oi", 0)
        # compact row: [expIdx, strike, cpIdx, ... , oi, doi, ...]
        return None, None, None, None

    today = {}
    dict_rows = bool(rows) and isinstance(rows[0], dict)
    for r in rows:
        if dict_rows:
            if not r.get("oi"):
                continue
            ck = r["exp"] + "|" + str(r["strike"]) + "|" + r["cp"]
            today[ck] = int(r["oi"])
        # compact rows are handled at the call site before packing

    prev_oi, pdate = OI.prev_levels(arc, market, code, asof)
    if not prev_oi:
        doi = {}                                   # baseline session
    else:
        changed = sum(1 for k, v in today.items() if prev_oi.get(k, 0) != v)
        if changed >= 3:
            doi = OI.derive_doi(today, prev_oi, asof=asof)    # genuine new session
        else:
            # Same OI levels re-served under a new AS OF date: reuse the ΔOI
            # that was derived on pdate (never diff identical levels).
            same = OI.levels_on(arc, market, code, pdate)[0]
            older, _ = OI.prev_levels(arc, market, code, pdate)
            doi = OI.derive_doi(same, older, asof=pdate)
    # write ΔOI back onto dict rows
    if dict_rows:
        for r in rows:
            ck = r["exp"] + "|" + str(r["strike"]) + "|" + r["cp"]
            r["doi"] = int(doi.get(ck, 0)) if r.get("oi") else 0
    return doi


def hist_volumes(vh, market, code, asof, n=20):
    """Daily total option volume of one name, strictly before `asof`."""
    key = "hk" if market == "HK" else "us"
    out = []
    for d in sorted(vh.get(key) or {}):
        if d >= asof:
            break
        v = (vh[key][d] or {}).get(code)
        if v is not None:
            out.append(v)
    return out[-n:]


def base_volume(vh, market, code, tot_oi, asof):
    """Expected daily option volume: median of the name's own history, blended
    with an OI-turnover prior until enough sessions have accumulated."""
    prior = vol_prior(market, tot_oi)
    vals = hist_volumes(vh, market, code, asof)
    if len(vals) >= 5:
        base = statistics.median(vals)
    elif vals:
        base = 0.5 * statistics.median(vals) + 0.5 * prior
    else:
        base = prior
    return max(base, VOL_FLOOR.get(market, 200))


def expiry_weight(dte):
    """Near-dated contracts are mostly assignment / forced liquidation, not a
    directional view.  0-2 DTE is dropped outright, expiry week is discounted."""
    if dte <= 2:
        return 0.0
    if dte <= 4:
        return 0.45
    if dte <= 7:
        return 0.75
    return 1.0


def oi_change_stats(rows, tot_oi=0):
    """Day-over-day open-interest change, grouped by call / put.

    HKEX publishes ``CHANGE IN OI`` for every contract: it is exactly
    ``today's OI - previous trading day's OI``.  Nasdaq does not publish the
    change, so for US names ``doi`` is derived from the previous build's
    per-contract OI snapshot (data/oihist.json).  Returns totals of *fresh*
    (positive) OI, net OI and gross churn.
    """
    c_add = p_add = c_cut = p_cut = 0
    for r in rows:
        d = int(r.get("doi", 0) or 0)
        if r["cp"] == "C":
            if d > 0:
                c_add += d
            else:
                c_cut -= d
        else:
            if d > 0:
                p_add += d
            else:
                p_cut -= d
    fresh = c_add + p_add
    cut = c_cut + p_cut
    net = (c_add - c_cut) - (p_add - p_cut)
    return {"c_add": c_add, "p_add": p_add, "c_cut": c_cut, "p_cut": p_cut,
            "fresh": fresh, "cut": cut, "net": net, "tot_oi": tot_oi,
            "skew": (c_add - p_add) / max(fresh, 1)}


def doi_net(ch):
    """Whole-chain net one-day OI change, split by call / put.

    ``CHANGE IN OI`` is already a net figure per contract (today minus the
    previous trading day), so summing it over a side gives that side's net
    build (+, 加仓) or unwind (−, 减仓).  Used by the "与前一日 OI 边际变动"
    table, which ranks every monitored name by its call-side net change.
    """
    c = p = 0
    for r in ch["rows"]:
        d = int(r[6] or 0)
        if r[2] == 0:
            c += d
        else:
            p += d
    return c, p


def oi_signal(oi, base_vol):
    """0-1 intensity of the day's total OI change.

    The measure is gross |ΔOI| (fresh builds + unwinds) as a fraction of the
    name's open interest: how much of the interest book was rebuilt today.
    Typical HK names sit at 1-5%; 12%+ is a genuine position shake-up.  Using
    OI (not volume) as the denominator keeps the score comparable across small
    and large caps and matches the units of ΔOI (contracts).
    """
    if not oi:
        return 0.0
    churn = oi.get("fresh", 0) + oi.get("cut", 0)
    tot_oi = max(oi.get("tot_oi", 0) or 0, 1)
    frac = churn / tot_oi
    # ΔOI is now the dominant factor: saturate at 10% of the book rebuilt
    # (was 15%) so a genuine position shift scales the score strongly.
    return min(frac / 0.10, 1.0)


def signal_flow(flow_prem, oi=None):
    """Direction signal = premium flow blended with OI net-change skew.

    Both the live forecast and the backtest MUST use this single definition so
    that the calibration buckets line up with the signal being scored.  The
    OI skew only contributes when there is a meaningful fresh OI build.
    """
    if oi and oi.get("fresh", 0) >= 400:
        return (1 - OI_FLOW_SHARE) * flow_prem + OI_FLOW_SHARE * oi.get("skew", 0.0)
    return flow_prem


def detect_anomalies(rows, spot, mult, market, asof=None, base_vol=None,
                     oi=None, use_oi=True):
    """Score every contract for unusual activity, return sorted hits.

    Four changes versus the original detector:
      * near-expiry contracts (0-2 DTE) are excluded and expiry week is
        down-weighted -- forced liquidation is not a signal;
      * the hard premium floors are scaled down so that mid/small caps are not
        filtered out before they can be scored;
      * contract intensity is measured against the name's own volume baseline,
        so a 10x day in TIGR competes with a routine day in BABA.
      * (HK) day-over-day open-interest change is a first-class input: a large
        fresh build or unwind on a contract is scored on its own, so a stock
        whose positions shift heavily without a volume spike is still found.
    """
    min_vol = 50 if market == "US" else 100
    min_prem = 8.0e3 if market == "US" else 6.0e4        # HKD / USD notional floor
    if oi is None:
        oi = oi_change_stats(rows)
    aiv = atm_iv(rows, spot) or 0.35
    tot_vol = sum(r["vol"] for r in rows)
    if base_vol is None:
        base_vol = max(vol_prior(market, sum(r["oi"] for r in rows)),
                       VOL_FLOOR.get(market, 200))
    rvol_name = tot_vol / max(base_vol, 1)
    day = asof or datetime.now(timezone(timedelta(hours=8))).date()
    dtes = {}
    hits = []
    for r in rows:
        dte = dtes.get(r["exp"])
        if dte is None:
            try:
                dte = (datetime.strptime(r["exp"], "%Y-%m-%d").date() - day).days
            except Exception:                                     # noqa: BLE001
                dtes[r["exp"]] = 0
                continue
            dtes[r["exp"]] = dte
        ew = expiry_weight(dte)
        if ew <= 0:
            continue
        # OI-driven contracts: a large day-over-day position change is a signal
        # even when volume is quiet, so relax the volume/premium floors when
        # |ΔOI| is large against the name's own baseline.  Applies to both HK
        # (HKEX CHANGE IN OI) and US (ΔOI derived from the OI snapshot).
        doi_raw = int(r.get("doi", 0) or 0)
        oi_big = (use_oi and
                  abs(doi_raw) >= max(0.02 * base_vol, 500))
        if r["vol"] < min_vol and not oi_big:
            continue
        prem = r["vol"] * r["last"] * mult
        if prem < min_prem and not oi_big:
            continue
        money = r["strike"] / spot if spot else 1
        itm = (spot > r["strike"]) if r["cp"] == "C" else (spot < r["strike"])
        if itm and abs(money - 1) > 0.12:
            continue                       # deep ITM: stock substitution / exercise
        vol_oi = r["vol"] / max(r["oi"], 1)
        turn = r["vol"] / max(r["oi"], 0.01 * base_vol)
        prem_usd = prem / (FX_HKD if market == "HK" else 1.0)
        s = 0.0
        s += min(math.log2(1 + turn) / 3.0, 1.0) * 2.20      # turnover vs inventory
        s += min(math.log2(max(rvol_name, 1.0)) / 2.5, 1.0) * 1.60   # name-level surge
        s += min(math.log10(1 + prem_usd / 2e5) / 1.6, 1.0) * 0.90   # size, mild
        if 0.03 <= abs(money - 1) <= 0.20:
            s += 0.45                      # out-of-the-money, directional bet
        if aiv and r["iv"] > aiv * 1.20:
            s += min((r["iv"] / aiv - 1) * 2, 0.8)
        # --- day-over-day open-interest change (both markets; the single most
        #     heavily weighted input).  Fresh builds and unwinds both score.
        doi = int(r.get("doi", 0) or 0)
        if use_oi:
            # fresh OI as a fraction of the contract's own inventory and of the
            # name's baseline volume: a big build with no trade is still a bet
            doi_frac = abs(doi) / max(r["oi"], 1)
            doi_vs_base = abs(doi) / max(base_vol, 1)
            if doi > 0:
                # newly opened positions -- stronger when genuinely large
                s += min(math.log2(1 + doi_frac / 0.10) / 2.5, 1.0) * 0.85
                s += min(math.log2(1 + doi_vs_base / 0.04) / 2.0, 1.0) * 0.65
            elif doi < 0:
                # position unwind / close-out is itself a signal (dir-relevant)
                s += min(math.log2(1 + doi_frac / 0.12) / 2.5, 1.0) * 0.60
                s += min(math.log2(1 + doi_vs_base / 0.05) / 2.0, 1.0) * 0.45
        else:
            if doi > 0 and doi / max(r["oi"], 1) > 0.15:
                s += 0.40                  # fresh positions opened today
        if turn < 0.3 and doi <= 0:
            s -= 0.70                      # churn against existing inventory
        s *= ew * (0.55 if itm else 1.0)
        hits.append({
            "exp": r["exp"], "strike": r["strike"], "cp": r["cp"], "last": r["last"],
            "vol": r["vol"], "oi": r["oi"], "doi": r["doi"], "iv": round(r["iv"], 4),
            "prem": round(prem), "vol_oi": round(vol_oi, 2), "dte": dte,
            "money": round(money, 3), "score": round(s, 2),
        })
    hits.sort(key=lambda x: x["score"], reverse=True)
    return hits


def detect_anomalies_legacy(rows, spot, mult, market):
    """Original detector, kept for the old-vs-new backtest comparison."""
    min_vol = 300 if market == "HK" else 500
    min_prem = 1.5e6 if market == "HK" else 2.5e5
    aiv = atm_iv(rows, spot) or 0.35
    hits = []
    for r in rows:
        if r["vol"] < min_vol:
            continue
        prem = r["vol"] * r["last"] * mult
        if prem < min_prem:
            continue
        vol_oi = r["vol"] / max(r["oi"], 1)
        money = r["strike"] / spot if spot else 1
        s = 0.0
        s += min(vol_oi, 12) * 0.50
        prem_usd = prem / (FX_HKD if market == "HK" else 1.0)
        s += min(math.log10(1 + prem_usd / 1e6), 2.2) * 1.30
        s += min(r["vol"] / 3000.0, 3.0) * 0.60
        if r["iv"] > aiv * 1.15:
            s += min((r["iv"] / aiv - 1) * 3, 1.0)
        if 0.03 <= abs(money - 1) <= 0.18:
            s += 0.45
        if r["doi"] > 0 and r["doi"] / max(r["oi"], 1) > 0.15:
            s += 0.5
        if vol_oi < 0.6:
            s -= 0.8
        hits.append({
            "exp": r["exp"], "strike": r["strike"], "cp": r["cp"], "last": r["last"],
            "vol": r["vol"], "oi": r["oi"], "doi": r["doi"], "iv": round(r["iv"], 4),
            "prem": round(prem), "vol_oi": round(vol_oi, 2),
            "money": round(money, 3), "score": round(s, 2),
        })
    hits.sort(key=lambda x: x["score"], reverse=True)
    return hits


SEL_TOP_N = 5          # radar shows at most this many names per day
SEL_FLOOR = 4.8        # absolute floor on the 0-10 composite score
SEL_MIN_KEEP = 3       # ... but never fewer than this when candidates exist


def composite_score(hits, tot_prem, market, rvol=1.0, oi=None, base_vol=None):
    """0-10 score, with market-specific trained weights.

    HK  = 40/20/15/25 (intensity/rvol/size/ΔOI) — walk-forward trained.
    US  = 25/16/14/45 — v4, kept until US option-chain history accumulates.
    When no OI data is available at all (first US build before any snapshot),
    the three volume terms are renormalised to sum to 1.
    """
    w = WEIGHTS_HK if market == "HK" else WEIGHTS_US
    strong = [h for h in hits if h["score"] >= 2.0][:5]
    if not strong:
        return 0.0
    intensity = sum(h["score"] for h in strong) / len(strong)
    usd = tot_prem / (FX_HKD if market == "HK" else 1.0)
    prem_n = min(math.log10(1 + usd / 1e6) / 2.5, 1.0)
    rvol_n = min(math.log2(max(rvol, 1.0)) / 3.0, 1.0)
    inten_n = min(intensity / 3.2, 1.0)
    if oi:
        oi_n = oi_signal(oi, base_vol)
        return round(10 * (w["intensity"] * inten_n +
                           w["rvol"] * rvol_n +
                           w["size"] * prem_n +
                           w["oi"] * oi_n), 2)
    vol_sum = w["intensity"] + w["rvol"] + w["size"]
    return round(10 * (w["intensity"] * inten_n +
                       w["rvol"] * rvol_n +
                       w["size"] * prem_n) / vol_sum, 2)


def composite_score_legacy(hits, tot_prem, market):
    """Original 60% intensity / 40% absolute-premium formula, for comparison."""
    strong = [h for h in hits if h["score"] >= 2.0][:5]
    if not strong:
        return 0.0
    intensity = sum(h["score"] for h in strong) / len(strong)
    usd = tot_prem / (FX_HKD if market == "HK" else 1.0)
    scale = min(math.log10(1 + usd / 1e6) / 2.5, 1.0)
    return round(10 * (0.60 * min(intensity / 4.0, 1.0) + 0.40 * scale), 2)


def select_top(cands, top_n=SEL_TOP_N, floor=SEL_FLOOR, min_keep=SEL_MIN_KEEP):
    """Keep the strongest names of a session, with a floor and a minimum count."""
    cands = sorted(cands, key=lambda c: -c["score"])
    keep = [c for c in cands if c["score"] >= floor][:top_n]
    if len(keep) < min_keep:
        keep = cands[:min_keep]
    return keep


def momentum(bars, n):
    if len(bars) <= n:
        return 0.0
    a, b = bars[-1]["c"], bars[-1 - n]["c"]
    return (a / b - 1) if b else 0.0


def atr_pct(bars, n=20):
    if len(bars) < n + 1:
        return 0.03
    tr = []
    for i in range(len(bars) - n, len(bars)):
        h, l, pc = bars[i]["h"], bars[i]["l"], bars[i - 1]["c"]
        tr.append(max(h - l, abs(h - pc), abs(l - pc)) / pc if pc else 0)
    return sum(tr) / len(tr)


def realised_vol(bars, n=20):
    if len(bars) < n + 1:
        return 0.35
    rets = []
    for i in range(len(bars) - n, len(bars)):
        if bars[i - 1]["c"]:
            rets.append(math.log(bars[i]["c"] / bars[i - 1]["c"]))
    if len(rets) < 2:
        return 0.35
    mu = sum(rets) / len(rets)
    var = sum((x - mu) ** 2 for x in rets) / (len(rets) - 1)
    return math.sqrt(var * 252)


def load_calibration():
    """Conditional statistics produced by scripts/backtest.py."""
    p = os.path.join(DATA, "backtest.json")
    if not os.path.exists(p):
        return {"base_up": 0.5, "base_mean": 0.0, "buckets": {}, "window": None}
    try:
        with open(p, encoding="utf-8") as f:
            bt = json.load(f)
        c = bt.get("calibration") or {}
        if "buckets" in c:
            return c
        # older payload: rebuild a minimal structure
        return {"base_up": c.get("base_up", 0.5), "base_mean": 0.0, "buckets": {},
                "window": bt.get("sample", {}).get("start")}
    except Exception:                                             # noqa: BLE001
        return {"base_up": 0.5, "base_mean": 0.0, "buckets": {}, "window": None}


def forecast(spot, hits, bars, aiv, calibration, market, score, flow_prem=None, oi=None, oi_driven=False):
    """Two-week view: flow direction, then the historical conditional outcome.

    The flow signal itself is *not* trusted blindly: HK data shows heavy call
    buying tends to be followed by underperformance, so the headline call is the
    conditional expectation from the backtest (shrunk 35% toward the baseline),
    while the raw flow direction is reported alongside it.
    """
    call_prem = sum(h["prem"] for h in hits if h["cp"] == "C")
    put_prem = sum(h["prem"] for h in hits if h["cp"] == "P")
    if flow_prem:
        c_all, p_all = flow_prem
        tot = c_all + p_all
        flow = (c_all - p_all) / tot if tot else 0.0
    else:
        tot = call_prem + put_prem
        flow = (call_prem - put_prem) / tot if tot else 0.0
    doi_call = sum(max(h["doi"], 0) for h in hits if h["cp"] == "C")
    doi_put = sum(max(h["doi"], 0) for h in hits if h["cp"] == "P")
    doi_skew = (doi_call - doi_put) / max(doi_call + doi_put, 1)
    # blend premium flow with the day-over-day OI skew for the direction signal
    flow = signal_flow(flow, oi)
    flow_label = "看涨" if flow > 0.12 else "看跌" if flow < -0.12 else "混合"

    m5, m20 = momentum(bars, 5), momentum(bars, 20)
    rv = realised_vol(bars)
    vol_prem = (aiv - rv) / rv if rv else 0.0

    atr = atr_pct(bars)
    band = atr * math.sqrt(10) * (1 + max(min(vol_prem, 0.6), -0.3) * 0.35)

    base_up = calibration.get("base_up", 0.5)
    base_mean = calibration.get("base_mean", 0.0)
    bkt = ">=7" if score >= 7 else ("5.5-7" if score >= 5.5 else "<5.5")
    # CONTRARIAN: option flow is a reverse indicator, so the *predicted*
    # direction is the opposite of the raw flow.  `direction` is now the
    # prediction (matching the backtest's `dir` and the radar direction badge);
    # `flow_label` still reports the raw money flow separately.
    direction = "bearish" if flow > 0 else "bullish"
    buckets = calibration.get("buckets") or {}
    cal = buckets.get(f"{direction}|{bkt}")
    if abs(flow) <= 0.12:
        other = buckets.get(("bearish" if direction == "bullish" else "bullish") + "|" + bkt)
        if cal and other:
            cal = {"n": cal["n"] + other["n"],
                   "excess": round((cal["excess"] + other["excess"]) / 2, 2),
                   "win": round((cal["win"] + other["win"]) / 2, 3)}
    shrink = 0.65
    # ---- ONE unified predicted direction drives every displayed label ----
    # v7 robust calibration is a GLOBAL directional spread (bullish mean −
    # bearish mean) with a 1.5x bearish tilt; per-bucket `excess` in the
    # payload is that same spread replicated across buckets (see backtest.py).
    # The sign of this calibrated edge, not a raw base_mean-shifted return, is
    # the single source of truth for `direction`, `label` and `verdict`.  This
    # removes the old inconsistency where the direction badge could show 看涨
    # while the two-week label showed 中性 (base_mean dragged exp_ret across a
    # hard ±0.5 threshold).  `flow_label` stays as the raw money-flow fact.
    cal_excess = cal["excess"] if cal else 0.0
    if cal and market == "HK":
        excess = cal_excess * shrink
        basis = "backtest"
    else:
        # No backtest bucket (e.g. US): apply the same contrarian prior so the
        # sign of `excess` agrees with the predicted direction.
        sign = 1 if direction == "bullish" else -1
        excess = sign * 0.89 * shrink      # half of the global spread (~1.78)
        basis = "flow"
    exp_ret = base_mean + excess if basis == "backtest" else excess
    # Direction label comes from the SAME sign as `direction`/`excess`.  A
    # deadband keeps genuinely flat readouts neutral; for the contrarian
    # strategy both sides are tradeable (bearish tilt simply sizes it larger).
    edge = abs(excess)
    if flow_label == "混合" or edge < 0.05:
        verdict = "中性"
    else:
        verdict = "看涨" if direction == "bullish" else "看跌"
    label = verdict
    # Display probability is mapped from the SAME calibrated edge, shrunk
    # toward the neutral 0.5 prior so it always agrees with `verdict`.  The
    # old bucket up-rate could sit below 50% on a 看涨 verdict (the sample's
    # unconditional drift is negative), which read as a contradiction.  This
    # is a presentation mapping of the validated v7 edge, not a new signal.
    p_up = 0.5 if verdict == "中性" else 0.5 + (1 if verdict == "看涨" else -1) * min(edge * 0.15, 0.18)
    p_up = min(max(p_up, 0.05), 0.95)
    mid = spot * (1 + exp_ret / 100.0)
    return {
        "score": round(excess / 3.0, 3),
        "label": label,
        "verdict": verdict,
        "flow_label": flow_label,
        "basis": basis,
        "p_up": round(p_up, 3),
        "exp_ret": round(exp_ret, 2),
        "tier": "核心信号" if (score >= 6.0 or oi_driven) else "观察信号",
        "oi_driven": bool(oi_driven),
        "bucket": f"{direction}|{bkt}",
        "bucket_n": cal["n"] if cal else 0,
        "bucket_excess": cal["excess"] if cal else 0.0,
        "bucket_win": cal["win"] if cal else None,
        "bucket_alpha10": cal.get("alpha10") if cal else None,
        "bucket_r10_open": cal.get("r10_open") if cal else None,
        "call_prem": round(call_prem),
        "put_prem": round(put_prem),
        "call_prem_all": round(flow_prem[0]) if flow_prem else round(call_prem),
        "put_prem_all": round(flow_prem[1]) if flow_prem else round(put_prem),
        "flow": round(flow, 3),
        "doi_skew": round(doi_skew, 3),
        "mom5": round(m5, 4),
        "mom20": round(m20, 4),
        "iv_atm": round(aiv, 4),
        "rv20": round(rv, 4),
        "iv_prem": round(vol_prem, 3),
        "band": round(band, 4),
        "exp_low": round(mid * (1 - band), 2),
        "exp_high": round(mid * (1 + band), 2),
        "exp_mid": round(mid, 2),
        "horizon_days": 10,
    }


def chain_pack(uid, market, code, name, kind, spot, chg, mult, rows, asof, extra=None):
    """Compact chain payload: rows as arrays, grouped client-side."""
    exps = sorted({r["exp"] for r in rows})
    ei = {e: i for i, e in enumerate(exps)}
    packed = [[ei[r["exp"]], r["strike"], 0 if r["cp"] == "C" else 1,
               round(r["last"], 3), int(r["vol"]), int(r["oi"]), int(r["doi"]),
               round(r["iv"], 4)] for r in rows]
    packed.sort(key=lambda x: (x[0], x[1], x[2]))
    obj = {"id": uid, "market": market, "code": code, "name": name, "kind": kind,
           "price": round(spot, 3), "chg": round(chg, 2), "mult": mult,
           "asof": asof, "expiries": exps, "rows": packed,
           "tot_vol": sum(r["vol"] for r in rows), "tot_oi": sum(r["oi"] for r in rows),
           "call_vol": sum(r["vol"] for r in rows if r["cp"] == "C"),
           "put_vol": sum(r["vol"] for r in rows if r["cp"] == "P"),
           "call_oi": sum(r["oi"] for r in rows if r["cp"] == "C"),
           "put_oi": sum(r["oi"] for r in rows if r["cp"] == "P")}
    if extra:
        obj.update(extra)
    return obj


# ------------------------------------------------------------------ build
def build(hk_only=False, max_us=None):
    os.makedirs(CHAINS, exist_ok=True)
    # Load OI history *before* clearing the chain files.  The date-keyed
    # archive is now the authoritative source for US ΔOI (a genuine new
    # session is diffed against the previous recorded day); oihist.json is
    # still written at the end for backward compatibility with the browser
    # live-update path.
    oi_arc = OI.load_archive()
    prev_oi_hist = load_oihist().get("us", {})
    # Snapshot previous published universe/anomalies so a transient US API block
    # never wipes out existing US option chains or anomalies.
    prev_uni_items, prev_anom_items, prev_asof_us = [], [], None
    try:
        _pu = json.load(open(os.path.join(DATA, "universe.json"), encoding="utf-8"))
        prev_uni_items = [x for x in (_pu.get("items") or []) if x.get("market") == "US"]
        prev_asof_us = _pu.get("asof_us")
    except Exception:
        pass
    try:
        _pa = json.load(open(os.path.join(DATA, "anomalies.json"), encoding="utf-8"))
        prev_anom_items = [x for x in (_pa.get("items") or []) if x.get("market") == "US"]
    except Exception:
        pass
    meta = {"generated_at": datetime.now(timezone(timedelta(hours=8))).isoformat(timespec="seconds"),
            "sources": {
                "hk": "HKEX daily derivatives reports (stock & index options), official contract-size table",
                "us": ("Nasdaq option chain API (China / HK ADRs >= USD 500m, "
                       "Nasdaq-100 members, largest US caps, NDX index options)"),
                "quotes": "Tencent Finance real-time quotes & daily bars; Nasdaq historical bars",
            }}

    # ---- locate latest HKEX report date
    hk_date, dqe_lines = None, None
    for d in hk_trading_days_back(8):
        ymd = d.strftime("%y%m%d")
        lines = fetch_hkex_report("dqe", ymd)
        if lines:
            hk_date, dqe_lines = d.strftime("%Y-%m-%d"), lines
            log("HKEX stock-option report:", hk_date)
            break
    if not dqe_lines:
        log("FATAL: no HKEX report found")
        return 1

    classes, summary = parse_hkex_stock_options(dqe_lines)
    cmap = hkex_class_table_cached()
    log("classes parsed:", len(classes), "class table:", len(cmap))

    universe, chains, anomalies = [], {}, []
    global CALIB
    CALIB = load_calibration()
    log("calibration:", CALIB.get("window"), "base_up", CALIB.get("base_up"),
        "buckets", len(CALIB.get("buckets") or {}))

    # ---- HK stock options
    quote_codes, idmap = [], {}
    for c in classes:
        info = cmap.get(c["ats"], {})
        sehk = (info.get("sehk") or summary.get(c["ats"], {}).get("sehk") or "").strip()
        if not re.match(r"^\d{5}$", sehk):
            continue
        uid = f"HK_{sehk}"
        idmap[c["ats"]] = uid
        quote_codes.append("hk" + sehk)
    q = hk_quotes(quote_codes)
    log("hk quotes:", len(q))

    for c in classes:
        info = cmap.get(c["ats"], {})
        sehk = (info.get("sehk") or summary.get(c["ats"], {}).get("sehk") or "").strip()
        if not re.match(r"^\d{5}$", sehk) or not c["rows"]:
            continue
        uid = f"HK_{sehk}"
        mult = info.get("mult") or 1000
        qq = q.get("hk" + sehk, {})
        spot = qq.get("price") or c["close"]
        chg = qq.get("chg_pct", 0.0)
        name = qq.get("name") or c["name"].title()
        sm = summary.get(c["ats"], {})
        aiv = sm.get("iv") or atm_iv(c["rows"], spot)
        chains[uid] = chain_pack(uid, "HK", sehk, name, "stock", spot, chg, mult,
                                 c["rows"], hk_date,
                                 {"group": GROUP_CN, "ats": c["ats"],
                                  "name_en": c["name"].title(), "iv_atm": round(aiv, 4),
                                  "vol": sm.get("vol", 0), "oi": sm.get("oi", 0)})
        universe.append({"id": uid, "market": "HK", "code": sehk, "ats": c["ats"],
                         "name": name, "name_en": c["name"].title(), "kind": "stock",
                         "group": GROUP_CN, "radar": True,
                         "price": round(spot, 3), "chg": round(chg, 2), "mult": mult,
                         "iv_atm": round(aiv, 4), "vol": sm.get("vol", 0),
                         "oi": sm.get("oi", 0)})

    log("HK chains:", len(chains))

    # ---- HK index options (HSI / MHI / HSCEI / HSTECH)
    ymd = hk_date[2:4] + hk_date[5:7] + hk_date[8:10]
    qi = hk_quotes([c[3] for c in HK_INDEX])
    log("index quotes:", list(qi))
    for ix in hk_index_chains(ymd, qi):
        uid = "HKX_" + ix["code"]
        aiv = atm_iv(ix["rows"], ix["spot"])
        chains[uid] = chain_pack(uid, "HK", ix["code"], ix["name"], "index", ix["spot"],
                                 ix["chg"], ix["mult"], ix["rows"], hk_date,
                                 {"group": GROUP_IDX, "name_en": ix["name_en"],
                                  "iv_atm": round(aiv, 4)})
        universe.append({"id": uid, "market": "HK", "code": ix["code"], "ats": ix["code"],
                         "name": ix["name"], "name_en": ix["name_en"], "kind": "index",
                         "group": GROUP_IDX, "radar": False,
                         "price": round(ix["spot"], 2), "chg": round(ix["chg"], 2),
                         "mult": ix["mult"], "iv_atm": round(aiv, 4),
                         "vol": sum(r["vol"] for r in ix["rows"]),
                         "oi": sum(r["oi"] for r in ix["rows"])})

    # ---- US: China/HK ADRs + Nasdaq-100 + large caps (chain lookup only)
    us_date = None
    if not hk_only:
        targets = {}
        adr = us_universe()
        for s, v in adr.items():
            targets[s] = dict(v, group=GROUP_CN)
        log("US ADR universe:", len(adr))
        ndx = us_list("nasdaq100")
        for s, v in ndx.items():
            targets[s] = dict(v, group=GROUP_NDX)
        log("Nasdaq-100:", len(ndx))
        extra = us_large_caps(320, exclude=set(targets))
        for s, v in extra.items():
            targets[s] = dict(v, group=GROUP_SPX)
        log("large caps (chain lookup only):", len(extra))

        syms = sorted(targets, key=lambda s: -(targets[s].get("mcap") or 0))
        if max_us:
            syms = syms[:max_us]
        log("US targets:", len(syms))

        def one_us(sym):
            t = targets[sym]
            lt, rows = us_chain(sym)
            if not rows:
                return None
            spot = t.get("price") or max((r["strike"] for r in rows if r["oi"] > 0), default=0)
            if not spot:
                return None
            asof = us_data_date(lt) or datetime.now(timezone(timedelta(hours=8))).strftime("%Y-%m-%d")
            today = datetime.strptime(asof, "%Y-%m-%d").date()
            # Derive per-contract ΔOI from the date-keyed OI archive.  A genuine
            # new session is diffed against the previous *recorded* day; a stale
            # "AS OF" rollover (identical OI levels) reuses the last real ΔOI and
            # never poisons the baseline.  Every session is archived for later
            # per-day replay.
            apply_doi_archive(rows, oi_arc, "US", sym, asof)
            for r in rows:
                T = max((datetime.strptime(r["exp"], "%Y-%m-%d").date() - today).days, 0) / 365.0
                mid = (r["bid"] + r["ask"]) / 2 if r["bid"] > 0 and r["ask"] > 0 else r["last"]
                iv = bs_iv(mid, spot, r["strike"], T, r["cp"]) if mid > 0 else None
                r["iv"] = round(iv, 4) if iv else 0.0
            return sym, t, rows, spot, asof

        got = 0
        with ThreadPoolExecutor(max_workers=4) as ex:
            for res in ex.map(one_us, syms):
                if not res:
                    continue
                sym, t, rows, spot, asof = res
                us_date = max(us_date or asof, asof)
                uid = f"US_{sym}"
                aiv = atm_iv(rows, spot)
                chg_us = t.get("chg") or 0.0
                chains[uid] = chain_pack(uid, "US", sym, t["name"], "stock", spot,
                                         chg_us, 100, rows, asof,
                                         {"group": t["group"], "mcap": t.get("mcap"),
                                          "iv_atm": round(aiv, 4)})
                universe.append({"id": uid, "market": "US", "code": sym,
                                 "name": t["name"], "name_en": t["name"],
                                 "kind": "stock", "group": t["group"],
                                 "radar": t["group"] != GROUP_SPX,
                                 "price": round(spot, 3), "chg": round(chg_us, 2),
                                 "mult": 100, "mcap": t.get("mcap"),
                                 "iv_atm": round(aiv, 4),
                                 "vol": sum(r["vol"] for r in rows),
                                 "oi": sum(r["oi"] for r in rows)})
                got += 1
                if got % 25 == 0:
                    log("  us chains", got, "/", len(syms))
        log("US chains:", got)

        # Nasdaq-100 index options (chain lookup only)
        lt, rows = us_chain("NDX", assetclass="index")
        if rows:
            asof = us_data_date(lt) or us_date or datetime.now(timezone(timedelta(hours=8))).strftime("%Y-%m-%d")
            today = datetime.strptime(asof, "%Y-%m-%d").date()
            spot = us_index_value(lt) or max((r["strike"] for r in rows if r["oi"] > 0), default=0) or 0
            apply_doi_archive(rows, oi_arc, "US", "NDX", asof)
            for r in rows:
                T = max((datetime.strptime(r["exp"], "%Y-%m-%d").date() - today).days, 0) / 365.0
                mid = (r["bid"] + r["ask"]) / 2 if r["bid"] > 0 and r["ask"] > 0 else r["last"]
                iv = bs_iv(mid, spot, r["strike"], T, r["cp"]) if mid > 0 else None
                r["iv"] = round(iv, 4) if iv else 0.0
            uid = "USX_NDX"
            chains[uid] = chain_pack(uid, "US", "NDX", "纳斯达克100指数", "index", spot,
                                     0.0, 100, rows, asof,
                                     {"group": GROUP_IDX, "name_en": "Nasdaq-100 Index",
                                      "iv_atm": round(atm_iv(rows, spot), 4)})
            universe.append({"id": uid, "market": "US", "code": "NDX", "ats": "NDX",
                             "name": "纳斯达克100指数", "name_en": "Nasdaq-100 Index",
                             "kind": "index", "group": GROUP_IDX, "radar": False,
                             "price": round(spot, 2), "chg": 0.0, "mult": 100,
                             "iv_atm": round(atm_iv(rows, spot), 4),
                             "vol": sum(r["vol"] for r in rows),
                             "oi": sum(r["oi"] for r in rows)})
            log("NDX index options:", len(rows))

        # Key US ETF option chains (macro & China-asset proxies: FXI, KWEB, QQQ, SPY)
        US_ETFS = [
            ("FXI", "中国大盘股ETF (FXI)", GROUP_CN),
            ("KWEB", "中概互联网ETF (KWEB)", GROUP_CN),
            ("QQQ", "纳指100 ETF (QQQ)", GROUP_IDX),
            ("SPY", "标普500 ETF (SPY)", GROUP_IDX),
        ]
        etf_q = hk_quotes(["us" + e[0] for e in US_ETFS])
        for esym, ename, egrp in US_ETFS:
            lt, rows = us_chain(esym, assetclass="etf")
            if not rows:
                continue
            asof = us_data_date(lt) or us_date or datetime.now(timezone(timedelta(hours=8))).strftime("%Y-%m-%d")
            today = datetime.strptime(asof, "%Y-%m-%d").date()
            qq = etf_q.get("us" + esym) or {}
            m_px = re.search(r"\$([\d,]+\.\d+)", lt or "")
            spot = (num(m_px.group(1)) if m_px else 0.0) or qq.get("price") or max((r["strike"] for r in rows if r["oi"] > 0), default=0)
            if not spot:
                continue
            apply_doi_archive(rows, oi_arc, "US", esym, asof)
            for r in rows:
                T = max((datetime.strptime(r["exp"], "%Y-%m-%d").date() - today).days, 0) / 365.0
                mid = (r["bid"] + r["ask"]) / 2 if r["bid"] > 0 and r["ask"] > 0 else r["last"]
                iv = bs_iv(mid, spot, r["strike"], T, r["cp"]) if mid > 0 else None
                r["iv"] = round(iv, 4) if iv else 0.0
            uid = "US_" + esym
            aiv = atm_iv(rows, spot)
            chg_e = qq.get("chg_pct", 0.0)
            chains[uid] = chain_pack(uid, "US", esym, ename, "etf", spot, chg_e, 100, rows, asof,
                                     {"group": egrp, "name_en": esym, "iv_atm": round(aiv, 4)})
            universe.append({"id": uid, "market": "US", "code": esym, "ats": esym,
                             "name": ename, "name_en": esym, "kind": "etf",
                             "group": egrp, "radar": False,
                             "price": round(spot, 3), "chg": round(chg_e, 2), "mult": 100,
                             "iv_atm": round(aiv, 4),
                             "vol": sum(r["vol"] for r in rows),
                             "oi": sum(r["oi"] for r in rows)})
            log("  US ETF options:", esym, len(rows), "spot", spot)

        # Fallback: if US API completely failed, preserve previous US chains & universe
        us_preserved = False
        if got == 0 and prev_uni_items:
            log("WARN: US fetch returned 0 chains; preserving previous US snapshot asof", prev_asof_us)
            us_date = prev_asof_us
            us_preserved = True
            for x in prev_uni_items:
                universe.append(x)
                cp_path = os.path.join(CHAINS, x["id"] + ".json")
                if os.path.exists(cp_path):
                    try:
                        chains[x["id"]] = json.load(open(cp_path, encoding="utf-8"))
                    except Exception:
                        pass

    # ---- anomaly detection + forecast
    vh = load_volhist()
    skewhist = load_skewhist()
    cands = []
    for uid, ch in chains.items():
        rows = [{"exp": ch["expiries"][r[0]], "strike": r[1],
                 "cp": "C" if r[2] == 0 else "P", "last": r[3], "vol": r[4],
                 "oi": r[5], "doi": r[6], "iv": r[7]} for r in ch["rows"]]
        if not rows or not ch["price"]:
            continue
        spot = ch["price"]
        asof = datetime.strptime(ch["asof"], "%Y-%m-%d").date()
        bv = base_volume(vh, ch["market"], ch["code"], ch["tot_oi"], ch["asof"])
        rvol = ch["tot_vol"] / max(bv, 1)
        # ΔOI now drives both markets: HKEX reports it directly; for US rows
        # it was derived from the previous OI snapshot in one_us()/NDX above.
        oi = oi_change_stats(rows, ch["tot_oi"])
        oi_n = oi_signal(oi, bv)
        # An OI-driven name shifts a large number of positions without a huge
        # volume spike; it still qualifies, with a tighter OI bar to avoid noise.
        oi_driven = bool(oi and oi_n >= 0.45 and oi["fresh"] >= 4000)
        hits = detect_anomalies(rows, spot, ch["mult"], ch["market"], asof, bv,
                                oi=oi, use_oi=True)
        strong = [h for h in hits if h["score"] >= 2.0][:12]
        if oi_driven:
            if len(strong) < 1:
                continue
        elif len(strong) < 2 or (len(strong) < 3 and rvol < 3.5):
            continue
        tot_prem = sum(h["prem"] for h in hits)
        usd_prem = tot_prem / (FX_HKD if ch["market"] == "HK" else 1.0)
        if not oi_driven and rvol < 1.8 and not (usd_prem >= 2.5e7 and rvol >= 1.2):
            continue                       # not unusual, and not a genuine whale day
        prem_floor = 0.0 if oi_driven else (8e5 if ch["market"] == "HK" else 1.5e5)
        if tot_prem < prem_floor:
            continue
        score0 = composite_score(hits, tot_prem, ch["market"], rvol, oi=oi, base_vol=bv)
        # direction uses only contracts that survive the expiry / deep-ITM filter
        elig = []
        for r in rows:
            dte = (datetime.strptime(r["exp"], "%Y-%m-%d").date() - asof).days
            if dte < 3:
                continue
            money = r["strike"] / spot if spot else 1
            itm = (spot > r["strike"]) if r["cp"] == "C" else (spot < r["strike"])
            if itm and abs(money - 1) > 0.12:
                continue
            elig.append(r)
        c_all = sum(r["vol"] * r["last"] * ch["mult"] for r in elig if r["cp"] == "C")
        p_all = sum(r["vol"] * r["last"] * ch["mult"] for r in elig if r["cp"] == "P")
        n_exp = sum(1 for r in rows
                    if r["vol"] > 0
                    and (datetime.strptime(r["exp"], "%Y-%m-%d").date() - asof).days <= 2)
        cands.append({"uid": uid, "ch": ch, "rows": rows, "hits": hits, "strong": strong,
                      "tot_prem": tot_prem, "score": score0, "flow_prem": (c_all, p_all),
                      "rvol": rvol, "base_vol": bv, "n_expiry": n_exp,
                      "oi": oi, "oi_n": oi_n, "oi_driven": oi_driven,
                      "group": ch.get("group")})

    log("candidates:", len(cands), "scores:",
        [c["score"] for c in sorted(cands, key=lambda x: -x["score"])[:8]])
    # each radar group gets its own top-5, so a quiet session in the China group
    # does not crowd out the Nasdaq-100 list (and vice versa)
    picked = []
    for g in (GROUP_CN, GROUP_NDX):
        grp = [c for c in cands if c.get("group") == g]
        sel = select_top(grp)
        log("group", g, "cands", len(grp), "picked",
            [(c["ch"]["code"], c["score"]) for c in sel])
        picked += sel

    for cand in picked:
        ch, rows, hits, strong = cand["ch"], cand["rows"], cand["hits"], cand["strong"]
        uid, spot, tot_prem, score0 = cand["uid"], ch["price"], cand["tot_prem"], cand["score"]
        hist = (hk_history("hk" + ch["code"]) if ch["market"] == "HK"
                else us_history(ch["code"]))
        if not hist:
            hist = []
        aiv = ch.get("iv_atm") or atm_iv(rows, spot)
        # Keep call_prem + put_prem strictly equal to tot_prem (summed over all hits)
        call_prem = sum(h["prem"] for h in hits if h["cp"] == "C")
        put_prem = sum(h["prem"] for h in hits if h["cp"] == "P")
        asof_d = datetime.strptime(ch["asof"], "%Y-%m-%d").date()
        fc = forecast(spot, strong, hist, aiv, CALIB, ch["market"], score0,
                      cand["flow_prem"], oi=cand.get("oi"), oi_driven=bool(cand.get("oi_driven")))
        fc["max_pain"] = max_pain(rows)
        fac = F.snapshot(rows, spot, asof_d, mult=ch["mult"], market=ch["market"])
        # Gamma Wall & Call/Put Walls on nearest expiry >= 5 DTE (fallback > 0 DTE)
        if fac.get("wall_exp"):
            fc["wall_exp"] = fac["wall_exp"]
            fc["call_wall"] = fac.get("call_wall")
            fc["call_wall_oi"] = fac.get("call_wall_oi")
            fc["put_wall"] = fac.get("put_wall")
            fc["put_wall_oi"] = fac.get("put_wall_oi")
            # keep wall_strike/wall_oi for backward compatibility (dominant side)
            if (fac.get("call_wall_oi") or 0) >= (fac.get("put_wall_oi") or 0):
                fc["wall_strike"], fc["wall_oi"] = fac.get("call_wall"), fac.get("call_wall_oi")
            else:
                fc["wall_strike"], fc["wall_oi"] = fac.get("put_wall"), fac.get("put_wall_oi")
        if fac.get("gamma_flip") is not None:
            fc["gamma_flip"] = fac["gamma_flip"]
        if fac.get("implied_move_pct") is not None:
            fc["implied_move_pct"] = fac["implied_move_pct"]
            fc["implied_move_exp"] = fac.get("implied_move_exp")
        net = call_prem - put_prem
        direction = {"看涨": "bullish", "看跌": "bearish"}.get(fc["verdict"], "mixed")
        v5_skew = (cand.get("oi") or {}).get("skew", 0.0) or 0.0
        pers = persistence(skewhist.get(ch["code"], []), v5_skew)
        # Premium-weighted average DTE & VWAP strike of unusual contracts
        w_tot = sum(max(h["prem"], 1) for h in strong)
        avg_dte = round(sum(h["dte"] * max(h["prem"], 1) for h in strong) / w_tot, 1) if w_tot else None
        vwap_k = round(sum(h["strike"] * max(h["prem"], 1) for h in strong) / w_tot, 2) if w_tot else None
        anomalies.append({
            "id": uid, "market": ch["market"], "code": ch["code"], "name": ch["name"],
            "kind": ch["kind"], "group": ch.get("group"), "price": ch["price"],
            "chg": ch["chg"], "mult": ch["mult"],
            "asof": ch["asof"], "score": score0, "direction": direction,
            "call_prem": round(call_prem), "put_prem": round(put_prem),
            "net_prem": round(net), "tot_prem": round(tot_prem),
            "n_hits": len(hits), "n_strong": len(strong),
            "vol": ch["tot_vol"], "oi": ch["tot_oi"],
            "call_vol": ch["call_vol"], "put_vol": ch["put_vol"],
            "iv_atm": round(aiv, 4),
            "rvol": round(cand["rvol"], 2), "base_vol": round(cand["base_vol"]),
            "n_expiry": cand["n_expiry"],
            "avg_dte": avg_dte, "vwap_strike": vwap_k,
            "oi_change": cand.get("oi"), "oi_n": round(cand.get("oi_n", 0), 3),
            "oi_driven": bool(cand.get("oi_driven")),
            "contracts": strong,
            "forecast": fc,
            "factors": fac,
            "v5_skew": round(v5_skew, 4),
            "skew_persist3": pers,
            "atr_pct": round(atr_pct(hist), 4) if hist else None,
        })

    for a in anomalies:
        ch = chains.get(a["id"])
        if not ch:
            continue
        hist = (hk_history("hk" + ch["code"]) if ch["market"] == "HK"
                else us_history(ch["code"]))
        ch["hist"] = [{"d": b["d"], "c": round(b["c"], 3)} for b in hist[-70:]]

    if not hk_only and not any(a.get("market") == "US" for a in anomalies) and prev_anom_items and not any(x.get("market") == "US" and x.get("kind") == "stock" for x in universe if x.get("radar")):
        anomalies.extend(prev_anom_items)
    anomalies.sort(key=lambda x: x["score"], reverse=True)

    # ---- paper-trading ledger (one book per session, idempotent)
    try:
        import paper as PB
        led_path = os.path.join(DATA, "paper.json")
        led = PB.load(led_path)
        book_day = max([x for x in (hk_date, us_date) if x] or [hk_date])
        if led is None:
            base = 100.0
            try:
                with open(os.path.join(DATA, "backtest.json"), encoding="utf-8") as f:
                    pv = ((json.load(f) or {}).get("paper") or {}).get("nav") or []
                if pv:
                    base = pv[-1]["nav"]      # continue where the replay ends
            except Exception:                                 # noqa: BLE001
                pass
            led = {"start_nav": base, "positions": [], "closed": [], "nav": [],
                   "signals": [], "created": book_day}
        led = PB.step(led, anomalies, chains, book_day, CALIB)
        PB.save(led_path, led)
        log("paper book:", led["today"])
    except Exception as e:                                    # noqa: BLE001
        log("paper book failed:", repr(e))

    # ---- persist today's totals for tomorrow's relative-volume baseline
    snap_hk = {ch["code"]: ch["tot_vol"] for ch in chains.values() if ch["market"] == "HK"}
    snap_us = {ch["code"]: ch["tot_vol"] for ch in chains.values() if ch["market"] == "US"}
    if snap_hk:
        vh.setdefault("hk", {})[hk_date] = snap_hk
    if snap_us and us_date:
        vh.setdefault("us", {})[us_date] = snap_us
    save_volhist(vh)
    # Persist this session's OI as the baseline for the next build's US ΔOI.
    save_oihist(prev_oi_hist, chains, us_date or hk_date)

    # Append every chain's OI level map to the date-keyed archive.  Idempotent:
    # re-recording the same date replaces it.  Then materialise the small
    # browser-facing oi_daily.json used by the radar "每日 ΔOI 变化" panel.
    for _ch in chains.values():
        _exps = _ch["expiries"]
        _oi = {}
        for _r in _ch["rows"]:
            _oi[_exps[_r[0]] + "|" + str(_r[1]) + "|" + ("C" if _r[2] == 0 else "P")] = _r[5]
        OI.record_snapshot(oi_arc, "HK" if _ch["market"] == "HK" else "US",
                           _ch["code"], _ch["asof"], _oi)
    if not oi_arc.get("source"):
        oi_arc["source"] = ("Nasdaq option-chain API (US, OI levels diffed between sessions) / "
                            "HKEX daily derivatives reports (HK, change in OI authoritative)")
    OI.save_archive(oi_arc)
    OI.write_daily(oi_arc)
    log("oi archive:", len(oi_arc["dates"]), "dates,", len(oi_arc["symbols"]), "symbols")

    # Append today's v5 OI-skew per code for the persistence feature. The
    # top-level "_asof" guards against double-appending on repeated same-day
    # builds; arrays are per-code skew histories (oldest first, capped at 30).
    if skewhist.get("_asof") != hk_date:
        for uid, ch in chains.items():
            if ch["market"] != "HK":    # persistence validated on HK only
                continue
            frows = [{"exp": ch["expiries"][r[0]], "strike": r[1],
                      "cp": "C" if r[2] == 0 else "P", "last": r[3], "vol": r[4],
                      "oi": r[5], "doi": r[6], "iv": r[7]} for r in ch["rows"]]
            st = oi_change_stats(frows, ch["tot_oi"])
            arr = skewhist.setdefault(ch["code"], [])
            arr.append(round(st.get("skew", 0.0), 4))
            if len(arr) > 30:
                del arr[:-30]
        skewhist["_asof"] = hk_date
        save_skewhist(skewhist)

    # ---- attach IV-surface factor snapshot to every chain (both markets).
    # HK rows carry IV straight from the HKEX report; US rows carry IV solved
    # from the mid price. Both use the same pure functions so the numbers are
    # directly comparable; US has no archived chain history, so its factors
    # are a current snapshot only (the page labels this).
    ivhist = load_ivhist()
    for uid, ch in chains.items():
        frows = F.unpack(ch)
        if frows and ch.get("price"):
            ch["factors"] = F.snapshot(frows, ch["price"], ch["asof"],
                                       mult=ch.get("mult") or 100,
                                       market=ch.get("market") or "US")
            ch["surface"] = F.iv_surface(frows, ch["price"], ch["asof"])
        aiv_c = ch.get("iv_atm") or (ch.get("factors") or {}).get("term_near_iv") or 0
        if aiv_c > 0:
            rec = ivhist.setdefault(uid, {})
            rec[ch["asof"]] = round(aiv_c, 4)
            if len(rec) > 252:
                for old_d in sorted(rec)[:-252]:
                    rec.pop(old_d, None)
            ivr, ivp, nobs = iv_rank_pct(list(rec.values()), aiv_c)
            if ch.get("factors") is not None:
                ch["factors"]["iv_rank"] = ivr
                ch["factors"]["iv_pct"] = ivp
                ch["factors"]["iv_obs"] = nobs
    save_ivhist(ivhist)
    for a in anomalies:
        ch = chains.get(a["id"])
        if ch and ch.get("factors"):
            a["factors"]["iv_rank"] = ch["factors"].get("iv_rank")
            a["factors"]["iv_pct"] = ch["factors"].get("iv_pct")
            a["factors"]["iv_obs"] = ch["factors"].get("iv_obs")
    log("chain factors attached:", sum(1 for c in chains.values() if "factors" in c))

    # ---- write chain files and prune only files no longer in chains
    keep_files = {uid + ".json" for uid in chains}
    for uid, ch in chains.items():
        with open(os.path.join(CHAINS, uid + ".json"), "w", encoding="utf-8") as f:
            json.dump(ch, f, ensure_ascii=False, separators=(",", ":"))
    for fn in os.listdir(CHAINS):
        if fn.endswith(".json") and fn not in keep_files:
            try:
                os.remove(os.path.join(CHAINS, fn))
            except Exception:
                pass
    log("chains written:", len(chains))

    # Attach whole-chain net ΔOI (call / put) to every monitored name so the
    # "与前一日 OI 边际变动" leaderboard can rank all names, not just anomalies.
    doi_by_id = {uid: doi_net(ch) for uid, ch in chains.items()}
    fac_by_id = {uid: ch.get("factors") for uid, ch in chains.items()}
    dedup = {}
    for x in universe:
        prev = dedup.get(x["id"])
        if prev is None or (x.get("vol") or 0) > (prev.get("vol") or 0):
            dedup[x["id"]] = x
    universe = list(dedup.values())
    for x in universe:
        c, p = doi_by_id.get(x["id"], (0, 0))
        x["c_doi"] = c
        x["p_doi"] = p
        fac = fac_by_id.get(x["id"]) or {}
        for k in ("iv_skew_25d", "term_slope", "pcr_vol", "pcr_oi",
                  "pcr_oi_delta", "gex", "gex_per_oi"):
            x[k] = fac.get(k)
    # ---- price history for the OI leaderboard names.  The OI detail panel draws
    #      the same price chart as the radar detail, but only anomaly chains
    #      carry `hist`; fetch it for the ~40 TOP10 names and rewrite their files.
    try:
        need = HIST.oi_top_ids(universe)   # Call + Put leaderboards (up to 80 names)

        def _fill(uid):
            ch = chains.get(uid)
            if not ch or ch.get("hist"):
                return False
            h = (hk_history("hk" + ch["code"]) if ch["market"] == "HK"
                 else us_history(ch["code"]))
            if not h:
                return False
            ch["hist"] = [{"d": b["d"], "c": round(b["c"], 3)} for b in h[-70:]]
            with open(os.path.join(CHAINS, uid + ".json"), "w", encoding="utf-8") as f:
                json.dump(ch, f, ensure_ascii=False, separators=(",", ":"))
            return True

        with ThreadPoolExecutor(max_workers=6) as ex:
            got = sum(1 for v in ex.map(_fill, need) if v)
        log("oi leaderboard hist attached:", got, "/", len(need), "(Call+Put)")
    except Exception as e:                                    # noqa: BLE001
        log("oi leaderboard hist failed:", repr(e))

    universe.sort(key=lambda x: (x.get("group") or "", x["market"], -(x.get("vol") or 0)))
    with open(os.path.join(DATA, "universe.json"), "w", encoding="utf-8") as f:
        json.dump({"asof_hk": hk_date, "asof_us": us_date, "items": universe},
                  f, ensure_ascii=False, separators=(",", ":"))
    with open(os.path.join(DATA, "anomalies.json"), "w", encoding="utf-8") as f:
        json.dump({"asof_hk": hk_date, "asof_us": us_date, "items": anomalies},
                  f, ensure_ascii=False, separators=(",", ":"))

    # ---- archive this session's radar + OI leaderboard for the history page.
    #      One file per HK trade date, idempotent; failures never break a build.
    try:
        hrec = HIST.record({"asof_hk": hk_date, "asof_us": us_date, "items": anomalies},
                           {"items": universe})
        if hrec:
            log("history archived:", hrec["date"], "anomalies", hrec["n_anom"],
                "oi_top", hrec["n_oi"], "days", hrec["dates"])
    except Exception as e:                                    # noqa: BLE001
        log("history archive failed:", repr(e))

    # Build macro volatility & cross-market ETF sentiment strip
    macro_q = hk_quotes(["hkVHSI", "hkHSI", "hkHSTECH"])
    macro = []
    if macro_q.get("hkVHSI") and macro_q["hkVHSI"].get("price"):
        vhsi = macro_q["hkVHSI"]
        macro.append({"sym": "VHSI", "name": "恒指波幅", "price": round(vhsi["price"], 2),
                      "chg": round(vhsi.get("chg_pct", 0.0), 2), "kind": "vol"})
    for uid, label in [("HKX_HSI", "恒指"), ("HKX_HSTECH", "恒科"),
                       ("US_FXI", "FXI"), ("US_KWEB", "KWEB"),
                       ("US_QQQ", "QQQ"), ("US_SPY", "SPY"), ("USX_NDX", "NDX")]:
        ch = chains.get(uid)
        if not ch:
            continue
        fac = ch.get("factors") or {}
        macro.append({
            "id": uid, "sym": ch["code"], "name": label,
            "price": ch.get("price"), "chg": ch.get("chg", 0.0),
            "iv_atm": ch.get("iv_atm"),
            "pcr_vol": fac.get("pcr_vol"),
            "pcr_oi": fac.get("pcr_oi"),
            "gex": fac.get("gex"),
            "implied_move_pct": fac.get("implied_move_pct"),
            "kind": "chain",
        })

    meta.update({
        "update": {"policy": ("在港股盘后与美股 OCC 结算窗口自动探测港交所日报与 Nasdaq 期权数据；"
                              "港股或美股数据源推进至新交易日、或有效美股未平仓量指纹变化时立即重建并发布"
                              "（探测失败不覆盖旧数据，不运行回测）。"),
                   "checked_at": meta["generated_at"], "us_data_date": us_date,
                   "us_fresh": None},
        "hk_trade_date": hk_date, "us_trade_date": us_date,
        "macro": macro,
        "counts": {"hk_classes": sum(1 for x in universe
                                     if x["market"] == "HK" and x.get("kind") == "stock"),
                   "hk_index": sum(1 for x in universe
                                   if x["market"] == "HK" and x.get("kind") == "index"),
                   "us_adr": sum(1 for x in universe
                                 if x.get("group") == GROUP_CN and x["market"] == "US"),
                   "us_ndx": sum(1 for x in universe if x.get("group") == GROUP_NDX),
                   "us_extra": sum(1 for x in universe if x.get("group") == GROUP_SPX),
                   "us_index": sum(1 for x in universe
                                   if x["market"] == "US" and x.get("kind") == "index"),
                   "chains": len(chains), "anomalies": len(anomalies),
                   "anomalies_cn": sum(1 for a in anomalies if a.get("group") == GROUP_CN),
                   "anomalies_ndx": sum(1 for a in anomalies if a.get("group") == GROUP_NDX)},
    })
    with open(os.path.join(DATA, "meta.json"), "w", encoding="utf-8") as f:
        json.dump(meta, f, ensure_ascii=False, indent=1)
    log("anomalies:", len(anomalies))
    return 0


if __name__ == "__main__":
    sys.exit(build(hk_only="--hk-only" in sys.argv,
                   max_us=int(sys.argv[sys.argv.index("--max-us") + 1])
                   if "--max-us" in sys.argv else None))
