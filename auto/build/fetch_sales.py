# -*- coding: utf-8 -*-
"""核心标的销量/ASP 数据集：由 sales_curated.json + equities_data.js 合并生成。

销量仅采用公司产销快报、年报或权威公开报道可核验的年度整车销量；
2026E 仅列公开销量目标，未披露留空；ASP 优先采用财报汽车业务收入÷销量口径。
不联网、不估算，空白即在页面显示「—」。
"""
import os, re, json, time

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, "..", "data")
SRC = os.path.join(HERE, "sales_curated.json")
EQ = os.path.join(DATA, "equities_data.js")
OUT = os.path.join(DATA, "sales_data.js")

YEARS = [str(y) for y in range(2016, 2026)] + ["2026E", "2027E"]


def load_js(name, var):
    s = open(name, encoding="utf-8").read()
    m = re.search(r"window\." + var + r"\s*=\s*(\{.*\})\s*;", s, re.S)
    return json.loads(m.group(1))


def main():
    cur = json.load(open(SRC, encoding="utf-8"))
    eq = load_js(EQ, "EQUITIES_DATA")
    index = {}
    for r in cur["rows"]:
        for code in [r["code"]] + r.get("aliases", []):
            index[code] = r

    rows = []
    for c in eq["companies"]:
        r = index.get(c["code"], {})
        sales = r.get("sales", {})
        asp = r.get("asp", {})
        rows.append({
            "co": c["name"], "code": c["code"], "mkt": c["market"],
            "aliases": r.get("aliases", []),
            "brand": r.get("brand", c["name"]),
            "sales": [sales.get(y) for y in YEARS],
            "asp24": asp.get("2024"), "asp25": asp.get("2025"),
            "source": r.get("source", "未取得可核验公开值"),
            "note": r.get("note", "该上市公司未纳入本次可核验销量整理，表中留空。"),
        })
    data = {
        "meta": {
            "unit": "万辆 / 万元",
            "years": YEARS,
            "generated_at": time.strftime("%Y-%m-%d %H:%M"),
            "source": "公司产销快报 · 年度报告 · 公司官网 · 权威公开报道",
            "rule": cur["meta"]["rule"],
        },
        "rows": rows,
    }
    s = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
    open(OUT, "w", encoding="utf-8").write(
        "/* 由 fetch_sales.py 自动生成，请勿手改。销量单位：万辆；ASP 单位：万元 */\n"
        "window.SALES_DATA = " + s + ";\n")
    filled = sum(1 for r in rows if any(v is not None for v in r["sales"]))
    print("[SALES] 写出 %s，公司 %d 行（有销量 %d 行）" % (OUT, len(rows), filled))


if __name__ == "__main__":
    main()
