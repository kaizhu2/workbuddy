#!/usr/bin/env python3
"""Extend industry crowding history back to ~2014 via segmented Tencent daily bars.

Tencent's hkfqkline endpoint returns at most 640 bars per call. We scroll the
`end` date to stitch multiple segments, fetching BOTH qfq (for corporate-action
price deltas, turnover-rate, and amount) AND unadjusted raw kline/kline (for
exact geometric total returns immune to splits, reverse splits / 合股, bonus
shares, rights issues, and Tencent's additive-qfq negative-price distortion).

Output: history.js -> window.CROWD_HISTORY = {dates, mkt:{a,v}, ind:{...}, eligible, ret}
"""
import json, os, time, requests, concurrent.futures
from collections import defaultdict

REPO = os.environ.get("REPO") or os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PATH = f"{REPO}/crowding/data.js"
DERIVED = f"{REPO}/crowding/derived.js"
OUT = f"{REPO}/crowding/history.js"
UA = "Mozilla/5.0 (compatible; Google-Agent; +https://developers.google.com/crawling/docs/crawlers-fetchers/google-agent)"
H = {"User-Agent": UA, "Referer": "https://gu.qq.com/"}
URL_QFQ = "https://web.ifzq.gtimg.cn/appstock/app/hkfqkline/get"
URL_RAW = "https://web.ifzq.gtimg.cn/appstock/app/kline/kline"

d = json.loads(open(PATH, encoding="utf-8").read().replace("window.CROWD_DATA=", "", 1).rstrip().rstrip(";"))
univ = d["universe"]
dv = json.loads(open(DERIVED, encoding="utf-8").read().replace("window.CROWD_DERIVED=", "", 1).rstrip().rstrip(";"))
eligible = [ind for ind in dv["backtest"]["eligible"] if ind in d["ind"]]
codes = sorted({c for c in univ if univ[c][1] in eligible})
print(f"eligible sectors={len(eligible)} stocks={len(codes)}", flush=True)

# segment end dates: 640 trading days ~ 2.5y each. 5 segments reach ~2014-05.
ENDS = ["2016-12-31", "2019-06-30", "2021-12-31", "2024-06-30", "2030-12-31"]


def fetch_seg(args):
    code, end = args
    sym = f"hk{code}"
    qfq_out, raw_out = {}, {}
    for url, key, param, mode in [
        (URL_QFQ, "qfqday", f"{sym},day,2005-01-01,{end},640,qfq", "qfq"),
        (URL_RAW, "day",    f"{sym},day,2005-01-01,{end},640",     "raw"),
    ]:
        for attempt in range(3):
            try:
                r = requests.get(url, params={"param": param}, headers=H, timeout=25)
                dd = (r.json().get("data") or {}).get(sym) or {}
                rows = dd.get(key) or dd.get("day") or []
                for x in rows:
                    if len(x) < 6:
                        continue
                    try:
                        c = float(x[2]); h = float(x[3]); l = float(x[4])
                        if mode == "qfq":
                            if len(x) < 9:
                                continue
                            vol = float(x[5]); turn = float(x[7] or 0); amt = float(x[8] or 0)
                            # 保留 qfq 即使为负值（高息股算术前复权会出现负价，但差值仍精确）
                            qfq_out[x[0]] = (c, h, l, vol, turn, amt)
                        else:
                            if c > 0:
                                raw_out[x[0]] = (c, h, l)
                    except (ValueError, TypeError):
                        continue
                break
            except Exception:
                if attempt < 2:
                    time.sleep(0.4 * (attempt + 1))
    return code, qfq_out, raw_out


t0 = time.time()
tasks = [(c, e) for c in codes for e in ENDS]
qfq_all = defaultdict(dict)
raw_all = defaultdict(dict)
with concurrent.futures.ThreadPoolExecutor(max_workers=32) as ex:
    for i, (code, qd, rd) in enumerate(ex.map(fetch_seg, tasks), 1):
        qfq_all[code].update(qd)
        raw_all[code].update(rd)
        if i % 500 == 0:
            print(f"  fetched {i}/{len(tasks)} in {time.time()-t0:.0f}s", flush=True)
print(f"fetch done {time.time()-t0:.0f}s", flush=True)

# build common date axis
date_set = set()
for data in qfq_all.values():
    date_set.update(data.keys())
dates = sorted(date_set)
idx = {dt: i for i, dt in enumerate(dates)}
N = len(dates)
print(f"dates={N} {dates[0]}~{dates[-1]}", flush=True)

# aggregate market & industry (on eligible universe)
market_a = [0.0] * N
market_v = [0.0] * N
ind_a = defaultdict(lambda: [0.0] * N)
ind_v = defaultdict(lambda: [0.0] * N)
ind_turn = defaultdict(lambda: defaultdict(list))

for code in codes:
    ind = univ[code][1]
    for dt, (qc, qh, ql, vol, turn, amt) in qfq_all[code].items():
        i = idx.get(dt)
        if i is None:
            continue
        market_a[i] += amt
        market_v[i] += vol
        ind_a[ind][i] += amt
        ind_v[ind][i] += vol
        if turn > 0:
            ind_turn[ind][i].append(turn)

# industry mean turnover rate series
ind_turn_mean = {}
for ind in eligible:
    ind_turn_mean[ind] = [round(sum(ind_turn[ind][i]) / len(ind_turn[ind][i]), 4)
                          if ind_turn[ind][i] else 0.0 for i in range(N)]

