# -*- coding: utf-8 -*-
"""全国乘用车零售（乘联分会 CPCA）· 月度抓取（2024-01 起）

乘联分会官网对脚本返回 403，故用无头 Chrome --dump-dom 取渲染后 HTML。
流程：翻「车市解读→月度」列表，枚举 2024-01 至今全部月度分析文章 -> 解析正文 -> 生成 data/auto_data.js
用法：
    python3 fetch_cpca.py            增量（已缓存的月份跳过）
    python3 fetch_cpca.py --force    强制重抓全部
    python3 fetch_cpca.py --rebuild  不联网，仅用 auto_raw.json 重建 js
"""
import os, re, sys, json, html, datetime, subprocess, shutil, tempfile, time

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, "..", "data")
RAW = os.path.join(HERE, "auto_raw.json")
IDCACHE = os.path.join(HERE, "cpca_ids.json")
OUT = os.path.join(DATA, "auto_data.js")
LIST_URL = "https://www.cpcaauto.com/news.php?types=csjd&anid=129&nid=0&page={page}"
ART_URL = "https://www.cpcaauto.com/newslist.php?types=csjd&id={aid}"
CHROME = shutil.which("chromium") or shutil.which("google-chrome") or shutil.which("chromium-browser") or "chromium"
START = (2024, 1)          # 回捞起点
MAX_PAGE = 26


HDRS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
                  "(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "zh-CN,zh;q=0.9",
    "Referer": "https://www.cpcaauto.com/",
    "Connection": "keep-alive",
}


def _requests(url, timeout=30, tries=3):
    """普通 HTTP（带完整浏览器头；站点对裸 UA 返回 403）。连接类错误退避重试。"""
    try:
        import requests
    except ImportError:
        return ""
    last = ""
    for i in range(tries):
        try:
            r = requests.get(url, headers=HDRS, timeout=timeout)
            r.encoding = "utf-8"
            if r.status_code == 200 and len(r.text) > 5000:
                return r.text
            last = "HTTP %s (%d)" % (r.status_code, len(r.text))
        except Exception as e:
            last = type(e).__name__
        time.sleep(1.5 * (i + 1))
    print("  ! requests %s: %s" % (url[-40:], last), file=sys.stderr)
    return ""


def _chrome(url):
    prof = tempfile.mkdtemp(prefix="cpca-chrome-")
    args = ["timeout", "100", CHROME, "--headless=new", "--disable-gpu", "--no-sandbox",
            "--disable-dev-shm-usage", "--user-data-dir=" + prof,
            "--virtual-time-budget=10000", "--dump-dom", url]
    try:
        pr = subprocess.run(args, capture_output=True, timeout=115)
        h = pr.stdout.decode("utf-8", "ignore")
        return h if len(h) > 20000 else ""
    except subprocess.TimeoutExpired:
        print("  ! chromium 超时: %s" % url[-40:], file=sys.stderr)
        return ""
    finally:
        shutil.rmtree(prof, ignore_errors=True)


def dump(url, tries=2):
    """先试普通 HTTP（快），失败再用无头浏览器兜底。"""
    h = _requests(url)
    if h:
        return h
    for _ in range(tries):
        h = _chrome(url)
        if h:
            return h
        time.sleep(2)
    return ""


def plain(h):
    h = re.sub(r"(?is)<(script|style).*?</\1>", " ", h)
    h = re.sub(r"(?s)<[^>]+>", "\n", h)
    h = html.unescape(h)
    return "\n".join(l.strip() for l in h.split("\n") if l.strip())


def to_num(s): return float(s.replace(",", ""))
def signed(word, val): return to_num(val) if word in ("增长", "提升", "上涨") else -to_num(val)


def find_all():
    """枚举列表页，返回 [((y,m), aid), ...]，覆盖 START 至今。"""
    found = {}
    for page in range(1, MAX_PAGE + 1):
        h = dump(LIST_URL.format(page=page))
        if not h:
            print("  ! 列表第 %d 页获取失败" % page, file=sys.stderr); continue
        got = 0
        for m in re.finditer(r'href="([^"]*newslist\.php[^"]*)"[^>]*>(.*?)</a>', h, re.S):
            title = html.unescape(re.sub(r"<[^>]+>", "", m.group(2))).strip()
            mm = re.search(r"(\d{4})年(\d{1,2})月份全国乘用车市场分析", title)
            if not mm: continue
            y, mo = int(mm.group(1)), int(mm.group(2))
            if (y, mo) < START: continue
            aid = re.search(r"id=(\d+)", m.group(1))
            if aid:
                found[(y, mo)] = int(aid.group(1)); got += 1
        print("  列表第 %d 页: %d 篇（累计 %d）" % (page, got, len(found)), file=sys.stderr)
        # 连续两页都早于起点即可停止
        if got == 0 and page > 2:
            break
        time.sleep(0.4)
    return sorted(found.items())


