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
# 海外免费周历（ForexFactory 官方公开 XML）：含 USD / CNY 事件的预测值与前值。
# 百度快照的 fcst 几乎全为空（线上实测 97 条中仅 1 条有值），用海外源补齐。
FF_API = "https://nfs.faireconomy.media/ff_calendar_thisweek.xml"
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
    (r"(?<![A-Za-z])制造业PMI", ("GACDFSA066MSFRBPHI", "index", "ind")),
    (r"中国制造业PMI", ("CN_PMI_MFG", "index", "cn")),
    (r"中国非制造业PMI", ("CN_PMI_NMFG", "index", "cn")),
    (r"中国CPI(同比|年率)", ("CN_CPI_YOY", "yoy_direct", "cn")),
    (r"中国PPI(同比|年率)", ("CN_PPI_YOY", "yoy_direct", "cn")),
    (r"中国.*GDP", ("CN_GDP_YOY", "yoy_direct", "cn")),
    (r"工业增加值", ("CN_IP_YOY", "yoy_direct", "cn")),
    (r"社会消费品零售", ("CN_RETAIL_YOY", "yoy_direct", "cn")),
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
    (r"职位空缺|JOLTS", "劳动力需求先行指标；空缺大幅下行先于非农转弱"),
    (r"消费者信心|密歇根", "消费预期高频信号；骤降领先零售走弱 1-2 个月"),
    (r"EIA|原油库存", "库存超预期累库压油价，去库撑油价；直接影响能源通胀路径"),
    (r"纪要", "还原投票细节与分歧，比声明更接近政策真实反应函数"),
    (r"出口|进口", "外需与出口链盈利；对美顺差变化影响汇率与关税博弈"),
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


def _ffnum(s):
    """ForexFactory 数值：只取百分数/纯数字，K/M/B 等量级单位交给原日历口径，避免串单位。"""
    s = (s or "").strip()
    if not s or re.search(r"[KMB万亿]", s, re.I):
        return None
    return _fnum(s.replace("%", ""))


def fetch_forexfactory():
    """ForexFactory 公开周历 XML → [{date,time,country,title,impact,forecast,previous}]。
    日期为美东，前端匹配时按 ±1 天容错。失败返回空列表，不影响百度快照。"""
    import xml.etree.ElementTree as ET
    out = []
    try:
        r = cr.get(FF_API, timeout=25)
        if r.status_code != 200 or not r.content:
            return out
        root = ET.fromstring(r.content.decode("cp1252", errors="ignore"))
    except Exception:
        return out
    for ev in root.findall("event"):
        def g(tag):
            n = ev.find(tag)
            return (n.text or "").strip() if n is not None else ""
        country = g("country")
        if country not in ("USD", "CNY"):
            continue
        try:
            mm, dd, yy = g("date").split("-")
            date = "%04d-%02d-%02d" % (int(yy), int(mm), int(dd))
        except Exception:
            continue
        out.append({
            "date": date, "time": g("time"), "country": country,
            "title": g("title"), "impact": g("impact"),
            "forecast": _ffnum(g("forecast")), "previous": _ffnum(g("previous")),
        })
    return out


_SRC = {"ind": {}, "cn": {}}


def _series(key, src):
    """读官方序列 (由 fetch_data.py 注入) → pts."""
    o = (_SRC.get(src) or {}).get(key) or {}
    return o.get("pts") or [], o


def growth(ev, data_src):
    """根据映射规则计算环比/同比. mom/yoy 返回 {'v':..,'u':'%'|'pp','note':..} 或 None."""
    title = ev.get("title") or ""
    if title.startswith("中国") and ("增量" in title or "新增" in title):
        # 社融/新增贷款是月度流量，存量公式算环比/同比会失真，不计算
        return None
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


# ---- 规则化补充：核心发布百度源缺失，按官方发布规则推算 ----------------------
# 百度日历覆盖大量低价值事件但漏掉非农/初请/CPI/PMI/社融等核心数据，
# 这里按各机构的固定发布规则推算时间（美东时间经 zoneinfo 精确换算北京时间），
# 前值自动取自本看板自有官方序列；无固定排期的标注"预计"。
from zoneinfo import ZoneInfo  # noqa: E402
_ET = ZoneInfo("America/New_York")
_BJ = ZoneInfo("Asia/Shanghai")