# industry equal-weight daily returns (exact geometric total return handling splits/reverse-splits/dividends)
sumr = {ind: [0.0] * N for ind in eligible}
cnt = {ind: [0] * N for ind in eligible}
for code in codes:
    ind = univ[code][1]
    qd = qfq_all[code]
    rd = raw_all[code]
    dts = sorted(set(qd) & set(rd))
    if len(dts) < 2:
        continue
    # Estimate piecewise-constant split factor F_t = (raw_h - raw_l) / (qfq_h - qfq_l)
    F = [None] * len(dts)
    for k, dt in enumerate(dts):
        _, qh, ql, _, _, _ = qd[dt]
        _, rh, rl = rd[dt]
        if (qh - ql) > 1e-4 and (rh - rl) > 1e-4:
            ratio = (rh - rl) / (qh - ql)
            if 1e-3 < ratio < 1e3:
                F[k] = ratio
    last_f = 1.0
    for k in range(len(dts) - 1, -1, -1):
        if F[k] is not None:
            last_f = F[k]
        else:
            F[k] = last_f
    for k in range(1, len(dts)):
        dt0, dt1 = dts[k - 1], dts[k]
        qc0 = qd[dt0][0]
        qc1 = qd[dt1][0]
        rc1 = rd[dt1][0]
        i = idx.get(dt1)
        if i is None or rc1 <= 0:
            continue
        delta = (qc1 - qc0) * F[k]
        p_ex = rc1 - delta
        if p_ex > 0:
            r = delta / p_ex
            if -0.5 <= r <= 0.5:
                sumr[ind][i] += r
                cnt[ind][i] += 1

ret = {}
for ind in eligible:
    ret[ind] = [round(sumr[ind][i] / cnt[ind][i], 6) if cnt[ind][i] else 0.0 for i in range(N)]


def rnd(a, digits=3):
    return [round(x, digits) for x in a]


def momentum(r, win=20):
    out = [0.0] * len(r)
    for i in range(len(r)):
        if i >= win:
            acc = 1.0
            for k in range(i - win + 1, i + 1):
                acc *= (1 + r[k])
            out[i] = acc - 1
    return [round(x, 6) for x in out]


def realized_vol(r, win=20):
    out = [0.0] * len(r)
    for i in range(len(r)):
        if i >= win:
            seg = r[i - win + 1:i + 1]
            mu = sum(seg) / win
            var = sum((x - mu) * (x - mu) for x in seg) / win
            out[i] = round((var ** 0.5) * (252 ** 0.5), 6)
    return out


# ---- trim degenerate leading/trailing days + L1 intraday tail gate ----
_med_a = sorted(market_a)[N // 2] if N else 0.0
keep = [i for i in range(N) if market_a[i] >= _med_a * 0.1]
if keep and (keep[0] != 0 or keep[-1] != N - 1 or len(keep) != N):
    lo, hi = keep[0], keep[-1]
    print(f"trim date axis: {N} -> {hi-lo+1} days ({dates[lo]}~{dates[hi]})", flush=True)
    dates = dates[lo:hi + 1]
    market_a, market_v = market_a[lo:hi + 1], market_v[lo:hi + 1]
    for ind in eligible:
        ind_a[ind] = ind_a[ind][lo:hi + 1]
        ind_v[ind] = ind_v[ind][lo:hi + 1]
        ind_turn_mean[ind] = ind_turn_mean[ind][lo:hi + 1]
        ret[ind] = ret[ind][lo:hi + 1]
    N = len(dates)

if N >= 25:
    trailing = [x for x in market_a[-21:-1] if x > 0]
    avg20 = sum(trailing) / len(trailing) if trailing else 0.0
    if avg20 > 0 and market_a[-1] < avg20 * 0.25:
        print(f"[L1 Gate] Dropping incomplete tail day {dates[-1]}", flush=True)
        dates.pop(); market_a.pop(); market_v.pop()
        for ind in eligible:
            ind_a[ind].pop(); ind_v[ind].pop(); ind_turn_mean[ind].pop(); ret[ind].pop()
        N = len(dates)

ind_mom = {ind: momentum(ret[ind]) for ind in eligible}
ind_vol = {ind: realized_vol(ret[ind]) for ind in eligible}

out = {
    "asof": dates[-1], "start": dates[0], "dates": dates,
    "mkt": {"a": rnd(market_a, 2), "v": rnd(market_v, 2)},
    "ind": {ind: {"s": d["ind"][ind]["s"], "a": rnd(ind_a[ind], 2), "v": rnd(ind_v[ind], 2),
                  "turn": ind_turn_mean[ind], "mom": ind_mom[ind], "vol": ind_vol[ind]} for ind in eligible},
    "eligible": eligible,
    "ret": ret,
    "meta": {
        "nDays": N, "nInd": len(eligible), "nStock": len(codes), "maxPerCall": 640, "segments": ENDS,
        "dims": ["ratio", "turnover", "momentum", "volatility"],
        "returnMethod": "geometric total return (raw + qfq delta, split/reverse-split/dividend adjusted)",
    },
}
with open(OUT, "w", encoding="utf-8") as f:
    f.write("window.CROWD_HISTORY=")
    json.dump(out, f, separators=(",", ":"), ensure_ascii=False)
    f.write(";")
print(f"wrote {OUT} ({os.path.getsize(OUT)/1024/1024:.2f} MB)", flush=True)
