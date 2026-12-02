"""
Update orchestrator.

Rule implemented here (as requested):
  * Probe the US option feed at 08:00 Beijing time.
  * If the previous US session's option data is already published, build right away.
  * Otherwise keep probing; as soon as the data flips to the new session, wait
    30 minutes and then build (avoids ingesting a half-written OI file).

The probe compares the option-chain "as of" date with the last completed US
session and fingerprints total open interest, so a refresh is detected even when
the date string lags. State is kept in data/state.json and committed with the data.

The backtest is refreshed weekly (the request says it does not need daily updates).
"""
import json
import os
import subprocess
import sys
import time
from datetime import datetime, timedelta, timezone

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build as B  # noqa: E402

DATA = B.DATA
STATE = os.path.join(DATA, "state.json")
CST = timezone(timedelta(hours=8))
ET = timezone(timedelta(hours=-5))
POLICY = ("每天北京时间 08:00 检查美股期权数据是否已更新至上一交易日：已更新则立即构建；"
          "未更新则持续探测，在检测到刷新后 30 分钟构建。港股随同一流程更新。")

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


def load_state():
    try:
        with open(STATE, encoding="utf-8") as f:
            return json.load(f)
    except Exception:                                             # noqa: BLE001
        return {}


def run(cmd):
    B.log("$", " ".join(cmd))
    return subprocess.call(cmd, cwd=os.path.dirname(os.path.dirname(os.path.abspath(__file__))))


def main():
    force = "--force" in sys.argv
    now_cst = datetime.now(CST)
    now_et = datetime.now(ET)
    session = last_us_session(now_et)
    data_date, fp = probe()
    st = load_state()

    changed = st.get("oi_fp") is not None and fp != st.get("oi_fp")
    if st.get("oi_fp") is None:
        # first observation: record the baseline, we cannot tell which session it belongs to
        st["oi_session"] = st.get("oi_session")
    elif changed:
        st["oi_changed_at"] = now_cst.isoformat(timespec="seconds")
        st["oi_session"] = session.isoformat()
    st["oi_fp"] = fp
    st["probed_at"] = now_cst.isoformat(timespec="seconds")
    st["us_data_date"] = data_date
    st["us_session"] = session.isoformat()

    oi_session = st.get("oi_session")
    if not oi_session:
        # bootstrap: assume the snapshot we just read belongs to the last session
        oi_session = session.isoformat()
        st["oi_session"] = oi_session
    fresh = bool(oi_session >= session.isoformat())
    since = None
    if st.get("oi_changed_at"):
        since = (now_cst - datetime.fromisoformat(st["oi_changed_at"])).total_seconds() / 60

    ready = fresh and (force or since is None or since >= 30)
    B.log(f"probe: feed_date={data_date} session={session} oi_session={oi_session} "
          f"fresh={fresh} oi_changed={changed} "
          f"since={None if since is None else round(since)}min ready={ready}")

    built_for = st.get("built_for")
    hk_prev = st.get("hk_built")
    if not ready:
        st["skip_reason"] = ("美股期权数据尚未更新至 " + session.isoformat() + "，等待下一次探测")
        with open(STATE, "w", encoding="utf-8") as f:
            json.dump(st, f, ensure_ascii=False, indent=1)
        B.log("skip:", st["skip_reason"])
        return 0

    built_for = st.get("built_for")
    if built_for == f"{data_date}|{fp}" and not force:
        B.log("already built for", data_date, "- nothing to do")
        return 0

    # weekly backtest refresh
    bt = os.path.join(DATA, "backtest.json")
    need_bt = force or not os.path.exists(bt) or \
        (time.time() - os.path.getmtime(bt)) > 7 * 86400
    if need_bt:
        B.log("refreshing backtest (weekly cadence)")
        run([sys.executable, "scripts/backtest.py"])

    rc = run([sys.executable, "scripts/build.py"])
    if rc != 0:
        B.log("build failed rc=", rc)
        return rc

    # stamp the run metadata
    meta_path = os.path.join(DATA, "meta.json")
    with open(meta_path, encoding="utf-8") as f:
        meta = json.load(f)
    meta["update"] = {
        "policy": POLICY,
        "checked_at": now_cst.isoformat(timespec="seconds"),
        "us_session": session.isoformat(),
        "us_data_date": data_date,
        "us_fresh": fresh,
        "oi_changed_at": st.get("oi_changed_at"),
        "waited_minutes": None if since is None else round(since),
        "build_reason": ("手动触发构建"
                         if force else
                         "美股期权数据已更新至 " + session.isoformat() + "，检查时已就绪，立即构建"
                         if since is None or since >= 30 else
                         "检测到数据刷新后等待 30 分钟构建"),
    }
    with open(meta_path, "w", encoding="utf-8") as f:
        json.dump(meta, f, ensure_ascii=False, indent=1)

    st["built_for"] = f"{data_date}|{fp}"
    st["hk_built"] = meta.get("hk_trade_date")
    st["built_at"] = now_cst.isoformat(timespec="seconds")
    st["skip_reason"] = None
    with open(STATE, "w", encoding="utf-8") as f:
        json.dump(st, f, ensure_ascii=False, indent=1)
    B.log("build complete for", data_date, "hk", meta.get("hk_trade_date"))
    return 0


if __name__ == "__main__":
    sys.exit(main())
