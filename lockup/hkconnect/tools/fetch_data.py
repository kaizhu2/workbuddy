#!/usr/bin/env python3
"""港股通持股看板 - 统一增量数据抓取 (供 GitHub Actions 每日运行)

输出 (全部写入仓库 data/):
  1) data/daily/YYYY-MM-DD.json  : 港股通每日持股明细 (东财 RPT_MUTUAL_HOLD_DET)
  2) data/price/CODE.json        : 个股前复权收盘价 (腾讯K线, 增量补全到最新)
  3) data/short/daily.json       : 港股每日沽空 (东财 sellshort.html, 按日期)
  4) data/short/si.json          : 港股淡仓 short interest (SFC 每周五 CSV)

设计: 以仓库现有 series.json 的最后日期为基准, 只抓增量; 已缓存自动跳过。
单源失败不影响整体, 全部带重试。
"""
import json, os, sys, time, datetime, re, csv, io, urllib.request, urllib.parse, glob
from concurrent.futures import ThreadPoolExecutor, as_completed

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from price_adjust import adjust_close  # 合股/拆股复权修正

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))   # .../lockup/hkconnect
DATA = os.path.join(ROOT, "data")
DAILY = os.path.join(DATA, "daily")
HKEX = os.path.join(DATA, "hkex")
PRICE = os.path.join(DATA, "price")
SHORT = os.path.join(DATA, "short")
for d in (DAILY, HKEX, PRICE, SHORT):
    os.makedirs(d, exist_ok=True)

UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"}
TODAY = datetime.date.today()


def get(url, tries=4, timeout=45):
    last = None
    for a in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=timeout) as r:
                return r.read()
        except Exception as e:
            last = e
            time.sleep(1.2 * (a + 1))
    raise RuntimeError(str(last))


def weekdays(start, end):
    d = start
    while d <= end:
        if d.weekday() < 5:
            yield d
        d += datetime.timedelta(days=1)


def series_last_date():
    try:
        j = json.load(open(os.path.join(DATA, "series.json")))
        return datetime.date.fromisoformat(j["dates"][-1])
    except Exception:
        return TODAY - datetime.timedelta(days=10)


# ---------------- 1) 港股通持股增量 ----------------
HOLD_FIELDS = ["MUTUAL_TYPE", "HOLD_DATE", "SECUCODE", "SECURITY_CODE",
               "HOLD_SHARES", "HOLD_SHARES_RATIO", "INDUSTRY", "SECURITY_NAME_ABBR", "CLOSE_PRICE"]


def fetch_holding_day(d):
    """东财 RPT_MUTUAL_STOCK_HOLDRANKS (含 HOLD_SHARES + MUTUAL_TYPE),
    pageSize=100 规避大响应 IncompleteRead; 只留 MUTUAL_TYPE=002(港股通)。"""
    ds = d.isoformat()
    cache = os.path.join(DAILY, ds + ".json")
    marker = cache + ".empty"
    if os.path.exists(cache):
        return "cached"
    if os.path.exists(marker):
        try:
            n_retry = int(open(marker).read().strip() or "0")
        except Exception:
            n_retry = 0
        if n_retry >= HKEX_MAX_EMPTY_RETRY:
            return "skip"
    else:
        n_retry = 0
    filt = f"(HOLD_DATE='{ds}')"
    rows, page = [], 1
    while True:
        url = ("https://datacenter-web.eastmoney.com/api/data/v1/get?"
               "reportName=RPT_MUTUAL_STOCK_HOLDRANKS&columns=ALL&source=WEB&client=WEB"
               f"&sortColumns=SECUCODE&sortTypes=1&pageNumber={page}&pageSize=100"
               f"&filter={urllib.parse.quote(filt)}")
        try:
            j = json.loads(get(url, tries=5, timeout=30).decode("utf-8"))
        except Exception as e:
            print(f"[holding] {ds} page {page} fetch fail: {e}", flush=True)
            return "fail"
        res = j.get("result")
        if not res or not res.get("data"):
            break
        rows.extend(res["data"])
        if page >= res.get("pages", 1):
            break
        page += 1
    slim = [{k: r.get(k) for k in HOLD_FIELDS} for r in rows if r.get("MUTUAL_TYPE") == "002"]
    if not slim:
        open(marker, "w").write(str(n_retry + 1))
        return "empty"
    json.dump(slim, open(cache, "w"), ensure_ascii=False, separators=(",", ":"))
    return "ok"


def run_holdings():
    start = series_last_date() - datetime.timedelta(days=3)   # 回看3天防遗漏/修订
    ok = empty = 0
    for d in weekdays(start, TODAY):
        try:
            st = fetch_holding_day(d)
            if st == "ok": ok += 1
            elif st == "empty": empty += 1
        except Exception as e:
            print(f"[holding] FAIL {d}: {e}", flush=True)
    print(f"[holding] ok={ok} empty={empty}", flush=True)


