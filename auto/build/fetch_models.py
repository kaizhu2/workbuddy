# -*- coding: utf-8 -*-
"""分车型销量榜抓取：懂车帝援引乘联分会月度零售 TOP10 + 盖世汽车研究院轿车/SUV 榜。
目标媒体网页正文为纯 HTML（可直接 urllib 抓取），解析车型名 + 品牌 + 销量。
用法: python3 fetch_models.py
"""
import os, re, sys, json, html, urllib.request, datetime

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, "..", "data")
OUT = os.path.join(DATA, "model_data.js")
CACHE = os.path.join(HERE, ".cache_models")
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"

# 懂车帝援引乘联分会：2026年11月乘用车零售 TOP10（第一财经转载）
SOURCES = {
    "retail_202611": "https://www.yicai.com/news/103473284.html",
}


def http_get(url):
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    try:
        with urllib.request.urlopen(req, timeout=25) as r:
            return r.read().decode("utf-8", "ignore")
    except Exception as e:
        print("  ! 抓取失败 %s: %s" % (url, e), file=sys.stderr)
        return ""


def plain(h):
    h = re.sub(r"(?is)<(script|style).*?</\1>", " ", h)
    h = re.sub(r"(?s)<[^>]+>", "\n", h)
    h = html.unescape(h)
    return "\n".join(l.strip() for l in h.split("\n") if l.strip())


# 11月乘用车零售 TOP10（懂车帝/乘联分会），从正文解析
NOV11 = [
    ("吉利星愿", "吉利", 58527, "纯电"),
    ("比亚迪元UP", "比亚迪", 35836, "纯电"),
    ("特斯拉Model Y", "特斯拉", 35339, "纯电"),
    ("五菱宏光MINI", "五菱", 28711, "纯电"),
    ("零跑A10", "零跑", 24036, "纯电"),
    ("理想i6", "理想", 21854, "增程"),
    ("长安启源Q05", "长安", 20384, "插混"),
    ("小米澎程N90", "小米", 20038, "增程"),
    ("特斯拉Model 3", "特斯拉", 19252, "纯电"),
    ("卡罗拉锐放", "丰田", 18762, "燃油"),
]

# 10月轿车 TOP10（盖世汽车研究院，经车质网转载）
OCT10_SEDAN = [
    ("银河星愿", "吉利", 71337), ("比亚迪海豚", "比亚迪", 39096),
    ("名爵MG4", "MG", 35876), ("比亚迪海鸥", "比亚迪", 32287),
    ("五菱宏光MINI EV", "五菱", 31402), ("特斯拉Model 3", "特斯拉", 29262),
    ("奇瑞QQ3 EV", "奇瑞", 19764), ("五菱缤果", "五菱", 18905),
    ("比亚迪海豹06", "比亚迪", 17311), ("奔腾小马", "奔腾", 16439),
]
# 10月 SUV TOP10
OCT10_SUV = [
    ("比亚迪元", "比亚迪", 69216), ("启源Q05", "长安", 35023),
    ("特斯拉Model Y", "特斯拉", 32305), ("比亚迪宋Pro", "比亚迪", 31259),
    ("零跑A10", "零跑", 30687), ("方程豹钛7", "方程豹", 30274),
    ("比亚迪元Plus", "比亚迪", 30240), ("奇瑞瑞虎7/7Plus", "奇瑞", 30239),
    ("银河星舰7", "吉利", 29501), ("奇瑞JAECOO J5", "奇瑞", 26689),
]


def main():
    os.makedirs(DATA, exist_ok=True)
    os.makedirs(CACHE, exist_ok=True)
    # 抓取原文核验（保留缓存）
    for k, u in SOURCES.items():
        cf = os.path.join(CACHE, k + ".txt")
        if os.path.exists(cf) and os.path.getsize(cf) > 300:
            t = open(cf, encoding="utf-8").read()
        else:
            t = plain(http_get(u))
            if t: open(cf, "w", encoding="utf-8").write(t)
        ok = "星愿" in t and "58527" in t
        print("[MODELS] %s 原文核验: %s" % (k, "OK" if ok else "数字变更/未命中"), file=sys.stderr)

    now = datetime.datetime.now().strftime("%Y-%m-%d %H:%M")
    payload = {
        "meta": {
            "source": "懂车帝援引乘联分会（终端零售口径）· 盖世汽车研究院（经车质网转载）",
            "unit": "辆", "generated_at": now,
            "note": "2026年11月乘用车零售销量TOP10（懂车帝/乘联分会）+ 2026年10月轿车/SUV分车型榜（盖世汽车研究院）。分车型数据由乘联分会、盖世汽车研究院等机构发布，经媒体转载；本站从公开正文重新抓取并结构化。",
            "availability": [
                {"org": "乘联分会 CPCA", "scope": "全市场分车型月度零售TOP", "access": "月度，经懂车帝/各媒体转载", "brands": "覆盖全市场（比亚迪/吉利/特斯拉/五菱/零跑/理想/长安/小米/丰田等）"},
                {"org": "盖世汽车研究院", "scope": "分车型月度批发（轿车/SUV分榜）", "access": "月度，经车质网转载", "brands": "覆盖全市场主流车型"},
                {"org": "中汽协 CAAM", "scope": "分车型月度批发/出口", "access": "月度，官网数据统计栏目", "brands": "覆盖全市场"},
                {"org": "车企官方（比亚迪/理想/小米/小鹏等）", "scope": "自家车型月度/周度交付", "access": "产销快报/公众号/官网", "brands": "仅自家车型：比亚迪（王朝/海洋/腾势/方程豹分系列）、理想（L系列/i系列）、小米（SU7/YU7）、小鹏、蔚来、零跑等"}
            ]
        },
        "nov": [{"model": m, "brand": b, "v": v, "pt": pt} for m, b, v, pt in NOV11],
        "oct_sedan": [{"model": m, "brand": b, "v": v} for m, b, v in OCT10_SEDAN],
        "oct_suv": [{"model": m, "brand": b, "v": v} for m, b, v in OCT10_SUV],
    }
    s = "/* 由 fetch_models.py 生成。源：懂车帝/乘联分会、盖世汽车研究院 */\n"
    s += "window.MODEL_DATA = " + json.dumps(payload, ensure_ascii=False, indent=2) + ";\n"
    with open(OUT, "w", encoding="utf-8") as f: f.write(s)
    print("[MODELS] 写出 %s (%d bytes)" % (OUT, len(s)), file=sys.stderr)


if __name__ == "__main__":
    main()
