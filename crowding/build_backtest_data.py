#!/usr/bin/env python3
"""Build equal-weight sector daily return series for the crowding backtest.

Computes exact geometric total returns from Tencent unadjusted (kline/kline)
+ forward-adjusted (hkfqkline qfq) bars so that splits, reverse splits (合股),
bonus shares, rights issues, and cash/in-specie dividends are handled without
Tencent's additive-qfq negative-price or return-inflation distortions.
"""
import json, os, time, requests, concurrent.futures
from datetime import datetime

REPO = os.environ.get("REPO") or os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PATH = f"{REPO}/crowding/data.js"
UA = "Mozilla/5.0 (compatible; Google-Agent; +https://developers.google.com/crawling/docs/crawlers-fetchers/google-agent)"
HEADERS = {"User-Agent": UA, "Referer": "https://gu.qq.com/"}

d = json.loads(open(PATH, encoding="utf-8").read().replace("window.CROWD_DATA=", "", 1).rstrip().rstrip(";"))
dates = d["dates"]
N = len(dates)
idx = {dt: i for i, dt in enumerate(dates)}
univ = d["universe"]
mcap = d.get("mcap", {})

# eligible sectors: current mcap > 1000 (亿港元) AND > 3 constituents
def nstock(ind):
    return sum(1 for c in univ if univ[c][1] == ind)

eligible = [ind for ind in d["ind"] if mcap.get(ind, 0) > 1000 and nstock(ind) > 3]
codes = sorted({c for c in univ if univ[c][1] in eligible})
print(f"eligible sectors={len(eligible)} stocks={len(codes)} days={N}", flush=True)

URL_QFQ = "https://web.ifzq.gtimg.cn/appstock/app/hkfqkline/get"
URL_RAW = "https://web.ifzq.gtimg.cn/appstock/app/kline/kline"
END = datetime.now().strftime("%Y-%m-%d")
SEGMENTS = [(d["start"], "2025-06-30"), ("2025-06-01", END)]


def fetch_pair(code, retries=3):
    sym = "hk" + code
    qfq, raw = {}, {}
    for seg_s, seg_e in SEGMENTS:
        for url, key, param, target in [
            (URL_QFQ, "qfqday", f"{sym},day,{seg_s},{seg_e},640,qfq", qfq),
            (URL_RAW, "day",    f"{sym},day,{seg_s},{seg_e},640",     raw),
        ]:
            for a in range(retries):
                try:
                    r = requests.get(url, params={"param": param}, headers=HEADERS, timeout=25)
                    dd = (r.json().get("data") or {}).get(sym) or {}
                    rows = dd.get(key) or dd.get("day") or []
                    for row in rows:
                        if len(row) < 6 or row[0] not in idx:
                            continue
                        try:
                            c = float(row[2]); h = float(row[3]); l = float(row[4])
                        except (ValueError, TypeError):
                            continue
                        target[row[0]] = (c, h, l)
                    break
                except Exception:
                    if a < retries - 1:
                        time.sleep(0.4 * (a + 1))
    return code, qfq, raw


def exact_returns(qfq, raw):
    """Exact geometric total return immune to splits, reverse splits, & additive qfq."""
    dts = sorted(set(qfq) & set(raw))
    if len(dts) < 2:
        return {}
    F = [None] * len(dts)
    for i, dt in enumerate(dts):
        qc, qh, ql = qfq[dt]
        rc, rh, rl = raw[dt]
        if (qh - ql) > 1e-4 and (rh - rl) > 1e-4:
            ratio = (rh - rl) / (qh - ql)
            if 1e-3 < ratio < 1e3:
                F[i] = ratio
    # Fill gaps backward then forward (split factor is piecewise constant)
    last_f = 1.0
    for i in range(len(dts) - 1, -1, -1):
        if F[i] is not None:
            last_f = F[i]
        else:
            F[i] = last_f
    out = {}
    for i in range(1, len(dts)):
        dt0, dt1 = dts[i - 1], dts[i]
        qc0, qc1 = qfq[dt0][0], qfq[dt1][0]
        rc1 = raw[dt1][0]
        if rc1 <= 0:
            continue
        delta = (qc1 - qc0) * F[i]
        p_ex = rc1 - delta
        if p_ex > 0:
            r = delta / p_ex
            if -0.5 <= r <= 0.5:
                out[dt1] = r
    return out


t0 = time.time()
stock_rets = {}
with concurrent.futures.ThreadPoolExecutor(max_workers=24) as ex:
    for i, (code, qfq, raw) in enumerate(ex.map(fetch_pair, codes), 1):
        stock_rets[code] = exact_returns(qfq, raw)
        if i % 150 == 0:
            print(f"  fetched {i}/{len(codes)} in {time.time()-t0:.0f}s", flush=True)
print(f"fetch done in {time.time()-t0:.0f}s, empty={sum(1 for c in codes if not stock_rets[c])}", flush=True)

# equal-weight daily returns per sector
sumr = {ind: [0.0] * N for ind in eligible}
cnt = {ind: [0] * N for ind in eligible}
for code in codes:
    ind = univ[code][1]
    for dt, r in stock_rets[code].items():
        i = idx.get(dt)
        if i is not None:
            sumr[ind][i] += r
            cnt[ind][i] += 1

ret = {}
for ind in eligible:
    covered = sum(1 for i in range(N) if cnt[ind][i] > 0)
    ret[ind] = [round(sumr[ind][i] / cnt[ind][i], 6) if cnt[ind][i] else 0.0 for i in range(N)]
    print(f"  {ind:52s} covered={covered:4d}/{N}", flush=True)

d["backtest"] = {
    "eligible": eligible,
    "ret": ret,
    "method": "equal-weight geometric total return of GICS constituents (split/reverse-split/dividend adjusted)",
}
with open(PATH, "w", encoding="utf-8") as f:
    f.write("window.CROWD_DATA=")
    json.dump(d, f, separators=(",", ":"), ensure_ascii=False)
    f.write(";")
print(f"wrote {PATH} ({os.path.getsize(PATH)/1024:.0f} KB)", flush=True)
