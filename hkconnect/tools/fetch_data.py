#!/usr/bin/env python3
"""港股通持股看板 - 统一增量数据抓取 (供 GitHub Actions 每日运行)

输出 (全部写入仓库 data/):
  1) data/daily/YYYY-MM-DD.json  : 港股通每日持股明细 (东财 RPT_MUTUAL_STOCK_HOLDRANKS)
  1b) data/hkex/YYYY-MM-DD.json  : 港交所披露易全量持股含 ETF (mutualmarket_c.aspx)
  2) data/price/CODE.json        : 个股前复权收盘价 (腾讯港股专用 hkfqkline/get + 兜底拆合股校验)
  3) data/short/daily_bycode.json: 港股每日沽空 (东财 sellshort.html, 按日全市场增量 + 新股回补)
  4) data/short/si.json          : 港股淡仓 short interest (SFC 每周五 CSV)

设计: 统一按香港/北京时间 (UTC+8) 判定交易日; 已缓存自动跳过; 单源失败不影响整体, 全部带重试。
"""
import json, os, sys, time, datetime, re, csv, io, urllib.request, urllib.parse, glob
from concurrent.futures import ThreadPoolExecutor, as_completed

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from price_adjust import adjust_close  # 合股/拆股兜底复权修正

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))   # .../hkconnect
DATA = os.path.join(ROOT, "data")
DAILY = os.path.join(DATA, "daily")
HKEX = os.path.join(DATA, "hkex")
PRICE = os.path.join(DATA, "price")
SHORT = os.path.join(DATA, "short")
for d in (DAILY, HKEX, PRICE, SHORT):
    os.makedirs(d, exist_ok=True)

UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"}
HKT = datetime.timezone(datetime.timedelta(hours=8))
NOW_HKT = datetime.datetime.now(HKT)
TODAY = NOW_HKT.date()
PRICE_END = f"{TODAY.year + 1}-12-31"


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


def latest_local_holding_date():
    """取 data/hkex 与 data/daily 已抓取文件的最大日期 (避免 price 总是滞后 series.json 一天)。"""
    best = series_last_date()
    for folder in (HKEX, DAILY):
        for f in glob.glob(os.path.join(folder, "????-??-??.json")):
            base = os.path.basename(f)[:10]
            try:
                d = datetime.date.fromisoformat(base)
                if d > best:
                    best = d
            except ValueError:
                pass
    return best


# ---------------- 1) 港股通持股增量 ----------------
HOLD_FIELDS = ["MUTUAL_TYPE", "HOLD_DATE", "SECUCODE", "SECURITY_CODE",
               "HOLD_SHARES", "HOLD_SHARES_RATIO", "INDUSTRY", "SECURITY_NAME_ABBR", "CLOSE_PRICE"]
HKEX_MAX_EMPTY_RETRY = 6   # .empty 最多重试次数, 超过则视为非交易日永久跳过


def fetch_holding_day(d):
    """东财 RPT_MUTUAL_STOCK_HOLDRANKS (含 HOLD_SHARES + MUTUAL_TYPE),
    pageSize=100 规避大响应 IncompleteRead; 只留 MUTUAL_TYPE=002(港股通)。"""
    ds = d.isoformat()
    cache = os.path.join(DAILY, ds + ".json")
    marker = cache + ".empty"
    if os.path.exists(cache):
        if os.path.exists(marker):
            try:
                os.remove(marker)
            except OSError:
                pass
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
        # 当日尚未披露时不计入永久重试上限，避免误把交易日标死
        if d < TODAY:
            open(marker, "w").write(str(n_retry + 1))
        return "empty"
    if os.path.exists(marker):
        try:
            os.remove(marker)
        except OSError:
            pass
    json.dump(slim, open(cache, "w"), ensure_ascii=False, separators=(",", ":"))
    return "ok"


def run_holdings():
    start = latest_local_holding_date() - datetime.timedelta(days=3)   # 回看3天防遗漏/修订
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


def fetch_hkex_day(d):
    """抓取港交所披露易某日港股通全量持股(含ETF), 写入 data/hkex/YYYY-MM-DD.json。
    格式与历史一致: [{"c":代码5位, "n":名称, "s":持股数, "p":持股比例%}, ...]"""
    ds = d.isoformat()
    cache = os.path.join(HKEX, ds + ".json")
    marker = cache + ".empty"
    if os.path.exists(cache):
        if os.path.exists(marker):
            try:
                os.remove(marker)
            except OSError:
                pass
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
        if d < TODAY:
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
        # HKEX T日持股于次日早盘前披露，当日未出不计入永久重试上限
        if d < TODAY:
            open(marker, "w").write(str(n_retry + 1))
        return "empty"
    if os.path.exists(marker):
        try:
            os.remove(marker)
        except OSError:
            pass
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
    start = latest_local_holding_date() - datetime.timedelta(days=5)  # 回看5天防遗漏/修订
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


