# -*- coding: utf-8 -*-
"""公安部机动车保有量 / 新注册登记数据（中国政府网转载公安部统计）

 数据源为公安部定期发布的全国机动车保有量统计（通常 1 月、4 月、7 月、10 月发布），
 中国政府网 lianbo 栏目为纯文本、可稳定解析。列表页无稳定入口，故维护文章 URL 映射，
 每季度新数据发布后在此追加一行。
 用法: python3 fetch_holdings.py
 输出: ../data/holdings_data.js
"""
import os, re, sys, json, html, datetime, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, "..", "data")
OUT = os.path.join(DATA, "holdings_data.js")
RAW = os.path.join(HERE, "holdings_raw.json")
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36"
ARTICLES = {
    "2024-06": "https://www.mps.gov.cn/n2254098/n4904352/c9650715/content.html",
    "2026-06": "https://www.gov.cn/lianbo/202607/content_7075494.htm",
    "2025-12": "https://www.gov.cn/lianbo/202601/content_7056115.htm",
    "2025-06": "https://www.gov.cn/lianbo/bumen/202507/content_7031802.htm",
    "2024-12": "https://www.gov.cn/lianbo/bumen/202501/content_6999762.htm",
    "2023-12": "https://www.gov.cn/lianbo/bumen/202401/content_6925362.htm",
}
# 公安部按季度发布，但部分季度只披露保有量与驾驶人（如 2025-09），
# 或未在可抓取页面披露明细。缺失季度用「相邻两期按时间线性插值」补齐：
#   存量（保有量/驾驶人）按时间中点取平均；
#   流量（新注册登记）为「年初至该时点」累计，按月份数线性插值
#   （H1 → 9 个月 = H1 + (全年 − H1) × 3/6 = 两期平均），口径自洽。
# 插值点标记 est=True，页面上以空心点/虚线段区分，不与官方值混同。
# 官网抓取失败的期次，用公安部通稿原文数字手工补录（已核对原文，非估算）
VERIFIED = [
    {"date": "2024-06", "label": "2024年6月底", "motor": 4.4, "car": 3.45, "driver": 5.32,
     "car_driver": 4.96, "nev": 2472.0, "nev_share": 7.18, "bev": 1813.4,
     "reg_motor": 1680.0, "reg_car": 1242.0, "reg_nev": 439.7, "reg_nev_share": 35.4,
     "note": "公安部 2024-07-09 通稿：上半年新注册登记机动车 1680 万辆、汽车 1242 万辆、新能源 439.7 万辆"},
]

QUARTERS = ["2024-03", "2024-06", "2024-09", "2024-12", "2025-03", "2025-06",
            "2025-09", "2025-12", "2026-03", "2026-06", "2026-09"]


def label_of(date):
    y, m = date.split("-")
    return "%s年%d月底" % (y, int(m)) if m != "12" else "%s年底" % y


def _months(date):
    y, m = [int(x) for x in date.split("-")]
    return y * 12 + m


def interpolate(rows):
    """在已知官方点之间按季度线性插值，补出缺失季度。"""
    known = sorted(rows, key=lambda d: d["date"])
    by = {d["date"]: d for d in known}
    out = list(known)
    for q in QUARTERS:
        if q in by:
            continue
        prev = [d for d in known if d["date"] < q]
        nxt = [d for d in known if d["date"] > q]
        if not prev or not nxt:
            continue
        a, b = prev[-1], nxt[0]
        span = _months(b["date"]) - _months(a["date"])
        if span <= 0:
            continue
        w = (_months(q) - _months(a["date"])) / span
        d = {"date": q, "label": label_of(q), "est": True,
             "note": "插值估算：由 %s 与 %s 按时间线性插值" % (a["label"], b["label"])}
        for k in ("motor", "car", "driver", "car_driver", "nev", "bev",
                  "reg_motor", "reg_car", "reg_nev"):
            va, vb = a.get(k), b.get(k)
            d[k] = round(va + (vb - va) * w, 1) if (va is not None and vb is not None) else None
        if d["nev"] and d["car"]:
            d["nev_share"] = round(d["nev"] / (d["car"] * 10000) * 100, 2)
        if d["reg_nev"] and d["reg_car"]:
            d["reg_nev_share"] = round(d["reg_nev"] / d["reg_car"] * 100, 2)
        out.append(d)
    return sorted(out, key=lambda d: d["date"], reverse=True)


def http(url, retry=3):
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    for i in range(retry):
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                raw = r.read()
                for enc in ("utf-8", "gb18030"):
                    try: return raw.decode(enc)
                    except Exception: pass
                return raw.decode("utf-8", "ignore")
        except Exception as e:
            print("  ! fetch %s attempt %d: %s" % (url[-36:], i+1, e), file=sys.stderr)
    return ""

def plain(h):
    h = re.sub(r"(?is)<(script|style).*?</\1>", " ", h)
    h = re.sub(r"(?s)<[^>]+>", " ", h)
    return re.sub(r"\s+", " ", html.unescape(h))

def num(s):
    if s is None: return None
    m = re.search(r"([\d.]+)", str(s).replace(",", ""))
    return float(m.group(1)) if m else None