# FOMC 决议日（会议第二天，声明 14:00 ET）；第二个元素 = 是否发布 SEP（点阵图）
FOMC_2026 = [("2026-01-28", 0), ("2026-03-18", 1), ("2026-04-29", 0), ("2026-06-17", 1),
             ("2026-07-29", 0), ("2026-09-16", 1), ("2026-10-28", 0), ("2026-12-09", 1)]


def _bj(y, m, d, hh, mi):
    """美东 → 北京时间 datetime."""
    return datetime(y, m, d, hh, mi, tzinfo=_ET).astimezone(_BJ)


def _first_wd(y, m, wd):
    """当月第 wd 个周几 (0=周一..4=周五) 的日号."""
    return 1 + (wd - datetime(y, m, 1).weekday()) % 7


def _mondays(y, m):
    out = []
    for d in range(1, 32):
        if _valid(y, m, d) and datetime(y, m, d).weekday() == 0:
            out.append(datetime(y, m, d))
    return out


def _valid(y, m, d):
    return d <= [31, 29 if y % 4 == 0 and (y % 100 != 0 or y % 400 == 0) else 28,
                 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1]


def _us_holiday(dt):
    """美国联邦假日（固定日期 + 规则假日）."""
    y, m, dd = dt.year, dt.month, dt.day
    if (m, dd) in ((1, 1), (6, 19), (7, 4), (11, 11), (12, 25)):
        return True
    mon = _mondays(y, m)
    if m == 1 and len(mon) >= 3 and dt == mon[2]: return True   # MLK
    if m == 2 and len(mon) >= 3 and dt == mon[2]: return True   # 总统日
    if m == 5 and mon and dt == mon[-1]: return True            # 阵亡将士纪念日
    if m == 9 and mon and dt == mon[0]: return True             # 劳工节
    if m == 10 and len(mon) >= 2 and dt == mon[1]: return True  # 哥伦布日
    if m == 11:                                                 # 感恩节 = 第4个周四
        ths = [datetime(y, 11, d) for d in range(1, 31)
               if _valid(y, 11, d) and datetime(y, 11, d).weekday() == 3]
        if len(ths) >= 4 and dt == ths[3]: return True
    return False


def _cn_holiday(dt):
    """中国主要假日（元旦/五一/国庆；春节等浮动假日以官方为准）."""
    m, dd = dt.month, dt.day
    return (m, dd) == (1, 1) or (m == 5 and dd <= 5) or (m == 10 and dd <= 7)


def _next_bday(y, m, d, us=False, cn=False):
    """顺延到工作日（可选排除美/中假日）."""
    dt = datetime(y, m, d)
    while True:
        ok = dt.weekday() < 5
        if ok and us and _us_holiday(dt): ok = False
        if ok and cn and _cn_holiday(dt): ok = False
        if ok:
            return dt
        dt += timedelta(days=1)


def _nth_bday(y, m, n, us=False):
    """当月第 n 个工作日."""
    dt = datetime(y, m, 1)
    c = 0
    while True:
        if dt.weekday() < 5 and not (us and _us_holiday(dt)):
            c += 1
            if c == n:
                return dt
        dt += timedelta(days=1)


def _last_bday(y, m):
    md = [31, 29 if y % 4 == 0 and (y % 100 != 0 or y % 400 == 0) else 28,
          31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1]
    dt = datetime(y, m, md)
    while dt.weekday() >= 5:
        dt -= timedelta(days=1)
    return dt


def _spts(key, src="ind"):
    o = (_SRC.get(src) or {}).get(key) or {}
    return [v for _, v in (o.get("pts") or [])]


