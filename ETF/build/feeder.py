#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""抓取 A股/港股/中国黄金 头部 ETF 的场外联接基金（feeder fund）数据

口径说明
--------
1. 联接基金是场外基金：份额/规模按**季度**披露（季报），不存在日频申赎数据；
   所以「场外资金流」只能用季度口径（期间申购 - 期间赎回）× 期末净值。
2. 净值是**日频**的，但披露时点比场内晚：普通联接基金 T 日净值多在 T 日 21:00 后公布，
   港股 QDII 联接要等到 T+1。因此所有日频对齐都按**净值日期与 ETF 交易日严格 join**，
   不允许"拿各自最后一根"直接相减——那就是把 T-1 的场外涨跌和 T 的场内涨跌比，必然错。
"""
import json, re, subprocess, time, os, sys
import datetime as dt

UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/121.0 Safari/537.36")
BASE = os.environ.get("ETF_HOME") or os.path.dirname(os.path.abspath(__file__))
CACHE = os.path.join(BASE, "feeder_raw")
os.makedirs(CACHE, exist_ok=True)

# (类别, 对应 ETF, 联接基金代码)
FEEDERS = [
    ("a_large",   "sh510300", "460300"),
    ("a_large",   "sh510330", "000051"),
    ("a_large",   "sz159919", "160706"),
    ("a_large",   "sh510310", "110020"),
    ("a_large",   "sh510050", "001051"),
    ("a_large",   "sh510500", "160119"),
    ("a_large",   "sh512500", "001052"),
    ("a_large",   "sh563360", "022430"),
    ("a_chinext", "sz159915", "110026"),
    ("a_chinext", "sz159957", "006248"),
    ("a_star",    "sh588000", "011612"),
    ("a_star",    "sh588080", "011614"),
    ("a_star",    "sh588090", "023055"),
    ("a_small",   "sh512100", "011860"),
    ("a_small",   "sz159845", "013922"),
    ("a_small",   "sh563300", "019891"),
    ("a_med",     "sh512010", "001344"),
    ("a_med",     "sh512170", "162412"),
    ("a_med",     "sz159929", "007076"),
    ("a_med",     "sh512290", "006756"),
    ("a_tech",    "sz159995", "008887"),
    ("a_tech",    "sh512480", "007300"),
    ("a_tech",    "sh561980", "020464"),
    ("a_div",     "sh512890", "007466"),
    ("a_fin",     "sh512880", "012362"),
    ("a_fin",     "sh512800", "240019"),
    ("cn_gold",   "sh518880", "000216"),
    ("cn_gold",   "sz159937", "002610"),
    ("cn_gold",   "sz159934", "000307"),
    ("cn_gold",   "sh518800", "000218"),
    ("hk_tech",   "sh513130", "015310"),
    ("hk_tech",   "sh513380", "012804"),
    ("hk_tech",   "sz159740", "012348"),
    ("hk_index",  "sz159920", "000071"),
    ("hk_index",  "sh513600", "005659"),
    ("hk_index",  "sh513660", "000948"),
    ("hk_med",    "sh513120", "019670"),
    ("hk_med",    "sh513060", "014424"),
    ("hk_med",    "sz159892", "018432"),
    ("hk_med",    "sz159316", "024328"),   # 修复：024328 对应易方达港股通创新药ETF(sz159316)，非广发 sh513120
]


def curl(url, tries=3, timeout=30):
    for i in range(tries):
        p = subprocess.run(["curl", "-sS", "--max-time", str(timeout),
                            "-H", "User-Agent: " + UA,
                            "-H", "Referer: https://fund.eastmoney.com/",
                            url], capture_output=True, text=True)
        if p.returncode == 0 and "fS_name" in p.stdout:
            return p.stdout
        time.sleep(1.5 * (i + 1))
    return None


def parse(code):
    path = f"{CACHE}/{code}.js"
    txt = None
    if os.path.exists(path) and time.time() - os.path.getmtime(path) < 6 * 3600:
        txt = open(path, encoding="utf-8-sig").read()
    if not txt or "fS_name" not in txt:
        txt = curl(f"https://fund.eastmoney.com/pingzhongdata/{code}.js")
        if not txt:
            return None
        open(path, "w", encoding="utf-8-sig").write(txt)
    s = txt
    name = re.search(r'var fS_name = "(.*?)"', s)
    if not name:
        return None
    name = name.group(1)
    # 净值序列
    m = re.search(r"var Data_netWorthTrend = (\[.*?\]);", s)
    nav = []
    if m:
        for a in json.loads(m.group(1)):
            d = dt.datetime.utcfromtimestamp(a["x"] / 1000 + 8 * 3600).strftime("%Y-%m-%d")
            nav.append([d, round(float(a["y"]), 4)])
    # 季度规模
    m = re.search(r"var Data_fluctuationScale = (\{.*?\});", s)
    scale = []
    if m:
        o = json.loads(m.group(1))
        for c, v in zip(o.get("categories", []), o.get("series", [])):
            scale.append([c, round(float(v["y"]), 2)])
    # 季度申购赎回（亿份）
    m = re.search(r"var Data_buySedemption =(\{.*?\});", s)
    sub = red = shr = []
    qcat = []
    if m:
        o = json.loads(m.group(1))
        qcat = o.get("categories", [])
        d = {x["name"]: x["data"] for x in o.get("series", [])}
        sub = d.get("期间申购", [])
        red = d.get("期间赎回", [])
        shr = d.get("总份额", [])
    return dict(code=code, name=name, nav=nav, scale=scale,
                qcat=qcat, qsub=sub, qred=red, qshare=shr)


def main():
    raw = json.load(open(os.path.join(BASE, "raw.json")))
    etf_close = {}          # code -> {date: close}
    etf_label = {}
    for c in raw["cats"]:
        for f in c["funds"]:
            etf_close[f["code"]] = {r[0]: r[1] for r in f["series"]}
            etf_label[f["code"]] = f["label"]

    out = []
    for cat, etf, code in FEEDERS:
        d = parse(code)
        if not d:
            print("  FAIL", code, flush=True)
            continue
        d["cat"] = cat
        d["etf"] = etf
        d["etf_label"] = etf_label.get(etf, "")
        out.append(d)
        last = d["nav"][-1] if d["nav"] else ["-", 0]
        sc = d["scale"][-1] if d["scale"] else ["-", 0]
        print(f"  {cat:9s} {code} {d['name'][:26]:28s} nav={last[0]} {last[1]:.4f} "
              f"scale={sc[1]:8.2f} ({sc[0]}) q={len(d['qcat'])}", flush=True)
        time.sleep(0.3)

    json.dump(out, open(os.path.join(BASE, "feeder_raw.json"), "w"), ensure_ascii=False)
    print("saved", len(out))


if __name__ == "__main__":
    main()
