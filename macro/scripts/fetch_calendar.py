#!/usr/bin/env python3
"""
未来一个月中美宏观大事日历.
=========================================
数据源: 百度股市通经济日历 (finance.pae.baidu.com, curl_cffi 模拟浏览器)
输出: {"events": [...], "window": {...}, "updated": "..."}

每个事件:
  date / time / region(中国|美国) / star(1-3) / title
  former  前值      pub   已公布值(未公布为 null)
  fcst    预测值(可能为 null)
  mom     环比增速(自算: 水平值序列为 %, 指数/利率序列为 pp 变化)
  yoy     同比增速(自算, 无法推导为 null)
  impl    市场含义(关键词规则)

环比/同比的计算优先用本看板自有的官方序列做基准 (ind/cn),
"前值→预测" 的变化比日历源自带的口径更完整.
"""
from __future__ import annotations

import json
import math
import os
import re
import time
from datetime import datetime, timedelta

from curl_cffi import requests as cr

HERE = os.path.dirname(os.path.abspath(__file__))
CACHE = os.path.join(HERE, ".cache", "calendar.json")

API = "https://finance.pae.baidu.com/sapi/v1/financecalendar"
HEADERS = {
    "referer": "https://gushitong.baidu.com/",
    "accept": "application/vnd.finance-web.v1+json",
    "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) "
                  "Chrome/142.0.0.0 Safari/537.36",
}
REGIONS = {"中国", "美国"}
DAYS_AHEAD = 33

# ---- 事件 → 本看板序列 的映射 (用于自算环比/同比) ------------------------------
# kind: level=水平值(百分比变化), rate=利率/百分比(pp变化), index=扩散指数(pp变化)
SERIES_MAP = [
    (r"联邦基金利率目标", ("DFF", "rate", "ind")),
    (r"非农(就业人数|就业变化|新增就业)", ("PAYEMS", "level", "ind")),
    (r"失业率", ("UNRATE", "rate", "ind")),
    (r"CPI年率|CPI同比", ("CPIAUCSL", "yoy_of_level", "ind")),
    (r"CPI月率", ("CPIAUCSL", "mom_of_level", "ind")),
    (r"核心CPI年率", ("CPILFESL", "yoy_of_level", "ind")),
    (r"核心CPI月率", ("CPILFESL", "mom_of_level", "ind")),
    (r"PCE物价年率|PCE同比", ("PCEPI", "yoy_of_level", "ind")),
    (r"核心PCE年率|核心PCE物价", ("PCEPILFE", "yoy_of_level", "ind")),
    (r"PPI年率|PPI同比", ("PPIFIS", "yoy_of_level", "ind")),
    (r"PPI月率", ("PPIFIS", "mom_of_level", "ind")),
    (r"零售销售月率|零售销售环比", ("RSAFS", "mom_of_level", "ind")),
    (r"零售销售年率|零售销售同比", ("RSAFS", "yoy_of_level", "ind")),
    (r"GDP年化季率|GDP环比", ("GDPC1", "mom_of_level", "ind")),
    (r"工业产出月率|工业生产", ("INDPRO", "mom_of_level", "ind")),
    (r"初请失业金", ("ICSA", "level", "ind")),
    (r"成屋签约|新屋开工", ("HOUST", "level", "ind")),
    (r"密歇根大学.*信心", ("UMCSENT", "index", "ind")),
    (r"制造业PMI|ISM.*PMI", ("GACDFSA066MSFRBPHI", "index", "ind")),
    (r"中国制造业PMI", ("CN_PMI_MFG", "index", "cn")),
    (r"中国非制造业PMI", ("CN_PMI_NMFG", "index", "cn")),
    (r"中国CPI(同比|年率)", ("CN_CPI_YOY", "yoy_direct", "cn")),
    (r"中国PPI(同比|年率)", ("CN_PPI_YOY", "yoy_direct", "cn")),
    (r"M[02](同比|年率)", ("CN_M2_YOY", "yoy_direct", "cn")),
    (r"LPR|贷款市场报价利率", ("CN_LPR1Y", "rate", "cn")),
    (r"社会融资规模|社融", ("CN_LOAN", "level", "cn")),
    (r"新增人民币贷款", ("CN_LOAN", "level", "cn")),
]