def _former_for(title):
    """规则事件的'前值'：从本看板自有官方序列推导."""
    def yoy(ps):
        return (ps[-1] / ps[-13] - 1) * 100 if len(ps) > 12 and ps[-13] else None
    try:
        if title.startswith("中国"):
            if "官方制造业PMI" in title: return _spts("CN_PMI_MFG", "cn")[-1]
            if "非制造业PMI" in title: return _spts("CN_PMI_NMFG", "cn")[-1]
            if "CPI同比" in title: return _spts("CN_CPI_YOY", "cn")[-1]
            if "PPI同比" in title: return _spts("CN_PPI_YOY", "cn")[-1]
            if "GDP" in title: return _spts("CN_GDP_YOY", "cn")[-1]
            if "M2同比" in title: return _spts("CN_M2_YOY", "cn")[-1]
            if "工业增加值" in title: return _spts("CN_IP_YOY", "cn")[-1]
            if "社会消费品" in title: return _spts("CN_RETAIL_YOY", "cn")[-1]
            if "LPR" in title: return _spts("CN_LPR1Y", "cn")[-1]
            return None
        if "非农" in title:
            p = _spts("PAYEMS"); return (p[-1] - p[-2]) / 10.0 if len(p) > 1 else None  # 千人→万人
        if "失业率" in title: return _spts("UNRATE")[-1]
        if "初请" in title: return (_spts("ICSA")[-1] or 0) / 10000.0  # 人→万人
        if "核心CPI" in title: return yoy(_spts("CPILFESL"))
        if "CPI同比" in title: return yoy(_spts("CPIAUCSL"))
        if "PPI同比" in title: return yoy(_spts("PPIFIS"))
        if "核心PCE" in title: return yoy(_spts("PCEPILFE"))
        if "PCE物价" in title: return yoy(_spts("PCEPI"))
        if "零售" in title and not title.startswith("中国"):
            p = _spts("RSAFS")
            return (p[-1] / p[-2] - 1) * 100 if len(p) > 1 and p[-2] else None  # 环比前值
        if "密歇根" in title: return _spts("UMCSENT")[-1]
    except Exception:
        return None
    return None


def _fmt(v):
    if v is None:
        return ""
    v = round(float(v), 2)
    return str(int(v)) if v == int(v) and abs(v) >= 100 else ("%.1f" % v if abs(v) < 100 else str(v))


