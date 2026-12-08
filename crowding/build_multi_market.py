#!/usr/bin/env python3
"""Build unified multi-market crowding datasets for HK / US / CN.

Output: market-data.js -> window.CROWD_MARKETS = {
  meta, themes:{hk:[...],us:[...],cn:[...]},
  markets:{
    hk:{code,name,currency,asof,start,dates,mkt:{a,v},ind:{...},universe,stockNames,mcap,mcapN,eligible},
    us:{...}, cn:{...}
  }
}
Per-stock crowding history is emitted in market-api.js -> window.CROWD_MARKET_STOCK = {
  hk:{dates:[...], ratio:{code:[share*10000 ints]}}, us:{...}, cn:{...}
}
"""
import json, time, requests, concurrent.futures, os
from collections import defaultdict
from datetime import datetime

from universes import US_RAW, CN_RAW, HK_THEMES, US_THEMES, CN_THEMES, cn_symbol

REPO = os.environ.get("REPO") or os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CROWD = f"{REPO}/crowding"
START = "2024-01-01"
END = "2030-12-31"
H = {"User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15", "Referer": "https://gu.qq.com/"}
URL_HK = "https://ifzq.gtimg.cn/appstock/app/hkfqkline/get"
URL_US = "https://ifzq.gtimg.cn/appstock/app/usfqkline/get"
URL_CN = "https://ifzq.gtimg.cn/appstock/app/fqkline/get"
URL_Q = "https://qt.gtimg.cn/q="

# Sanity bounds for a single stock's close price (guards against corrupted feeds
# where volume-scale integers leak into the OHLC fields). Max legitimate prices:
# US BRK.B ~ 600, CN 600519 ~ 1500, HK large caps < 100000.
MAX_PRICE = {"us": 5000.0, "cn": 10000.0, "hk": 100000.0}
REF_PRICE = {}  # code -> current reference price from quote API


def fetch_ref_prices(sym_by_code):
    """Fetch current price per code from the quote API for bar sanity checks."""
    global REF_PRICE
    REF_PRICE = {}
    items = list(sym_by_code.items())
    for i in range(0, len(items), 60):
        chunk = items[i:i+60]
        try:
            r = requests.get(URL_Q + ",".join(s for _, s in chunk), timeout=15)
            txt = r.content.decode("gbk", "ignore")
            import re
            for code, sym in chunk:
                m = re.search(r'v_' + re.escape(sym) + r'="([^"]*)"', txt)
                if m:
                    f = m.group(1).split("~")
                    if len(f) > 4:
                        try:
                            p = float(f[3] or 0)
                            if p > 0:
                                REF_PRICE[code] = p
                        except (ValueError, TypeError):
                            pass
        except Exception:
            pass
    return REF_PRICE

# ---------------------------------------------------------------------------
# Resolve US symbol suffix (.OQ for NASDAQ, .N for NYSE/AMEX) by probing.
# Returns (resolved_symbol, url_template_key) or None.
# ---------------------------------------------------------------------------
def resolve_us(code):
    for suffix in (".OQ", ".N"):
        sym = "us" + code + suffix
        try:
            r = requests.get(URL_US, params={"param": f"{sym},day,{START},2030-12-31,800,qfq"},
                             headers=H, timeout=15)
            d = (r.json().get("data") or {}).get(sym) or {}
            rows = d.get("qfqday") or d.get("day") or []
            if rows:
                return sym
        except Exception:
            pass
    return None