# ---- 关键词 → 市场含义 ------------------------------------------------------
IMPL = [
    (r"联邦基金利率|FOMC", "决定降息路径与美元方向；意外鹰派利空成长股与黄金，利多美元"),
    (r"非农", "就业超预期 → 收紧降息预期，美元与美债收益率上行，成长股估值承压"),
    (r"失业率", "劳动力松弛度信号；连续上行是衰退预警，利多久期与黄金"),
    (r"初请", "周度就业高频数据，骤升 2 万以上才算拐点"),
    (r"CPI|PCE|PPI", "通胀读数直接定价政策路径；核心通胀超 0.2pp 是股债双杀的量级"),
    (r"零售", "消费韧度决定盈利预期；环比连续为负对美股是盈利下修信号"),
    (r"GDP", "增长基数校准，主要影响方向而非斜率"),
    (r"PMI", "景气拐点的最早读数；中国 PMI 站上 50.5 是周期股确认信号"),
    (r"LPR", "中国政策利率；5Y 降息直接利多地产链与银行息差预期"),
    (r"社融|融资|贷款", "中国信用脉冲核心指标，社融拐点领先 A 股盈利 1-2 个季度"),
    (r"M[02]|货币供应", "流动性宽松度；M1 回升通常领先企业盈利修复"),
    (r"贸易|进出口|顺差", "外需与出口链盈利；对美顺差变化影响汇率与关税博弈"),
    (r"工业增加值", "供给端景气，与 PMI 互相验证"),
    (r"社会消费品|零售", "内需修复强度，决定消费股弹性"),
]


def _get(ck, params, tries=3):
    for _ in range(tries):
        try:
            r = cr.get(API, params=params, headers=HEADERS, cookies=ck, impersonate="chrome110", timeout=25)
            j = r.json()
            res = j.get("Result") or {}
            if res.get("code"):
                time.sleep(1.2)
                continue
            return res.get("calendarInfo") or []
        except Exception:
            time.sleep(1.2)
    return []


def fetch_events(start, end):
    ck = cr.get("https://gushitong.baidu.com/calendar", impersonate="chrome110", timeout=20).cookies
    out = []
    d = datetime.strptime(start, "%Y-%m-%d")
    e = datetime.strptime(end, "%Y-%m-%d")
    while d <= e:
        day = d.strftime("%Y-%m-%d")
        info = _get(ck, {"start_date": day, "end_date": day, "pn": "0", "rn": "300",
                         "cate": "economic_data", "finClientType": "pc"})
        for item in info:
            if item.get("date") != day:
                continue
            for it in (item.get("list") or []):
                if it.get("region") in REGIONS:
                    it["_day"] = day
                    out.append(it)
        d += timedelta(days=1)
    return out


def _fnum(s):
    try:
        return float(str(s).replace("%", "").replace(",", ""))
    except Exception:
        return None


_SRC = {"ind": {}, "cn": {}}


def _series(key, src):
    """读官方序列 (由 fetch_data.py 注入) → pts."""
    o = (_SRC.get(src) or {}).get(key) or {}
    return o.get("pts") or [], o


