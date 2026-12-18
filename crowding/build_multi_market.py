#!/usr/bin/env python3
"""Build unified multi-market crowding datasets for HK / US / CN.

Key data-quality guarantees:
  1. Split / reverse-split / bonus-share immunity for US & CN turnover:
     Tencent's `qfqday` adjusts `close` for splits while keeping `vol`
     UNADJUSTED, so `vol * qfq_close` understates pre-split turnover by 3x-50x
     (NVDA 10:1, AVGO 10:1, CMG 50:1, WMT 3:1, BYD 10送8转12). We therefore
     fetch UNADJUSTED `day` bars for US & CN so `amt = raw_vol * raw_close`
     is exact and continuous across all corporate actions.
  2. Unified turnover unit (`万` local currency) across HK / US / CN so
     frontend KPIs, tables, and turnover/mcap ratios are 100% consistent.
  3. Segmented fetching (2 segments x 640 bars) to avoid Tencent's 640-bar cap.
  4. L1 intraday completeness gate (< 25% of trailing 20d avg turnover) for
     US and CN, preventing partial intraday bars from polluting crowding.
  5. Daily HK stock-ratio tail sync from `.hk_recent_cache.json` so HK custom
     themes never drop to 0% between weekly `api-data.js` rebuilds.
"""
import json, time, re, requests, concurrent.futures, os
from collections import defaultdict
from datetime import datetime

from universes import US_RAW, CN_RAW, HK_THEMES, US_THEMES, CN_THEMES, cn_symbol

REPO = os.environ.get("REPO") or os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CROWD = f"{REPO}/crowding"
START = "2024-01-01"
END = "2030-12-31"
UA = "Mozilla/5.0 (compatible; Google-Agent; +https://developers.google.com/crawling/docs/crawlers-fetchers/google-agent)"
H = {"User-Agent": UA, "Referer": "https://gu.qq.com/"}

URL_HK = "https://web.ifzq.gtimg.cn/appstock/app/hkfqkline/get"
# US: passing `,hfq` to usfqkline/get returns unadjusted `day` bars (raw close + raw vol)
URL_US = "https://ifzq.gtimg.cn/appstock/app/usfqkline/get"
# CN: kline/kline without fq returns unadjusted `day` bars (raw close + raw vol)
URL_CN_RAW = "https://web.ifzq.gtimg.cn/appstock/app/kline/kline"
URL_Q = "https://qt.gtimg.cn/q="

SEGMENTS = [
    ("2024-01-01", "2025-06-30"),
    ("2025-06-01", END),
]

# Absolute upper price bounds to reject volume-scale corruption (e.g. old PARA.OQ)
# Note: CMG traded ~$3,400 pre-50:1-split and BKNG trades ~$5,500, so US bound = 15000.
MAX_PRICE = {"us": 15000.0, "cn": 10000.0, "hk": 100000.0}


def resolve_us(code):
    """Resolve US symbol suffix (.OQ for NASDAQ, .N for NYSE/AMEX) by probing."""
    for suffix in (".OQ", ".N"):
        sym = "us" + code + suffix
        try:
            r = requests.get(URL_US, params={"param": f"{sym},day,2025-06-01,{END},50,hfq"},
                             headers=H, timeout=15)
            d = (r.json().get("data") or {}).get(sym) or {}
            rows = d.get("day") or d.get("qfqday") or []
            if rows:
                return sym
        except Exception:
            pass
    return None


def fetch_bars(args):
    """Fetch unadjusted daily bars -> {code: {date: (raw_close, raw_vol, amt_wan)}}.

    `amt_wan` is stored in 万 (10,000 units of local currency) to match HK's
    `data.js` convention (万港元 / 万美元 / 万人民币).
    """
    code, sym, market = args
    max_p = MAX_PRICE.get(market, 1e5)
    out = {}
    for seg_s, seg_e in SEGMENTS:
        if market == "us":
            url = URL_US
            param = f"{sym},day,{seg_s},{seg_e},640,hfq"
        else:
            url = URL_CN_RAW
            param = f"{sym},day,{seg_s},{seg_e},640"
        for attempt in range(3):
            try:
                r = requests.get(url, params={"param": param}, headers=H, timeout=25)
                d = ((r.json().get("data") or {}).get(sym) or {})
                rows = d.get("day") or []
                for row in rows:
                    if len(row) < 6:
                        continue
                    dt = row[0]
                    if dt < START:
                        continue
                    try:
                        close = float(row[2])
                        vol = float(row[5]) if len(row) > 5 else 0.0
                        if close <= 0 or close > max_p or vol <= 0:
                            continue
                        # CN A-share volume unit: main-board in 手 (100 shares), STAR 688/689 in 股
                        if market == "cn" and not code.startswith(("688", "689")):
                            vol = vol * 100.0
                        # Exact unadjusted turnover in 万 local currency
                        amt_wan = (vol * close) / 1e4
                        if amt_wan <= 0:
                            continue
                    except (ValueError, TypeError):
                        continue
                    out[dt] = (close, vol, amt_wan)
                break
            except Exception:
                if attempt < 2:
                    time.sleep(0.4 * (attempt + 1))
    return code, out