def fetch_bars(args):
    """Fetch daily bars -> {code: {date: (close, volume, amount)}}.

    Robustness:
      * US/CN feeds occasionally return corrupted OHLC where the price fields
        carry volume-scale integers (e.g. PARA.OQ showed 1e4-1e8). We reject any
        bar whose close is outside a sane absolute range for the market, and
        cross-check reference price from the quote API when available.
      * CN A-share volume unit differs: main-board codes report volume in 手
        (lots of 100 shares) while STAR (688/689) report in 股 (shares). We
        normalise main-board volume by 100 so that vol*close is a consistent
        turnover proxy across all CN stocks.
    """
    code, sym, url, market = args
    # reference price (from quote snapshot) used to reject corrupted bars
    ref = REF_PRICE.get(code, 0.0)
    for attempt in range(3):
        try:
            r = requests.get(url, params={"param": f"{sym},day,{START},{END},800,qfq"},
                             headers=H, timeout=25)
            d = ((r.json().get("data") or {}).get(sym) or {})
            rows = d.get("qfqday") or d.get("day") or []
            out = {}
            for row in rows:
                if len(row) < 6:
                    continue
                dt = row[0]
                if dt < START:
                    continue
                try:
                    close = float(row[2])
                    vol = float(row[5]) if len(row) > 5 else 0.0
                    # --- price sanity: reject corrupted bars ----------------
                    if close <= 0 or close > MAX_PRICE.get(market, 1e5):
                        continue
                    if ref > 0 and (close > ref * 10 or close < ref / 10):
                        continue
                    # --- volume unit normalisation (CN main board = 手) -----
                    if market == "cn" and not code.startswith(("688", "689")):
                        vol = vol * 100.0
                    # HK qfqday has amount at index 8; US/CN fqkline have only volume
                    amt = float(row[8]) if len(row) > 8 and row[8] else 0.0
                    if amt <= 0 and close > 0:
                        amt = vol * close  # proxy: turnover value
                    if amt <= 0:
                        continue
                except (ValueError, TypeError):
                    continue
                out[dt] = (close, vol, amt)
            return code, out
        except Exception:
            if attempt == 2:
                return code, {}
            time.sleep(0.4 * (attempt + 1))
    return code, {}


def fetch_quote(codes_syms):
    """Fetch latest quote snapshot for market cap. codes_syms: list of (code, quote_symbol)."""
    caps = {}
    for i in range(0, len(codes_syms), 60):
        chunk = codes_syms[i:i+60]
        try:
            r = requests.get(URL_Q + ",".join(s for _, s in chunk), timeout=15)
            txt = r.content.decode("gbk", "ignore")
            import re
            for code, sym in chunk:
                # match v_<sym>="..."
                m = re.search(r'v_' + re.escape(sym) + r'="([^"]*)"', txt)
                if m:
                    f = m.group(1).split("~")
                    if len(f) > 45:
                        try:
                            caps[code] = float(f[44] or 0)  # 亿 (local currency)
                        except (ValueError, TypeError):
                            pass
        except Exception:
            pass
    return caps


def build_market(codes_raw, universe, stock_names, bars, caps, code, name, currency, sym_prefix):
    """Aggregate per-stock bars into market/industry series."""
    dates = sorted({dt for b in bars.values() for dt in b})
    if not dates:
        raise RuntimeError(f"no dates for {code}")
    N = len(dates)
    idx = {d: i for i, d in enumerate(dates)}
    mkt_a = [0.0] * N
    mkt_v = [0.0] * N
    inds = sorted(set(v[1] for v in universe.values()))
    ind_sector = {v[1]: v[2] for v in universe.values()}
    ind_a = defaultdict(lambda: [0.0] * N)
    ind_v = defaultdict(lambda: [0.0] * N)
    ind_n = defaultdict(int)
    for c in universe:
        ind_n[universe[c][1]] += 1

    stock_ratio = {}
    for c, b in bars.items():
        for dt, (close, vol, amt) in b.items():
            i = idx.get(dt)
            if i is None:
                continue
            mkt_a[i] += amt
            mkt_v[i] += vol
            if c in universe:
                ind = universe[c][1]
                ind_a[ind][i] += amt
                ind_v[ind][i] += vol

    # per-stock turnover share (share*10000 int) on the market date axis
    for c, b in bars.items():
        arr = []
        for i in range(N):
            m = mkt_a[i]
            amt = b.get(dates[i], (0, 0, 0))[2]
            arr.append(int(round(min((amt / m * 10000) if m > 0 else 0, 65535))))
        stock_ratio[c] = arr

    def rnd(a, d=2):
        return [round(x, d) for x in a]

    # industry-level market cap (亿 local currency) + per-stock snapshot
    ind_cap = defaultdict(float)
    mcap_stock = {}
    for c in universe:
        cap = caps.get(c, 0)
        ind = universe[c][1]
        ind_cap[ind] += cap
        amt_yi = 0.0
        if c in stock_ratio and mkt_a:
            amt_yi = (stock_ratio[c][-1] / 10000 * mkt_a[-1]) / 1e8
        mcap_stock[c] = [round(cap, 2), round(amt_yi, 3)]
    mcap = {ind: round(v, 2) for ind, v in ind_cap.items()}
    mcapN = dict(ind_n)

    market = {
        "code": code, "name": name, "currency": currency,
        "asof": dates[-1], "start": dates[0], "generated": datetime.now().strftime("%Y-%m-%d"),
        "dates": dates,
        "mkt": {"a": rnd(mkt_a), "v": rnd(mkt_v)},
        "ind": {ind: {"s": ind_sector.get(ind, ""), "a": rnd(ind_a[ind]), "v": rnd(ind_v[ind])}
                for ind in inds},
        "universe": {c: list(universe[c]) for c in universe},
        "stockNames": dict(stock_names),
        "mcap": mcap, "mcapN": mcapN, "mcapStock": mcap_stock,
        "eligible": inds,
    }
    stock = {"dates": dates, "ratio": stock_ratio, "scale": 10000,
             "meta": {"code": code, "nStocks": len(stock_ratio), "days": N}}
    return market, stock


