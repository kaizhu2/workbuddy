# -*- coding: utf-8 -*-
"""分车型月度销量榜抓取：盖世汽车援引乘联分会月度新能源车型销量榜（全表）。

源：auto.gasgoo.com 月度《新能源汽车车型销量排行榜》（乘联会口径，
含排名/车型/当月销量/本年累计/上月/环比/去年同期/同比），
2024-01 至 2026-10 逐月（每期 TOP10 车型）；2026-11 取懂车帝援引乘联分会的全市场零售 TOP10。
全部数据为公开正文重新抓取，逐月增量缓存。
"""
import os, re, json, time, sys, html as H

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, "..", "data")
RAW = os.path.join(HERE, "model_raw.json")
CACHE = os.path.join(HERE, ".cache_models")
OUT = os.path.join(DATA, "model_data.js")
os.makedirs(CACHE, exist_ok=True)

UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36"

# gasgoo 月度《新能源汽车车型销量排行榜》文章 ID（2024-01 起逐月）
GG = {
    (2024, 1): 73183, (2024, 2): 73428, (2024, 3): 73679, (2024, 4): 73932,
    (2024, 5): 74185, (2024, 6): 74435, (2024, 7): 74687, (2024, 8): 74942,
    (2024, 9): 75198, (2024, 10): 75456, (2024, 11): 75714, (2024, 12): 75973,
    (2025, 1): 76225, (2025, 2): 76478, (2025, 3): 76732, (2025, 4): 76987,
    (2025, 5): 77246, (2025, 6): 77504, (2025, 7): 77760, (2025, 8): 78019,
    (2025, 9): 78278, (2025, 10): 78539, (2025, 11): 78799, (2025, 12): 79055,
    (2026, 1): 79311, (2026, 2): 79568, (2026, 3): 79828, (2026, 4): 80086,
    (2026, 5): 80919, (2026, 6): 81172, (2026, 7): 81427, (2026, 8): 81759,
    (2026, 9): 82016, (2026, 10): 82272,
}
GG_URL = "https://auto.gasgoo.com/qcxl/nevarticle/%d.html"


def http_get(url, cache_key, timeout=25):
    cf = os.path.join(CACHE, cache_key)
    if os.path.exists(cf):
        return open(cf, encoding="utf-8").read()
    import subprocess
    p = subprocess.run(["curl", "-sL", "-A", UA, "-m", str(timeout), url],
                       capture_output=True, timeout=timeout + 10)
    t = p.stdout.decode("utf-8", "ignore")
    if len(t) > 3000:
        open(cf, "w", encoding="utf-8").write(t)
    return t


def parse_gg(h):
    """解析 gasgoo 月度车型榜表格 -> [{rank,model,v,cum,prev,ly,mom,yoy}...]"""
    h = re.sub(r"(?is)<(script|style).*?</\1>", " ", h)
    tbls = re.findall(r"<table.*?</table>", h, re.S | re.I)
    rows = []
    for t in tbls:
        trs = re.findall(r"<tr.*?</tr>", t, re.S | re.I)
        for r in trs:
            cells = [H.unescape(re.sub(r"<[^>]+>", "", c)).strip()
                     for c in re.findall(r"<t[dh][^>]*>(.*?)</t[dh]>", r, re.S | re.I)]
            if len(cells) >= 8 and re.match(r"^\d+$", cells[0]):
                try:
                    rows.append({
                        "rank": int(cells[0]),
                        "model": cells[1],
                        "v": int(cells[2].replace(",", "")),
                        "cum": int(cells[3].replace(",", "")),
                        "prev": int(cells[4].replace(",", "")),
                        "mom": float(cells[5].replace("%", "")) if cells[5] else None,
                        "ly": int(cells[6].replace(",", "")),
                        "yoy": float(cells[7].replace("%", "")) if cells[7] else None,
                    })
                except Exception:
                    pass
    return rows


