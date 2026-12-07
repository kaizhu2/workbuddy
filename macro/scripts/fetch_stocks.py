#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Stock page data builder — 中美股票（环境 / 建议 / 10 年回测）
============================================================
Sources (all free, no key):
  * FRED CSV        — SP500 (恰好 10 年日频) / NASDAQ100 / DJIA
  * shillerdata.com — Shiller ie_data.xls：CAPE、GS10（官方月度，更新至最近一月）
  * AKShare         — A股/港股指数全历史（stock_zh_index_daily / stock_hk_index_daily_sina）
                      全A 中位 PE-TTM（乐咕 stock_a_ttm_lyr）
                      沪深300 PE（乐咕 stock_index_pe_lg）
                      两融余额（stock_margin_account_info，全市场日频）
  * ind / cn 参数   — 复用 fetch_data.py / fetch_cn.py 已抓好的宏观序列（VIX、实际利率、中债 10Y 等）
  * quotes 参数     — 复用腾讯实时指数报价

Backtest: 10 年价格指数、多因子组合 = 动量 40% + 双均线 30% + 估值均值回复 30%，
含成本 5bp、10% 波动率目标、信号滞后一日；对照纯动量与买入持有。
"""
from __future__ import annotations

import math
import os
import subprocess
import sys
import time as _t
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime

import requests

# ---- 全局网络超时保护 ----
# AKShare 的部分接口（如 stock_margin_account_info）内部 requests 调用不带 timeout，
# 在 CI / 弱网环境会无限挂起，拖垮整个 stock 块（#stock 页随即显示"数据未就绪"）。
# 这里给所有 requests 注入默认超时，让失败快速返回，由各层 try/except 兜住并回落。
_orig_request = requests.Session.request


def _request_with_timeout(self, method, url, **kwargs):
    kwargs.setdefault("timeout", 18)
    return _orig_request(self, method, url, **kwargs)


requests.Session.request = _request_with_timeout

sys.path.insert(0, __file__.rsplit("/", 1)[0])
HERE = os.path.dirname(os.path.abspath(__file__))
CACHE = os.path.join(HERE, ".cache", "stocks_daily.json")
TEN_Y = 2520  # ~10 年交易日
UA = {"User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 "
                    "(KHTML, like Gecko) Chrome/122.0 Safari/537.36"}
FRED = "https://fred.stlouisfed.org/graph/fredgraph.csv"


def cache_get(key):
    try:
        import json
        with open(CACHE, encoding="utf-8") as fh:
            j = json.load(fh)
        if j.get("date") == datetime.now().strftime("%Y-%m-%d"):
            return j.get(key)
    except Exception:
        pass
    return None


def cache_put(key, val):
    try:
        import json
        os.makedirs(os.path.dirname(CACHE), exist_ok=True)
        try:
            with open(CACHE, encoding="utf-8") as fh:
                j = json.load(fh)
        except Exception:
            j = {}
        if j.get("date") != datetime.now().strftime("%Y-%m-%d"):
            j = {"date": datetime.now().strftime("%Y-%m-%d")}
        j[key] = val
        with open(CACHE, "w", encoding="utf-8") as fh:
            json.dump(j, fh)
    except Exception:
        pass


import backtest as B  # noqa: E402


# ---------------------------------------------------------------------------
def fred(sid, start="20100101"):
    url = FRED + "?id=" + sid + "&cosd=" + start
    for _ in range(3):
        try:
            r = subprocess.run(["curl", "-s", "--max-time", "45", url],
                               capture_output=True, text=True, timeout=60)
            txt = r.stdout or ""
            if "VALUE" not in txt[:200] and "," not in txt:
                _t.sleep(1.5)
                continue
            out = []
            for row in txt.strip().splitlines()[1:]:
                p = row.split(",")
                if len(p) >= 2 and p[1] not in (".", ""):
                    try:
                        out.append((p[0], float(p[1])))
                    except ValueError:
                        pass
            if out:
                return out
        except Exception:
            _t.sleep(1.5)
    return []


def trim(pts, n):
    return pts[-n:] if len(pts) > n else pts


def idx_obj(pts, unit, label, en, dec=2, keep=TEN_Y, scale=False):
    """指数序列对象：pts(降采样) / last / chg / chg20 + 各期收益 + 52周分位。"""
    pts = [p for p in pts if p[1] is not None and not (isinstance(p[1], float) and math.isnan(p[1]))]
    pts = trim(pts, keep)
    if not pts:
        return None
    px = [v for _, v in pts]
    last = px[-1]
    o = {"pts": B.weekly(pts, 260), "last": round(last, dec), "dec": dec, "unit": unit,
         "label": label, "en": en, "date": pts[-1][0],
         "chg": round(last - px[-2], dec) if len(px) > 1 else None}
    def ret(n):
        return round((last / px[-n - 1] - 1) * 100, 2) if len(px) > n and px[-n - 1] else None
    o["r5"] = ret(5); o["r20"] = ret(20); o["r60"] = ret(60)
    o["r120"] = ret(120); o["r250"] = ret(250)
    if len(px) > 200:
        hi = max(px[-252:]); lo = min(px[-252:])
        o["hi52"] = round(hi, dec); o["lo52"] = round(lo, dec)
        o["pos52"] = round((last - lo) / (hi - lo or 1) * 100, 0)
    # 距 200 日均线
    ma = B.sma(px, 200)
    o["ma200_gap"] = round((last / ma[-1] - 1) * 100, 2) if ma[-1] else None
    return o


def plain_obj(pts, unit, label, en, dec=2, keep=430):
    pts = [p for p in pts if p[1] is not None and not (isinstance(p[1], float) and math.isnan(p[1]))]
    pts = trim(pts, keep)
    if not pts:
        return None
    last = pts[-1][1]
    return {"pts": [[d, round(v, dec)] for d, v in pts], "last": round(last, dec), "dec": dec,
            "unit": unit, "label": label, "en": en, "date": pts[-1][0],
            "chg": round(last - pts[-2][1], dec) if len(pts) > 1 else None}


def to_daily_ref(dates, pts):
    """把 pts 前向填充到 dates（日期精确 / 就近向前）。"""
    pts = sorted(pts)
    out, i, cur = [], 0, None
    for d in dates:
        while i < len(pts) and pts[i][0] <= d:
            cur = pts[i][1]; i += 1
        out.append(cur)
    return out


# ---------------------------------------------------------------------------
# Shiller ie_data.xls
# ---------------------------------------------------------------------------
def fetch_shiller():
    ck = cache_get("shiller")
    if ck:
        return [(p[0], p[1]) for p in ck[0]], [(p[0], p[1]) for p in ck[1]], ck[2]
    url = ("https://img1.wsimg.com/blobby/go/e5e77e0b-59d1-44d9-ab25-4763ac982e53/"
           "downloads/249997aa-1eef-4237-93ec-2d319f7881ab/ie_data.xls")
    raw = os.path.join(HERE, ".cache", "ie_data.xls")
    try:
        os.makedirs(os.path.dirname(raw), exist_ok=True)
        r = requests.get(url, headers=UA, timeout=90)
        if r.status_code != 200 or len(r.content) < 500000:
            raise RuntimeError("download %s %dB" % (r.status_code, len(r.content)))
        with open(raw, "wb") as fh:
            fh.write(r.content)
        import pandas as pd
        df = pd.read_excel(raw, sheet_name="Data", header=7)
        cape, erp, asof = [], [], ""
        for _, row in df.iterrows():
            frac = row.get("Fraction")
            if not frac or frac != frac or frac < 2000:
                continue
            y, m = int(frac), round((frac - int(frac)) * 12) + 1
            if m > 12:
                m = 12
            d = "%04d-%02d" % (y, m)
            cape_v, gs = row.get("CAPE"), row.get("Rate GS10")
            if cape_v == cape_v and cape_v and gs == gs:
                cape.append((d, float(cape_v)))
                erp.append((d, 100.0 / float(cape_v) - float(gs)))
                asof = d
        if cape:
            cache_put("shiller", [cape, erp, asof])
        return cape, erp, asof
    except Exception as e:
        print("[warn] shiller:", str(e)[:100], file=sys.stderr)
        return [], [], ""


# ---------------------------------------------------------------------------
# AKShare: 指数全历史
# ---------------------------------------------------------------------------
def ak_index(sym, hk=False):
    import akshare as ak
    for _ in range(2):
        try:
            df = ak.stock_hk_index_daily_sina(symbol=sym) if hk else ak.stock_zh_index_daily(symbol=sym)
            pts = sorted((str(r["date"])[:10], float(r["close"])) for _, r in df.iterrows())
            if pts:
                return pts
        except Exception:
            _t.sleep(1.5)
    return []


def ak_pe():
    """(全A中位PE-TTM 月度, 沪深300 滚动PE)"""
    a300, amed = [], []
    try:
        import akshare as ak
        df = ak.stock_index_pe_lg(symbol="沪深300")
        a300 = sorted((str(r["日期"])[:10], float(r["滚动市盈率"]))
                      for _, r in df.iterrows() if r["滚动市盈率"] == r["滚动市盈率"])
    except Exception as e:
        print("[warn] pe300:", str(e)[:90], file=sys.stderr)
    try:
        import akshare as ak
        df = ak.stock_a_ttm_lyr()
        amed = sorted((str(r["date"])[:10], float(r["middlePETTM"]))
                      for _, r in df.iterrows() if r["middlePETTM"] == r["middlePETTM"])
    except Exception as e:
        print("[warn] pe_a:", str(e)[:90], file=sys.stderr)
    return amed, a300


def ak_margin():
    try:
        import akshare as ak
        df = ak.stock_margin_account_info()
        pts = sorted((str(r["日期"])[:10], float(r["融资余额"]))
                     for _, r in df.iterrows() if r["融资余额"] == r["融资余额"])
        return pts  # 亿元
    except Exception as e:
        print("[warn] margin:", str(e)[:90], file=sys.stderr)
        return []


# ---------------------------------------------------------------------------
# GICS sector：行业指数动量 + 宏观规则引擎
# ---------------------------------------------------------------------------
US_ETF = [  # (code, 中文, en, 新浪代码) — SPDR Select Sector，GICS 11 板块
    ("US_ENERGY", "能源", "Energy", "XLE"),
    ("US_MATERIALS", "材料", "Materials", "XLB"),
    ("US_INDUSTRIALS", "工业", "Industrials", "XLI"),
    ("US_CONSDISC", "可选消费", "Cons Disc.", "XLY"),
    ("US_CONSSTAP", "必需消费", "Cons Staples", "XLP"),
    ("US_HEALTH", "医疗保健", "Health Care", "XLV"),
    ("US_FINANCIALS", "金融", "Financials", "XLF"),
    ("US_IT", "信息技术", "Info Tech", "XLK"),
    ("US_COMM", "通信服务", "Comm Svcs", "XLC"),
    ("US_UTIL", "公用事业", "Utilities", "XLU"),
    ("US_RE", "房地产", "Real Estate", "XLRE"),
]
CN_SECTOR = [  # (code, 中文, en, 指数代码, 类型, 代理说明)
    ("CN_ENERGY", "能源", "Energy", "sh000986", "zh", "全指能源"),
    ("CN_MATERIALS", "材料", "Materials", "sh000987", "zh", "全指材料"),
    ("CN_INDUSTRIALS", "工业", "Industrials", "801730", "sw", "申万机械（代理）"),
    ("CN_CONSDISC", "可选消费", "Cons Disc.", "sh000989", "zh", "全指可选"),
    ("CN_CONSSTAP", "必需消费", "Cons Staples", "sh000932", "zh", "300消费（代理）"),
    ("CN_HEALTH", "医疗保健", "Health Care", "sh000991", "zh", "全指医药"),
    ("CN_FINANCIALS", "金融", "Financials", "sh000992", "zh", "全指金融"),
    ("CN_IT", "信息技术", "Info Tech", "sh000993", "zh", "全指信息"),
    ("CN_COMM", "通信服务", "Comm Svcs", "sz399311", "zh", "国证通信（代理）"),
    ("CN_UTIL", "公用事业", "Utilities", "801160", "sw", "申万公用"),
    ("CN_RE", "房地产", "Real Estate", "sz399393", "zh", "国证地产"),
]


def _mom(pts, n=252 * 3):
    """给收盘序列算 r20 / r60 / 距200日均线."""
    if not pts or len(pts) < 60:
        return None
    pts = pts[-max(n, 320):]
    cl = [v for _, v in pts]
    last = cl[-1]
    out = {"r20": round((last / cl[-21] - 1) * 100, 1) if len(cl) > 21 else None,
           "r60": round((last / cl[-61] - 1) * 100, 1) if len(cl) > 61 else None}
    if len(cl) > 200:
        ma200 = sum(cl[-200:]) / 200
        out["gap"] = round((last / ma200 - 1) * 100, 1)
    else:
        out["gap"] = None
    out["date"] = pts[-1][0]
    return out


def fetch_sector_mom():
    cached = cache_get("sector_mom")
    if cached:
        return cached
    import akshare as ak
    mom = {}
    # 美国 11 ETF（新浪美股日线，全历史）
    def get_us(sym):
        try:
            df = ak.stock_us_daily(symbol=sym)
            return sorted((str(r["date"])[:10], float(r["close"])) for _, r in df.iterrows()
                          if r["close"] == r["close"])[-756:]
        except Exception as e:
            print("[warn] etf", sym, str(e)[:70], file=sys.stderr)
            return []
    with ThreadPoolExecutor(max_workers=4) as ex:
        got = ex.map(get_us, [s[3] for s in US_ETF])
        for (code, nm, en, sym), pts in zip(US_ETF, got):
            m = _mom(pts)
            if m:
                m["proxy"] = sym
                mom[code] = m
    # 中国 11 行业指数
    def get_zh(sym):
        return ak_index(sym)
    def get_sw(code):
        try:
            df = ak.index_hist_sw(symbol=code, period="day")
            return sorted((str(r["日期"])[:10], float(r["收盘"])) for _, r in df.iterrows())[-756:]
        except Exception as e:
            print("[warn] sw", code, str(e)[:70], file=sys.stderr)
            return []
    zh_syms = [(c, n, e, s, t) for c, n, e, s, t, p in CN_SECTOR if t == "zh"]
    sw_codes = [(c, n, e, s, t) for c, n, e, s, t, p in CN_SECTOR if t == "sw"]
    with ThreadPoolExecutor(max_workers=5) as ex:
        got = list(ex.map(lambda x: (x[0], get_zh(x[3])), zh_syms)) + list(ex.map(lambda x: (x[0], get_sw(x[3])), sw_codes))
    for code, pts in got:
        m = _mom(pts)
        if m:
            meta = next(x for x in CN_SECTOR if x[0] == code)
            m["proxy"] = meta[5]
            mom[code] = m
    if mom:
        cache_put("sector_mom", mom)
    return mom


def _L(o, n=1):
    """序列末值（跳过缺失）。"""
    if isinstance(o, dict):
        o = o.get("pts") or []
    vals = [v for _, v in (o or []) if isinstance(v, (int, float))]
    return vals[-n] if len(vals) >= n else None


def _d20(o):
    """近 ~1 个月变化：周频序列取 4-5 行，月频取 3-4 行。"""
    a, b = _L(o), _L(o, 5)
    if a is None or b is None:
        return None
    return a - b


def _r3m(o):
    """价格类序列近 ~3 个月涨跌%（周频取 12 行，月频取 3 行）。"""
    p = [v for _, v in (o.get("pts") if isinstance(o, dict) else o or [])
         if isinstance(v, (int, float))]
    k = 3 if len(p) < 200 else 12
    if len(p) > k and p[-1 - k]:
        return (p[-1] / p[-1 - k] - 1) * 100
    return None


def build_sectors(ind, cnind, cnder, mg, sp500, ndx, csi300):
    """宏观规则引擎 → 中美各 11 个 GICS sector 的方向与逻辑."""
    mom = fetch_sector_mom()
    if not mom:
        return None

    # ---- 美国宏观读数（周频序列 → 近 1 月；月频 → 近 3 月） ----
    rr, drr = _L(ind.get("DFII10")), _d20(ind.get("DFII10"))
    y10, d10 = _L(ind.get("DGS10")), _d20(ind.get("DGS10"))
    cur2 = _L(ind.get("T10Y2Y"))
    cur2_20 = _d20(ind.get("T10Y2Y"))
    vix, dvix = _L(ind.get("VIXCLS")), _d20(ind.get("VIXCLS"))
    hy = (_L(ind.get("BAMLH0A0HYM2")) or 0) * 100
    hy_1m = (_L(ind.get("BAMLH0A0HYM2"), 5) or 0) * 100
    dhy = hy - hy_1m
    wti = _L(ind.get("DCOILWTICO"))
    wti60 = _r3m(ind.get("DCOILWTICO"))
    cu, cu60 = _L(ind.get("PCOPPUSDM")), _r3m(ind.get("PCOPPUSDM"))
    dxy, dxy20 = _L(ind.get("DTWEXBGS")), _r3m(ind.get("DTWEXBGS"))
    # 利率类差值：% → bp（阈值与文案均按 bp 口径）
    _c = lambda x: None if x is None else round(x * 100, 1)
    drr, d10, cur2_20, dvix = _c(drr), _c(d10), _c(cur2_20), _c(dvix)
    um, um3 = _L(ind.get("UMCSENT")), _L(ind.get("UMCSENT"), 4)
    unr, unr3 = _L(ind.get("UNRATE")), _L(ind.get("UNRATE"), 4)
    no, no3 = _L(ind.get("NEWORDER")), _L(ind.get("NEWORDER"), 4)
    wei = _L(ind.get("WEI"))
    cf = _L(ind.get("CFNAI"))
    mort, mort3 = _L(ind.get("MORTGAGE30US")), _L(ind.get("MORTGAGE30US"), 5)
    nfci, dnfc = _L(ind.get("NFCI")), _d20(ind.get("NFCI"))
    # 核心通胀（自算 yoy）
    def yoy(sid, k=12):
        p = [v for _, v in (ind.get(sid) or {}).get("pts")[-(k + 2):] if isinstance(v, (int, float))]
        if len(p) > k and p[0]:
            return (p[-1] / p[0] - 1) * 100
        return None
    pce_core = yoy("PCEPILFE")
    cpi_core = yoy("CPILFESL")
    ndx_rel = None
    if sp500 and ndx:
        a, b = dict(sp500[-30:]), dict(ndx[-30:])
        common = [d for d in b if d in a]
        if len(common) > 21:
            ndx_rel = (b[common[-1]] / a[common[-1]]) / (b[common[0]] / a[common[0]]) * 100 - 100

    def bp(x, dec=None):
        if x is None:
            return "—"
        if dec is None:
            dec = 0 if abs(x) >= 10 else 1
        return ("+" if x >= 0 else "") + (("%." + str(dec) + "f") % x)

    us_rows = []
    def U(code, name, en, score, drivers):
        m = mom.get(code) or {}
        us_rows.append({"code": code, "name": name, "en": en,
                        "dir": "利多" if score >= 1 else ("利空" if score <= -1 else "中性"),
                        "score": score, "drivers": drivers,
                        "r20": m.get("r20"), "r60": m.get("r60"),
                        "gap": m.get("gap"), "proxy": m.get("proxy", en)})

    U("US_ENERGY", "能源", "Energy",
      (1 if (wti60 or 0) > 5 else (-1 if (wti60 or 0) < -5 else 0)) - (1 if (dxy20 or 0) > 1.2 else 0),
      ["WTI " + (("%.0f" % wti) if wti is not None else "—") + "$，近 3 月 " + (bp(wti60, 1)) + "%" +
       ("，油价上行 → 上游盈利与资本开支扩张" if (wti60 or 0) > 5 else
        ("，油价下行 → 能源盈利承压" if (wti60 or 0) < -5 else "，油价区间震荡")),
       "美元近 1 月 " + bp(dxy20, 1) + "%" + ("，强美元压商品价格" if (dxy20 or 0) > 1.2 else "，美元计价压力有限")])
    U("US_MATERIALS", "材料", "Materials",
      (1 if (cu60 or 0) > 4 else (-1 if (cu60 or 0) < -4 else 0)) - (1 if (dxy20 or 0) > 1.2 else 0),
      ["LME 铜 " + (("%.0f" % cu) if cu is not None else "—") + "$/吨，近 3 月 " + bp(cu60, 1) + "%" +
       ("，全球制造业需求改善 → 有色/建材受益" if (cu60 or 0) > 4 else
        ("，铜价走弱 → 工业金属承压" if (cu60 or 0) < -4 else "，金属价格中性")),
       "美元近 1 月 " + bp(dxy20, 1) + "%；核心通胀 " + (bp(pce_core, 1) if pce_core is not None else "—") + "%" +
       ("，输入性通胀利于提价" if (pce_core or 0) > 3 else "")])
    ind_score = (1 if ((wei or 0) > 0.2 or (cf or 0) > 0) and (no3 is None or no3 >= no) else
                 (-1 if (wei or 0) < -0.2 or (cf or 0) < -0.2 else 0))
    U("US_INDUSTRIALS", "工业", "Industrials", ind_score,
      ["WEI " + (bp(wei, 2) if wei is not None else "—") + " / CFNAI " + (bp(cf, 2) if cf is not None else "—") +
       ("，高频景气在扩张" if ind_score > 0 else ("，高频景气收缩" if ind_score < 0 else "，景气中性")),
       "资本品新订单 3 个月 " + ("续增，资本开支周期向上" if no3 is not None and no >= no3 else "走弱，设备投资放缓")])
    cd_score = (1 if (um3 is None or um >= um3) and (unr3 is None or unr - unr3 <= 0.1) else
                (-1 if (um and um3 and um < um3) or (unr3 and unr - unr3 >= 0.2) else 0))
    U("US_CONSDISC", "可选消费", "Cons Disc.", cd_score,
      ["密歇根信心 " + (("%.1f" % um) if um is not None else "—") + "（3 个月 " + ("回升" if um3 and um >= um3 else "回落") + "）",
       "失业率 " + (bp(unr, 1) if unr is not None else "—") + "%" + ("，就业稳定 → 消费购买力有支撑" if cd_score > 0 else "，就业/信心边际走弱 → 大件消费延后")])
    def_stap = (1 if ((vix or 0) > 18 or (dhy or 0) > 5) else 0) - (1 if (pce_core or 0) > 3.2 else 0)
    U("US_CONSSTAP", "必需消费", "Cons Staples", def_stap,
      ["VIX " + (("%.1f" % vix) if vix is not None else "—") + " / HY 利差近 1 月 " + bp(dhy) + "bp" +
       ("，避险情绪升温 → 防御板块相对占优" if def_stap > 0 else "，风险偏好平稳 → 防御属性溢价有限"),
       "核心通胀 " + (bp(pce_core, 1) if pce_core is not None else "—") + "%" + ("，偏高 → 成本挤压毛利率" if (pce_core or 0) > 3.2 else "，成本端压力可控")])
    hc_score = (1 if ((vix or 0) > 18 or (dhy or 0) > 5) else 0) - (1 if (d10 or 0) > 15 else 0)
    U("US_HEALTH", "医疗保健", "Health Care", hc_score,
      ["避险信号同上（VIX/HY）" + ("，防御资金回流医疗" if (vix or 0) > 18 or (dhy or 0) > 5 else "，市场风险偏好下防御吸引力一般"),
       "10Y 利率近 1 月 " + bp(d10) + "bp" + ("，利率上行压估值（长久期现金流）" if (d10 or 0) > 15 else "，利率端约束不大")])
    fin_score = (1 if (cur2_20 or 0) > 8 and (dhy or 0) <= 0 else (-1 if (dhy or 0) > 10 or (cur2_20 or 0) < -8 else 0))
    U("US_FINANCIALS", "金融", "Financials", fin_score,
      ["10Y−2Y " + (bp(cur2, 2) if cur2 is not None else "—") + "%，近 1 月 " + bp(cur2_20) + "bp" +
       ("，曲线走陡 → 银行净息差改善" if fin_score > 0 else ("，曲线趋平 → 息差承压" if (cur2_20 or 0) < -8 else "，曲线形态中性")),
       "HY 利差 " + ("%.0f" % hy) + "bp，近 1 月 " + bp(dhy) + "bp" + ("，信用走弱 → 贷款质量与投行收入承压" if (dhy or 0) > 10 else "，信用环境平稳"),
       "NFCI " + (bp(nfci, 2) if nfci is not None else "—") + "，金融条件" + ("偏紧" if (nfci or 0) > 0 else "宽松")])
    it_score = (-1 if (drr or 0) > 8 else (1 if (drr or 0) < -5 and (ndx_rel or 0) > -1 else
               (-1 if (ndx_rel or 0) < -3 else 0)))
    U("US_IT", "信息技术", "Info Tech", it_score,
      ["10Y 实际利率 " + (bp(rr, 2) if rr is not None else "—") + "%，近 1 月 " + bp(drr) + "bp" +
       ("，上行抬长久期成长股折现率" if (drr or 0) > 8 else ("，回落缓折现率压力" if (drr or 0) < -5 else "，折现率端中性")),
       "纳指/标普 20 日相对 " + bp(ndx_rel, 1) + "%" + ("，成长动能占优" if (ndx_rel or 0) > 0 else "，成长相对走弱")])
    cs_score = (1 if (drr or 0) < -5 and (ndx_rel or 0) > -1 else (-1 if (drr or 0) > 8 else 0))
    U("US_COMM", "通信服务", "Comm Svcs", cs_score,
      ["利率敏感度介于成长与防御之间：实际利率近 1 月 " + bp(drr) + "bp",
       "广告周期跟踪消费信心：密歇根 " + (("%.0f" % um) if um is not None else "—") + ("，广告预算温和" if um3 and um >= um3 else "，广告承压")])
    ut_score = (-1 if (d10 or 0) > 15 else (1 if ((vix or 0) > 18 or (dhy or 0) > 5) else 0))
    U("US_UTIL", "公用事业", "Utilities", ut_score,
      ["10Y " + (bp(y10, 2) if y10 is not None else "—") + "%，近 1 月 " + bp(d10) + "bp" +
       ("，债券替代属性受利率上行压制" if (d10 or 0) > 15 else "，利率端压力尚可控"),
       "避险属性：VIX " + (("%.1f" % vix) if vix is not None else "—") + ("，风险偏好弱时高股息占优" if (vix or 0) > 18 else "")])
    re_score = (-1 if (d10 or 0) > 15 or (mort3 and mort > mort3) else (1 if (d10 or 0) < -10 else 0))
    U("US_RE", "房地产", "Real Estate", re_score,
      ["30 年房贷利率 " + (bp(mort, 2) if mort is not None else "—") + "%" +
       ("，高位 → REITs 融资成本与估值双重压制" if re_score < 0 else "，利率端压力缓解"),
       "10Y 近 1 月 " + bp(d10) + "bp；实际利率 " + (bp(rr, 2) if rr is not None else "—") + "%"])

    # ---- 中国宏观读数 ----
    ppi = _L(cnind.get("CN_PPI_YOY"))
    ppi3 = _L(cnind.get("CN_PPI_YOY"), 4)
    cpi = _L(cnind.get("CN_CPI_YOY"))
    pmi, pmi3 = _L(cnind.get("CN_PMI_MFG")), _L(cnind.get("CN_PMI_MFG"), 4)
    m1m2 = _L(cnder.get("CN_M1M2_PP"))
    m1m2_20 = _L(cnder.get("CN_M1M2_PP"), 2)
    srf = cnind.get("CN_SRF_12M") or {}
    sp_pts = [v for _, v in (srf.get("pts") or []) if isinstance(v, (int, float))]
    srf3m = (sp_pts[-1] - sp_pts[-4]) if len(sp_pts) >= 4 else None
    retail, retail3 = _L(cnind.get("CN_RETAIL_YOY")), _L(cnind.get("CN_RETAIL_YOY"), 4)
    lpr1, lpr3 = _L(cnind.get("CN_LPR1Y")), _L(cnind.get("CN_LPR1Y"), 4)
    cgb10 = _L(cnind.get("CN_CGB10"))
    cgb10_20 = _c(_d20(cnind.get("CN_CGB10")))
    cgb30, cgb30_20 = _L(cnind.get("CN_CGB30")), _c(_d20(cnind.get("CN_CGB30")))
    mg20 = (mg[-1][1] - mg[-21][1]) if mg and len(mg) > 21 else None

    def C(code, name, en, score, drivers):
        m = mom.get(code) or {}
        cn_rows.append({"code": code, "name": name, "en": en,
                        "dir": "利多" if score >= 1 else ("利空" if score <= -1 else "中性"),
                        "score": score, "drivers": drivers,
                        "r20": m.get("r20"), "r60": m.get("r60"),
                        "gap": m.get("gap"), "proxy": m.get("proxy", en)})

    cn_rows = []
    upcycle = (srf3m or 0) > 0
    C("CN_ENERGY", "能源", "Energy",
      (1 if (ppi3 is not None and ppi > ppi3 and (wti60 or 0) > 0) else (-1 if (ppi or 0) < -2 and (wti60 or 0) < 0 else 0)),
      ["PPI " + (bp(ppi, 1) if ppi is not None else "—") + "%（3 个月 " + ("回升" if ppi3 is not None and ppi > ppi3 else "走弱") + "）" +
       ("，工业品价格改善 → 油气煤盈利弹性" if ppi3 is not None and ppi > ppi3 else "，工业品通缩 → 能源盈利承压"),
       "WTI 60 日 " + bp(wti60, 1) + "%；美元 " + bp(dxy20, 1) + "%"])
    mat_score = (1 if (ppi3 is not None and ppi > ppi3) and upcycle else (-1 if (ppi or 0) < -2 and not upcycle else 0))
    C("CN_MATERIALS", "材料", "Materials", mat_score,
      ["PPI " + (bp(ppi, 1) if ppi is not None else "—") + "%，3 个月 " + ("回升" if ppi3 is not None and ppi > ppi3 else "走弱") +
       ("，中游材料提价周期开启" if ppi3 is not None and ppi > ppi3 else "，价格通缩压制毛利率"),
       "社融 3M 脉冲 " + (bp(srf3m, 2) if srf3m is not None else "—") + " 万亿" + ("，实体融资扩张 → 建材/化工需求支撑" if upcycle else "，需求端收缩"),
       "LME 铜 60 日 " + bp(cu60, 1) + "%（全球定价锚）"])
    C("CN_INDUSTRIALS", "工业", "Industrials",
      (1 if (pmi or 0) >= 50 or (pmi3 is not None and pmi > pmi3) and upcycle else (-1 if (pmi or 0) < 49.5 and not upcycle else 0)),
      ["制造业 PMI " + (("%.1f" % pmi) if pmi is not None else "—") + "（3 个月 " + ("回升" if pmi3 is not None and pmi > pmi3 else "走弱") + "）" +
       ("，景气在荣枯线上方或改善" if (pmi or 0) >= 50 or (pmi3 is not None and pmi > pmi3) else "，景气偏弱"),
       "M1−M2 " + (bp(m1m2, 1) if m1m2 is not None else "—") + "pp，企业活期资金" + ("活化，盈利领先指标向好" if (m1m2 or 0) > 0 else "沉睡，盈利拐点未至"),
       "社融脉冲 " + (bp(srf3m, 2) if srf3m is not None else "—") + " 万亿"])
    C("CN_CONSDISC", "可选消费", "Cons Disc.",
      (1 if (retail3 is not None and retail > retail3) and (m1m2_20 is None or m1m2 >= m1m2_20) else (-1 if (retail3 is not None and retail < retail3) else 0)),
      ["社零 " + (bp(retail, 1) if retail is not None else "—") + "%（3 个月 " + ("回升" if retail3 is not None and retail > retail3 else "走弱") + "）" +
       ("，消费动能改善 → 汽车、家电、零售弹性" if retail3 is not None and retail > retail3 else "，消费动能偏弱 → 大件消费延后"),
       "M1−M2 " + (bp(m1m2, 1) if m1m2 is not None else "—") + "pp，居民/企业购买力" + ("在改善，是下一阶段的支撑项" if (m1m2 or 0) > 0 else "承压")])
    C("CN_CONSSTAP", "必需消费", "Cons Staples",
      (1 if ((m1m2 or 0) < 0 or (srf3m or 0) < 0) else 0) - (1 if (cpi or 0) > 2.5 else 0),
      ["避险与情绪：社融 3M 脉冲 " + (bp(srf3m, 2) if srf3m is not None else "—") + " 万亿" +
       ("，信用扩张停滞 → 资金转向防御" if (srf3m or 0) < 0 else "，信用扩张中，进攻风格占优时必选跑输"),
       "CPI " + (bp(cpi, 1) if cpi is not None else "—") + "%" + ("，通胀高企挤压终端毛利" if (cpi or 0) > 2.5 else "，成本压力温和，提价空间一般")])
    C("CN_HEALTH", "医疗保健", "Health Care",
      (1 if ((m1m2 or 0) < 0 or (vix or 0) > 20) else 0),
      ["防御属性：风险偏好" + ("弱（两融收缩/海外波动 VIX " + ("%.1f" % vix) + "）→ 医疗配置价值上升" if (vix or 0) > 20 or (mg20 or 0) < 0 else "平稳，防御吸引力一般"),
       "政策面：集采常态化压制成口服价，创新药出海是结构性亮点（定性，不在量化阈值内）"])
    C("CN_FINANCIALS", "金融", "Financials",
      (1 if upcycle else (-1 if (srf3m or 0) < -0.5 else 0)) - (1 if (lpr3 is not None and lpr1 < lpr3) else 0),
      ["社融 3M 脉冲 " + (bp(srf3m, 2) if srf3m is not None else "—") + " 万亿" + ("，信贷扩张 → 银行资产质量与券商 beta 共振" if upcycle else "，信贷收缩 → 规模增速与资产质量承压"),
       "LPR 1Y " + (bp(lpr1, 2) if lpr1 is not None else "—") + "%" + ("，近期下调 → 银行净息差再承压" if lpr3 and lpr1 < lpr3 else "，息差压力边际缓和"),
       "两融 20 日 " + (bp(mg20, 0) if mg20 is not None else "—") + " 亿，券商弹性跟踪"])
    itc_score = (1 if (m1m2 or 0) > 0 and (mg20 or 0) > 0 else (-1 if (m1m2 or 0) < 0 and (mg20 or 0) < 0 else 0))
    C("CN_IT", "信息技术", "Info Tech", itc_score,
      ["M1−M2 " + (bp(m1m2, 1) if m1m2 is not None else "—") + "pp" + ("，资金活化 → 风险偏好与成长风格占优" if (m1m2 or 0) > 0 else "，资金沉睡 → 高估值成长承压"),
       "两融 20 日 " + (bp(mg20, 0) if mg20 is not None else "—") + " 亿" + ("，杠杆资金进场助推科技" if (mg20 or 0) > 0 else "，杠杆收缩"),
       "映射：纳指/标普 20 日相对 " + bp(ndx_rel, 1) + "%，全球科技景气联动"])
    C("CN_COMM", "通信服务", "Comm Svcs",
      (1 if (cgb10_20 or 0) < -5 else 0) + (1 if (ndx_rel or 0) > 1 else 0),
      ["中债 10Y " + (bp(cgb10, 2) if cgb10 is not None else "—") + "%，20 日 " + bp(cgb10_20) + "bp" +
       ("，低利率 → 运营商/高股息板块股息率吸引力上升" if (cgb10_20 or 0) < -5 else "，股息溢价空间中性"),
       "AI/算力叙事跟踪全球科技：纳指相对 " + bp(ndx_rel, 1) + "%"])
    C("CN_UTIL", "公用事业", "Utilities",
      (1 if (cgb10_20 or 0) < -5 else 0) + (1 if (mg20 or 0) < 0 else 0),
      ["中债 10Y 20 日 " + bp(cgb10_20) + "bp" + ("，利率下行 → 类债高股息资产重估" if (cgb10_20 or 0) < -5 else "，股息相对债券性价比中性"),
       "防御属性：两融 " + (bp(mg20, 0) if mg20 is not None else "—") + " 亿" + ("，避险资金偏好波动低的电力/水务" if (mg20 or 0) < 0 else "")])
    re_score = (1 if (lpr3 is not None and lpr1 < lpr3) or (cgb30_20 or 0) < -5 else 0) - (1 if not upcycle else 0)
    C("CN_RE", "房地产", "Real Estate", re_score,
      ["政策利率：LPR 1Y " + (bp(lpr1, 2) if lpr1 is not None else "—") + "%" + ("，近期下调 → 按揭成本与政策预期改善" if lpr3 and lpr1 < lpr3 else "，政策端按兵不动"),
       "30 年国债 20 日 " + bp(cgb30_20) + "bp" + ("，长端利率下行压贴现率" if (cgb30_20 or 0) < -5 else "，长端利率中性"),
       "基本面：社融脉冲 " + (bp(srf3m, 2) if srf3m is not None else "—") + " 万亿" + ("，居民长贷回升才有基本面拐点" if upcycle else "，居民信用扩张未启动，销售仍靠政策托底")])

    return {"us": us_rows, "cn": cn_rows, "updated": datetime.now().strftime("%Y-%m-%d %H:%M")}


# ---------------------------------------------------------------------------
# 回测
# ---------------------------------------------------------------------------
def run_bt(px, dates, name, desc, cost_bp=5.0):
    pxv = [p[1] for p in px]
    mom, ma, val = B.sig_tsmom(pxv), B.sig_ma(pxv), B.sig_value(pxv)
    pos = [m * 0.4 + a * 0.3 + v * 0.3 for m, a, v in zip(mom, ma, val)]
    pnl, levs, turns = B.backtest(pxv, pos, vol_target=0.10, cost_bp=cost_bp)
    st = B.stats(pnl, levs, turns)
    per = {}
    for k, sig in (("tsmom", mom), ("ma", ma), ("value", val), ("donchian", B.sig_donchian(pxv))):
        s2, l2, t2 = B.backtest(pxv, sig, vol_target=0.10, cost_bp=cost_bp)
        st2 = B.stats(s2, l2, t2)
        if st2:
            per[k] = st2
    eq, v = [], 1.0
    for i, r in enumerate(pnl):
        v *= 1 + r
        if i % 21 == 0:
            eq.append([dates[i], round(v, 4)])
    if not eq or eq[-1][0] != dates[-1]:
        eq.append([dates[-1], round(v, 4)])
    pm, pl, pt = B.backtest(pxv, B.sig_tsmom(pxv), vol_target=0.10, cost_bp=cost_bp)
    bh = B.stats([0.0] + [pxv[i] / pxv[i - 1] - 1 for i in range(1, len(pxv))])
    return {"name": name, "desc": desc, "stats": st,
            "mom": B.stats(pm, pl, pt), "bh": bh, "per": per,
            "equity": eq, "pos": round(pos[-1], 2),
            "start": dates[0], "end": dates[-1]}


# ---------------------------------------------------------------------------
def main(ind=None, cn=None, quotes=None):
    ind = ind or {}
    cnind = (cn.get("ind") or cn) if isinstance(cn, dict) else {}
    cnder = (cn.get("derived") or {}) if isinstance(cn, dict) else {}
    t0 = datetime.now()

    # ---------------- US 指数 ----------------
    cached = cache_get("idx_us")
    djia = []
    if cached:
        sp500 = [(p[0], p[1]) for p in cached[0]]
        ndx = [(p[0], p[1]) for p in cached[1]]
        if len(cached) > 2 and cached[2]:
            djia = [(p[0], p[1]) for p in cached[2]]
    else:
        with ThreadPoolExecutor(max_workers=3) as ex:
            sp500, ndx, djia = ex.map(fred, ["SP500", "NASDAQ100", "DJIA"])
        if sp500 and ndx:
            cache_put("idx_us", [sp500, ndx, djia])
    us = {}
    if sp500:
        us["US_SP500"] = idx_obj(sp500, "点", "标普 500", "S&P 500")
        us["US_SP500"]["pts10"] = B.weekly(sp500, 260)
    if ndx:
        us["US_NDX"] = idx_obj(ndx, "点", "纳斯达克 100", "Nasdaq 100")
    if djia:
        us["US_DJIA"] = idx_obj(djia, "点", "道琼斯", "Dow Jones")
    # 成长/宽基相对强弱 NDX/SPX
    if sp500 and ndx:
        a, b = dict(sp500), dict(ndx)
        rel = [(d, round(b[d] / a[d], 3)) for d in b if d in a]
        us["US_NDXSPX"] = plain_obj(rel, "比值", "纳指100 / 标普500", "NDX/SPX", dec=3, keep=TEN_Y)
    # Shiller CAPE / 盈利收益率 − GS10
    cape, erp, asof = fetch_shiller()
    if cape:
        us["US_CAPE"] = plain_obj(cape, "倍", "Shiller CAPE", "Shiller CAPE", dec=1)
        us["US_CAPE"]["asof"] = asof
    if erp:
        us["US_ERP"] = plain_obj(erp, "%", "CAPE 盈利收益率 − 10Y 国债", "CAPE EY − GS10", dec=2)
        # 10 年分位（近 120 月）
        vals = [v for _, v in erp]
        win = vals[-120:]
        if win:
            cur = vals[-1]
            us["US_ERP"]["q10"] = round(sum(1 for v in win if v < cur) / len(win) * 100, 0)
    # 复用宏观
    for sid in ("VIXCLS", "DFII10", "T10YIE", "DGS10", "BAMLH0A0HYM2"):
        o = ind.get(sid)
        if o:
            us[sid] = o

    # ---------------- CN 指数 ----------------
    cached_cn = cache_get("idx_cn")
    if cached_cn:
        idx = {k: [(p[0], p[1]) for p in v] for k, v in cached_cn.items()}
    else:
        syms = [("CN_CSI300", "sh000300", False), ("CN_CSI500", "sh000905", False),
                ("CN_CHINEXT", "sz399006", False), ("CN_SSE", "sh000001", False),
                ("CN_HSI", "HSI", True)]
        idx = {}
        with ThreadPoolExecutor(max_workers=5) as ex:
            got = ex.map(lambda s: (s[0], ak_index(s[1], s[2])), syms)
            for k, pts in got:
                if pts:
                    idx[k] = pts
        if idx:
            cache_put("idx_cn", idx)
    cns = {}
    META = {"CN_CSI300": ("沪深 300", "CSI 300"), "CN_CSI500": ("中证 500", "CSI 500"),
            "CN_CHINEXT": ("创业板指", "ChiNext"), "CN_SSE": ("上证指数", "SSE Composite"),
            "CN_HSI": ("恒生指数", "Hang Seng")}
    for k, pts in idx.items():
        nm, en = META.get(k, (k, k))
        cns[k] = idx_obj(pts, "点", nm, en)
    # 小盘/大盘相对强弱
    if idx.get("CN_CSI300") and idx.get("CN_CHINEXT"):
        a, b = dict(idx["CN_CSI300"]), dict(idx["CN_CHINEXT"])
        rel = [(d, round(b[d] / a[d], 3)) for d in b if d in a]
        cns["CN_XXDP"] = plain_obj(rel, "比值", "创业板 / 沪深300（小盘相对）", "ChiNext/CSI300", dec=3, keep=TEN_Y)
    # 估值：全A 中位 PE + 10 年分位自算
    amed, a300 = ak_pe()
    if amed:
        o = plain_obj(amed, "倍", "全A 中位 PE-TTM", "All-A Median PE-TTM", dec=1)
        vals = [v for _, v in amed]
        win = vals[-120:]
        if win and len(win) > 12:
            cur = vals[-1]
            o["q10"] = round(sum(1 for v in win if v < cur) / len(win) * 100, 0)
        cns["CN_A_PE"] = o
    if a300:
        cns["CN_300_PE"] = plain_obj(a300, "倍", "沪深300 滚动 PE", "CSI300 PE-TTM", dec=1)
        # A股 ERP = 100/PE − 中债 10Y
        cgb = dict((cnind.get("CN_CGB10") or {}).get("pts") or [])
        if cgb:
            erp, cdates = [], sorted(cgb)
            import bisect
            for d, pe in a300:
                i = bisect.bisect_right(cdates, d)
                if i == 0:
                    continue
                y = cgb[cdates[i - 1]]
                if pe > 0:
                    erp.append((d, 100.0 / pe - y))
            if erp:
                o = plain_obj(erp, "%", "沪深300 盈利收益率 − 中债10Y", "CSI300 EY − CGB10Y", dec=2)
                vals = [v for _, v in erp]
                win = vals[-120:]
                if win and len(win) > 12:
                    o["q10"] = round(sum(1 for v in win if v < vals[-1]) / len(win) * 100, 0)
                cns["CN_ERP"] = o
    # 两融余额（亿元 → 亿）
    mg = ak_margin()
    if mg:
        cns["CN_MARGIN"] = plain_obj([(d, v) for d, v in mg], "亿元", "两融余额（全市场）", "Margin Balance", dec=0, keep=760)
        cns["CN_MARGIN"]["chg20"] = (round(mg[-1][1] - mg[-21][1], 0) if len(mg) > 21 else None)
        cns["CN_MARGIN"]["chg60"] = (round(mg[-1][1] - mg[-61][1], 0) if len(mg) > 61 else None)
    # 复用宏观
    for sid in ("CN_M1M2_PP", "CN_PMI_MFG", "CN_CGB10", "CN_PPI_YOY", "CN_SRF_12M"):
        o = cnind.get(sid) or cnder.get(sid) or (ind.get(sid) if sid in ind else None)
        if o:
            cns[sid] = o

    # ---------------- 回测（10 年价格指数） ----------------
    bt = {}
    def slice10(pts):
        return pts[-TEN_Y:]

    if cached and sp500:
        pass
    try:
        sp = slice10(sp500 or [])
        if len(sp) > 1000:
            dates = [p[0] for p in sp]
            bt["us"] = run_bt(sp, dates, "美国 · 标普500 宏观组合",
                              "动量 40% + 双均线 30% + 估值回复 30%，标普500 价格指数（不含股息），5bp 成本，10% 波动率目标")
    except Exception as e:
        print("[warn] bt us:", str(e)[:120], file=sys.stderr)
    try:
        c3 = slice10(idx.get("CN_CSI300") or [])
        if len(c3) > 1000:
            dates = [p[0] for p in c3]
            bt["cn"] = run_bt(c3, dates, "中国 · 沪深300 宏观组合",
                              "动量 40% + 双均线 30% + 估值回复 30%，沪深300 价格指数（不含股息），5bp 成本，10% 波动率目标")
    except Exception as e:
        print("[warn] bt cn:", str(e)[:120], file=sys.stderr)
    try:
        hs = slice10(idx.get("CN_HSI") or [])
        if len(hs) > 1000:
            dates = [p[0] for p in hs]
            bt["hk"] = run_bt(hs, dates, "香港 · 恒生 宏观组合",
                              "动量 40% + 双均线 30% + 估值回复 30%，恒生指数价格（不含股息），5bp 成本，10% 波动率目标")
    except Exception as e:
        print("[warn] bt hk:", str(e)[:120], file=sys.stderr)

    # ---------------- GICS sector 影响表 ----------------
    sectors = None
    try:
        sectors = build_sectors(ind, cnind, cnder, mg, sp500, ndx, idx.get("CN_CSI300"))
    except Exception as e:
        print("[warn] sectors:", str(e)[:160], file=sys.stderr)

    return {"us": us, "cn": cns, "bt": bt, "sectors": sectors,
            "updated": datetime.now().strftime("%Y-%m-%d %H:%M"),
            "build_seconds": round((datetime.now() - t0).total_seconds(), 1)}


if __name__ == "__main__":
    import json
    b = main()
    print(json.dumps({"us": {k: v.get("last") for k, v in b["us"].items() if v},
                      "us_q10": {k: v.get("q10") for k, v in b["us"].items() if v and "q10" in v},
                      "cn": {k: v.get("last") for k, v in b["cn"].items() if v},
                      "cn_q10": {k: v.get("q10") for k, v in b["cn"].items() if v and "q10" in v},
                      "bt": {k: (v.get("stats") or {}).get("sharpe") for k, v in b["bt"].items()}},
                     ensure_ascii=False, indent=1))
