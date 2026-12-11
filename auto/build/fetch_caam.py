# -*- coding: utf-8 -*-
"""中汽协 CAAM 月度产销数据（工信部装备工业一司转载 · 数据源注明来自中国汽车工业协会）

 source: https://wap.miit.gov.cn/gxsj/tjfx/zbgy/qc/index.html
 每月《汽车工业经济运行情况》正文含：汽车产销、乘用车/商用车产销、新能源汽车产销、
 汽车整车出口与新能源出口、 penetration、1-N 月累计。文本可解析，无需浏览器。

 用法: python3 fetch_caam.py
 输出: ../data/caam_data.js
"""
import os, re, sys, json, html, datetime, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, "..", "data")
OUT = os.path.join(DATA, "caam_data.js")
RAW = os.path.join(HERE, "caam_raw.json")
# 工信部装备工业一司《汽车工业经济运行情况》文章 URL（数据来自中汽协）。
# 列表页由 JS 动态加载，脚本无法枚举，故维护此映射；每月新文章发布后在此追加一行即可。
# 列表页：https://wap.miit.gov.cn/gxsj/tjfx/zbgy/qc/index.html
ARTICLES = {
    "2024-12": "https://www.miit.gov.cn/gxsj/tjfx/zbgy/qc/art/2025/art_a8895b6aa6d449e2861d027b0d85a2dd.html",
    "2024-11": "https://www.miit.gov.cn/gxsj/tjfx/zbgy/qc/art/2024/art_5d4ca80c31af456f8b8bf4a3fdd57d11.html",
    "2024-10": "https://www.miit.gov.cn/gxsj/tjfx/zbgy/qc/art/2024/art_9d5df3147532458c935366a1ccd68f51.html",
    "2024-09": "https://www.miit.gov.cn/gxsj/tjfx/zbgy/qc/art/2024/art_be025f4f66ef42d78af0d4622e07eebb.html",
    "2024-08": "https://www.miit.gov.cn/gxsj/tjfx/zbgy/qc/art/2024/art_c88c8739d75a43bea2f6941348941c31.html",
    "2024-07": "https://www.miit.gov.cn/gxsj/tjfx/zbgy/qc/art/2024/art_baffba0816da4bd6a928563a5b6c5558.html",
    "2024-06": "https://www.miit.gov.cn/gxsj/tjfx/zbgy/qc/art/2024/art_3dff2eb026d14e36b9ec6065840d3fdc.html",
    "2024-05": "https://www.miit.gov.cn/gxsj/tjfx/zbgy/qc/art/2024/art_569892b2e91c4deaa8e865025922b276.html",
    "2024-04": "https://www.miit.gov.cn/gxsj/tjfx/zbgy/qc/art/2024/art_c4e8e240e8ac44e1989c9d1e1d58ac8d.html",
    "2024-03": "https://www.miit.gov.cn/gxsj/tjfx/zbgy/qc/art/2024/art_44af73fb960c4b0087ba49c16b0dfcb3.html",
    "2024-02": "https://www.miit.gov.cn/gxsj/tjfx/zbgy/qc/art/2024/art_36f25d953fde42f495cdcf8d5a59a74c.html",
    "2024-01": "https://www.miit.gov.cn/gxsj/tjfx/zbgy/qc/art/2024/art_043ad8e74de347609453198be6afe7fe.html",
    "2026-11": "https://wap.miit.gov.cn/gxsj/tjfx/zbgy/qc/art/2026/art_cd92b17515fc4b64a96e7e830a92c299.html",
    "2026-10": "https://wap.miit.gov.cn/gxsj/tjfx/zbgy/qc/art/2026/art_dcf1d4bac0964f13b6eb4a3aa062fc65.html",
    "2026-09": "https://wap.miit.gov.cn/gxsj/tjfx/zbgy/qc/art/2026/art_8a878aeeb8a34a5b88975c5bbe94f7bf.html",
    "2026-08": "https://wap.miit.gov.cn/gxsj/tjfx/zbgy/qc/art/2026/art_8661141ddd554777be9acff6aa8f3309.html",
    "2026-07": "https://wap.miit.gov.cn/gxsj/tjfx/zbgy/qc/art/2026/art_f26452ab967e4a4ebc41adfb147e6436.html",
    "2026-06": "https://wap.miit.gov.cn/gxsj/tjfx/zbgy/qc/art/2026/art_55816d34ae494ee8991e260b56dd9f87.html",
    "2026-05": "https://wap.miit.gov.cn/gxsj/tjfx/zbgy/qc/art/2026/art_fef11dfd78f644a98c67eb4df5b5469f.html",
    "2026-04": "https://wap.miit.gov.cn/gxsj/tjfx/zbgy/qc/art/2026/art_0bb7b3f7607043f49213dcde870b6eb4.html",
    "2026-03": "https://wap.miit.gov.cn/gxsj/tjfx/zbgy/qc/art/2026/art_3eee5c5b7d384a5a9e3c58cfb89f26f9.html",
    "2026-02": "https://wap.miit.gov.cn/gxsj/tjfx/zbgy/qc/art/2026/art_8e3fd19a02174c59a0800977a75e7da9.html",
    "2026-01": "https://wap.miit.gov.cn/gxsj/tjfx/zbgy/qc/art/2026/art_45550f42e3d1468c8183953e2bfe829c.html",
    "2025-12": "https://wap.miit.gov.cn/gxsj/tjfx/zbgy/qc/art/2026/art_35f1effa0f8942de95af93da784e7134.html",
    "2025-11": "https://wap.miit.gov.cn/gxsj/tjfx/zbgy/qc/art/2025/art_cd7353c22ab044eb9af517f8730b3558.html",
    "2025-10": "https://wap.miit.gov.cn/gxsj/tjfx/zbgy/qc/art/2025/art_8f8adb97cc8a4b68ae44fd5f60e5edfe.html",
    "2025-09": "https://wap.miit.gov.cn/gxsj/tjfx/zbgy/qc/art/2025/art_cefed3235a084c459cc00fd487c09e85.html",
    "2025-08": "https://wap.miit.gov.cn/gxsj/tjfx/zbgy/qc/art/2025/art_db91fb507c63452093d678b666198c4d.html",
    "2025-07": "https://wap.miit.gov.cn/gxsj/tjfx/zbgy/qc/art/2025/art_fe762d51b6424190897aa6829d968c04.html",
    "2025-06": "https://wap.miit.gov.cn/gxsj/tjfx/zbgy/qc/art/2025/art_c0d30c8aeac2422c827ec8e55b65882a.html",
    "2025-05": "https://wap.miit.gov.cn/gxsj/tjfx/zbgy/qc/art/2025/art_608b78de2a3448939c1fbef58abe404a.html",
    "2025-04": "https://wap.miit.gov.cn/gxsj/tjfx/zbgy/qc/art/2025/art_c8b832dc343f41c68265ca362bb2b9a7.html",
    "2025-03": "https://wap.miit.gov.cn/gxsj/tjfx/zbgy/qc/art/2025/art_c3fc08dfdc084f58aaa8f4b550cb63be.html",
    "2025-02": "https://wap.miit.gov.cn/gxsj/tjfx/zbgy/qc/art/2025/art_985c7acf2e89431fa8a68144668ec2fa.html",
    "2025-01": "https://wap.miit.gov.cn/gxsj/tjfx/zbgy/qc/art/2025/art_0e7e7fd8ec7c432eb0d532bb3a9ed96b.html",
}
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"

