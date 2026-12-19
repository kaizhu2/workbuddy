#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Backfill & maintain 3-year PIT historical data for:
  1. HK CCASS (`CCASS/data/ccass_3y.json`):
     Stitched from Webb-site / webb-database.com/ccass/cconchist.asp (2023-11..present)
     for all 591 HK stocks in shared/universe.json.
     Strict PIT T+2 lag (strictly < dt).
  2. HK Stock Options (`option/data/hk_opt_hist.json`):
     Official HKEX daily derivatives archive (dqeYYMMDD.zip) covering full available
     HKEX retention (2025-10-02..present) with append-only preservation for multi-year accumulation.
     Extracts per-stock Call/Put Volume, Call/Put OI, Total OI, Official IV,
     and marginal weekly changes (ΔCall OI, ΔPut OI, PCR, Vol surge, IV change).
"""
import concurrent.futures
import csv
import datetime
import io
import json
import math
import os
import re
import sys
import time
import zipfile

import numpy as np

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, REPO)

from tools.data_fetcher import HEADERS, HKT, http_get, safe_write_json

START_ISO = "2023-12-22"
END_ISO = "2026-12-18"


def clamp(v, lo=5.0, hi=95.0):
    return max(lo, min(hi, float(v)))


def build_weekly_calendar(start_iso=START_ISO, end_iso=END_ISO):
    d0 = datetime.date.fromisoformat(start_iso)
    d1 = datetime.date.fromisoformat(end_iso)
    while d0.weekday() != 4:
        d0 += datetime.timedelta(days=1)
    out = []
    cur = d0
    while cur <= d1:
        out.append(cur.isoformat())
        cur += datetime.timedelta(days=7)
    if out and out[-1] < end_iso:
        out.append(end_iso)
    return out


def _num(s):
    try:
        return float(str(s or "0").replace(",", "").strip() or 0.0)
    except Exception:
        return 0.0


# ===================== 1. HK CCASS 3-YEAR HISTORY (webb-database.com/ccass/cconchist.asp) =====================
def fetch_ccass_one(code5):
    url = f"https://webb-database.com/ccass/cconchist.asp?sc={code5}"
    r = http_get(url, timeout=18, retries=3)
    if not r:
        return code5, []
    html = r.text
    pts = []
    for m in re.finditer(
        r"(20\d{2}-\d{2}-\d{2})</a></td>\s*"
        r"<td[^>]*>([\d.]+)</td>\s*"
        r"<td[^>]*>([\d.]+)</td>\s*"
        r"<td[^>]*>([\d.]+)</td>\s*"
        r"<td[^>]*>([\d.]+)</td>",
        html,
        re.I,
    ):
        dt = m.group(1)
        if dt < "2023-11-01":
            break
        pts.append((dt, float(m.group(2)), float(m.group(3)), float(m.group(5))))
    pts.sort(key=lambda x: x[0])
    return code5, pts


def build_ccass_3y(hk_codes, week_dates):
    print(f"[CCASS 3Y] Fetching 3-year daily CCASS concentration & stake history for {len(hk_codes)} HK stocks from webb-database.com...")
    raw_ccass = {}
    with concurrent.futures.ThreadPoolExecutor(max_workers=12) as ex:
        for i, (code5, pts) in enumerate(ex.map(fetch_ccass_one, hk_codes), 1):
            if pts:
                raw_ccass[code5] = pts
            if i % 100 == 0 or i == len(hk_codes):
                print(f"  CCASS progress: {i}/{len(hk_codes)} (ok={len(raw_ccass)})", flush=True)

    n_w = len(week_dates)
    weekly_scores = {}
    weekly_top5 = {}
    weekly_stake = {}

    for code5, pts in raw_ccass.items():
        dts = [p[0] for p in pts]
        t5s = [p[1] for p in pts]
        t10s = [p[2] for p in pts]
        stks = [p[3] for p in pts]
        sc_arr = [None] * n_w
        t5_arr = [None] * n_w
        st_arr = [None] * n_w

        for wi, dt in enumerate(week_dates):
            # Strict PIT T+2 lag: use strictly < dt (or <= dt - 2d)
            cut = (datetime.date.fromisoformat(dt) - datetime.timedelta(days=2)).isoformat()
            lo, hi, idx = 0, len(dts) - 1, -1
            while lo <= hi:
                m = (lo + hi) // 2
                if dts[m] <= cut:
                    idx = m; lo = m + 1
                else:
                    hi = m - 1
            if idx >= 20:
                d_t5_20 = t5s[idx] - t5s[idx - 20]
                d_t10_20 = t10s[idx] - t10s[idx - 20]
                d_stk_20 = stks[idx] - stks[idx - 20]
                # Institutional CCASS signal:
                #   1) Rising Top-5 / Top-10 concentration = strong-hands accumulation (+)
                #   2) Sudden large deposit into CCASS (d_stk_20 > +1.5pp) = placement/sell prep warning (-)
                dep_pen = max(0.0, d_stk_20 - 1.0) * 6.0
                wd_bon = max(0.0, -d_stk_20 - 0.5) * 4.0
                sc = 50.0 + np.clip(d_t5_20, -4.0, 4.0) * 6.0 + np.clip(d_t10_20, -4.0, 4.0) * 4.0 + wd_bon - dep_pen
                sc_arr[wi] = round(clamp(sc), 1)
                t5_arr[wi] = round(t5s[idx], 2)
                st_arr[wi] = round(stks[idx], 2)

        if any(v is not None for v in sc_arr):
            weekly_scores[code5] = sc_arr
            weekly_top5[code5] = t5_arr
            weekly_stake[code5] = st_arr

    # v2 5-Pillar C8_5P Composite: Chip Stability (26W) + Anti-Deposit Z-Score (12W) + 20D Flow + Anti-Cornered Top5
    flow_scores = weekly_scores
    cids_cc = sorted(flow_scores.keys())
    raw_c = {
        "orig": {c: flow_scores[c] for c in cids_cc},
        "neg_t5": {c: [-weekly_top5[c][wi] if weekly_top5[c][wi] is not None else None for wi in range(n_w)] for c in cids_cc},
        "stab_t5_26w": {c: [None] * n_w for c in cids_cc},
        "stab_stk_26w": {c: [None] * n_w for c in cids_cc},
        "nz_stk_12w": {c: [None] * n_w for c in cids_cc},
    }
    for c in cids_cc:
        t5, st = weekly_top5[c], weekly_stake[c]
        for wi in range(12, n_w):
            v2 = [st[j] for j in range(wi - 12, wi + 1) if st[j] is not None]
            if len(v2) >= 6:
                sd = float(np.std(v2))
                if sd > 0.05:
                    raw_c["nz_stk_12w"][c][wi] = -(v2[-1] - float(np.mean(v2))) / sd
        for wi in range(26, n_w):
            v1 = [t5[j] for j in range(wi - 26, wi + 1) if t5[j] is not None]
            v2 = [st[j] for j in range(wi - 26, wi + 1) if st[j] is not None]
            if len(v1) >= 13: raw_c["stab_t5_26w"][c][wi] = -float(np.std(v1))
            if len(v2) >= 13: raw_c["stab_stk_26w"][c][wi] = -float(np.std(v2))

    def _rank_z(vdict):
        items = [(k, v) for k, v in vdict.items() if v is not None and not math.isnan(v)]
        n = len(items)
        if n < 5:
            return {}
        items.sort(key=lambda x: x[1])
        ranks = np.linspace(0.5 / n, 1.0 - 0.5 / n, n)
        # Approximate normal quantiles via inverse erf / scipy fallback
        try:
            from scipy.stats import norm
            zs = norm.ppf(ranks)
        except Exception:
            zs = (ranks - 0.5) * 3.464
        return {items[i][0]: float(zs[i]) for i in range(n)}

    z_cc = {k: {c: [None] * n_w for c in cids_cc} for k in raw_c}
    for wi in range(n_w):
        for k in raw_c:
            zm = _rank_z({c: raw_c[k][c][wi] for c in cids_cc if raw_c[k][c][wi] is not None})
            for c, zv in zm.items():
                z_cc[k][c][wi] = zv

    W_C8 = {"stab_t5_26w": 0.25, "stab_stk_26w": 0.15, "nz_stk_12w": 0.25, "orig": 0.20, "neg_t5": 0.15}
    weekly_scores_v2 = {c: [None] * n_w for c in cids_cc}
    for wi in range(n_w):
        comb = {}
        for c in cids_cc:
            num = sum(wt * z_cc[k][c][wi] for k, wt in W_C8.items() if z_cc[k][c][wi] is not None)
            den = sum(wt for k, wt in W_C8.items() if z_cc[k][c][wi] is not None)
            if den >= 0.40:
                comb[c] = num / den
        for c, zv in _rank_z(comb).items():
            weekly_scores_v2[c][wi] = round(clamp(50.0 + zv * 15.0, 5.0, 95.0), 1)
        for c in cids_cc:
            if weekly_scores_v2[c][wi] is None and flow_scores[c][wi] is not None:
                weekly_scores_v2[c][wi] = round(flow_scores[c][wi], 1)

    out = {
        "schema_version": "ccass-3y-pit-v2",
        "generated_at": datetime.datetime.now(HKT).strftime("%Y-%m-%d %H:%M"),
        "source": "Webb-site / webb-database.com/ccass/cconchist.asp (strict PIT T+2)",
        "formula": "5-Pillar C8_5P: 25% stab_t5_26w + 15% stab_stk_26w + 25% nz_stk_12w + 20% flow_20d + 15% neg_top5_lvl (strict PIT T+2)",
        "asof": week_dates[-1],
        "counts": {"requested": len(hk_codes), "fetched": len(raw_ccass), "scored": len(weekly_scores_v2)},
        "dates": week_dates,
        "scores": weekly_scores_v2,
        "flow_scores": flow_scores,
        "top5": weekly_top5,
        "stake": weekly_stake,
    }
    out_path = os.path.join(REPO, "CCASS/data/ccass_3y.json")
    safe_write_json(out_path, out, min_items=3)
    print(f"[CCASS 3Y] Saved {out_path} ({os.path.getsize(out_path)/1024:.1f} KB, {len(weekly_scores)}/{len(hk_codes)} HK stocks)")
    return out


# ===================== 2. HKEX OFFICIAL STOCK OPTIONS ARCHIVE (dqeYYMMDD.zip) =====================
def fetch_hkex_dqe_day(date_iso):
    """Fetch HKEX dqeYYMMDD.zip summary block for date_iso (falls back up to 3 days earlier for HK holidays)."""
    base_dt = datetime.date.fromisoformat(date_iso)
    for back in range(0, 4):
        d = base_dt - datetime.timedelta(days=back)
        if d.weekday() >= 5:
            continue
        ymd = d.strftime("%y%m%d")
        url = f"https://www.hkex.com.hk/eng/stat/dmstat/dayrpt/dqe{ymd}.zip"
        r = http_get(url, timeout=12, retries=2)
        if not r:
            continue
        try:
            z = zipfile.ZipFile(io.BytesIO(r.content))
            txt = z.read(z.namelist()[0]).decode("latin-1", "ignore")
            summary = {}
            for ln in txt.splitlines():
                s = ln.strip()
                if not s.startswith('"') and re.match(r"^[A-Z0-9]{2,5},", s):
                    p = next(csv.reader([s]))
                    if len(p) >= 10 and p[0] and re.match(r"^[A-Z0-9]{2,5}$", p[0]):
                        sehk_raw = re.sub(r"[^0-9]", "", p[2]) if len(p) > 2 else ""
                        if not sehk_raw:
                            continue
                        code5 = sehk_raw.zfill(5)
                        summary[code5] = {
                            "vol": int(_num(p[3])),
                            "cvol": int(_num(p[4])),
                            "pvol": int(_num(p[5])),
                            "oi": int(_num(p[6])),
                            "coi": int(_num(p[7])),
                            "poi": int(_num(p[8])),
                            "iv": round(_num(p[9]) / 100.0, 4),
                        }
            if summary:
                return date_iso, d.isoformat(), summary
        except Exception:
            continue
    return date_iso, None, {}


def build_hk_option_hist(week_dates):
    out_path = os.path.join(REPO, "option/data/hk_opt_hist.json")
    # Preserve any previously archived snapshots (append-only so history grows monotonically to 3+ years!)
    existing_snaps = {}
    if os.path.exists(out_path):
        try:
            old = json.load(open(out_path, encoding="utf-8"))
            existing_snaps = old.get("snapshots") or {}
        except Exception:
            existing_snaps = {}

    # HKEX public dayrpt/ retains ~2025-10-02 onward; probe all weeks >= 2025-09-26 not already cached
    to_fetch = [dt for dt in week_dates if dt >= "2025-09-26" and dt not in existing_snaps]
    print(f"[HK Option] Fetching {len(to_fetch)} weekly HKEX dqeYYMMDD.zip cross-sections (cached={len(existing_snaps)})...")
    with concurrent.futures.ThreadPoolExecutor(max_workers=10) as ex:
        for req_dt, act_dt, summ in ex.map(fetch_hkex_dqe_day, to_fetch):
            if summ:
                existing_snaps[req_dt] = {"trade_date": act_dt, "stocks": summ}

    avail_dates = sorted(existing_snaps.keys())
    print(f"[HK Option] Total official HKEX weekly cross-sections: {len(avail_dates)} ({avail_dates[0] if avail_dates else '-'} .. {avail_dates[-1] if avail_dates else '-'})")

    # Compute strictly PIT weekly HK option cross-section + marginal change scores aligned to week_dates
    n_w = len(week_dates)
    all_codes = set()
    for snap in existing_snaps.values():
        all_codes.update((snap.get("stocks") or {}).keys())

    scores = {}
    for c5 in sorted(all_codes):
        arr = [None] * n_w
        vol_hist = []
        iv_hist = []
        prev_coi, prev_poi = None, None
        for wi, dt in enumerate(week_dates):
            snap = existing_snaps.get(dt)
            if not snap or c5 not in (snap.get("stocks") or {}):
                continue
            cur = snap["stocks"][c5]
            cvol, pvol, vol = cur["cvol"], cur["pvol"], cur["vol"]
            coi, poi, oi = cur["coi"], cur["poi"], cur["oi"]
            iv = cur["iv"]
            if oi <= 0 and vol <= 0:
                continue

            # 1) Cross-section Call/Put OI & Volume Sentiment (bullish = higher Call share)
            cp_oi_bal = (coi - poi) / max(coi + poi, 1)  # in [-1, 1]
            cp_vol_bal = (cvol - pvol) / max(cvol + pvol, 1) if (cvol + pvol) >= 10 else 0.0

            # 2) Marginal Weekly Change in Call vs Put OI (net bullish institutional build)
            marg_oi = 0.0
            if prev_coi is not None and prev_poi is not None and (prev_coi + prev_poi) > 0:
                d_coi = (coi - prev_coi) / max(prev_coi + prev_poi, 50)
                d_poi = (poi - prev_poi) / max(prev_coi + prev_poi, 50)
                marg_oi = float(np.clip(d_coi - d_poi, -0.4, 0.4))

            # 3) Relative Option Volume Surge signed by Call/Put balance
            vol_med = float(np.median(vol_hist[-12:])) if len(vol_hist) >= 4 else max(vol, 1)
            vol_surge = min(3.0, vol / max(vol_med, 1.0)) - 1.0
            signed_surge = cp_vol_bal * max(0.0, vol_surge)

            # 4) IV Compression/Expansion (declining IV relative to own rolling median = lower fear)
            iv_sig = 0.0
            if iv > 0.05 and len(iv_hist) >= 4:
                iv_med = float(np.median(iv_hist[-12:]))
                iv_sig = float(np.clip((iv_med - iv) / max(iv_med, 0.15), -0.4, 0.4))

            sc = 50.0 + cp_oi_bal * 20.0 + cp_vol_bal * 14.0 + marg_oi * 45.0 + signed_surge * 12.0 + iv_sig * 15.0
            arr[wi] = round(clamp(sc), 1)

            vol_hist.append(vol)
            if iv > 0.05:
                iv_hist.append(iv)
            prev_coi, prev_poi = coi, poi

        if any(v is not None for v in arr):
            scores[c5] = arr

    out = {
        "schema_version": "hk-option-hist-pit-v1",
        "generated_at": datetime.datetime.now(HKT).strftime("%Y-%m-%d %H:%M"),
        "source": "HKEX Official Daily Stock Options Report (dqeYYMMDD.zip, strict PIT)",
        "asof": avail_dates[-1] if avail_dates else "",
        "coverage_range": [avail_dates[0], avail_dates[-1]] if avail_dates else [],
        "n_weeks_available": len(avail_dates),
        "n_symbols": len(scores),
        "dates": week_dates,
        "scores": scores,
        "snapshots": existing_snaps,
    }
    safe_write_json(out_path, out, min_items=3)
    print(f"[HK Option] Saved {out_path} ({os.path.getsize(out_path)/1024:.1f} KB, {len(scores)} HK option stocks, {len(avail_dates)} weeks)")
    return out


def main():
    uni = json.load(open(os.path.join(REPO, "shared/universe.json"), encoding="utf-8"))
    hk_codes = [x["code"] for x in uni["hk"]]
    week_dates = build_weekly_calendar(START_ISO, END_ISO)
    build_ccass_3y(hk_codes, week_dates)
    build_hk_option_hist(week_dates)


if __name__ == "__main__":
    main()
