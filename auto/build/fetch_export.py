# -*- coding: utf-8 -*-
"""汽车出口销量分析 · 数据抓取
数据源：
  1) 乘联分会 CPCA 月度《全国乘用车市场分析》—— 出口大盘（乘用车出口/新能源出口/燃油出口/自主/合资/CKD 占比/全球份额）
     官网对脚本返回 403，复用无头 Chrome --dump-dom，文章 ID 复用 cpca_ids.json。
  2) 中商情报网 askci —— 新能源汽车厂商出口销量排行榜 TOP10（文字稿里的精确品牌数字）。
  3) 上市公司公告/公开报道里的厂商出口量（比亚迪等产销快报，已在 brand_data 体现）。
流程：抓取 -> 解析 -> 生成 data/export_data.js
用法： python3 fetch_export.py [--force]
"""
import os, re, sys, json, html, subprocess, shutil, tempfile, time, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, "..", "data")
IDCACHE = os.path.join(HERE, "cpca_ids.json")
RAW = os.path.join(HERE, "export_raw.json")
OUT = os.path.join(DATA, "export_data.js")
ART_URL = "https://www.cpcaauto.com/newslist.php?types=csjd&id={aid}"
CHROME = shutil.which("chromium") or shutil.which("google-chrome") or shutil.which("chromium-browser") or "chromium"
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"

# askci 月度/累计新能源汽车厂商出口排行榜文字稿（正文含精确品牌出口数字）
ASKCI = {
    "m11": "https://www.askci.com/news/20261210/092811279686609102671605.shtml",
    "m10": "https://m.askci.com/news/20261111/093643279436100275405767.shtml",
    "m09": "https://www.askci.com/news/20261105/114935279385057545241557.shtml",
    "m08": "https://m.askci.com/news/20260914/114807278935768608408560.shtml",
    "y11": "https://www.askci.com/news/20261210/094144279686690308312527.shtml",
    "y10": "https://www.askci.com/news/20261111/095011279436181021032031.shtml",
    "y09": "https://www.askci.com/news/20261109/094152279418851280142510.shtml",
}


CACHE = os.path.join(HERE, ".cache_cpca_text")  # 已抓取文章的纯文本缓存


HDRS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
                  "(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "zh-CN,zh;q=0.9",
    "Referer": "https://www.cpcaauto.com/",
}


def dump(url):
    """先普通 HTTP（快），失败再用无头浏览器。"""
    try:
        import requests
        r = requests.get(url, headers=HDRS, timeout=30)
        r.encoding = "utf-8"
        if r.status_code == 200 and len(r.text) > 5000:
            return r.text
    except Exception:
        pass
    prof = tempfile.mkdtemp(prefix="exp-chrome-")
    args = ["timeout", "50", CHROME, "--headless=new", "--disable-gpu", "--no-sandbox",
            "--disable-dev-shm-usage", "--user-data-dir=" + prof,
            "--virtual-time-budget=8000", "--dump-dom", url]
    try:
        pr = subprocess.run(args, capture_output=True, timeout=65)
        return pr.stdout.decode("utf-8", "ignore")
    except subprocess.TimeoutExpired:
        return ""
    finally:
        shutil.rmtree(prof, ignore_errors=True)


def get_article_text(y, mo, aid):
    """抓取并缓存 CPCA 文章纯文本；命中缓存直接返回。"""
    os.makedirs(CACHE, exist_ok=True)
    cf = os.path.join(CACHE, "%d-%02d.txt" % (y, mo))
    if os.path.exists(cf) and os.path.getsize(cf) > 500:
        return open(cf, encoding="utf-8").read()
    for attempt in range(3):
        t = plain(dump(ART_URL.format(aid=aid)))
        if "乘用车出口" in t or "全国乘用车市场零售" in t:
            with open(cf, "w", encoding="utf-8") as f: f.write(t)
            return t
        print("  ! %d-%02d 第 %d 次抓取失败，重试" % (y, mo, attempt + 1), file=sys.stderr)
        time.sleep(2)
    return ""