def http(url, retry=3):
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    for i in range(retry):
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                return r.read().decode("utf-8", "ignore")
        except Exception as e:
            print("  ! fetch %s attempt %d: %s" % (url[-40:], i + 1, e), file=sys.stderr)
    return ""

def plain(h):
    h = re.sub(r"(?is)<(script|style).*?</\1>", " ", h)
    h = re.sub(r"(?s)<[^>]+>", "\n", h)
    return html.unescape(h)

def num(s):
    if s is None: return None
    s = str(s).replace(",", "").strip()
    if "倍" in s:
        m = re.search(r"([\d.]+)", s)
        return round(float(m.group(1)) * 100, 1) if m else None
    m = re.search(r"([\d.]+)", s)
    return float(m.group(1)) if m else None

def signed(word, val):
    v = num(val)
    if v is None: return None
    return v if word in ("增长", "提升", "上涨") else -v

def find_articles():
    out = []
    for k, url in ARTICLES.items():
        y, mo = k.split("-")
        out.append(((int(y), int(mo)), url))
    return sorted(out)

NUM = r"([\d,.]+)"
# 月度段起点：X月，...（排除 1-X月 累计段）
MSTART = r"(?<!\d-)\d{1,2}月[，,]"
# 三种同比写法
YOY_TOGETHER = r"同比(?:分别)?\s*(下降|增长)?\s*([\d.]+)\s*%\s*和\s*(下降|增长)?\s*([\d.]+)\s*%"
YOY_SPLIT = r"产量同比(下降|增长)([\d.]+)%，销量同比(下降|增长)([\d.]+)%"

