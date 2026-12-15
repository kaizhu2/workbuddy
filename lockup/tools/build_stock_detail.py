#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""构建「个股解禁时间表」数据: data/stock/index.json + a.json / hk.json / us.json

A股: 东方财富限售解禁明细 RPT_LIFT_STAGE (2022-01 ~ 2029-12, 全市场)
港股: 港股通标的, 港交所配发结果公告「禁售承諾」(逐股东, 官方) + 上市日+6/12月规则推算
美股: 近三年 IPO 锁定期 (180 天 / 阶梯解禁), 人工校准
"""
import os, json, time, datetime as dt, requests

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CACHE = os.path.join(ROOT, "tools", "cache")
OUT = os.path.join(ROOT, "data", "stock")
UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/126", "Referer": "https://data.eastmoney.com/"}

TYPE_MAP = {
    "首发原股东限售股份": ("首发原股东限售（控股股东/实控人及一致行动人）", "ipo_holder"),
    "首发机构配售股份": ("首发机构配售", "ipo_corner"),
    "首发战略配售股份": ("首发战略配售（战配基金/保荐跟投）", "ipo_corner"),
    "定向增发机构配售股份": ("定向增发机构配售（PE/机构）", "pe_place"),
    "股权激励限售股份": ("股权激励限售", "incentive"),
    "追加承诺限售股份上市流通": ("追加承诺限售", "extend"),
    "公开增发机构配售股份": ("公开增发配售", "pe_place"),
    "股权激励期权行权": ("股权激励行权", "incentive"),
}

def map_type(typ):
    parts = [x.strip() for x in (typ or "").split(",") if x.strip()]
    if not parts:
        return "其他", "other"
    mapped, keys = [], []
    for p in parts:
        m = TYPE_MAP.get(p)
        if m:
            mapped.append(m[0]); keys.append(m[1])
        else:
            mapped.append(p.replace("限售股份", "").replace("上市流通", "")); keys.append("other")
    cat = "+".join(dict.fromkeys(mapped))
    key = "mixed" if len(set(keys)) > 1 else keys[0]
    return cat, key

def curl_json(url, params):
    """用 curl 取 JSON(比 requests 稳定, 服务端 chunked 偶发卡住)"""
    import subprocess, urllib.parse
    full = url + "?" + urllib.parse.urlencode(params, safe="(),'%")
    for attempt in range(4):
        p = subprocess.run(["curl", "-sS", "--max-time", "25", "-H", UA["User-Agent"],
                            "-H", "Referer: https://data.eastmoney.com/", full],
                           capture_output=True)
        out = (p.stdout or b"").decode("utf-8", "ignore")
        if p.returncode == 0 and out.strip().startswith("{"):
            try:
                return json.loads(out)
            except Exception:
                pass
        time.sleep(2)
    raise RuntimeError("curl fetch failed: " + full[:120])

def fetch_a():
    rows, pn = [], 1
    filt = "(FREE_DATE>='2022-01-01')(FREE_DATE<='2029-12-31')"
    P = os.path.join(CACHE, "a_lift_pages")
    os.makedirs(P, exist_ok=True)
    while True:
        cp = os.path.join(P, f"p{pn}.json")
        if os.path.exists(cp):
            with open(cp, encoding="utf-8") as f:
                page = json.load(f)
        else:
            r = curl_json("https://datacenter-web.eastmoney.com/api/data/v1/get", dict(
                sortColumns="FREE_DATE", sortTypes=1, pageSize=500, pageNumber=pn,
                reportName="RPT_LIFT_STAGE", columns="ALL", source="WEB", client="WEB", filter=filt))
            res = r.get("result")
            if not res: break
            page = {"pages": res["pages"], "data": res["data"]}
            with open(cp, "w", encoding="utf-8") as f:
                json.dump(page, f, ensure_ascii=False)
        rows += page["data"]
        print(f"  A page {pn}/{page['pages']} rows={len(rows)}", flush=True)
        if pn >= page["pages"]: break
        pn += 1
        time.sleep(1.5)
    return rows

def build_a():
    rows = fetch_a()
    by = {}
    for d in rows:
        code = d["SECURITY_CODE"]
        typ = d.get("FREE_SHARES_TYPE") or ""
        cat, key = map_type(typ)
        shares = d.get("ABLE_FREE_SHARES") or d.get("CURRENT_FREE_SHARES") or 0
        ratio = round((d.get("TOTAL_RATIO") or 0) * 100, 3)
        mcap = d.get("LIFT_MARKET_CAP")
        price = d.get("NEW")
        if not price and mcap and shares: price = round(mcap / shares, 3)
        e = [d["FREE_DATE"][:10], cat, key, round(shares, 2), ratio,
             round(mcap, 1) if mcap else None, price, d.get("BATCH_HOLDER_NUM") or 0]
        by.setdefault(code, {"n": d["SECURITY_NAME_ABBR"], "e": []})["e"].append(e)
    for code, v in by.items():
        v["e"].sort(key=lambda x: x[0])
        last = v["e"][-1]
        ts = round(last[3] / (last[4] / 100.0), 1) if last[4] else None
        v["ts"] = ts
    print(f"A: {len(by)} stocks, {len(rows)} events")
    return by

def load_cache(name):
    p = os.path.join(CACHE, name)
    if os.path.exists(p):
        with open(p, encoding="utf-8") as f: return json.load(f)
    return None

def add_months(d, n):
    y, m = divmod(d.month - 1 + n, 12)
    y += d.year; m += 1
    day = min(d.day, [31, 29 if y % 4 == 0 and (y % 100 != 0 or y % 400 == 0) else 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1])
    return dt.date(y, m, day)

def fetch_hk_total_shares(todo):
    """东财港股F10 股本结构, 补齐总股本(并发)"""
    from concurrent.futures import ThreadPoolExecutor
    h = {"Referer": "https://emweb.securities.eastmoney.com/", "User-Agent": UA["User-Agent"]}

    def one(code):
        try:
            r = requests.get("https://datacenter.eastmoney.com/securities/api/data/v1/get", headers=h, params=dict(
                reportName="RPT_HKF10_INFO_EQUITY", columns="ALL", pageSize=200, pageNumber=1,
                filter=f'(SECUCODE="{code}.HK")', source="HSF10", client="PC"), timeout=20).json()
            rws = ((r.get("result") or {}).get("data")) or []
            if rws:
                latest = max(rws, key=lambda x: x.get("CHANGE_DATE") or "")
                if latest.get("TOTAL_SHARES"): return code, int(latest["TOTAL_SHARES"])
        except Exception:
            pass
        return code, None

    out = {}
    with ThreadPoolExecutor(max_workers=8) as ex:
        for i, (code, v) in enumerate(ex.map(one, todo)):
            if v: out[code] = v
            if i % 40 == 0: print(f"  hk shares {i}/{len(todo)}", flush=True)
    return out

def build_hk():
    ggt = load_cache("ggt_list.json") or []
    listing = load_cache("hk_listing.json") or {}
    official = load_cache("hk_official.json") or {}
    ts = dict(load_cache("hk_ts2.json") or {})
    ts.update({k: v for k, v in (load_cache("hk_total_shares.json") or {}).items()})
    # 合并港股通 + 近2年新上市港股(剔除ETF/SPAC), 覆盖非港股通次新股
    try:
        import new_listings
        new = new_listings.discover_hk(days=730)
        for x in new:
            c = str(x["code"]).zfill(5)
            if c not in listing:
                listing[c] = x["listDate"]
    except Exception as e:
        print("HK: 新股发现失败:", repr(e)[:100])
        new = []
    by = {}
    for s in ggt:
        by[str(s["code"]).zfill(5)] = s.get("name") or s["code"]
    for x in new:
        by.setdefault(str(x["code"]).zfill(5), x.get("name") or x["code"])
    cand = [{"code": c, "name": n} for c, n in by.items()
            if listing.get(c) and listing[c] >= "2020-01-01"]
    need = [s["code"] for s in cand if s["code"] not in ts]
    print(f"HK: ggt={len(ggt)} +newIPO={len(new)} cand={len(cand)} needShares={len(need)}")
    if need:
        ts.update(fetch_hk_total_shares(need))
        with open(os.path.join(CACHE, "hk_total_shares.json"), "w", encoding="utf-8") as f:
            json.dump({k: v for k, v in ts.items() if isinstance(v, (int, float))}, f)
    out = {}
    for s in cand:
        code, name = s["code"], (s.get("name") or s["code"])
        ld = listing.get(code)
        evs = []
        off = official.get(code)
        if off and off.get("events"):
            for oe in off["events"]:
                cats = oe.get("cat") if isinstance(oe.get("cat"), list) else [oe.get("cat")]
                cats = [c for c in dict.fromkeys(cats) if c]
                holders = [h for h in (oe.get("holders") or []) if h]
                pct = oe.get("pct")
                sh = oe.get("shares") or 0
                if pct is None and ts.get(code) and sh: pct = round(sh / ts[code] * 100, 2)
                evs.append([oe["date"], "+".join(cats) or "锁定期届满",
                            "ipo_corner" if cats == ["IPO基石投资者解禁"] else ("mixed" if len(cats) > 1 else "ipo_holder"),
                            round(sh / 10000, 1) if sh else None, pct, None, None, len(holders), holders[:12], "官方"])
        if not evs and ld:
            ldd = dt.date.fromisoformat(ld)
            for offm, cat, key in ((6, "IPO基石投资者解禁（规则推算）", "ipo_corner"),
                                   (12, "控股股东/PE股东解禁（规则推算）", "ipo_holder")):
                evs.append([add_months(ldd, offm).isoformat(), cat, key, None, None, None, None, 0, [], "推算"])
        if not evs: continue
        evs.sort(key=lambda x: x[0])
        tsv = ts.get(code)
        out[code] = {"n": name, "ld": ld, "ts": round(tsv / 10000, 1) if tsv else None, "e": evs}
    print(f"HK: {len(out)} stocks, {sum(len(v['e']) for v in out.values())} events")
    return out

US_MANUAL = [
    # code, name, 上市日, [(日期, 类型, catKey, 股数(万), 占比%, 股东), ...]
    # 2026 年大型科技 IPO（锁定期按公开信息人工校准，标注 est）
    ("ANT", "Anthropic", "2026-11-19", [
        ("2027-05-18", "IPO锁定期届满（180天）", "ipo_holder", 48000, 32.0, ["Google、Amazon、Sequoia 等首发前股东"], "2026-11-19 上市，发行价 83 美元；发行含新股+老股，早期投资者部分减持；锁定期传闻超180天，暂按标准180天估算"),
        ("2027-11-19", "内部人锁定期届满（12个月）", "ipo_holder", 56000, 38.0, ["Dario Amodei 及创始团队/员工"], "创始人及核心员工 12 个月锁定；采用超级投票权(B类)架构"),
    ]),
    ("CBRS", "Cerebras Systems", "2026-05-14", [
        ("2026-08-14", "首批解禁（Q2财报后，阶梯档）", "ipo_holder", 8000, 5.0, ["部分早期员工(预设交易计划)"], "2026-05-14 上市，发行价约 125 美元；采用多阶段分批解禁(Staggered Lock-up)架构，首档提前至 Q2 财报后"),
        ("2026-11-10", "IPO锁定期届满（180天）", "ipo_holder", 22000, 14.0, ["Foundation Capital、Eclipse、Sequoia、Benchmark 等早期创投"], "标准 180 天锁定；总股本约 2.13 亿股，IPO 前流通仅约 13%-15%，解禁压力高"),
    ]),
    ("SPCX", "SpaceX", "2026-06-12", [
        ("2026-12-09", "IPO锁定期届满（180天）", "ipo_holder", 49000, 3.7, ["员工与早期投资者（约 4.9 亿股）"], "2026-06-12 上市，发行价 135 美元，史上最大 IPO（750 亿美元）"),
        ("2027-06-12", "马斯克等内部人锁定期届满（12个月）", "ipo_holder", 560000, 42.0, ["马斯克（Elon Musk）及创始团队"], "阶梯解禁最后一档"),
    ]),
    ("ARM", "Arm Holdings", "2023-09-14", [
        ("2024-03-12", "IPO锁定期届满（180天）", "ipo_holder", 95000, 90.0, ["软银集团（SoftBank）等首发前股东"], "2023-09-14 上市"),
    ]),
    ("RDDT", "Reddit", "2024-03-21", [
        ("2024-09-23", "IPO锁定期届满（180天）", "ipo_holder", 5000, 30.0, ["早期员工与投资人"], "2024-03-21 上市"),
    ]),
    ("CART", "Instacart (Maplebear)", "2023-09-19", [
        ("2024-03-18", "IPO锁定期届满（180天）", "ipo_holder", 20000, 60.0, ["Sequoia、a16z 等 Pre-IPO 股东"], "2023-09-19 上市"),
    ]),
    ("KVUE", "Kenvue", "2023-05-04", [
        ("2023-11-06", "IPO锁定期届满（180天）", "ipo_holder", 180000, 94.0, ["强生（Johnson & Johnson）"], "2023-05-04 分拆上市"),
    ]),
    ("BIRK", "Birkenstock", "2023-10-11", [
        ("2024-04-08", "IPO锁定期届满（180天）", "ipo_holder", 17000, 90.0, ["L Catterton 等 Pre-IPO 股东"], "2023-10-11 上市"),
    ]),
    # 2025 年主要美股 IPO（锁定期按标准 180 天/12 个月规则推算, 待公告校准）
    ("CRWV", "CoreWeave", "2025-03-28", [
        ("2025-09-24", "IPO锁定期届满（180天，推算）", "ipo_holder", None, None, ["NVIDIA、Jane Street 等首发前股东"], "2025-03-28 上市，发行价 40 美元，募资 15 亿，美股史上最大 AI IPO；实际为阶梯解禁，待公告校准"),
        ("2026-03-28", "内部人锁定期届满（12个月，推算）", "ipo_holder", None, None, ["创始人 Michael Intrator 等"], "内部人 12 个月锁定推算"),
    ]),
    ("CRCL", "Circle Internet Group", "2025-06-05", [
        ("2025-12-02", "IPO锁定期届满（180天，推算）", "ipo_holder", None, None, ["General Catalyst、IDG 等首发前股东"], "2025-06-05 上市，发行价 31 美元，USDC 稳定币发行商；待公告校准"),
        ("2026-06-05", "内部人锁定期届满（12个月，推算）", "ipo_holder", None, None, ["创始人 Jeremy Allaire 等"], "内部人 12 个月锁定推算"),
    ]),
    ("CHYM", "Chime Financial", "2025-06-12", [
        ("2025-12-09", "IPO锁定期届满（180天，推算）", "ipo_holder", None, None, ["Sequoia、ARK 等首发前股东"], "2025-06-12 上市，发行价 14.5 美元；待公告校准"),
    ]),
    ("FIG", "Figma", "2025-07-31", [
        ("2026-01-27", "IPO锁定期届满（180天，推算）", "ipo_holder", None, None, ["Index、Greylock 及老股转让股东"], "2025-07-31 上市，发行价 33 美元，发行含 2446 万股老股；待公告校准"),
        ("2026-07-31", "内部人锁定期届满（12个月，推算）", "ipo_holder", None, None, ["CEO Dylan Field 及员工"], "内部人 12 个月锁定推算"),
    ]),
    ("KLAR", "Klarna Group", "2025-09-10", [
        ("2026-03-09", "IPO锁定期届满（180天，推算）", "ipo_holder", None, None, ["Sequoia、Permira 等首发前股东"], "2025-09-10 上市，发行价 40 美元；待公告校准"),
    ]),
    ("FIGR", "Figure Technology", "2025-09-11", [
        ("2026-03-10", "IPO锁定期届满（180天，推算）", "ipo_holder", None, None, ["Ribbon、a16z 等首发前股东"], "2025-09-11 上市，发行价 43 美元；待公告校准"),
    ]),
    ("GEMI", "Gemini Space Station", "2025-09-12", [
        ("2026-03-11", "IPO锁定期届满（180天，推算）", "ipo_holder", None, None, ["Winklevoss 兄弟等首发前股东"], "2025-09-12 上市，发行价 28 美元；待公告校准"),
    ]),
    ("STUB", "StubHub", "2025-09-17", [
        ("2026-03-16", "IPO锁定期届满（180天，推算）", "ipo_holder", None, None, ["Madison Square Garden 等 Pre-IPO 股东"], "2025-09-17 上市，发行价 24.5 美元；待公告校准"),
    ]),
    ("NTSK", "Netskope", "2025-09-18", [
        ("2026-03-17", "IPO锁定期届满（180天，推算）", "ipo_holder", None, None, ["Sequoia、Lightspeed 等首发前股东"], "2025-09-18 上市，发行价 19 美元；待公告校准"),
    ]),
    ("MDLN", "Medline Industries", "2025-12-17", [
        ("2026-06-15", "IPO锁定期届满（180天，推算）", "ipo_holder", None, None, ["Blackstone、Carlyle 等首发前股东"], "2025-12-17 上市，募资 62.6 亿美元，2025 年全球最大 IPO；待公告校准"),
    ]),
]

def us_price(code):
    try:
        r = requests.get("https://stock.finance.sina.com.cn/usstock/api/json_v2.php/US_MinKService.getDailyK",
                         params={"symbol": code, "___qn": 3}, headers={"User-Agent": UA["User-Agent"]}, timeout=20)
        arr = json.loads(r.text)
        return round(float(arr[-1]["c"]), 2) if arr else None
    except Exception:
        return None

def build_us():
    out = {}
    for code, name, ld, evs in US_MANUAL:
        px = us_price(code)
        e = []
        for (d, t, k, sh, r, h, note) in evs:
            mcap = round(sh * px, 1) if (px and sh) else None
            e.append([d, t, k, sh, r, mcap, px, len(h), h, "美股锁定期(人工校准)", 1])
        out[code] = {"n": name, "ld": ld, "ts": None, "e": e}
    print(f"US: {len(out)} stocks")
    return out

def main():
    os.makedirs(OUT, exist_ok=True)
    a = build_a()
    hk = build_hk()
    us = build_us()

    def idx(d, m):
        arr = []
        for code, v in d.items():
            evs = v["e"]
            fut = [e for e in evs if e[0] >= dt.date.today().isoformat()]
            arr.append([code, v["n"], m, len(evs), fut[0][0] if fut else None, fut[0][4] if fut else None])
        arr.sort(key=lambda x: x[0])
        return arr

    index = {"v": 1, "asof": dt.date.today().isoformat(),
             "a": idx(a, "a"), "hk": idx(hk, "hk"), "us": idx(us, "us")}
    for name, obj in (("index", index), ("a", a), ("hk", hk), ("us", us)):
        p = os.path.join(OUT, name + ".json")
        with open(p, "w", encoding="utf-8") as f:
            json.dump(obj, f, ensure_ascii=False, separators=(",", ":"))
        print(f"write {p} {os.path.getsize(p)/1024:.0f}KB")

if __name__ == "__main__":
    main()
