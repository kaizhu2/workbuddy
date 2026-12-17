#!/usr/bin/env python3
"""Fetch HK stock daily volume/turnover from Tencent and build crowding dataset."""
import json, os, re, sys, time, requests, concurrent.futures
from collections import defaultdict
from datetime import datetime

# 仓库根目录：默认取当前文件的上两级，可用环境变量 REPO 覆盖
REPO = os.environ.get("REPO") or os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
START = "2023-12-31"

# ---- load existing universe (GICS classification) ----
# stock/ 站点已下线并迁移到 longshort/（见提交 6e309a70）；原 stock/data.js 路径失效，
# 之前一直读旧路径导致脚本启动即崩溃、CI 却因 continue-on-error 显示成功。
# longshort/data.js 同为 window.MN_DATA 结构，含 universe 与 px，字段口径一致。
src = open(f"{REPO}/longshort/data.js").read()
src = src.replace("window.MN_DATA=", "", 1).rstrip().rstrip(";")
D = json.loads(src)
universe = D["universe"]            # 558 stocks: code -> [name, GICS industry, GICS sector]
all_codes = list(D["px"].keys())    # 与 longshort/data.js 的 px 保持一致

print(f"universe={len(universe)} all_codes={len(all_codes)}", flush=True)

# ---- fetch daily bars concurrently ----
URL = "https://web.ifzq.gtimg.cn/appstock/app/hkfqkline/get"
# 结束日期用当天，保证每次运行都能抓到截至最新交易日的数据（原来写死 2026-12-31 会在跨年后截断）
END = datetime.now().strftime("%Y-%m-%d")

def fetch(code, retries=3):
    sym = "hk" + code
    param = f"{sym},day,{START},{END},800,qfq"
    for attempt in range(retries):
        try:
            r = requests.get(URL, params={"param": param}, timeout=25)
            j = r.json()
            d = (j.get("data") or {}).get(sym) or {}
            rows = d.get("qfqday") or d.get("day") or []
            out = {}
            for row in rows:
                dt = row[0]
                if dt < START:
                    continue
                try:
                    vol = float(row[5]) if len(row) > 5 else 0.0
                    amt = float(row[8]) if len(row) > 8 and row[8] else 0.0
                except (ValueError, TypeError):
                    continue
                out[dt] = [vol, amt]
            return code, out
        except Exception as e:
            if attempt == retries - 1:
                return code, {}
            time.sleep(0.5 * (attempt + 1))
    return code, {}

t0 = time.time()
stock_data = {}
failed = 0
with concurrent.futures.ThreadPoolExecutor(max_workers=32) as ex:
    futs = {ex.submit(fetch, c): c for c in all_codes}
    for i, fut in enumerate(concurrent.futures.as_completed(futs), 1):
        code, data = fut.result()
        stock_data[code] = data
        if not data:
            failed += 1
        if i % 400 == 0:
            print(f"  fetched {i}/{len(all_codes)} in {time.time()-t0:.0f}s", flush=True)
print(f"fetch done in {time.time()-t0:.0f}s, empty={failed}", flush=True)

# ---- build common date axis (union of all dates >= START) ----
date_set = set()
for data in stock_data.values():
    date_set.update(data.keys())
dates = sorted(date_set)
# trim dates where market data is essentially absent (first/last sparse days)
# keep all from START
print(f"trading days: {len(dates)} from {dates[0]} to {dates[-1]}", flush=True)

# ---- aggregate ----
market_v = [0.0] * len(dates)
market_a = [0.0] * len(dates)
date_idx = {d: i for i, d in enumerate(dates)}

# industry aggregates (from 558-stock universe)
ind_v = defaultdict(lambda: [0.0] * len(dates))
ind_a = defaultdict(lambda: [0.0] * len(dates))
ind_names = sorted(set(v[1] for v in universe.values()))
ind_sector = {}
for v in universe.values():
    ind_sector[v[1]] = v[2]

active_stocks = 0
for code, data in stock_data.items():
    if not data:
        continue
    active_stocks += 1
    for dt, (v, a) in data.items():
        i = date_idx.get(dt)
        if i is None:
            continue
        market_v[i] += v
        market_a[i] += a
        if code in universe:
            ind = universe[code][1]
            ind_v[ind][i] += v
            ind_a[ind][i] += a

print(f"active stocks: {active_stocks}, industries: {len(ind_names)}", flush=True)