# ---------------- 1b) HKEX 全量持股(含ETF) ----------------
# 东财口径不含 ETF; ETF 数据只能来自港交所披露易「沪港通及深港通持股纪录」。
HKEX_URL = "https://www3.hkexnews.hk/sdw/search/mutualmarket_c.aspx?t=hk"
HKEX_MAX_EMPTY_RETRY = 6   # .empty 最多重试次数, 超过则视为非交易日永久跳过


def fetch_hkex_day(d):
    """抓取港交所披露易某日港股通全量持股(含ETF), 写入 data/hkex/YYYY-MM-DD.json。
    格式与历史一致: [{"c":代码5位, "n":名称, "s":持股数, "p":持股比例%}, ...]"""
    ds = d.isoformat()
    cache = os.path.join(HKEX, ds + ".json")
    marker = cache + ".empty"
    if os.path.exists(cache):
        return "cached"
    if os.path.exists(marker):
        # 读取已重试次数, 超限则跳过(节假日/非披露日)
        try:
            n_retry = int(open(marker).read().strip() or "0")
        except Exception:
            n_retry = 0
        if n_retry >= HKEX_MAX_EMPTY_RETRY:
            return "skip"
    else:
        n_retry = 0

    body = urllib.parse.urlencode({
        "__EVENTTARGET": "btnSearch", "__EVENTARGUMENT": "",
        "__VIEWSTATEGENERATOR": "EC4ACD6F",
        "txtShareholdingDate": d.strftime("%Y/%m/%d"),
        "sortBy": "stockcode", "sortDirection": "asc",
        "originalShareholdingDate": d.strftime("%Y/%m/%d"),
    }).encode()
    try:
        raw = get_hkex(body)
        html = raw.decode("utf-8", "ignore")
    except Exception as e:
        print(f"[hkex] {ds} fetch fail: {e}", flush=True)
        open(marker, "w").write(str(n_retry + 1))
        return "fail"

    def cell(td):
        m = re.search(r"mobile-list-body[^>]*>(.*?)</div>", td, re.S)
        s = m.group(1) if m else td
        return re.sub(r"<[^>]+>", "", s).replace("&nbsp;", " ").strip()

    rows = []
    for tr in re.findall(r"<tr[^>]*>(.*?)</tr>", html, re.S):
        tds = re.findall(r"<td[^>]*>(.*?)</td>", tr, re.S)
        if len(tds) < 4:
            continue
        raw_code = cell(tds[0]).replace(" ", "")
        if not re.fullmatch(r"\d{1,5}", raw_code):
            continue
        code = raw_code.zfill(5)
        if code.startswith("8") or code.startswith("9"):
            continue
        shares = int(cell(tds[2]).replace(",", "") or "0") or 0
        pct = float(cell(tds[3]).replace("%", "").replace(",", "") or "0") or 0.0
        rows.append({"c": code, "n": cell(tds[1]), "s": shares, "p": round(pct, 4)})

    if not rows:
        open(marker, "w").write(str(n_retry + 1))
        return "empty"
    if os.path.exists(marker):
        os.remove(marker)
    json.dump(rows, open(cache, "w"), ensure_ascii=False, separators=(",", ":"))
    return "ok"


def get_hkex(body, tries=4, timeout=45):
    last = None
    for a in range(tries):
        try:
            req = urllib.request.Request(HKEX_URL, data=body, headers={
                **UA, "Content-Type": "application/x-www-form-urlencoded"})
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return r.read()
        except Exception as e:
            last = e
            time.sleep(1.2 * (a + 1))
    raise RuntimeError(str(last))


def run_hkex():
    start = series_last_date() - datetime.timedelta(days=5)  # 回看5天防遗漏/修订
    ok = empty = cached = 0
    for d in weekdays(start, TODAY):
        try:
            st = fetch_hkex_day(d)
            if st == "ok": ok += 1
            elif st == "empty": empty += 1
            elif st == "cached": cached += 1
        except Exception as e:
            print(f"[hkex] FAIL {d}: {e}", flush=True)
    print(f"[hkex] ok={ok} empty={empty} cached={cached}", flush=True)


# ---------------- 2) 收盘价增量 ----------------
def all_codes():
    codes = set()
    try:
        codes.update(json.load(open(os.path.join(DATA, "meta.json")))["stocks"] and
                     [m["c"] for m in json.load(open(os.path.join(DATA, "meta.json")))["stocks"]])
    except Exception:
        pass
    # 从持股增量补充
    for f in glob.glob(os.path.join(DAILY, "*.json")):
        for r in json.load(open(f)):
            c = r.get("SECUCODE", "")[:5]
            if c:
                codes.add(c)
    return sorted(codes)