# ---------------- 2) 收盘价增量 (港股专用前复权 hkfqkline/get) ----------------
def all_codes():
    codes = set()
    try:
        meta = json.load(open(os.path.join(DATA, "meta.json")))
        for m in meta.get("stocks", []):
            if m.get("c"):
                codes.add(m["c"])
    except Exception:
        pass
    # 从东财与 HKEX 最新持股增量补充(含新增 ETF 与新纳入个股)
    for f in sorted(glob.glob(os.path.join(DAILY, "????-??-??.json")))[-5:]:
        try:
            for r in json.load(open(f)):
                c = (r.get("SECUCODE") or "")[:5]
                if c and not c.startswith(("8", "9")):
                    codes.add(c)
        except Exception:
            pass
    for f in sorted(glob.glob(os.path.join(HKEX, "????-??-??.json")))[-5:]:
        try:
            for r in json.load(open(f)):
                c = r.get("c", "")
                if c and not c.startswith(("8", "9")):
                    codes.add(c)
        except Exception:
            pass
    return sorted(codes)


def fetch_price(code):
    cache = os.path.join(PRICE, code + ".json")
    # 必须使用港股专用前复权接口 hkfqkline/get (原 fqkline/get 对港股仅返回不复权 day)
    url = f"https://web.ifzq.gtimg.cn/appstock/app/hkfqkline/get?param=hk{code},day,2024-12-20,{PRICE_END},800,qfq"
    try:
        j = json.loads(get(url, tries=3).decode())
        d = j.get("data", {}).get(f"hk{code}", {})
        days = d.get("qfqday") or d.get("day") or []
        if not days:
            return code, 0
        out = [[x[0], float(x[2])] for x in days if len(x) >= 3]
        # 兜底检测腾讯 qfq 尚未及时回溯的近期合股/拆股断层
        out, _ = adjust_close(out)
        json.dump(out, open(cache, "w"), separators=(",", ":"))
        return code, len(out)
    except Exception:
        return code, -1


def run_prices(force=False):
    codes = all_codes()
    print(f"[price] universe {len(codes)}", flush=True)
    # 目标日期取最新已抓取持股日; 若港股已收盘(>=16:15 HKT, 工作日)则推进到今日
    target = latest_local_holding_date()
    if TODAY.weekday() < 5 and (NOW_HKT.hour > 16 or (NOW_HKT.hour == 16 and NOW_HKT.minute >= 15)):
        if TODAY > target:
            target = TODAY
    target_s = target.isoformat()

    qfq_marker = os.path.join(PRICE, ".hkfqkline_v1")
    need_full = force or (not os.path.exists(qfq_marker))
    todo = []
    for c in codes:
        if need_full:
            todo.append(c)
            continue
        f = os.path.join(PRICE, c + ".json")
        try:
            rows = json.load(open(f))
            if rows and rows[-1][0] >= target_s:
                continue
        except Exception:
            pass
        todo.append(c)
    print(f"[price] target={target_s} full={need_full} todo={len(todo)}", flush=True)
    ok = 0
    with ThreadPoolExecutor(max_workers=12) as ex:
        futs = [ex.submit(fetch_price, c) for c in todo]
        for fut in as_completed(futs):
            _, n = fut.result()
            if n > 0:
                ok += 1
    if need_full and ok > len(codes) * 0.7:
        open(qfq_marker, "w").write(TODAY.isoformat())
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
    html = get(url, tries=3, timeout=30).decode("utf-8", "ignore")
    rows = parse_short_page(html)
    pages = set(int(x) for x in re.findall(r'sellshort_(\d+)\.html\?code=', html))
    last = max(pages) if pages else 1
    for pg in range(2, last + 1):
        h = get(f"https://hk.eastmoney.com/sellshort_{pg}.html?code=&sdate={ds}&edate={ds}",
                tries=3, timeout=30).decode("utf-8", "ignore")
        rows.extend(parse_short_page(h))
        time.sleep(0.08)
    return rows


def short_codes():
    """候选: meta 中股票标的 + 最新持股代码"""
    codes = set()
    try:
        for m in json.load(open(os.path.join(DATA, "meta.json")))["stocks"]:
            if m["t"] == "stock":
                codes.add(m["c"])
    except Exception:
        pass
    return sorted(codes)


