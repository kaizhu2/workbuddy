#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""增量抓取港交所权益披露（DI），只跑「重点列表」里的港股。

设计要点：
  * 只抓重点股票池（watchlist.HK），不做全市场——DI 不支持空条件全市场检索，
    逐只查 3000 只要几小时，重点池（港股通剔除 ETF 且日均成交额≥1000万港币）
    约 580 只，用 8 并发约十几分钟即可完成。
  * 窗口只取最近 N 天（默认 10），命中过的事件（id 已在缓存里）直接跳过，
    连明细页都不再请求，因此重复运行成本很低。
  * cache/di_seen.json 记录已抓过的 fid，避免二次拉取明细。
  * 产物写 data/hk_di.jsonl，由 merge_shard 并进主库。
"""
import os, sys, json, time, datetime as dt
from concurrent.futures import ThreadPoolExecutor, as_completed

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_data as B
import fetch_hk_di as D

CACHE = os.path.join(B.DATA, "cache")
os.makedirs(CACHE, exist_ok=True)
SEEN = os.path.join(CACHE, "di_seen.json")
OUT = os.path.join(B.DATA, "hk_di.jsonl")


def load_seen():
    if os.path.exists(SEEN):
        try:
            return json.load(open(SEEN, encoding="utf-8"))
        except Exception:
            pass
    return {}


def save_seen(s):
    json.dump(s, open(SEEN, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))


def codes_from_universe():
    """抓自定义重点池：优先 data/watchlist.json（页面编辑后同步），
    其次 universe.HK.top（默认市值前 50）。DI 每只约 2-4 秒，并发抓取。"""
    w = B.load_watchlist()
    if w:
        return list(w["HK"])
    u = json.load(open(B.UNIV, encoding="utf-8"))
    return list(u["HK"].get("top") or [])


def main(days=10, limit=None, verbose=True, workers=8):
    codes = codes_from_universe()
    if limit:
        codes = codes[:limit]
    today = dt.date.today()
    frm = today - dt.timedelta(days=days)
    seen = load_seen()
    di = D.DI(verbose=verbose)
    t0 = time.time()
    got, done = [], 0

    def work(c):
        try:
            return c, di.list_forms(c, frm, today)
        except Exception:
            return c, []

    # DI 站点单请求 2-4 秒，并发抓取；workers 默认 8（可用第 3 个命令行参数覆盖）
    print("[HK-DI] 并发 workers=%d，股票 %d 只" % (workers, len(codes)), flush=True)
    with ThreadPoolExecutor(max_workers=workers) as ex:
        futs = [ex.submit(work, c) for c in codes]
        for fu in as_completed(futs):
            c, rows = fu.result()
            done += 1
            fresh = [r for r in rows if r["fid"] not in seen]
            for e in D.to_events(fresh, di, want_detail=True):
                got.append(e)
                seen[e["id"]] = 1
            for r in rows:
                seen.setdefault(r["fid"], 1)
            if verbose and (done % 10 == 0 or done == len(codes)):
                print("  [%d/%d] 累计 %d 条，%.0fs" % (done, len(codes), len(got), time.time() - t0), flush=True)

    # 统一落盘（并发写文件会串行化）
    with open(OUT, "w", encoding="utf-8") as f:
        for e in got:
            f.write(json.dumps(e, ensure_ascii=False, separators=(",", ":")) + "\n")
    save_seen(seen)
    # 把 sid 映射存盘：pack 会把 code→[sid,corpn,名称] 打进 events.js，
    # 前端实时抓 DI 时就能跳过 POST 检索入口直接走 GET 列表页。
    try:
        sid_out = {c: list(v) for c, v in di.sid.items() if v}
        json.dump(sid_out, open(os.path.join(B.DATA, "cache", "di_sid.json"), "w", encoding="utf-8"),
                  ensure_ascii=False, separators=(",", ":"))
    except Exception as _e:
        print("[HK-DI] sid 映射保存失败:", _e)
    print("[HK-DI] 窗口 %s → %s  股票 %d 只  新增 %d 条 → %s"
          % (frm, today, len(codes), len(got), OUT), flush=True)
    return len(got)


if __name__ == "__main__":
    days = int(sys.argv[1]) if len(sys.argv) > 1 else 10
    lim = int(sys.argv[2]) if len(sys.argv) > 2 else None
    wk = int(sys.argv[3]) if len(sys.argv) > 3 else 8
    main(days=days, limit=lim, workers=wk)
