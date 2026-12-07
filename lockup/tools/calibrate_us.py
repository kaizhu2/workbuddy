#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""用 SEC 招股书核定 US_MANUAL 中标记为「待公告校准 / 推算」的条目

背景: US_MANUAL 早期条目的人工 lock-up 期限多为按 SEC 标准 180 天推算,
      备注中标注了「待公告校准」。现在有了 SEC EDGAR 官方招股书(424B4),
      可以把这些条目升级为「按招股书原文核定」。

做法:
  1. 对 US_MANUAL 中标注为估算的 ticker, 定位其 424B4 招股书
  2. 解析 lock-up 条款 (期限/锁定股数/发行价/招股书日)
  3. 用招股书数据替换原推算条目; 招股书无明确条款则保留原值
  4. 产出 tools/cache/us_calibrated.json, 由 update_stock_data.py 合并进 us.json

只做「升级」不做「改写」: 招股书未载明的字段一律保留人工校准值。
"""
import os, re, json, sys, datetime as dt

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import us_ipo

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "cache", "us_calibrated.json")

# 备注中含这些关键词的条目, 视为「推算待校准」, 可被招股书数据升级
EST_MARKERS = ("待公告校准", "推算", "估算")


def _is_estimated(notes):
    return any(mk in notes for mk in EST_MARKERS)


def find_prospectus(ticker, listing_day):
    """定位某 ticker 的 424B4 招股书 (按上市日附近的提交窗口)"""
    y = int(listing_day[:4])
    # 上市前 6 个月 ~ 上市后 3 个月 是 424B4 的常见提交窗口
    d0 = dt.date.fromisoformat(listing_day) - dt.timedelta(days=200)
    d1 = dt.date.fromisoformat(listing_day) + dt.timedelta(days=100)
    cands = us_ipo.sec_424b4_ipos(d0.isoformat(), d1.isoformat())
    hits = [c for c in cands if c["ticker"] == ticker]
    if not hits:
        return None
    # 取与上市日最接近的一份
    hits.sort(key=lambda c: abs((dt.date.fromisoformat(c["date"])
                                  - dt.date.fromisoformat(listing_day)).days))
    return hits[0]


def calibrate_one(ticker, listing_day, verbose=True):
    """返回该 ticker 的招股书核定数据 (无法取得时返回 None)"""
    cand = find_prospectus(ticker, listing_day)
    if not cand:
        if verbose:
            print(f"  {ticker:6s} 未找到 424B4")
        return None
    pros = us_ipo.parse_prospectus(cand)
    if pros.get("error"):
        if verbose:
            print(f"  {ticker:6s} 招股书不可用: {pros['error']}")
        return None
    if not pros.get("lock_days"):
        if verbose:
            print(f"  {ticker:6s} 招股书未载明 lock-up 期限, 保留人工值")
        return None
    out = {
        "ticker": ticker,
        "doc_date": pros.get("doc_date"),
        "listing_day": listing_day,
        "price": pros.get("price"),
        "lock_days": pros.get("lock_days"),
        "lock_shares": pros.get("lock_shares"),
        "lock_pct": pros.get("lock_pct"),
        "tranche_shares": pros.get("tranche_shares") or {},
        "shares_out": pros.get("shares_out"),
        "source_acc": cand.get("acc"),
        "source_date": cand.get("date"),
    }
    if verbose:
        print(f"  {ticker:6s} 招股书日={out['doc_date']} 期限={out['lock_days']} "
              f"锁定股数(万股)={out['lock_shares']} 发行价={out['price']}")
    return out


def main():
    import build_stock_detail as bsd
    targets = []
    for code, name, ld, evs in bsd.US_MANUAL:
        notes = " ".join(e[6] for e in evs)
        if _is_estimated(notes):
            targets.append((code, name, ld, evs))
    print(f"[美股校准] 待校准条目 {len(targets)} 只: {[t[0] for t in targets]}")

    old = {}
    if os.path.exists(OUT):
        try:
            old = json.load(open(OUT, encoding="utf-8"))
        except Exception:
            old = {}

    res = dict(old)
    for code, name, ld, evs in targets:
        try:
            r = calibrate_one(code, ld)
        except Exception as e:
            print(f"  {code:6s} 失败: {repr(e)[:100]}")
            r = None
        if r:
            res[code] = r
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(res, f, ensure_ascii=False, indent=1)
    print(f"[美股校准] 已校准 {len(res)} 只 -> {OUT}")


if __name__ == "__main__":
    main()
