#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""互联网行业研究 · 每日轻量行情刷新（CI 独立可运行）。

直接读取 internet/data/sector_data.js，通过腾讯行情接口刷新港/美/A 股核心互联网标的
现价、市值与估值字段，并更新 meta.asof 与 meta.updated。
"""
import datetime
import json
import os
import re
import time
import urllib.request

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
DATA_JS = os.path.join(ROOT, "internet", "data", "sector_data.js")
CN_TZ = datetime.timezone(datetime.timedelta(hours=8))
UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36"}


def to_tx_code(raw_code):
    s = str(raw_code or "").strip().upper()
    m = re.search(r"(\d{5})\.HK", s)
    if m:
        return "hk" + m.group(1)
    m = re.search(r"(6\d{5})\.SH", s)
    if m:
        return "sh" + m.group(1)
    m = re.search(r"([03]\d{5})\.SZ", s)
    if m:
        return "sz" + m.group(1)
    m = re.search(r"\b([A-Z]{1,5})\.(?:US|N|O)\b", s)
    if m:
        return "us" + m.group(1)
    if re.fullmatch(r"[A-Z]{2,5}", s):
        return "us" + s
    return None


def fetch_tx_quotes(tx_codes):
    out = {}
    uniq = sorted(set(c for c in tx_codes if c))
    for i in range(0, len(uniq), 30):
        chunk = uniq[i:i + 30]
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
            if len(parts) < 46:
                continue
            is_a = key.startswith(("sh", "sz"))
            def ff(idx):
                try:
                    v = float(parts[idx])
                    return v if v == v else None
                except Exception:
                    return None
            out[key] = {
                "price": ff(3),
                "chg": ff(32),
                "pe": ff(39),
                "mcap": ff(45),
                "pb": ff(46) if is_a else ff(47),
            }
        time.sleep(0.15)
    return out


def walk_collect(obj, bag):
    if isinstance(obj, dict):
        for k in ("code", "ticker", "co"):
            if isinstance(obj.get(k), str):
                tc = to_tx_code(obj[k])
                if tc:
                    bag.add(tc)
        for v in obj.values():
            walk_collect(v, bag)
    elif isinstance(obj, list):
        for item in obj:
            walk_collect(item, bag)


def walk_update(obj, qmap):
    updated = 0
    if isinstance(obj, dict):
        tc = None
        for k in ("code", "ticker", "co"):
            if isinstance(obj.get(k), str):
                tc = to_tx_code(obj[k])
                if tc:
                    break
        q = qmap.get(tc) if tc else None
        if q and q.get("price") and q["price"] > 0:
            if "px" in obj and isinstance(obj["px"], (int, float)):
                obj["px"] = round(q["price"], 2)
                updated += 1
            if "price" in obj and isinstance(obj["price"], str):
                m = re.match(r"^(HK\$|US\$|\$|¥|RMB)?\s*[0-9]+(?:\.[0-9]+)?$", obj["price"].strip())
                if m:
                    cur = m.group(1) or ""
                    obj["price"] = f"{cur}{q['price']:.1f}"
                    updated += 1
            if "mcap" in obj and isinstance(obj["mcap"], (int, float)) and q.get("mcap"):
                obj["mcap"] = round(q["mcap"], 1)
            if "pb" in obj and isinstance(obj["pb"], (int, float)) and q.get("pb") and q["pb"] > 0:
                obj["pb"] = round(q["pb"], 2)
        for v in obj.values():
            updated += walk_update(v, qmap)
    elif isinstance(obj, list):
        for item in obj:
            updated += walk_update(item, qmap)
    return updated


def main():
    with open(DATA_JS, "r", encoding="utf-8") as f:
        raw = f.read()
    m = re.search(r"^([\s\S]*?=\s*)(\{[\s\S]*\})(\s*;?\s*)$", raw)
    if not m:
        raise RuntimeError("Cannot parse internet/data/sector_data.js")
    prefix, body, suffix = m.group(1), m.group(2), m.group(3)
    data = json.loads(body)

    codes = set()
    walk_collect(data, codes)
    qmap = fetch_tx_quotes(codes)
    n_upd = walk_update(data, qmap)

    now_cn = datetime.datetime.now(CN_TZ)
    meta = data.setdefault("meta", {})
    meta["asof"] = now_cn.strftime("%Y-%m-%d")
    meta["updated"] = now_cn.strftime("%Y-%m-%d %H:%M")

    with open(DATA_JS, "w", encoding="utf-8") as f:
        f.write(prefix + json.dumps(data, ensure_ascii=False, separators=(",", ":")) + (suffix.strip() or ";") + "\n")
    print(f"[internet daily_refresh] codes={len(codes)}, fetched={len(qmap)}, fields_updated={n_upd}, asof={meta['updated']}")


if __name__ == "__main__":
    main()
