# -*- coding: utf-8 -*-
"""
品牌周订单（第三方调研，非交付）

数据来源：网易号「极速车情speed」每周发布的《X年第NN周国内新能源汽车周订单》，
原始数据为「新能源探索录」整合国内第三方统计机构的订单调研口径（大定/小定，非交付、非上险）。

为什么要单独一个数据集：
  2025-03 中汽协倡议停止发布销量周榜后，官方口径（批售/交付/上险）已无品牌周频；
  现存品牌周频只有第三方订单调研。本站把它单独成页、明确标注口径，不与月度官方销量混用。

抓取方式：
  1) 抓网易号主页（最近约 100 篇，覆盖约一个月）→ 找出「第NN周国内新能源汽车周订单」文章；
  2) 逐篇解析正文「品牌：NNNNN辆」；
  3) 只补尚未缓存的周次，历史不覆盖；
  4) 另保留少量补录（SEED）用于把窗口往前接上。

输出：data/weekly_orders_raw.json、data/weekly_orders_data.js
"""
import json
import os
import re
import sys
import datetime
import urllib.request

BASE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(BASE, "..", "data")
RAW = os.path.join(DATA, "weekly_orders_raw.json")
JS = os.path.join(DATA, "weekly_orders_data.js")

UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/120.0 Safari/537.36")

MEDIA_PAGE = "https://www.163.com/dy/media/T1749192887800.html"

# 补录：网易号主页只保留最近约一个月，更早的周次用它自己的往期文章补齐
SEED = [
    "https://www.evchanye.com/2026/1029/54750.shtml",   # 第43周（10/19-10/25）
]

# 品牌别名 → 统一名称
ALIAS = {
    "比亚迪（王朝+海洋）": "比亚迪", "比亚迪(王朝+海洋)": "比亚迪", "比亚迪王朝海洋": "比亚迪",
    "比亚迪": "比亚迪", "王朝海洋": "比亚迪",
    "方程豹": "方程豹",
    "银河": "银河", "吉利银河": "银河",
    "极氪": "极氪",
    "零跑": "零跑",
    "鸿蒙智行（五界）": "鸿蒙智行", "鸿蒙智行": "鸿蒙智行",
    "理想": "理想", "理想汽车": "理想",
    "蔚来集团": "蔚来", "蔚来（集团）": "蔚来", "蔚来": "蔚来",
    "小米": "小米", "小米汽车": "小米",
    "小鹏": "小鹏", "小鹏汽车": "小鹏",
    "特斯拉": "特斯拉",
    "极狐": "极狐",
    "长安启源": "启源", "启源": "启源",
    "长安深蓝": "深蓝", "深蓝": "深蓝", "深蓝汽车": "深蓝",
    "名爵": "MG", "MG": "MG", "名爵MG": "MG",
}
ORDER = ["比亚迪", "银河", "零跑", "鸿蒙智行", "特斯拉", "理想", "小米",
         "启源", "蔚来", "方程豹", "小鹏", "极狐", "MG", "深蓝", "极氪"]


def get(url):
    try:
        import requests
        r = requests.get(url, headers={"User-Agent": UA}, timeout=30)
        r.encoding = r.apparent_encoding or "utf-8"
        return r.text
    except ImportError:
        pass
    req = urllib.request.Request(url, headers={"User-Agent": UA,
                                               "Accept-Encoding": "identity"})
    with urllib.request.urlopen(req, timeout=30) as r:
        raw = r.read()
    for enc in ("utf-8", "gb18030"):
        try:
            return raw.decode(enc)
        except UnicodeDecodeError:
            continue
    return raw.decode("utf-8", "ignore")


def plain(html_text):
    t = re.sub(r"<script.*?</script>", " ", html_text, flags=re.S)
    t = re.sub(r"<style.*?</style>", " ", t, flags=re.S)
    t = re.sub(r"<[^>]+>", "\n", t)
    t = t.replace("&nbsp;", " ").replace("&amp;", "&").replace("&quot;", '"')
    return t


def week_dates(text, week):
    """优先从正文取「11.16-11.22」；取不到就用 ISO 周推算"""
    m = re.search(r"(\d{1,2})\.(\d{1,2})\s*[-—~至]\s*(\d{1,2})\.(\d{1,2})", text)
    if m:
        y = 2026
        m1, d1, m2, d2 = (int(x) for x in m.groups())
        try:
            s = datetime.date(y, m1, d1)
            e = datetime.date(y, m2, d2)
            if e < s:
                e = e.replace(year=y + 1)
            return s.isoformat(), e.isoformat()
        except ValueError:
            pass
    s = datetime.date.fromisocalendar(2026, week, 1)
    return s.isoformat(), (s + datetime.timedelta(days=6)).isoformat()