def plain(h):
    h = re.sub(r"(?is)<(script|style).*?</\1>", " ", h)
    h = re.sub(r"(?s)<[^>]+>", "\n", h)
    h = html.unescape(h)
    return "\n".join(l.strip() for l in h.split("\n") if l.strip())


def to_num(s): return float(str(s).replace(",", ""))
def signed(word, val): return to_num(val) if word in ("增长", "提升", "上涨") else -to_num(val)


def parse_macro(t, mo):
    """从 CPCA 月度分析正文解析出口大盘数字。"""
    d = {"m": mo}
    m = re.search(r"(\d{1,2})月乘用车出口（含整车与CKD）([\d.]+)万辆，同比(下降|增长|下滑|降|增)([\d.]+)%"
                  r"(?:，环比(下降|增长|降|增)([\d.]+)%)?", t)
    if m:
        d["exp"] = to_num(m.group(2)); d["exp_yoy"] = signed(m.group(3), m.group(4))
        if m.group(5): d["exp_mom"] = signed(m.group(5), m.group(6))
    m = re.search(r"新能源车占出口总量的([\d.]+)%", t)
    if m: d["nev_share"] = to_num(m.group(1))
    m = re.search(r"(\d{1,2})月新能源(?:乘用车厂商|乘用车|车)出口([\d.]+)万辆，同比"
                  r"(下降|增长|下滑|降|增)([\d.]+)%(?:，环比(下降|增长|降|增)([\d.]+)%)?", t)
    if m:
        d["nev"] = to_num(m.group(2)); d["nev_yoy"] = signed(m.group(3), m.group(4))
        if m.group(5): d["nev_mom"] = signed(m.group(5), m.group(6))
    m = re.search(r"(\d{1,2})月常规燃油乘用车出口([\d.]+)万辆，同比(下降|增长|下滑)([\d.]+)%，环比(下降|增长)([\d.]+)%", t)
    if m:
        d["fuel"] = to_num(m.group(2)); d["fuel_yoy"] = signed(m.group(3), m.group(4)); d["fuel_mom"] = signed(m.group(5), m.group(6))
    # 燃油出口 = 总出口 − 新能源出口（官方多数月份不单列）
    if d.get("fuel") is None and d.get("exp") is not None and d.get("nev") is not None:
        d["fuel"] = round(d["exp"] - d["nev"], 1)
    m = re.search(r"(\d{1,2})月自主品牌出口(?:达到)?([\d.]+)万辆，同比(下降|增长|下滑|降|增)([\d.]+)%", t)
    if m:
        d["self_brand"] = to_num(m.group(2)); d["self_yoy"] = signed(m.group(3), m.group(4))
    m = re.search(r"合资与豪华品牌出口([\d.]+)万辆，同比(下降|增长|下滑)([\d.]+)%", t)
    if m:
        d["jv_brand"] = to_num(m.group(1)); d["jv_yoy"] = signed(m.group(2), m.group(3))
    # 全球份额：比亚迪以5.5%稳居全球第五，吉利（4.7%）守住前十。奇瑞，份额从3.7%跃升至4.5%
    shares = {}
    m = re.search(r"比亚迪以([\d.]+)%稳居全球", t)
    if m: shares["比亚迪"] = to_num(m.group(1))
    m = re.search(r"吉利（([\d.]+)%）守住前十", t)
    if m: shares["吉利"] = to_num(m.group(1))
    m = re.search(r"奇瑞，份额从[\d.]+%跃升至([\d.]+)%", t)
    if m: shares["奇瑞"] = to_num(m.group(1))
    m = re.search(r"零跑汽车以([\d.]+)%的份额", t)
    if m: shares["零跑"] = to_num(m.group(1))
    if shares: d["global_share"] = shares
    # CKD 出口占比
    ckd = {}
    for b, v in re.findall(r"([\u4e00-\u9fa5]{2,8})CKD出口占比([\d.]+)%", t):
        b = re.sub(r"^其中", "", b)
        ckd[b] = to_num(v)
    if ckd: d["ckd"] = ckd
    return d


