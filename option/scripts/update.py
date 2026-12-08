"""
Update orchestrator (v2).

Runs frequently (hourly via GitHub Actions). On every run:
  * Probe the live option feeds — the Nasdaq option-chain "as of" date plus an
    OI fingerprint from a few liquid ADRs (HKEX reports are picked up by build.py).
  * If the feed has advanced to a *new session* (or its OI fingerprint changed
    intra-day), rebuild all data with scripts/build.py and let the caller
    commit it.  Otherwise exit immediately — a probe-only run is cheap.

Design note (why v2): the old v1 held a "wait 30 minutes after detecting a
change" state machine.  With a once- or twice-daily workflow that timer never
elapsed on a subsequent run, and because the fingerprint was overwritten even
on a skipped run, the build could be skipped forever — data silently froze at
an old session even though the feed had moved on.  v2 uses the feed's own
as-of date as the single source of truth: a completed session's as-of date is
stable, so no timer is needed.  A fingerprint change is a secondary trigger
for intra-day updates.

Backtests are NOT refreshed by this pipeline — scripts/backtest.py is a slow,
research-only job run manually when the scoring model changes.  Daily runs only
rebuild and publish the latest data (build.py reads the existing backtest.json
calibration read-only to produce forecasts).
"""
import json
import os
import subprocess
import sys
from datetime import datetime, timedelta, timezone

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build as B  # noqa: E402

DATA = B.DATA
STATE = os.path.join(DATA, "state.json")
META = os.path.join(DATA, "meta.json")
CST = timezone(timedelta(hours=8))
ET = timezone(timedelta(hours=-5))
POLICY = ("每小时探测港交所日报与 Nasdaq 期权数据；数据源 as-of 日期推进到新的交易日，"
          "或未平仓量指纹发生变化时，立即重建并发布最新异动数据（不运行回测）。")

US_HOLIDAYS = {
    # observed market holidays, 2025-2027 (enough for the probe's look-back)
    "2025-01-01", "2025-01-09", "2025-01-20", "2025-02-17", "2025-04-18", "2025-05-26",
    "2025-06-19", "2025-07-04", "2025-09-01", "2025-11-27", "2025-12-25",
    "2026-01-01", "2026-01-19", "2026-02-16", "2026-04-03", "2026-05-25", "2026-06-19",
    "2026-07-03", "2026-09-07", "2026-11-26", "2026-12-25",
    "2027-01-01", "2027-01-18", "2027-02-15", "2027-03-26", "2027-05-31", "2027-06-18",
    "2027-07-05", "2027-09-06", "2027-11-25", "2027-12-24",
}


def last_us_session(now_et):
    d = now_et.date()
    if now_et.hour < 16:
        d -= timedelta(days=1)
    while d.weekday() >= 5 or d.isoformat() in US_HOLIDAYS:
        d -= timedelta(days=1)
    return d


def probe():
    """Return (data_date, oi_fingerprint) from a few liquid ADRs."""
    dates, fp = [], 0
    for sym in ("BABA", "PDD", "NIO"):
        lt, rows = B.us_chain(sym)
        d = B.us_data_date(lt)
        if d:
            dates.append(d)
        fp += sum(r["oi"] for r in rows)
    return (max(dates) if dates else None), fp


def load_json(path, fallback):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except Exception:                                             # noqa: BLE001
        return fallback


def save_json(path, obj):
    with open(path, "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, indent=1)


def run(cmd):
    B.log("$", " ".join(cmd))
    return subprocess.call(cmd, cwd=os.path.dirname(os.path.dirname(os.path.abspath(__file__))))


def main():
    force = "--force" in sys.argv
    now_cst = datetime.now(CST)
    now_et = datetime.now(ET)
    session = last_us_session(now_et)
    data_date, fp = probe()
    st = load_json(STATE, {})
    meta = load_json(META, {})

    # --- Decide whether to rebuild, using the feed's as-of date as truth. ---
    last_feed_date = st.get("feed_date")
    last_fp = st.get("oi_fp")
    fp_changed = last_fp is not None and fp != last_fp
    date_advanced = bool(data_date and (not last_feed_date or data_date > last_feed_date))
    pub_us = meta.get("us_trade_date")
    pub_behind = bool(data_date and pub_us and data_date > pub_us)

    do_build = bool(force or date_advanced or fp_changed or pub_behind)
    B.log(f"probe: feed={data_date} session={session} last_feed={last_feed_date} "
          f"fp_changed={fp_changed} pub_us={pub_us} "
          f"advance={date_advanced} behind={pub_behind} -> build={do_build}")

    st["probed_at"] = now_cst.isoformat(timespec="seconds")
    st["feed_date"] = data_date
    st["us_data_date"] = data_date
    st["us_session"] = session.isoformat()
    st["oi_fp"] = fp

    if not do_build:
        st["skip_reason"] = "数据源无变化（as-of " + str(data_date) + "），跳过构建"
        save_json(STATE, st)
        B.log("skip:", st["skip_reason"])
        return 0

    # --- Rebuild & publish latest data only. Backtests are research-only and
    #     are never run here; build.py reads the existing calibration read-only. ---
    rc = run([sys.executable, "scripts/build.py"])
    if rc != 0:
        B.log("build failed rc=", rc)
        return rc

    # Refresh meta in case build.py rewrote it.
    meta = load_json(META, {})
    fresh = bool(data_date and data_date >= session.isoformat())
    if force:
        reason = "手动强制构建"
    elif date_advanced or pub_behind:
        reason = "数据源推进至 " + str(data_date)
    else:
        reason = "未平仓量指纹发生变化"
    meta["update"] = {
        "policy": POLICY,
        "checked_at": now_cst.isoformat(timespec="seconds"),
        "us_session": session.isoformat(),
        "us_data_date": data_date,
        "us_fresh": fresh,
        "feed_date": data_date,
        "build_reason": reason,
    }
    save_json(META, meta)

    st["built_at"] = now_cst.isoformat(timespec="seconds")
    st["built_feed_date"] = data_date
    st["hk_built"] = meta.get("hk_trade_date")
    st["skip_reason"] = None
    save_json(STATE, st)
    B.log("build complete for feed", data_date, "hk", meta.get("hk_trade_date"))
    return 0


if __name__ == "__main__":
    sys.exit(main())