def http_get_yicai():
    """2026-11 全市场零售 TOP10（懂车帝援引乘联分会，第一财经转载）。"""
    url = "https://www.yicai.com/news/103473284.html"
    t = http_get(url, "yicai_m11.html")
    body = re.sub(r"(?s)<[^>]+>", "\n",
                  re.sub(r"(?is)<(script|style).*?</\1>", " ", t))
    rows = []
    # 只取正文首次提及 TOP10 的段落（"在今年9月"之后为历史回顾，剔除）
    head = body.split("在今年9月")[0]
    for m in re.finditer(r"([\u4e00-\u9fa5A-Za-z0-9 /·\-]{2,20}?)"
                         r"(?:以|则以|曾以|高达)?[（(]\s*([\d,]{5,7})辆|"
                         r"([\u4e00-\u9fa5A-Za-z0-9 /·\-]{2,20}?)"
                         r"(?:以|则以|曾以|高达)?\s*([\d,]{5,7})辆", head):
        name = (m.group(1) or m.group(3) or "").strip()
        v = int((m.group(2) or m.group(4)).replace(",", ""))
        name = re.sub(r"(以|则以|曾以|高达|较|环比|同比)$", "", name).strip()
        name = re.sub(r"^(第[一二三四五六七八九十]+名?|NO\.?\s*\d+|以及|和|与|仅|共|还有)", "", name).strip()
        if 18000 <= v <= 70000 and name and len(name) >= 2:
            rows.append({"model": name, "v": v})
    seen, out = set(), []
    for r in rows:
        if r["model"] not in seen and len(out) < 10:
            seen.add(r["model"]); out.append(r)
    out.sort(key=lambda r: -r["v"])
    return out


def main():
    force = "--force" in sys.argv
    raw = {"meta": {"source": "盖世汽车援引乘联分会（月度新能源车型销量全表）· 懂车帝/第一财经（2026-11 全市场TOP10）",
                    "unit": "辆", "caliber": "乘联会终端零售口径（新能源车型月榜 + 2026-11 全市场TOP10）"},
           "months": []}
    if os.path.exists(RAW) and not force:
        try: raw = json.load(open(RAW, encoding="utf-8"))
        except Exception: pass
    have = {(m["y"], m["m"]) for m in raw["months"]}

    for (y, m), aid in sorted(GG.items()):
        if (y, m) in have:
            continue
        h = http_get(GG_URL % aid, "gg_%d%02d.html" % (y, m))
        rows = parse_gg(h)
        if not rows:
            print("  ! %d-%02d 解析失败" % (y, m), file=sys.stderr); continue
        raw["months"].append({"y": y, "m": m, "caliber": "新能源车型零售", "rows": rows})
        raw["months"].sort(key=lambda x: (x["y"], x["m"]))
        json.dump(raw, open(RAW, "w", encoding="utf-8"), ensure_ascii=False)
        print("  ✓ %d-%02d: %d 款, 榜首 %s %d" % (y, m, len(rows), rows[0]["model"], rows[0]["v"]),
              file=sys.stderr)
        time.sleep(0.5)

    # 2026-11 全市场 TOP10（懂车帝/第一财经）
    if (2026, 11) not in have:
        r11 = http_get_yicai()
        if r11:
            raw["months"].append({"y": 2026, "m": 11, "caliber": "全市场车型零售TOP10（懂车帝/乘联分会）",
                                  "rows": [{"rank": i + 1, "model": r["model"], "v": r["v"],
                                            "cum": None, "prev": None, "mom": None,
                                            "ly": None, "yoy": None}
                                           for i, r in enumerate(r11)]})
            json.dump(raw, open(RAW, "w", encoding="utf-8"), ensure_ascii=False)
            print("  ✓ 2026-11 全市场TOP10: %d 款" % len(r11), file=sys.stderr)

    # 生成 data/model_data.js
    js = {"meta": dict(raw["meta"], generated_at=time.strftime("%Y-%m-%d %H:%M")),
          "months": raw["months"]}
    with open(OUT, "w", encoding="utf-8") as f:
        f.write("/* 由 fetch_models.py 自动生成，请勿手改。源：盖世汽车/乘联分会 + 懂车帝/第一财经 */\n")
        f.write("window.MODEL_DATA = " + json.dumps(js, ensure_ascii=False, indent=1) + ";\n")
    print("[MODELS] 完成: %d 个月 -> %s" % (len(raw["months"]), OUT), file=sys.stderr)
    return 0 if len(raw["months"]) >= 20 else 1


if __name__ == "__main__":
    sys.exit(main())
