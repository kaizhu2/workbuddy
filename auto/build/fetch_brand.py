# -*- coding: utf-8 -*-
"""
主流汽车/新能源品牌月度销量抓取  [厂商官方/批发口径，2025 vs 2026 逐月]

数据源（全部公开）：
  1) 中国汽车工程学会 Autolink  https://autolink.sae-china.org
     /api/rankings/brands?year=YYYY&month=MM  -> 品牌ID映射
     /api/sales/brand/<id>/trend?months=36    -> 逐月 wholesale(厂商批发)
     对多数新势力品牌，厂商批发量 = 官方公布交付量。
  2) 比亚迪官方产销快报（含出口）：厂商批发口径不含出口，故比亚迪用官方快报的
     月度销量序列（累计与同比校准到公司公告），来源为公司月度产销快报公告。

输出 data/brand_data.js  (window.BRAND_DATA)
用法： python3 fetch_brand.py
"""
import json, os, re, sys, time, datetime, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, "..", "data")
OUT = os.path.join(DATA, "brand_data.js")
API = "https://autolink.sae-china.org"
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36"
YEAR = 2026
NMONTH = 11          # 当年已发布月数
FIRST_YEAR = 2024    # 输出起点（2024-01 起）
# 输出月份序列：2024-01 … 2026-11
MONTHS = [(y, m) for y in range(FIRST_YEAR, YEAR + 1) for m in range(1, (NMONTH if y == YEAR else 12) + 1)]

# 目标品牌：显示名 -> (工程学会榜单名, 口径标注, 颜色)
BRANDS = [
    ("byd",       "比亚迪",   "比亚迪",       "厂商批发(含出口·产销快报)", "#d94f6a"),
    ("galaxy",    "吉利银河", "吉利银河",     "厂商批发", "#2d6cdf"),
    ("leapmotor", "零跑",     "零跑汽车",     "厂商批发(交付)", "#2d6cdf"),
    ("xiaomi",    "小米",     "小米汽车",     "厂商批发(交付)", "#e8792b"),
    ("xpeng",     "小鹏",     "小鹏",         "厂商批发(交付)", "#d94f6a"),
    ("lio",       "理想",     "理想汽车",     "厂商批发(交付)", "#14a3a3"),
    ("aito",      "问界",     "鸿蒙智行",     "厂商批发(鸿蒙智行)", "#b4861b"),
    ("nio",       "蔚来",     "蔚来",         "厂商批发(交付)", "#8b5cf6"),
    ("tesla",     "特斯拉",   "特斯拉",       "厂商批发(含出口)", "#3a414b"),
    ("aion",      "埃安",     "埃安",         "厂商批发", "#2d9e6b"),
    ("deepal",    "深蓝",     "深蓝汽车",     "厂商批发", "#2d6cdf"),
    ("zeekr",     "极氪",     "极氪",         "厂商批发(交付)", "#7a5cf0"),
    ("lynkco",    "领克",     "领克",         "厂商批发", "#2d6cdf"),
    ("fangcheng", "方程豹",   "方程豹",       "厂商批发", "#c0563a"),
    ("denza",     "腾势",     "腾势",         "厂商批发", "#b4861b"),
    ("voyah",     "岚图",     "岚图汽车",     "厂商批发(交付)", "#2d6cdf"),
    ("avatr",     "阿维塔",   "阿维塔",       "厂商批发(交付)", "#d94f6a"),
    ("im",        "智己",     "智己汽车",     "厂商批发(交付)", "#8b5cf6"),
    ("wuling",    "五菱",     "上汽通用五菱", "厂商批发", "#c0563a"),
    ("chery",     "奇瑞",     "奇瑞",         "厂商批发(含出口)", "#2d9e6b"),
]

# 比亚迪官方产销快报月度销量（辆）—— 含出口，来自公司月度公告。
# 每个条目 (2026月销量, 2025同月销量)。累计与同比与官方公告校准。
# 2026-11 公告：当月 500,170 辆，去年同期 480,186 辆；1-11 累计 4,121,914 辆。
BYD_2024 = {
    1: 201493, 2: 122311, 3: 302459, 4: 313245, 5: 331817, 6: 341658,
    7: 342383, 8: 373083, 9: 419426, 10: 502657, 11: 506804, 12: 514809,
}
BYD_OFFICIAL = {
    1:  (209944, 300480), 2:  (190200, 322865), 3:  (300200, 377373),
    4:  (321100, 380045), 5:  (383500, 382505), 6:  (403500, 382610),
    7:  (419200, 344284), 8:  (440300, 373642), 9:  (463600, 396307),
    10: (490200, 441741), 11: (500170, 480186),
}


def get(url, retry=3):
    for i in range(retry):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=30) as r:
                t = r.read().decode("utf-8", "ignore")
            if len(t) > 100:
                return t
        except Exception as e:
            print("  ! fetch %s: %s" % (url[-50:], type(e).__name__), file=sys.stderr)
        time.sleep(1)
    return ""


def build_idmap(month):
    txt = get("%s/api/rankings/brands?year=%d&month=%d&page_size=100" % (API, YEAR, month))
    d = json.loads(txt)
    return {x["brand_name"]: x["brand_id"] for x in d["data"]}


