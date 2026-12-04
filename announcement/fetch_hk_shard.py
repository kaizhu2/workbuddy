#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""港股分片抓取：每个进程负责一段股票区间，结果写入独立分片文件。
用法: python3 fetch_hk_shard.py <shard_id> <n_shard> [days]"""
import os, sys, json, time, datetime as dt

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_data as B

SHARD = int(sys.argv[1])
NSHARD = int(sys.argv[2])
DAYS = int(sys.argv[3]) if len(sys.argv) > 3 else 120
OUT = os.path.join(B.DATA, "shard_%d.jsonl" % SHARD)

uni = json.load(open(B.UNIV, encoding="utf-8"))
sid, _ = B.hk_stock_map()
lst = uni["HK"]["all"]
mine = [x["c"] for i, x in enumerate(lst) if i % NSHARD == SHARD]

today = dt.date.today()
frm = today - dt.timedelta(days=DAYS)
n = 0
with open(OUT, "w", encoding="utf-8") as f:
    for c in mine:
        s = sid.get(c)
        if not s:
            continue
        try:
            for e in B.fetch_hk_stock(c, s, B.iso(frm), B.iso(today)):
                f.write(json.dumps(e, ensure_ascii=False, separators=(",", ":")) + "\n")
                n += 1
        except Exception:
            pass
        f.flush()
print("[shard %d] %d 只, %d 条 -> %s" % (SHARD, len(mine), n, OUT), flush=True)
