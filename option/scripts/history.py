"""
Daily archive of the anomaly radar and the OI-change leaderboard.

Every build writes one file per session under data/history/days/<YYYY-MM-DD>.json
(keyed by the HK trade date) containing:

  * anomalies — the full radar records of that session (score, direction,
    forecast, contracts, ΔOI …) exactly as published in data/anomalies.json
  * oi_top    — the four "与前一日 OI 边际变动 · Call 净增 / 净减 TOP10" lists
    (中国资产 / 美股 × 净增 / 净减), each row a compact universe record so the
    history page can render the same table and per-row detail without the
    (large) current universe.json

A lightweight data/history/index.json lists the available dates and per-day
counts — that is the only file the history page needs to fetch up front.

Writes are idempotent: re-recording the same date replaces that day's file, so
hourly rebuilds never duplicate a session.  Older sessions are backfilled from
git history by scripts/history_backfill.py.
"""
import json
import os
from datetime import datetime, timedelta, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, "data")
HIST = os.path.join(DATA, "history")
DAYS = os.path.join(HIST, "days")
INDEX = os.path.join(HIST, "index.json")
CST = timezone(timedelta(hours=8))

TOPN = 10

# universe columns kept for a leaderboard row (enough to render the row and its
# detail panel: price, ΔOI, volume/OI, IV surface factors)
UNI_FIELDS = ("id", "market", "code", "name", "name_en", "ats", "kind", "group",
              "price", "chg", "vol", "oi", "c_doi", "p_doi", "iv_atm",
              "iv_skew_25d", "term_slope", "pcr_vol", "pcr_oi", "pcr_oi_delta",
              "gex", "gex_per_oi")


def _now():
    return datetime.now(CST).isoformat(timespec="seconds")


def _ensure():
    os.makedirs(DAYS, exist_ok=True)


def _uni_row(x):
    return {k: x.get(k) for k in UNI_FIELDS if x.get(k) is not None}


def oi_top(universe):
    """Four TOP10 lists mirroring the browser's renderOiFlow() ranking."""
    cn = [x for x in universe
          if x.get("kind") == "stock" and x.get("group") == "cn" and x.get("c_doi") is not None]
    us = [x for x in universe
          if x.get("kind") == "stock" and x.get("market") == "US"
          and x.get("group") != "cn" and x.get("c_doi") is not None]

    def pick(rows, rev):
        rows = sorted(rows, key=lambda x: x.get("c_doi") or 0, reverse=rev)[:TOPN]
        return [_uni_row(x) for x in rows]

    return {
        "cn": {"add": pick(cn, True), "cut": pick(cn, False)},
        "us": {"add": pick(us, True), "cut": pick(us, False)},
    }


def day_path(date):
    return os.path.join(DAYS, date + ".json")


def write_day(date, anom_payload, uni_payload, saved_at=None):
    """Write (or replace) one session's archive file; returns the record."""
    _ensure()
    items = anom_payload.get("items") or []
    top = oi_top(uni_payload.get("items") or [])
    rec = {
        "date": date,
        "asof_hk": anom_payload.get("asof_hk"),
        "asof_us": anom_payload.get("asof_us"),
        "saved_at": saved_at or _now(),
        "n_anom": len(items),
        "n_cn": sum(1 for a in items if a.get("group") == "cn"),
        "n_ndx": sum(1 for a in items if a.get("group") == "ndx"),
        "n_oi": sum(len(top[g][k]) for g in ("cn", "us") for k in ("add", "cut")),
        "anomalies": items,
        "oi_top": top,
    }
    with open(day_path(date), "w", encoding="utf-8") as f:
        json.dump(rec, f, ensure_ascii=False, separators=(",", ":"))
    return rec


def build_index():
    """Rebuild data/history/index.json from the day files (small, fast)."""
    _ensure()
    dates, days = [], {}
    for fn in sorted(os.listdir(DAYS)):
        if not fn.endswith(".json"):
            continue
        try:
            with open(os.path.join(DAYS, fn), encoding="utf-8") as f:
                rec = json.load(f)
        except Exception:                                         # noqa: BLE001
            continue
        d = rec.get("date") or fn[:-5]
        dates.append(d)
        days[d] = {
            "asof_hk": rec.get("asof_hk"), "asof_us": rec.get("asof_us"),
            "n_anom": rec.get("n_anom", len(rec.get("anomalies") or [])),
            "n_cn": rec.get("n_cn"), "n_ndx": rec.get("n_ndx"),
            "n_oi": rec.get("n_oi"), "saved_at": rec.get("saved_at"),
        }
    dates.sort(reverse=True)
    idx = {"updated": _now(), "dates": dates, "days": days}
    with open(INDEX, "w", encoding="utf-8") as f:
        json.dump(idx, f, ensure_ascii=False, separators=(",", ":"))
    return idx


def record(anom_payload, uni_payload):
    """Called by build.py once today's anomalies.json / universe.json are written."""
    date = anom_payload.get("asof_hk") or anom_payload.get("asof_us")
    if not date:
        return None
    rec = write_day(date, anom_payload, uni_payload)
    idx = build_index()
    return {"date": date, "n_anom": rec["n_anom"], "n_oi": rec["n_oi"],
            "dates": len(idx["dates"])}
