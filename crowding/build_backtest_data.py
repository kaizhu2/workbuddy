#!/usr/bin/env python3
"""Build equal-weight sector daily return series for the crowding backtest.

Uses Tencent qfq daily close prices of all GICS-classified constituent stocks
in the eligible sectors (current mcap > 1000e8 HKD and > 3 constituents),
then aggregates to one equal-weight daily return per sector.
"""
import json, os, time, requests, concurrent.futures

REPO = os.environ.get("REPO") or os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PATH = f"{REPO}/crowding/data.js"

d = json.loads(open(PATH).read().replace("window.CROWD_DATA=", "", 1).rstrip().rstrip(";"))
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

URL = "https://web.ifzq.gtimg.cn/appstock/app/hkfqkline/get"

def fetch(code, retries=3):
    sym = "hk" + code
    param = f"{sym},day,{d['start']},2030-12-31,800,qfq"
    for a in range(retries):
        try:
            r = requests.get(URL, params={"param": param}, timeout=25)
            rows = ((r.json().get("data") or {}).get(sym) or {}).get("qfqday") or []
            out = {}
            for row in rows:
                dt = row[0]
                if dt not in idx:
                    continue
                try:
                    close = float(row[2])
                except (ValueError, TypeError, IndexError):
                    continue
                if close > 0:
                    out[dt] = close
            return code, out
        except Exception:
            if a == retries - 1:
                return code, {}
            time.sleep(0.5 * (a + 1))
    return code, {}

t0 = time.time()
closes = {}
with concurrent.futures.ThreadPoolExecutor(max_workers=32) as ex:
    for i, (code, data) in enumerate(ex.map(fetch, codes), 1):
        closes[code] = data
        if i % 150 == 0:
            print(f"  fetched {i}/{len(codes)} in {time.time()-t0:.0f}s", flush=True)
print(f"fetch done in {time.time()-t0:.0f}s, empty={sum(1 for c in codes if not closes[c])}", flush=True)

# equal-weight daily returns per sector
sumr = {ind: [0.0] * N for ind in eligible}
cnt = {ind: [0] * N for ind in eligible}
for code in codes:
    ind = univ[code][1]
    px = closes[code]
    days = sorted(px)
    for j in range(1, len(days)):
        p0, p1 = px[days[j - 1]], px[days[j]]
        i = idx.get(days[j])
        if i is None or p0 <= 0:
            continue
        r = p1 / p0 - 1.0
        if not (-0.5 <= r <= 0.5):   # clip obvious data errors
            continue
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
    "method": "equal-weight daily return of GICS constituents (Tencent qfq close)",
}
with open(PATH, "w") as f:
    f.write("window.CROWD_DATA=")
    json.dump(d, f, separators=(",", ":"), ensure_ascii=False)
    f.write(";")
print(f"wrote {PATH} ({len(open(PATH).read())/1024:.0f} KB)", flush=True)