# ---------- 正文解析（兼容 2024 / 2025 / 2026 三种写法） ----------
TOTAL_PAT = re.compile(r"(?:(?:\d{4}年)?\d{1,2}月)?(?:全国)?(?:狭义)?乘用车(?:市场)?零售(?:达到|为)?\s*"
                       r"([\d,]+\.?\d*)万辆，同比(?:去年)?(?:同期)?(下降|增长|下滑)([\d.]+)%"
                       r"(?:，环比(下降|增长)([\d.]+)%)?")
NEV_PAT = re.compile(r"(?<![-\d–])(?:\d{4}年)?(\d{1,2})月新能源(?:乘用车|车)(?:市场)?零售(?:销量)?(?:达到|为)?\s*"
                     r"([\d,]+\.?\d*)万辆，同比(?:去年)?(?:同期)?(下降|增长|下滑)([\d.]+)%")
PEN_PAT_A = re.compile(r"(?<![-\d–])(\d{1,2})月新能源车(?:在国内总体乘用车的)?(?:国内)?(?:零售)?渗透率\s*([\d.]+)%")
PEN_PAT_B = re.compile(r"(?<![-\d–])(\d{1,2})月国内新能源车(?:零售)?渗透率\s*([\d.]+)%")
FUEL_PAT = re.compile(r"(?<![-\d–])(\d{1,2})月常规燃油(?:乘用车|车)零售\s*([\d,]+\.?\d*)万辆，同比"
                      r"(?:去年)?(?:同期)?(下降|增长|下滑)([\d.]+)%")
YTD1 = re.compile(r"(?:今年)?1[-–](\d{1,2})月(?:乘用车)?累计零售\s*([\d,]+\.?\d*)万辆，同比(?:去年)?"
                  r"(下降|增长|下滑)([\d.]+)%")
YTD2 = re.compile(r"今年以来累计零售\s*([\d,]+\.?\d*)万辆，同比(?:去年)?(下降|增长|下滑)([\d.]+)%")
NEVYTD = re.compile(r"1[-–](\d{1,2})月新能源乘用车市场零售\s*([\d,]+\.?\d*)万辆，同比"
                    r"(?:去年)?(下降|增长|下滑)([\d.]+)%")


def parse_month(t, mo):
    d = {"m": mo}
    m = TOTAL_PAT.search(t)
    if not m: raise ValueError("未匹配单月零售总量")
    d["total"] = to_num(m.group(1)); d["yoy"] = signed(m.group(2), m.group(3))
    d["mom"] = signed(m.group(4), m.group(5)) if m.group(4) else None
    m = NEV_PAT.search(t)
    if m and int(m.group(1)) == mo:
        d["nev"] = to_num(m.group(2)); d["nev_yoy"] = signed(m.group(3), m.group(4))
    m = PEN_PAT_A.search(t) or PEN_PAT_B.search(t)
    if m and int(m.group(1)) == mo: d["pen"] = to_num(m.group(2))
    m = FUEL_PAT.search(t)
    if m and int(m.group(1)) == mo:
        d["fuel"] = to_num(m.group(2)); d["fuel_yoy"] = signed(m.group(3), m.group(4))
    m = YTD1.search(t)
    if m and int(m.group(1)) == mo:
        d["ytd"] = to_num(m.group(2)); d["ytd_yoy"] = signed(m.group(3), m.group(4))
    else:
        m = YTD2.search(t)
        if m: d["ytd"] = to_num(m.group(1)); d["ytd_yoy"] = signed(m.group(2), m.group(3))
    m = NEVYTD.search(t)
    if m and int(m.group(1)) == mo:
        d["nev_ytd"] = to_num(m.group(2)); d["nev_ytd_yoy"] = signed(m.group(3), m.group(4))
    if d.get("pen") is None and d.get("nev") and d.get("total"):
        d["pen"] = round(d["nev"] / d["total"] * 100, 1)
    if d.get("fuel") is None and d.get("total") and d.get("nev") is not None:
        d["fuel"] = round(d["total"] - d["nev"], 1)      # 燃油 = 总量 − 新能源（官方未单列时）
    return d


KEYS = ["y", "m", "total", "yoy", "mom", "nev", "nev_yoy", "pen", "fuel", "fuel_yoy",
        "ytd", "ytd_yoy", "nev_ytd", "nev_ytd_yoy"]


def jv(v):
    if v is None: return "null"
    if isinstance(v, float): return "%.1f" % v
    return str(v)


