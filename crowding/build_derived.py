#!/usr/bin/env python3
"""Rebuild derived.js from the enriched data.js.

CI's fetch_data.py rewrites data.js with only the base fields (dates / mkt /
ind / universe / stockNames). index.html merges derived.js back in at runtime
to restore the expensive derived fields (市值 mcap, 个股成交额 mcapStock, 回测
收益 backtest). This generator snapshots those fields from a fully-enriched
data.js (i.e. after add_mcap.py and build_backtest_data.py have run).

Run order in the daily rebuild chain:
    fetch_data.py -> add_mcap.py -> build_backtest_data.py
    -> build_derived.py            (this file)
    -> build_long_history.py -> build_api_data.py -> build_multi_market.py

Output: derived.js -> window.CROWD_DERIVED = {
          mcap, mcapN, mcapStock, backtest, backtestDates
        }
"""
import json, os

REPO = os.environ.get("REPO") or os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = f"{REPO}/crowding/data.js"
OUT = f"{REPO}/crowding/derived.js"

d = json.loads(open(DATA, encoding="utf-8").read().replace("window.CROWD_DATA=", "", 1).rstrip().rstrip(";"))

required = ("mcap", "mcapStock", "backtest")
missing = [k for k in required if k not in d]
if missing:
    raise SystemExit(
        f"data.js is missing derived fields {missing}; "
        "run add_mcap.py and build_backtest_data.py first"
    )

out = {
    "mcap": d["mcap"],
    "mcapN": d.get("mcapN", {}),
    "mcapStock": d["mcapStock"],
    "backtest": d["backtest"],
    # Keep the ret arrays aligned to the same date axis build_backtest_data.py used.
    "backtestDates": d["dates"][:len(next(iter(d["backtest"]["ret"].values())))],
}
with open(OUT, "w", encoding="utf-8") as f:
    f.write("window.CROWD_DERIVED=")
    json.dump(out, f, separators=(",", ":"), ensure_ascii=False)
    f.write(";")
print(f"wrote {OUT} ({os.path.getsize(OUT)/1024:.0f} KB), "
      f"mcap={len(out['mcap'])} stocks={len(out['mcapStock'])} "
      f"backtestDates={len(out['backtestDates'])}", flush=True)
