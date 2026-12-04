#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""A 股分片抓取：每个进程负责一段股票区间，结果写入独立分片文件。
用法: python3 fetch_a_shard.py <shard_id> <n_shard> [days]"""
import os, sys, json, datetime as dt

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_data as B

SHARD = int(sys.argv[1])
NSHARD = int(sys.argv[2])
DAYS = int(sys.argv[3]) if len(sys.argv) > 3 else 150
OUT = os.path.join(B.DATA, "ashard_%d.jsonl" % SHARD)

uni = json.load(open(B.UNIV, encoding="utf-8"))
lst = uni["A"]["all"]
mine = [x["c"] for i, x in enumerate(lst) if i % NSHARD == SHARD]

today = dt.date.today()
frm = today - dt.timedelta(days=DAYS)
n = 0
with open(OUT, "w", encoding="utf-8") as f:
    for c in mine:
        try:
            for e in B.fetch_cn([c], B.iso(frm), B.iso(today)):
                f.write(json.dumps(e, ensure_ascii=False, separators=(",", ":")) + "\n")
                n += 1
        except Exception:
            pass
        f.flush()
print("[ashard %d] %d 只, %d 条 -> %s" % (SHARD, len(mine), n, OUT), flush=True)