def growth(ev, data_src):
    """根据映射规则计算环比/同比. mom/yoy 返回 {'v':..,'u':'%'|'pp','note':..} 或 None."""
    title = ev.get("title") or ""
    for pat, (key, kind, src) in SERIES_MAP:
        if not re.search(pat, title):
            continue
        pts, o = _series(key, src)
        fcst = _fnum(ev.get("indicateVal"))
        former = _fnum(ev.get("formerVal"))
        if not pts or len(pts) < 13:
            return None
        last_v, prev_v = pts[-1][1], pts[-2][1]
        # 用于推导的基准值: 有预测用预测, 否则用最新公布值
        base = fcst if fcst is not None else last_v
        if kind == "yoy_direct":
            # 序列本身是同比: 同比 = 预测值本身, 环比 = 与上期读数的 pp 差
            return ({"v": base - prev_v, "u": "pp"} if is_num(base) and is_num(prev_v) else None,
                    ({"v": base, "u": "%"} if is_num(base) else None))
        if kind in ("mom_of_level", "yoy_of_level"):
            mom = ({"v": (base / prev_v - 1) * 100, "u": "%"} if is_num(base) and prev_v else None)
            lag = 12
            yoy = ({"v": (base / pts[-1 - lag][1] - 1) * 100, "u": "%"}
                   if is_num(base) and len(pts) > lag and pts[-1 - lag][1] else None)
            if kind == "mom_of_level":
                return (mom, yoy)
            # 年率口径: 预测值即同比, 环比由水平序列自算
            return (mom, ({"v": fcst, "u": "%"} if fcst is not None else yoy))
        if kind == "level":
            mom = ({"v": (base / prev_v - 1) * 100, "u": "%"} if is_num(base) and prev_v else None)
            yoy = ({"v": (base / pts[-13][1] - 1) * 100, "u": "%"}
                   if is_num(base) and len(pts) > 12 and pts[-13][1] else None)
            return (mom, yoy)
        # rate / index → pp 变化
        d1 = (base - former) if (is_num(base) and is_num(former)) else None
        d2 = (base - pts[-13][1]) if (is_num(base) and len(pts) > 12) else None
        return ({"v": d1, "u": "pp"} if d1 is not None else None,
                {"v": d2, "u": "pp"} if d2 is not None else None)
    return None


def is_num(v):
    return isinstance(v, (int, float)) and math.isfinite(v)


def impl_of(title):
    for pat, t in IMPL:
        if re.search(pat, title, re.I):
            return t
    return ""


def main(ind=None, cn=None):
    """ind: 美国序列 dict, cn: 中国序列 dict (均含 pts)."""
    _SRC["ind"] = ind or {}
    _SRC["cn"] = cn or {}
    t0 = time.time()
    today = datetime.now()
    start = today.strftime("%Y-%m-%d")
    end = (today + timedelta(days=DAYS_AHEAD)).strftime("%Y-%m-%d")
    events = fetch_events(start, end)

    out = []
    for ev in events:
        mom, yoy = growth(ev, None) or (None, None)
        pub = (ev.get("pubVal") or "").strip()
        out.append({
            "date": ev.get("_day"), "time": (ev.get("time") or "").strip(),
            "region": ev.get("region"), "star": int(ev.get("star") or 1),
            "title": (ev.get("title") or "").strip(),
            "former": _fnum(ev.get("formerVal")),
            "fcst": _fnum(ev.get("indicateVal")),
            "pub": None if (not pub or pub in ("未公布", "-")) else pub,
            "mom": mom, "yoy": yoy,
            "impl": impl_of(ev.get("title") or ""),
        })

    out.sort(key=lambda x: (x["date"], -x["star"], x["time"]))
    payload = {
        "updated": datetime.now().strftime("%Y-%m-%d %H:%M"),
        "window": {"start": start, "end": end, "days": DAYS_AHEAD + 1},
        "n": len(out),
        "events": out,
    }
    os.makedirs(os.path.dirname(CACHE), exist_ok=True)
    with open(CACHE, "w", encoding="utf-8") as fh:
        json.dump(payload, fh, ensure_ascii=False)
    print("calendar: %d events (%s ~ %s) in %.0fs" % (len(out), start, end, time.time() - t0), flush=True)
    return payload


if __name__ == "__main__":
    main()