def fetch_quote(codes_syms, market):
    """Fetch latest quote snapshot for market cap (亿 local currency).

    For US and CN, prefer f[45] (总市值 / total market cap) with fallback to f[44]
    (流通市值), so dual-class or restricted-float giants (e.g. BYD, SMIC, NVDA)
    are not understated.
    """
    caps = {}
    for i in range(0, len(codes_syms), 60):
        chunk = codes_syms[i:i + 60]
        try:
            r = requests.get(URL_Q + ",".join(s for _, s in chunk), headers=H, timeout=15)
            txt = r.content.decode("gbk", "ignore")
            for code, sym in chunk:
                m = re.search(r'v_' + re.escape(sym) + r'="([^"]*)"', txt)
                if m:
                    f = m.group(1).split("~")
                    if len(f) > 45:
                        try:
                            c45 = float(f[45] or 0)
                            c44 = float(f[44] or 0)
                            caps[code] = c45 if c45 > 0 else c44
                        except (ValueError, TypeError):
                            pass
        except Exception:
            pass
    return caps


def build_market(universe, stock_names, bars, caps, code, name, currency):
    """Aggregate per-stock bars into market/industry series with L1 intraday gate."""
    # Only keep stocks that actually returned valid bars
    active_bars = {c: b for c, b in bars.items() if b}
    active_univ = {c: list(universe[c]) for c in universe if c in active_bars}
    active_names = {c: stock_names[c] for c in stock_names if c in active_bars}

    dates = sorted({dt for b in active_bars.values() for dt in b})
    if not dates:
        raise RuntimeError(f"no dates for {code}")
    N = len(dates)
    idx = {d: i for i, d in enumerate(dates)}
    mkt_a = [0.0] * N
    mkt_v = [0.0] * N
    inds = sorted(set(v[1] for v in active_univ.values()))
    ind_sector = {v[1]: v[2] for v in active_univ.values()}
    ind_a = defaultdict(lambda: [0.0] * N)
    ind_v = defaultdict(lambda: [0.0] * N)
    ind_n = defaultdict(int)
    for c in active_univ:
        ind_n[active_univ[c][1]] += 1

    for c, b in active_bars.items():
        for dt, (close, vol, amt_wan) in b.items():
            i = idx.get(dt)
            if i is None:
                continue
            mkt_a[i] += amt_wan
            mkt_v[i] += vol
            if c in active_univ:
                ind = active_univ[c][1]
                ind_a[ind][i] += amt_wan
                ind_v[ind][i] += vol

    # L1 completeness gate: drop incomplete intraday tail day (< 25% of trailing 20d avg)
    if N >= 25:
        trailing = [x for x in mkt_a[-21:-1] if x > 0]
        avg20 = sum(trailing) / len(trailing) if trailing else 0.0
        if avg20 > 0 and mkt_a[-1] < avg20 * 0.25:
            print(f"[{code} L1 Gate] Dropping incomplete tail day {dates[-1]} "
                  f"(amt={mkt_a[-1]:.0f}万 < 25% of 20d avg {avg20:.0f}万)", flush=True)
            dates.pop()
            mkt_a.pop()
            mkt_v.pop()
            for ind in inds:
                ind_a[ind].pop()
                ind_v[ind].pop()
            N = len(dates)

    # per-stock turnover share (share*10000 int) on the clean market date axis
    stock_ratio = {}
    for c, b in active_bars.items():
        arr = []
        for i in range(N):
            m = mkt_a[i]
            amt_wan = b.get(dates[i], (0, 0, 0))[2]
            arr.append(int(round(min((amt_wan / m * 10000) if m > 0 else 0, 65535))))
        stock_ratio[c] = arr

    def rnd(a, d=2):
        return [round(x, d) for x in a]

    # industry-level market cap (亿 local currency) + per-stock exact last-day turnover (亿)
    ind_cap = defaultdict(float)
    mcap_stock = {}
    last_dt = dates[-1]
    for c in active_univ:
        cap = caps.get(c, 0.0)
        ind = active_univ[c][1]
        ind_cap[ind] += cap
        amt_wan = active_bars[c].get(last_dt, (0, 0, 0))[2]
        amt_yi = amt_wan / 1e4  # 万 -> 亿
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
        "universe": active_univ,
        "stockNames": active_names,
        "mcap": mcap, "mcapN": mcapN, "mcapStock": mcap_stock,
        "eligible": inds,
    }
    stock = {
        "dates": dates, "ratio": stock_ratio, "scale": 10000,
        "meta": {"code": code, "nStocks": len(stock_ratio), "days": N},
    }
    return market, stock


