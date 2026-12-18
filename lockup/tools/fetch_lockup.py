#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
解禁日历数据抓取脚本（增量更新 + 存量缓存）
覆盖范围:
  - A股: 创业板指(399006) + 科创50(000688) 成分股 —— 东方财富限售解禁明细(解禁类型/比例/市值, 精确)
  - 港股: 全部港股通标的(深交所名单) —— 上市日后6个月基石解禁 / 12个月控股股东·PE股东解禁(规则推算 + 人工校准基石金额)
  - 美股: 纳斯达克100成分股 —— 近期IPO解禁(人工校准, 数据来源注明)
增量逻辑:
  - 成分股名单/上市日期/行情缓存到 cache/*.json, 命中缓存且未过期则不重复抓取
  - A股解禁明细每次全窗口拉取(接口本身轻量), 与缓存diff后只保留变化
用法: python3 fetch_lockup.py [--window 70] [--outdir data]
"""
import json, os, re, sys, time, argparse, datetime as dt
import concurrent.futures as cf
import requests

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import hk_official

CACHE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "cache")
UA = {"User-Agent": "Mozilla/5.0 (compatible; Google-Agent; +https://developers.google.com/crawling/docs/crawlers-fetchers/google-agent)", "Referer": "https://quote.eastmoney.com/"}

def next_weekday(d):
    while d.weekday() >= 5:
        d += dt.timedelta(days=1)
    return d

def shift_to_weekday_iso(iso_str):
    try:
        d = dt.date.fromisoformat(iso_str)
        return next_weekday(d).isoformat()
    except Exception:
        return iso_str

def format_holder_note(holder_details, total_count=None, prefix="", max_show=6):
    """将解禁股东明细格式化为备注字符串: 股东A(12.3%)、股东B(5.4%) 等N名股东"""
    if not holder_details:
        return ""
    parts = []
    for h in holder_details[:max_show]:
        nm = (h.get("name") or "").strip()
        if not nm:
            continue
        pct = h.get("pct")
        if pct is not None:
            parts.append(f"{nm}({pct:.2f}%)" if pct < 0.1 else f"{nm}({pct:.1f}%)")
        else:
            parts.append(nm)
    if not parts:
        return ""
    cnt = max(total_count or 0, len(holder_details))
    tail = f" 等{cnt}名股东" if cnt > len(parts) else (f" (共{cnt}名)" if cnt > 1 else "")
    return f"{prefix}{'、'.join(parts)}{tail}"


def load_cache(name, max_age_days=7):
    p = os.path.join(CACHE, name)
    if os.path.exists(p) and (time.time() - os.path.getmtime(p)) < max_age_days * 86400:
        try:
            with open(p, encoding="utf-8") as f:
                return json.load(f)
        except Exception:
            return None
    return None

def save_cache(name, obj):
    os.makedirs(CACHE, exist_ok=True)
    with open(os.path.join(CACHE, name), "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False)

# ---------------- 成分股 ----------------
def get_cyb_cons():
    c = load_cache("cons_cyb.json", 3)
    if c:
        return c
    h = {"User-Agent": UA["User-Agent"], "Referer": "https://www.cnindex.com.cn/"}
    rows = []
    for pn in range(1, 5):
        d = requests.get("https://www.cnindex.com.cn/sample-detail/detail",
                         params=dict(indexcode="399006", dateStr=dt.date.today().strftime("%Y-%m"),
                                     pageNum=pn, rows=100), headers=h, timeout=15).json()
        rows += d["data"]["rows"]
        if len(rows) >= d["data"]["total"]:
            break
    out = [{"code": r["seccode"], "name": r["secname"]} for r in rows]
    save_cache("cons_cyb.json", out)
    return out

def get_kc50_cons():
    c = load_cache("cons_kc50.json", 3)
    if c:
        return c
    import akshare as ak
    df = ak.index_stock_cons_csindex(symbol="000688")
    out = [{"code": str(r["成分券代码"]).zfill(6), "name": r["成分券名称"]} for _, r in df.iterrows()]
    save_cache("cons_kc50.json", out)
    return out

# ---------------- A股解禁（东财 RPT_LIFT_STAGE, 精确数据） ----------------
TYPE_MAP = {
    "首发原股东限售股份": ("IPO股东解禁", "ipo_holder"),
    "首发战略配售股份": ("IPO战略配售解禁", "ipo_corner"),
    "首发机构配售股份": ("IPO机构配售解禁", "ipo_corner"),
    "首发一般股份": ("IPO首发一般解禁", "ipo_holder"),
    "定向增发机构配售股份": ("定增/PE配售解禁", "pe_place"),
    "定向增发股份": ("定增/PE配售解禁", "pe_place"),
    "股权激励限售股份": ("股权激励解禁", "incentive"),
    "追加承诺限售股份上市流通": ("追加承诺解禁", "extend"),
    "公开增发机构配售股份": ("公开增发配售解禁", "pe_place"),
    "股权激励期权行权": ("股权激励解禁", "incentive"),
}

def map_type(typ):
    """类型映射，支持逗号合并类型，如'首发原股东限售股份,首发战略配售股份'"""
    parts = [x.strip() for x in typ.split(",") if x.strip()]
    mapped = [TYPE_MAP.get(p, (p, "other"))[0] for p in parts]
    keys = {TYPE_MAP.get(p, ("", "other"))[1] for p in parts}
    cat = "+".join(dict.fromkeys(mapped))
    cat_key = "mixed" if len(keys) > 1 else (list(keys)[0] if keys else "other")
    return cat, cat_key

def get_a_lift(codes, days, back=31):
    """拉取过去 back 天 + 未来 days 天解禁事件。
    codes=None 表示全市场不过滤(日历页口径, 2026-12 起 A 股扩至全市场);
    传入 codes 集合则只保留这些股票(历史成分股口径, 保留兼容)。
    返回 [{code,name,date,cat,cat_key,shares_wan,ratio_total,ratio_float,mcap_wan,price}]"""
    today = dt.date.today()
    filt = f"(FREE_DATE>'{today - dt.timedelta(days=back)}')(FREE_DATE<'{today + dt.timedelta(days=days)}')"
    rows, pn = [], 1
    while True:
        for attempt in range(3):
            try:
                r = requests.get("https://datacenter-web.eastmoney.com/api/data/v1/get", headers={"Referer": "https://data.eastmoney.com/"}, params=dict(
                    sortColumns="FREE_DATE", sortTypes=1, pageSize=500, pageNumber=pn,
                    reportName="RPT_LIFT_STAGE", columns="ALL", source="WEB", client="WEB", filter=filt), timeout=30).json()
                break
            except Exception:
                if attempt == 2:
                    raise
                time.sleep(3)
        res = r.get("result")
        if not res:
            break
        rows += res["data"]
        if pn >= res["pages"]:
            break
        pn += 1
    want = set(codes) if codes is not None else None   # None=全市场, 不过滤
    out = []
    for d in rows:
        code = d["SECURITY_CODE"]
        if want is not None and code not in want:
            continue
        typ = d.get("FREE_SHARES_TYPE") or "其他"
        cat, cat_key = map_type(typ)
        # A股全市场: 沪市6/科创68, 深市0/创业30, 北交所4/8; 统一标记 "a",
        # 前端与走势抓取均按此市场分组(走势新浪源另按代码首位判交易所)。
        out.append({
            "code": code, "name": d["SECURITY_NAME_ABBR"],
            "date": (d["FREE_DATE"] or "")[:10], "type": typ, "cat": cat, "catKey": cat_key,
            "sharesWan": d.get("ABLE_FREE_SHARES"),                 # 解禁股数(万股)
            "ratioTotal": round((d.get("TOTAL_RATIO") or 0) * 100, 2),  # 占总股本%
            "ratioFloat": round((d.get("FREE_RATIO") or 0) * 100, 2),   # 占流通股%
            "mcapWan": d.get("LIFT_MARKET_CAP"),                    # 解禁市值(万元)
            "price": d.get("NEW"), "market": "a",
            "holderNum": d.get("BATCH_HOLDER_NUM") or 0,
        })
    # 批量抓取东财 RPT_LIFT_GD 解禁股东明细(含每名股东解禁股数), 还原每位股东占总股本比例并写入备注
    attach_a_holders(out, days, back)
    return out


def attach_a_holders(evs, days, back=31):
    """批量拉取东财 RPT_LIFT_GD，将每批解禁的股东名单及各自占总股本比例写入 holderDetails 与 note"""
    if not evs:
        return
    today = dt.date.today()
    lo = (today - dt.timedelta(days=back)).isoformat()
    hi = (today + dt.timedelta(days=days)).isoformat()
    filt = f"(FREE_DATE>='{lo}')(FREE_DATE<='{hi}')"
    by_key = {}
    pn = 1
    while pn <= 30:
        try:
            r = requests.get(
                "https://datacenter-web.eastmoney.com/api/data/v1/get",
                headers={"User-Agent": UA["User-Agent"], "Referer": "https://data.eastmoney.com/dxf/default.html"},
                params=dict(
                    reportName="RPT_LIFT_GD",
                    columns="SECURITY_CODE,FREE_DATE,LIMITED_HOLDER_NAME,ACTUAL_LISTED_SHARES,ADD_LISTING_SHARES,LIFT_SHARES_ALL,LIFT_HOLDER_ALL",
                    sortColumns="FREE_DATE,ACTUAL_LISTED_SHARES", sortTypes="1,-1",
                    pageSize=500, pageNumber=pn, filter=filt, source="WEB", client="WEB",
                ),
                timeout=25,
            ).json()
        except Exception:
            break
        res = r.get("result")
        if not res or not res.get("data"):
            break
        for row in res["data"]:
            c = row.get("SECURITY_CODE")
            dt_s = (row.get("FREE_DATE") or "")[:10]
            nm = (row.get("LIMITED_HOLDER_NAME") or "").strip()
            sh = row.get("ACTUAL_LISTED_SHARES") or row.get("ADD_LISTING_SHARES") or 0
            if not c or not dt_s or not nm:
                continue
            g = by_key.setdefault((c, dt_s), {"items": [], "all_num": row.get("LIFT_HOLDER_ALL") or 0, "all_sh": row.get("LIFT_SHARES_ALL") or 0})
            g["items"].append({"name": nm, "shares": float(sh)})
        if pn >= (res.get("pages") or 1):
            break
        pn += 1

    for e in evs:
        g = by_key.get((e["code"], e["date"]))
        if not g:
            if e.get("holderNum"):
                e["note"] = f"共{e['holderNum']}名限售股东（明细待公告披露）"
            continue
        # 计算总股本 = 本批解禁股数 / (占总股本比例)
        total_sh = None
        if e.get("sharesWan") and e.get("ratioTotal") and e["ratioTotal"] > 0:
            total_sh = e["sharesWan"] * 1e4 / (e["ratioTotal"] / 100.0)
        # 按股东名去重合并并按股数降序
        merged = {}
        for it in g["items"]:
            merged[it["name"]] = merged.get(it["name"], 0.0) + it["shares"]
        dets = []
        for nm, sh in sorted(merged.items(), key=lambda x: -x[1]):
            pct = round(sh / total_sh * 100, 2) if (total_sh and total_sh > 0) else None
            dets.append({"name": nm, "sharesWan": round(sh / 1e4, 2), "pct": pct})
        cnt = max(e.get("holderNum") or 0, g.get("all_num") or 0, len(dets))
        e["holderDetails"] = dets[:15]
        e["note"] = format_holder_note(dets, total_count=cnt, prefix="解禁股东: ", max_show=6)
        e["source"] = "东方财富限售解禁股东明细"

# ---------------- 港股 ----------------
def get_ggt_list():
    c = load_cache("ggt_list.json", 7)
    if c:
        return c
    h = {"User-Agent": UA["User-Agent"], "Referer": "https://www.szse.cn/szhk/hkbussiness/underlylist/"}
    rows, pno = [], 1
    while True:
        d = requests.get("https://www.szse.cn/api/report/ShowReport/data",
                         params=dict(SHOWTYPE="JSON", CATALOGID="SGT_GGTBDQD", TABKEY="tab1", PAGENO=pno, random="0.123"),
                         headers=h, timeout=15).json()
        meta, data = d[0]["metadata"], d[0]["data"]
        rows += data
        if len(rows) >= int(meta["recordcount"]):
            break
        pno += 1
    out = [{"code": r["zqdm"], "name": r["zqjc"]} for r in rows]
    save_cache("ggt_list.json", out)
    return out

def get_hk_listing_dates(codes):
    """东财港股F10上市日期(缓存持久, 上市日期不变)"""
    cache = load_cache("hk_listing.json", 3650) or {}
    todo = [c for c in codes if c not in cache]
    def one(code):
        sc = f"{code}.HK"
        try:
            r = requests.get("https://datacenter.eastmoney.com/securities/api/data/v1/get", headers={"Referer": "https://emweb.securities.eastmoney.com/"},
                             params=dict(reportName="RPT_HKF10_INFO_ORGPROFILE", columns="SECUCODE,SECURITY_NAME_ABBR,LISTING_DATE",
                                         pageSize=1, pageNumber=1, filter=f'(SECUCODE="{sc}")', source="HSF10", client="PC"), timeout=15).json()
            d = r["result"]["data"][0]
            return code, (d["LISTING_DATE"] or "")[:10]
        except Exception:
            return code, None
    with cf.ThreadPoolExecutor(8) as ex:
        for code, ld in ex.map(one, todo):
            if ld:
                cache[code] = ld
    save_cache("hk_listing.json", cache)
    return cache

def get_hk_quotes(codes):
    """腾讯港股行情: 现价/总市值(亿HKD)/总股本 —— 1小时缓存"""
    c = load_cache("hk_quotes.json", 1)
    if c:
        c = {k: v for k, v in c.items() if v.get("t") and (time.time() - v["t"]) < 3600}
    else:
        c = {}
    todo = [x for x in codes if x not in c]
    for i in range(0, len(todo), 60):
        batch = todo[i:i + 60]
        q = ",".join(f"hk{z}" for z in batch)
        try:
            txt = requests.get(f"https://qt.gtimg.cn/q={q}", headers={"User-Agent": UA["User-Agent"]}, timeout=15).content.decode("gbk", "ignore")
        except Exception:
            continue
        for m in re.finditer(r'v_hk(\d{5})="([^"]+)"', txt):
            code, f = m.group(1), m.group(2).split("~")
            try:
                c[code] = {"price": float(f[3]), "name": f[1] if len(f) > 1 else "", "mcapYi": float(f[44]) if f[44] else None, "shares": float(f[64]) if len(f) > 64 and f[64] else None, "t": time.time()}
            except Exception:
                pass
    save_cache("hk_quotes.json", c)
    return c

def add_months(d, n):
    y, m = divmod(d.month - 1 + n, 12)
    y += d.year
    m += 1
    day = min(d.day, [31, 29 if y % 4 == 0 and (y % 100 != 0 or y % 400 == 0) else 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1])
    return dt.date(y, m, day)


def get_hk_total_shares(codes):
    """东财港股F10股本结构: 最新TOTAL_SHARES(含未上市内资股), 缓存7天"""
    c = load_cache("hk_total_shares.json", 168) or {}
    todo = [x for x in codes if x not in c]
    h = {"Referer": "https://emweb.securities.eastmoney.com/"}
    for i in range(0, len(todo), 20):
        for code in todo[i:i + 20]:
            try:
                r = requests.get("https://datacenter.eastmoney.com/securities/api/data/v1/get", headers=h, params=dict(
                    reportName="RPT_HKF10_INFO_EQUITY", columns="ALL", pageSize=200, pageNumber=1,
                    filter=f'(SECUCODE="{code}.HK")', source="HSF10", client="PC"), timeout=15).json()
                rows = ((r.get("result") or {}).get("data")) or []
                if rows:
                    latest = max(rows, key=lambda x: x.get("CHANGE_DATE") or "")
                    ts = latest.get("TOTAL_SHARES")
                    if ts:
                        c[code] = int(ts)
            except Exception:
                pass
    if todo:
        save_cache("hk_total_shares.json", c)
    return c

def get_hk_lockups(ggt, listing, quotes, days, official=None, back=31):
    """港股解禁事件, 优先级: 披露易官方禁售承诺(精确) > 人工校准 > 规则推算(+6/12个月)"""
    manual = load_cache("hk_manual.json", 3650) or {}
    official = official or {}
    today = dt.date.today()
    evs = []
    for s in ggt:
        code = s["code"]
        q = quotes.get(code) or {}
        man = manual.get(code, {})
        if man.get("manualOverride") is False:
            continue
        name = s["name"] or q.get("name") or code

        # 1) 官方精确数据: 港交所配发结果公告「禁售承諾」章节
        # 公告载明的是「禁售承诺最后一天」，实际可上市流通解禁日 = 次日（遇周末顺延至周一）
        off = official.get(code)
        if off and off.get("events"):
            for oe in off["events"]:
                try:
                    lockup_end = oe["date"]
                    unlock_dt = next_weekday(dt.date.fromisoformat(lockup_end) + dt.timedelta(days=1))
                    if not (today - dt.timedelta(days=back) <= unlock_dt <= today + dt.timedelta(days=days)):
                        continue
                except Exception:
                    continue
                cats = list(dict.fromkeys(oe.get("cat", []))) if isinstance(oe.get("cat"), list) else [oe.get("cat")]
                raw_dets = oe.get("holderDetails") or []
                cleaned_dets = []
                if raw_dets:
                    for hd in raw_dets:
                        nm = hk_official.clean_holder_name(hd.get("name"))
                        if nm:
                            cleaned_dets.append({"name": nm, "shares": hd.get("shares") or 0, "pct": hd.get("pct")})
                else:
                    raw_h = [hk_official.clean_holder_name(h) for h in (oe.get("holders") or [])]
                    raw_h = [h for h in raw_h if h]
                    for idx_h, nm in enumerate(raw_h):
                        pct_h = oe.get("pct") if len(raw_h) == 1 else None
                        cleaned_dets.append({"name": nm, "shares": oe["shares"] if len(raw_h) == 1 else 0, "pct": pct_h})
                note_txt = format_holder_note(cleaned_dets, total_count=len(cleaned_dets), prefix="官方披露: ", max_show=6)
                if not note_txt:
                    note_txt = f"官方披露(禁售截止 {lockup_end})"
                evs.append({
                    "code": code, "name": name, "date": unlock_dt.isoformat(), "lockupEnd": lockup_end,
                    "listDate": listing.get(code),
                    "cat": "+".join(cats) or "锁定期届满",
                    "catKey": ("ipo_corner" if cats == ["IPO基石投资者解禁"] else ("mixed" if len(cats) > 1 else "ipo_holder")),
                    "market": "hk", "price": q.get("price"), "mcapYi": q.get("mcapYi"),
                    "sharesWan": round(oe["shares"] / 10000, 1), "est": False,
                    "ratioTotal": oe.get("pct"),
                    "mcapWan": round(oe["shares"] / 10000 * q["price"], 1) if q.get("price") else None,
                    "holderDetails": cleaned_dets[:15],
                    "note": note_txt,
                    "source": "港交所披露易配发结果公告",
                })
            continue

        # 2) 规则推算 / 人工校准
        ld = listing.get(code)
        if not ld:
            continue
        try:
            ld_ = dt.date.fromisoformat(ld)
        except Exception:
            continue
        for offset, cat, cat_key in ((6, "IPO基石投资者解禁", "ipo_corner"), (12, "控股股东/PE股东解禁", "ipo_holder")):
            ed = next_weekday(add_months(ld_, offset))
            if not (today - dt.timedelta(days=back) <= ed <= today + dt.timedelta(days=days)):
                continue
            e = {
                "code": code, "name": name, "date": ed.isoformat(), "listDate": ld,
                "cat": man.get(f"cat{offset}", cat), "catKey": man.get(f"catKey{offset}", cat_key),
                "market": "hk", "price": q.get("price"), "mcapYi": q.get("mcapYi"),
            }
            if man.get(f"date{offset}"):
                e["date"] = man[f"date{offset}"]
            if man.get(f"shares{offset}"):
                e["sharesWan"] = man[f"shares{offset}"]
                e["est"] = bool(man.get(f"est{offset}", False))
                if q.get("price"):
                    e["mcapWan"] = round(e["sharesWan"] * q["price"], 1)  # 万股×港元→万港元
            else:
                e["est"] = True                        # 规则推算, 比例未知
            if man.get(f"note{offset}"):
                e["note"] = man[f"note{offset}"]
            evs.append(e)
    return evs

# ---------------- 美股 ----------------
def get_ndx100():
    """纳斯达克100成分股 + 权重 + 市值 —— stockanalysis.com"""
    c = load_cache("cons_ndx100.json", 3)
    if c:
        return c
    h = {"User-Agent": UA["User-Agent"]}
    txt = requests.get("https://stockanalysis.com/list/nasdaq-100-stocks/", headers=h, timeout=20).text
    rows = re.findall(r'href="/stocks/([a-z.0-9]{1,8})/">([A-Z.]{1,6})</a>.*?class="slw svelte[^"]*">([^<]+)</td>', txt)
    out = [{"code": r[1], "name": r[2]} for r in rows]
    save_cache("cons_ndx100.json", out)
    return out

def get_us_quotes(tickers):
    """个股页解析现价, 1小时缓存 (仅用于有解禁事件的股票)"""
    c = load_cache("us_quotes.json", 1) or {}
    c = {k: v for k, v in c.items() if (time.time() - v.get("t", 0)) < 3600}
    for t in tickers:
        if t in c:
            continue
        try:
            txt = requests.get(f"https://stockanalysis.com/stocks/{t.lower()}/", headers={"User-Agent": UA["User-Agent"]}, timeout=20).text
            m = re.search(r"\$([0-9,]+\.[0-9]{2})", txt)
            if m:
                c[t] = {"price": float(m.group(1).replace(",", "")), "t": time.time()}
        except Exception:
            continue
    save_cache("us_quotes.json", c)
    return c

def get_us_lockups(quotes, days, back=31):
    """美股日历事件: 以近2年新上市明细库(us.json, SEC招股书核定)为主,
    叠加 us_manual.json 中的特殊解禁安排(阶梯式/提前触发), 按 (code,date) 去重。
    """
    today = dt.date.today()
    lo = today - dt.timedelta(days=back)
    hi = today + dt.timedelta(days=days)
    evs = []
    seen = set()

    # 1) 明细库: 近2年新上市美股的全部解禁批次 (字段见 build_stock_detail 事件结构)
    detail_path = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
                               "data", "stock", "us.json")
    try:
        with open(detail_path, encoding="utf-8") as f:
            detail = json.load(f)
    except Exception:
        detail = {}
    for code, v in detail.items():
        nm = v.get("n") or code
        for e in (v.get("e") or []):
            d = e[0] if isinstance(e, (list, tuple)) else None
            if not d:
                continue
            try:
                ed_raw = dt.date.fromisoformat(d)
                ed = next_weekday(ed_raw)
            except Exception:
                continue
            if not (lo <= ed <= hi):
                continue
            key = (code, d)
            if key in seen:
                continue
            seen.add(key)
            sh = e[3] if len(e) > 3 else None
            ratio = e[4] if len(e) > 4 else None
            mcap = e[5] if len(e) > 5 else None
            px = e[6] if len(e) > 6 else None
            holders_u = e[8] if len(e) > 8 and isinstance(e[8], list) else []
            note = e[9] if len(e) > 9 else None
            live_px = quotes.get(code, {}).get("price") or px
            live_mcap = round(sh * live_px, 1) if (sh and live_px) else mcap
            if holders_u:
                h_str = "、".join(str(x) for x in holders_u[:4])
                if ratio is not None and f"{ratio}%" not in h_str:
                    h_str += f"(合计{ratio}%)"
                note = f"股东: {h_str}" + (f"；{note}" if note else "")
            evs.append({
                "code": code, "name": nm, "date": ed.isoformat(),
                **({"lockupEnd": d} if ed.isoformat() != d else {}),
                "cat": (e[1] if len(e) > 1 else "IPO锁定期届满"),
                "catKey": (e[2] if len(e) > 2 else "ipo_holder"), "market": "us",
                "price": live_px,
                "sharesWan": sh, "mcapWan": live_mcap, "ratioTotal": ratio,
                "est": bool(note and ("推算" in note or "估算" in note)),
                "note": note, "source": "SEC 424B4 招股书",
            })

    # 2) 手工特殊安排覆盖/补充 (优先级更高)
    manual = load_cache("us_manual.json", 3650) or {}
    for t, m in manual.items():
        for e in m.get("events", []):
            ed = next_weekday(dt.date.fromisoformat(e["date"]))
            if lo <= ed <= hi:
                q = quotes.get(t, {})
                rec = {
                    "code": t, "name": m.get("name", t), "date": ed.isoformat(), "cat": e["cat"],
                    "catKey": e.get("catKey", "other"), "market": "us", "price": q.get("price"),
                    "sharesWan": e.get("sharesWan"),
                    "mcapWan": (round(e["sharesWan"] * q["price"], 1) if e.get("sharesWan") and q.get("price") else e.get("mcapUsdWan")),
                    "ratioTotal": e.get("ratioTotal"), "est": e.get("est", True),
                    "note": e.get("note"), "source": e.get("source"),
                }
                key = (t, e["date"])
                if key in seen:
                    evs = [x for x in evs if not (x["code"] == t and x["date"] == e["date"])]
                seen.add(key)
                evs.append(rec)
    return evs


def fill_missing_ratios(evs, hk_total_shares=None):
    """官方解禁股数精确但占比缺失(多类股东合并时公告占比不适用):
    优先用东财股本结构最新总股本(含未上市内资股), 兜底用 总市值/现价 反推"""
    hk_total_shares = hk_total_shares or {}
    for r in evs:
        if r.get("ratioTotal") is not None or not r.get("sharesWan"):
            continue
        total_shares = None
        if r.get("market") == "hk":
            total_shares = hk_total_shares.get(r["code"])
        if not total_shares:
            price, mcap = r.get("price"), r.get("mcapYi")
            if r.get("market") == "a" or not price or not mcap:
                continue
            total_shares = mcap * 1e8 / price      # 亿港元 / 港元 = 总股本
        if total_shares > 0:
            r["ratioTotal"] = round(min(r["sharesWan"] * 1e4 / total_shares * 100, 100), 2)
    # 同步补齐港股 holderDetails 中缺失的单户持股比例，并刷新备注展示
    for r in evs:
        if r.get("market") != "hk" or not r.get("holderDetails"):
            continue
        ts = hk_total_shares.get(r["code"])
        if not ts and r.get("price") and r.get("mcapYi"):
            ts = r["mcapYi"] * 1e8 / r["price"]
        changed = False
        for hd in r["holderDetails"]:
            if hd.get("pct") is None and hd.get("shares") and ts and ts > 0:
                hd["pct"] = round(min(hd["shares"] / ts * 100, 100), 2)
                changed = True
        if changed or any(hd.get("pct") is not None for hd in r["holderDetails"]):
            r["note"] = format_holder_note(r["holderDetails"], total_count=len(r["holderDetails"]), prefix="官方披露: ", max_show=6)

# ---------------- 走势迷你图(前复权 + 成交额 + 连续性校验) ----------------
KLINE_UA = {"User-Agent": UA["User-Agent"], "Referer": "https://quote.eastmoney.com/"}


def _clean_kline_continuity(rows, max_gap_days=45):
    """剔除代码复用导致的跨年历史断裂段（如 2015 年退市旧股数据拼接 2026 年新股）"""
    if not rows or len(rows) < 2:
        return rows or []
    rows = sorted(rows, key=lambda x: x["d"])
    cut = 0
    for k in range(len(rows) - 1, 0, -1):
        try:
            d1 = dt.date.fromisoformat(rows[k]["d"])
            d0 = dt.date.fromisoformat(rows[k - 1]["d"])
            if (d1 - d0).days > max_gap_days:
                cut = k
                break
        except Exception:
            continue
    return rows[cut:]


def _adjust_residual_splits(rows):
    """兜底前复权: 仅当备用源未复权且出现标准整数倍拆/合股跳变时自动前复权"""
    if not rows or len(rows) < 3:
        return rows
    factors = [2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 40, 50, 100]
    events = []
    for i in range(1, len(rows)):
        p0, p1 = rows[i - 1]["c"], rows[i]["c"]
        if not (p0 > 0 and p1 > 0):
            continue
        r = p1 / p0
        if not (r <= 0.45 or r >= 2.2):
            continue
        f_raw = (1.0 / r) if r <= 0.45 else r
        best = min(factors, key=lambda n: abs(f_raw - n) / n)
        if abs(f_raw - best) / best <= 0.06:
            events.append((i, (1.0 / best) if r <= 0.45 else float(best)))
    if not events:
        return rows
    out = [dict(x) for x in rows]
    for idx, mult in events:
        for k in range(idx):
            out[k]["c"] = round(out[k]["c"] * mult, 4)
    return out


def _spark_em(secid, n=50):
    """东方财富真前复权日K (fqt=1), 同时返回成交额 amt(元), 正确处理拆股/合股/送转/分红"""
    try:
        r = requests.get(
            "https://push2his.eastmoney.com/api/qt/stock/kline/get",
            params={"secid": secid, "fields1": "f1,f2,f3,f4,f5,f6",
                    "fields2": "f51,f52,f53,f54,f55,f56,f57,f58",
                    "klt": "101", "fqt": "1", "beg": "0", "end": "20500101", "lmt": str(n)},
            headers=KLINE_UA, timeout=15,
        ).json()
        ks = ((r.get("data") or {}).get("klines")) or []
        out = []
        for s in ks:
            p = s.split(",")
            if len(p) >= 7:
                try:
                    out.append({"d": p[0], "c": float(p[2]), "amt": float(p[6])})
                except Exception:
                    pass
        return _clean_kline_continuity(out)
    except Exception:
        return []


def _spark_sina(sym, n=50):
    """A股日K兜底(新浪, 辅以拆合股检测)"""
    try:
        r = requests.get("https://quotes.sina.com.cn/cn/api/jsonp_v2.php/var%20_=/CN_MarketDataService.getKLineData",
                         params={"symbol": sym, "scale": 240, "ma": "no", "datalen": n},
                         headers={"User-Agent": UA["User-Agent"], "Referer": "https://finance.sina.com.cn/"}, timeout=15).text
        m = re.search(r"\((\[.*\])\)", r, re.S)
        if not m:
            return []
        rows = [{"d": a["day"], "c": float(a["close"]), "amt": float(a["volume"]) * float(a["close"])} for a in json.loads(m.group(1))]
        return _adjust_residual_splits(_clean_kline_continuity(rows))
    except Exception:
        return []


def _spark_tencent(sym, n=50):
    """港股/美股日K兜底(腾讯前复权 + 连续性校验)"""
    try:
        r = requests.get("https://proxy.finance.qq.com/ifzqgtimg/appstock/app/fqkline/get",
                         params={"param": f"{sym},day,,,{n},qfq"},
                         headers={"User-Agent": UA["User-Agent"], "Referer": "https://gu.qq.com/"}, timeout=15)
        if r.text.lstrip().startswith("<"):
            return []
        d = (r.json().get("data") or {}).get(sym, {})
        arr = d.get("qfqday") or d.get("day") or []
        rows = [{"d": x[0], "c": float(x[2]), "amt": (float(x[5]) * float(x[2]) if len(x) >= 6 else 0.0)} for x in arr if len(x) >= 3]
        return _adjust_residual_splits(_clean_kline_continuity(rows))
    except Exception:
        return []


def _spark_sa(t, n=50):
    """美股兜底: stockanalysis.com 复权历史日K"""
    try:
        r = requests.get(f"https://stockanalysis.com/api/symbol/s/{t}/history",
                         params={"range": "6M", "period": "Daily"},
                         headers={"User-Agent": UA["User-Agent"], "Referer": "https://stockanalysis.com/"}, timeout=15)
        data = ((r.json() or {}).get("data")) or []
        out = [{"d": x["t"], "c": float(x.get("a") or x["c"]), "amt": float(x.get("v") or 0) * float(x["c"])}
               for x in data if x.get("t") and x.get("c")]
        out.sort(key=lambda x: x["d"])
        return _clean_kline_continuity(out[-n:])
    except Exception:
        return []


def _spark_cache_load():
    return load_cache("sparks.json", 3650) or {}


def _spark_cache_save(c):
    save_cache("sparks.json", c)


def attach_sparks(evs, back=31, n=30):
    """为全部事件补充: 近 n 个交易日前复权收盘序列、20日日均成交额倍数(adtMult);
    已解禁的再算「解禁前一交易日收盘 → 最新收盘」涨跌幅(含解禁当日涨跌, 严格校验日期连续性)"""
    today = dt.date.today()
    t0 = today.isoformat()
    def _m(e):
        return "a" if e.get("market") in ("a", "cyb", "kcb") else e.get("market")
    todo = {}
    for e in evs:
        todo.setdefault((_m(e), e["code"]), None)
    if not todo:
        return evs
    sc = _spark_cache_load()
    stale = set()

    def fetch_one(item):
        mkt, code = item
        rows = []
        if mkt == "a":
            secid = ("1." if code[0] == "6" else "0.") + code
            rows = _spark_em(secid, n + 15)
            if not rows:
                pre = "sz" if code[0] in "03" else ("sh" if code[0] == "6" else "bj")
                rows = _spark_sina(pre + code, n + 15)
        elif mkt == "hk":
            rows = _spark_em("116." + code, n + 15) or _spark_tencent("hk" + code, n + 15)
        else:
            for pfx in ("105", "106", "107"):
                rows = _spark_em(f"{pfx}.{code}", n + 15)
                if len(rows) >= 5:
                    break
            if len(rows) < 5:
                rows = _spark_sa(code, n + 15) or _spark_tencent("us" + code + ".OQ", n + 15) or _spark_tencent("us" + code + ".N", n + 15)
        return item, rows

    with cf.ThreadPoolExecutor(8) as ex:
        for (mkt, code), rows in ex.map(fetch_one, list(todo.keys())):
            if rows:
                sc[f"{mkt}|{code}"] = {"t": t0, "rows": rows}
            else:
                c = sc.get(f"{mkt}|{code}")
                if c and c.get("rows"):
                    try:
                        if (today - dt.date.fromisoformat(c["t"])).days <= 3:
                            rows = _clean_kline_continuity(c["rows"])
                            stale.add((mkt, code))
                    except Exception:
                        pass
            todo[(mkt, code)] = rows or []
    _spark_cache_save(sc)

    for e in evs:
        rows = todo.get((_m(e), e["code"]))
        if not rows:
            continue
        e["spark"] = [[r["d"], round(r["c"], 2)] for r in rows[-n:]]
        # 20日日均成交额 (万元本币) & 解禁消化倍数 (解禁市值 / 20日日均成交额)
        amts = [r["amt"] for r in rows[-20:] if r.get("amt") and r["amt"] > 0]
        if len(amts) >= 5:
            adt_wan = (sum(amts) / len(amts)) / 1e4
            if adt_wan > 0:
                e["adtWan"] = round(adt_wan, 1)
                if e.get("mcapWan"):
                    e["adtMult"] = round(e["mcapWan"] / adt_wan, 1)
        # 解禁日(或其后首个交易日) = 事件当日; 基准价 = 其前一交易日收盘
        i = next((k for k, r in enumerate(rows) if r["d"] >= e["date"]), None)
        if i is None or i < 1 or not rows[-1]["c"]:
            continue
        # 校验日期连续性: 避免跨年旧数据或长期停牌造成假涨跌
        try:
            d_ev = dt.date.fromisoformat(e["date"])
            d_i = dt.date.fromisoformat(rows[i]["d"])
            d_prev = dt.date.fromisoformat(rows[i - 1]["d"])
            if (d_i - d_ev).days > 10 or (d_i - d_prev).days > 15:
                continue
        except Exception:
            continue
        base = rows[i - 1]["c"]          # 解禁前最后一个交易日收盘
        if not base or base <= 0:
            continue
        e["px0"] = round(base, 2)        # 基准价
        e["pxT"] = round(rows[i]["c"], 2)  # 解禁当日收盘
        e["retLock"] = round((rows[-1]["c"] / base - 1) * 100, 2)
        e["retD0"] = round((rows[i]["c"] / base - 1) * 100, 2)   # 解禁当日涨跌
        if (_m(e), e["code"]) in stale:
            e["sparkStale"] = True
    return evs


# ---------------- main ----------------
def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--window", type=int, default=70, help="向前看多少天")
    ap.add_argument("--back", type=int, default=31, help="回看多少天(过去解禁复盘)")
    ap.add_argument("--outdir", default=os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "data"))
    args = ap.parse_args()

    import new_listings   # 港股近2年新股发现(明细库同口径)

    # A股: 全市场解禁(2026-12 起扩至全市场, 与策略回测口径对齐)。
    # 不再限制创业板指/科创50成分; 东财 RPT_LIFT_STAGE 全市场抓取, 天然含近2年新股。
    a = get_a_lift(None, args.window, args.back)
    n_a_codes = len({e["code"] for e in a})
    print(f"[A股] 全市场解禁事件 {len(a)} 条 / {n_a_codes} 只")

    ggt = get_ggt_list()
    # 港股: 港股通 + 近2年新上市(剔除ETF/SPAC), 覆盖非港股通次新股
    new_hk = new_listings.discover_hk(days=730)
    hk_by = {s["code"]: s for s in ggt}
    for x in new_hk:
        hk_by.setdefault(x["code"], {"code": x["code"], "name": x.get("name") or x["code"]})
    hk_universe = list(hk_by.values())
    print(f"[港股] 港股通 {len(ggt)} + 新股 {len(new_hk)} = {len(hk_universe)} 只")
    listing = get_hk_listing_dates([s["code"] for s in hk_universe])
    for x in new_hk:
        if x["code"] not in listing:
            listing[x["code"]] = x["listDate"]
    quotes = get_hk_quotes([s["code"] for s in hk_universe])
    official = hk_official.fetch_official_lockups(hk_universe, listing)
    n_off = sum(1 for v in official.values() if v.get("events"))
    print(f"[港股官方] {n_off} 只已解析披露易禁售承诺")
    hk = get_hk_lockups(hk_universe, listing, quotes, args.window, official, args.back)
    print(f"[港股] 解禁事件 {len(hk)} 条")

    us_manual = load_cache("us_manual.json", 3650) or {}
    usq = get_us_quotes(list(us_manual.keys()))
    us = get_us_lockups(usq, args.window, args.back)
    print(f"[美股] 近2年新上市明细库解禁事件 {len(us)} 条")

    hk_ts = get_hk_total_shares([r["code"] for r in hk])
    print(f"[总股本] 东财股本结构命中 {len(hk_ts)}/{len(set(r['code'] for r in hk))} 只")
    fill_missing_ratios(hk + us, hk_ts)
    n_ratio = sum(1 for r in hk + us if r.get("ratioTotal") is not None)
    print(f"[占比] 港股+美股 {len(hk)+len(us)} 条中 {n_ratio} 条有占比")

    print("[走势] 补充过去一个月解禁个股K线...")
    attach_sparks(a + hk + us, args.back)
    n_sp = sum(1 for e in a + hk + us if e.get("spark"))
    print(f"[走势] {n_sp} 条已带走势数据")

    data = {
        "meta": {
            "generatedAt": dt.datetime.now().strftime("%Y-%m-%d %H:%M"),
            "generatedDate": dt.date.today().isoformat(),
            "windowDays": args.window,
            "pastDays": args.back,
            "coverage": {
                "a": f"A股全市场({n_a_codes}只, 东财限售解禁明细, 含沪深主板/创业/科创/北交所)",
                "hk": f"港股通全部 {len(ggt)} 只 + 近2年新上市 {len(new_hk)} 只",
                "us": f"近2年新上市美股(SEC 424B4招股书核定, 剔除ETF/SPAC/增发)",
            },
            "sources": "A股:东方财富限售解禁明细(精确); 港股:披露易配发结果公告禁售承诺(精确)+上市日规则推算; 美股:SEC EDGAR 424B4最终招股书原文核定(剔除ETF/SPAC/增发)",
        },
        "a": a, "hk": hk, "us": us,
    }
    os.makedirs(args.outdir, exist_ok=True)
    out = os.path.join(args.outdir, "lockup-data.json")
    with open(out, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False)
    print(f"[done] -> {out}")

if __name__ == "__main__":
    main()
