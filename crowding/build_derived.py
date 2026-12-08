#!/usr/bin/env python3
"""Refresh derived.js.

Split of concerns (per product decision):
  - 展示字段 (mcap / mcapN / mcapStock) — refreshed EVERY day from the freshly
    enriched data.js (add_mcap.py runs just before this script).
  - 回测字段 (backtest / backtestDates) — FROZEN by default. The 12-year
    backtest framework is a static research artifact; recomputing it daily is
    expensive and adds negligible value. By default we carry these fields over
    verbatim from the existing derived.js.

To deliberately rebuild the backtest data, run with the explicit flag:
    CROWDING_REFRESH_BACKTEST=1 python crowding/build_derived.py
or simply run the full manual chain (which sets the flag for this step):
    python crowding/rebuild_all.py

CI's fetch_data.py rewrites data.js with only the base fields (dates / mkt /
ind / universe / stockNames); index.html merges derived.js back in at runtime
to restore both the cap fields and the frozen backtest fields.

Output: derived.js -> window.CROWD_DERIVED = {
          mcap, mcapN, mcapStock, backtest, backtestDates
        }
"""
import json, os

REPO = os.environ.get("REPO") or os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = f"{REPO}/crowding/data.js"
OUT = f"{REPO}/crowding/derived.js"
REFRESH_BT = os.environ.get("CROWDING_REFRESH_BACKTEST") == "1"

d = json.loads(open(DATA, encoding="utf-8").read().replace("window.CROWD_DATA=", "", 1).rstrip().rstrip(";"))

# 展示字段必须来自当天 data.js（由 add_mcap.py 注入）
for k in ("mcap", "mcapStock"):
    if k not in d:
        raise SystemExit(
            f"data.js is missing '{k}'; run add_mcap.py before build_derived.py"
        )

# 回测字段：默认从现有 derived.js 原样保留（冻结）；仅显式开关才从 data.js 重算
prev = {}
if os.path.exists(OUT):
    prev = json.loads(open(OUT, encoding="utf-8").read().replace("window.CROWD_DERIVED=", "", 1).rstrip().rstrip(";"))

if REFRESH_BT:
    if "backtest" not in d:
        raise SystemExit(
            "data.js is missing 'backtest'; run build_backtest_data.py first"
        )
    backtest = d["backtest"]
    backtest_dates = d["dates"][:len(next(iter(backtest["ret"].values())))]
    mode = "REFRESHED"
else:
    missing = [k for k in ("backtest", "backtestDates") if k not in prev]
    if missing:
        raise SystemExit(
            f"derived.js is missing frozen backtest fields {missing}; "
            "run 'python crowding/rebuild_all.py' once to seed them"
        )
    backtest = prev["backtest"]
    backtest_dates = prev["backtestDates"]
    mode = "FROZEN"

out = {
    "mcap": d["mcap"],
    "mcapN": d.get("mcapN", {}),
    "mcapStock": d["mcapStock"],
    "backtest": backtest,
    "backtestDates": backtest_dates,
}
with open(OUT, "w", encoding="utf-8") as f:
    f.write("window.CROWD_DERIVED=")
    json.dump(out, f, separators=(",", ":"), ensure_ascii=False)
    f.write(";")
print(f"wrote {OUT} ({os.path.getsize(OUT)/1024:.0f} KB), "
      f"mcap={len(out['mcap'])} stocks={len(out['mcapStock'])} "
      f"backtestDates={len(out['backtestDates'])} [{mode}]", flush=True)