def ruled_events(start, end):
    """生成核心事件的规则化日历（发布时间推算 + 前值回填）."""
    s = datetime.strptime(start, "%Y-%m-%d")
    e = datetime.strptime(end, "%Y-%m-%d")
    out = []

    def add(dt, region, star, title, note, dedup):
        ds = dt.strftime("%Y-%m-%d")
        if not (start <= ds <= end):
            return
        out.append({"date": ds, "time": dt.strftime("%H:%M"), "region": region, "star": star,
                    "title": title, "formerVal": _fmt(_former_for(title)), "indicateVal": "",
                    "pubVal": "", "_day": ds, "_note": note, "_dedup": dedup})

    for y in range(s.year, e.year + 1):
        for m in range(1, 13):
            if (y, m) < (s.year, s.month) or (y, m) > (e.year, e.month):
                continue
            dm = m - 1 or 12   # 数据月份（上月数据当月发布）
            # ---------- 美国 ----------
            for th in range(1, 32):
                if not _valid(y, m, th):
                    break
                dt = datetime(y, m, th)
                if dt.weekday() == 3:  # 周四 8:30 ET 初请；遇假日顺延到周五
                    rel = th + 1 if _us_holiday(dt) else th
                    note = "周度例行 · 每周四 8:30 美东（假日顺延周五）" if _us_holiday(dt) \
                        else "周度例行 · 每周四 8:30 美东"
                    add(_bj(y, m, rel, 8, 30), "美国", 2, "美国初请失业金人数(万人)", note, [r"初请"])
                if dt.weekday() == 2:  # 周三 10:30 ET EIA 库存；遇假日顺延到周四
                    rel = th + 1 if _us_holiday(dt) else th
                    add(_bj(y, m, rel, 10, 30), "美国", 2, "美国EIA商业原油库存周变化(万桶)",
                        "周度例行 · 每周三 10:30 美东", [r"库存周变化|EIA商业原油库存"])
            ff = _first_wd(y, m, 4)  # 第一个周五 = 非农；1/1 等假日顺延一周
            if _us_holiday(datetime(y, m, ff)):
                ff += 7
            add(_bj(y, m, ff, 8, 30), "美国", 3, "美国%d月非农就业人数变动(万人)" % dm,
                "每月第一个周五 8:30 美东 · 就业报告", [r"非农"])
            add(_bj(y, m, ff, 8, 30), "美国", 3, "美国%d月失业率(%%)" % dm,
                "与非农同场发布", [r"失业率"])
            add(_bj(y, m, 12, 8, 30), "美国", 3, "美国%d月CPI同比(%%)" % dm,
                "预计日期 · 以 BLS 排期为准", [r"CPI(同比|年率)"])
            add(_bj(y, m, 12, 8, 30), "美国", 2, "美国%d月核心CPI同比(%%)" % dm,
                "预计日期 · 与 CPI 同场", [r"核心CPI"])
            add(_bj(y, m, 13, 8, 30), "美国", 2, "美国%d月PPI同比(%%)" % dm,
                "预计日期 · 通常在 CPI 次日", [r"PPI(同比|年率)"])
            add(_bj(y, m, 16, 8, 30), "美国", 2, "美国%d月零售销售环比(%%)" % dm,
                "预计日期 · 月中发布", [r"零售"])
            add(_bj(y, m, 26, 8, 30), "美国", 3, "美国%d月PCE物价同比(%%)" % dm,
                "预计日期 · 月末个人收支报告", [r"PCE物价"])
            add(_bj(y, m, 26, 8, 30), "美国", 2, "美国%d月核心PCE物价同比(%%)" % dm,
                "预计日期 · 美联储通胀锚", [r"核心PCE"])
            d1 = _nth_bday(y, m, 1, us=True)
            add(_bj(d1.year, d1.month, d1.day, 10, 0), "美国", 2, "美国%d月ISM制造业PMI" % dm,
                "第 1 个工作日 10:00 美东", [r"ISM"])
            d3 = _nth_bday(y, m, 3, us=True)
            add(_bj(d3.year, d3.month, d3.day, 10, 0), "美国", 2, "美国%d月ISM服务业PMI" % dm,
                "第 3 个工作日 10:00 美东", [r"ISM"])
            add(_bj(d1.year, d1.month, d1.day, 10, 0), "美国", 2, "美国%d月JOLTS职位空缺(万人)" % dm,
                "预计日期 · 领先非农 1-2 个月", [r"JOLTS|职位空缺"])
            add(_bj(y, m, _first_wd(y, m, 4) + 7, 10, 0), "美国", 2,
                "美国%d月密歇根大学消费者信心初值" % m,
                "第 2 个周五 10:00 美东", [r"密歇根"])
            if m in (1, 4, 7, 10):  # 季度 GDP
                q = {1: "四季度", 4: "一季度", 7: "二季度", 10: "三季度"}[m]
                qy = y - 1 if m == 1 else y
                add(_bj(y, m, 28, 8, 30), "美国", 3,
                    "美国%d年%s实际GDP年化季率(初值)(%%)" % (qy, q),
                    "预计日期 · BEA 三轮发布中的第一轮", [r"GDP"])
            # ---------- 中国 ----------
            lb = _last_bday(y, m)
            add(datetime(lb.year, lb.month, lb.day, 9, 30), "中国", 3, "中国%d月官方制造业PMI" % m,
                "每月最后一个工作日 9:30 · 统计局", [r"制造业PMI"])
            add(datetime(lb.year, lb.month, lb.day, 9, 30), "中国", 2, "中国%d月非制造业PMI" % m,
                "与制造业 PMI 同场", [r"非制造业PMI"])
            nb = _next_bday(y, m, 1, cn=True)
            add(datetime(nb.year, nb.month, nb.day, 9, 45), "中国", 2, "中国%d月财新制造业PMI" % m,
                "第 1 个工作日 9:45 · 财新/标普", [r"财新"])
            t7 = _next_bday(y, m, 7, cn=True)
            add(datetime(t7.year, t7.month, t7.day, 10, 0), "中国", 2, "中国%d月出口金额同比(%%)" % dm,
                "预计日期 · 海关总署", [r"出口|进口|贸易"])
            t9 = _next_bday(y, m, 9, cn=True)
            add(datetime(t9.year, t9.month, t9.day, 9, 30), "中国", 3, "中国%d月CPI同比(%%)" % dm,
                "预计日期 · 统计局", [r"CPI(同比|年率)"])
            add(datetime(t9.year, t9.month, t9.day, 9, 30), "中国", 3, "中国%d月PPI同比(%%)" % dm,
                "与 CPI 同场发布", [r"PPI(同比|年率)"])
            t11 = _next_bday(y, m, 11, cn=True)
            add(datetime(t11.year, t11.month, t11.day, 10, 0), "中国", 3,
                "中国%d月社会融资规模增量(亿元)" % dm,
                "预计日期 · 央行金融统计数据，实际发布不定时", [r"社会融资|社融"])
            add(datetime(t11.year, t11.month, t11.day, 10, 0), "中国", 2, "中国%d月M2同比(%%)" % dm,
                "与社融同场", [r"M2"])
            add(datetime(t11.year, t11.month, t11.day, 10, 0), "中国", 2, "中国%d月新增人民币贷款(亿元)" % dm,
                "与社融同场", [r"贷款"])
            t15 = _next_bday(y, m, 15, cn=True)
            add(datetime(t15.year, t15.month, t15.day, 10, 0), "中国", 2, "中国%d月工业增加值同比(%%)" % dm,
                "预计日期 · 统计局经济运行数据", [r"工业增加值"])
            add(datetime(t15.year, t15.month, t15.day, 10, 0), "中国", 2, "中国%d月社会消费品零售同比(%%)" % dm,
                "与工业增加值同场", [r"社会消费品|社零"])
            lp = _next_bday(y, m, 20, cn=True)
            add(datetime(lp.year, lp.month, lp.day, 9, 30), "中国", 3, "中国%d月LPR报价(1Y/5Y)(%%)" % m,
                "每月 20 日（节假日顺延）9:30", [r"LPR"])
            if m in (1, 4, 7, 10):
                q = {1: "四季度", 4: "一季度", 7: "二季度", 10: "三季度"}[m]
                qy = y - 1 if m == 1 else y
                tg = _next_bday(y, m, 17, cn=True)
                add(datetime(tg.year, tg.month, tg.day, 10, 0), "中国", 3,
                    "中国%d年%sGDP同比(%%)" % (qy, q), "预计日期 · 统计局季度发布", [r"GDP"])
    # FOMC 决议 / SEP / 纪要（官方固定日程）
    for ds, sep in FOMC_2026:
        fy, fm, fd = map(int, ds.split("-"))
        add(_bj(fy, fm, fd, 14, 0), "美国", 3, "美国FOMC利率决议",
            "官方日程 · 声明 14:00 美东（北京次日凌晨）", [r"FOMC|联邦基金利率"])
        if sep:
            add(_bj(fy, fm, fd, 14, 0), "美国", 2, "美国FOMC经济预测摘要(SEP)",
                "与决议同场（季度会议发布点阵图）", [r"SEP|预测摘要"])
        mins = datetime(fy, fm, fd) + timedelta(days=21)
        while mins.weekday() != 2:
            mins += timedelta(days=1)
        add(_bj(mins.year, mins.month, mins.day, 14, 0), "美国", 2, "美国FOMC会议纪要",
            "决议后三周三的 14:00 美东", [r"纪要"])
    return out


