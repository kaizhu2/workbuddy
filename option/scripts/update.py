"""
Update orchestrator (v3).

Runs on targeted HK/US settlement windows via GitHub Actions. On every run:
  * Probe the live US option feed (Nasdaq option-chain "as of" date + OI
    fingerprint from liquid ADRs) AND the latest available HKEX stock-option
    report date.
  * Never treat a failed US probe (data_date=None or fp=0) as an OI fingerprint
    change — doing so previously wiped out all US data when Nasdaq throttled
    a GitHub Actions IP.
  * Rebuild with scripts/build.py when either market advances to a new session
    or a valid US OI fingerprint changes.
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
POLICY = ("在港股盘后与美股 OCC 结算窗口自动探测港交所日报与 Nasdaq 期权数据；"
          "港股或美股数据源推进至新交易日、或有效美股未平仓量指纹变化时立即重建并发布"
          "（探测失败不覆盖旧数据，不运行回测）。")

US_HOLIDAYS = {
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


def probe_us():
    """Return (data_date, oi_fingerprint) from a few liquid ADRs."""
    dates, fp = [], 0
    for sym in ("BABA", "PDD", "NIO"):
        lt, rows = B.us_chain(sym)
        d = B.us_data_date(lt)
        if d:
            dates.append(d)
        fp += sum(r["oi"] for r in rows)
    return (max(dates) if dates else None), fp


def probe_hk():
    """Return the latest available HKEX stock-option report date (YYYY-MM-DD)."""
    for d in B.hk_trading_days_back(5):
        ymd = d.strftime("%y%m%d")
        url = f"{B.HKEX}/dqe{ymd}.zip"
        try:
            r = B.SESSION.head(url, timeout=12)
            if r.status_code == 200:
                return d.strftime("%Y-%m-%d")
        except Exception:                                         # noqa: BLE001
            continue
    return None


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
    data_date, fp = probe_us()
    hk_latest = probe_hk()
    st = load_json(STATE, {})
    meta = load_json(META, {})

    # --- Decide whether to rebuild. Never treat a failed US probe (fp==0 or
    #     data_date is None) as a fingerprint change! ---
    us_ok = bool(data_date and fp > 0)
    last_feed_date = st.get("feed_date")
    last_fp = st.get("oi_fp")
    fp_changed = us_ok and last_fp not in (None, 0) and fp != last_fp
    date_advanced = us_ok and (not last_feed_date or data_date > last_feed_date)
    pub_us = meta.get("us_trade_date")
    pub_behind = us_ok and (not pub_us or data_date > pub_us)
    pub_hk = meta.get("hk_trade_date")
    hk_behind = bool(hk_latest and (not pub_hk or hk_latest > pub_hk))
    us_missing = bool(us_ok and ((meta.get("counts") or {}).get("us_ndx", 0) == 0))

    do_build = bool(force or date_advanced or fp_changed or pub_behind or hk_behind or us_missing)
    B.log(f"probe: us={data_date} fp={fp} us_ok={us_ok} hk={hk_latest} "
          f"pub_us={pub_us} pub_hk={pub_hk} fp_changed={fp_changed} "
          f"advance={date_advanced} behind={pub_behind} hk_behind={hk_behind} "
          f"us_missing={us_missing} -> build={do_build}")

    st["probed_at"] = now_cst.isoformat(timespec="seconds")
    st["us_session"] = session.isoformat()
    st["us_probe_ok"] = us_ok
    if us_ok:
        st["feed_date"] = data_date
        st["us_data_date"] = data_date
        st["oi_fp"] = fp

    if not do_build:
        if not us_ok and not hk_behind:
            st["skip_reason"] = "美股探测失败且港股无新日报，跳过构建（保留现有数据）"
        else:
            st["skip_reason"] = f"数据源无变化（HK {hk_latest} / US {data_date}），跳过构建"
        save_json(STATE, st)
        B.log("skip:", st["skip_reason"])
        return 0

    rc = run([sys.executable, "scripts/build.py"])
    if rc != 0:
        B.log("build failed rc=", rc)
        return rc

    meta = load_json(META, {})
    eff_us = meta.get("us_trade_date") or data_date
    fresh = bool(eff_us and eff_us >= session.isoformat())
    if force:
        reason = "手动强制构建"
    elif us_missing:
        reason = "恢复缺失的美股期权数据"
    elif hk_behind and not (date_advanced or pub_behind or fp_changed):
        reason = "港交所日报推进至 " + str(hk_latest)
    elif date_advanced or pub_behind:
        reason = "美股数据源推进至 " + str(data_date)
    else:
        reason = "美股未平仓量指纹发生变化"
    meta["update"] = {
        "policy": POLICY,
        "checked_at": now_cst.isoformat(timespec="seconds"),
        "us_session": session.isoformat(),
        "us_data_date": eff_us,
        "us_fresh": fresh,
        "feed_date": eff_us,
        "build_reason": reason,
    }
    save_json(META, meta)

    st["built_at"] = now_cst.isoformat(timespec="seconds")
    if eff_us:
        st["built_feed_date"] = eff_us
    st["hk_built"] = meta.get("hk_trade_date")
    st["skip_reason"] = None
    save_json(STATE, st)
    B.log("build complete for feed", eff_us, "hk", meta.get("hk_trade_date"))
    return 0


if __name__ == "__main__":
    sys.exit(main())