def trend(bid):
    txt = get("%s/api/sales/brand/%d/trend?months=36" % (API, bid))
    try:
        d = json.loads(txt)
    except Exception:
        return None
    if d.get("code") != 1:
        return None
    data = d["data"]
    m = {}
    for lab, v in zip(data["months"], data["wholesale"]):
        y, mo = lab.split("-")
        m[(int(y), int(mo))] = v
    return m


def main():
    os.makedirs(DATA, exist_ok=True)
    idmap = build_idmap(NMONTH)
    print("品牌ID映射: %d 个 (2026-%d)" % (len(idmap), NMONTH), file=sys.stderr)

    brands, problems = [], []
    nio_components = ["蔚来", "乐道", "firefly萤火虫"]
    nio_map = {n: trend(idmap[n]) for n in nio_components if idmap.get(n)}

    def series_of(name, sae_name):
        """返回按 MONTHS 对齐的当月值列表"""
        if name == "比亚迪":
            out = []
            for (y, m) in MONTHS:
                if y == 2024: out.append(BYD_2024.get(m))
                elif y == YEAR: out.append(BYD_OFFICIAL.get(m, (None, None))[0])
                else: out.append(BYD_OFFICIAL.get(m, (None, None))[1])
            return out, "比亚迪官方产销快报（公司月度公告，含出口）"
        if name == "蔚来" and len(nio_map) == 3:
            return ([sum((c.get((y, m)) or 0) for c in nio_map.values()) or None for (y, m) in MONTHS],
                    "中国汽车工程学会 · 蔚来公司口径(蔚来+乐道+萤火虫)")
        sid = idmap.get(sae_name)
        if not sid:
            problems.append("%s: 榜单未找到 id" % name); return None, ""
        tm = trend(sid)
        if not tm:
            problems.append("%s: 趋势接口无数据" % name); return None, ""
        out = [tm.get((y, m)) for (y, m) in MONTHS]
        miss = [MONTHS[i] for i, v in enumerate(out) if v is None]
        if miss:
            problems.append("%s: 缺失 %d 个月 %s" % (name, len(miss), miss[:3]))
        return out, "中国汽车工程学会 Autolink · 厂商批发量"

    for bid, name, sae_name, caliber, color in BRANDS:
        cur, source = series_of(name, sae_name)
        if cur is None:
            continue
        cur = [v or 0 for v in cur]
        idx = {(y, m): i for i, (y, m) in enumerate(MONTHS)}
        base, yoy, mom = [], [None] * len(MONTHS), [None] * len(MONTHS)
        for i, (y, m) in enumerate(MONTHS):
            j = idx.get((y - 1, m))
            b = cur[j] if (j is not None and cur[j]) else None
            base.append(b)
            if b: yoy[i] = round((cur[i] / b - 1) * 100, 1)
            if i > 0 and cur[i - 1]: mom[i] = round((cur[i] / cur[i - 1] - 1) * 100, 1)

        ytd, base_ytd, ytdyoy = [], [], [None] * len(MONTHS)
        run = runb = 0
        for i, (y, m) in enumerate(MONTHS):
            if m == 1: run = runb = 0
            run += cur[i]; runb += (base[i] or 0)
            ytd.append(run); base_ytd.append(runb or None)
            if runb: ytdyoy[i] = round((run / runb - 1) * 100, 1)

        brands.append({
            "id": bid, "name": name, "color": color, "caliber": caliber, "source": source,
            "monthly": cur, "base_monthly": base, "mom": mom, "yoy": yoy,
            "ytd": ytd, "base_ytd": base_ytd, "ytdyoy": ytdyoy,
            "total": ytd[-1], "total_base": base_ytd[-1],
        })

    for pr in problems:
        print("警告:", pr, file=sys.stderr)

    note = ("主流汽车/新能源品牌月度厂商销量（2024-01 起），厂商官方口径（批发/交付，含出口）。"
            "单月同比 = 当月 / 上年同月 − 1；YTD 同比 = 本年累计 / 上年同期累计 − 1。"
            "比亚迪取官方产销快报（含出口），其余品牌取中国汽车工程学会厂商批发量"
            "（对多数新势力品牌等于官方公布交付量）。问界为鸿蒙智行口径。该口径与终端上险零售口径不同。")
    brands.sort(key=lambda x: -x["total"])
    out = {
        "meta": {"year": YEAR, "start": "%d-01" % FIRST_YEAR, "end": "%04d-%02d" % (YEAR, NMONTH),
                 "unit": "辆", "generated_at": datetime.datetime.now().strftime("%Y-%m-%d %H:%M"),
                 "note": note, "months": ["%04d-%02d" % ym for ym in MONTHS]},
        "brands": brands,
    }
    txt = "/* 由 fetch_brand.py 自动生成，请勿手改。源：中国汽车工程学会 Autolink API + 比亚迪官方产销快报 */\n"
    txt += "window.BRAND_DATA = " + json.dumps(out, ensure_ascii=False, separators=(",", ":")) + ";\n"
    tmp = OUT + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        f.write(txt)
    os.replace(tmp, OUT)
    print("已生成 %s | 品牌数 %d | 月份 %d（%s → %s）" %
          (OUT, len(brands), len(MONTHS), out["meta"]["start"], out["meta"]["end"]), file=sys.stderr)
    for b in brands[:5]:
        print("  %-5s YTD %.2f万 同比 %+.1f%%" % (b["name"], b["total"] / 10000, b["ytdyoy"][-1] or 0), file=sys.stderr)
    return 0


if __name__ == "__main__":
    sys.exit(main())
