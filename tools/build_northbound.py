#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Fetch & build 3-year Northbound (沪深股通 / 外资持股) PIT dataset -> hkconnect/data/northbound.json:
  1. 3Y quarterly HKSCC (香港中央结算有限公司) shareholdings for all 392 A-shares via Eastmoney RPT_F10_EH_FREEHOLDERS.
  2. Latest full-market Northbound cross-section (2026-09-30, 3,953 stocks) via RPT_MUTUAL_HOLDSTOCKNORTH_STA.
  3. 3Y daily SH/SZ Northbound market turnover history via RPT_MUTUAL_DEAL_HISTORY.
  4. Recent daily Northbound Top-10 active stocks via RPT_MUTUAL_TOP10DEAL.
"""
import concurrent.futures
import datetime
import json
import math
import os
import sys
import urllib.parse
import urllib.request
from collections import defaultdict

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, REPO)
from tools.data_fetcher import UA, safe_write_json

HKT = datetime.timezone(datetime.timedelta(hours=8))


def em_get(report_name, columns, flt=None, page=1, page_size=500, sort_col=None, sort_type=-1, timeout=20):
    params = {
        "reportName": report_name,
        "columns": columns,
        "pageNumber": page,
        "pageSize": page_size,
    }
    if flt:
        params["filter"] = flt
    if sort_col:
        params["sortColumns"] = sort_col
        params["sortTypes"] = sort_type
    u = "https://datacenter-web.eastmoney.com/api/data/v1/get?" + urllib.parse.urlencode(params)
    req = urllib.request.Request(u, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        j = json.loads(r.read().decode("utf-8", errors="ignore"))
    return (j.get("result") or {}).get("data") or [], (j.get("result") or {}).get("pages") or 1


def fetch_stock_hkscc_3y(code):
    flt = f'(SECURITY_CODE="{code}")(HOLDER_NAME="香港中央结算有限公司")'
    for attempt in range(3):
        try:
            rows, _ = em_get(
                "RPT_F10_EH_FREEHOLDERS",
                "SECURITY_CODE,END_DATE,HOLD_NUM,FREE_HOLDNUM_RATIO,HOLD_NUM_CHANGE,CHANGE_RATIO",
                flt=flt,
                page_size=24,
                sort_col="END_DATE",
                sort_type=-1,
                timeout=15,
            )
            # Keep standard quarter-ends (03-31, 06-30, 09-30, 12-31) >= 2022-09-30
            qmap = {}
            for r in rows:
                ed = str(r.get("END_DATE") or "")[:10]
                if len(ed) != 10 or ed < "2022-09-30":
                    continue
                if ed[5:] not in ("03-31", "06-30", "09-30", "12-31"):
                    continue
                sh = r.get("HOLD_NUM")
                rt = r.get("FREE_HOLDNUM_RATIO")
                chg = r.get("CHANGE_RATIO")
                if sh is not None and rt is not None:
                    qmap[ed] = [round(float(sh), 0), round(float(rt), 4), round(float(chg), 2) if isinstance(chg, (int, float)) else None]
            return code, sorted([[d] + v for d, v in qmap.items()])
        except Exception:
            if attempt == 2:
                return code, []
    return code, []



def build_nb_strategy_and_backtest(a_meta, hist_q, top10_counts):
    """Compute strict-PIT NB11_combo_hybrid weekly scores, 4W non-overlapping OOS backtest, and latest picks."""
    import numpy as np
    from scipy.stats import norm as scipy_norm, spearmanr

    cache_p = os.path.join(REPO, "conclusion", "data", "_a_ohlcv_cache.json")
    if not os.path.exists(cache_p):
        return {}
    ac = json.load(open(cache_p, encoding="utf-8"))

    # Weekly Friday calendar (2023-12-22 .. today)
    d = datetime.date(2023, 12, 22)
    end = datetime.datetime.now(HKT).date()
    while d.weekday() != 4:
        d += datetime.timedelta(days=1)
    week_dates = []
    while d <= end:
        week_dates.append(d.isoformat())
        d += datetime.timedelta(days=7)
    n_w = len(week_dates)
    a_cids = list(a_meta.keys())

    # Weekly close
    w_px = {}
    for c in a_cids:
        seq = ac.get(c) or []
        dts = [r[0] for r in seq]
        pxs = [float(r[2]) for r in seq]
        arr = [None] * n_w
        for wi, dt in enumerate(week_dates):
            lo, hi, idx = 0, len(dts) - 1, -1
            while lo <= hi:
                m = (lo + hi) // 2
                if dts[m] <= dt: idx = m; lo = m + 1
                else: hi = m - 1
            if idx >= 0 and pxs[idx] > 0: arr[wi] = pxs[idx]
        w_px[c] = arr

    def rnz(vd):
        valid = [(k, float(v)) for k, v in vd.items() if v is not None and not math.isnan(float(v))]
        n = len(valid)
        if n < 5: return {}
        arr = np.array([v for _, v in valid], dtype=float)
        if np.std(arr) < 1e-9: return {}
        order = np.argsort(arr)
        ranks = np.empty(n)
        i = 0
        while i < n:
            j = i
            while j + 1 < n and arr[order[j + 1]] == arr[order[i]]: j += 1
            for k in range(i, j + 1): ranks[order[k]] = 0.5 * (i + j) + 1.0
            i = j + 1
        z = np.clip(scipy_norm.ppf(np.clip((ranks - 0.5) / n, 0.005, 0.995)), -2.5, 2.5)
        z = (z - z.mean()) / max(float(z.std()), 1e-6)
        return {valid[i][0]: float(z[i]) for i in range(n)}

    r_qoq = {c: [None] * n_w for c in a_cids}
    r_low = {c: [None] * n_w for c in a_cids}
    r_t10 = {c: [None] * n_w for c in a_cids}
    for c in a_cids:
        qseq = sorted([((datetime.date.fromisoformat(r[0]) + datetime.timedelta(days=15)).isoformat(), float(r[1]), float(r[2])) for r in (hist_q.get(c) or [])])
        t10 = sorted(top10_counts.get(c) or [])
        for wi, dt in enumerate(week_dates):
            qi = -1
            for j, (ed, _, _) in enumerate(qseq):
                if ed <= dt: qi = j
            if qi >= 0:
                r_low[c][wi] = -qseq[qi][2]
                if qi >= 1 and qseq[qi - 1][1] > 0:
                    r_qoq[c][wi] = float(np.clip((qseq[qi][1] - qseq[qi - 1][1]) / qseq[qi - 1][1], -0.7, 1.5))
            cut60 = (datetime.date.fromisoformat(dt) - datetime.timedelta(days=60)).isoformat()
            evs = [x for x in t10 if cut60 <= x[0] < dt]
            if evs:
                r_t10[c][wi] = float(len(evs) * np.mean([x[2] for x in evs]))

    scores = {c: [None] * n_w for c in a_cids}
    for wi in range(n_w):
        zq = rnz({c: r_qoq[c][wi] for c in a_cids if r_qoq[c][wi] is not None})
        zl = rnz({c: r_low[c][wi] for c in a_cids if r_low[c][wi] is not None})
        zt = rnz({c: r_t10[c][wi] for c in a_cids if r_t10[c][wi] is not None})
        rc = {}
        for c in a_cids:
            num, den = 0.0, 0.0
            if c in zq: num += 0.50 * zq[c]; den += 0.50
            if c in zl: num += 0.30 * zl[c]; den += 0.30
            if c in zt: num += 0.20 * zt[c]; den += 0.20
            if den > 0: rc[c] = num / den
        for c, zv in rnz(rc).items():
            scores[c][wi] = round(max(5.0, min(95.0, 50.0 + zv * 15.0)), 1)

    # 4W non-overlapping OOS backtest (w79..n_w-5, 30bps RT)
    OOS_START, OOS_END, HOR = 79, n_w - 5, 4
    COST_RT = 0.0030
    dts_bt, nav_lo, nav_ls, nav_bm, ics, r_lo, r_ls = [], [1.0], [1.0], [1.0], [], [], []
    for wi in range(OOS_START, OOS_END + 1, HOR):
        pairs = []
        for c in a_cids:
            sc = scores[c][wi]
            p0, p1 = w_px[c][wi], w_px[c][wi + HOR]
            if sc is not None and p0 and p1 and p0 > 0:
                ret = p1 / p0 - 1.0
                if -0.75 <= ret <= 2.5: pairs.append((sc, ret))
        if len(pairs) < 25: continue
        rho, _ = spearmanr([p[0] for p in pairs], [p[1] for p in pairs])
        if rho is not None and not math.isnan(float(rho)): ics.append(float(rho))
        pairs.sort(key=lambda x: x[0])
        qsz = max(5, len(pairs) // 5)
        q1 = float(np.mean([p[1] for p in pairs[:qsz]]))
        q5 = float(np.mean([p[1] for p in pairs[-qsz:]]))
        bm = float(np.mean([p[1] for p in pairs]))
        lo_r, ls_r = q5 - COST_RT * 0.5, (q5 - q1) - COST_RT
        dts_bt.append(week_dates[wi])
        nav_lo.append(round(nav_lo[-1] * (1.0 + lo_r), 4))
        nav_ls.append(round(nav_ls[-1] * (1.0 + ls_r), 4))
        nav_bm.append(round(nav_bm[-1] * (1.0 + bm), 4))
        r_lo.append(lo_r); r_ls.append(ls_r)

    def mtr(rl, nv):
        if not rl: return {"ann": 0.0, "sharpe": 0.0, "mdd": 0.0, "win": 0.0}
        ann = ((nv[-1] / nv[0]) ** (13.0 / len(rl)) - 1.0) * 100.0
        sh = (float(np.mean(rl)) / max(float(np.std(rl)), 1e-6)) * math.sqrt(13.0)
        pk, mdd = nv[0], 0.0
        for v in nv:
            pk = max(pk, v); mdd = min(mdd, (v - pk) / pk)
        return {"ann": round(ann, 2), "sharpe": round(sh, 2), "mdd": round(mdd * 100.0, 2), "win": round(sum(1 for x in rl if x > 0) / len(rl) * 100.0, 1)}

    # Latest picks (Top 10 Long & Bottom 5 Avoid)
    last_wi = n_w - 1
    ranked = sorted([(scores[c][last_wi], c) for c in a_cids if scores[c][last_wi] is not None], key=lambda x: -x[0])
    def pack_pick(sc, c):
        seq = hist_q.get(c) or []
        rt = seq[-1][2] if seq else 0.0
        qoq = round((seq[-1][1] - seq[-2][1]) / seq[-2][1] * 100.0, 1) if len(seq) >= 2 and seq[-2][1] > 0 else None
        t10_n = len([x for x in (top10_counts.get(c) or []) if x[0] >= "2026-09-18"])
        return {"c": c, "dc": a_meta[c]["dc"], "n": a_meta[c]["n"], "s": a_meta[c]["s"], "sc": sc, "rt": round(rt, 2), "qoq": qoq, "t10": t10_n}

    return {
        "formula": "NB11 混合模型 = 50% 外资季度增持增速(正向, Q+15d) + 30% 低外资拥挤度(反向) + 20% 近60日十大活跃正动量(T+1)",
        "sb_upgrade_note": "南向资金(HK)同步升级为 SB5_rev_rel20 = -(r[t]-r[t-20])/max(r[t-20],1%) 相对增速拥挤反向，单维 OOS LS 从 -18.8% (Sh -1.88) 跃升至 +16.2% (Sh +1.42)。",
        "asof": week_dates[-1],
        "oos_range": [week_dates[OOS_START], week_dates[OOS_END]],
        "ic_mean": round(float(np.mean(ics)), 4) if ics else 0.0,
        "icir": round(float(np.mean(ics)) / max(float(np.std(ics)), 0.02), 2) if len(ics) > 2 else 0.0,
        "lo": mtr(r_lo, nav_lo),
        "ls": mtr(r_ls, nav_ls),
        "curve": {"dates": dts_bt, "long": nav_lo[1:], "ls": nav_ls[1:], "bench": nav_bm[1:]},
        "picks_long": [pack_pick(sc, c) for sc, c in ranked[:10]],
        "picks_avoid": [pack_pick(sc, c) for sc, c in ranked[-5:][::-1]],
        "dates": week_dates,
        "scores": {c: scores[c] for c in a_cids if any(v is not None for v in scores[c])},
    }

def main():
    uni = json.load(open(os.path.join(REPO, "shared", "universe.json"), encoding="utf-8"))
    fraud_sec = json.load(open(os.path.join(REPO, "fraud", "stock_sector.json"), encoding="utf-8"))
    a_list = uni.get("a") or []
    a_codes = {x["raw_code"] for x in a_list}
    a_meta = {}
    for x in a_list:
        c = x["raw_code"]
        fo = fraud_sec.get(f"A:{c}") or {}
        a_meta[c] = {"c": c, "dc": x["code"], "n": x["name"], "s": fo.get("zh") or "综合", "idx": x.get("indices") or []}

    # 1. Fetch 3Y quarterly HKSCC holdings for all 392 A-shares
    print(f"[Northbound] Fetching 3Y quarterly HKSCC holdings for {len(a_list)} A-shares...")
    hist_q = {}
    with concurrent.futures.ThreadPoolExecutor(max_workers=20) as ex:
        for code, seq in ex.map(fetch_stock_hkscc_3y, [x["raw_code"] for x in a_list]):
            if seq:
                hist_q[code] = seq
    print(f"[Northbound] F10 HKSCC quarterly history loaded for {len(hist_q)}/{len(a_list)} A-shares")

    # 2. Fetch latest full-market Northbound snapshot (2026-09-30, all 3,953 stocks, paginated 500/page)
    print("[Northbound] Fetching latest full-market quarterly snapshot (RPT_MUTUAL_HOLDSTOCKNORTH_STA)...")
    snap_all = {}
    latest_q_dt = ""
    rows1, pages = em_get(
        "RPT_MUTUAL_HOLDSTOCKNORTH_STA",
        "SECURITY_CODE,SECURITY_NAME,TRADE_DATE,HOLD_SHARES,HOLD_MARKET_CAP,FREE_SHARES_RATIO,TOTAL_SHARES_RATIO,CLOSE_PRICE,CHANGE_RATE",
        page=1,
        page_size=500,
        sort_col="HOLD_MARKET_CAP",
        sort_type=-1,
    )
    all_snap_rows = list(rows1)
    for pg in range(2, min(pages + 1, 10)):
        r_pg, _ = em_get(
            "RPT_MUTUAL_HOLDSTOCKNORTH_STA",
            "SECURITY_CODE,SECURITY_NAME,TRADE_DATE,HOLD_SHARES,HOLD_MARKET_CAP,FREE_SHARES_RATIO,TOTAL_SHARES_RATIO,CLOSE_PRICE,CHANGE_RATE",
            page=pg,
            page_size=500,
            sort_col="HOLD_MARKET_CAP",
            sort_type=-1,
        )
        all_snap_rows.extend(r_pg)

    for r in all_snap_rows:
        c = str(r.get("SECURITY_CODE") or "").zfill(6)
        dt = str(r.get("TRADE_DATE") or "")[:10]
        if dt > latest_q_dt:
            latest_q_dt = dt
        if c not in a_codes:
            continue
        sh = float(r.get("HOLD_SHARES") or 0.0)
        mv = float(r.get("HOLD_MARKET_CAP") or 0.0)
        rt = float(r.get("FREE_SHARES_RATIO") or 0.0)
        px = float(r.get("CLOSE_PRICE") or 0.0)
        snap_all[c] = {"dt": dt, "sh": sh, "mv_yi": round(mv / 1e8, 2), "rt": round(rt, 3), "px": round(px, 2)}
        # Merge latest quarter into hist_q if missing
        cur_seq = hist_q.get(c) or []
        if not cur_seq or cur_seq[-1][0] < dt:
            prev_sh = cur_seq[-1][1] if cur_seq and cur_seq[-1][1] > 0 else None
            chg = round((sh - prev_sh) / prev_sh * 100.0, 2) if prev_sh else None
            cur_seq.append([dt, round(sh, 0), round(rt, 4), chg])
            hist_q[c] = cur_seq
    print(f"[Northbound] Latest snapshot ({latest_q_dt}) matched {len(snap_all)}/{len(a_list)} universe A-shares (total hist_q={len(hist_q)})")

    # 3. Fetch 3Y daily market-level SH + SZ Northbound turnover (RPT_MUTUAL_DEAL_HISTORY)
    print("[Northbound] Fetching 3Y daily market-level Northbound turnover...")
    mkt_daily = defaultdict(lambda: [0.0, 0.0])  # dt -> [sh_amt_yi, sz_amt_yi]
    for mtype, idx in (("001", 0), ("003", 1)):
        for pg in (1, 2):
            rows_d, _ = em_get(
                "RPT_MUTUAL_DEAL_HISTORY",
                "TRADE_DATE,DEAL_AMT,BUY_AMT,SELL_AMT,NET_DEAL_AMT",
                flt=f'(MUTUAL_TYPE="{mtype}")',
                page=pg,
                page_size=450,
                sort_col="TRADE_DATE",
                sort_type=-1,
            )
            for r in rows_d:
                dt = str(r.get("TRADE_DATE") or "")[:10]
                if dt < "2023-12-01":
                    continue
                amt = float(r.get("DEAL_AMT") or 0.0) / 100.0  # 百万 -> 亿元
                mkt_daily[dt][idx] = round(amt, 2)
    market_series = [[d, round(v[0], 2), round(v[1], 2), round(v[0] + v[1], 2)] for d, v in sorted(mkt_daily.items())]
    print(f"[Northbound] Market daily turnover: {len(market_series)} trading days ({market_series[0][0] if market_series else ''}..{market_series[-1][0] if market_series else ''})")

    # 4. Fetch recent 3Y daily Top-10 active Northbound stocks (last ~120 trading days for live UI + 1800 rows for 3Y signal)
    print("[Northbound] Fetching daily Top-10 active Northbound stocks...")
    top10_recent = []
    top10_counts = defaultdict(list)  # code -> list of (dt, deal_amt_yi, chg_pct)
    for pg in range(1, 16):
        rows_t, _ = em_get(
            "RPT_MUTUAL_TOP10DEAL",
            "TRADE_DATE,MUTUAL_TYPE,SECURITY_CODE,SECURITY_NAME,CLOSE_PRICE,CHANGE_RATE,DEAL_AMT",
            flt='(MUTUAL_TYPE in ("001","003"))',
            page=pg,
            page_size=500,
            sort_col="TRADE_DATE",
            sort_type=-1,
        )
        if not rows_t:
            break
        for r in rows_t:
            dt = str(r.get("TRADE_DATE") or "")[:10]
            if dt < "2023-12-01":
                continue
            c = str(r.get("SECURITY_CODE") or "").zfill(6)
            amt_yi = round(float(r.get("DEAL_AMT") or 0.0) / 1e8, 2)
            chg = round(float(r.get("CHANGE_RATE") or 0.0), 2)
            if c in a_codes:
                top10_counts[c].append([dt, amt_yi, chg])
            if pg == 1 and len(top10_recent) < 60:
                top10_recent.append({
                    "dt": dt, "m": "沪股通" if r.get("MUTUAL_TYPE") == "001" else "深股通",
                    "c": c, "n": r.get("SECURITY_NAME") or "", "px": round(float(r.get("CLOSE_PRICE") or 0.0), 2),
                    "chg": chg, "amt_yi": amt_yi,
                })
    print(f"[Northbound] Top-10 active history: {len(top10_counts)} universe A-shares appeared")

    # Build sector aggregation & stock summary table for north.html UI
    sec_agg = defaultdict(lambda: {"mv_yi": 0.0, "n": 0, "inc": 0, "dec": 0, "ratios": []})
    stock_rows = []
    for c, meta in a_meta.items():
        seq = hist_q.get(c) or []
        sn = snap_all.get(c) or {}
        if not seq and not sn:
            continue
        cur_rt = sn.get("rt") if sn else (seq[-1][2] if seq else 0.0)
        cur_sh = sn.get("sh") if sn else (seq[-1][1] if seq else 0.0)
        mv_yi = sn.get("mv_yi") or 0.0
        qoq_sh_pct, qoq_rt_chg, streak = None, None, 0
        if len(seq) >= 2:
            p_sh, c_sh = seq[-2][1], seq[-1][1]
            if p_sh > 0:
                qoq_sh_pct = round((c_sh - p_sh) / p_sh * 100.0, 2)
            qoq_rt_chg = round(seq[-1][2] - seq[-2][2], 3)
            # Consecutive quarters of increase/decrease
            for j in range(len(seq) - 1, 0, -1):
                d_sh = seq[j][1] - seq[j - 1][1]
                if j == len(seq) - 1:
                    sgn = 1 if d_sh > 0 else (-1 if d_sh < 0 else 0)
                if sgn == 0 or (d_sh * sgn <= 0):
                    break
                streak += sgn
        t10_60 = [x for x in top10_counts.get(c, []) if x[0] >= "2026-09-18"]
        s_name = meta["s"]
        sec_agg[s_name]["mv_yi"] += mv_yi
        sec_agg[s_name]["n"] += 1
        sec_agg[s_name]["ratios"].append(cur_rt)
        if qoq_sh_pct is not None:
            if qoq_sh_pct > 0: sec_agg[s_name]["inc"] += 1
            elif qoq_sh_pct < 0: sec_agg[s_name]["dec"] += 1
        stock_rows.append({
            "c": c, "dc": meta["dc"], "n": meta["n"], "s": s_name,
            "rt": round(cur_rt, 3), "mv_yi": round(mv_yi, 2), "sh_w": round(cur_sh / 1e4, 1),
            "qoq_pct": qoq_sh_pct, "qoq_rt": qoq_rt_chg, "streak": streak,
            "t10_60": len(t10_60), "q_n": len(seq),
        })

    stock_rows.sort(key=lambda r: -r["mv_yi"])
    sectors_out = [
        {
            "s": k, "mv_yi": round(v["mv_yi"], 1), "n": v["n"],
            "avg_rt": round(sum(v["ratios"]) / len(v["ratios"]), 2) if v["ratios"] else 0.0,
            "inc": v["inc"], "dec": v["dec"],
        }
        for k, v in sorted(sec_agg.items(), key=lambda kv: -kv[1]["mv_yi"])
    ]

    nb_strat = build_nb_strategy_and_backtest(a_meta, hist_q, top10_counts)
    payload = {
        "schema_version": "1.0.0",
        "generated_at": datetime.datetime.now(HKT).strftime("%Y-%m-%d %H:%M"),
        "asof_daily": market_series[-1][0] if market_series else "",
        "asof_quarter": latest_q_dt,
        "disclosure_note": "自 2024-08-19 起沪深港通北向停止日频个股持股披露，改为每季末后第 5 个交易日公布季度个股持股明细 + 每日公布北向成交总额与前十大活跃成交股；3年历史持股由上市公司季报前十大流通股东(香港中央结算有限公司)与最新季末全市场北向明细拼接，严格按季末+15日 PIT 对齐。",
        "counts": {"universe_a": len(a_list), "covered": len(stock_rows), "hist_q": len(hist_q), "daily_bars": len(market_series)},
        "market_daily": market_series,
        "sectors": sectors_out,
        "top10_recent": top10_recent[:20],
        "stocks": stock_rows,
        "hist_q": hist_q,
        "top10_hist": dict(top10_counts),
        "strategy": nb_strat,
    }
    out_p = os.path.join(REPO, "hkconnect", "data", "northbound.json")
    safe_write_json(out_p, payload, min_items=4)
    print(f"[Northbound] Saved {out_p} ({os.path.getsize(out_p)/1024:.1f} KB)")


if __name__ == "__main__":
    main()
