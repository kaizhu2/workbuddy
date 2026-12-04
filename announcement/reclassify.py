#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""对已有 feed 重新套用分类/重要性规则（不重新抓取）。
改了 CAT_RULES / classify 之后跑一次即可，秒级完成。
用法: python3 reclassify.py [--feed-only]
"""
import os, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_data as B


def main():
    ev = B.load_feed()
    n = changed = 0
    for e in ev.values():
        n += 1
        cats, imp = B.classify(e.get("t") or "", e.get("src") or "")
        if e.get("cat") != cats or e.get("imp") != imp:
            e["cat"] = cats
            e["imp"] = imp
            changed += 1
    print("重分类: %d 条，%d 条被更新" % (n, changed))
    B.save_feed(ev)
    print("已写回", B.FEED)


if __name__ == "__main__":
    main()