def write_js(months, last_aid=0):
    months = sorted(months, key=lambda d: (d["y"], d["m"]))
    # YTD 统一按「月度累加」重算：官方累计句偶有口径/排版差异，累加与逐月数据自洽，
    # 且与官方月末累计一致（差异 <0.5%）。累计同比用上年同期累计重算。
    by = {}
    for d in months:
        by.setdefault(d["y"], {})[d["m"]] = d
    for y in sorted(by):
        run = runn = 0
        for m in range(1, 13):
            d = by[y].get(m)
            if not d: continue
            run += d.get("total") or 0
            runn += d.get("nev") or 0
            d["ytd"] = round(run, 1)
            if d.get("nev") is not None: d["nev_ytd"] = round(runn, 1)
        prev = by.get(y - 1, {})
        for m in range(1, 13):
            d = by[y].get(m)
            if not d: continue
            p = prev.get(m)
            d["ytd_yoy"] = round((d["ytd"] / p["ytd"] - 1) * 100, 1) if (p and p.get("ytd")) else None
            d["nev_ytd_yoy"] = (round((d["nev_ytd"] / p["nev_ytd"] - 1) * 100, 1)
                                if (p and p.get("nev_ytd") and d.get("nev_ytd")) else None)
    lines = ["    {" + ", ".join("%s: %s" % (k, jv(d.get(k))) for k in KEYS) + "}" for d in months]
    y0, y1 = months[0]["y"], months[-1]["y"]
    txt = ("/* 由 fetch_cpca.py 自动生成，请勿手改。源：乘联分会 CPCA 月度《全国乘用车市场分析》 */\n"
           "window.AUTO_DATA = {\n  meta: {year: %d, start: \"%d-%02d\", end: \"%d-%02d\", unit: \"万辆\", "
           "source: \"中国汽车流通协会乘用车市场信息联席分会（乘联分会 CPCA）\", "
           "generated_at: \"%s\", last_article_id: %d},\n  months: [\n" %
           (y1, y0, months[0]["m"], y1, months[-1]["m"],
            datetime.datetime.now().strftime("%Y-%m-%d %H:%M"), last_aid or 0))
    txt += ",\n".join(lines) + "\n  ]\n};\n"
    tmp = OUT + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f: f.write(txt)
    os.replace(tmp, OUT)
    print("[CPCA] 写出 %s: %d 个月（%d-%02d → %d-%02d）" %
          (OUT, len(months), y0, months[0]["m"], y1, months[-1]["m"]), file=sys.stderr)


def main():
    os.makedirs(DATA, exist_ok=True)
    force = "--force" in sys.argv
    rebuild = "--rebuild" in sys.argv

    raw = {"source": "乘联分会 CPCA", "unit": "万辆", "months": []}
    if os.path.exists(RAW):
        try: raw = json.load(open(RAW, encoding="utf-8"))
        except Exception: pass
    raw["months"] = [d for d in raw["months"] if d.get("y")]   # 丢弃旧版无年份结构
    have = {(d["y"], d["m"]) for d in raw["months"]}
    if rebuild:
        write_js(raw["months"]); return 0

    arts = None
    if os.path.exists(IDCACHE) and not force:
        try:
            cache = json.load(open(IDCACHE, encoding="utf-8"))
            if cache.get("arts"):
                arts = [((int(y), int(m)), int(a)) for y, m, a in cache["arts"]]
        except Exception: pass
    if not arts:
        arts = find_all()
        if arts:
            with open(IDCACHE, "w", encoding="utf-8") as f:
                json.dump({"arts": [[y, m, a] for (y, m), a in arts]}, f)
    print("[CPCA] 目标 %d 期（%d-%02d → %d-%02d），已有 %d 期" %
          (len(arts), arts[0][0][0], arts[0][0][1], arts[-1][0][0], arts[-1][0][1], len(have)), file=sys.stderr)
    if not arts:
        if raw["months"]: write_js(raw["months"])
        return 1

    ok = 0
    for (y, mo), aid in arts:
        if not force and (y, mo) in have: continue
        t = ""
        for attempt in range(3):
            t = plain(dump(ART_URL.format(aid=aid)))
            if t and "乘用车" in t and "零售" in t: break
            print("  ! %d-%02d 第 %d 次获取失败" % (y, mo, attempt + 1), file=sys.stderr)
            time.sleep(3)
        if not t: continue
        try:
            d = parse_month(t, mo)
        except Exception as e:
            print("  ! %d-%02d 解析失败: %s" % (y, mo, e), file=sys.stderr); continue
        d["y"] = y
        raw["months"] = [x for x in raw["months"] if not (x.get("y") == y and x["m"] == mo)]
        raw["months"].append(d); ok += 1
        with open(RAW, "w", encoding="utf-8") as f: json.dump(raw, f, ensure_ascii=False, indent=1)
        print("  %d-%02d %6.1f万辆 (%+.1f%%) 新能源%6.1f 渗透%.1f%%" %
              (y, mo, d["total"], d["yoy"], d.get("nev") or 0, d.get("pen") or 0), file=sys.stderr)
    write_js(raw["months"], arts[-1][1])
    print("[CPCA] 完成: 本次 %d 期, 累计 %d 月" % (ok, len(raw["months"])), file=sys.stderr)
    return 0 if raw["months"] else 1


if __name__ == "__main__":
    sys.exit(main())