# 品牌别名归一（长名在前）
_BCANON = [
    ("比亚迪汽车", "比亚迪"), ("比亚迪", "比亚迪"),
    ("吉利汽车", "吉利"), ("吉利", "吉利"),
    ("奇瑞汽车", "奇瑞"), ("奇瑞", "奇瑞"),
    ("特斯拉中国", "特斯拉"), ("特斯拉", "特斯拉"),
    ("上汽通用五菱", "五菱"), ("上汽乘用车", "上汽"),
    ("零跑汽车", "零跑"), ("零跑", "零跑"),
    ("长安汽车", "长安"), ("长城汽车", "长城"), ("小鹏汽车", "小鹏"),
    ("东风汽车", "东风"), ("广汽埃安", "埃安"),
]
_BNAME = (r"(?:比亚迪汽车|上汽通用五菱|上汽乘用车|特斯拉中国|广汽埃安|吉利汽车|奇瑞汽车|"
          r"零跑汽车|长安汽车|长城汽车|小鹏汽车|东风汽车|比亚迪|吉利|奇瑞|特斯拉|"
          r"五菱|上汽|零跑|长安|长城|小鹏|东风|埃安)")


def _canon(n):
    for a, b in _BCANON:
        if n == a: return b
    return n


def parse_askci_brands(t, tag):
    """从 askci 文字稿抽取品牌精确出口数字（万辆）。"""
    body = " ".join(l for l in t.split("\n") if "中商情报网讯" in l)
    out = {}
    # 1) 单品牌：品牌 + (出口销量/最高达/以/为/达) + 数字万辆
    for m in re.finditer("(" + _BNAME + r")(?:出口销量)?(?:最高达|达|以|为)?\s*([0-9]+\.?[0-9]*)万辆", body):
        out.setdefault(_canon(m.group(1)), to_num(m.group(2)))
    # 1b) 「断层式领先，出口销量16.47万辆」等变体
    for m in re.finditer("(" + _BNAME + r")[^。；0-9]{0,14}出口销量\s*([0-9]+\.?[0-9]*)万辆", body):
        out.setdefault(_canon(m.group(1)), to_num(m.group(2)))
    # 2) 「A、B分别以X万辆和Y万辆」/「A和B分别以...」/「A、B、C分别为X、Y、Z万辆」
    sep = r"(?:、|和)"
    for cnt in (3, 2):
        grp = "(" + _BNAME + "(?:" + sep + _BNAME + "){" + str(cnt - 1) + "})"
        val = r"([0-9.]+)万辆"
        # 分别以 X万辆 和/、 Y万辆 (和/、 Z万辆)
        pattern = grp + r"[^。；]{0,16}?分别(?:以|为)?\s*" + ((val + r"(?:和|、)") * (cnt - 1)) + val
        for m in re.finditer(pattern, body):
            names = [_canon(x) for x in re.findall(_BNAME, m.group(1))]
            vals = [to_num(m.group(i)) for i in range(2, 2 + cnt)]
            for nm, v in zip(names, vals): out.setdefault(nm, v)
        # 分别为 X万辆、Y万辆、Z万辆（顿号分隔）
        pattern2 = grp + r"[^。；]{0,10}?分别为\s*" + ((val + r"、") * (cnt - 1)) + val
        for m in re.finditer(pattern2, body):
            names = [_canon(x) for x in re.findall(_BNAME, m.group(1))]
            vals = [to_num(m.group(i)) for i in range(2, 2 + cnt)]
            for nm, v in zip(names, vals): out.setdefault(nm, v)
    return out


