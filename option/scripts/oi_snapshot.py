"""Daily per-contract open-interest (OI) snapshot archive.

WHY THIS EXISTS
---------------
Nasdaq (the free US option-chain source used by this project) publishes OI only
as a *level*, never as a change.  ``ΔOI`` therefore has to be derived by
diffing today's OI level against a previous session's.  The old pipeline kept
only ONE previous session plus a single ``prev_oi`` fallback.  That was the
root cause of the 2026-12-10 incident: when Nasdaq rolled the "AS OF" date
forward but served stale OI levels, the pipeline diffed identical levels to
all-zero ΔOI, persisted it, and poisoned every later build.  It also made it
impossible to answer "what was the ΔOI on day X?".

This module replaces that single-generation state with a proper **date-keyed
snapshot archive**:

    data/oi_history.json.gz
    {
      "schema": 3,
      "asof": "2026-12-10",
      "source": "Nasdaq option-chain API (US, OI levels) / HKEX (HK, ΔOI given)",
      "dates": ["2026-12-04", ...],            # all recorded data dates, sorted
      "symbols": {
        "US_CSX": { "2026-12-04": {"EXP|STRIKE|C": oi, ...}, ... },
        "HK_00618": { ... }
      }
    }

Each date holds the *full* OI level map for that symbol (contracts with OI==0
are dropped to keep it sparse).  ΔOI for any day D is then simply
``OI(D) − OI(previous recorded day < D)`` — fully reproducible, auditable, and
immune to a single bad build.  The file is gzipped (≈1 MB for several days,
vs 29 MB raw) and is a build-time artifact; the browser reads the small
derived ``oi_daily.json`` instead.

Backfill: :func:`backfill_from_git` rebuilds history from oihist.json revisions
still present in the repository's git history (the old format kept a current
and one previous OI generation, which is enough to seed real past days).
"""
import gzip
import json
import os
import subprocess
from datetime import datetime

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, "data")
ARCHIVE = os.path.join(DATA, "oi_history.json.gz")
DAILY = os.path.join(DATA, "oi_daily.json")

MAX_DATES = 120          # keep at most this many recent dates per symbol


def empty():
    return {"schema": 3, "asof": "", "source": "", "dates": [], "symbols": {}}


def load_archive(path=ARCHIVE):
    try:
        with gzip.open(path, "rt", encoding="utf-8") as f:
            a = json.load(f)
        a.setdefault("symbols", {})
        a.setdefault("dates", [])
        return a
    except Exception:                                          # noqa: BLE001
        return empty()


def save_archive(a, path=ARCHIVE):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    a["dates"] = sorted({d for rec in a["symbols"].values() for d in rec})
    tmp = path + ".tmp"
    with gzip.open(tmp, "wt", encoding="utf-8", compresslevel=9) as f:
        json.dump(a, f, ensure_ascii=False, separators=(",", ":"))
    os.replace(tmp, path)


def _ck(exp, strike, cp):
    return f"{exp}|{strike}|{cp}"


def record_snapshot(a, market, code, d, oi_map):
    """Idempotently store a symbol's OI levels for data date ``d``.

    ``oi_map`` maps ``exp|strike|C|P`` -> OI level.  Zero-OI contracts are
    dropped (sparse).  Re-recording the same date replaces it.  Old dates are
    trimmed beyond :data:`MAX_DATES`.
    """
    if not d or not oi_map:
        return False
    key = f"{market}_{code}"
    rec = a["symbols"].setdefault(key, {})
    sparse = {k: int(v) for k, v in oi_map.items() if v}
    changed = rec.get(d) != sparse
    rec[d] = sparse
    a["asof"] = max(a.get("asof", ""), d)
    if len(rec) > MAX_DATES:
        for old in sorted(rec)[:-MAX_DATES]:
            del rec[old]
    return changed


def levels_on(a, market, code, d):
    """Return (oi_map, matched_date) for ``d`` or the latest date <= ``d``."""
    rec = a["symbols"].get(f"{market}_{code}") or {}
    if d in rec:
        return rec[d], d
    prior = [x for x in rec if x <= d]
    if not prior:
        return {}, None
    pd = max(prior)
    return rec[pd], pd


def prev_levels(a, market, code, d):
    """Return (oi_map, date) for the latest date strictly before ``d``."""
    rec = a["symbols"].get(f"{market}_{code}") or {}
    prior = [x for x in rec if x < d]
    if not prior:
        return {}, None
    pd = max(prior)
    return rec[pd], pd


def derive_doi(today_oi, prev_oi, asof=None):
    """ΔOI per contract = today's level − previous recorded level.
    Includes non-expired contracts that closed out to OI=0 today."""
    out = {}
    for k in set(today_oi) | set(prev_oi):
        v = int(today_oi.get(k, 0))
        pv = int(prev_oi.get(k, 0))
        if v == 0 and pv > 0 and asof:
            exp = k.split("|", 1)[0]
            if exp <= asof:
                continue  # expired contract naturally dropped to 0
        d = v - pv
        if d:
            out[k] = d
    return out


