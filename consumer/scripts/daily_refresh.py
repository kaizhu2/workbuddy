#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""消费行业研究 · 每日轻量行情刷新（CI 独立可运行，无需本地 .cache 目录）。

直接读取 consumer/data/sector_data.js，通过腾讯实时行情接口刷新所有 119 只标的的
现价 / 涨跌幅 / 市盈率(TTM) / 市净率 / 总市值，并更新 meta.asof 与 meta.updated。
"""
import datetime
import json
import os
import re
import time
import urllib.request

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
DATA_JS = os.path.join(ROOT, "consumer", "data", "sector_data.js")
CN_TZ = datetime.timezone(datetime.timedelta(hours=8))
UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36"}


def to_tx_code(code):
    s = str(code or "").strip().upper()
    if s.endswith(".HK"):
        return "hk" + s.replace(".HK", "").zfill(5)
    if s.endswith(".SH"):
        return "sh" + s.replace(".SH", "")
    if s.endswith(".SZ"):
        return "sz" + s.replace(".SZ", "")
    if re.fullmatch(r"\d{5}", s):
        return "hk" + s
    if re.fullmatch(r"6\d{5}", s):
        return "sh" + s
    if re.fullmatch(r"[03]\d{5}", s):
        return "sz" + s
    return None


def fetch_tx_quotes(tx_codes):
    out = {}
    uniq = sorted(set(c for c in tx_codes if c))
    for i in range(0, len(uniq), 40):
        chunk = uniq[i:i + 40]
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
            if len(parts) < 47:
                continue
            is_a = not key.startswith("hk")
            def ff(idx):
                try:
                    v = float(parts[idx])
                    return v if v == v else None
                except Exception:
                    return None
            out[key] = {
                "price": ff(3),
                "chg": ff(32),
                "pe_ttm": ff(39),
                "mcap": ff(45),
                "pb": ff(46) if is_a else ff(47),
            }
        time.sleep(0.15)
    return out


def walk_collect_codes(obj, bag):
    if isinstance(obj, dict):
        c = obj.get("code") or obj.get("ticker")
        if isinstance(c, str):
            tc = to_tx_code(c)
            if tc:
                bag.add(tc)
        for v in obj.values():
            walk_collect_codes(v, bag)
    elif isinstance(obj, list):
        for item in obj:
            walk_collect_codes(item, bag)


def walk_update_quotes(obj, qmap):
    updated = 0
    if isinstance(obj, dict):
        c = obj.get("code") or obj.get("ticker")
        if isinstance(c, str):
            tc = to_tx_code(c)
            q = qmap.get(tc) if tc else None
            if q and q.get("price") and q["price"] > 0:
                if "price" in obj and isinstance(obj["price"], (int, float)):
                    obj["price"] = round(q["price"], 2)
                    updated += 1
                if "px" in obj and isinstance(obj["px"], (int, float)):
                    obj["px"] = round(q["price"], 2)
                    updated += 1
                if "chg" in obj and isinstance(obj["chg"], (int, float)) and q.get("chg") is not None:
                    obj["chg"] = round(q["chg"], 2)
                if "mcap" in obj and isinstance(obj["mcap"], (int, float)) and q.get("mcap"):
                    obj["mcap"] = round(q["mcap"], 1)
                if "pe_ttm" in obj and isinstance(obj["pe_ttm"], (int, float)) and q.get("pe_ttm") and q["pe_ttm"] > 0:
                    obj["pe_ttm"] = round(q["pe_ttm"], 1)
                if "pb" in obj and isinstance(obj["pb"], (int, float)) and q.get("pb") and q["pb"] > 0:
                    obj["pb"] = round(q["pb"], 2)
        for v in obj.values():
            updated += walk_update_quotes(v, qmap)
    elif isinstance(obj, list):
        for item in obj:
            updated += walk_update_quotes(item, qmap)
    return updated


def main():
    with open(DATA_JS, "r", encoding="utf-8") as f:
        raw = f.read()
    prefix_idx = raw.index("window.SECTOR_DATA = ") + len("window.SECTOR_DATA = ")
    prefix = raw[:prefix_idx]
    body = raw[prefix_idx:].strip()
    suffix = ";" if body.endswith(";") else ""
    data = json.loads(body.rstrip(";"))

    codes = set()
    walk_collect_codes(data, codes)
    qmap = fetch_tx_quotes(codes)
    n_upd = walk_update_quotes(data, qmap)

    now_cn = datetime.datetime.now(CN_TZ)
    meta = data.setdefault("meta", {})
    meta["asof"] = now_cn.strftime("%Y-%m-%d")
    meta["updated"] = now_cn.strftime("%Y-%m-%d %H:%M")

    with open(DATA_JS, "w", encoding="utf-8") as f:
        f.write(prefix + json.dumps(data, ensure_ascii=False, separators=(",", ":")) + suffix + "\n")
    print(f"[consumer daily_refresh] codes={len(codes)}, fetched={len(qmap)}, fields_updated={n_upd}, asof={meta['updated']}")


if __name__ == "__main__":
    main()
