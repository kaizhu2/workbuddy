#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
生成 updates.json —— 首页每张卡片对应子项目的「最近更新时间」。

统一口径（v2）：
  * 时间 = 该卡片【权威数据文件】最后一次 git 提交时间，统一换算为北京时间。
  * 权威数据文件 = 对应 GitHub workflow 实际 git add 的数据文件（即数据入库的那一次推送）；
    无 workflow 的页面（fraud/compare/rutongfenxi）= 其静态预生成数据文件。
  * 这样每次更新按钮触发 workflow / 定时推送成功后，更新时间自动随之变化，
    与「更新按钮 + GitHub 推送」完全联动，且与各页面口径统一。
  * 时区：git 用 ISO-8601 严格时间戳（%cI，含 +00:00/+08:00），Python 按原时区解析后
    统一转北京(UTC+8)，彻底消除 UTC/北京/纯日期混用导致的显示错误。

输出：
  updates.json  { "generated": "...", "items": { "<data-id>": "YYYY-MM-DD HH:MM", ... } }
"""
import datetime
import json
import os
import subprocess

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "updates.json")
CN_TZ = datetime.timezone(datetime.timedelta(hours=8))

# data-id -> (权威数据文件, 对应workflow)。workflow 为 None 表示静态预生成、无定时推送。
# 数据文件必须是该 workflow 实际推送的那个文件，保证「更新时间 ↔ 推送」一一对应。
SPECS = {
    "technical":      ("technical/scores.json",             "daily-scores-update.yml"),
    "stock":          ("longshort/data.js",                 "longshort-update.yml"),
    "option":         ("option/data/meta.json",             "options-radar-data.yml"),
    "crowding":       ("crowding/data.js",                  "daily-data-update.yml"),
    "peband":         ("peband/data/foreign-ratings.json",  "peband-foreign-ratings.yml"),
    "etf":            ("ETF/data.js",                       "etf-data-update.yml"),
    "f13":            ("13F/data.js",                       "update-13f.yml"),
    "macro":          ("macro/data.json",                   "daily-data-update.yml"),
    "ccass":          ("CCASS/data.js",                     "ccass-daily-update.yml"),
    "announcement":   ("announcement/data/events.js",       "announcement-update.yml"),
    "lockup":         ("lockup/data/lockup-data.json",      "lockup-data-update.yml"),
    "hkconnect":      ("hkconnect/data/meta.json",          "hkconnect-update.yml"),
    "jijinzhongcang": ("jijinzhongcang/data.js",            "update-jijin.yml"),
    "fraud":          ("fraud/model.json",                  None),
    "compare":        ("compare/fin-data.json",             None),
    "rutongfenxi":    ("rutongfenxi/data.js",               None),
    "events":         ("events/data.js",                    "events-update.yml"),
    "auto":           ("auto/data/auto_data.js",            "auto-data-update.yml"),
    "semiconductor":  ("semiconductor/data/sector_data.js",  "semiconductor-daily.yml"),
    "onepager":       ("onepager/meta.json",                "onepager-daily.yml"),
    "segments":       ("segments/data/meta.json",           "segments-daily.yml"),
}


def git_time_cn(path):
    """权威数据文件最后一次提交时间 → 北京时间 YYYY-MM-DD HH:MM。"""
    try:
        iso = subprocess.check_output(
            ["git", "log", "-1", "--format=%cI", "--", path],
            cwd=ROOT, stderr=subprocess.DEVNULL,
        ).decode().strip()
        if not iso:
            return None
        dt = datetime.datetime.fromisoformat(iso)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=datetime.timezone.utc)
        return dt.astimezone(CN_TZ).strftime("%Y-%m-%d %H:%M")
    except Exception:
        return None


def main():
    items, detail = {}, {}
    for did, (path, wf) in SPECS.items():
        ap = os.path.join(ROOT, path)
        if not os.path.exists(ap):
            items[did] = ""
            detail[did] = "MISSING " + path
            continue
        t = git_time_cn(path)
        items[did] = t or ""
        detail[did] = f"{t or 'NO TIME':16} <- {path} ({wf or 'static'})"

    # 幂等：内容不变时不产生提交（含 generated 仅作记录，不放入比较 Noise——实际只写 items）
    out = {"items": items}
    with open(OUT, "w", encoding="utf-8") as fh:
        json.dump(out, fh, ensure_ascii=False, indent=1)
        fh.write("\n")

    for did in sorted(items):
        print(f"{did:16} {detail[did]}")
    print(f"\nwrote {OUT}  ({len(items)} items)")


if __name__ == "__main__":
    main()
