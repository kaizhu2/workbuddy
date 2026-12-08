#!/usr/bin/env python3
"""Extend industry crowding history back to ~2016 via segmented Tencent daily bars.

Tencent's hkfqkline endpoint returns at most 640 bars per call. We scroll the
`end` date to stitch multiple segments, keeping only rows needed for industry
turnover ratios: date, close, volume, turnover-rate, amount.

Output: history.js  -> window.CROWD_HISTORY = {dates, mkt:{a,v}, ind:{...}, eligible, ret}
        (industry-level long history for robustness validation of the strategy)
"""
import json, os, time, requests, concurrent.futures
from collections import defaultdict
from datetime import date, timedelta

REPO = os.environ.get("REPO") or os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PATH = f"{REPO}/crowding/data.js"
DERIVED = f"{REPO}/crowding/derived.js"
OUT = f"{REPO}/crowding/history.js"
H = {"User-Agent": "Mozilla/5.0", "Referer": "https://gu.qq.com/"}
URL = "https://web.ifzq.gtimg.cn/appstock/app/hkfqkline/get"

d = json.loads(open(PATH, encoding="utf-8").read().replace("window.CROWD_DATA=", "", 1).rstrip().rstrip(";"))
univ = d["universe"]
# eligible sectors come from derived.js (CI's fetch_data.py only refreshes base data)
dv = json.loads(open(DERIVED, encoding="utf-8").read().replace("window.CROWD_DERIVED=", "", 1).rstrip().rstrip(";"))
eligible = [ind for ind in dv["backtest"]["eligible"] if ind in d["ind"]]
codes = sorted({c for c in univ if univ[c][1] in eligible})
print(f"eligible sectors={len(eligible)} stocks={len(codes)}", flush=True)

# segment end dates: 640 trading days ~ 2.5y. 4 segments reach ~2016.
# Last segment uses a far-future end so the API clips to the latest available
# trading day (never hardcode "today", otherwise the dataset freezes in time).
ENDS = ["2016-12-31", "2019-06-30", "2021-12-31", "2024-06-30", "2030-12-31"]

def fetch_seg(args):
    code, end = args
    param = f"hk{code},day,2005-01-01,{end},640,qfq"
    for attempt in range(3):
        try:
            r = requests.get(URL, params={"param": param}, headers=H, timeout=25)
            rows = (r.json()["data"][f"hk{code}"].get("qfqday") or [])
            out = {}
            for x in rows:
                if len(x) < 9:
                    continue
                try:
                    close = float(x[2]); vol = float(x[5]); turn = float(x[7] or 0); amt = float(x[8] or 0)
                except (ValueError, TypeError):
                    continue
                if close > 0:
                    out[x[0]] = (close, vol, turn, amt)
            return code, out
        except Exception:
            if attempt == 2:
                return code, {}
            time.sleep(0.5 * (attempt + 1))
    return code, {}

t0 = time.time()
tasks = [(c, e) for c in codes for e in ENDS]
raw = defaultdict(dict)
with concurrent.futures.ThreadPoolExecutor(max_workers=40) as ex:
    for i, (code, data) in enumerate(ex.map(fetch_seg, tasks), 1):
        raw[code].update(data)  # later segments overwrite; values identical
        if i % 500 == 0:
            print(f"  fetched {i}/{len(tasks)} in {time.time()-t0:.0f}s", flush=True)
print(f"fetch done {time.time()-t0:.0f}s", flush=True)

# build common date axis
date_set = set()
for data in raw.values():
    date_set.update(data.keys())
dates = sorted(date_set)
idx = {dt: i for i, dt in enumerate(dates)}
N = len(dates)
print(f"dates={N} {dates[0]}~{dates[-1]}", flush=True)