def daily_changes(a, date=None):
    """Aggregate Call/Put ΔOI per symbol for a given date (default: asof).

    Returns ``{symbol_key: {"c_add","p_add","c_del","p_del","c_net","p_net",
    "top":[[key,doi],...]}}``.  Uses the archive's own previous recorded day, so
    the numbers match exactly what the build pipeline displayed.
    """
    d = date or a.get("asof")
    out = {}
    for key, rec in a["symbols"].items():
        if d not in rec:
            continue
        cur = rec[d]
        prior = [x for x in rec if x < d]
        baseline = not prior                 # earliest archived day: no prior OI
        prev = rec[max(prior)] if prior else {}
        doi = derive_doi(cur, prev, asof=d)
        c_add = p_add = c_del = p_del = 0
        top = []
        for k, v in doi.items():
            if k.endswith("|C"):
                if v > 0:
                    c_add += v
                else:
                    c_del += -v
            else:
                if v > 0:
                    p_add += v
                else:
                    p_del += -v
            top.append([k, v])
        top.sort(key=lambda x: -abs(x[1]))
        out[key] = {"baseline": baseline,
                    "c_add": c_add, "p_add": p_add, "c_del": c_del, "p_del": p_del,
                    "c_net": c_add - c_del, "p_net": p_add - p_del,
                    "top": [] if baseline else top[:6]}
    return out


def write_daily(a):
    """Write the small browser-facing oi_daily.json derived from the archive."""
    payload = {
        "asof": a.get("asof"),
        "source": a.get("source", ""),
        "dates": a.get("dates", []),
        "by_symbol": {},
    }
    for rec_date in a.get("dates", []):
        for key, ch in daily_changes(a, rec_date).items():
            payload["by_symbol"].setdefault(key, {})[rec_date] = ch
    tmp = DAILY + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, separators=(",", ":"))
    os.replace(tmp, DAILY)
    return payload


def backfill_from_git(repo=None):
    """Rebuild the archive from oihist.json revisions in git history.

    The legacy format stored a current OI snapshot and (for US) one previous
    generation.  Walking every revision that touched oihist.json lets us
    recover the real per-date OI levels that were published on each day.
    """
    # ROOT is <repo>/option; git paths are relative to the repository root.
    git_root = repo or os.path.dirname(ROOT)
    oihist_path = os.path.join(ROOT, "data", "oihist.json")
    commits = subprocess.check_output(
        ["git", "log", "--format=%H", "--", "option/data/oihist.json"],
        cwd=git_root).decode().split()
    staged = {}                      # (KEY, date) -> oi map
    for c in reversed(commits):      # oldest -> newest
        try:
            raw = subprocess.check_output(
                ["git", "show", f"{c}:option/data/oihist.json"],
                cwd=git_root, stderr=subprocess.DEVNULL)
            doc = json.loads(raw)
        except Exception:            # noqa: BLE001
            continue
        for mkt in ("us", "hk"):
            for sym, r in (doc.get(mkt) or {}).items():
                d = r.get("d")
                if not d:
                    continue
                oi = r.get("oi") or {}
                key = f"{mkt.upper()}_{sym}"
                # prefer the richer of {current snapshot} vs {prev_oi generation}
                candidates = [oi, r.get("prev_oi") or {}]
                for gen in candidates:
                    if gen and len(gen) > len(staged.get((key, d), {})):
                        staged[(key, d)] = gen
    # current working-tree state
    try:
        doc = json.load(open(oihist_path, encoding="utf-8"))
        for mkt in ("us", "hk"):
            for sym, r in (doc.get(mkt) or {}).items():
                d = r.get("d")
                if not d:
                    continue
                key = f"{mkt.upper()}_{sym}"
                for gen in (r.get("oi") or {}, r.get("prev_oi") or {}):
                    if gen and len(gen) > len(staged.get((key, d), {})):
                        staged[(key, d)] = gen
    except Exception:                # noqa: BLE001
        pass

    a = empty()
    a["source"] = ("Nasdaq option-chain API (US, OI levels diffed between sessions) / "
                   "HKEX daily derivatives reports (HK, change in OI authoritative)")
    for (key, d), oi in sorted(staged.items()):
        market, code = key.split("_", 1)
        record_snapshot(a, market, code, d, oi)
    save_archive(a)
    write_daily(a)
    return a


if __name__ == "__main__":
    import sys
    cmd = sys.argv[1] if len(sys.argv) > 1 else "status"
    if cmd == "backfill":
        a = backfill_from_git()
        print("backfilled dates:", a["dates"])
        print("symbols:", len(a["symbols"]))
    elif cmd == "status":
        a = load_archive()
        print("asof:", a.get("asof"), "dates:", len(a.get("dates", [])), "symbols:", len(a["symbols"]))
        print("dates:", a.get("dates"))
    elif cmd == "daily":
        a = load_archive()
        p = write_daily(a)
        print("wrote oi_daily.json for", len(p["by_symbol"]), "symbols")
