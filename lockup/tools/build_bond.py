#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""构建「个股时间表」债券/配售补充数据: data/stock/bond.json

数据源:
- 东方财富 RPT_BOND_CB_LIST : 全市场可转债(发行日/到期日/规模/初始转股价/转股期/正股代码)
- 集思录 cb_list_new         : 存续可转债的最新转股价
输出按正股代码 keyed, 供 stock.js 按 A 股代码关联查询。
"""
import os, json, time, subprocess, urllib.parse, datetime as dt

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CACHE = os.path.join(ROOT, "tools", "cache")
OUT = os.path.join(ROOT, "data", "stock")
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/126"


def curl_json(url, headers=()):
    cmd = ["curl", "-sS", "--max-time", "35", "-H", "User-Agent: " + UA]
    for h in headers:
        cmd += ["-H", h]
    cmd.append(url)
    for attempt in range(4):
        p = subprocess.run(cmd, capture_output=True)
        out = (p.stdout or b"").decode("utf-8", "ignore")
        if p.returncode == 0 and out.strip().startswith("{"):
            try:
                return json.loads(out)
            except Exception:
                pass
        time.sleep(2)
    raise RuntimeError("curl fetch failed: " + url[:120])


def fetch_cb():
    """东方财富全市场可转债"""
    allrows = []
    for pn in (1, 2, 3):
        params = dict(reportName="RPT_BOND_CB_LIST", columns="ALL",
                      pageNumber=pn, pageSize=500, sortColumns="SECURITY_CODE",
                      sortTypes=1, source="WEB", client="WEB")
        url = "https://datacenter-web.eastmoney.com/api/data/v1/get?" + urllib.parse.urlencode(params)
        d = curl_json(url, ("Referer: https://data.eastmoney.com/kzz/",))
        rows = ((d.get("result") or {}).get("data")) or []
        allrows += rows
        print(f"  CB page {pn} rows={len(rows)} total={len(allrows)}", flush=True)
        if not rows:
            break
        time.sleep(1)
    return allrows


def fetch_jsl():
    """集思录最新转股价(存续券)"""
    try:
        d = curl_json("https://www.jisilu.cn/data/cbnew/cb_list_new/?___jsl=LST___t=1",
                      ("Referer: https://www.jisilu.cn/data/cbnew/",))
        out = {}
        for r in (d.get("rows") or []):
            c = r.get("cell") or {}
            if c.get("bond_id") and c.get("convert_price"):
                try:
                    out[c["bond_id"]] = round(float(c["convert_price"]), 3)
                except Exception:
                    pass
        print(f"  JSL latest CP {len(out)}", flush=True)
        return out
    except Exception as e:
        print(f"  JSL failed: {e}", flush=True)
        return {}


def d10(s):
    return (s or "")[:10]


def build():
    os.makedirs(OUT, exist_ok=True)
    rows = fetch_cb()
    jsl = fetch_jsl()
    today = dt.date.today().isoformat()
    by = {}
    for r in rows:
        stock = r.get("CONVERT_STOCK_CODE")
        if not stock or not r.get("SECURITY_CODE"):
            continue
        issue = d10(r.get("VALUE_DATE") or r.get("PUBLIC_START_DATE"))
        expire = d10(r.get("EXPIRE_DATE"))
        listing = d10(r.get("LISTING_DATE"))
        delist = d10(r.get("DELIST_DATE"))
        scale = r.get("ACTUAL_ISSUE_SCALE")  # 亿元
        init_cp = r.get("INITIAL_TRANSFER_PRICE")
        cp = jsl.get(r["SECURITY_CODE"]) or r.get("TRANSFER_VALUE")
        conv_start = d10(r.get("TRANSFER_START_DATE"))
        conv_end = d10(r.get("TRANSFER_END_DATE"))
        name = r.get("SECURITY_NAME_ABBR") or ""
        sname = r.get("SECURITY_SHORT_NAME") or ""
        # 状态
        if delist and delist < today:
            status = "已摘牌/到期"
        elif expire and expire < today:
            status = "已到期"
        elif conv_start and conv_start <= today <= (conv_end or "9999"):
            status = "转股期内"
        else:
            status = "存续·未到转股期"
        ev = [r["SECURITY_CODE"], name, stock, sname, issue, expire, listing, delist,
              round(float(scale), 2) if scale else None,
              round(float(init_cp), 3) if init_cp else None,
              round(float(cp), 3) if cp else None,
              conv_start, conv_end, status]
        by.setdefault(stock, {"n": sname, "cb": []})["cb"].append(ev)
    for code, v in by.items():
        v["cb"].sort(key=lambda x: x[4] or "")
    total_cb = sum(len(v["cb"]) for v in by.values())
    p = os.path.join(OUT, "bond.json")
    with open(p, "w", encoding="utf-8") as f:
        json.dump({"asof": today, "n": len(by), "cb": total_cb, "d": by}, f,
                  ensure_ascii=False, separators=(",", ":"))
    print(f"BOND: {len(by)} stocks, {total_cb} bonds -> {os.path.getsize(p)/1024:.0f}KB  {p}", flush=True)


if __name__ == "__main__":
    build()
