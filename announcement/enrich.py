#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""给 feed 里的公告补「核心内容摘要」（字段 sm）。

只处理值得摘要的条目（重要 + 有数字可抽的类别），并且：
  * 近 N 天优先（默认 14 天，重点列表就看这一周）
  * 下载过的原文记在 cache/sum_<日期>.json，重复运行不再请求
  * 抽不到数字的不写 sm，前端就只显示标题，不编造

用法:
  python3 enrich.py --days 14 --limit 300         # 日常增量
  python3 enrich.py --all --limit 5000            # 回填历史
"""
import os, sys, json, time, gzip, argparse, datetime as dt
from concurrent.futures import ThreadPoolExecutor, as_completed

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_data as B
import summary as S

CACHE = os.path.join(B.DATA, "cache")
os.makedirs(CACHE, exist_ok=True)
WORKERS = 6


def cache_path(day):
    return os.path.join(CACHE, "sum_%s.json" % day)


def load_cache(day):
    p = cache_path(day)
    if os.path.exists(p):
        try:
            return json.load(open(p, encoding="utf-8"))
        except Exception:
            pass
    return {}


def save_cache(day, c):
    tmp = cache_path(day) + ".tmp"
    json.dump(c, open(tmp, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    os.replace(tmp, cache_path(day))


def enrich(days=14, limit=400, all_hist=False, verbose=True):
    ev = B.load_feed()
    today = dt.date.today()
    cutoff = (today - dt.timedelta(days=days)).isoformat()
    cand = []
    for e in ev.values():
        if not S.need_summary(e):
            continue
        if not e.get("u"):
            continue
        if not all_hist and (e.get("dt") or "")[:10] < cutoff:
            continue
        # 已有摘要且不是新抓的，跳过
        if e.get("sm"):
            continue
        cand.append(e)
    cand.sort(key=lambda x: (x.get("dt") or ""), reverse=True)
    # 按市场配额分配名额：否则只按时间排序会把名额全给日期靠前的那一批，
    # 港股回购（量大、日期密集）会整片拿不到摘要。
    if limit and len(cand) > limit:
        per = {"HK": int(limit * 0.45), "A": int(limit * 0.45), "US": limit}
        picked, left = [], limit
        for mk in ("A", "HK", "US"):
            pool = [e for e in cand if e["mk"] == mk]
            take = min(per[mk], len(pool))
            picked += pool[:take]
            left -= take
        for e in cand:
            if len(picked) >= limit:
                break
            if e not in picked:
                picked.append(e)
        # 保持时间倒序
        picked.sort(key=lambda x: (x.get("dt") or ""), reverse=True)
        cand = picked[:limit]
    if verbose:
        print("[摘要] 候选 %d 条（窗口 %s）" % (len(cand), "全历史" if all_hist else days), flush=True)
    if not cand:
        return 0

    day = today.isoformat()
    cache = {}
    for back in range(7, 0, -1):
        cache.update(load_cache((today - dt.timedelta(days=back)).isoformat()))
    today_cache = load_cache(day)
    cache.update(today_cache)
    done, n_sm = 0, 0
    t0 = time.time()

    def work(e):
        key = e["id"]
        if key in cache:
            return key, cache[key]
        try:
            txt = S.get_text(e)
            sm = S.build_summary(e, txt)
        except Exception:
            sm = ""
        return key, sm

    with ThreadPoolExecutor(max_workers=WORKERS) as ex:
        futs = {ex.submit(work, e): e for e in cand}
        for fu in as_completed(futs):
            e = futs[fu]
            try:
                key, sm = fu.result()
            except Exception:
                continue
            cache[key] = sm or ""
            today_cache[key] = sm or ""
            done += 1
            if sm:
                e["sm"] = sm
                n_sm += 1
            if verbose and done % 50 == 0:
                print("  %d/%d  已生成 %d 条  用时 %.0fs" % (done, len(cand), n_sm, time.time() - t0), flush=True)
            if done % 100 == 0:
                save_cache(day, today_cache)

    save_cache(day, today_cache)
    old = B.load_feed()
    for e in cand:
        if e.get("sm"):
            old[e["id"]]["sm"] = e["sm"]
    B.save_feed(old)
    print("[摘要] 完成 %d 条，生成摘要 %d 条（%.0fs）" % (done, n_sm, time.time() - t0), flush=True)
    return n_sm


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--days", type=int, default=14)
    ap.add_argument("--limit", type=int, default=400)
    ap.add_argument("--all", action="store_true")
    a = ap.parse_args()
    enrich(days=a.days, limit=a.limit, all_hist=a.all)
