#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
解禁交易策略回测 (A股 / 港股 / 美股, 近5年)
- 事件研究: 解禁日前后 CAR 曲线 (相对市场基准)
- 因子分组: 解禁类型 × 解禁规模占比 × 个股市值 × 解禁前涨跌幅 × 量能(换手)
- 网格搜索最优策略: 事前规避 / 事后抄底 / 事前做空, 输出胜率·平均收益·样本数
- 对未来一周解禁个股套用最优策略 → 预计影响/跌幅范围/交易方向/持有期限
用法: python3 backtest.py --outdir ../../data
"""
import argparse, bisect, datetime as dt, json, os, re, sys, time
import concurrent.futures as cf
import requests

HERE = os.path.dirname(os.path.abspath(__file__))
CACHE = os.path.join(HERE, "cache")
os.makedirs(CACHE, exist_ok=True)
sys.path.insert(0, HERE)
from hk_official import parse_lockup_section, summarize, get_stock_id  # noqa

UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120"}
UA_EM = {"User-Agent": "Mozilla/5.0 Chrome/120", "Referer": "https://data.eastmoney.com/"}
UA_EMW = {"User-Agent": "Mozilla/5.0 Chrome/120", "Referer": "https://emweb.securities.eastmoney.com/"}


def load(fn, ttl_hours=None):
    p = os.path.join(CACHE, fn)
    if os.path.exists(p):
        if ttl_hours is None or (time.time() - os.path.getmtime(p)) < ttl_hours * 3600:
            try:
                return json.load(open(p))
            except Exception:
                return None
    return None


def save(fn, obj):
    with open(os.path.join(CACHE, fn), "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False)



def next_weekday(d):
    while d.weekday() >= 5:
        d += dt.timedelta(days=1)
    return d

def adjust_splits(rows):
    """检测并前复权未复权日K中的拆股/合股/高送转跳变（保护历史回测不受不复权断崖污染）"""
    if not rows or len(rows) < 3:
        return rows
    factors = [1.2, 1.3, 1.4, 1.5, 1.6, 1.8, 2, 2.5, 3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 40, 50, 100]
    events = []
    for i in range(1, len(rows)):
        p0, p1 = rows[i - 1]["c"], rows[i]["c"]
        if not (p0 > 0 and p1 > 0):
            continue
        r = p1 / p0
        if not (r <= 0.55 or r >= 2.2):
            continue
        f_raw = (1.0 / r) if r <= 0.55 else r
        best = min(factors, key=lambda n: abs(f_raw - n) / n)
        if abs(f_raw - best) / best <= 0.05:
            events.append((i, (1.0 / best) if r <= 0.55 else float(best)))
    if not events:
        return rows
    out = [dict(x) for x in rows]
    for idx, mult in events:
        for k in range(idx):
            out[k]["c"] = round(out[k]["c"] * mult, 4)
    return out

def _em_a_kline(sym, start, end):
    """东方财富A股前复权日K (fqt=1, volume=手->股)"""
    code = sym[2:] if sym[:2] in ("sh", "sz", "bj") else sym
    secid = ("1." if code[0] == "6" else "0.") + code
    r = requests.get("https://push2his.eastmoney.com/api/qt/stock/kline/get",
                     params={"secid": secid, "fields1": "f1,f2,f3,f4,f5,f6",
                             "fields2": "f51,f52,f53,f54,f55,f56,f57,f58,f59,f60,f61",
                             "klt": "101", "fqt": "1",
                             "beg": start.replace("-", ""), "end": end.replace("-", "")},
                     headers={**UA_EM, "Referer": "https://quote.eastmoney.com/"}, timeout=20)
    ks = ((r.json().get("data") or {}).get("klines")) or []
    out = []
    for row in ks:
        p = row.split(",")
        try:
            out.append({"d": p[0], "c": float(p[2]), "v": float(p[5]) * 100.0})
        except Exception:
            pass
    return out

def add_months(d, m):
    y = d.year + (d.month - 1 + m) // 12
    mo = (d.month - 1 + m) % 12 + 1
    day = min(d.day, [31, 29 if y % 4 == 0 and (y % 100 != 0 or y % 400 == 0) else 28,
                      31, 30, 31, 30, 31, 31, 30, 31, 30, 31][mo - 1])
    return dt.date(y, mo, day)


# ---------------- K线 ----------------
# 美股: 腾讯对美股指数(纳指综合 usIXIC)不提供历史K线, 只返回最新1天 → 用纳指100ETF(QQQ)作代理
BENCH = {"a": "sh000300", "hk": "hkHSI", "us": "usQQQ"}


KLINE_UA = {"User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126 Safari/537.36",
            "Referer": "https://gu.qq.com/"}


def _tencent_kline(sym, start, end, count=800):
    """web.ifzq.gtimg.cn 前复权日K, 3次重试+退避; 美股自动补交易所后缀"""
    cands = [sym]
    if sym.startswith("us") and "." not in sym:
        cands = [sym + ".OQ", sym + ".N"]
    out = []
    # 两个腾讯K线域名互为备份: 大批量抓取时其中一个可能限流, 轮换提高港股命中率
    hosts = ["https://proxy.finance.qq.com/ifzqgtimg/appstock/app/fqkline/get",
             "https://web.ifzq.gtimg.cn/appstock/app/fqkline/get"]
    for s in cands:
        for host in hosts:
            for attempt in range(2):
                try:
                    r = requests.get(host,
                                     params={"param": f"{s},day,{start},{end},{count},qfq"},
                                     headers=KLINE_UA, timeout=20)
                    data = r.text
                    if data.lstrip().startswith("<"):       # 反爬挑战页 → 换域名
                        break
                    j = r.json()
                    d = j.get("data", {}).get(s, {})
                    arr = d.get("qfqday") or d.get("day") or []
                    for row in arr:  # [date, open, close, high, low, volume(手/股)]
                        try:
                            out.append({"d": row[0], "c": float(row[2]), "v": float(row[5])})
                        except Exception:
                            pass
                    if out:
                        return out
                except Exception:
                    time.sleep(1.2 * (attempt + 1))
    return out


TENCENT_DOWN = False          # 反爬熔断: 触发后本进程内跳过腾讯接口


def _sa_kline(sym, start, end):
    """stockanalysis.com 历史日K (美股兜底源, 腾讯被反爬时启用); 'a'=复权收盘"""
    t = sym[2:] if sym.startswith("us") else sym
    r = requests.get(f"https://stockanalysis.com/api/symbol/s/{t}/history",
                     params={"range": "5Y", "period": "Daily"},
                     headers={"User-Agent": "Mozilla/5.0 Chrome/126", "Referer": "https://stockanalysis.com/"},
                     timeout=20)
    data = ((r.json() or {}).get("data")) or []
    out = [{"d": x["t"], "c": float(x.get("a") or x["c"]), "v": float(x.get("v") or 0)}
           for x in data if x.get("t") and x.get("c")]
    out.sort(key=lambda x: x["d"])
    return [x for x in out if start <= x["d"] <= end]


def _sina_kline(sym, start, end):
    """新浪A股日K(不复权, volume=股), datalen可达1300根覆盖5年"""
    n = 1400
    r = requests.get("https://quotes.sina.com.cn/cn/api/jsonp_v2.php/var%20_=/CN_MarketDataService.getKLineData",
                     params={"symbol": sym, "scale": 240, "ma": "no", "datalen": n},
                     headers={**UA, "Referer": "https://finance.sina.com.cn/"}, timeout=25).text
    m = re.search(r"\((\[.*\])\)", r, re.S)
    if not m:
        return []
    arr = json.loads(m.group(1))
    out = [{"d": a["day"], "c": float(a["close"]), "v": float(a["volume"])} for a in arr]
    d0 = dt.date.fromisoformat(start)
    return [x for x in out if x["d"] >= start and x["d"] <= end]


def _em_hk_kline(sym, start, end):
    """东方财富港股前复权日K (secid=116.xxxxx)。
    CI runner 出口 IP 上腾讯 K线整体不可达, 东财是港股主源; 腾讯仅作本地/备用。"""
    code = sym[2:] if sym.startswith("hk") else sym          # hk00700 -> 00700
    r = requests.get("https://push2his.eastmoney.com/api/qt/stock/kline/get",
                     params={"secid": f"116.{code}",
                             "fields1": "f1,f2,f3,f4,f5,f6",
                             "fields2": "f51,f52,f53,f54,f55,f56,f57,f58,f59,f60,f61",
                             "klt": "101", "fqt": "1",
                             "beg": start.replace("-", ""), "end": end.replace("-", "")},
                     headers={**UA_EM, "Referer": "https://quote.eastmoney.com/"}, timeout=20)
    j = r.json()
    ks = ((j.get("data") or {}).get("klines")) or []
    out = []
    for row in ks:
        p = row.split(",")
        try:
            out.append({"d": p[0], "c": float(p[2]), "v": float(p[5])})
        except Exception:
            pass
    return out


def _kline_span(sym, start, end):
    """腾讯: 跨度>1100自然日时分两段抓取合并(800根上限)"""
    d0, d1 = dt.date.fromisoformat(start), dt.date.fromisoformat(end)
    if (d1 - d0).days <= 1100:
        return _tencent_kline(sym, start, end)
    mid1 = (d0 + dt.timedelta(days=900)).isoformat()
    mid2 = (d0 + dt.timedelta(days=880)).isoformat()
    rows = _tencent_kline(sym, start, mid1)
    seen = {r["d"] for r in rows}
    for r in _tencent_kline(sym, mid2, end):
        if r["d"] not in seen:
            rows.append(r)
    rows.sort(key=lambda r: r["d"])
    return rows


def kline_market(sym, mkt, start, end):
    """按市场缓存的日K线, 空结果不缓存。
    A股: 新浪(主)+腾讯(备); 港股: 已缓存长期有效+东财(主)+腾讯(备); 美股: 腾讯+stockanalysis兜底。
    港股已缓存的历史日K一旦抓取成功即长期复用: 回测只需解禁日前后的历史价格, 无需最近1日;
    这样即便 CI runner 网络临时不可用也不会让港股样本归零(网络恢复时东财会刷新缓存)。"""
    key = f"kline2_{mkt}_{sym}.json"
    c_any = load(key) or {}                              # 不带TTL, 供抓取失败时兜底
    yest = (dt.date.fromisoformat(end) - dt.timedelta(days=1)).isoformat()
    if mkt == "hk":
        # 港股: 缓存有数据就直接复用(历史K线不会变), 不再因end落后而重抓
        hit = c_any.get("full") or None
    else:
        hit = c_any.get("full") if (c_any.get("end") or "") >= yest else None   # 1天容差: 特征计算不依赖当日
    if hit:
        return hit
    global TENCENT_DOWN
    rows = []
    if mkt == "a":
        try:
            rows = _em_a_kline(sym, start, end)
        except Exception:
            rows = []
        if not rows:
            try:
                rows = adjust_splits(_sina_kline(sym, start, end))
            except Exception:
                rows = []
        if not rows and not TENCENT_DOWN:
            try:
                rows = _kline_span(sym, start, end)
                rows = [{**r, "v": r["v"] * 100} for r in rows]   # 腾讯A股量=手 → 股
            except Exception:
                rows = []
    elif mkt == "hk":
        # 东财(主, CI可用) → 腾讯(备, 本地可用)
        try:
            rows = _em_hk_kline(sym, start, end)
        except Exception:
            rows = []
        if not rows and not TENCENT_DOWN:
            try:
                rows = _kline_span(sym, start, end)
            except Exception:
                rows = []
    elif not TENCENT_DOWN:
        try:
            rows = _kline_span(sym, start, end)
        except Exception:
            rows = []
    if not rows and mkt == "us":       # 腾讯失败/熔断 → stockanalysis 兜底
        try:
            rows = _sa_kline(sym, start, end)
        except Exception:
            rows = []
    if rows:                       # 空结果不缓存, 下次重试
        save(key, {"end": end, "full": rows})
        return rows
    return c_any.get("full") or []   # 抓取失败(反爬/超时): 回退旧缓存, 避免基准或个股整体缺失


def peer_bench(rows_list):
    """同池等权基准: 每只样本股以自身首个交易日收盘归一(=1), 逐日横截面等权平均。
    相比大盘指数(沪深300/恒指/QQQ), 可消除"中小盘·次新股 vs 大盘"的风格差;
    不做逐日再平衡, 避免高波动个股的再平衡拖累。返回 [{"d":date,"c":level}]。"""
    acc = {}
    for rows in rows_list:
        if not rows:
            continue
        base = rows[0]["c"]
        if not base or base <= 0:
            continue
        for r in rows:
            c = r["c"]
            if c and c > 0:
                acc.setdefault(r["d"], []).append(c / base)
    out = []
    for d in sorted(acc):
        v = acc[d]
        if len(v) >= 20:                      # 样本过少的日子不参与
            out.append({"d": d, "c": sum(v) / len(v)})
    return out


def closes_map(rows):
    return {r["d"]: r["c"] for r in rows}, rows


# ---------------- 事件数据集 ----------------
TYPE_A = {
    "首发原股东限售股份": ("IPO原始股东解禁", "ipo_holder"),
    "首发机构配售股份": ("IPO战略配售解禁", "ipo_corner"),
    "首发一般股份": ("IPO首发一般解禁", "ipo_corner"),
    "定向增发机构配售股份": ("定增机构配售解禁", "pe_place"),
    "定向增发股份": ("定增解禁", "pe_place"),
    "股权激励限售股份": ("股权激励解禁", "incentive"),
    "追加承诺限售股份上市流通": ("承诺追加解禁", "other"),
    "公开增发机构配售股份": ("公开增发配售解禁", "pe_place"),
}


def _latest_a_cache():
    try:
        fs = [f for f in os.listdir(CACHE) if f.startswith("a_events_") and f.endswith(".json")]
    except Exception:
        return None
    if not fs:
        return None
    f = max(fs, key=lambda x: os.path.getmtime(os.path.join(CACHE, x)))
    return load(f, None)


def build_a_events(start_iso, end_iso):
    """东财 RPT_LIFT_STAGE 全市场解禁事件 (含流通股本/解禁前后涨跌幅参考字段)"""
    key = f"a_events_{start_iso}_{end_iso}.json"
    hit = load(key, 24)
    if hit is not None:
        return hit
    evs, pn = [], 1
    while True:
        res = None
        for attempt in range(4):                 # 东财偶发超时 → 重试
            try:
                r = requests.get("https://datacenter-web.eastmoney.com/api/data/v1/get", headers=UA_EM, params=dict(
                    sortColumns="FREE_DATE", sortTypes=1, pageSize=500, pageNumber=pn,
                    reportName="RPT_LIFT_STAGE", columns="ALL", source="WEB", client="WEB",
                    filter=f"(FREE_DATE>='{start_iso}')(FREE_DATE<='{end_iso}')"), timeout=30).json()
                res = r.get("result")
                break
            except Exception as ex:
                print(f"  [A股] 第{pn}页重试{attempt+1}/4: {type(ex).__name__}", flush=True)
                time.sleep(3 * (attempt + 1))
        if res is None:                          # 彻底失败 → 用最近一次缓存兜底
            cached = _latest_a_cache()
            if cached:
                print(f"  [A股] 抓取失败, 回退最近缓存 {len(cached)} 条", flush=True)
                return cached
            return evs
        if not res:
            break
        for d in res["data"]:
            t = d.get("FREE_SHARES_TYPE") or ""
            cat = TYPE_A.get(t)
            if not cat:
                cat = ("其他解禁", "other")
            shares_wan = (d.get("ABLE_FREE_SHARES") or d.get("CURRENT_FREE_SHARES") or 0)
            if shares_wan <= 0:
                continue
            evs.append({
                "code": d["SECURITY_CODE"], "name": d.get("SECURITY_NAME_ABBR", ""),
                "date": d["FREE_DATE"][:10], "cat": cat[0], "catKey": cat[1],
                "sharesWan": float(shares_wan),
                "mcapWan": float(d.get("LIFT_MARKET_CAP") or 0),          # 解禁市值(万)
                "ratioTotal": round((d.get("TOTAL_RATIO") or 0) * 100, 2),
                "ratioFloat": round((d.get("FREE_RATIO") or 0) * 100, 2),  # 占流通股%
                "floatWan": float(d.get("CURRENT_FREE_SHARES") or 0),      # 流通股本(万)
                "b20": d.get("B20_ADJCHRATE"),                              # 解禁前20日涨跌幅%
            })
        if pn >= res["pages"]:
            break
        pn += 1
    save(key, evs)
    return evs


def build_hk_ipos(start_iso, end_iso):
    """披露易按月扫描「配發結果」公告 → 近5年IPO名单 (code, 上市日≈公告日)"""
    key = f"hk_ipos_{start_iso}_{end_iso}.json"
    hit = load(key, 720)
    if hit:
        return hit
    out = {}
    d0 = dt.date.fromisoformat(start_iso)
    d1 = dt.date.fromisoformat(end_iso)
    cur = dt.date(d0.year, d0.month, 1)
    while cur <= d1:
        frm = cur.strftime("%Y%m%d")
        nxt = add_months(cur, 1) - dt.timedelta(days=1)
        to = min(nxt, d1).strftime("%Y%m%d")
        try:
            r = requests.get("https://www1.hkexnews.hk/search/titleSearchServlet.do", headers=UA, params=dict(
                sortDir=0, sortByOptions="DateTime", category=0, market="SEHK", documentType=-1,
                fromDate=frm, toDate=to, title="配發結果", searchType=0,
                t1code=-2, t2Gcode=-2, t2code=-2, t3code=-2, lang="ZH", stockId=-1), timeout=30).json()
            for row in json.loads(r.get("result") or "[]"):
                code = row.get("STOCK_CODE", "")
                title = row.get("TITLE", "")
                if not code or "修訂" in title or "更正" in title:
                    continue
                dte = dt.datetime.strptime(row["DATE_TIME"], "%d/%m/%Y %H:%M").date().isoformat()
                if code not in out or dte < out[code]:   # 取最早公告≈上市日
                    out[code] = dte
        except Exception:
            pass
        cur = add_months(cur, 1)
    ipos = [{"code": c.zfill(5), "listDate": d} for c, d in sorted(out.items(), key=lambda x: x[1])]
    save(key, ipos)
    return ipos


def hk_official_events(ipos, today):
    """逐IPO下载配发结果公告, 解析禁售承诺 → 精确解禁事件 (复用hk_official解析器)"""
    key = "hk_bt_official.json"
    out = {k: v for k, v in (load(key) or {}).items() if v}   # 仅缓存成功, 失败自动重试
    todo = [s for s in ipos if not out.get(s["code"])]
    if todo:
        def dl(s):
            code = s["code"]
            try:
                sid = get_stock_id(code)
                if not sid:
                    return code, []
                frm = (dt.date.fromisoformat(s["listDate"]) - dt.timedelta(days=15)).strftime("%Y%m%d")
                to = (dt.date.fromisoformat(s["listDate"]) + dt.timedelta(days=10)).strftime("%Y%m%d")
                r = requests.get("https://www1.hkexnews.hk/search/titleSearchServlet.do", headers=UA, params=dict(
                    sortDir=0, sortByOptions="DateTime", category=0, market="SEHK", stockId=sid,
                    documentType=-1, fromDate=frm, toDate=to, title="配發結果", searchType=0,
                    t1code=-2, t2Gcode=-2, t2code=-2, t3code=-2, lang="ZH"), timeout=25).json()
                rows = json.loads(r.get("result") or "[]")
                if not rows:       # 中文标题未命中 → 英文"Allotment Results"兜底
                    r = requests.get("https://www1.hkexnews.hk/search/titleSearchServlet.do", headers=UA, params=dict(
                        sortDir=0, sortByOptions="DateTime", category=0, market="SEHK", stockId=sid,
                        documentType=-1, fromDate=frm, toDate=to, title="Allotment Results", searchType=0,
                        t1code=-2, t2Gcode=-2, t2code=-2, t3code=-2, lang="EN"), timeout=25).json()
                    rows = json.loads(r.get("result") or "[]")
                urls = ["https://www1.hkexnews.hk" + x["FILE_LINK"] for x in rows
                        if x.get("FILE_TYPE") == "PDF" and "配發結果" in (x.get("SHORT_TEXT", "") + x.get("TITLE", ""))]
                best = None
                for k, url in enumerate(urls[:3]):
                    pdf = os.path.join(CACHE, f"hkbt_{code}_{k}.pdf")
                    if not os.path.exists(pdf):
                        rr = requests.get(url, headers=UA, timeout=40)
                        rr.raise_for_status()
                        open(pdf, "wb").write(rr.content)
                    try:
                        evs = summarize(parse_lockup_section(pdf))
                    except Exception:
                        continue
                    if evs and (best is None or len(evs) > len(best)):
                        best = evs
                return code, best or []
            except Exception:
                return code, []
        done = 0
        with cf.ThreadPoolExecutor(6) as ex:
            for code, evs in ex.map(dl, todo):
                out[code] = evs
                done += 1
                if done % 15 == 0:
                    save(key, out)
                    print(f"  [HK官方] {done}/{len(todo)}", flush=True)
        save(key, out)
    return out


def build_hk_events(ipos, official, today, start_d=None, end_d=None):
    start_d = start_d or dt.date.fromisoformat("2000-01-01")
    end_d = end_d or today + dt.timedelta(days=10)
    """港股解禁事件: 官方禁售承诺优先, 规则推算兜底(+6基石/+12控股股东)"""
    evs = []
    for s in ipos:
        code, ld = s["code"], s["listDate"]
        ld_ = dt.date.fromisoformat(ld)
        off = official.get(code) or []
        if off:
            for oe in off:
                ed = next_weekday(dt.date.fromisoformat(oe["date"]) + dt.timedelta(days=1))
                if start_d <= ed <= end_d:
                    evs.append({"code": code, "name": code, "date": ed.isoformat(), "listDate": ld,
                                "cat": "+".join(dict.fromkeys(oe["cat"])) or "锁定期届满",
                                "catKey": ("ipo_corner" if oe["cat"] == ["IPO基石投资者解禁"]
                                           else ("mixed" if len(oe["cat"]) > 1 else "ipo_holder")),
                                "sharesWan": round(oe["shares"] / 1e4, 1),
                                "ratioTotal": oe.get("pct"), "official": True})
            continue
        for m, cat, ck in ((6, "IPO基石投资者解禁", "ipo_corner"), (12, "控股股东/PE股东解禁", "ipo_holder")):
            ed = next_weekday(add_months(ld_, m))
            if start_d <= ed <= end_d:
                evs.append({"code": code, "name": code, "date": ed.isoformat(), "listDate": ld,
                            "cat": cat, "catKey": ck, "official": False})
    return evs


def _sa_ipo_rows(year):
    """stockanalysis.com/ipos/{year}/ 表行: (sym, name, ipo_date, prices)"""
    r = requests.get(f"https://stockanalysis.com/ipos/{year}/", headers=UA, timeout=25)
    out = []
    for tr in re.findall(r'<tr class="svelte-1d4pvu5">(.*?)</tr>', r.text, re.S):
        d = re.search(r'<td class="svelte-1d4pvu5">((?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) \d{1,2}, \d{4})</td>', tr)
        s = re.search(r'href="/stocks/([a-z.0-9]{1,8})/">([A-Z.]{1,6})</a>', tr)
        n = re.search(r'class="slw[^"]*">([^<]+)</td>', tr)
        if d and s:
            try:
                dte = dt.datetime.strptime(d.group(1), "%b %d, %Y").date()
            except Exception:
                continue
            out.append({"code": s[1], "name": (n.group(1) if n else s[1]), "listDate": dte.isoformat()})
    return out


def build_us_events(start_iso, today, end_d=None):
    end_d = end_d or today + dt.timedelta(days=10)
    """美股解禁事件: IPO+180天惯例锁定期为主;
    - 事件按"解禁日落窗"过滤(上市日在窗口前的IPO, 其解禁日落在窗内也纳入, 2021年扩样)
    - us_manual.json 手工登记的特殊解禁安排(阶梯式/提前触发/非180天)覆盖默认事件
    - SPAC(名含Acquisition)剔除"""
    y0, y1 = int(start_iso[:4]), today.year
    ipos, cache = [], load("us_bt_ipos.json") or {}
    for y in range(y0, y1 + 1):
        rows = cache.get(str(y)) or cache.get(y) or []      # JSON key 是字符串
        if not rows:                       # 未缓存或上次抓取失败 → 重试, 空结果不落盘
            rows = _sa_ipo_rows(y)
            if rows:
                cache[str(y)] = rows
                save("us_bt_ipos.json", cache)
        ipos += rows
    ipos = [x for x in ipos if "Acquisition" not in x["name"]]
    ipos = list({x["code"]: x for x in ipos}.values())
    evs = {}
    for s in ipos:
        ed = next_weekday(dt.date.fromisoformat(s["listDate"]) + dt.timedelta(days=180))
        if dt.date.fromisoformat(start_iso) <= ed <= end_d:
            evs[(s["code"], ed.isoformat())] = {"code": s["code"], "name": s["name"], "date": ed.isoformat(),
                                                "listDate": s["listDate"], "cat": "IPO锁定期届满(180天)",
                                                "catKey": "ipo_holder", "official": False}
    # 特殊解禁安排覆盖默认180天(如 SpaceX 阶梯式: 财报档/滚动释放/180天分批)
    manual = load("us_manual.json") or {}
    for code, m in manual.items():
        for k in [k for k in evs if k[0] == code]:     # 手工登记的股票: 用特殊安排替换默认180天事件
            del evs[k]
        list_d = next((x["listDate"] for x in ipos if x["code"] == code), "")
        for e in m.get("events", []):
            try:
                if not (dt.date.fromisoformat(start_iso) <= dt.date.fromisoformat(e["date"]) <= end_d):
                    continue
            except Exception:
                continue
            evs[(code, e["date"])] = {"code": code, "name": m.get("name", code), "date": e["date"],
                                      "listDate": list_d or e["date"],
                                      "cat": e.get("cat", "特殊解禁安排"), "catKey": e.get("catKey", "other"),
                                      "sharesWan": e.get("sharesWan"), "ratioTotal": e.get("ratioTotal"),
                                      "note": e.get("note"), "official": True}
    return list(evs.values())


# ---------------- 事件特征与收益 ----------------
def event_stats(rows, ev_date, bench_rows=None, is_hk=False, total_shares=None):
    """给定K线与事件日, 计算收益特征。

    收益口径: 基准价 = 解禁日(T0)前一交易日收盘, 因此 d0/d5/d20/d40 都从解禁当天开始算,
    包含解禁当日涨跌(旧版本以 T0 收盘为基准, 漏掉了解禁当天的冲击)。
    传入 bench_rows 时额外输出相对基准的超额收益 x0/x5/x10/x20/x40 与超额回撤 dd20x。
    """
    if not rows:
        return None
    dates = [r["d"] for r in rows]
    if ev_date not in dates:
        after = [d for d in dates if d >= ev_date]
        if not after:
            return None
        ev_date = after[0]                    # 解禁日非交易日 → 顺延
    i = dates.index(ev_date)
    if i < 20 or i + 45 > len(dates):      # 需完整前20后45交易日窗口
        return None
    cs = [r["c"] for r in rows]
    b0 = i - 1                             # 基准: 解禁前一交易日收盘

    def ret(a, b):
        return (cs[b] / cs[a] - 1) * 100

    def maxdd(a, b):
        peak, dd = cs[a], 0.0
        for c in cs[a:b + 1]:
            peak = max(peak, c)
            dd = min(dd, c / peak - 1)
        return dd * 100

    out = {
        "i": i,
        "pre5": ret(i - 5, b0),               # T-5→T-1
        "runup20": ret(i - 20, b0),           # T-20→T-1 (用于事后策略)
        "preRunup20": ret(i - 25, i - 5) if i >= 25 else ret(0, i - 5),  # T-25→T-5 (严格事前特征，无前视偏差)
        "d0": ret(b0, i),                     # 解禁当日(相对前一日收盘)
        "d5": ret(b0, i + 5), "d10": ret(b0, i + 10),
        "d20": ret(b0, i + 20) if i + 20 < len(cs) else None,
        "d40": ret(b0, i + 40) if i + 40 < len(cs) else None,
        "dd20": maxdd(b0, min(i + 20, len(cs) - 1)),
        "px": cs[b0],                         # 基准价(解禁前一交易日收盘)
    }

    # ---- 相对基准的超额收益(按日期对齐, 缺失日取之前最近交易日) ----
    if bench_rows:
        bdates = [r["d"] for r in bench_rows]
        bmap = {r["d"]: r["c"] for r in bench_rows}

        def bclose(d):
            c = bmap.get(d)
            if c:
                return c
            k = bisect.bisect_right(bdates, d) - 1
            return bmap[bdates[k]] if k >= 0 else None

        base_b = bclose(dates[b0])

        def xret(b):
            if not base_b or b >= len(cs):
                return None
            cb = bclose(dates[b])
            if not cb:
                return None
            return ret(b0, b) - (cb / base_b - 1) * 100

        def xdd(a, b):
            if not base_b:
                return None
            peak, dd = 0.0, 0.0
            for k in range(a, b + 1):
                cb = bclose(dates[k])
                if not cb:
                    return None
                v = (cs[k] / cs[b0] - 1) - (cb / base_b - 1)
                peak = max(peak, v)
                dd = min(dd, v - peak)
            return dd * 100

        out.update({"x0": xret(i), "x5": xret(i + 5), "x10": xret(i + 10),
                    "x20": xret(i + 20), "x40": xret(i + 40),
                    "dd20x": xdd(b0, min(i + 20, len(cs) - 1))})

    out["hit20"] = out["d20"] is not None
    # 量能: 事件后5日均量 / 前20日均量
    v = [r["v"] for r in rows]
    v20 = sum(v[i - 20:i]) / 20
    out["volspike"] = (sum(v[i:i + 5]) / 5) / v20 if v20 > 0 else None
    return out


# ---------------- 主流程 ----------------
def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--outdir", default=os.path.join(HERE, "..", "data"))
    ap.add_argument("--years", type=int, default=5)
    args = ap.parse_args()
    today = dt.date.today()
    start = (today - dt.timedelta(days=365 * args.years)).isoformat()
    end = (today - dt.timedelta(days=75)).isoformat()          # 留出事后观察窗
    print(f"[回测区间] {start} ~ {end}", flush=True)

    # ---- A股 ----
    a_evs = build_a_events(start, end)
    a_codes = sorted({e["code"] for e in a_evs})
    print(f"[A股] {len(a_evs)}条事件 / {len(a_codes)}只股票", flush=True)

    # ---- 港股 ----
    # 扫描窗口前移12个月: 窗口起点前上市的IPO, 其+6/+12个月解禁日可能落在回测窗内 (扩样)
    ipos = build_hk_ipos((dt.date.fromisoformat(start) - dt.timedelta(days=370)).isoformat(),
                         (today - dt.timedelta(days=80)).isoformat())
    # 合并统一新股发现(近2年, 已剔除ETF/SPAC), 覆盖非港股通/缓存缺失的新股
    try:
        import new_listings
        nl_hk = new_listings.discover_hk(days=730, verbose=False)
        have = {str(x["code"]).zfill(5) for x in ipos}
        for x in nl_hk:
            c = str(x["code"]).zfill(5)
            if c not in have:
                ipos.append({"code": c, "listDate": x["listDate"]})
                have.add(c)
    except Exception as e:
        print(f"[港股] 新股合并跳过: {repr(e)[:100]}", flush=True)
    print(f"[港股] {len(ipos)}只IPO(扫描窗口较回测窗前移1年+近2年新股)", flush=True)
    official = hk_official_events(ipos, today)
    n_off = sum(1 for v in official.values() if v)
    hk_evs = build_hk_events(ipos, official, today)
    print(f"[港股] {len(hk_evs)}条事件 (官方精确 {n_off}只IPO)", flush=True)

    # ---- 美股 ----
    us_evs = build_us_events(start, today)
    # 剔除 SPAC / ETF / 老股增发 (统一口径)
    try:
        import new_listings
        us_evs = [e for e in us_evs
                  if not new_listings._is_spac(e.get("name") or "")
                  and not new_listings._is_etf_us(e.get("name") or "")]
    except Exception:
        pass
    print(f"[美股] {len(us_evs)}条事件", flush=True)

    # ---- 拉取K线 ----
    need = {}
    for e in a_evs:
        need.setdefault(("a", e["code"]), "sz" if e["code"][0] in "03" else "sh")
    for e in hk_evs:
        need.setdefault(("hk", e["code"]), "hk")
    for e in us_evs:
        need.setdefault(("us", e["code"]), "us")
    ks = start
    ke = today.isoformat()

    def fetch(item):
        (mkt, code), pfx = item
        sym = pfx + code
        rows = kline_market(sym, mkt, ks, ke)
        return item, rows

    prices = {}
    items = list(need.items())
    print(f"[K线] 拉取 {len(items)} 只 × 5年日K...", flush=True)
    done = 0
    with cf.ThreadPoolExecutor(8) as ex:
        for item, rows in ex.map(fetch, items):
            (mkt_k, code_k) = item[0]
            prices[(mkt_k, code_k)] = rows
            done += 1
            if done % 200 == 0:
                print(f"  [K线] {done}/{len(items)}", flush=True)
    # 基准: 各市场同池等权(消除大小盘风格差); 取不到样本时回退大盘指数
    bench_rows = {}
    for m in ("a", "hk", "us"):
        rl = [r for (mk, _), r in prices.items() if mk == m and r]
        bench_rows[m] = peer_bench(rl) if len(rl) >= 30 else kline_market(BENCH[m], m, ks, ke)
        print(f"  [基准] {m}: 同池等权 {len(rl)} 只", flush=True)
    print(f"[K线] 完成 (A股命中 {sum(1 for (m,_),r in prices.items() if m=='a' and r)})", flush=True)

    # ---- 事件特征 ----
    events = []
    for mkt, evs in (("a", a_evs), ("hk", hk_evs), ("us", us_evs)):
        for e in evs:
            rows = prices.get((mkt, e["code"]))
            st = event_stats(rows, e["date"], bench_rows.get(mkt))
            if not st:
                continue
            e2 = dict(e)
            e2["market"] = mkt
            e2.update({k: (round(v, 2) if isinstance(v, float) else v) for k, v in st.items() if k != "i"})
            events.append(e2)
    print(f"[事件] 有效样本 {len(events)} (A股 {sum(1 for e in events if e['market']=='a')}, "
          f"港股 {sum(1 for e in events if e['market']=='hk')}, 美股 {sum(1 for e in events if e['market']=='us')})", flush=True)
    save("bt_events.json", events)
    print("[done] events -> cache/bt_events.json", flush=True)


if __name__ == "__main__":
    main()
