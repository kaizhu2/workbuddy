# -*- coding: utf-8 -*-
"""全国乘用车零售（乘联分会 CPCA）· 月度抓取
乘联分会官网对脚本返回 403，故用无头 Chrome --dump-dom 取渲染后 HTML。
流程：翻「车市解读→月度」列表找本年度最新一期分析文章 -> 解析正文 -> 生成 data/auto_data.js
用法： python3 fetch_cpca.py
"""
import os, re, sys, json, html, datetime, subprocess, shutil, tempfile, time

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, "..", "data")
RAW = os.path.join(HERE, "auto_raw.json")
IDCACHE = os.path.join(HERE, "cpca_ids.json")  # 文章ID缓存，避免每次重翻列表页
OUT = os.path.join(DATA, "auto_data.js")
LIST_URL = "https://www.cpcaauto.com/news.php?types=csjd&anid=129&nid=0&page={page}"
ART_URL = "https://www.cpcaauto.com/newslist.php?types=csjd&id={aid}"
CHROME = shutil.which("chromium") or shutil.which("google-chrome") or shutil.which("chromium-browser") or "chromium"


def dump(url):
    # 每次用独立临时 profile，避免残留锁导致无头浏览器挂起。
    # 用系统 timeout 硬杀 chromium 进程，避免 subprocess 超时后残留子进程继续写 profile。
    prof = tempfile.mkdtemp(prefix="cpca-chrome-")
    args = ["timeout", "60", CHROME, "--headless=new", "--disable-gpu", "--no-sandbox",
            "--disable-dev-shm-usage", "--user-data-dir=" + prof,
            "--virtual-time-budget=5000", "--dump-dom", url]
    try:
        p = subprocess.run(args, capture_output=True, timeout=75)
        return p.stdout.decode("utf-8", "ignore")
    except subprocess.TimeoutExpired:
        print("  ! chromium 超时: %s" % url[-50:], file=sys.stderr)
        return ""
    finally:
        import shutil as _sh
        _sh.rmtree(prof, ignore_errors=True)


def plain(h):
    h = re.sub(r"(?is)<(script|style).*?</\1>", " ", h)
    h = re.sub(r"(?s)<[^>]+>", "\n", h)
    h = html.unescape(h)
    return "\n".join(l.strip() for l in h.split("\n") if l.strip())


def to_num(s): return float(s.replace(",", ""))
def signed(word, val): return to_num(val) if word in ("增长", "提升", "上涨") else -to_num(val)


def find_all(year):
    """返回 [(month, article_id), ...]，逐页枚举本年度所有月度分析文章。"""
    found = {}
    for page in range(1, 7):
        h = dump(LIST_URL.format(page=page))
        if not h: continue
        for m in re.finditer(r'href="([^"]*newslist\.php[^"]*)"[^>]*>(.*?)</a>', h, re.S):
            title = html.unescape(re.sub(r"<[^>]+>", "", m.group(2))).strip()
            mm = re.search(r"(\d{4})年(\d{1,2})月份全国乘用车市场分析", title)
            if not mm: continue
            y, mo = int(mm.group(1)), int(mm.group(2))
            if y != year: continue
            aid = re.search(r"id=(\d+)", m.group(1))
            if aid: found[mo] = int(aid.group(1))
    return sorted(found.items())


def parse_month(t, mo):
    d = {"m": mo}
    m = re.search(r"(?:\d{1,2}月)?全国乘用车市场零售\s*([\d,]+\.?\d*)万辆，同比(?:去年)?(?:同期)?"
                  r"(下降|增长|下滑)([\d.]+)%(?:，环比(下降|增长)([\d.]+)%)?", t)
    if not m: raise ValueError("未匹配单月零售总量")
    d["total"] = to_num(m.group(1)); d["yoy"] = signed(m.group(2), m.group(3))
    d["mom"] = signed(m.group(4), m.group(5)) if m.group(4) else None
    m = re.search(r"(?<![-\d–])(\d{1,2})月新能源乘用车市场零售\s*([\d,]+\.?\d*)万辆，同比"
                  r"(?:去年)?(下降|增长|下滑)([\d.]+)%", t)
    d["nev"] = to_num(m.group(2)) if m and int(m.group(1)) == mo else None
    d["nev_yoy"] = signed(m.group(3), m.group(4)) if m and int(m.group(1)) == mo else None
    m = re.search(r"(\d{1,2})月新能源车在国内总体乘用车的零售渗透率\s*([\d.]+)%", t)
    d["pen"] = to_num(m.group(2)) if m and int(m.group(1)) == mo else None
    m = re.search(r"(?<![-\d–])(\d{1,2})月常规燃油乘用车零售\s*([\d,]+\.?\d*)万辆，同比"
                  r"(下降|增长|下滑)([\d.]+)%", t)
    d["fuel"] = to_num(m.group(2)) if m and int(m.group(1)) == mo else None
    d["fuel_yoy"] = signed(m.group(3), m.group(4)) if m and int(m.group(1)) == mo else None
    m = re.search(r"(?:今年)?1[-–](\d{1,2})月(?:乘用车)?累计零售\s*([\d,]+\.?\d*)万辆，同比(?:去年)?"
                  r"(下降|增长|下滑)([\d.]+)%", t)
    if m and int(m.group(1)) == mo:
        d["ytd"] = to_num(m.group(2)); d["ytd_yoy"] = signed(m.group(3), m.group(4))
    else:
        m = re.search(r"今年以来累计零售\s*([\d,]+\.?\d*)万辆，同比(?:去年)?(下降|增长|下滑)([\d.]+)%", t)
        if m:
            d["ytd"] = to_num(m.group(1)); d["ytd_yoy"] = signed(m.group(2), m.group(3))
    if "ytd" not in d:
        if mo == 1: d["ytd"] = d["total"]; d["ytd_yoy"] = d["yoy"]
        else: raise ValueError("未匹配累计零售")
    m = re.search(r"1[-–](\d{1,2})月新能源乘用车市场零售\s*([\d,]+\.?\d*)万辆，同比"
                  r"(?:去年)?(下降|增长|下滑)([\d.]+)%", t)
    d["nev_ytd"] = to_num(m.group(2)) if m and int(m.group(1)) == mo else None
    d["nev_ytd_yoy"] = signed(m.group(3), m.group(4)) if m and int(m.group(1)) == mo else None
    if d["pen"] is None and d["nev"]:
        d["pen"] = round(d["nev"] / d["total"] * 100, 1)
    return d