def find_prod_sale(t, prefix):
    """返回 (prod, sale, prod_yoy, sale_yoy)，匹配 X月，prefix产销分别完成A万辆和B万辆，同比..."""
    head = MSTART + r"(?:我国)?" + prefix + r"产销分别完成\s*" + NUM + r"\s*万辆和\s*" + NUM + r"\s*万辆[，,]?\s*"
    m = re.search(head + YOY_TOGETHER, t)
    if m:
        w1 = m.group(3) or "增长"; w2 = m.group(5) or w1
        return (num(m.group(1)), num(m.group(2)),
                yoy_sign(w1, num(m.group(4))), yoy_sign(w2, num(m.group(6))))
    m = re.search(head + YOY_SPLIT, t)
    if m:
        return (num(m.group(1)), num(m.group(2)),
                yoy_sign(m.group(3), num(m.group(4))), yoy_sign(m.group(5), num(m.group(6))))
    return None

def yoy_sign(w, v):
    if v is None: return None
    return (1 if w == "增长" else -1) * v

def parse_article(t, y, mo):
    d = {"y": y, "m": mo}
    # 取本月度段：从「X月，汽车产销」起，到「1-X月」累计段之前
    mm = re.search(MSTART + r"(?:我国)?" + r"汽车产销分别完成", t)
    if not mm: return None
    seg = t[mm.start():]
    cum = re.search(r"1[-–—]\s*\d{1,2}\s*月[，,]", seg)
    if cum: seg = seg[:cum.start()]

    ps = find_prod_sale(seg, "汽车")
    if not ps: return None
    d["prod"], d["sale"], d["prod_yoy"], d["sale_yoy"] = ps
    sp = re.search(YOY_SPLIT, seg)
    if sp:
        d["prod_yoy"] = yoy_sign(sp.group(1), num(sp.group(2)))
        d["sale_yoy"] = yoy_sign(sp.group(3), num(sp.group(4)))

    ps = find_prod_sale(seg, "新能源汽车") or find_prod_sale(t, "新能源汽车")
    if ps:
        d["nev_prod"], d["nev_sale"], d["nev_prod_yoy"], d["nev_sale_yoy"] = ps

    ps = find_prod_sale(seg, "乘用车") or find_prod_sale(t, "乘用车")
    if ps: d["pv_prod"], d["pv_sale"], _, d["pv_sale_yoy"] = ps
    ps = find_prod_sale(seg, "商用车") or find_prod_sale(t, "商用车")
    if ps: d["cv_prod"], d["cv_sale"], _, d["cv_sale_yoy"] = ps

    exp = re.search(MSTART + r"(?:我国)?" + r"汽车整车出口\s*" + NUM + r"\s*万辆[，,]?\s*同比(下降|增长)([\d.]+)(%|倍)[^。]{0,8}[。.]?\s*(?:其中[，,]?)?\s*新能源汽车出口\s*" + NUM + r"\s*万辆[，,]?\s*同比(下降|增长)([\d.]+)(%|倍)", t)
    if exp:
        d["exp"] = num(exp.group(1))
        v = num(exp.group(3)); d["exp_yoy"] = v if exp.group(4) == "%" else (v * 10 if v is not None else None)
        d["nev_exp"] = num(exp.group(5))
        v = num(exp.group(7)); d["nev_exp_yoy"] = v if exp.group(8) == "%" else (v * 10 if v is not None else None)
    m = re.search(r"新能源汽车新车销量达到汽车新车总销量的\s*([\d.]+)%", t)
    if m: d["nev_share"] = num(m.group(1))
    if d.get("sale") is not None and d.get("exp") is not None:
        d["domestic"] = round(d["sale"] - d["exp"], 1)
    ym = re.search(r"1[-–—]\s*(\d{1,2})\s*月[，,]?\s*汽车产销分别完成\s*" + NUM + r"\s*万辆和\s*" + NUM + r"\s*万辆[，,]?\s*" + YOY_TOGETHER, t)
    if mo == 1:
        d["ytd_prod"], d["ytd_sale"] = d.get("prod"), d.get("sale")
        d["ytd_prod_yoy"], d["ytd_sale_yoy"] = d.get("prod_yoy"), d.get("sale_yoy")
    if ym and int(ym.group(1)) == mo:
        d["ytd_prod"], d["ytd_sale"] = num(ym.group(2)), num(ym.group(3))
        w1 = ym.group(4) or "增长"; w2 = ym.group(6) or w1
        d["ytd_prod_yoy"] = yoy_sign(w1, num(ym.group(5)))
        d["ytd_sale_yoy"] = yoy_sign(w2, num(ym.group(7)))
    return d

