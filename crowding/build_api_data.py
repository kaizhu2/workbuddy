#!/usr/bin/env python3
"""Build per-stock crowding data for the public CrowdingAPI.

For each HK stock, fetch daily turnover (amount) history via Tencent segmented
calls, compute turnover-share = stock amount / market amount, and emit a compact
api-data.js consumed by crowding_engine.js's CrowdingAPI.

Output: api-data.js -> window.CROWD_API_DATA = {
          dates:[...], ratio:{code:[share*10000 ints...]}
        }
Integer scaling keeps the file compact (~1 decimal place on percent share).
"""
import json, time, requests, concurrent.futures, os
from collections import defaultdict

REPO = "/workspace/repo"
DATA = f"{REPO}/crowding/data.js"
OUT = f"{REPO}/crowding/api-data.js"
H = {"User-Agent":"Mozilla/5.0","Referer":"https://gu.qq.com/"}
URL = "https://web.ifzq.gtimg.cn/appstock/app/hkfqkline/get"

d = json.loads(open(DATA, encoding="utf-8").read().replace("window.CROWD_DATA=", "", 1).rstrip().rstrip(";"))
dates = d["dates"]; N = len(dates); idx = {dt:i for i,dt in enumerate(dates)}
all_codes = list(d["stockNames"].keys())
# market amount from data.js (already aggregated over all stocks)
mkt_a = d["mkt"]["a"]
print(f"stocks={len(all_codes)} days={N}", flush=True)

ENDS = ["2024-12-31", "2026-12-05"]  # 2 segments cover full 2024-2026 range

def fetch_seg(args):
    code, end = args
    sym = "hk"+code
    param = f"{sym},day,2023-12-31,{end},640,qfq"
    for attempt in range(3):
        try:
            r = requests.get(URL, params={"param":param}, headers=H, timeout=25)
            rows = (r.json()["data"][sym].get("qfqday") or [])
            out = {}
            for x in rows:
                if len(x) < 9: continue
                try: amt = float(x[8] or 0)
                except (ValueError,TypeError): continue
                if x[0] in idx: out[idx[x[0]]] = amt
            return code, out
        except Exception:
            if attempt == 2: return code, {}
            time.sleep(0.4*(attempt+1))
    return code, {}

t0 = time.time()
raw = defaultdict(dict)
tasks = [(c,e) for c in all_codes for e in ENDS]
with concurrent.futures.ThreadPoolExecutor(max_workers=40) as ex:
    for i,(code,data) in enumerate(ex.map(fetch_seg, tasks), 1):
        raw[code].update(data)
        if i % 1000 == 0:
            print(f"  fetched {i}/{len(tasks)} in {time.time()-t0:.0f}s", flush=True)
print(f"fetch done {time.time()-t0:.0f}s", flush=True)

# build share series: stock amount / market amount * 10000 (int, ~0.01% resolution)
ratio = {}
empty = 0
for code in all_codes:
    a = raw[code]
    if not a: empty += 1; continue
    arr = []
    for i in range(N):
        m = mkt_a[i] if i < len(mkt_a) else 0
        v = a.get(i, 0)
        share = (v/m*10000) if m > 0 else 0  # in 0.01% units
        arr.append(int(round(min(share, 65535))))
    ratio[code] = arr

out = {"dates":dates, "ratio":ratio, "asof":dates[-1], "scale":10000,
       "meta":{"nStocks":len(ratio),"empty":empty,"unit":"0.01% of market turnover"}}
with open(OUT, "w", encoding="utf-8") as f:
    f.write("window.CROWD_API_DATA=")
    json.dump(out, f, separators=(",", ":"), ensure_ascii=False)
    f.write(";")
print(f"wrote {OUT} ({os.path.getsize(OUT)/1024/1024:.2f} MB), stocks={len(ratio)}, empty={empty}", flush=True)