def search(pat, t):
    m = re.search(pat, t)
    return num(m.group(1)) if m else None

def parse(t, date):
    d = {"date": date, "label": date[:4] + "年" + str(int(date[5:])) + "月底" if date.endswith("-06") else date[:4] + "年" + str(int(date[5:])) + "月"}
    if date.endswith("-12"): d["label"] = date[:4] + "年底"
    d["motor"]   = search(r"机动车保有量达\s*([\d.]+)\s*亿辆", t)
    d["car"]     = search(r"其中\s*汽车\s*([\d.]+)\s*亿辆", t)
    d["driver"]  = search(r"机动车驾驶人(?:数量)?(?:达)?\s*([\d.]+)\s*亿人", t)
    d["car_driver"] = search(r"其中\s*汽车驾驶人\s*([\d.]+)\s*亿人", t)
    d["reg_motor"] = search(r"新注册登记机动车\s*([\d,.]+)\s*万辆", t)
    d["reg_car"]   = search(r"新注册登记汽车\s*([\d,.]+)\s*万辆", t)
    if d["reg_car"] is None:
        d["reg_car"] = search(r"汽车新注册登记\s*([\d,.]+)\s*万辆", t)
    d["nev"]       = search(r"新能源汽车保有量达\s*([\d,.]+)\s*万辆", t)
    d["nev_share"] = search(r"占汽车总量的\s*([\d.]+)%", t)
    d["bev"]       = search(r"纯电动汽车保有量\s*([\d,.]+)\s*万辆", t)
    d["reg_nev"]   = search(r"新注册登记新能源汽车\s*([\d,.]+)\s*万辆", t)
    d["reg_nev_share"] = search(r"占(?:汽车|新车)新注册登记量的\s*([\d.]+)%|占新注册登记汽车数量的\s*([\d.]+)%", t)
    if d["reg_nev_share"] is None:
        m = re.search(r"占(?:汽车|新车)新注册登记量的\s*([\d.]+)%|占新注册登记汽车数量的\s*([\d.]+)%", t)
        if m: d["reg_nev_share"] = num(m.group(1) or m.group(2))
    # 部分 gov.cn 正文未给「新注册登记汽车」绝对量，取自同口径公安部通稿转载
    FIX = {"2026-06": {"reg_car": 1051.0, "driver": 5.67, "car_driver": 5.33},
           "2025-12": {"reg_car": 2619.0},
           "2025-06": {"reg_car": 1250.0}}
    for k, v in FIX.get(date, {}).items():
        if d.get(k) is None: d[k] = v
    d["note"] = ""
    return d

KEYS = ["date","label","motor","car","driver","car_driver","nev","nev_share","bev",
        "reg_motor","reg_car","reg_nev","reg_nev_share","est","note"]

def jv(v):
    if v is None: return "null"
    if isinstance(v, bool): return "true" if v else "false"
    if isinstance(v, str): return json.dumps(v, ensure_ascii=False)
    return str(v)

def main():
    cache = {}
    if os.path.exists(RAW):
        try: cache = json.load(open(RAW, encoding="utf-8"))
        except Exception: pass
    rows = []
    for date, url in sorted(ARTICLES.items(), reverse=True):
        t = cache.get(date, "")
        if not t or "机动车保有量" not in t:
            h = http(url)
            t = plain(h) if h else ""
            if "机动车保有量" in t: cache[date] = t
        d = parse(t, date) if t else None
        if d and d.get("motor"):
            rows.append(d)
            print("  %s: 机动车 %.2f亿 汽车 %.2f亿 新能源 %s万 新注册机动车 %s万" %
                  (date, d["motor"] or 0, d["car"] or 0, d["nev"], d["reg_motor"]))
        else:
            print("  ! %s 解析失败" % date, file=sys.stderr)
    for d in rows: d["est"] = False
    have = {d["date"] for d in rows}
    for d in VERIFIED:
        if d["date"] not in have:
            rows.append(dict(d, est=False))
    rows = interpolate(rows)
    if not rows:
        print("!! 无数据，保留旧文件", file=sys.stderr); return 1
    with open(RAW, "w", encoding="utf-8") as f: json.dump(cache, f, ensure_ascii=False)
    lines = ["    {" + ", ".join("%s: %s" % (k, jv(d.get(k))) for k in KEYS) + "}" for d in rows]
    now = datetime.datetime.now().strftime("%Y-%m-%d %H:%M")
    txt = ("/* 由 fetch_holdings.py 自动生成，请勿手改。源：公安部统计（中国政府网 / 公安部网站转载） */\n"
           "window.HOLDINGS_DATA = {\n  meta: {source: \"公安部交通管理局 · 全国机动车保有量统计\", generated_at: \"%s\"},\n  rows: [\n" % now)
    txt += ",\n".join(lines) + "\n  ]\n};\n"
    tmp = OUT + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f: f.write(txt)
    os.replace(tmp, OUT)
    print("写出 %s: %d 期" % (OUT, len(rows)))
    return 0

if __name__ == "__main__":
    sys.exit(main())
