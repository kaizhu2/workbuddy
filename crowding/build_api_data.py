#!/usr/bin/env python3
"""Build per-stock crowding data for the public CrowdingAPI (FULL 12-YEAR HISTORY).

For each HK stock, fetch daily turnover (amount) history via Tencent segmented
calls (endpoint caps at 640 bars/call, so we scroll `end` dates), compute
turnover-share = stock amount / market amount on the SAME date axis as
history.js, and emit a compact api-data.js consumed by CrowdingAPI.

Output: api-data.js -> window.CROWD_API_DATA = {
          dates:[...], ratio:{code:[share*10000 ints...]}, asof, scale, meta
        }
Integer scaling keeps the file compact (~0.01% resolution on percent share).
"""
import json, time, requests, concurrent.futures, os
from collections import defaultdict

REPO = os.environ.get("REPO") or os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = f"{REPO}/crowding/data.js"
HIST = f"{REPO}/crowding/history.js"
OUT = f"{REPO}/crowding/api-data.js"
UA = "Mozilla/5.0 (compatible; Google-Agent; +https://developers.google.com/crawling/docs/crawlers-fetchers/google-agent)"
H = {"User-Agent": UA, "Referer": "https://gu.qq.com/"}
URL = "https://web.ifzq.gtimg.cn/appstock/app/hkfqkline/get"

d = json.loads(open(DATA, encoding="utf-8").read().replace("window.CROWD_DATA=", "", 1).rstrip().rstrip(";"))
hist = json.loads(open(HIST, encoding="utf-8").read().replace("window.CROWD_HISTORY=", "", 1).rstrip().rstrip(";"))
dates = hist["dates"]; N = len(dates); idx = {dt: i for i, dt in enumerate(dates)}
all_codes = list(d["stockNames"].keys())
mkt_a = hist["mkt"]["a"]
print(f"stocks={len(all_codes)} days={N} {dates[0]}~{dates[-1]}", flush=True)

ENDS = ["2016-12-31", "2019-06-30", "2021-12-31", "2024-06-30", "2030-12-31"]


def fetch_seg(args):
    code, end = args
    sym = "hk" + code
    param = f"{sym},day,2005-01-01,{end},640,qfq"
    for attempt in range(3):
        try:
            r = requests.get(URL, params={"param": param}, headers=H, timeout=25)
            dd = (r.json().get("data") or {}).get(sym) or {}
            rows = dd.get("qfqday") or dd.get("day") or []
            out = {}
            for x in rows:
                if len(x) < 9:
                    continue
                try:
                    amt = float(x[8] or 0)
                except (ValueError, TypeError):
                    continue
                if x[0] in idx:
                    out[idx[x[0]]] = amt
            return code, out
        except Exception:
            if attempt == 2:
                return code, {}
            time.sleep(0.4 * (attempt + 1))
    return code, {}


t0 = time.time()
raw = defaultdict(dict)
tasks = [(c, e) for c in all_codes for e in ENDS]
with concurrent.futures.ThreadPoolExecutor(max_workers=40) as ex:
    for i, (code, data) in enumerate(ex.map(fetch_seg, tasks), 1):
        raw[code].update(data)
        if i % 1000 == 0:
            print(f"  fetched {i}/{len(tasks)} in {time.time()-t0:.0f}s", flush=True)
print(f"fetch done {time.time()-t0:.0f}s", flush=True)

ratio = {}
empty = 0
for code in all_codes:
    a = raw[code]
    if not a:
        empty += 1
        continue
    arr = []
    for i in range(N):
        m = mkt_a[i] if i < len(mkt_a) else 0
        v = a.get(i, 0)
        share = (v / m * 10000) if m > 0 else 0
        arr.append(int(round(min(share, 65535))))
    ratio[code] = arr

out = {
    "dates": dates, "ratio": ratio, "asof": dates[-1], "scale": 10000,
    "meta": {
        "nStocks": len(ratio), "empty": empty, "unit": "0.01% of market turnover",
        "days": N, "start": dates[0], "segments": ENDS,
    },
}
with open(OUT, "w", encoding="utf-8") as f:
    f.write("window.CROWD_API_DATA=")
    json.dump(out, f, separators=(",", ":"), ensure_ascii=False)
    f.write(";")
print(f"wrote {OUT} ({os.path.getsize(OUT)/1024/1024:.2f} MB), stocks={len(ratio)}, empty={empty}, days={N}", flush=True)
