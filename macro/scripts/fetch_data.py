#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Global Macro Desk — data builder
================================
Builds `data.json` for the macro dashboard.

Sources (all free, no API key):
  * FRED CSV endpoint          -> US macro (rates / inflation / growth / liquidity)
  * qt.gtimg.cn (Tencent)      -> real-time A-share / HK / US index & commodity quotes
  * chinamoney.com.cn (CFETS)  -> RMB central parity fixing
  * api.frankfurter.dev (ECB)  -> FX cross rates -> synthetic DXY

China block  : fetch_cn.py     (AKShare — 统计局 / 中债 / LPR)
FX & commodities + backtests : fetch_markets.py

Usage:
    python3 fetch_data.py --out ../data.json
"""
import argparse
import csv
import io
import json
import os
import re
import subprocess
import sys
import time
import urllib.parse
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone

import requests

# ---- 全局网络超时保护 ----
# 免费数据源（FRED / 腾讯 / CFETS / ECB）在弱网或限流时可能长时间不返回；
# 统一注入默认超时，保证单点失败不会拖垮整份快照。
_orig_request = requests.Session.request


def _request_with_timeout(self, method, url, **kwargs):
    kwargs.setdefault("timeout", 20)
    return _orig_request(self, method, url, **kwargs)


requests.Session.request = _request_with_timeout

FRED = "https://fred.stlouisfed.org/graph/fredgraph.csv"
UA = {"User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 "
                    "(KHTML, like Gecko) Chrome/122.0 Safari/537.36"}
CN_TZ = timezone(timedelta(hours=8))

# ---------------------------------------------------------------------------
# series definition: id, label, en, unit, decimals, freq, group, scale
# ---------------------------------------------------------------------------
SERIES = [
    # ---- 利率 / 流动性 ------------------------------------------------
    ("DFEDTARU", "联邦基金目标上限", "Fed Funds Target (upper)", "%", 2, "D", "liq", 1),
    ("DFF", "有效联邦基金利率", "EFFR", "%", 2, "D", "liq", 1),
    ("SOFR", "SOFR 隔夜担保融资", "SOFR", "%", 2, "D", "liq", 1),
    ("IORB", "准备金余额利率", "IORB", "%", 2, "D", "liq", 1),
    ("DGS2", "美债 2Y", "UST 2Y", "%", 2, "D", "liq", 1),
    ("DGS10", "美债 10Y", "UST 10Y", "%", 2, "D", "liq", 1),
    ("DGS30", "美债 30Y", "UST 30Y", "%", 2, "D", "liq", 1),
    ("DFII10", "10Y 实际利率 (TIPS)", "10Y Real Yield", "%", 2, "D", "liq", 1),
    ("T10Y2Y", "10Y-2Y 利差", "10Y-2Y Spread", "%", 2, "D", "liq", 1),
    ("T10Y3M", "10Y-3M 利差", "10Y-3M Spread", "%", 2, "D", "liq", 1),
    ("WALCL", "美联储总资产", "Fed Balance Sheet", "万亿美元", 2, "W", "liq", 1e-6),
    ("WTREGEN", "财政部一般账户 TGA", "Treasury General Account", "万亿美元", 3, "W", "liq", 1e-6),
    ("RRPONTSYD", "隔夜逆回购 RRP", "Overnight RRP", "十亿美元", 1, "D", "liq", 1),
    ("WRESBAL", "银行准备金", "Bank Reserves", "万亿美元", 2, "W", "liq", 1e-6),
    ("M2SL", "M2 货币供应", "M2", "万亿美元", 2, "M", "liq", 1e-3),
    ("MORTGAGE30US", "30年房贷利率", "30Y Mortgage", "%", 2, "W", "liq", 1),
    ("NFCI", "芝加哥联储金融条件", "Chicago Fed NFCI", "指数", 3, "W", "liq", 1),
    ("VIXCLS", "VIX 波动率", "CBOE VIX", "指数", 2, "D", "liq", 1),
    ("BAMLH0A0HYM2", "高收益债利差", "US HY OAS", "%", 2, "D", "liq", 1),
    ("BAMLC0A0CM", "投资级信用利差", "US IG OAS", "%", 2, "D", "liq", 1),
    # ---- 通胀 ---------------------------------------------------------
    ("CPIAUCSL", "CPI 指数", "CPI (SA)", "指数", 2, "M", "inf", 1),
    ("CPILFESL", "核心 CPI 指数", "Core CPI (SA)", "指数", 2, "M", "inf", 1),
    ("PCEPI", "PCE 物价指数", "PCE Price Index", "指数", 2, "M", "inf", 1),
    ("PCEPILFE", "核心 PCE 指数", "Core PCE", "指数", 2, "M", "inf", 1),
    ("T5YIE", "5Y 通胀预期", "5Y Breakeven", "%", 2, "D", "inf", 1),
    ("T10YIE", "10Y 通胀预期", "10Y Breakeven", "%", 2, "D", "inf", 1),
    ("T5YIFR", "5Y5Y 远期通胀", "5Y5Y Forward", "%", 2, "D", "inf", 1),
    ("MICH", "密歇根 1Y 通胀预期", "UMich 1Y Expectation", "%", 1, "M", "inf", 1),
    ("PPIFIS", "PPI 最终需求", "PPI Final Demand", "指数", 2, "M", "inf", 1),
    # ---- 增长 ---------------------------------------------------------
    ("GDPC1", "美国实际 GDP", "Real GDP", "万亿美元", 1, "Q", "gro", 1e-3),
    ("INDPRO", "工业生产指数", "Industrial Production", "指数", 2, "M", "gro", 1),
    ("NEWORDER", "核心资本品新订单", "Core Capex Orders", "百万美元", 0, "M", "gro", 1),
    ("RSAFS", "零售销售", "Retail Sales", "十亿美元", 1, "M", "gro", 1e-3),
    ("HOUST", "新屋开工", "Housing Starts", "千套", 0, "M", "gro", 1),
    ("UMCSENT", "密歇根消费者信心", "UMich Sentiment", "指数", 1, "M", "gro", 1),
    ("CFNAI", "芝加哥联储全国活动指数", "CFNAI", "指数", 2, "M", "gro", 1),
    ("WEI", "每周经济指数 WEI", "Weekly Economic Index", "%", 2, "W", "gro", 1),
    ("GACDISA066MSFRBNY", "纽约联储制造业", "NY Fed Mfg", "指数", 1, "M", "gro", 1),
    ("GACDFSA066MSFRBPHI", "费城联储制造业", "Philly Fed Mfg", "指数", 1, "M", "gro", 1),
    ("BACTSAMFRBDAL", "达拉斯联储制造业", "Dallas Fed Mfg", "指数", 1, "M", "gro", 1),
    ("AWHAEMAN", "平均周工时（制造业）", "Avg Weekly Hours", "小时", 1, "M", "gro", 1),
    # ---- 就业 ---------------------------------------------------------
    ("PAYEMS", "非农就业人数", "Nonfarm Payrolls", "千人", 0, "M", "lab", 1),
    ("UNRATE", "失业率", "Unemployment Rate", "%", 1, "M", "lab", 1),
    ("ICSA", "初请失业金", "Initial Claims", "人", 0, "W", "lab", 1),
    ("CCSA", "续请失业金", "Continuing Claims", "人", 0, "W", "lab", 1),
    ("JTSJOL", "JOLTS 职位空缺", "JOLTS Openings", "千人", 0, "M", "lab", 1),
    ("CES0500000003", "平均时薪", "Avg Hourly Earnings", "美元", 2, "M", "lab", 1),
    # ---- 美元 / 商品 ---------------------------------------------------
    ("DTWEXBGS", "美元指数（广义）", "Broad Dollar Index", "指数", 2, "D", "fx", 1),
    ("DCOILWTICO", "WTI 原油", "WTI Crude", "美元/桶", 2, "D", "cmd", 1),
    ("PCOPPUSDM", "铜价", "Copper", "美元/吨", 0, "M", "cmd", 1),
    ("GASREGW", "美国汽油零售价", "US Regular Gas", "美元/加仑", 3, "W", "cmd", 1),
    # ---- 海外补充：耐用品 / 贸易差额（日历回填用） ---------------------
    ("DGORDER", "耐用品订单", "Durable Goods Orders", "百万美元", 0, "M", "gro", 1),
    ("BOPGSTB", "美国贸易差额", "US Trade Balance", "百万美元", 0, "M", "gro", 1),
    # ---- 海外补充：美债短端 + 实际利率曲线 + 现金债指数（免费 FRED） ----
    ("DGS1MO", "美债 1M", "UST 1M", "%", 2, "D", "liq", 1),
    ("DGS6MO", "美债 6M", "UST 6M", "%", 2, "D", "liq", 1),
    ("DFII5", "5Y 实际利率 (TIPS)", "5Y Real Yield", "%", 2, "D", "inf", 1),
    ("DFII30", "30Y 实际利率 (TIPS)", "30Y Real Yield", "%", 2, "D", "inf", 1),
    ("T5YIFRM", "5Y5Y 远期通胀（月）", "5Y5Y Forward (Monthly)", "%", 2, "M", "inf", 1),
    ("BAMLCC0A0CMTRIV", "IG 公司债指数", "US IG Corp Index", "指数", 2, "D", "liq", 1),
    # ---- 机构宏观扩展：衰退预警 / 信贷周期(SLOOS) / 库存周期 / 财政主导 / 企业盈利 ----
    ("SAHMREALTIME", "萨姆规则衰退指标", "Sahm Rule Recession", "pp", 2, "M", "lab", 1),
    ("DRTSCILM", "银行工商业贷款收紧(SLOOS)", "Fed SLOOS C&I Tightening", "%", 1, "Q", "liq", 1),
    ("STLFSI4", "圣路易斯金融压力指数", "St. Louis Fed Stress", "指数", 2, "W", "liq", 1),
    ("ISRATIO", "美国商业库销比", "Business Inv/Sales Ratio", "倍", 2, "M", "gro", 1),
    ("BUSINV", "美国商业库存总额", "Total Business Inventories", "万亿美元", 3, "M", "gro", 1e-6),
    ("PERMIT", "美国营建许可", "Building Permits", "千套", 0, "M", "gro", 1),
    ("TOTBKCR", "商业银行信贷总额", "Commercial Bank Credit", "万亿美元", 2, "W", "liq", 1e-3),
    ("DRCCLACBS", "信用卡拖欠率", "Credit Card Delinquency", "%", 2, "Q", "lab", 1),
    ("PSAVERT", "美国个人储蓄率", "Personal Saving Rate", "%", 1, "M", "lab", 1),
    ("GFDEBTN", "美国联邦公共债务", "US Federal Public Debt", "万亿美元", 2, "Q", "liq", 1e-6),
    ("FYFSGDA188S", "联邦财政赤字占GDP", "Federal Deficit % GDP", "%", 2, "Q", "liq", 1),
    ("CP", "美国税后企业利润", "Corporate Profits After Tax", "万亿美元", 2, "Q", "gro", 1e-3),
    ("EXPINF10YR", "克利夫兰10Y通胀预期", "Cleveland Fed 10Y ExpInf", "%", 2, "M", "inf", 1),
]

FREQ_START = {"D": 620, "W": 1100, "M": 2400, "Q": 4000}
FREQ_KEEP = {"D": 420, "W": 160, "M": 80, "Q": 26}

# real-time quote universe (Tencent)
QUOTES = [
    ("sh000001", "上证指数", "SSE Composite", "cn"),
    ("sz399001", "深证成指", "SZSE Component", "cn"),
    ("sz399006", "创业板指", "ChiNext", "cn"),
    ("sh000300", "沪深300", "CSI 300", "cn"),
    ("sh000905", "中证500", "CSI 500", "cn"),
    ("sh000852", "中证1000", "CSI 1000", "cn"),
    ("sh000688", "科创50", "STAR 50", "cn"),
    ("hkHSI", "恒生指数", "Hang Seng", "hk"),
    ("hkHSTECH", "恒生科技", "HSTECH", "hk"),
    ("hkHSCEI", "国企指数", "HSCEI", "hk"),
    ("usINX", "标普500", "S&P 500", "us"),
    ("usNDX", "纳斯达克100", "Nasdaq 100", "us"),
    ("usIXIC", "纳斯达克综指", "Nasdaq Comp", "us"),
    ("usDJI", "道琼斯", "Dow Jones", "us"),
    ("usVIX", "VIX 波动率", "VIX", "us"),
    ("hf_GC", "COMEX 黄金", "Gold", "cmd"),
    ("hf_SI", "COMEX 白银", "Silver", "cmd"),
    ("hf_CL", "WTI 原油", "WTI", "cmd"),
    ("hf_OIL", "布伦特原油", "Brent", "cmd"),
    ("hf_CAD", "LME 铜", "Copper", "cmd"),
    ("hf_NG", "天然气", "Nat Gas", "cmd"),
    ("usNVDA", "英伟达", "NVIDIA", "eq"),
    ("usAAPL", "苹果", "Apple", "eq"),
    ("usMSFT", "微软", "Microsoft", "eq"),
    ("usGOOGL", "谷歌", "Alphabet", "eq"),
    ("usAMZN", "亚马逊", "Amazon", "eq"),
    ("usMETA", "Meta", "Meta", "eq"),
    ("usTSLA", "特斯拉", "Tesla", "eq"),
    ("usTSM", "台积电 ADR", "TSMC ADR", "eq"),
    ("hk00700", "腾讯控股", "Tencent", "eq"),
    ("hk09988", "阿里巴巴-W", "Alibaba", "eq"),
    ("hk03690", "美团-W", "Meituan", "eq"),
    ("hk01810", "小米集团-W", "Xiaomi", "eq"),
    ("sh600519", "贵州茅台", "Kweichow Moutai", "eq"),
    ("sz300750", "宁德时代", "CATL", "eq"),
    ("sh601318", "中国平安", "Ping An", "eq"),
]

_session = requests.Session()
_session.headers.update(UA)
# FRED 对浏览器 UA 会挂起连接，必须用默认 UA 的独立 session
_fred = requests.Session()


# ---------------------------------------------------------------------------
# helpers
# ---------------------------------------------------------------------------
def _fred_curl(sid, start):
    """requests 被拒连时的 curl 降级（兼容 Python 3.6–3.12）。"""
    r = subprocess.run(["curl", "-s", "--max-time", "30",
                        FRED + "?id=" + sid + "&cosd=" + start],
                       stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=40)
    return r.stdout.decode("utf-8", "ignore") if r.stdout else ""


def fred_series(sid, freq):
    start = (datetime.now() - timedelta(days=FREQ_START[freq])).strftime("%Y-%m-%d")
    for attempt in range(3):
        txt = None
        try:
            txt = _fred_curl(sid, start)
        except Exception:
            txt = None
        if not txt or "," not in txt:
            try:
                r = _fred.get(FRED, params={"id": sid, "cosd": start}, timeout=20)
                if r.status_code == 200:
                    txt = r.text
            except Exception:
                txt = None
        if not txt or "," not in txt:
            if attempt == 2:
                return []
            time.sleep(1.2)
            continue
        rows = list(csv.DictReader(io.StringIO(txt)))
        out = []
        for row in rows:
            raw = (row.get(sid) or "").strip()
            if raw in ("", "."):
                continue
            try:
                out.append([row["observation_date"], float(raw)])
            except ValueError:
                continue
        if out:
            return out[-FREQ_KEEP[freq]:]
        if attempt == 2:
            return []
        time.sleep(1.2)
    return []


def fred_window(sid, days, keep=None):
    """FRED 日频序列，自定义回溯天数（不套用 FREQ_KEEP 的短窗口）。"""
    start = (datetime.now() - timedelta(days=days)).strftime("%Y-%m-%d")
    for attempt in range(3):
        txt = None
        try:
            txt = _fred_curl(sid, start)
        except Exception:
            txt = None
        if not txt or "," not in txt:
            try:
                r = _fred.get(FRED, params={"id": sid, "cosd": start}, timeout=20)
                if r.status_code == 200:
                    txt = r.text
            except Exception:
                txt = None
        if not txt or "," not in txt:
            if attempt == 2:
                return []
            time.sleep(1.2)
            continue
        rows = list(csv.DictReader(io.StringIO(txt)))
        out = []
        for row in rows:
            raw = (row.get(sid) or "").strip()
            if raw in ("", "."):
                continue
            try:
                out.append([row["observation_date"], float(raw)])
            except ValueError:
                continue
        if out:
            return out[-keep:] if keep else out
        if attempt == 2:
            return []
        time.sleep(1.2)
    return []


def chg_info(pts):
    """last / prev / 1-period change"""
    if not pts:
        return None
    last_d, last_v = pts[-1]
    prev_v = pts[-2][1] if len(pts) > 1 else None
    return last_d, last_v, prev_v


def pct(a, b):
    if a is None or b in (None, 0):
        return None
    return (a - b) / abs(b) * 100.0


def yoy_series(pts, months=12):
    """12-month % change for monthly index series."""
    out = []
    for i in range(len(pts)):
        if i < months:
            continue
        base = pts[i - months][1]
        if base:
            out.append([pts[i][0], round((pts[i][1] / base - 1) * 100, 3)])
    return out


def diff_series(pts):
    out = []
    for i in range(1, len(pts)):
        out.append([pts[i][0], round(pts[i][1] - pts[i - 1][1], 4)])
    return out


def value_on(pts, date):
    """latest value at or before `date`"""
    best = None
    for d, v in pts:
        if d <= date:
            best = v
        else:
            break
    return best


# ---------------------------------------------------------------------------
# fetchers
# ---------------------------------------------------------------------------
def eia_level_series(sid, timeout=25):
    """EIA 周度历史水平序列（通用解析器）→ [[date, value], ...] 全量。
    来源: https://www.eia.gov/dnav/pet/hist/LeafHandler.ashx?n=PET&s=<sid>&f=W
    WCESTUS1 商业原油库存 / WCSSTUS1 SPR / WCRFPUS2 美国原油产量 等。"""
    url = "https://www.eia.gov/dnav/pet/hist/LeafHandler.ashx?n=PET&s=%s&f=W" % sid
    try:
        from bs4 import BeautifulSoup
        r = requests.get(url, timeout=timeout)
        if r.status_code != 200:
            return []
        soup = BeautifulSoup(r.text, "html.parser")
    except Exception:
        return []
    rows = []
    for tr in soup.find_all("tr"):
        tds = [td.get_text(" ", strip=True) for td in tr.find_all("td")]
        if len(tds) < 3 or not re.match(r"^\d{4}-[A-Za-z]{3}$", tds[0]):
            continue
        try:
            mon = datetime.strptime(tds[0][-3:], "%b").month
        except Exception:
            continue
        for i in range(1, len(tds) - 1, 2):
            try:
                m, d = (x.strip() for x in tds[i].split("/"))
                date = "%s-%02d-%02d" % (tds[0][:4], mon, int(d))
                val = float(tds[i + 1].replace(",", ""))
                if val > 0:
                    rows.append([date, val])
            except Exception:
                continue
    rows.sort()
    return rows


def _oil_eia_cache():
    """读取/更新原油基本面 EIA 固定缓存（committed，CI 无网时兜底）。"""
    path = os.path.join(os.path.dirname(os.path.abspath(__file__)), ".cache", "oil_eia.json")
    try:
        with open(path, encoding="utf-8") as fh:
            return path, json.load(fh)
    except Exception:
        return path, {}


def eia_crude_stocks(weeks=260):
    """EIA 周度商业原油库存（不含 SPR）→ 周变化序列，单位万桶。
    联网抓 WCESTUS1 水平值转一阶差分；失败则回落到 committed 缓存的水平值重算，
    保证 CI 偶发 eia.gov 不可达时该序列不消失（库存图不再空白）。"""
    levels = eia_level_series("WCESTUS1")
    if len(levels) < 20:
        _p, cache = _oil_eia_cache()
        levels = [[d, float(v)] for d, v in ((cache.get("commercial") or {}).get("pts") or []) if _isnum(v)]
    out = []
    for i in range(1, len(levels)):
        out.append([levels[i][0], round((levels[i][1] - levels[i - 1][1]) / 10, 1)])
    return out[-weeks:]


def build_macro():
    ind = {}
    with ThreadPoolExecutor(max_workers=10) as ex:
        futures = {ex.submit(fred_series, s[0], s[5]): s for s in SERIES}
        for fut in futures:
            s = futures[fut]
            try:
                pts = fut.result()
            except Exception:
                pts = []
            if not pts:
                continue
            sid, label, en, unit, dec, freq, group, scale = s
            pts = [[d, round(v * scale, 6)] for d, v in pts]
            last_d, last_v, prev_v = chg_info(pts)
            ind[sid] = {
                "id": sid, "label": label, "en": en, "unit": unit, "dec": dec,
                "freq": freq, "group": group,
                "last": round(last_v, 6), "prev": (round(prev_v, 6) if prev_v is not None else None),
                "chg": (round(last_v - prev_v, 6) if prev_v is not None else None),
                "date": last_d, "pts": pts,
            }
    # EIA 周度原油库存变化（FRED 已停止免费提供 WCESTUS1，改抓 EIA 官网历史表）
    try:
        eia = eia_crude_stocks()
        if eia:
            ind["EIA_WSTK_CHG"] = {
                "id": "EIA_WSTK_CHG", "label": "EIA原油库存周变化", "en": "EIA Crude Stocks Chg",
                "unit": "万桶", "dec": 1, "freq": "W", "group": "cmd",
                "last": eia[-1][1], "prev": eia[-2][1], "chg": eia[-1][1] - eia[-2][1],
                "date": eia[-1][0], "pts": eia,
            }
    except Exception:
        pass
    return ind


def build_quotes():
    codes = [q[0] for q in QUOTES]
    out = {}
    try:
        r = _session.get("https://qt.gtimg.cn/q=" + ",".join(codes), timeout=25)
        r.encoding = "gbk"
        txt = r.text
    except Exception:
        return out
    meta = {q[0]: q for q in QUOTES}
    for line in txt.split(";"):
        line = line.strip()
        if not line.startswith("v_") or "=" not in line:
            continue
        key = line[2:line.index("=")]
        body = line[line.index('"') + 1:line.rindex('"')] if '"' in line else ""
        if not body:
            continue
        f = body.split(",") if key.startswith("hf_") else body.split("~")
        m = meta.get(key)
        if not m:
            continue
        try:
            if key.startswith("hf_"):
                price = float(f[0]); pctc = float(f[1]); prev = float(f[7])
                chg = price - prev
                ts = f[12] + " " + f[6]
            else:
                price = float(f[3]); prev = float(f[4])
                chg = float(f[31]); pctc = float(f[32])
                ts = f[30]
            out[key] = {
                "code": key, "name": m[1], "en": m[2], "grp": m[3],
                "price": price, "prev": prev, "chg": round(chg, 4),
                "pct": round(pctc, 3), "time": ts,
            }
        except Exception:
            continue
    return out


def build_cny():
    end = datetime.now(CN_TZ)
    start = end - timedelta(days=120)
    url = ("https://www.chinamoney.com.cn/ags/ms/cm-u-bk-ccpr/CcprHisNew?"
           f"startDate={start:%Y-%m-%d}&endDate={end:%Y-%m-%d}&currency=USD/CNY&pageNum=1&pageSize=120")
    try:
        r = _session.get(url, timeout=20)
        if r.status_code != 200 or not r.text.lstrip().startswith("{"):
            return None
        d = r.json()
        recs = d.get("records") or []
        pts = []
        for rec in recs:
            v = (rec.get("values") or [None])[0]
            if v:
                pts.append([rec["date"], float(v)])
        pts.sort(key=lambda x: x[0])
        if not pts:
            return None
        return {"pts": pts[-90:], "last": pts[-1][1], "date": pts[-1][0],
                "prev": pts[-2][1] if len(pts) > 1 else None, "src": "CFETS 中间价"}
    except Exception:
        return None


def build_fx():
    end = datetime.now(timezone.utc).date()
    # 650 天 ≈ 430 个交易日, 与美债 10Y 实际利率序列对齐, 保证双轴图两侧覆盖一致
    start = end - timedelta(days=650)
    url = (f"https://api.frankfurter.dev/v1/{start:%Y-%m-%d}..{end:%Y-%m-%d}"
           "?base=USD&symbols=EUR,JPY,GBP,CAD,SEK,CHF,CNY")
    try:
        r = _session.get(url, timeout=25)
        rates = r.json().get("rates") or {}
    except Exception:
        return None, None, None
    dxy_pts, cross, cny_pts = [], {}, []
    for day in sorted(rates):
        q = rates[day]
        try:
            eurusd = 1 / q["EUR"]; usdjpy = q["JPY"]; gbpusd = 1 / q["GBP"]
            usdcad = q["CAD"]; usdsek = q["SEK"]; usdchf = q["CHF"]
        except Exception:
            continue
        dxy = (50.14348112 * eurusd ** -0.576 * usdjpy ** 0.136 * gbpusd ** -0.119
               * usdcad ** 0.091 * usdsek ** 0.042 * usdchf ** 0.036)
        dxy_pts.append([day, round(dxy, 2)])
        if q.get("CNY"):
            cny_pts.append([day, round(q["CNY"], 4)])
        cross[day] = {"eurusd": round(eurusd, 4), "usdjpy": round(usdjpy, 2),
                      "gbpusd": round(gbpusd, 4), "usdcad": round(usdcad, 4)}
    if not dxy_pts:
        return None, None, None
    last_day = dxy_pts[-1][0]
    cny = None
    if cny_pts:
        cny = {"pts": cny_pts[-90:], "last": cny_pts[-1][1],
               "prev": cny_pts[-2][1] if len(cny_pts) > 1 else None,
               "date": cny_pts[-1][0], "src": "ECB 参考汇率"}
    return ({"pts": dxy_pts, "last": dxy_pts[-1][1],
             "prev": dxy_pts[-2][1] if len(dxy_pts) > 1 else None,
             "date": last_day}, cross.get(last_day), cny)


def build_hist():
    """日线收盘序列，用于动量与迷你走势（腾讯 K 线接口）"""
    codes = ["sh000001", "sh000300", "hkHSI", "hkHSTECH", "usINX", "usNDX", "usIXIC"]
    out = {}
    for code in codes:
        if code.startswith("us"):
            url = f"https://web.ifzq.gtimg.cn/appstock/app/usfqkline/get?param={code},day,,,160,qfq"
        elif code.startswith("hk"):
            url = f"https://web.ifzq.gtimg.cn/appstock/app/hkfqkline/get?param={code},day,,,160,qfq"
        else:
            url = f"https://web.ifzq.gtimg.cn/appstock/app/kline/kline?param={code},day,,,160"
        for attempt in range(2):
            try:
                r = _session.get(url, timeout=20)
                js = r.json()
                node = (js.get("data") or {}).get(code) or {}
                rows = node.get("day") or node.get("qfqday") or []
                pts = []
                for row in rows:
                    try:
                        pts.append([row[0], float(row[2])])
                    except Exception:
                        continue
                if pts:
                    out[code] = pts[-160:]
                    break
            except Exception:
                time.sleep(1.0)
    return out


# ---------------------------------------------------------------------------
# derived analytics
# ---------------------------------------------------------------------------
def build_derived(ind):
    d = {}

    def series(sid):
        return ind.get(sid, {}).get("pts") or []

    def last(sid):
        return ind.get(sid, {}).get("last")

    # inflation yoy
    for src, key in (("CPIAUCSL", "cpi_yoy"), ("CPILFESL", "core_cpi_yoy"),
                     ("PCEPI", "pce_yoy"), ("PCEPILFE", "core_pce_yoy"),
                     ("PPIFIS", "ppi_yoy")):
        ys = yoy_series(series(src))
        if ys:
            d[key] = {"last": ys[-1][1], "date": ys[-1][0],
                      "prev": ys[-2][1] if len(ys) > 1 else None,
                      "prev3": ys[-4][1] if len(ys) > 3 else None,
                      "pts": ys[-80:]}

    # payroll m/m change (thousands)
    pay = series("PAYEMS")
    if len(pay) > 2:
        ch = diff_series(pay)[-36:]
        d["payroll_chg"] = {"last": ch[-1][1], "date": ch[-1][0],
                            "prev": ch[-2][1] if len(ch) > 1 else None,
                            "avg3": round(sum(x[1] for x in ch[-3:]) / 3, 1),
                            "pts": ch}

    # real GDP QoQ SAAR
    gdp = series("GDPC1")
    if len(gdp) > 3:
        saar = []
        for i in range(1, len(gdp)):
            r0 = gdp[i - 1][1]
            if r0:
                saar.append([gdp[i][0], round(((gdp[i][1] / r0) ** 4 - 1) * 100, 2)])
        if saar:
            d["gdp_saar"] = {"last": saar[-1][1], "date": saar[-1][0],
                             "prev": saar[-2][1] if len(saar) > 1 else None,
                             "pts": saar[-20:]}

    # net liquidity = WALCL - TGA - RRP  (trillions)
    w, t, r_ = series("WALCL"), series("WTREGEN"), series("RRPONTSYD")
    if w and t:
        nl = []
        for day, v in w:
            tga = value_on(t, day) or 0
            rrp = value_on(r_, day) or 0
            nl.append([day, round(v - tga - rrp / 1000.0, 3)])
        if nl:
            d["net_liq"] = {"last": nl[-1][1], "date": nl[-1][0],
                            "prev": nl[-2][1] if len(nl) > 1 else None,
                            "chg4w": round(nl[-1][1] - nl[-5][1], 3) if len(nl) > 4 else None,
                            "chg13w": round(nl[-1][1] - nl[-14][1], 3) if len(nl) > 13 else None,
                            "pts": nl[-60:]}

    # funding spread
    sofr, iorb = last("SOFR"), last("IORB")
    if sofr is not None and iorb is not None:
        d["sofr_iorb_bp"] = round((sofr - iorb) * 100, 1)

    # curve
    u2, u10, u30 = last("DGS2"), last("DGS10"), last("DGS30")
    if u2 is not None and u10 is not None:
        d["curve_10_2"] = round((u10 - u2) * 100, 1)
    if u10 is not None:
        u3m = last("T10Y3M")
        if u3m is not None:
            d["curve_10_3m"] = round(u3m * 100, 1)

    # 20-day changes in bp for key rates
    for sid, key in (("DGS10", "ust10"), ("DGS2", "ust2"), ("DGS30", "ust30"),
                     ("DFII10", "real10"), ("BAMLH0A0HYM2", "hy_oas"),
                     ("BAMLC0A0CM", "ig_oas")):
        pts = series(sid)
        if len(pts) > 21:
            d[key + "_chg20"] = round((pts[-1][1] - pts[-21][1]) * 100, 1)

    # breakeven change
    for sid, key in (("T10YIE", "be10"), ("T5YIE", "be5")):
        pts = series(sid)
        if len(pts) > 21:
            d[key + "_chg20"] = round((pts[-1][1] - pts[-21][1]) * 100, 1)

    # 机构周期派生同比（库存周期 / 资本开支 / 银行信贷 / 企业盈利 / 工业生产 / 零售）
    for src, key, step in (
        ("BUSINV", "businv_yoy", 12),
        ("NEWORDER", "capex_yoy", 12),
        ("INDPRO", "indpro_yoy", 12),
        ("RSAFS", "retail_yoy", 12),
        ("TOTBKCR", "bank_credit_yoy", 52),
        ("CP", "corp_profit_yoy", 4),
    ):
        ys = yoy_series(series(src), months=step)
        if ys:
            d[key] = {"last": ys[-1][1], "date": ys[-1][0],
                      "prev": ys[-2][1] if len(ys) > 1 else None,
                      "pts": ys[-60:]}

    return d


def build_quad_trail(ind, derived, cn):
    """计算过去 12 个月中美宏观象限的历史迁移轨迹（用于象限轨迹图）。"""
    def _at(pts, ym):
        best = None
        for dt, v in (pts or []):
            if dt[:7] <= ym:
                best = v
            else:
                break
        return best

    def _prev3(pts, ym):
        vals = [v for dt, v in (pts or []) if dt[:7] <= ym]
        return vals[-4] if len(vals) >= 4 else None

    # Generate last 12 months YYYY-MM
    months = []
    now = datetime.now()
    y, m = now.year, now.month
    for _ in range(12):
        months.append("%04d-%02d" % (y, m))
        m -= 1
        if m == 0:
            m = 12
            y -= 1
    months.reverse()

    us_trail = []
    cf_pts = (ind.get("CFNAI") or {}).get("pts") or []
    wei_pts = (ind.get("WEI") or {}).get("pts") or []
    pay_pts = (derived.get("payroll_chg") or {}).get("pts") or []
    gdp_pts = (derived.get("gdp_saar") or {}).get("pts") or []
    pce_pts = (derived.get("core_pce_yoy") or {}).get("pts") or []
    cpi_pts = (derived.get("core_cpi_yoy") or {}).get("pts") or []
    be_pts = (ind.get("T10YIE") or {}).get("pts") or []

    for ym in months:
        gs, gn = 0.0, 0
        cf = _at(cf_pts, ym)
        if cf is not None:
            gs += max(-1.0, min(1.0, cf * 1.5)); gn += 1
        wei = _at(wei_pts, ym)
        if wei is not None:
            gs += max(-1.0, min(1.0, (wei - 1.5) / 1.5)); gn += 1
        pay = _at(pay_pts, ym)
        if pay is not None:
            gs += max(-1.0, min(1.0, (pay - 110.0) / 110.0)); gn += 1
        gdp = _at(gdp_pts, ym)
        if gdp is not None:
            gs += max(-1.0, min(1.0, (gdp - 2.0) / 2.0)); gn += 1

        is_, in_ = 0.0, 0
        pce = _at(pce_pts, ym)
        pce3 = _prev3(pce_pts, ym)
        if pce is not None:
            mom = (pce - pce3) if pce3 is not None else 0.0
            is_ += max(-1.0, min(1.0, (pce - 2.3) / 1.0 + mom * 0.6)); in_ += 1
        cpi = _at(cpi_pts, ym)
        if cpi is not None:
            is_ += max(-1.0, min(1.0, (cpi - 2.5) / 1.0)); in_ += 1
        be = _at(be_pts, ym)
        if be is not None:
            is_ += max(-1.0, min(1.0, (be - 2.2) / 0.5)); in_ += 1
        if gn and in_:
            us_trail.append([ym, round(gs / gn, 3), round(is_ / in_, 3)])

    cn_trail = []
    cni = (cn or {}).get("ind") or {}
    cnd = (cn or {}).get("derived") or {}
    pmi_pts = (cni.get("CN_PMI_MFG") or {}).get("pts") or []
    ip_pts = (cni.get("CN_IP_YOY") or {}).get("pts") or []
    ret_pts = (cni.get("CN_RETAIL_YOY") or {}).get("pts") or []
    exp_pts = (cni.get("CN_EXPORTS_YOY") or {}).get("pts") or []
    m12_pts = (cnd.get("CN_M1M2_PP") or {}).get("pts") or []
    ccpi_pts = (cni.get("CN_CPI_YOY") or {}).get("pts") or []
    cppi_pts = (cni.get("CN_PPI_YOY") or {}).get("pts") or []

    for ym in months:
        gs, gn = 0.0, 0
        pmi = _at(pmi_pts, ym)
        if pmi is not None:
            gs += max(-1.0, min(1.0, (pmi - 50.0) / 1.5)); gn += 1
        ip = _at(ip_pts, ym)
        if ip is not None:
            gs += max(-1.0, min(1.0, (ip - 4.8) / 2.5)); gn += 1
        ret = _at(ret_pts, ym)
        if ret is not None:
            gs += max(-1.0, min(1.0, (ret - 4.0) / 3.5)); gn += 1
        exp = _at(exp_pts, ym)
        if exp is not None:
            gs += max(-1.0, min(1.0, (exp - 5.0) / 15.0)); gn += 1
        m12 = _at(m12_pts, ym)
        if m12 is not None:
            gs += max(-1.0, min(1.0, m12 / 5.0)); gn += 1

        is_, in_ = 0.0, 0
        cpi = _at(ccpi_pts, ym)
        if cpi is not None:
            is_ += max(-1.0, min(1.0, (cpi - 1.2) / 1.5)); in_ += 1
        ppi = _at(cppi_pts, ym)
        if ppi is not None:
            is_ += max(-1.0, min(1.0, ppi / 3.5)); in_ += 1
        if gn and in_:
            cn_trail.append([ym, round(gs / gn, 3), round(is_ / in_, 3)])

    return {"us": us_trail, "cn": cn_trail}


# ---------------------------------------------------------------------------
# 大类资产相关性：对齐日频 → 周度收益率 → Pearson 相关矩阵
# 8 资产按类别分组：商品(黄金/原油) · 债券(美债/中债) · 股票(美股/A股) · 汇率(美元/人民币)
# 数据全部来自本脚本已抓取的免费源；债券用 10Y 收益率取负号转为"价格方向"，
# 使矩阵方向符合直觉（债券价格与股票同涨同跌时为正）。
# 黄金 / A 股依赖 akshare，落盘到独立缓存 .cache/corr_src.json，CI（无 akshare）也能重算。
def _pearson(a, b):
    n = len(a)
    if n < 8:
        return None
    ma = sum(a) / n; mb = sum(b) / n
    va = sum((x - ma) ** 2 for x in a); vb = sum((x - mb) ** 2 for x in b)
    if va <= 0 or vb <= 0:
        return None
    return sum((a[i] - ma) * (b[i] - mb) for i in range(n)) / (va * vb) ** 0.5


_CORR_ASSETS = [
    # key, 中文名, 英文名, 颜色, (序列ID, 来源)  —— 按资产类别分组，同类相邻
    ("gold", "黄金", "Gold", "#a9812f", ("GC", "ak")),
    ("oil", "原油", "WTI Oil", "#2b5f8a", ("CL", "ak")),
    ("bond", "美债", "US 10Y", "#1f8a5f", ("DGS10", "fred")),
    ("cnbond", "中债", "CN 10Y", "#2e8b78", ("CN_CGB10", "cn")),
    ("spx", "美股", "S&P 500", "#c8322b", ("SP500", "fred")),
    ("ashare", "A股", "CSI 300", "#d98324", ("SH000300", "idx")),
    ("dxy", "美元", "USD Index", "#6b5b95", ("DTWEXBGS", "fred")),
    ("cny", "人民币", "CNY", "#b5651d", ("DEXCHUS", "fred")),
]

# 收益率序列（取负号转为"债券价格方向"）；中债 10Y 与美债 10Y 同处理
_CORR_YIELD = {"DGS10", "CN_CGB10"}
_CORR_CACHE = os.path.join(os.path.dirname(os.path.abspath(__file__)), ".cache", "corr_src.json")


def _corr_cache_load():
    try:
        with open(_CORR_CACHE, encoding="utf-8") as fh:
            return json.load(fh)
    except Exception:
        return {}


def _corr_cache_put(cache):
    try:
        with open(_CORR_CACHE, "w", encoding="utf-8") as fh:
            json.dump(cache, fh)
    except Exception:
        pass


def build_corr():
    """构建 8 资产相关矩阵。黄金/A股命中 .cache/corr_src.json 时无需 akshare；
    仅当缓存缺失/过期时才尝试联网，失败则退回复用缓存里的旧序列。"""
    ccache = _corr_cache_load()
    today = datetime.now().strftime("%Y-%m-%d")

    raw = {}
    for key, _name, _en, _col, (sid, src) in _CORR_ASSETS:
        pts = []
        if src in ("ak", "idx"):
            hit = ccache.get(sid) or {}
            pts = [[d, float(v)] for d, v in (hit.get("pts") or []) if _isnum(v)]
            if hit.get("date") != today or len(pts) < 300:
                fresh = []
                try:
                    import akshare as ak
                    if src == "ak":
                        df = ak.futures_foreign_hist(symbol=sid)
                    else:
                        df = ak.stock_zh_index_daily(symbol="sh000300")
                    fresh = [[str(r["date"])[:10], float(r["close"])]
                             for _, r in df.iterrows() if _isnum(r.get("close"))]
                    fresh.sort()
                except Exception:
                    fresh = []
                if len(fresh) >= len(pts):
                    pts = fresh
                    ccache[sid] = {"date": today, "pts": fresh}
                    _corr_cache_put(ccache)
                elif not pts:
                    # 仍无数据：退回复用 cmd.json 中 akshare 商品缓存（如有）
                    try:
                        with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".cache", "cmd.json"),
                                  encoding="utf-8") as fh:
                            mcache = json.load(fh)
                        hit2 = mcache.get("%s|ak" % sid) or {}
                        pts = [[d, float(v)] for d, v in (hit2.get("pts") or []) if _isnum(v)]
                    except Exception:
                        pass
        elif src == "cn":
            # 中债 10Y：fetch_cn 已落盘到 cn.json（本土数据源，CI 可用）
            hit = ccache.get(sid) or {}
            pts = [[d, float(v)] for d, v in (hit.get("pts") or []) if _isnum(v)]
            if hit.get("date") != today or len(pts) < 300:
                cnpts = []
                try:
                    with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".cache", "cn.json"),
                              encoding="utf-8") as fh:
                        cnobj = json.load(fh)
                    cnpts = [[d, float(v)] for d, v in
                             (((cnobj.get("ind") or {}).get(sid) or {}).get("pts") or []) if _isnum(v)]
                except Exception:
                    pass
                if len(cnpts) >= len(pts):
                    pts = cnpts
                    ccache[sid] = {"date": today, "pts": cnpts}
                    _corr_cache_put(ccache)
        else:
            pts = fred_series(sid, "D")
            if pts:
                ccache[sid] = {"date": today, "pts": pts}
                _corr_cache_put(ccache)
        if sid in _CORR_YIELD:  # 收益率 → 价格方向（取负）
            pts = [[d, -v] for d, v in pts if _isnum(v)]
        raw[key] = pts

    # 以最近约 3 年为窗；按日期对齐（取所有资产都有的交易日交集）
    cutoff = (datetime.now() - timedelta(days=365 * 3)).strftime("%Y-%m-%d")
    maps = {}
    for key, pts in raw.items():
        maps[key] = {d: v for d, v in pts if d >= cutoff}
    common = set(maps[_CORR_ASSETS[0][0]])
    for key in maps:
        common &= set(maps[key])
    dates = sorted(common)
    if len(dates) < 60:
        return {"ok": False, "reason": "对齐交易日不足"}

    # 日频 → 周频（每 5 个交易日取最后一个收盘），再算周收益率
    idx = list(range(0, len(dates), 5))
    if idx[-1] != len(dates) - 1:
        idx.append(len(dates) - 1)
    wdates = [dates[i] for i in idx]
    levels = {}
    for key in maps:
        levels[key] = [maps[key][d] for d in wdates]
    rets = {}
    for key in maps:
        p = levels[key]
        rets[key] = [(p[i] / p[i - 1] - 1) * 100 if p[i - 1] else 0.0 for i in range(1, len(p))]
    rdates = wdates[1:]

    n = len(_CORR_ASSETS)
    keys = [a[0] for a in _CORR_ASSETS]
    matrix = [[None] * n for _ in range(n)]
    for i in range(n):
        for j in range(i, n):
            r = _pearson(rets[keys[i]], rets[keys[j]])
            matrix[i][j] = matrix[j][i] = (round(r, 3) if r is not None else None)

    # 滚动 26 周相关：最近一段 vs 前一段，用于判断相关性是否在切换
    def window_corr(i, j, arr):
        return _pearson(arr[keys[i]], arr[keys[j]])

    half = len(rdates) // 2
    recent = {}
    shifts = {}
    _PAIRS = [
        ("gold", "spx"), ("gold", "dxy"), ("gold", "oil"),
        ("bond", "spx"), ("oil", "dxy"), ("cny", "spx"),
        ("cnbond", "ashare"), ("ashare", "spx"), ("cnbond", "bond"), ("cny", "ashare"),
    ]
    for pair in _PAIRS:
        i, j = keys.index(pair[0]), keys.index(pair[1])
        r_all = window_corr(i, j, rets)
        r_recent = _pearson(rets[keys[i]][half:], rets[keys[j]][half:])
        r_early = _pearson(rets[keys[i]][:half], rets[keys[j]][:half])
        recent[pair[0] + "_" + pair[1]] = round(r_recent, 3) if r_recent is not None else None
        if r_recent is not None and r_early is not None:
            shifts[pair[0] + "_" + pair[1]] = round(r_recent - r_early, 3)

    return {
        "ok": True,
        "labels": [a[1] for a in _CORR_ASSETS],
        "en": [a[2] for a in _CORR_ASSETS],
        "colors": [a[3] for a in _CORR_ASSETS],
        "keys": keys,
        "matrix": matrix,
        "recent": recent,
        "shifts": shifts,
        "n_weeks": len(rdates),
        "start": rdates[0],
        "end": rdates[-1],
        "updated": datetime.now().strftime("%Y-%m-%d"),
    }


def build_oil5y():
    """近 5 年 WTI / Brent / 金油比：按交易日对齐后转周频，三条曲线共用同一时间轴。
    WTI、黄金复用相关性缓存里的 akshare 日线；Brent 用 FRED 日线（CI 可用）。
    任一条序列缺失则返回 ok=False，由 main 回落到上一版快照。"""
    cache = _corr_cache_load()
    today = datetime.now().strftime("%Y-%m-%d")

    def _series_from_cache(sid):
        hit = cache.get(sid) or {}
        return {d: float(v) for d, v in (hit.get("pts") or []) if _isnum(v)}

    wti = _series_from_cache("CL")
    gold = _series_from_cache("GC")
    # Brent：优先用已缓存的 FRED 日线，缺失时联网取近 5 年
    brent = {}
    try:
        with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".cache", "cmd.json"),
                  encoding="utf-8") as fh:
            mcache = json.load(fh)
        hit = mcache.get("DCOILBRENTEU|fred") or {}
        brent = {d: float(v) for d, v in (hit.get("pts") or []) if _isnum(v)}
    except Exception:
        pass
    if len(brent) < 600:
        for d, v in fred_window("DCOILBRENTEU", 365 * 6):
            brent[d] = float(v)

    cutoff = (datetime.now() - timedelta(days=365 * 5 + 10)).strftime("%Y-%m-%d")
    common = (set(wti) & set(brent) & set(gold))
    dates = sorted(d for d in common if d >= cutoff)
    if len(dates) < 120:
        return {"ok": False, "reason": "5年对齐交易日不足(%d)" % len(dates)}

    # 每 5 个交易日取一个点（约周频），保证末尾也纳入
    idx = list(range(0, len(dates), 5))
    if idx[-1] != len(dates) - 1:
        idx.append(len(dates) - 1)
    wd = [dates[i] for i in idx]
    wti_s = [[d, round(wti[d], 2)] for d in wd]
    brent_s = [[d, round(brent[d], 2)] for d in wd]
    gold_s = [[d, round(gold[d], 2)] for d in wd]
    ratio_s = [[d, round(gold[d] / wti[d], 2)] for d in wd if wti[d] > 0]
    return {
        "ok": True,
        "n": len(wd),
        "start": wd[0],
        "end": wd[-1],
        "wti": wti_s,
        "brent": brent_s,
        "gold": gold_s,
        "goldoil": ratio_s,
        "updated": today,
    }


def _isnum(v):
    try:
        float(v); return True
    except (TypeError, ValueError):
        return False


def build_oil_fundamentals(ind, cni):
    """原油基本面三图（供给 / 库存平衡表 / 需求端）的近 5 年序列数据。
    设计原则：数据全部来自 committed 缓存 + FRED（CI 无法用 akshare 也能重建）：
      - 供给：美国原油产量 WCRFPUS2（非 OPEC / 页岩增量的可观测代表）—— EIA 缓存；
        OPEC+ 政策 / 剩余产能无稳定免费源，前端如实标注为观察口径。
      - 库存平衡表：EIA 商业原油库存水平 WCESTUS1 + SPR WCSSTUS1 —— EIA 缓存；
        周变化用水平值一阶差分重算。
      - 需求端：美国 WEI + 美国汽油零售价 GASREGW（FRED）+ 中国制造业 PMI（cn 缓存）。
    任一核心序列不足则返回 ok=False，由 main 回落到上一版快照。"""
    today = datetime.now().strftime("%Y-%m-%d")
    cutoff = (datetime.now() - timedelta(days=365 * 5 + 10)).strftime("%Y-%m-%d")
    _p, eia = _oil_eia_cache()

    def levels(key):
        pts = ((eia.get(key) or {}).get("pts") or [])
        return [[d, float(v)] for d, v in pts if _isnum(v) and d >= cutoff]

    # ---- 供给：美国原油产量（千桶/日）----
    prod = levels("usProd")
    # 联网刷新（成功则更新为最新，失败沿用 committed 缓存）
    try:
        fresh = [r for r in eia_level_series("WCRFPUS2", timeout=20) if r[0] >= cutoff]
        if len(fresh) > len(prod):
            prod = fresh
    except Exception:
        pass

    # ---- 库存平衡表：商业库存 + SPR（百万桶）----
    commercial = levels("commercial")
    spr = levels("spr")
    try:
        fresh_c = [r for r in eia_level_series("WCESTUS1", timeout=20) if r[0] >= cutoff]
        if len(fresh_c) > len(commercial):
            commercial = fresh_c
    except Exception:
        pass
    try:
        fresh_s = [r for r in eia_level_series("WCSSTUS1", timeout=20) if r[0] >= cutoff]
        if len(fresh_s) > len(spr):
            spr = fresh_s
    except Exception:
        pass
    # 商业库存周变化（万桶）= 水平值(千桶)差分 / 10
    wstk = []
    for i in range(1, len(commercial)):
        wstk.append([commercial[i][0], round((commercial[i][1] - commercial[i - 1][1]) / 10, 1)])

    # ---- 需求端：WEI / 汽油零售价（FRED，CI 可用）+ 中国 PMI ----
    wei = [[d, round(v, 3)] for d, v in fred_window("WEI", 365 * 5 + 10) if d >= cutoff]
    gas = [[d, round(v, 3)] for d, v in fred_window("GASREGW", 365 * 5 + 10) if d >= cutoff]
    cnpmi = []
    try:
        for d, v in (((cni.get("CN_PMI_MFG") or {}).get("pts") or [])):
            if d >= cutoff and _isnum(v):
                cnpmi.append([d, round(float(v), 1)])
    except Exception:
        pass
    # PMI 为空时回落到 committed cn.json（CI 中 AKShare 失败也能拿到 PMI）
    if len(cnpmi) < 40:
        try:
            with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".cache", "cn.json"),
                      encoding="utf-8") as _fh:
                _cn = json.load(_fh)
            for d, v in ((((_cn.get("ind") or {}).get("CN_PMI_MFG") or {}).get("pts") or [])):
                if d >= cutoff and _isnum(v):
                    cnpmi.append([d, round(float(v), 1)])
        except Exception:
            pass

    ok = (len(prod) >= 100 and len(commercial) >= 100 and len(spr) >= 100
          and len(wei) >= 100 and len(cnpmi) >= 40)
    if not ok:
        return {"ok": False, "reason": "基本面序列不足(p=%d,c=%d,s=%d,w=%d,pmi=%d)"
                % (len(prod), len(commercial), len(spr), len(wei), len(cnpmi))}

    def span(key):
        p = {"prod": prod, "commercial": commercial, "spr": spr, "wei": wei,
             "gas": gas, "wstk": wstk, "cnpmi": cnpmi}[key]
        return p[0][0], p[-1][0]

    start, end = span("commercial")
    return {
        "ok": True,
        "start": start,
        "end": end,
        "updated": today,
        "supply": {"prod": prod},                       # 美国原油产量（非OPEC代表）千桶/日
        "balance": {"commercial": commercial, "spr": spr, "wstk": wstk},  # 百万桶 / 万桶
        "demand": {"wei": wei, "gas": gas, "cnpmi": cnpmi},  # WEI 指数 / 美元每加仑 / PMI
    }


# ---------------------------------------------------------------------------
def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=os.path.join(os.path.dirname(__file__), "..", "data.json"))
    ap.add_argument("--reuse-bt", action="store_true",
                    help="每日更新时复用上一版回测(bt/pf), 回测仅在每周任务重算")
    args = ap.parse_args()

    t0 = time.time()
    _here = os.path.dirname(os.path.abspath(__file__))
    if _here not in sys.path:
        sys.path.insert(0, _here)
    # 上一版快照：任一模块或单序列抓取失败时无缝兜底
    prev = {}
    try:
        with open(os.path.abspath(args.out), encoding="utf-8") as fh:
            prev = json.load(fh) or {}
    except Exception:
        prev = {}

    ind = build_macro()
    for _k, _v in (prev.get("ind") or {}).items():
        if _k not in ind and _v:
            ind[_k] = _v
    quotes = build_quotes()
    dxy, cross, ecb_cny = build_fx()
    cny = build_cny() or ecb_cny
    # EIA 库存周变化：build_macro 联网失败时该序列会缺失，导致库存图空白。
    # 先从 committed 缓存的水平值重算，仍失败则沿用上一版快照，保证序列不消失。
    if not (ind.get("EIA_WSTK_CHG") or {}).get("pts"):
        _p, _ecache = _oil_eia_cache()
        _lv = [[d, float(v)] for d, v in ((_ecache.get("commercial") or {}).get("pts") or []) if _isnum(v)]
        if len(_lv) > 20:
            _chg = [[_lv[i][0], round((_lv[i][1] - _lv[i - 1][1]) / 10, 1)] for i in range(1, len(_lv))]
            if _chg:
                ind["EIA_WSTK_CHG"] = {
                    "id": "EIA_WSTK_CHG", "label": "EIA原油库存周变化", "en": "EIA Crude Stocks Chg",
                    "unit": "万桶", "dec": 1, "freq": "W", "group": "cmd",
                    "last": _chg[-1][1], "prev": _chg[-2][1], "chg": _chg[-1][1] - _chg[-2][1],
                    "date": _chg[-1][0], "pts": _chg,
                }
        _peia = (prev.get("ind") or {}).get("EIA_WSTK_CHG")
        if not (ind.get("EIA_WSTK_CHG") or {}).get("pts") and (_peia or {}).get("pts"):
            ind["EIA_WSTK_CHG"] = _peia
            print("[warn] EIA_WSTK_CHG empty -> fallback to previous snapshot", file=sys.stderr)
    # 日线序列：抓取失败时沿用上一次快照，避免动量类规则整体失效
    prev_hist = prev.get("hist") or {}
    hist = build_hist()
    for _k, _v in prev_hist.items():
        hist.setdefault(_k, _v)
    derived = build_derived(ind)

    # ---- 大类资产相关性（8 资产：金/油/美债/中债/美股/A股/美元/人民币，对齐周收益率） ----
    corr = {"ok": False}
    try:
        corr = build_corr()
        print("[ok] corr: %d weeks, %s ~ %s" % (corr.get("n_weeks", 0), corr.get("start", ""), corr.get("end", "")), file=sys.stderr)
    except Exception as e:
        print("[warn] corr block failed: %s" % str(e)[:150], file=sys.stderr)
    if not corr.get("ok") and (prev.get("corr") or {}).get("ok"):
        corr = prev["corr"]
        print("[warn] corr empty -> fallback to previous snapshot", file=sys.stderr)

    # ---- 原油近 5 年对齐序列（WTI / Brent / 金油比） ----
    oil5y = {"ok": False}
    try:
        oil5y = build_oil5y()
        print("[ok] oil5y: %d weeks, %s ~ %s" % (oil5y.get("n", 0), oil5y.get("start", ""), oil5y.get("end", "")), file=sys.stderr)
    except Exception as e:
        print("[warn] oil5y block failed: %s" % str(e)[:150], file=sys.stderr)
    if not oil5y.get("ok") and (prev.get("oil5y") or {}).get("ok"):
        oil5y = prev["oil5y"]
        print("[warn] oil5y empty -> fallback to previous snapshot", file=sys.stderr)

    # ---- China macro (AKShare) ----
    cn = {"ind": {}, "derived": {}}
    try:
        import fetch_cn
        cn = fetch_cn.main()
    except Exception as e:
        print("[warn] china block failed: %s" % str(e)[:120], file=sys.stderr)
    # AKShare 在 CI 环境经常整体失败：空结果时回退到上一版 data.json 的 cn，
    # 避免用空数据把中国页全部冲掉（页面显示一片「—」）。
    if not (cn.get("ind") or {}):
        _prev = {}
        try:
            with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "data.json"), encoding="utf-8") as _f:
                _prev = json.load(_f).get("cn") or {}
        except Exception:
            pass
        if (_prev.get("ind") or {}):
            cn = _prev
            print("[warn] china block empty: falling back to previous cn data", file=sys.stderr)

    # ---- 原油基本面三图（供给 / 库存平衡表 / 需求端，近 5 年） ----
    oilFund = {"ok": False}
    try:
        oilFund = build_oil_fundamentals(ind, cn.get("ind") or {})
        if oilFund.get("ok"):
            print("[ok] oilFund: %s ~ %s (p=%d,c=%d,s=%d,w=%d,pmi=%d)" % (
                oilFund.get("start", ""), oilFund.get("end", ""),
                len(oilFund["supply"]["prod"]), len(oilFund["balance"]["commercial"]),
                len(oilFund["balance"]["spr"]), len(oilFund["demand"]["wei"]),
                len(oilFund["demand"]["cnpmi"])), file=sys.stderr)
        else:
            print("[warn] oilFund: %s" % oilFund.get("reason", ""), file=sys.stderr)
    except Exception as e:
        print("[warn] oilFund block failed: %s" % str(e)[:150], file=sys.stderr)
    if not oilFund.get("ok") and (prev.get("oilFund") or {}).get("ok"):
        oilFund = prev["oilFund"]
        print("[warn] oilFund empty -> fallback to previous snapshot", file=sys.stderr)

    # ---- FX & commodity universe + backtests ----
    mk = {"fx": [], "cmd": [], "bt": {}, "pf": {}}
    try:
        import fetch_markets
        mk = fetch_markets.build(with_bt=not args.reuse_bt)
    except Exception as e:
        print("[warn] markets block failed: %s" % str(e)[:120], file=sys.stderr)
    # 每日模式: 回测(bt/pf)沿用上一版快照, 不做重算 (回测统一由每周任务更新)
    if args.reuse_bt:
        mk["bt"] = prev.get("bt") or {}
        mk["pf"] = prev.get("pf") or {}
    # 空结果回落上一版：汇率/商品是 #fx 页的全部内容，缺失会导致整页空白
    if not (mk.get("fx") or mk.get("cmd")):
        _pfx, _pcmd = prev.get("fx") or [], prev.get("cmd") or []
        if _pfx or _pcmd:
            mk = {"fx": _pfx, "cmd": _pcmd,
                  "bt": prev.get("bt") or {}, "pf": prev.get("pf") or {}}
            print("[warn] markets empty -> fallback to previous snapshot (fx=%d cmd=%d)"
                  % (len(_pfx), len(_pcmd)), file=sys.stderr)

    # ---- 债券页（传入完整 cn 字典含 derived，修复 CN_M1M2_PP / ACM Term Premium / TIC / MOVE） ----
    bond = {"us": {}, "cn": {}, "auctions": [], "tic": {}, "bt": {}}
    try:
        import fetch_bonds
        bond = fetch_bonds.main(ind=ind, cn=cn)
        print("[ok] bonds: us=%d cn=%d auctions=%d bt=%d (%.0fs)" % (
            len(bond["us"]), len(bond["cn"]), len(bond["auctions"]), len(bond["bt"]),
            bond.get("build_seconds") or 0), file=sys.stderr)
    except Exception as e:
        print("[warn] bond block failed: %s" % str(e)[:150], file=sys.stderr)
    _pb = prev.get("bond") or {}
    if not (bond.get("us") or bond.get("cn")):
        if _pb.get("us") or _pb.get("cn"):
            bond = _pb
            print("[warn] bond empty -> fallback to previous snapshot", file=sys.stderr)
    else:
        if not bond.get("auctions") and _pb.get("auctions"):
            bond["auctions"] = _pb["auctions"]
        if not (bond.get("tic") or {}).get("months") and (_pb.get("tic") or {}).get("months"):
            bond["tic"] = _pb["tic"]
        for _side in ("us", "cn"):
            for _bk, _bv in (_pb.get(_side) or {}).items():
                if _bk not in (bond.get(_side) or {}) and _bv:
                    bond.setdefault(_side, {})[_bk] = _bv
        for _btk, _btv in (_pb.get("bt") or {}).items():
            if _btk not in (bond.get("bt") or {}) and _btv:
                bond.setdefault("bt", {})[_btk] = _btv

    # ---- 股票页（传入 prev_stock 兜底 PE/ERP/两融/CAPE 及单键回落） ----
    stock = {"us": {}, "cn": {}, "bt": {}, "sectors": None,
             "updated": "", "build_seconds": 0}
    _ps = prev.get("stock") or {}
    try:
        import fetch_stocks
        stock = fetch_stocks.main(ind=ind, cn=cn, quotes=quotes, prev_stock=_ps)
        print("[ok] stocks: us=%d cn=%d bt=%d sectors=%s (%.0fs)" % (
            len(stock["us"]), len(stock["cn"]), len(stock["bt"]),
            "yes" if stock.get("sectors") else "no",
            stock.get("build_seconds") or 0), file=sys.stderr)
    except Exception as e:
        print("[warn] stock block failed: %s" % str(e)[:150], file=sys.stderr)
    if not stock.get("sectors") and _ps.get("sectors"):
        stock["sectors"] = _ps["sectors"]
        print("[warn] sectors empty -> fallback to previous snapshot", file=sys.stderr)
    if not (stock.get("us") or stock.get("cn")):
        if _ps.get("us") or _ps.get("cn"):
            _keep_sc = stock.get("sectors") or _ps.get("sectors")
            stock = dict(_ps)
            stock["sectors"] = _keep_sc
            print("[warn] stock empty -> fallback to previous snapshot", file=sys.stderr)
    else:
        for _side in ("us", "cn"):
            for _sk, _sv in (_ps.get(_side) or {}).items():
                if _sk not in (stock.get(_side) or {}) and _sv:
                    stock.setdefault(_side, {})[_sk] = _sv
        for _btk, _btv in (_ps.get("bt") or {}).items():
            if _btk not in (stock.get("bt") or {}) and _btv:
                stock.setdefault("bt", {})[_btk] = _btv

    # ---- 把 3-2-1 裂解价差注入 oilFund（缺失时回落上一版） ----
    _crack = mk.get("crack321") or ((prev.get("oilFund") or {}).get("crack321"))
    if _crack:
        if not isinstance(oilFund, dict):
            oilFund = {}
        oilFund["crack321"] = _crack

    # ---- 12 个月中美宏观象限历史轨迹（缺失时回落上一版） ----
    quad_trail = build_quad_trail(ind, derived, cn)
    if not (quad_trail.get("us") and quad_trail.get("cn")) and prev.get("quad_trail"):
        quad_trail = prev["quad_trail"]

    # ---- 未来一个月中美宏观日历 ----
    calendar = {"events": [], "n": 0, "window": {}, "updated": ""}
    try:
        import fetch_calendar
        calendar = fetch_calendar.main(ind=ind, cn=cn.get("ind") or {})
    except Exception as e:
        print("[warn] calendar block failed: %s" % str(e)[:120], file=sys.stderr)
    if not (calendar.get("events") or []):
        if (prev.get("calendar") or {}).get("events"):
            calendar = prev["calendar"]
            print("[warn] calendar empty -> fallback to previous snapshot", file=sys.stderr)

    now_utc = datetime.now(timezone.utc)
    payload = {
        "updated_utc": now_utc.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "updated_cn": now_utc.astimezone(CN_TZ).strftime("%Y-%m-%d %H:%M"),
        "build_seconds": round(time.time() - t0, 1),
        "ind": ind,
        "derived": derived,
        "quotes": quotes,
        "cny": cny,
        "dxy": dxy,
        "cross": cross,
        "hist": hist,
        "cn": cn,
        "calendar": calendar,
        "bond": bond,
        "stock": stock,
        "fx": mk["fx"],
        "cmd": mk["cmd"],
        "bt": mk["bt"],
        "pf": mk["pf"],
        "corr": corr,
        "oil5y": oil5y,
        "oilFund": oilFund,
        "quad_trail": quad_trail,
        "counts": {"series": len(ind) + len(cn.get("ind") or {}),
                   "quotes": len(quotes) + len(mk["fx"]) + len(mk["cmd"]),
                   "cal": len(calendar.get("events") or []),
                   "bond": len(bond.get("us") or {}) + len(bond.get("cn") or {}),
                   "stock": len(stock.get("us") or {}) + len(stock.get("cn") or {}),
                   "hist": len(hist), "bt": len(mk["bt"])},
        "sources": [
            "FRED (fred.stlouisfed.org) — 美国宏观全序列（含萨姆规则 / SLOOS 银行信贷 / 库销比 / 企业利润 / 财政赤字 / 信用卡拖欠 / ACM 期限溢价 THREEFYTP）",
            "Yahoo Finance — MOVE 债市波动率 / 3-2-1 裂解价差 (RB/HO/CL) / 美股广度 (RSP/SPY, IWM/SPY) / 费城半导体 (SOX) / 11 个 GICS 板块 ETF / 商品期货",
            "东方财富宏观数据中心 — 中国官方宏观（CPI / PPI / PMI / M1·M2 / 进出口 / 固投 / 一线二手房价 / 税收 / LPR / 中债曲线）",
            "腾讯行情 & K 线 (qt.gtimg.cn / web.ifzq.gtimg.cn) — 中美港股指、11 个中国 GICS 行业指数与商品实时行情",
            "EIA (eia.gov) — 周度商业原油库存 / SPR / 美国原油产量",
            "TreasuryDirect TA_WS & 财政部 TIC (slt_table5.txt) — 美债拍卖与外资持仓",
            "Frankfurter / ECB & CFETS — 汇率与合成美元指数",
            "Shiller (shillerdata.com) — 标普 CAPE 与股权风险溢价",
        ],
        "disclaimer": "数据为公开免费源自动抓取，可能存在延迟或缺失；仅供研究参考，不构成投资建议。",
    }

    out = os.path.abspath(args.out)
    os.makedirs(os.path.dirname(out), exist_ok=True)
    with open(out, "w", encoding="utf-8") as fh:
        json.dump(payload, fh, ensure_ascii=False, separators=(",", ":"))

    size = os.path.getsize(out) / 1024
    print(f"[ok] {out}  series={len(ind)} quotes={len(quotes)} size={size:.0f}KB "
          f"in {payload['build_seconds']}s", file=sys.stderr)
    missing = [s[0] for s in SERIES if s[0] not in ind]
    if missing:
        print("[warn] missing series: " + ", ".join(missing), file=sys.stderr)


if __name__ == "__main__":
    main()