def main(ind=None, cn=None):
    """ind: 美国序列 dict, cn: 中国序列 dict (均含 pts)."""
    _SRC["ind"] = ind or {}
    _SRC["cn"] = cn or {}
    t0 = time.time()
    today = datetime.now()
    start = today.strftime("%Y-%m-%d")
    end = (today + timedelta(days=DAYS_AHEAD)).strftime("%Y-%m-%d")
    events = fetch_events(start, end)
    if len(events) < 10:  # 百度接口偶发抖动：歇 3 秒重拉一次
        time.sleep(3)
        events = fetch_events(start, end)
    # 注：规则化核心事件（非农/初请/CPI/PMI/社融等）改由前端 renderCalendar
    # 以"今天"为窗口实时生成（ruled 逻辑 JS 版），快照只保留百度源事件，
    # 避免静态 data.json 中的推算事件随日期推移过期。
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
            "rule": bool(ev.get("_note")), "note": ev.get("_note") or "",
        })

    out.sort(key=lambda x: (x["date"], -x["star"], x["time"]))
    ff = fetch_forexfactory()
    payload = {
        "updated": datetime.now().strftime("%Y-%m-%d %H:%M"),
        "window": {"start": start, "end": end, "days": DAYS_AHEAD + 1},
        "n": len(out),
        "events": out,
        # 海外周历（预测 / 前值），供前端填入「预测」列与回填公布值
        "ff": {"updated": datetime.now().strftime("%Y-%m-%d %H:%M"),
               "n": len(ff), "events": ff,
               "source": "ForexFactory 公开周历 XML (nfs.faireconomy.media)"},
    }
    os.makedirs(os.path.dirname(CACHE), exist_ok=True)
    with open(CACHE, "w", encoding="utf-8") as fh:
        json.dump(payload, fh, ensure_ascii=False)
    print("calendar: %d events (%s ~ %s) in %.0fs" % (len(out), start, end, time.time() - t0), flush=True)
    return payload


if __name__ == "__main__":
    main()
