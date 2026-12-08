#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
生成 updates.json —— 首页每张卡片对应子项目的最新数据更新时间。

时间来源（按优先级）：
  1. 数据文件内部的时间字段（generated / generated_at / asof / updated_cn / generatedAt …）
  2. 数据文件最后一次 git 提交时间（内部无时间字段的项目：peband / hkconnect / fraud）

输出：
  updates.json  { "generated": "...", "items": { "<data-id>": "YYYY-MM-DD HH:MM", ... } }
"""
import json
import os
import re
import subprocess

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "updates.json")

# data-id -> [(相对路径, [字段名按优先级]), ...]
# 字段名为空列表表示该文件内部无时间字段，改用 git 提交时间
SPECS = {
    "technical":      [("technical/scores.json",        ["generated", "asof"])],
    "stock":          [("longshort/data.js",            ["generated", "asof"])],
    "option":         [("option/data/meta.json",        ["generated_at"])],
    "crowding":       [("crowding/data.js",             ["generated", "asof"])],
    "peband":         [("peband/theme.js",              [])],
    "etf":            [("ETF/data.js",                  ["generated_at", "date"])],
    "f13":            [("13F/data.js",                  ["generated_at"])],
    "macro":          [("macro/data.json",              ["updated_cn", "updated_utc"])],
    "ccass":          [("CCASS/data.js",                ["generated", "asof"])],
    "announcement":   [("announcement/data/events.js",  ["asof"])],
    "lockup":         [("lockup/data/lockup-data.json", ["generatedAt"])],
    "hkconnect":      [("lockup/hkconnect/tv_all.json", [])],
    "jijinzhongcang": [("jijinzhongcang/data.js",       ["generated_at"])],
    "fraud":          [("fraud/sector.json", [], ), ("fraud/model.json", []), ("fraud/peers.json", [])],
    "compare":        [("compare/fin-data.json",        ["generated"])],
    "rutongfenxi":    [("rutongfenxi/data.js",          ["asof"])],
}

TS_RE = re.compile(r"(20\d{2})-(\d{2})-(\d{2})(?:[T ](\d{2}):?(\d{2}))?")


def norm(value):
    """把时间字符串规范成 (显示值, 可比键)。"""
    m = TS_RE.search(str(value))
    if not m:
        return None
    y, mo, d, h, mi = m.groups()
    if h is not None:
        disp = f"{y}-{mo}-{d} {h}:{mi}"
    else:
        disp = f"{y}-{mo}-{d}"
    # 可比键：补齐到分钟，纯日期按当天 00:00 处理
    key = f"{y}-{mo}-{d} {h or '00'}:{mi or '00'}"
    return (disp, key)


def from_content(path, fields):
    """从文件头部读取内部时间字段。"""
    try:
        with open(path, encoding="utf-8", errors="ignore") as fh:
            txt = fh.read(32768)
    except OSError:
        return None
    for field in fields:
        m = re.search(
            r'["\']?' + re.escape(field) + r'["\']?\s*:\s*["\']([^"\']{8,40})["\']', txt
        )
        if m:
            r = norm(m.group(1))
            if r:
                return r
    return None


def git_time(path):
    """数据文件最后一次提交时间。"""
    try:
        out = subprocess.check_output(
            ["git", "log", "-1", "--format=%cd", "--date=format:%Y-%m-%d %H:%M", "--", path],
            cwd=ROOT, stderr=subprocess.DEVNULL,
        ).decode().strip()
        return norm(out)
    except Exception:
        return None


def main():
    items = {}
    detail = {}
    for did, candidates in SPECS.items():
        content_times, git_times = [], []
        for path, fields in candidates:
            ap = os.path.join(ROOT, path)
            if not os.path.exists(ap):
                continue
            if fields:
                r = from_content(ap, fields)
                if r:
                    content_times.append((r, path, "field"))
            g = git_time(path)
            if g:
                git_times.append((g, path, "git"))
        pool = content_times or git_times
        if pool:
            best = max(pool, key=lambda x: x[0][1])
            items[did] = best[0][0]
            detail[did] = f"{best[0][0]}  <- {best[1]} ({best[2]})"
        else:
            items[did] = ""
            detail[did] = "NO SOURCE"

    # 只写 items，保持内容幂等：数据没变时 workflow 不会产生空提交
    with open(OUT, "w", encoding="utf-8") as fh:
        json.dump({"items": items}, fh, ensure_ascii=False, indent=1)
        fh.write("\n")

    for did in sorted(items):
        print(f"{did:16} {detail[did]}")
    print(f"\nwrote {OUT}  ({len(items)} items)")


if __name__ == "__main__":
    main()