def fetch_short_code(code, start, end):
    """按个股抓近 N 个月沽空(仅用于新纳入个股的历史回补), 返回 {date: {...}}"""
    def parse(h):
        out = {}
        for m in re.finditer(r"<tr[^>]*>(.*?)</tr>", h, re.S):
            tds = re.findall(r"<td[^>]*>(.*?)</td>", m.group(1), re.S)
            if len(tds) < 10: continue
            txt = [re.sub(r"<[^>]+>", "", x).replace("&nbsp;", " ").strip() for x in tds]
            if not re.fullmatch(r"\d{5}", txt[1]): continue
            def num(s):
                s = s.replace(",", "")
                mm = re.match(r"(-?[\d.]+)万", s)
                if mm: return float(mm.group(1)) * 1e4
                mm = re.match(r"(-?[\d.]+)亿", s)
                if mm: return float(mm.group(1)) * 1e8
                try: return float(s)
                except Exception: return None
            out[txt[9]] = {"qty": num(txt[4]), "amt": num(txt[6]),
                           "to": num(txt[7]), "ratio": num(txt[8].replace("%", ""))}
        return out
    url = f"https://hk.eastmoney.com/sellshort.html?code={code}&sdate={start}&edate={end}"
    h = get(url, tries=3, timeout=25).decode("utf-8", "ignore")
    res = parse(h)
    pages = set(int(x) for x in re.findall(rf'sellshort_(\d+)\.html\?code={code}', h))
    # 修复原 off-by-one: range(2, max(pages)+1) 覆盖最后一页
    for pg in range(2, (max(pages) if pages else 1) + 1):
        u = f"https://hk.eastmoney.com/sellshort_{pg}.html?code={code}&sdate={start}&edate={end}"
        res.update(parse(get(u, tries=3, timeout=25).decode("utf-8", "ignore")))
    return res


def run_short_daily():
    import threading
    cache = os.path.join(SHORT, "daily_bycode.json")
    try:
        data = json.load(open(cache))
    except Exception:
        data = {"codes": {}, "asof": None}
    codes_map = data.setdefault("codes", {})
    codes = short_codes()
    code_set = set(codes)

    # 1) 按日期全市场增量抓取: 补齐已有标的从「实际最大日期」至今的每日沽空(修复原脚本只抓新code导致老股停更的bug)
    actual_dates = sorted({d for dm in codes_map.values() for d in dm})
    if actual_dates:
        last_actual = datetime.date.fromisoformat(actual_dates[-1])
        inc_start = max(last_actual - datetime.timedelta(days=2), TODAY - datetime.timedelta(days=30))
    else:
        inc_start = TODAY - datetime.timedelta(days=14)
    inc_days = list(weekdays(inc_start, TODAY))
    day_ok = 0
    for d in inc_days:
        ds = d.isoformat()
        try:
            rows = fetch_short_day(ds)
            if not rows:
                continue
            added = 0
            for r in rows:
                c = r["c"]
                if c in code_set or c in codes_map:
                    codes_map.setdefault(c, {})[r["d"]] = {
                        "qty": r["qty"], "amt": r["amt"], "to": r["to"], "ratio": r["ratio"]
                    }
                    added += 1
            if added:
                day_ok += 1
        except Exception as e:
            print(f"[short] day {ds} fail: {e}", flush=True)
    print(f"[short] incremental days={day_ok}/{len(inc_days)} ({inc_start}..{TODAY})", flush=True)

    # 2) 新纳入个股历史回补
    start = (TODAY - datetime.timedelta(days=200)).isoformat()
    end = TODAY.isoformat()
    todo = [c for c in codes if c not in codes_map]
    print(f"[short] new codes todo={len(todo)}", flush=True)
    lock = threading.Lock()
    done = 0
    if todo:
        def work(code):
            try: return code, fetch_short_code(code, start, end), None
            except Exception as e: return code, None, str(e)
        with ThreadPoolExecutor(max_workers=12) as ex:
            for fut in as_completed([ex.submit(work, c) for c in todo]):
                code, rows, err = fut.result()
                if err or rows is None:
                    with lock: codes_map[code] = {}
                    continue
                with lock:
                    codes_map[code] = rows
                    done += 1
    # 用实际存在的最大沽空日期写入 asof，不虚标 TODAY
    all_dates_after = sorted({d for dm in codes_map.values() for d in dm})
    data["asof"] = all_dates_after[-1] if all_dates_after else None
    json.dump(data, open(cache, "w"), ensure_ascii=False, separators=(",", ":"))
    print(f"[short] new={done} total_dates={len(all_dates_after)} asof={data['asof']}", flush=True)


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
    force_price = "--force-price" in sys.argv
    if which in ("all", "holding"): run_holdings()
    if which in ("all", "holding", "hkex"): run_hkex()
    if which in ("all", "price"): run_prices(force=force_price)
    if which in ("all", "short"): run_short_daily()
    if which in ("all", "si"): run_short_interest()
    print("FETCH DONE", flush=True)
