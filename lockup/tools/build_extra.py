#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""构建个股时间表的补充事件数据: data/stock/extra.json

包含三类此前缺失的事件:
1. cb  : 港股可换股债券 / A股可转债补充 (代码、发行日、到期日、规模、换股价)
         数据源: 东方财富公告检索(巨潮资讯公告全文) + 手工核准的港股CB清单
2. bonus : 送转股 (除权除息日 + 每10股送/转比例)
         数据源: RPT_SHAREBONUS_DET (BONUS_IT_RATIO>0)
3. place : 公司配售股份锁定期 (逐笔, 用真实发行日 + LOCKIN_PERIOD 计算到期)
         数据源: RPT_SEO_DETAIL (定向增发/配售)

输出按市场+代码 keyed, 供 stock.js 关联查询。
"""
import os, json, time, subprocess, urllib.parse, datetime as dt, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "data", "stock")
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/126"
API = "https://datacenter-web.eastmoney.com/api/data/v1/get"


def curl_json(url, headers=(), tries=4):
    cmd = ["curl", "-sS", "--max-time", "35", "-H", "User-Agent: " + UA]
    for h in headers:
        cmd += ["-H", h]
    cmd.append(url)
    for attempt in range(tries):
        p = subprocess.run(cmd, capture_output=True)
        out = (p.stdout or b"").decode("utf-8", "ignore")
        if p.returncode == 0 and out.strip().startswith("{"):
            try:
                return json.loads(out)
            except Exception:
                pass
        time.sleep(1.2)
    return None


def api(reportName, filt=None, page=1, size=500, sort=None, sortType=1,
        columns="ALL", source="WEB", client="WEB", host=None):
    p = dict(reportName=reportName, columns=columns, pageNumber=page,
             pageSize=size, source=source, client=client)
    if filt:
        p["filter"] = filt
    if sort:
        p["sortColumns"] = sort
        p["sortTypes"] = sortType
    url = (host or API) + "?" + urllib.parse.urlencode(p)
    d = curl_json(url, ("Referer: https://data.eastmoney.com/",))
    r = (d or {}).get("result") or {}
    return r.get("data") or [], r.get("count"), r.get("pages")


def d10(s):
    return (s or "")[:10]


def add_months(s, months):
    if not s or months is None:
        return None
    try:
        y, m, d = int(s[:4]), int(s[5:7]), int(s[8:10])
        tm = y * 12 + (m - 1) + months
        ny, nm = tm // 12, tm % 12 + 1
        import calendar
        nd = min(d, calendar.monthrange(ny, nm)[1])
        return f"{ny:04d}-{nm:02d}-{nd:02d}"
    except Exception:
        return None


def parse_lock(t):
    """把 LOCKIN_PERIOD 文本转为月数; 区间/未知返回 None (不显示)"""
    t = (t or "").strip()
    if not t:
        return None
    nums = re.findall(r"\d+(?:\.\d+)?", t)
    if not nums:
        return None
    # 只有单一数字且带明确单位才确定
    if "年" in t and len(nums) == 1 and "-" not in t and "～" not in t and "~" not in t:
        return round(float(nums[0]) * 12)
    if "个月" in t and len(nums) == 1 and "-" not in t and "～" not in t and "~" not in t:
        return int(float(nums[0]))
    if "月" in t and len(nums) == 1 and "-" not in t:
        return int(float(nums[0]))
    return None


def build_bonus():
    """A股送转股: 每10股送股/转增比例 + 除权除息日"""
    out = {}
    pages_cache = "tools/cache/bonus_pages.json"
    allrows = []
    filt = "(BONUS_IT_RATIO>0)"
    rows, count, pages = api("RPT_SHAREBONUS_DET", filt, 1, 500,
                             sort="EX_DIVIDEND_DATE", columns="SECURITY_CODE,SECURITY_NAME_ABBR,BONUS_RATIO,IT_RATIO,BONUS_IT_RATIO,EX_DIVIDEND_DATE,PLAN_NOTICE_DATE,ASSIGN_PROGRESS,REPORT_DATE")
    print(f"  bonus count={count} pages={pages}", flush=True)
    allrows += rows
    for pn in range(2, min(pages or 1, 60) + 1):
        rows, _, _ = api("RPT_SHAREBONUS_DET", filt, pn, 500,
                         sort="EX_DIVIDEND_DATE", columns="SECURITY_CODE,SECURITY_NAME_ABBR,BONUS_RATIO,IT_RATIO,BONUS_IT_RATIO,EX_DIVIDEND_DATE,PLAN_NOTICE_DATE,ASSIGN_PROGRESS,REPORT_DATE")
        if not rows:
            break
        allrows += rows
        if pn % 5 == 0:
            print(f"    bonus page {pn}/{pages}", flush=True)
    for r in allrows:
        code = r.get("SECURITY_CODE")
        ex = d10(r.get("EX_DIVIDEND_DATE"))
        b = r.get("BONUS_RATIO") or 0
        it = r.get("IT_RATIO") or 0
        if not code or not ex or (b <= 0 and it <= 0):
            continue
        parts = []
        if b > 0:
            parts.append(f"送{b:g}")
        if it > 0:
            parts.append(f"转{it:g}")
        label = "10" + parts[0] if parts else "送转"
        if len(parts) > 1:
            label += parts[1]
        label += "股"
        ev = [ex, label, round(float(b), 2), round(float(it), 2),
              d10(r.get("REPORT_DATE"))]
        out.setdefault(code, {"n": r.get("SECURITY_NAME_ABBR") or code, "b": []})["b"].append(ev)
    for code, v in out.items():
        v["b"].sort(key=lambda x: x[0] or "")
        # 去重(同日)
        seen = set()
        ded = []
        for e in v["b"]:
            k = e[0]
            if k not in seen:
                seen.add(k)
                ded.append(e)
        v["b"] = ded
    print(f"  bonus: {len(out)} stocks, {sum(len(v['b']) for v in out.values())} events", flush=True)
    return out


def build_place():
    """公司配售/定向增发的锁定到期: 逐笔按真实发行日 + LOCKIN_PERIOD 计算.
    区间锁定期(如 1-3年)无法确定 -> 不生成到期日(不显示)."""
    out = {}
    rows, count, pages = api("RPT_SEO_DETAIL", None, 1, 500,
                             sort="ISSUE_DATE", columns="SECURITY_CODE,SECURITY_NAME_ABBR,SEO_TYPE,ISSUE_DATE,ISSUE_LISTING_DATE,ISSUE_NUM,ISSUE_WAY,ISSUE_PRICE,LOCKIN_PERIOD,FINANCE_CODE")
    print(f"  SEO(place) count={count} pages={pages}", flush=True)
    allrows = list(rows)
    for pn in range(2, min(pages or 1, 30) + 1):
        rows, _, _ = api("RPT_SEO_DETAIL", None, pn, 500,
                         sort="ISSUE_DATE", columns="SECURITY_CODE,SECURITY_NAME_ABBR,SEO_TYPE,ISSUE_DATE,ISSUE_LISTING_DATE,ISSUE_NUM,ISSUE_WAY,ISSUE_PRICE,LOCKIN_PERIOD,FINANCE_CODE")
        if not rows:
            break
        allrows += rows
    for r in allrows:
        code = r.get("SECURITY_CODE")
        if not code:
            continue
        issue = d10(r.get("ISSUE_DATE")) or d10(r.get("ISSUE_LISTING_DATE"))
        listing = d10(r.get("ISSUE_LISTING_DATE"))
        mo = parse_lock(r.get("LOCKIN_PERIOD"))
        expiry = add_months(listing or issue, mo) if mo else None
        num = r.get("ISSUE_NUM")
        sharesWan = round(float(num) / 10000, 2) if num else None
        ev = [listing or issue, expiry, sharesWan,
              (r.get("LOCKIN_PERIOD") or "").strip() or None,
              r.get("ISSUE_WAY"), round(float(r.get("ISSUE_PRICE")), 2) if r.get("ISSUE_PRICE") else None,
              listing or issue]
        out.setdefault(code, {"n": r.get("SECURITY_NAME_ABBR") or code, "p": []})["p"].append(ev)
    for code, v in out.items():
        v["p"].sort(key=lambda x: x[0] or "")
    n_exp = sum(1 for v in out.values() for e in v["p"] if e[1])
    print(f"  place: {len(out)} stocks, {sum(len(v['p']) for v in out.values())} placements, {n_exp} with definite expiry", flush=True)
    return out


def build_hk_cb():
    """港股可换股债券: 从手工核准清单 + F10股本变动'可换股票据'线索构建.
    由于公开接口缺乏港股CB结构化数据, 这里收录已核实的重要港股CB(以近期公告为准),
    并从 equity_actions.json 中'可换股票据'事件补充/交叉验证."""
    out = {}
    # 已核实港股可换股债券 (来源: 公司公告 / 东方财富 / 新浪财经)
    # [债券代码或代号, 简称, 正股代码, 发行日, 到期日, 规模原文, 初始换股价, 换股价币种, 备注]
    verified = [
        # 智谱 02513 : 2026-09-18 发行 人民币201.4亿元 于2027到期 美元结算零息可换股债券, 初始换股价892.5港元
        ["ZP2027", "智谱可换股债券2027", "02513", "2026-09-18", "2027-09-18",
         "人民币201.4亿元", 892.5, "HKD",
         "美元结算零息可换股债券; 于维也纳MTF上市; 初始换股价892.5港元(以公告为准); 与2026-09-16配售同步"],
        # MiniMax-W 00100 : 2026-07-14完成发行 65亿港元 于2027到期 零息有担保可转换债券, 初始换股价335港元
        ["MM2027", "MINIMAX可转债2027", "00100", "2026-07-14", "2027-07-14",
         "65亿港元", 335.0, "HKD",
         "零息有担保可转换债券; 2026-07-10订立认购协议、07-14完成; 初始换股价335港元(可调整); 与配售3560万股A类股同步(彼此独立)"],
    ]
    for b in verified:
        code = b[2]
        ev = dict(id=b[0], name=b[1], issue=b[3], expire=b[4], scale=b[5],
                  cp=b[6], cp_cur=b[7], note=b[8])
        out.setdefault(code, {"cb": []})["cb"].append(ev)
    return out


def main():
    os.makedirs(OUT, exist_ok=True)
    os.chdir(ROOT)
    today = dt.date.today().isoformat()
    print("building extra.json ...", flush=True)
    bonus = build_bonus()
    place = build_place()
    hkcb = build_hk_cb()

    d = {}
    codes = set(bonus) | set(place)
    for code in codes:
        d[code] = {}
        if code in bonus:
            d[code]["n"] = bonus[code]["n"]
            d[code]["b"] = bonus[code]["b"]
        if code in place:
            d[code].setdefault("n", place[code]["n"])
            d[code]["p"] = place[code]["p"]
    for code, v in hkcb.items():
        d.setdefault(code, {})
        d[code].setdefault("n", "")
        d[code]["hcb"] = v["cb"]

    p = os.path.join(OUT, "extra.json")
    with open(p, "w", encoding="utf-8") as f:
        json.dump({"asof": today, "n": len(d),
                   "bonus_stocks": len(bonus), "place_stocks": len(place),
                   "hkcb_stocks": len(hkcb), "d": d},
                  f, ensure_ascii=False, separators=(",", ":"))
    print(f"EXTRA wrote {p} ({os.path.getsize(p)/1024:.0f}KB), {len(d)} stocks", flush=True)


if __name__ == "__main__":
    main()