def jv(v):
    if v is None: return "null"
    if isinstance(v, float) and v == int(v): return str(int(v))
    return str(v)

KEYS = ["y","m","prod","sale","prod_yoy","sale_yoy","mom_prod","mom_sale","nev_prod","nev_sale",
        "nev_prod_yoy","nev_sale_yoy","nev_share","pv_prod","pv_sale","pv_sale_yoy","cv_prod","cv_sale",
        "cv_sale_yoy","exp","exp_yoy","nev_exp","nev_exp_yoy","domestic","ytd_prod","ytd_sale",
        "ytd_prod_yoy","ytd_sale_yoy"]

def main():
    arts = find_articles()
    print("MIIT 月度报告列表: %d 篇" % len(arts))
    cache = {}
    if os.path.exists(RAW):
        try: cache = json.load(open(RAW, encoding="utf-8"))
        except Exception: cache = {}
    months = []
    for (y, mo), url in arts:
        key = "%04d-%02d" % (y, mo)
        t = cache.get(key, "")
        if not t or "汽车产销分别完成" not in t:
            h = http(url)
            t = plain(h) if h else ""
            if "汽车产销分别完成" in t:
                cache[key] = t
        d = parse_article(t, y, mo) if t else None
        if d:
            months.append(d)
            print("  %s: 产 %.1f 销 %.1f 出口 %s 新能源销 %s" % (key, d.get("prod") or 0, d.get("sale") or 0, d.get("exp"), d.get("nev_sale")))
        else:
            print("  ! %s 解析失败" % key, file=sys.stderr)
    months.sort(key=lambda d: (d["y"], d["m"]))
    # 环比：用相邻月销量/产量
    for i, d in enumerate(months):
        if i > 0 and months[i-1]["y"] == d["y"]:
            p = months[i-1]
            if p.get("sale") and d.get("sale"): d["mom_sale"] = round((d["sale"]/p["sale"]-1)*100, 1)
            if p.get("prod") and d.get("prod"): d["mom_prod"] = round((d["prod"]/p["prod"]-1)*100, 1)
    if not months:
        print("!! 未抓到任何月份，保留旧文件", file=sys.stderr)
        return 1
    with open(RAW, "w", encoding="utf-8") as f: json.dump(cache, f, ensure_ascii=False)
    lines = ["    {" + ", ".join("%s: %s" % (k, jv(d.get(k))) for k in KEYS) + "}" for d in months]
    now = datetime.datetime.now().strftime("%Y-%m-%d %H:%M")
    txt = ("/* 由 fetch_caam.py 自动生成，请勿手改。源：工信部装备工业一司《汽车工业经济运行情况》，数据来自中国汽车工业协会 CAAM */\n"
           "window.CAAM_DATA = {\n  meta: {unit: \"万辆\", source: \"中国汽车工业协会 CAAM（工信部装备工业一司转载）\", generated_at: \"%s\"},\n  months: [\n" % now)
    txt += ",\n".join(lines) + "\n  ]\n};\n"
    tmp = OUT + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f: f.write(txt)
    os.replace(tmp, OUT)
    print("写出 %s: %d 个月" % (OUT, len(months)))
    return 0

if __name__ == "__main__":
    sys.exit(main())
