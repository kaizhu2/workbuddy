#!/usr/bin/env python3
"""One-shot rebuild of every crowding data file the pages consume.

Why this exists
---------------
index.html renders primarily from market-data.js / market-api.js (the unified
HK/US/CN registry), with api-data.js, history.js, derived.js and data.js as
supporting layers. The daily CI used to run only fetch_data.py -> data.js, so
all the other files were frozen at the day they were last built by hand and
the site silently stopped updating.

This script runs the whole generator chain in dependency order so a single
scheduled step refreshes *every* page:

    1. fetch_data.py          -> data.js        (base HK daily turnover)
    2. add_mcap.py            -> data.js        (industry/stock market cap)
    3. build_backtest_data.py -> data.js        (equal-weight sector returns)
    4. build_derived.py       -> derived.js     (snapshot of derived fields)
    5. build_long_history.py  -> history.js     (12y industry history)
    6. build_api_data.py      -> api-data.js    (12y per-stock turnover share)
    7. build_multi_market.py  -> market-data.js + market-api.js (HK/US/CN)

Each step is isolated: a failure in one generator is logged but does not abort
the rest, so a transient Tencent API hiccup on one endpoint still lets the
other markets refresh. The script exits non-zero if any step failed, letting
CI surface the problem while keeping the rest of the data current.
"""
import os, subprocess, sys, time

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.environ.get("REPO") or os.path.dirname(HERE)

STEPS = [
    ("fetch_data.py",         "data.js 港股基础成交"),
    ("add_mcap.py",           "data.js 市值"),
    ("build_backtest_data.py","data.js 行业收益"),
    ("build_derived.py",      "derived.js 派生字段"),
    ("build_long_history.py", "history.js 12年行业历史"),
    ("build_api_data.py",     "api-data.js 12年个股占比"),
    ("build_multi_market.py", "market-data.js / market-api.js 三市场"),
]

# fetch_data.py auto-runs the full downstream chain when called by CI.
# Set the guard for the first step so this orchestrator stays the single
# source of truth and the tail is not executed twice.
env = dict(os.environ, REPO=REPO, CROWDING_NO_DOWNSTREAM="1")
failed = []
t_all = time.time()
for i, (script, label) in enumerate(STEPS, 1):
    t0 = time.time()
    print(f"\n===== [{i}/{len(STEPS)}] {script}  ·  {label} =====", flush=True)
    try:
        rc = subprocess.call([sys.executable, os.path.join(HERE, script)], cwd=HERE, env=env)
    except Exception as e:
        rc = 1
        print(f"  EXCEPTION: {e}", flush=True)
    if rc != 0:
        failed.append(script)
        print(f"  !! FAILED (rc={rc}) after {time.time()-t0:.0f}s", flush=True)
    else:
        print(f"  OK in {time.time()-t0:.0f}s", flush=True)

print(f"\n===== rebuild finished in {time.time()-t_all:.0f}s =====", flush=True)
if failed:
    print("FAILED STEPS: " + ", ".join(failed), flush=True)
    sys.exit(1)
print("ALL STEPS OK", flush=True)