KEYS = ["m", "total", "yoy", "mom", "nev", "nev_yoy", "pen", "fuel", "fuel_yoy",
        "ytd", "ytd_yoy", "nev_ytd", "nev_ytd_yoy"]


def jv(v):
    if v is None: return "null"
    if isinstance(v, float) and v == int(v): return "%.1f" % v
    return ("%.1f" % v) if isinstance(v, float) else str(v)


def write_js(months, year, aid):
    lines = ["    {" + ", ".join("%s: %s" % (k, jv(d.get(k))) for k in KEYS) + "}" for d in months]
    txt = ("/* 由 fetch_cpca.py 自动生成，请勿手改。源：乘联分会 CPCA 月度《全国乘用车市场分析》 */\n"
           "window.AUTO_DATA = {\n  meta: {year: %d, unit: \"万辆\", source: \"中国汽车流通协会乘用车市场信息联席分会（乘联分会 CPCA）\", "
           "generated_at: \"%s\", last_article_id: %d},\n  months: [\n" %
           (year, datetime.datetime.now().strftime("%Y-%m-%d %H:%M"), aid or 0))
    txt += ",\n".join(lines) + "\n  ]\n};\n"
    tmp = OUT + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f: f.write(txt)
    os.replace(tmp, OUT)


def main():
    os.makedirs(DATA, exist_ok=True)
    year = 2026
    force = "--force" in sys.argv
    raw = {"year": year, "source": "乘联分会 CPCA", "unit": "万辆", "months": []}
    if os.path.exists(RAW):
        try: raw = json.load(open(RAW, encoding="utf-8"))
        except Exception: pass

    # 文章ID：优先缓存；无缓存时才翻列表页（翻页较慢）
    arts = None
    if os.path.exists(IDCACHE) and not force:
        try:
            cache = json.load(open(IDCACHE, encoding="utf-8"))
            if cache.get("year") == year and cache.get("arts"):
                arts = [(int(m), int(a)) for m, a in cache["arts"]]
        except Exception: pass
    if not arts:
        arts = find_all(year)
        if arts:
            with open(IDCACHE, "w", encoding="utf-8") as f:
                json.dump({"year": year, "arts": arts}, f)
    print("[CPCA] %d 期: %s" % (len(arts), ", ".join("%d月(#%d)" % x for x in arts)), file=sys.stderr)
    if not arts:
        if raw["months"]: write_js(raw["months"], raw["year"], 0); return 0
        return 1

    ok = 0
    for mo, aid in arts:
        # 已有该月且非强制时跳过（增量）
        if not force and any(x["m"] == mo for x in raw["months"]):
            continue
        t = ""
        for attempt in range(3):
            t = plain(dump(ART_URL.format(aid=aid)))
            if t and "全国乘用车市场零售" in t:
                break
            print("  ! %d 月第 %d 次获取失败，重试" % (mo, attempt + 1), file=sys.stderr)
            time.sleep(3)
        if not t or "全国乘用车市场零售" not in t:
            print("  ! %d 月正文获取失败，跳过" % mo, file=sys.stderr); continue
        try:
            d = parse_month(t, mo)
        except Exception as e:
            print("  ! %d 月解析失败: %s" % (mo, e), file=sys.stderr); continue
        raw["months"] = [x for x in raw["months"] if x["m"] != mo]
        raw["months"].append(d); ok += 1
        raw["months"].sort(key=lambda x: x["m"])
        with open(RAW, "w", encoding="utf-8") as f: json.dump(raw, f, ensure_ascii=False, indent=2)
        write_js(raw["months"], year, aid)
        print("  %2d月 %.1f万辆 (%+.1f%%) 新能源%.1f 渗透%.1f%%" %
              (mo, d["total"], d["yoy"], d["nev"] or 0, d["pen"] or 0), file=sys.stderr)
        time.sleep(1)
    write_js(raw["months"], year, arts[-1][1])
    print("[CPCA] 完成: 本次抓取 %d 期, 累计 %d 月" % (ok, len(raw["months"])), file=sys.stderr)
    return 0 if raw["months"] else 1


if __name__ == "__main__":
    sys.exit(main())
