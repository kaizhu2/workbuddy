#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
WorkBuddy 21D Conclusion Live Paper-Trading Ledger Engine (tools/update_conclusion_ledger.py)

Tracks daily mark-to-market live ledgers for BOTH Long-Only and Long-Short strategies
starting Monday 2026-12-21 across 4 scopes (ALL, A, HK, US), with automatic 4-week
(20-trading-day) rebalancing, exact turnover transaction cost (30bps RT), and short-leg
borrow accrual (150bps/yr).

Output: conclusion/data/ledger.json
"""
import concurrent.futures
import datetime
import json
import math
import os

from tools.data_fetcher import (
    HKT,
    fetch_tencent_quotes_batch,
    fetch_yahoo_kline,
    safe_write_json,
    to_tx_symbol,
    to_yf_symbol,
)

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TRADES_PATH = os.path.join(REPO, "conclusion", "data", "trades.json")
SUMMARY_PATH = os.path.join(REPO, "conclusion", "data", "summary.json")
LEDGER_PATH = os.path.join(REPO, "conclusion", "data", "ledger.json")

INCEPTION_DATE = "2026-12-21"   # Next Monday start date
REBAL_DAYS = 28                 # 4-week calendar rebalance cycle (every 4th Monday)
COST_RT = 0.0030                # 30bps round-trip transaction cost
BORROW_ANNUAL = 0.0150          # 150bps/yr annualized short-leg borrow fee


def next_rebalance_date(from_iso):
    d = datetime.date.fromisoformat(from_iso) + datetime.timedelta(days=REBAL_DAYS)
    return d.isoformat()


def fetch_latest_prices(holdings):
    """Fetch latest live/close prices for all unique holdings across A/HK/US via unified data_fetcher."""
    tx_map = {}
    us_codes = set()
    for h in holdings:
        c, m = h["c"], h["m"]
        if m in ("A", "HK"):
            tx_map[to_tx_symbol(c, m)] = c
        else:
            us_codes.add(c)

    px_map = {}
    if tx_map:
        q = fetch_tencent_quotes_batch(list(tx_map.keys()))
        for tx, info in q.items():
            if info.get("price") and info["price"] > 0:
                px_map[tx_map[tx]] = float(info["price"])

    if us_codes:
        def one_us(sym):
            bars = fetch_yahoo_kline(to_yf_symbol(sym, "US"), rng="5d")
            return sym, (bars[-1]["c"] if bars else None)
        with concurrent.futures.ThreadPoolExecutor(max_workers=16) as ex:
            for sym, px in ex.map(one_us, us_codes):
                if px and px > 0:
                    px_map[sym] = float(px)
    return px_map


def init_market_ledger(mkt_key, tr_mkt, score_map):
    """Initialize a fresh market ledger anchored to INCEPTION_DATE (2026-12-21)."""
    lo_pos = []
    for r in tr_mkt.get("long_only", []):
        px = float(r["px"]) if r.get("px") else None
        lo_pos.append({
            "c": r["c"], "dc": r["dc"], "m": r["m"], "n": r["n"], "s": r["s"],
            "wt": float(r["wt"]), "entry_date": INCEPTION_DATE,
            "entry_px": px, "cur_px": px, "stop_px": r.get("stop_px"),
            "entry_sc": r["sc"], "cur_sc": score_map.get(r["c"], r["sc"]),
            "ret_pct": 0.0, "contrib_pct": 0.0, "bull": (r.get("bull") or [])[:2],
        })

    ls_long = []
    for r in tr_mkt.get("ls_long", []):
        px = float(r["px"]) if r.get("px") else None
        ls_long.append({
            "c": r["c"], "dc": r["dc"], "m": r["m"], "n": r["n"], "s": r["s"],
            "wt": float(r["leg_wt"]), "entry_date": INCEPTION_DATE,
            "entry_px": px, "cur_px": px,
            "entry_sc": r["sc"], "cur_sc": score_map.get(r["c"], r["sc"]),
            "ret_pct": 0.0, "contrib_pct": 0.0, "bull": (r.get("bull") or [])[:1],
        })

    ls_short = []
    for r in tr_mkt.get("ls_short", []):
        px = float(r["px"]) if r.get("px") else None
        ls_short.append({
            "c": r["c"], "dc": r["dc"], "m": r["m"], "n": r["n"], "s": r["s"],
            "wt": float(r["leg_wt"]), "entry_date": INCEPTION_DATE,
            "entry_px": px, "cur_px": px,
            "entry_sc": r["sc"], "cur_sc": score_map.get(r["c"], r["sc"]),
            "ret_pct": 0.0, "contrib_pct": 0.0,
            "short_note": r.get("short_note", ""), "bear": (r.get("bear") or [])[:1],
        })

    return {
        "market": mkt_key,
        "status": "SCHEDULED",
        "inception_date": INCEPTION_DATE,
        "last_rebalance": INCEPTION_DATE,
        "next_rebalance": next_rebalance_date(INCEPTION_DATE),
        "rebalance_count": 1,
        "base_nav_lo": 1.0,
        "base_nav_ls_gross": 1.0,
        "base_nav_ls_net": 1.0,
        "base_nav_long_leg": 1.0,
        "base_nav_short_leg": 1.0,
        "accrued_borrow_pct": 0.0,
        "cum_tx_cost_lo_pct": 0.0,
        "cum_tx_cost_ls_pct": 0.0,
        "positions": {
            "long_only": lo_pos,
            "ls_long": ls_long,
            "ls_short": ls_short,
        },
        "equity_curve": [
            {"d": INCEPTION_DATE, "lo": 1.0, "ls_net": 1.0, "ls_gross": 1.0, "long_leg": 1.0, "short_leg": 1.0}
        ],
        "rebalance_log": [
            {
                "date": INCEPTION_DATE, "type": "建仓 (第1期)",
                "lo_n": len(lo_pos), "ls_l_n": len(ls_long), "ls_s_n": len(ls_short),
                "turnover_lo_pct": 100.0, "turnover_ls_pct": 100.0,
                "note": "按 v4.5 24维模型初始多头与多空推荐建仓（基准净值 1.0000）",
            }
        ],
        "closed_trades": [],
        "metrics": {
            "lo_nav": 1.0, "lo_ret_pct": 0.0, "lo_mdd_pct": 0.0, "lo_win_pct": 0.0,
            "ls_nav": 1.0, "ls_ret_pct": 0.0, "ls_gross_pct": 0.0, "ls_mdd_pct": 0.0,
            "long_leg_pct": 0.0, "short_leg_pct": 0.0, "active_days": 0,
        },
    }


def compute_mdd(nav_list):
    if not nav_list:
        return 0.0
    pk, mdd = nav_list[0], 0.0
    for v in nav_list:
        if v > pk:
            pk = v
        dd = (v - pk) / pk
        if dd < mdd:
            mdd = dd
    return round(mdd * 100.0, 2)


def mark_to_market(ml, today_iso, px_map, score_map, tr_mkt):
    """Mark positions to market for today_iso >= INCEPTION_DATE and rebalance every 4 weeks."""
    if today_iso < INCEPTION_DATE:
        ml["status"] = "SCHEDULED"
        return ml

    # On exact inception day (first active run), lock entry prices to today's live/close prices
    if ml["status"] == "SCHEDULED":
        ml["status"] = "ACTIVE"
        for leg in ("long_only", "ls_long", "ls_short"):
            for p in ml["positions"][leg]:
                if p["c"] in px_map:
                    p["entry_px"] = px_map[p["c"]]
                    p["cur_px"] = px_map[p["c"]]

    # Compute current leg returns vs entry_px
    lo_ret = 0.0
    lo_wins = 0
    for p in ml["positions"]["long_only"]:
        p["cur_sc"] = score_map.get(p["c"], p.get("cur_sc"))
        if p["c"] in px_map:
            p["cur_px"] = round(px_map[p["c"]], 3)
        if p.get("entry_px") and p.get("cur_px") and p["entry_px"] > 0:
            r = (p["cur_px"] / p["entry_px"] - 1.0) * 100.0
            p["ret_pct"] = round(r, 2)
            p["contrib_pct"] = round(r * p["wt"] / 100.0, 3)
            lo_ret += p["contrib_pct"]
            if r > 0:
                lo_wins += 1

    ls_l_ret = 0.0
    for p in ml["positions"]["ls_long"]:
        p["cur_sc"] = score_map.get(p["c"], p.get("cur_sc"))
        if p["c"] in px_map:
            p["cur_px"] = round(px_map[p["c"]], 3)
        if p.get("entry_px") and p.get("cur_px") and p["entry_px"] > 0:
            r = (p["cur_px"] / p["entry_px"] - 1.0) * 100.0
            p["ret_pct"] = round(r, 2)
            p["contrib_pct"] = round(r * p["wt"] / 100.0, 3)
            ls_l_ret += p["contrib_pct"]

    ls_s_ret = 0.0
    for p in ml["positions"]["ls_short"]:
        p["cur_sc"] = score_map.get(p["c"], p.get("cur_sc"))
        if p["c"] in px_map:
            p["cur_px"] = round(px_map[p["c"]], 3)
        if p.get("entry_px") and p.get("cur_px") and p["entry_px"] > 0:
            # Short leg profit = -(cur / entry - 1)
            r = -(p["cur_px"] / p["entry_px"] - 1.0) * 100.0
            p["ret_pct"] = round(r, 2)
            p["contrib_pct"] = round(r * p["wt"] / 100.0, 3)
            ls_s_ret += p["contrib_pct"]

    days_since_rebal = max(0, (datetime.date.fromisoformat(today_iso) - datetime.date.fromisoformat(ml["last_rebalance"])).days)
    borrow_period_pct = BORROW_ANNUAL * (days_since_rebal / 365.0) * 100.0

    nav_lo = round(ml["base_nav_lo"] * (1.0 + lo_ret / 100.0), 4)
    nav_long_leg = round(ml["base_nav_long_leg"] * (1.0 + ls_l_ret / 100.0), 4)
    nav_short_leg = round(ml["base_nav_short_leg"] * (1.0 + ls_s_ret / 100.0), 4)
    nav_ls_gross = round(ml["base_nav_ls_gross"] * (1.0 + (ls_l_ret + ls_s_ret) / 100.0), 4)
    nav_ls_net = round(ml["base_nav_ls_net"] * (1.0 + (ls_l_ret + ls_s_ret - borrow_period_pct) / 100.0), 4)

    # Upsert today's point into equity_curve
    ec = ml["equity_curve"]
    pt = {"d": today_iso, "lo": nav_lo, "ls_net": nav_ls_net, "ls_gross": nav_ls_gross, "long_leg": nav_long_leg, "short_leg": nav_short_leg}
    if ec and ec[-1]["d"] == today_iso:
        ec[-1] = pt
    else:
        ec.append(pt)

    # Check if 4-week rebalance is due (today_iso >= next_rebalance)
    if today_iso >= ml["next_rebalance"] and tr_mkt:
        old_lo = {p["c"]: p for p in ml["positions"]["long_only"]}
        old_lsl = {p["c"]: p for p in ml["positions"]["ls_long"]}
        old_lss = {p["c"]: p for p in ml["positions"]["ls_short"]}

        new_lo_codes = set(r["c"] for r in tr_mkt.get("long_only", []))
        new_lsl_codes = set(r["c"] for r in tr_mkt.get("ls_long", []))
        new_lss_codes = set(r["c"] for r in tr_mkt.get("ls_short", []))

        to_lo = len(new_lo_codes - set(old_lo)) / max(len(new_lo_codes), 1)
        to_lsl = len(new_lsl_codes - set(old_lsl)) / max(len(new_lsl_codes), 1)
        to_lss = len(new_lss_codes - set(old_lss)) / max(len(new_lss_codes), 1)

        # Log closed trades
        for c, p in old_lo.items():
            if c not in new_lo_codes:
                ml["closed_trades"].append({"leg": "LO", "c": c, "dc": p["dc"], "n": p["n"], "entry_d": p["entry_date"], "exit_d": today_iso, "entry_px": p["entry_px"], "exit_px": p["cur_px"], "ret_pct": p["ret_pct"]})
        for c, p in old_lss.items():
            if c not in new_lss_codes:
                ml["closed_trades"].append({"leg": "SHORT", "c": c, "dc": p["dc"], "n": p["n"], "entry_d": p["entry_date"], "exit_d": today_iso, "entry_px": p["entry_px"], "exit_px": p["cur_px"], "ret_pct": p["ret_pct"]})
        ml["closed_trades"] = ml["closed_trades"][-120:]

        # Apply exact turnover transaction cost and roll base NAVs
        cost_lo = to_lo * COST_RT
        cost_ls = (to_lsl + to_lss) * COST_RT
        ml["base_nav_lo"] = round(nav_lo * (1.0 - cost_lo), 4)
        ml["base_nav_ls_gross"] = nav_ls_gross
        ml["base_nav_ls_net"] = round(nav_ls_net * (1.0 - cost_ls), 4)
        ml["base_nav_long_leg"] = nav_long_leg
        ml["base_nav_short_leg"] = nav_short_leg
        ml["cum_tx_cost_lo_pct"] = round(ml.get("cum_tx_cost_lo_pct", 0.0) + cost_lo * 100.0, 3)
        ml["cum_tx_cost_ls_pct"] = round(ml.get("cum_tx_cost_ls_pct", 0.0) + cost_ls * 100.0, 3)
        ml["accrued_borrow_pct"] = round(ml.get("accrued_borrow_pct", 0.0) + borrow_period_pct, 3)

        # Rebuild active positions from new trades.json
        fresh = init_market_ledger(ml["market"], tr_mkt, score_map)
        for leg in ("long_only", "ls_long", "ls_short"):
            for p in fresh["positions"][leg]:
                p["entry_date"] = today_iso
                if p["c"] in px_map:
                    p["entry_px"] = round(px_map[p["c"]], 3)
                    p["cur_px"] = round(px_map[p["c"]], 3)
        ml["positions"] = fresh["positions"]
        ml["rebalance_count"] += 1
        ml["last_rebalance"] = today_iso
        ml["next_rebalance"] = next_rebalance_date(today_iso)
        ml["rebalance_log"].insert(0, {
            "date": today_iso, "type": f"定期调仓 (第{ml['rebalance_count']}期)",
            "lo_n": len(ml["positions"]["long_only"]),
            "ls_l_n": len(ml["positions"]["ls_long"]),
            "ls_s_n": len(ml["positions"]["ls_short"]),
            "turnover_lo_pct": round(to_lo * 100.0, 1),
            "turnover_ls_pct": round(0.5 * (to_lsl + to_lss) * 100.0, 1),
            "note": f"4周自动调仓 · LO扣费 {cost_lo*100:.2f}% / LS扣费 {cost_ls*100:.2f}%",
        })

    # Recompute summary metrics
    lo_navs = [x["lo"] for x in ec]
    ls_navs = [x["ls_net"] for x in ec]
    ml["metrics"] = {
        "lo_nav": lo_navs[-1],
        "lo_ret_pct": round((lo_navs[-1] - 1.0) * 100.0, 2),
        "lo_mdd_pct": compute_mdd(lo_navs),
        "lo_win_pct": round(lo_wins / max(len(ml["positions"]["long_only"]), 1) * 100.0, 1),
        "ls_nav": ls_navs[-1],
        "ls_ret_pct": round((ls_navs[-1] - 1.0) * 100.0, 2),
        "ls_gross_pct": round((ec[-1]["ls_gross"] - 1.0) * 100.0, 2),
        "ls_mdd_pct": compute_mdd(ls_navs),
        "long_leg_pct": round((ec[-1]["long_leg"] - 1.0) * 100.0, 2),
        "short_leg_pct": round((ec[-1]["short_leg"] - 1.0) * 100.0, 2),
        "active_days": max(0, (datetime.date.fromisoformat(today_iso) - datetime.date.fromisoformat(INCEPTION_DATE)).days),
    }
    return ml


def main():
    now_hkt = datetime.datetime.now(HKT)
    today_iso = now_hkt.strftime("%Y-%m-%d")
    trades = json.load(open(TRADES_PATH, encoding="utf-8"))
    summ = json.load(open(SUMMARY_PATH, encoding="utf-8"))
    score_map = {r["c"]: r["sc"] for r in summ.get("stocks", [])}

    if os.path.exists(LEDGER_PATH):
        ledger = json.load(open(LEDGER_PATH, encoding="utf-8"))
    else:
        ledger = {
            "schema_version": "1.0.0",
            "inception_date": INCEPTION_DATE,
            "rebalance_cycle": "4周（每4周周一自动调仓）",
            "cost_model": "双边30bps × 实际换手 + 空头腿年化150bps融券费",
            "markets": {},
        }

    # Ensure all 4 market ledgers exist; before INCEPTION_DATE (SCHEDULED), always re-sync to latest trades.json ranking!
    for mk in ("ALL", "A", "HK", "US"):
        if mk not in ledger["markets"] or today_iso < INCEPTION_DATE or ledger["markets"][mk].get("status") == "SCHEDULED":
            ledger["markets"][mk] = init_market_ledger(mk, trades["markets"][mk], score_map)

    # Fetch live prices only when today >= INCEPTION_DATE
    px_map = {}
    if today_iso >= INCEPTION_DATE:
        all_h = []
        for mk in ("ALL", "A", "HK", "US"):
            for leg in ("long_only", "ls_long", "ls_short"):
                all_h.extend(ledger["markets"][mk]["positions"][leg])
        px_map = fetch_latest_prices(all_h)
        print(f"[Ledger] Fetched live prices for {len(px_map)} unique holdings on {today_iso}")

    for mk in ("ALL", "A", "HK", "US"):
        ledger["markets"][mk] = mark_to_market(ledger["markets"][mk], today_iso, px_map, score_map, trades["markets"][mk])

    ledger["generated_at"] = now_hkt.strftime("%Y-%m-%d %H:%M")
    ledger["asof"] = today_iso
    safe_write_json(LEDGER_PATH, ledger)
    print(f"[Ledger] Saved {LEDGER_PATH} ({os.path.getsize(LEDGER_PATH)/1024:.1f} KB, status={ledger['markets']['ALL']['status']}, inception={INCEPTION_DATE})")


if __name__ == "__main__":
    main()