# aggregate market & industry (on eligible universe)
market_a = [0.0] * N; market_v = [0.0] * N
ind_a = defaultdict(lambda: [0.0] * N); ind_v = defaultdict(lambda: [0.0] * N)
ind_turn = defaultdict(lambda: defaultdict(list))  # turnover-rate samples per industry/day
closes = defaultdict(dict)
for code in codes:
    ind = univ[code][1]
    for dt, (close, vol, turn, amt) in raw[code].items():
        i = idx.get(dt)
        if i is None:
            continue
        market_a[i] += amt; market_v[i] += vol
        ind_a[ind][i] += amt; ind_v[ind][i] += vol
        if turn > 0:
            ind_turn[ind][i].append(turn)
        closes[code][i] = close

# industry mean turnover rate series
ind_turn_mean = {}
for ind in eligible:
    ind_turn_mean[ind] = [round(sum(ind_turn[ind][i])/len(ind_turn[ind][i]), 4)
                          if ind_turn[ind][i] else 0.0 for i in range(N)]

# industry equal-weight daily returns
sumr = {ind: [0.0] * N for ind in eligible}
cnt = {ind: [0] * N for ind in eligible}
for code in codes:
    ind = univ[code][1]
    px = closes[code]
    days = sorted(px)
    for j in range(1, len(days)):
        p0, p1 = px[days[j-1]], px[days[j]]
        i = days[j]
        if p0 <= 0:
            continue
        r = p1 / p0 - 1.0
        if -0.5 <= r <= 0.5:
            sumr[ind][i] += r; cnt[ind][i] += 1
ret = {}
for ind in eligible:
    ret[ind] = [round(sumr[ind][i]/cnt[ind][i], 6) if cnt[ind][i] else 0.0 for i in range(N)]

def rnd(a, digits=3):
    return [round(x, digits) for x in a]

# 价格动量(20日累计收益)与已实现波动率(20日年化) — 从行业等权日收益计算
def momentum(r, win=20):
    out = [0.0] * N
    for i in range(N):
        if i >= win:
            acc = 1.0
            for k in range(i-win+1, i+1): acc *= (1 + r[k])
            out[i] = acc - 1
    return [round(x, 6) for x in out]

def realized_vol(r, win=20):
    out = [0.0] * N
    for i in range(N):
        if i >= win:
            seg = r[i-win+1:i+1]
            mu = sum(seg)/win
            var = sum((x-mu)*(x-mu) for x in seg)/win
            out[i] = round((var**0.5)*(252**0.5), 6)
    return out

# ---- trim degenerate leading/trailing days --------------------------------
# A few upstream symbols occasionally return a stray very old bar (e.g. 2006)
# whose amount is zero for the whole eligible universe. Keep the date axis
# aligned to days that actually carry market turnover, so the "12 年" label and
# percentile warm-up are not skewed by an empty row at index 0.
keep = [i for i in range(N) if market_a[i] > 0 or market_v[i] > 0]
if keep and (keep[0] != 0 or keep[-1] != N - 1 or len(keep) != N):
    lo, hi = keep[0], keep[-1]
    print(f"trim date axis: {N} -> {hi-lo+1} days ({dates[lo]}~{dates[hi]})", flush=True)
    dates = dates[lo:hi+1]
    market_a, market_v = market_a[lo:hi+1], market_v[lo:hi+1]
    for ind in eligible:
        ind_a[ind] = ind_a[ind][lo:hi+1]
        ind_v[ind] = ind_v[ind][lo:hi+1]
        ind_turn_mean[ind] = ind_turn_mean[ind][lo:hi+1]
        ret[ind] = ret[ind][lo:hi+1]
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
    "meta": {"nDays": N, "nInd": len(eligible), "nStock": len(codes), "maxPerCall": 640, "segments": ENDS,
             "dims": ["ratio", "turnover", "momentum", "volatility"]},
}
with open(OUT, "w", encoding="utf-8") as f:
    f.write("window.CROWD_HISTORY=")
    json.dump(out, f, separators=(",", ":"), ensure_ascii=False)
    f.write(";")
print(f"wrote {OUT} ({len(open(OUT,encoding='utf-8').read())/1024/1024:.2f} MB)", flush=True)