def parse_article(url):
    html_text = get(url)
    body = re.search(r'<div class="post_body">(.*?)<div class="post_', html_text, flags=re.S)
    text = plain(body.group(1) if body else html_text)

    m = re.search(r"第\s*(\d{1,2})\s*周", text)
    if not m:
        return None
    week = int(m.group(1))

    items = {}
    for line in text.split("\n"):
        line = line.strip().replace("，", ",")
        if not line or "数据来源" in line or "环比" not in line:
            continue
        mm = re.match(r"^([\u4e00-\u9fa5A-Za-z（）()+]{2,14})\s*[：:]\s*([\d,]+)\s*[辆台]", line)
        if not mm:
            continue
        name_raw = mm.group(1).strip()
        name = ALIAS.get(name_raw)
        if not name:
            for k, v in ALIAS.items():
                if name_raw.startswith(k):
                    name = v
                    break
        if not name:
            continue
        val = int(mm.group(2).replace(",", ""))
        if 500 <= val <= 200000:
            items[name] = val

    if len(items) < 8:
        return None

    s, e = week_dates(text, week)
    return {
        "week": week,
        "s": s,
        "e": e,
        "brands": items,
        "total": sum(items.values()),
        "source_url": url,
    }


def discover():
    """从网易号主页找周订单文章（最近约一个月）"""
    html_text = get(MEDIA_PAGE)
    found = []
    for chunk in re.findall(r'<li class="js-item item">(.*?)</li>', html_text, flags=re.S):
        m = re.search(r'href="(https://www\.163\.com/dy/article/(\w+)\.html)', chunk)
        ti = re.search(r'alt="([^"]*)"', chunk)
        if not m or not ti:
            continue
        title = ti.group(1)
        if "周订单" in title and "高盛" not in title:
            found.append(m.group(1))
    # 去重保序
    out = []
    for u in found:
        if u not in out:
            out.append(u)
    return out


def main():
    os.makedirs(DATA, exist_ok=True)

    saved = {"meta": {"source": "极速车情 / 新能源探索录（第三方订单调研）"}, "weeks": []}
    if os.path.exists(RAW):
        with open(RAW, encoding="utf-8") as f:
            saved = json.load(f)

    have = {w["week"] for w in saved["weeks"]}
    urls = discover() + SEED
    added, failed = 0, 0

    for u in urls:
        try:
            rec = parse_article(u)
        except Exception as exc:                     # 单篇失败不影响整体
            print("  抓取失败:", u, exc, file=sys.stderr)
            failed += 1
            continue
        if not rec:
            continue
        if rec["week"] in have:
            continue
        saved["weeks"].append(rec)
        have.add(rec["week"])
        added += 1

    saved["weeks"].sort(key=lambda w: w["week"])
    saved["meta"]["generated_at"] = datetime.datetime.now().strftime("%Y-%m-%d %H:%M")
    saved["meta"]["weeks"] = len(saved["weeks"])
    saved["meta"]["latest"] = saved["weeks"][-1]["week"] if saved["weeks"] else None

    with open(RAW, "w", encoding="utf-8") as f:
        json.dump(saved, f, ensure_ascii=False, indent=1)

    weeks = saved["weeks"]
    js = {
        "meta": {
            "source": saved["meta"]["source"],
            "generated_at": saved["meta"]["generated_at"],
            "unit": "辆",
            "note": "第三方调研订单口径（大定/小定），非交付、非上险；同一周不同机构差异较大，本站固定单一来源以保可比。",
        },
        "weeks": [
            {
                "w": w["week"],
                "s": w["s"],
                "e": w["e"],
                "total": w["total"],
                "items": [{"n": n, "v": w["brands"][n]} for n in ORDER if n in w["brands"]],
            }
            for w in weeks
        ],
    }
    with open(JS, "w", encoding="utf-8") as f:
        f.write("window.WEEKLY_ORDERS = ")
        json.dump(js, f, ensure_ascii=False, separators=(",", ":"))
        f.write(";\n")

    last = weeks[-1] if weeks else None
    print("新增 %d 周，累计 %d 周（失败 %d 篇）" % (added, len(weeks), failed))
    if last:
        print("最新：第%d周 %s~%s，%d 个品牌，合计 %s 辆"
              % (last["week"], last["s"], last["e"], len(last["brands"]),
                 format(last["total"], ",")))


if __name__ == "__main__":
    main()