def fetch_price(code):
    cache = os.path.join(PRICE, code + ".json")
    url = f"https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param=hk{code},day,2024-12-20,2026-12-31,800,qfq"
    try:
        j = json.loads(get(url, tries=3).decode())
        d = j.get("data", {}).get(f"hk{code}", {})
        days = d.get("qfqday") or d.get("day") or []
        if not days:
            return code, 0
        out = [[x[0], float(x[2])] for x in days]
        # 腾讯 qfq 对部分合股未回溯调整历史价 -> 补做前复权, 避免虚假跳涨污染收益标签
        out, _ = adjust_close(out)
        json.dump(out, open(cache, "w"))
        return code, len(out)
    except Exception as e:
        return code, -1


def run_prices():
    codes = all_codes()
    print(f"[price] universe {len(codes)}", flush=True)
    # 只更新最近日期缺失的代码: 检查缓存尾日期是否 >= series 末日
    last = series_last_date().isoformat()
    todo = []
    for c in codes:
        f = os.path.join(PRICE, c + ".json")
        try:
            rows = json.load(open(f))
            if rows and rows[-1][0] >= last:
                continue
        except Exception:
            pass
        todo.append(c)
    print(f"[price] todo {len(todo)}", flush=True)
    ok = 0
    with ThreadPoolExecutor(max_workers=8) as ex:
        futs = [ex.submit(fetch_price, c) for c in todo]
        for fut in as_completed(futs):
            _, n = fut.result()
            if n > 0: ok += 1
    print(f"[price] refreshed {ok}/{len(todo)}", flush=True)


# ---------------- 3) 每日沽空 (东财 sellshort) ----------------
def parse_short_page(html):
    out = []
    for m in re.finditer(r"<tr[^>]*>(.*?)</tr>", html, re.S):
        tds = re.findall(r"<td[^>]*>(.*?)</td>", m.group(1), re.S)
        if len(tds) < 10:
            continue
        txt = [re.sub(r"<[^>]+>", "", x).replace("&nbsp;", " ").strip() for x in tds]
        if not re.fullmatch(r"\d{5}", txt[1]):
            continue
        def num(s):
            s = s.replace(",", "")
            mm = re.match(r"(-?[\d.]+)万", s)
            if mm: return float(mm.group(1)) * 1e4
            mm = re.match(r"(-?[\d.]+)亿", s)
            if mm: return float(mm.group(1)) * 1e8
            try: return float(s)
            except Exception: return None
        out.append({"c": txt[1], "n": txt[2], "qty": num(txt[4]), "amt": num(txt[6]),
                    "to": num(txt[7]), "ratio": num(txt[8].replace("%", "")), "d": txt[9]})
    return out


def fetch_short_day(ds):
    url = f"https://hk.eastmoney.com/sellshort.html?code=&sdate={ds}&edate={ds}"
    html = get(url, tries=3).decode("utf-8", "ignore")
    rows = parse_short_page(html)
    pages = set(int(x) for x in re.findall(r'sellshort_(\d+)\.html\?code=', html))
    last = max(pages) if pages else 1
    for pg in range(2, last + 1):
        h = get(f"https://hk.eastmoney.com/sellshort_{pg}.html?code=&sdate={ds}&edate={ds}",
                tries=3).decode("utf-8", "ignore")
        rows.extend(parse_short_page(h))
        time.sleep(0.1)
    return rows


def short_codes():
    """候选: meta 中市值相关个股 + 每日沽空已出现的 code"""
    codes = set()
    try:
        for m in json.load(open(os.path.join(DATA, "meta.json")))["stocks"]:
            if m["t"] == "stock":
                codes.add(m["c"])
    except Exception:
        pass
    return sorted(codes)


def fetch_short_code(code, start, end):
    """按个股抓近 N 个月沽空, 返回 {date: {...}}"""
    import re as _re
    def parse(h):
        out = {}
        for m in _re.finditer(r"<tr[^>]*>(.*?)</tr>", h, _re.S):
            tds = _re.findall(r"<td[^>]*>(.*?)</td>", m.group(1), _re.S)
            if len(tds) < 10: continue
            txt = [_re.sub(r"<[^>]+>", "", x).replace("&nbsp;", " ").strip() for x in tds]
            if not _re.fullmatch(r"\d{5}", txt[1]): continue
            def num(s):
                s = s.replace(",", "")
                mm = _re.match(r"(-?[\d.]+)万", s)
                if mm: return float(mm.group(1)) * 1e4
                mm = _re.match(r"(-?[\d.]+)亿", s)
                if mm: return float(mm.group(1)) * 1e8
                try: return float(s)
                except Exception: return None
            out[txt[9]] = {"qty": num(txt[4]), "amt": num(txt[6]),
                           "to": num(txt[7]), "ratio": num(txt[8].replace("%", ""))}
        return out
    url = (f"https://hk.eastmoney.com/sellshort.html?code={code}"
           f"&sdate={start}&edate={end}")
    h = get(url, tries=3, timeout=25).decode("utf-8", "ignore")
    res = parse(h)
    pages = set(int(x) for x in _re.findall(rf'sellshort_(\d+)\.html\?code={code}', h))
    for pg in range(2, max(pages) if pages else 1):
        u = (f"https://hk.eastmoney.com/sellshort_{pg}.html?code={code}"
             f"&sdate={start}&edate={end}")
        res.update(parse(get(u, tries=3, timeout=25).decode("utf-8", "ignore")))
    return res