# ---- L1 completeness gate: drop incomplete intraday tail day (< 25% of trailing 20d avg turnover) ----
if len(dates) >= 25:
    _trailing = [x for x in market_a[-21:-1] if x > 0]
    _avg20 = sum(_trailing) / len(_trailing) if _trailing else 0.0
    if _avg20 > 0 and market_a[-1] < _avg20 * 0.25:
        print(f"[L1 Gate] Dropping incomplete tail day {dates[-1]} (amt={market_a[-1]:.0f} < 25% of 20d avg {_avg20:.0f})", flush=True)
        dates.pop()
        market_v.pop()
        market_a.pop()
        for _ind in ind_names:
            ind_v[_ind].pop()
            ind_a[_ind].pop()

# ---- sanity check ----
for i in [0, len(dates)//2, len(dates)-1]:
    print(f"  {dates[i]}: market vol={market_v[i]:.0f} amt={market_a[i]:.0f}", flush=True)

# ---- stock names for all codes (from universe + px, use code as fallback) ----
stock_names = {}
for code in all_codes:
    if code in universe:
        stock_names[code] = universe[code][0]
    else:
        stock_names[code] = code

# ---- output dataset ----
def rnd(arr, digits=3):
    return [round(x, digits) for x in arr]

out = {
    "asof": dates[-1],
    "generated": datetime.now().strftime("%Y-%m-%d"),
    "start": START,
    "dates": dates,
    "mkt": {
        "v": rnd(market_v, 2),
        "a": rnd(market_a, 2),
    },
    "ind": {},
    "meta": {
        "nStocks": len(all_codes),
        "nActive": active_stocks,
        "nUniverse": len(universe),
        "nInd": len(ind_names),
        "nDays": len(dates),
    },
    "universe": {c: [v[0], v[1], v[2]] for c, v in universe.items()},
    "stockNames": stock_names,
}
for ind in ind_names:
    out["ind"][ind] = {
        "s": ind_sector.get(ind, ""),
        "v": rnd(ind_v[ind], 2),
        "a": rnd(ind_a[ind], 2),
    }

path = f"{REPO}/crowding/data.js"
with open(path, "w") as f:
    f.write("window.CROWD_DATA=")
    json.dump(out, f, separators=(",", ":"), ensure_ascii=False)
    f.write(";")
print(f"wrote {path} ({len(open(path).read())/1024:.0f} KB)", flush=True)

# ---------------------------------------------------------------------------
# Full rebuild chain
# ---------------------------------------------------------------------------
# index.html renders primarily from market-data.js / market-api.js, with
# api-data.js / history.js / derived.js as supporting layers. Writing only
# data.js leaves every other page frozen at the day it was last built by hand.
# The daily CI runs this exact file (`python crowding/fetch_data.py`), so drive
# the DAILY chain here: refresh near-2y display data + market caps + derived
# caps + the three-market registry. The 12-year backtest framework
# (history.js / api-data.js / backtest fields) is FROZEN by product decision —
# it is a static research artifact and is NOT recomputed daily. Those frozen
# files are still READ by build_multi_market.py, so they must simply exist.
# rebuild_all.py (manual, full chain) sets CROWDING_NO_DOWNSTREAM=1 when it
# calls us, to avoid running the tail twice.
if os.environ.get("CROWDING_NO_DOWNSTREAM") != "1":
    import subprocess
    here = os.path.dirname(os.path.abspath(__file__))
    env = dict(os.environ, REPO=REPO, CROWDING_NO_DOWNSTREAM="1")
    downstream = [
        ("add_mcap.py",           "data.js 市值"),
        ("build_derived.py",      "derived.js 市值刷新/回测冻结"),
        ("build_multi_market.py", "market-data.js / market-api.js 三市场"),
    ]
    failed = []
    for i, (script, label) in enumerate(downstream, 1):
        t0 = time.time()
        print(f"\n===== [{i+1}/{len(downstream)+1}] {script} · {label} =====", flush=True)
        try:
            rc = subprocess.call([sys.executable, os.path.join(here, script)], cwd=here, env=env)
        except Exception as e:
            rc = 1
            print(f"  EXCEPTION: {e}", flush=True)
        if rc != 0:
            failed.append(script)
            print(f"  !! FAILED (rc={rc}) after {time.time()-t0:.0f}s", flush=True)
        else:
            print(f"  OK in {time.time()-t0:.0f}s", flush=True)
    print("\n===== crowding rebuild finished =====", flush=True)
    if failed:
        print("FAILED STEPS: " + ", ".join(failed), flush=True)
        sys.exit(1)
    print("ALL STEPS OK", flush=True)