def main():
    t0 = time.time()
    markets = {}
    stocks = {}

    # ---------------- HK: reuse existing data.js + derived.js + api-data.js ----------------
    d = json.loads(open(f"{CROWD}/data.js", encoding="utf-8").read().replace("window.CROWD_DATA=", "", 1).rstrip().rstrip(";"))
    dv = json.loads(open(f"{CROWD}/derived.js", encoding="utf-8").read().replace("window.CROWD_DERIVED=", "", 1).rstrip().rstrip(";"))
    api = json.loads(open(f"{CROWD}/api-data.js", encoding="utf-8").read().replace("window.CROWD_API_DATA=", "", 1).rstrip().rstrip(";"))
    hk = {
        "code": "hk", "name": "港股", "currency": "HK$",
        "asof": d["asof"], "start": d["start"], "generated": d.get("generated", ""),
        "dates": d["dates"], "mkt": d["mkt"], "ind": d["ind"],
        "universe": d["universe"], "stockNames": d["stockNames"],
        "mcap": dv.get("mcap", {}), "mcapN": dv.get("mcapN", {}),
        "mcapStock": dv.get("mcapStock", {}),
        "eligible": dv["backtest"]["eligible"],
    }
    # Merge any HK preset-theme codes missing from api-data.js by fetching 12y history
    hist = json.loads(open(f"{CROWD}/history.js", encoding="utf-8").read().replace("window.CROWD_HISTORY=", "", 1).rstrip().rstrip(";"))
    hk_mkt_a = hist["mkt"]["a"]  # 12y market amount on api-data.js date axis
    hk_ratio = dict(api["ratio"])
    theme_codes = {c for pair in HK_THEMES for c in pair[1].split()}
    missing = sorted(c for c in theme_codes if c not in hk_ratio)
    if missing:
        print(f"[hk] fetching {len(missing)} missing theme stocks: {missing}", flush=True)
        api_dates = api["dates"]
        aidx = {dt: i for i, dt in enumerate(api_dates)}
        ends = ["2016-12-31", "2019-06-30", "2021-12-31", "2024-06-30", "2030-12-31"]
        mkt_a = hk_mkt_a

        def fetch_hk_theme(args):
            code, end = args
            sym = "hk" + code
            try:
                r = requests.get(URL_HK, params={"param": f"{sym},day,2005-01-01,{end},640,qfq"},
                                 headers=H, timeout=25)
                rows = ((r.json().get("data") or {}).get(sym) or {}).get("qfqday") or []
                out = {}
                for x in rows:
                    if len(x) > 8 and x[0] in aidx:
                        try:
                            out[aidx[x[0]]] = float(x[8] or 0)
                        except (ValueError, TypeError):
                            pass
                return code, out
            except Exception:
                return code, {}

        raw = defaultdict(dict)
        tasks = [(c, e) for c in missing for e in ends]
        with concurrent.futures.ThreadPoolExecutor(max_workers=32) as ex:
            for c, data in ex.map(fetch_hk_theme, tasks):
                raw[c].update(data)
        for c in missing:
            arr = []
            for i in range(len(api_dates)):
                m = mkt_a[i] if i < len(mkt_a) else 0
                v = raw[c].get(i, 0)
                arr.append(int(round(min((v / m * 10000) if m > 0 else 0, 65535))))
            hk_ratio[c] = arr
        print(f"[hk] merged {len(missing)} stocks; total {len(hk_ratio)}", flush=True)

    markets["hk"] = hk
    stocks["hk"] = {"dates": api["dates"], "ratio": hk_ratio, "scale": api["scale"],
                    "meta": {"code": "hk", "nStocks": len(hk_ratio), "days": len(api["dates"])}}
    print(f"[hk] reused data.js {len(hk['dates'])}d, api {len(hk_ratio)} stocks", flush=True)

    # ---------------- US ----------------
    print("[us] resolving symbols...", flush=True)
    us_syms = {}
    with concurrent.futures.ThreadPoolExecutor(max_workers=24) as ex:
        futs = {ex.submit(resolve_us, c): c for c in US_RAW}
        for i, fut in enumerate(concurrent.futures.as_completed(futs), 1):
            c = futs[fut]
            us_syms[c] = fut.result()
            if i % 40 == 0:
                print(f"  resolved {i}/{len(US_RAW)}", flush=True)
    us_syms = {c: s for c, s in us_syms.items() if s}
    print(f"[us] resolved {len(us_syms)}/{len(US_RAW)} symbols in {time.time()-t0:.0f}s", flush=True)

    fetch_ref_prices({c: "us" + c for c in us_syms})  # quote symbol = usAAPL
    tasks = [(c, sym, URL_US, "us") for c, sym in us_syms.items()]
    us_bars = {}
    with concurrent.futures.ThreadPoolExecutor(max_workers=32) as ex:
        for c, b in ex.map(fetch_bars, tasks):
            us_bars[c] = b
    print(f"[us] fetched {len(us_bars)} stocks in {time.time()-t0:.0f}s", flush=True)
    us_caps = fetch_quote([(c, "us" + c) for c in us_syms])  # quote symbol = usAAPL
    us_univ = {c: list(US_RAW[c]) for c in us_syms}
    us_names = {c: US_RAW[c][0] for c in us_syms}
    m, s = build_market(US_RAW, us_univ, us_names, us_bars, us_caps, "us", "美股", "US$", "us")
    markets["us"], stocks["us"] = m, s
    print(f"[us] built {len(m['dates'])}d, {len(m['ind'])} inds, {len(s['ratio'])} stocks", flush=True)

    # ---------------- CN ----------------
    cn_syms = {c: cn_symbol(c) for c in CN_RAW}
    fetch_ref_prices(cn_syms)  # quote symbols like sh600519
    tasks = [(c, sym, URL_CN, "cn") for c, sym in cn_syms.items()]
    cn_bars = {}
    with concurrent.futures.ThreadPoolExecutor(max_workers=32) as ex:
        for c, b in ex.map(fetch_bars, tasks):
            cn_bars[c] = b
    print(f"[cn] fetched {len(cn_bars)} stocks in {time.time()-t0:.0f}s", flush=True)
    cn_caps = fetch_quote([(c, sym) for c, sym in cn_syms.items()])
    cn_univ = {c: list(CN_RAW[c]) for c in CN_RAW}
    cn_names = {c: CN_RAW[c][0] for c in CN_RAW}
    m, s = build_market(CN_RAW, cn_univ, cn_names, cn_bars, cn_caps, "cn", "A股", "¥", "cn")
    markets["cn"], stocks["cn"] = m, s
    print(f"[cn] built {len(m['dates'])}d, {len(m['ind'])} inds, {len(s['ratio'])} stocks", flush=True)

    # ---------------- themes ----------------
    def themes_payload(mkt, pairs):
        return [{"id": f"{mkt}_{i}", "market": mkt, "name": n, "codes": cs.split()}
                for i, (n, cs) in enumerate(pairs)]
    themes = {
        "hk": themes_payload("hk", HK_THEMES),
        "us": themes_payload("us", US_THEMES),
        "cn": themes_payload("cn", CN_THEMES),
    }

    meta = {
        "generated": datetime.now().strftime("%Y-%m-%d"),
        "markets": ["hk", "us", "cn"],
        "perMarket": {c: {"name": markets[c]["name"], "days": len(markets[c]["dates"]),
                          "ind": len(markets[c]["ind"]), "stocks": len(stocks[c]["ratio"])}
                      for c in markets},
    }

    out = {"meta": meta, "themes": themes, "markets": markets}
    p1 = f"{CROWD}/market-data.js"
    with open(p1, "w", encoding="utf-8") as f:
        f.write("window.CROWD_MARKETS=")
        json.dump(out, f, separators=(",", ":"), ensure_ascii=False)
        f.write(";")
    print(f"wrote {p1} ({os.path.getsize(p1)/1024:.0f} KB)", flush=True)

    out2 = {"meta": meta, "stocks": stocks}
    p2 = f"{CROWD}/market-api.js"
    with open(p2, "w", encoding="utf-8") as f:
        f.write("window.CROWD_MARKET_STOCK=")
        json.dump(out2, f, separators=(",", ":"), ensure_ascii=False)
        f.write(";")
    print(f"wrote {p2} ({os.path.getsize(p2)/1024:.0f} KB)", flush=True)
    print(f"done in {time.time()-t0:.0f}s", flush=True)


if __name__ == "__main__":
    main()
