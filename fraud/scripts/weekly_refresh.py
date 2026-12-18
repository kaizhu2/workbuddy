#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""财报质量排雷 · 每周行业榜快照市值与元数据刷新（CI 独立可运行）。

每周日定时刷新 fraud/sector.json 中各 GICS 行业上榜公司的最新总市值（亿元/亿港元/亿美元），
并同步写入 meta.updated_at 供页面与 L1 治理面板展示。
"""
import datetime
import json
import os
import re
import time
import urllib.request

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
SECTOR_JSON = os.path.join(ROOT, "fraud", "sector.json")
CN_TZ = datetime.timezone(datetime.timedelta(hours=8))
UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36"}


def to_tx_code(code, market):
    s = str(code or "").strip().upper()
    mk = str(market or "").strip().upper()
    if mk == "HK":
        return "hk" + s.replace(".HK", "").zfill(5)
    if mk == "A":
        c = re.sub(r"\.(SH|SZ)$", "", s)
        if c.startswith("6"):
            return "sh" + c
        if c.startswith(("0", "3")):
            return "sz" + c
    if mk == "US" and re.fullmatch(r"[A-Z]{1,5}", s):
        return "us" + s
    return None


def fetch_mcaps(tx_codes):
    out = {}
    uniq = sorted(set(c for c in tx_codes if c))
    for i in range(0, len(uniq), 50):
        chunk = uniq[i:i + 50]
        url = "https://qt.gtimg.cn/q=" + ",".join(chunk)
        text = None
        for attempt in range(3):
            try:
                req = urllib.request.Request(url, headers=UA)
                with urllib.request.urlopen(req, timeout=15) as r:
                    text = r.read().decode("gbk", errors="ignore")
                break
            except Exception:
                time.sleep(1 + attempt)
        if not text:
            continue
        for line in text.strip().splitlines():
            if '="' not in line:
                continue
            key = line.split("=", 1)[0].strip().replace("v_", "")
            parts = line.split('"', 2)[1].split("~")
            if len(parts) > 45 and parts[45]:
                try:
                    val = float(parts[45])
                    if val > 0:
                        out[key] = round(val, 1)
                except Exception:
                    pass
        time.sleep(0.1)
    return out


def main():
    with open(SECTOR_JSON, "r", encoding="utf-8") as f:
        data = json.load(f)

    tx_codes = set()
    for sec in data.get("sectors", []):
        for mk, bucket in (sec.get("markets") or {}).items():
            for grp in ("top", "bot", "bottom", "items", "list"):
                for row in (bucket.get(grp) or []):
                    tc = to_tx_code(row.get("code"), row.get("market") or mk)
                    if tc:
                        tx_codes.add(tc)

    mcaps = fetch_mcaps(tx_codes)
    n_upd = 0
    for sec in data.get("sectors", []):
        for mk, bucket in (sec.get("markets") or {}).items():
            for grp in ("top", "bot", "bottom", "items", "list"):
                for row in (bucket.get(grp) or []):
                    tc = to_tx_code(row.get("code"), row.get("market") or mk)
                    if tc and tc in mcaps:
                        row["mcap"] = mcaps[tc]
                        n_upd += 1

    now_cn = datetime.datetime.now(CN_TZ)
    meta = data.setdefault("meta", {})
    meta["updated_at"] = now_cn.strftime("%Y-%m-%d %H:%M")

    with open(SECTOR_JSON, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, separators=(",", ":"))
        f.write("\n")
    print(f"[fraud weekly_refresh] codes={len(tx_codes)}, fetched={len(mcaps)}, updated={n_upd}, at={meta['updated_at']}")


if __name__ == "__main__":
    main()
