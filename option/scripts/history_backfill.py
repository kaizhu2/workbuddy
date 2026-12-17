"""
Backfill data/history/days/*.json from the git history of data/anomalies.json.

For every commit that touched option/data/anomalies.json we read that commit's
anomalies.json and universe.json, key them by the HK trade date and archive the
session (radar records + Call/Put OI TOP10 leaderboards).  Newest commit wins for a given
date; dates that already have a day file are left alone unless --force is given
(a running build always owns the latest session).

Usage:
    python3 scripts/history_backfill.py            # fill missing dates only
    python3 scripts/history_backfill.py --force    # rebuild every date from git
    python3 scripts/history_backfill.py --dry-run  # show what would be written
"""
import json
import os
import subprocess
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import history as H  # noqa: E402

ROOT = H.ROOT


def git(*args):
    return subprocess.check_output(["git", "-C", ROOT] + list(args),
                                   stderr=subprocess.DEVNULL, text=True)


def main():
    force = "--force" in sys.argv
    dry = "--dry-run" in sys.argv
    revs = git("log", "--format=%H", "--", "data/anomalies.json").split()
    if not revs:
        print("no git history for option/data/anomalies.json")
        return 1

    seen, written, skipped = set(), [], []
    for rev in revs:                      # newest first → newest commit per date wins
        try:
            anom = json.loads(git("show", rev + ":option/data/anomalies.json"))
            uni = json.loads(git("show", rev + ":option/data/universe.json"))
        except Exception as e:                                        # noqa: BLE001
            print("skip", rev[:8], "unreadable:", e)
            continue
        date = anom.get("asof_hk") or anom.get("asof_us")
        if not date or date in seen:
            continue
        seen.add(date)
        exists = os.path.exists(H.day_path(date))
        if exists and not force:
            skipped.append(date)
            continue
        n_oi = sum(len(v) for g in H.oi_top(uni.get("items") or []).values()
                   for v in g.values())
        if dry:
            written.append((date, rev[:8], len(anom.get("items") or []), n_oi, "would write"))
            continue
        ts = git("show", "-s", "--format=%cI", rev).strip()
        rec = H.write_day(date, anom, uni, saved_at=ts)
        written.append((date, rev[:8], rec["n_anom"], rec["n_oi"], "written"))

    if not dry:
        idx = H.build_index()
        total = len(idx["dates"])
    else:
        total = len(seen)

    for date, rev, na, no, tag in sorted(written):
        print(f"  {date}  {rev}  anomalies={na:<3} oi_top={no:<3} {tag}")
    print(f"days archived: {total} (new/updated {len(written)}, kept {len(skipped)})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