def run_short_daily():
    import threading
    cache = os.path.join(SHORT, "daily_bycode.json")
    try:
        data = json.load(open(cache))
    except Exception:
        data = {"codes": {}, "asof": None}
    codes = short_codes()
    start = (TODAY - datetime.timedelta(days=200)).isoformat()
    end = TODAY.isoformat()
    todo = [c for c in codes if c not in data.get("codes", {})]
    print(f"[short] codes={len(codes)} todo={len(todo)}", flush=True)
    lock = threading.Lock()
    def save():
        data["asof"] = end
        json.dump(data, open(cache, "w"), ensure_ascii=False, separators=(",", ":"))
    def work(code):
        try: return code, fetch_short_code(code, start, end), None
        except Exception as e: return code, None, str(e)
    done = 0
    with ThreadPoolExecutor(max_workers=16) as ex:
        for fut in as_completed([ex.submit(work, c) for c in todo]):
            code, rows, err = fut.result()
            if err or rows is None:
                with lock: data.setdefault("codes", {})[code] = {}   # 标记已试, 避免重试
                continue
            with lock:
                data.setdefault("codes", {})[code] = rows
                done += 1
                if done % 25 == 0: save()
    save()
    print(f"[short] fetched {done} codes, asof={end}", flush=True)


# ---------------- 4) 周度淡仓 (SFC CSV) ----------------
def fridays(start, end):
    d = start
    while d <= end:
        if d.weekday() == 4: yield d
        d += datetime.timedelta(days=1)


def si_url(d):
    return ("https://www.sfc.hk/-/media/EN/pdf/spr/"
            f"{d.year}/{d.month:02d}/{d.day:02d}/"
            f"Short_Position_Reporting_Aggregated_Data_{d.strftime('%Y%m%d')}.csv")


def run_short_interest():
    cache = os.path.join(SHORT, "si.json")
    try:
        data = json.load(open(cache))
    except Exception:
        data = {"weeks": [], "rows": {}}
    have = set(data.get("weeks", []))
    start = TODAY - datetime.timedelta(days=560)
    todo = [d for d in fridays(start, TODAY) if d.isoformat() not in have]
    print(f"[si] todo {len(todo)} weeks", flush=True)
    for d in todo:
        ds = d.isoformat()
        try:
            txt = get(si_url(d), tries=3).decode("utf-8-sig", "ignore")
            rows = list(csv.DictReader(io.StringIO(txt)))
            if not rows: continue
            recs = []
            for r in rows:
                code = (r.get("Stock Code") or "").strip().zfill(5)
                sh = (r.get("Aggregated Reportable Short Positions (Shares)") or "0").replace(",", "")
                hkd = (r.get("Aggregated Reportable Short Positions (HK$)") or "0").replace(",", "")
                try: sh, hkd = float(sh), float(hkd)
                except Exception: continue
                recs.append({"c": code, "sh": sh, "hkd": hkd})
            data.setdefault("rows", {})[ds] = recs
            if ds not in data["weeks"]: data["weeks"].append(ds)
            time.sleep(0.15)
        except Exception as e:
            print(f"[si] skip {ds}: {e}", flush=True)
    data["weeks"] = sorted(data.get("weeks", []))
    data["asof"] = data["weeks"][-1] if data["weeks"] else None
    json.dump(data, open(cache, "w"), ensure_ascii=False, separators=(",", ":"))
    print(f"[si] weeks={len(data['weeks'])} asof={data['asof']}", flush=True)


if __name__ == "__main__":
    which = sys.argv[1] if len(sys.argv) > 1 else "all"
    if which in ("all", "holding"): run_holdings()
    if which in ("all", "holding", "hkex"): run_hkex()
    if which in ("all", "price"): run_prices()
    if which in ("all", "short"): run_short_daily()
    if which in ("all", "si"): run_short_interest()
    print("FETCH DONE", flush=True)