def main():
    t0 = time.time()
    markets = {}
    stocks = {}

    # ---------------- HK: reuse data.js + derived.js + api-data.js + daily tail sync ----------------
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

    hist = json.loads(open(f"{CROWD}/history.js", encoding="utf-8").read().replace("window.CROWD_HISTORY=", "", 1).rstrip().rstrip(";"))
    hk_mkt_a = hist["mkt"]["a"]
    api_dates = list(api["dates"])
    hk_ratio = {c: list(arr) for c, arr in api["ratio"].items()}

    # Merge any HK preset-theme codes missing from api-data.js
    theme_codes = {c for pair in HK_THEMES for c in pair[1].split()}
    missing = sorted(c for c in theme_codes if c not in hk_ratio)
    if missing:
        print(f"[hk] fetching {len(missing)} missing theme stocks: {missing}", flush=True)
        aidx = {dt: i for i, dt in enumerate(api_dates)}
        ends = ["2016-12-31", "2019-06-30", "2021-12-31", "2024-06-30", "2030-12-31"]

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
                m = hk_mkt_a[i] if i < len(hk_mkt_a) else 0
                v = raw[c].get(i, 0)
                arr.append(int(round(min((v / m * 10000) if m > 0 else 0, 65535))))
            hk_ratio[c] = arr
        print(f"[hk] merged {len(missing)} stocks; total {len(hk_ratio)}", flush=True)

    # Daily tail sync: append any new trading days (> api_dates[-1]) from fetch_data.py cache
    # so HK custom themes and individual stock percentiles never drop to 0% on recent days!
    cache_path = f"{CROWD}/.hk_recent_cache.json"
    if os.path.exists(cache_path) and api_dates:
        try:
            cache = json.load(open(cache_path, encoding="utf-8"))
            r_dates = cache.get("recent_dates") or []
            r_mkt_a = cache.get("recent_mkt_a") or []
            r_stock = cache.get("recent_stock_amt") or {}
            last_api_dt = api_dates[-1]
            new_pairs = [(dt, r_mkt_a[i]) for i, dt in enumerate(r_dates) if dt > last_api_dt]
            if new_pairs:
                for dt, _ in new_pairs:
                    api_dates.append(dt)
                for c, arr in hk_ratio.items():
                    sc = r_stock.get(c) or {}
                    for dt, m_a in new_pairs:
                        v = sc.get(dt, 0.0)
                        arr.append(int(round(min((v / m_a * 10000) if m_a > 0 else 0, 65535))))
                print(f"[hk] appended {len(new_pairs)} recent days to stocks['hk'] (now through {api_dates[-1]})", flush=True)
        except Exception as e:
            print(f"[hk] tail sync skipped: {e}", flush=True)

    markets["hk"] = hk
    stocks["hk"] = {
        "dates": api_dates, "ratio": hk_ratio, "scale": api["scale"],
        "meta": {"code": "hk", "nStocks": len(hk_ratio), "days": len(api_dates)},
    }
    print(f"[hk] reused data.js {len(hk['dates'])}d ({hk['asof']}), stockHist {len(api_dates)}d ({api_dates[-1]}), {len(hk_ratio)} stocks", flush=True)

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

    tasks = [(c, sym, "us") for c, sym in us_syms.items()]
    us_bars = {}
    with concurrent.futures.ThreadPoolExecutor(max_workers=32) as ex:
        for c, b in ex.map(fetch_bars, tasks):
            us_bars[c] = b
    print(f"[us] fetched {len(us_bars)} stocks in {time.time()-t0:.0f}s", flush=True)
    us_caps = fetch_quote([(c, "us" + c) for c in us_syms], "us")
    us_univ = {c: list(US_RAW[c]) for c in us_syms}
    us_names = {c: US_RAW[c][0] for c in us_syms}
    m, s = build_market(us_univ, us_names, us_bars, us_caps, "us", "美股", "US$")
    markets["us"], stocks["us"] = m, s
    print(f"[us] built {len(m['dates'])}d ({m['asof']}), {len(m['ind'])} inds, {len(s['ratio'])} stocks", flush=True)

    # ---------------- CN ----------------
    cn_syms = {c: cn_symbol(c) for c in CN_RAW}
    tasks = [(c, sym, "cn") for c, sym in cn_syms.items()]
    cn_bars = {}
    with concurrent.futures.ThreadPoolExecutor(max_workers=32) as ex:
        for c, b in ex.map(fetch_bars, tasks):
            cn_bars[c] = b
    print(f"[cn] fetched {len(cn_bars)} stocks in {time.time()-t0:.0f}s", flush=True)
    cn_caps = fetch_quote([(c, sym) for c, sym in cn_syms.items()], "cn")
    cn_univ = {c: list(CN_RAW[c]) for c in CN_RAW}
    cn_names = {c: CN_RAW[c][0] for c in CN_RAW}
    m, s = build_market(cn_univ, cn_names, cn_bars, cn_caps, "cn", "A股", "¥")
    markets["cn"], stocks["cn"] = m, s
    print(f"[cn] built {len(m['dates'])}d ({m['asof']}), {len(m['ind'])} inds, {len(s['ratio'])} stocks", flush=True)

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
        "amtUnit": "万（本币）",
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