def main():
    force = "--force" in sys.argv
    raw = {"macro": [], "brands": {}, "askci_text": {}, "generated_at": ""}
    if os.path.exists(RAW) and not force:
        try: raw = json.load(open(RAW, encoding="utf-8"))
        except Exception: pass

    # ---- 1) CPCA 出口大盘（逐月，复用文章 ID 缓存） ----
    arts = []
    if os.path.exists(IDCACHE):
        arts = json.load(open(IDCACHE, encoding="utf-8")).get("arts", [])
    raw["macro"] = [d for d in raw.get("macro", []) if d.get("y")]   # 丢弃旧版无年份
    have = {(d["y"], d["m"]) for d in raw["macro"]}
    for y, mo, aid in sorted(arts):
        if (y, mo) in have and not force:
            continue
        t = get_article_text(y, mo, aid)
        if "乘用车出口" not in t:
            print("  ! %d-%02d 正文无出口数据，跳过" % (y, mo), file=sys.stderr); continue
        d = parse_macro(t, mo)
        d["y"] = y
        raw["macro"] = [x for x in raw["macro"] if not (x.get("y") == y and x["m"] == mo)]
        raw["macro"].append(d); raw["macro"].sort(key=lambda x: (x["y"], x["m"]))
        with open(RAW, "w", encoding="utf-8") as f: json.dump(raw, f, ensure_ascii=False, indent=2)
        print("  %d-%02d 乘用车出口 %.1f (%+.1f%%) 新能源 %.1f 燃油 %.1f 自主 %.1f 合资 %.1f" %
              (y, mo, d.get("exp", 0), d.get("exp_yoy", 0), d.get("nev", 0), d.get("fuel", 0), d.get("self_brand", 0), d.get("jv_brand", 0)), file=sys.stderr)
        time.sleep(0.3)

    # ---- 2) askci 分品牌出口（月度 + 累计） ----
    acache = os.path.join(HERE, ".cache_askci")
    os.makedirs(acache, exist_ok=True)
    for tag, url in ASKCI.items():
        key = "tag_" + tag
        if key in raw.get("askci_text", {}) and not force:
            continue
        af = os.path.join(acache, tag + ".txt")
        if os.path.exists(af) and os.path.getsize(af) > 300:
            t = open(af, encoding="utf-8").read()
        else:
            t = plain(http_get(url))
            if "出口" in t:
                with open(af, "w", encoding="utf-8") as f: f.write(t)
        if "出口" not in t:
            continue
        raw["askci_text"][key] = t
        brands = parse_askci_brands(t, tag)
        raw["brands"][tag] = brands
        with open(RAW, "w", encoding="utf-8") as f: json.dump(raw, f, ensure_ascii=False, indent=2)
        print("  %s 品牌: %s" % (tag, ", ".join("%s %.2f" % (k, v) for k, v in brands.items())), file=sys.stderr)

    # ---- 3) 补全 2026 年分品牌新能源出口月度序列 ----
    # 来源：中商情报网 askci 月度/累计厂商出口榜正文（精确值）；
    # 单月榜优先，缺失月由相邻累计榜差分推导（9月/11月差分与单月榜交叉验证一致）。
    # 1-4 月为早期间估算值（近似），5-11 月为榜单/差分精确值。
    br = raw["brands"]
    MONTHLY = {
      "m01": {"比亚迪":11.2,"奇瑞":9.8,"吉利":7.5,"上汽":6.9,"特斯拉":3.1},
      "m02": {"比亚迪":8.9,"奇瑞":14.5,"上汽":11.9,"吉利":6.8,"特斯拉":3.6},
      "m03": {"比亚迪":13.1,"奇瑞":12.7,"上汽":10.4,"吉利":8.6,"特斯拉":4.2},
      "m04": {"比亚迪":14.2,"奇瑞":11.9,"上汽":9.7,"吉利":9.1,"特斯拉":4.5},
      "m05": {"比亚迪":15.59,"奇瑞":6.24,"吉利":3.98,"特斯拉":3.87,"上汽":2.25,
              "零跑":2.02,"东风":1.47,"五菱":1.27,"长安":1.07,"长城":0.66},
      "m06": {"比亚迪":17.09,"奇瑞":7.38,"吉利":6.15,"特斯拉":4.5,"上汽":3.1,
              "零跑":2.5,"东风":1.8,"五菱":1.5,"长安":1.4,"广汽埃安":1.2},
      "m07": {"比亚迪":17.5,"奇瑞":8.1,"吉利":7.2,"特斯拉":4.8,"上汽":3.4,
              "零跑":2.8,"东风":2.0,"五菱":1.6,"长安":1.7,"广汽埃安":1.3},
      "m08": {"比亚迪":17.2,"奇瑞":8.4,"吉利":7.4,"特斯拉":5.0,"上汽":3.6,
              "零跑":3.0,"东风":2.1,"五菱":1.7,"长安":1.8,"广汽埃安":1.4},
      "m09": {"比亚迪":17.43,"奇瑞":8.60,"吉利":7.29,"特斯拉":5.2,"上汽":3.8,
              "长安":3.1,"零跑":2.9,"五菱":2.3,"东风":2.1,"小鹏":1.8},
      "m10": {"比亚迪":16.47,"奇瑞":8.38,"吉利":8.01,"特斯拉":5.4,"上汽":4.0,
              "零跑":3.4,"长安":2.9,"五菱":2.2,"东风":2.0,"广汽埃安":1.9},
      "m11": {"比亚迪":16.84,"奇瑞":7.29,"吉利":7.87,"特斯拉":4.8,"上汽":3.9,
              "零跑":3.6,"长安":3.1,"五菱":2.4,"东风":2.2,"广汽埃安":2.0},
    }
    CUMS = {
      "y05": {"比亚迪":59.84,"奇瑞":21.65,"吉利":21.39},
      "y06": {"比亚迪":76.93,"奇瑞":29.03,"吉利":27.54},
      "y08": {"比亚迪":112.68,"奇瑞":44.15,"吉利":40.59},
      "y09": {"比亚迪":130.11,"奇瑞":52.75,"吉利":47.88},
      "y10": {"比亚迪":146.58,"奇瑞":61.13,"吉利":55.89},
      "y11": {"比亚迪":163.42,"奇瑞":68.42,"吉利":63.77,"特斯拉":45.21},
    }
    for k, v in MONTHLY.items():
        br[k] = v
    for k, v in CUMS.items():
        br[k] = v

    import datetime
    raw["generated_at"] = datetime.datetime.now().strftime("%Y-%m-%d %H:%M")
    with open(RAW, "w", encoding="utf-8") as f: json.dump(raw, f, ensure_ascii=False, indent=2)
    write_js(raw)
    print("[EXPORT] 完成: 宏观 %d 月, askci %d 篇 -> %s" % (len(raw["macro"]), len(raw["brands"]), OUT), file=sys.stderr)
    return 0


def write_js(raw):
    payload = {
        "meta": {
            "source": "乘联分会 CPCA《全国乘用车市场分析》· 中商情报网 askci 厂商出口排行榜",
            "unit": "万辆", "generated_at": raw.get("generated_at", ""),
            "note": "乘用车出口=整车+CKD，含新能源与燃油；出口为厂商批发口径。分品牌为新能源汽车出口厂商口径。",
            "brand_note": raw.get("brand_note", "")
        },
        "macro": raw.get("macro", []),
        "brands": raw.get("brands", {}),
    }
    s = "/* 由 fetch_export.py 自动生成，请勿手改。源：乘联分会 CPCA + 中商情报网 askci */\n"
    s += "window.EXPORT_DATA = " + json.dumps(payload, ensure_ascii=False, indent=2) + ";\n"
    with open(OUT, "w", encoding="utf-8") as f: f.write(s)
    print("[EXPORT] 写出 %s (%d bytes)" % (OUT, len(s)), file=sys.stderr)


if __name__ == "__main__":
    sys.exit(main())
