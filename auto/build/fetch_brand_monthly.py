# -*- coding: utf-8 -*-
"""分品牌月度销量（乘联会 CPCA · 狭义乘用车厂商批售）抓取。

数据源：盖世汽车销量平台（auto.gasgoo.com/qcxl）转载的乘联会《XX月所有车企销量排行榜》，
正文表格字段：排名 / 车企 / 当月销量 / 本年累计 / 上月 / 环比 / 去年同期 / 同比（单位：辆）。
说明：乘联会分品牌数据只有「厂商批售」口径（含出口），中汽协不发布月度分品牌明细
（仅发布前十企业集团累计合计），故分品牌月度模块采用乘联会口径。
输出：build/cpca_brand_raw.json（逐月缓存）+ data/cpca_brand_data.js
"""
import os, re, json, time, sys
import requests

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, "..", "data")
RAW = os.path.join(HERE, "cpca_brand_raw.json")
IDX = os.path.join(HERE, "cpca_brand_ids.json")
OUT = os.path.join(DATA, "cpca_brand_data.js")

UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36")
START = (2024, 1)
LIST = "https://auto.gasgoo.com/qcxl/cqph/Y-0-M-0-SID-0/%d"
MAXPAGE = 43


def get(url, tries=3):
    for i in range(tries):
        try:
            r = requests.get(url, headers={"User-Agent": UA}, timeout=25)
            r.encoding = "utf-8"          # 盖世页面为 UTF-8，requests 默认会误判为 latin-1
            if r.status_code == 200 and len(r.text) > 5000:
                return r.text
        except Exception as e:
            last = e
        time.sleep(1.2 * (i + 1))
    return ""


def build_index(force=False):
    """翻列表页，取每个月份「所有车企销量排行榜」文章链接（另缓存自主/合资用于补月）。"""
    if os.path.exists(IDX) and not force:
        return json.load(open(IDX, encoding="utf-8"))
    found = {}
    for p in range(1, MAXPAGE + 1):
        h = get(LIST % p)
        if not h:
            continue
        for u, t, d in re.findall(
                r'<a href="(http://auto\.gasgoo\.com/qcxl/article/\d+\.html)"[^>]*>([^<]+)</a>'
                r'<span class="time">([^<]+)</span>', h):
            found[t.strip()] = {"url": u, "date": d}
        time.sleep(0.15)
    json.dump(found, open(IDX, "w", encoding="utf-8"), ensure_ascii=False, indent=0)
    return found


def parse_table(h):
    """解析正文表格：排名/车企/当月/累计/上月/环比/去年同期/同比。"""
    m = re.search(r"<table.*?</table>", h, re.S)
    if not m:
        return []
    rows = []
    for tr in re.findall(r"<tr.*?</tr>", m.group(0), re.S):
        tds = [re.sub(r"<[^>]+>", "", x).replace("&nbsp;", " ").strip()
               for x in re.findall(r"<td.*?</td>", tr, re.S)]
        if len(tds) < 8:
            continue
        name = tds[1]
        if not name or name == "车企":
            continue
        def n(s):
            s = s.replace(",", "").replace("%", "").strip()
            try:
                return float(s)
            except Exception:
                return None
        rows.append({"rank": int(n(tds[0]) or 0), "name": name,
                     "v": n(tds[2]), "ytd": n(tds[3]), "prev": n(tds[4]),
                     "mom": n(tds[5]), "ly": n(tds[6]), "yoy": n(tds[7])})
    return rows


def main():
    idx = build_index("--reindex" in sys.argv)
    raw = json.load(open(RAW, encoding="utf-8")) if os.path.exists(RAW) else {}
    months = []
    y, m = START
    while (y, m) <= (2026, 11):
        months.append("%d-%02d" % (y, m))
        m += 1
        if m > 12:
            y, m = y + 1, 1

    need = [k for k in months if k not in raw]
    for key in need:
        y, m = key.split("-")
        t = "%s年%d月所有车企销量排行榜" % (y, int(m))
        item = idx.get(t)
        if not item:
            # 该月「所有」未发布：用「自主 + 合资」合并
            parts = []
            for tt in ("%s年%d月自主车企销量排行榜" % (y, int(m)),
                       "%s年%d月合资车企销量排行榜" % (y, int(m))):
                it = idx.get(tt)
                if it:
                    rows = parse_table(get(it["url"]))
                    if rows:
                        parts.append(rows)
            if len(parts) == 2:
                merged = []
                for rows in parts:
                    merged += rows
                merged.sort(key=lambda r: -(r["v"] or 0))
                for i, r in enumerate(merged):
                    r["rank"] = i + 1
                raw[key] = {"src": "自主+合资合并", "rows": merged}
                print("  + %s 合并自主/合资 %d 家" % (key, len(merged)))
        else:
            rows = parse_table(get(item["url"]))
            if rows:
                raw[key] = {"src": item["url"], "rows": rows}
                print("  + %s %d 家" % (key, len(rows)))
        time.sleep(0.3)
        if len(raw) % 6 == 0:
            json.dump(raw, open(RAW, "w", encoding="utf-8"), ensure_ascii=False, indent=0)

    json.dump(raw, open(RAW, "w", encoding="utf-8"), ensure_ascii=False, indent=0)
    build_js(raw, months)


def build_js(raw, months):
    months = [k for k in months if k in raw and raw[k]["rows"]]
    # 品牌池：按最近完整年度累计销量取前 30，且至少覆盖 24 个月
    totals = {}
    for k in months:
        for r in raw[k]["rows"]:
            totals.setdefault(r["name"], {"ytd": 0, "n": 0})
            totals[r["name"]]["ytd"] = max(totals[r["name"]]["ytd"], r["ytd"] or 0)
            totals[r["name"]]["n"] += 1
    cands = [n for n, v in totals.items() if v["n"] >= min(24, len(months))]
    cands.sort(key=lambda n: -totals[n]["ytd"])
    brands = cands[:30]
    series = {}
    for b in brands:
        arr = []
        for k in months:
            row = next((r for r in raw[k]["rows"] if r["name"] == b), None)
            arr.append({
                "v": row["v"] if row else None,
                "ytd": row["ytd"] if row else None,
                "mom": row["mom"] if row else None,
                "yoy": row["yoy"] if row else None,
                "rank": row["rank"] if row else None,
            })
        series[b] = arr
    # 月度大盘（全部车企合计）用于份额
    tot = []
    for k in months:
        rows = raw[k]["rows"]
        tot.append(round(sum(r["v"] or 0 for r in rows)))
    out = {
        "meta": {
            "asof": months[-1] if months else "",
            "updated": time.strftime("%Y-%m-%d %H:%M"),
            "unit": "辆",
            "months": months,
            "total": tot,
            "source": "乘联分会 CPCA《月度厂商销量快报》（盖世汽车销量平台转载表格）",
            "note": "口径为狭义乘用车厂商批售（含出口、含新能源），车企名为乘联会厂商统计口径（如「比亚迪汽车」含比亚迪品牌与腾势/方程豹等，不含商用车）；与中汽协「集团口径含商用车」不可直接比较。",
        },
        "brands": brands,
        "series": series,
    }
    s = json.dumps(out, ensure_ascii=False, separators=(",", ":"))
    open(OUT, "w", encoding="utf-8").write(
        "/* 由 fetch_brand_monthly.py 自动生成，请勿手改。单位：辆（厂商批售） */\n"
        "window.CPCA_BRAND_DATA = " + s + ";\n")
    print("[BRAND] %s · %d 月 · %d 品牌 · %d 字节" % (OUT, len(months), len(brands), len(s)))


if __name__ == "__main__":
    main()
