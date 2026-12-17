#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Stock page data builder — 中美股票（环境 / 广度 / 行业 / 建议 / 10 年回测）
==========================================================================
Upgrades:
  * Direct Yahoo Finance + Tencent K-line for ALL US/CN/HK indices & all 22 GICS sectors
    (fixes missing CN_CSI300/CN_HSI/CN_CHINEXT, missing sector momentums, and missing CN/HK backtests!)
  * NEW institutional breadth & cycle barometers:
      - US_RSP_SPY (S&P 500 Equal Weight / Cap Weight — market breadth)
      - US_IWM_SPY (Russell 2000 / S&P 500 — small vs large cap cycle)
      - US_SOX     (PHLX Semiconductor Index — global AI/tech capex barometer)
      - CN_HSTECH  (Hang Seng Tech Index & HSTECH/HSI relative)
  * Fixes build_sectors to use live CN_CREDIT (instead of stale CN_SRF_12M) & corrected CN_M1M2_PP
  * Preserves PE / ERP / Margin / CAPE from previous snapshot if upstream temporarily unavailable
"""
import bisect
import json
import math
import os
import subprocess
import sys
import time as _t
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime

import requests

_orig_request = requests.Session.request


def _request_with_timeout(self, method, url, **kwargs):
    kwargs.setdefault("timeout", 18)
    return _orig_request(self, method, url, **kwargs)


requests.Session.request = _request_with_timeout

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)
CACHE = os.path.join(HERE, ".cache", "stocks_daily.json")
TEN_Y = 2520
UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
                    "(KHTML, like Gecko) Chrome/122.0 Safari/537.36"}
FRED = "https://fred.stlouisfed.org/graph/fredgraph.csv"

import backtest as B  # noqa: E402


def _load_cache():
    try:
        with open(CACHE, encoding="utf-8") as fh:
            return json.load(fh) or {}
    except Exception:
        return {}


def cache_get(key, allow_stale=False):
    j = _load_cache()
    if allow_stale or j.get("date") == datetime.now().strftime("%Y-%m-%d"):
        return j.get(key)
    return None


def cache_put(key, val):
    try:
        os.makedirs(os.path.dirname(CACHE), exist_ok=True)
        j = _load_cache()
        j["date"] = datetime.now().strftime("%Y-%m-%d")
        j[key] = val
        with open(CACHE, "w", encoding="utf-8") as fh:
            json.dump(j, fh)
    except Exception:
        pass


def fred(sid, start="2010-01-01"):
    url = FRED + "?id=" + sid + "&cosd=" + start
    for _ in range(3):
        try:
            r = subprocess.run(["curl", "-s", "--max-time", "40", url],
                               stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=50)
            txt = r.stdout.decode("utf-8", "ignore") if r.stdout else ""
            if "," not in txt:
                _t.sleep(1.2)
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
            _t.sleep(1.2)
    return []


def yf_daily(sym, rng="10y"):
    url = "https://query1.finance.yahoo.com/v8/finance/chart/%s?range=%s&interval=1d" % (sym, rng)
    for _ in range(2):
        try:
            r = requests.get(url, headers=UA, timeout=22)
            if r.status_code != 200:
                _t.sleep(0.8)
                continue
            res = (r.json().get("chart") or {}).get("result") or []
            if not res:
                continue
            ts = res[0].get("timestamp") or []
            cl = ((res[0].get("indicators") or {}).get("quote") or [{}])[0].get("close") or []
            out = {}
            for t, c in zip(ts, cl):
                if t and c is not None and c == c and c > 0:
                    d = datetime.utcfromtimestamp(t).strftime("%Y-%m-%d")
                    out[d] = float(c)
            if out:
                return sorted(out.items())
        except Exception:
            _t.sleep(0.8)
    return []


def tx_kline(sym, count=2600):
    """Tencent K-line daily closes (chunks across date windows when >600 days needed)."""
    def _one(start_s="", end_s="", lim=640):
        if sym.startswith("hk"):
            url = "https://web.ifzq.gtimg.cn/appstock/app/hkfqkline/get?param=%s,day,%s,%s,%d,qfq" % (sym, start_s, end_s, lim)
        else:
            url = "https://web.ifzq.gtimg.cn/appstock/app/kline/kline?param=%s,day,%s,%s,%d" % (sym, start_s, end_s, lim)
        for _ in range(2):
            try:
                r = requests.get(url, headers=UA, timeout=20)
                if r.status_code != 200:
                    _t.sleep(0.5)
                    continue
                node = (r.json().get("data") or {}).get(sym) or {}
                rows = node.get("day") or node.get("qfqday") or []
                out = {}
                for row in rows:
                    try:
                        c = float(row[2])
                        if c > 0:
                            out[str(row[0])[:10]] = c
                    except Exception:
                        continue
                if out:
                    return out
            except Exception:
                _t.sleep(0.5)
        return {}

    if count <= 640:
        return sorted(_one("", "", count).items())
    # Multi-year chunking (2 years per chunk back ~11 years -> ~2600 trading days)
    merged = {}
    yr = datetime.now().year
    for y_end in range(yr, yr - 12, -2):
        y_start = y_end - 2
        merged.update(_one("%d-01-01" % y_start, "%d-12-31" % y_end, 640))
    return sorted(merged.items())[-count:]


def trim(pts, n):
    return pts[-n:] if len(pts) > n else pts


def idx_obj(pts, unit, label, en, dec=2, keep=TEN_Y):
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

    o["r5"] = ret(5)
    o["r20"] = ret(20)
    o["r60"] = ret(60)
    o["r120"] = ret(120)
    o["r250"] = ret(250)
    if len(px) > 200:
        hi = max(px[-252:])
        lo = min(px[-252:])
        o["hi52"] = round(hi, dec)
        o["lo52"] = round(lo, dec)
        o["pos52"] = round((last - lo) / (hi - lo or 1) * 100, 0)
    ma = B.sma(px, 200)
    o["ma200_gap"] = round((last / ma[-1] - 1) * 100, 2) if ma and ma[-1] else None
    return o


def plain_obj(pts, unit, label, en, dec=2, keep=430):
    pts = [p for p in pts if p[1] is not None and not (isinstance(p[1], float) and math.isnan(p[1]))]
    pts = trim(pts, keep)
    if not pts:
        return None
    last = pts[-1][1]
    return {"pts": B.weekly(pts, 260) if len(pts) > 350 else [[d, round(v, dec)] for d, v in pts],
            "last": round(last, dec), "dec": dec,
            "unit": unit, "label": label, "en": en, "date": pts[-1][0],
            "chg": round(last - pts[-2][1], dec) if len(pts) > 1 else None}


def fetch_shiller():
    ck = cache_get("shiller")
    if ck:
        return [(p[0], p[1]) for p in ck[0]], [(p[0], p[1]) for p in ck[1]], ck[2]
    url = ("https://img1.wsimg.com/blobby/go/e5e77e0b-59d1-44d9-ab25-4763ac982e53/"
           "downloads/249997aa-1eef-4237-93ec-2d319f7881ab/ie_data.xls")
    raw = os.path.join(HERE, ".cache", "ie_data.xls")
    try:
        os.makedirs(os.path.dirname(raw), exist_ok=True)
        r = requests.get(url, headers=UA, timeout=60)
        if r.status_code == 200 and len(r.content) > 500000:
            with open(raw, "wb") as fh:
                fh.write(r.content)
        if os.path.exists(raw):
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
    stale = cache_get("shiller", allow_stale=True)
    if stale:
        return [(p[0], p[1]) for p in stale[0]], [(p[0], p[1]) for p in stale[1]], stale[2]
    return [], [], ""


def cn_index_hist(tx_sym, yf_sym=None, ak_sym=None, is_hk=False):
    """Multi-source 10y daily index history: Tencent K-line -> Yahoo Finance -> AKShare."""
    pts = tx_kline(tx_sym, 2600)
    if len(pts) < 1200 and yf_sym:
        pts_yf = yf_daily(yf_sym, "10y")
        if len(pts_yf) > len(pts):
            # Merge Tencent recent tail onto Yahoo Finance 10y backbone
            m = dict(pts_yf)
            for d, v in pts:
                m[d] = v
            pts = sorted(m.items())
    if len(pts) < 500 and ak_sym:
        try:
            import akshare as ak
            df = ak.stock_hk_index_daily_sina(symbol=ak_sym) if is_hk else ak.stock_zh_index_daily(symbol=ak_sym)
            pts2 = sorted((str(r["date"])[:10], float(r["close"])) for _, r in df.iterrows())
            if len(pts2) > len(pts):
                pts = pts2
        except Exception:
            pass
    return pts


def ak_pe():
    a300, amed = [], []
    try:
        import akshare as ak
        df = ak.stock_index_pe_lg(symbol="沪深300")
        a300 = sorted((str(r["日期"])[:10], float(r["滚动市盈率"]))
                      for _, r in df.iterrows() if r["滚动市盈率"] == r["滚动市盈率"])
    except Exception:
        pass
    try:
        import akshare as ak
        df = ak.stock_a_ttm_lyr()
        amed = sorted((str(r["date"])[:10], float(r["middlePETTM"]))
                      for _, r in df.iterrows() if r["middlePETTM"] == r["middlePETTM"])
    except Exception:
        pass
    return amed, a300


def ak_margin():
    try:
        import akshare as ak
        df = ak.stock_margin_account_info()
        return sorted((str(r["日期"])[:10], float(r["融资余额"]))
                      for _, r in df.iterrows() if r["融资余额"] == r["融资余额"])
    except Exception:
        return []


# ---------------------------------------------------------------------------
# GICS 11 sectors (Yahoo Finance for US, Tencent K-line for CN — zero AKShare!)
# ---------------------------------------------------------------------------
US_ETF = [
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
CN_SECTOR = [
    ("CN_ENERGY", "能源", "Energy", "sh000986", "全指能源"),
    ("CN_MATERIALS", "材料", "Materials", "sh000987", "全指材料"),
    ("CN_INDUSTRIALS", "工业", "Industrials", "sh000988", "全指工业"),
    ("CN_CONSDISC", "可选消费", "Cons Disc.", "sh000989", "全指可选"),
    ("CN_CONSSTAP", "必需消费", "Cons Staples", "sh000932", "300消费"),
    ("CN_HEALTH", "医疗保健", "Health Care", "sh000991", "全指医药"),
    ("CN_FINANCIALS", "金融", "Financials", "sh000992", "全指金融"),
    ("CN_IT", "信息技术", "Info Tech", "sh000993", "全指信息"),
    ("CN_COMM", "通信服务", "Comm Svcs", "sz399311", "国证通信"),
    ("CN_UTIL", "公用事业", "Utilities", "sh000995", "全指公用"),
    ("CN_RE", "房地产", "Real Estate", "sz399393", "国证地产"),
]


def _mom(pts):
    if not pts or len(pts) < 62:
        return None
    cl = [v for _, v in pts]
    last = cl[-1]
    out = {
        "r20": round((last / cl[-21] - 1) * 100, 1) if len(cl) > 21 else None,
        "r60": round((last / cl[-61] - 1) * 100, 1) if len(cl) > 61 else None,
        "date": pts[-1][0],
    }
    if len(cl) >= 200:
        ma200 = sum(cl[-200:]) / 200.0
        out["gap"] = round((last / ma200 - 1) * 100, 1)
    else:
        out["gap"] = None
    return out


def fetch_sector_mom():
    mom = {}
    with ThreadPoolExecutor(max_workers=6) as ex:
        us_got = list(ex.map(lambda s: (s[0], s[3], yf_daily(s[3], "2y")), US_ETF))
        cn_got = list(ex.map(lambda s: (s[0], s[4], tx_kline(s[3], 320)), CN_SECTOR))
    for code, proxy, pts in us_got + cn_got:
        m = _mom(pts)
        if m:
            m["proxy"] = proxy
            mom[code] = m
    if mom:
        cache_put("sector_mom", mom)
        return mom
    return cache_get("sector_mom", allow_stale=True) or {}


def _L(o, n=1):
    if isinstance(o, dict):
        o = o.get("pts") or []
    vals = [v for _, v in (o or []) if isinstance(v, (int, float))]
    return vals[-n] if len(vals) >= n else None


def _d20(o):
    p = (o.get("pts") if isinstance(o, dict) else o) or []
    vals = [v for _, v in p if isinstance(v, (int, float))]
    if len(vals) < 6:
        return None
    k = 21 if len(vals) > 150 else 5
    if len(vals) <= k:
        k = len(vals) - 1
    return vals[-1] - vals[-1 - k]


def _r3m(o):
    p = [v for _, v in ((o.get("pts") if isinstance(o, dict) else o) or []) if isinstance(v, (int, float))]
    k = 3 if len(p) < 120 else (12 if len(p) < 220 else 60)
    if len(p) > k and p[-1 - k]:
        return (p[-1] / p[-1 - k] - 1) * 100.0
    return None


def build_sectors(ind, cnind, cnder, mg, sp500, ndx, csi300):
    mom = fetch_sector_mom()
    if not mom:
        return None

    rr, drr = _L(ind.get("DFII10")), _d20(ind.get("DFII10"))
    y10, d10 = _L(ind.get("DGS10")), _d20(ind.get("DGS10"))
    cur2, cur2_20 = _L(ind.get("T10Y2Y")), _d20(ind.get("T10Y2Y"))
    vix = _L(ind.get("VIXCLS"))
    hy = (_L(ind.get("BAMLH0A0HYM2")) or 0) * 100.0
    dhy = (_d20(ind.get("BAMLH0A0HYM2")) or 0) * 100.0
    wti, wti60 = _L(ind.get("DCOILWTICO")), _r3m(ind.get("DCOILWTICO"))
    cu, cu60 = _L(ind.get("PCOPPUSDM")), _r3m(ind.get("PCOPPUSDM"))
    dxy, dxy20 = _L(ind.get("DTWEXBGS")), _r3m(ind.get("DTWEXBGS"))
    _c = lambda x: None if x is None else round(x * 100, 1)
    drr, d10, cur2_20 = _c(drr), _c(d10), _c(cur2_20)
    um, um3 = _L(ind.get("UMCSENT")), _L(ind.get("UMCSENT"), 4)
    unr, unr3 = _L(ind.get("UNRATE")), _L(ind.get("UNRATE"), 4)
    no, no3 = _L(ind.get("NEWORDER")), _L(ind.get("NEWORDER"), 4)
    wei, cf = _L(ind.get("WEI")), _L(ind.get("CFNAI"))
    mort, mort3 = _L(ind.get("MORTGAGE30US")), _L(ind.get("MORTGAGE30US"), 5)
    nfci = _L(ind.get("NFCI"))

    def yoy(sid, k=12):
        p = [v for _, v in ((ind.get(sid) or {}).get("pts") or [])[-(k + 2):] if isinstance(v, (int, float))]
        if len(p) > k and p[0]:
            return (p[-1] / p[0] - 1) * 100.0
        return None

    pce_core = yoy("PCEPILFE")
    ndx_rel = None
    if sp500 and ndx:
        a, b = dict(sp500[-35:]), dict(ndx[-35:])
        common = sorted(set(a) & set(b))
        if len(common) > 21:
            ndx_rel = (b[common[-1]] / a[common[-1]]) / (b[common[-21]] / a[common[-21]]) * 100.0 - 100.0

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
      (1 if (wti60 or 0) > 5 else (-1 if (wti60 or 0) < -5 else 0)) - (1 if (dxy20 or 0) > 1.5 else 0),
      ["WTI " + (("%.0f" % wti) if wti is not None else "—") + "$，近 3 月 " + bp(wti60, 1) + "%" +
       ("，油价上行 → 上游盈利与资本开支扩张" if (wti60 or 0) > 5 else
        ("，油价下行 → 能源盈利承压" if (wti60 or 0) < -5 else "，油价区间震荡")),
       "美元近 3 月 " + bp(dxy20, 1) + "%" + ("，强美元压商品价格" if (dxy20 or 0) > 1.5 else "，美元计价压力有限")])
    U("US_MATERIALS", "材料", "Materials",
      (1 if (cu60 or 0) > 4 else (-1 if (cu60 or 0) < -4 else 0)) - (1 if (dxy20 or 0) > 1.5 else 0),
      ["铜 " + (("%.0f" % cu) if cu is not None else "—") + "$/吨，近 3 月 " + bp(cu60, 1) + "%" +
       ("，全球制造业需求改善 → 有色/建材受益" if (cu60 or 0) > 4 else
        ("，铜价走弱 → 工业金属承压" if (cu60 or 0) < -4 else "，金属价格中性")),
       "核心 PCE " + (bp(pce_core, 1) if pce_core is not None else "—") + "%" +
       ("，通胀粘性利于上游资源提价" if (pce_core or 0) > 2.8 else "")])
    ind_score = (1 if ((wei or 0) > 0.5 or (cf or 0) > 0) and (no3 is None or no >= no3) else
                 (-1 if (wei or 0) < -0.2 or (cf or 0) < -0.2 else 0))
    U("US_INDUSTRIALS", "工业", "Industrials", ind_score,
      ["WEI " + (bp(wei, 2) if wei is not None else "—") + "% / CFNAI " + (bp(cf, 2) if cf is not None else "—") +
       ("，高频景气在扩张" if ind_score > 0 else ("，高频景气收缩" if ind_score < 0 else "，景气中性")),
       "核心资本品订单 3M " + ("续增，资本开支周期向上" if no3 is not None and no >= no3 else "走弱，设备投资放缓")])
    cd_score = (1 if (um3 is None or um >= um3) and (unr3 is None or unr - unr3 <= 0.1) else
                (-1 if (um and um3 and um < um3) or (unr3 and unr - unr3 >= 0.2) else 0))
    U("US_CONSDISC", "可选消费", "Cons Disc.", cd_score,
      ["密歇根信心 " + (("%.1f" % um) if um is not None else "—") + "（3 个月" + ("回升" if um3 and um >= um3 else "回落") + "）",
       "失业率 " + (bp(unr, 1) if unr is not None else "—") + "%" +
       ("，就业稳定支撑消费" if cd_score > 0 else "，高利率与信心偏弱压制大件消费")])
    def_stap = (1 if ((vix or 0) > 18 or (dhy or 0) > 15) else 0) - (1 if (pce_core or 0) > 3.2 else 0)
    U("US_CONSSTAP", "必需消费", "Cons Staples", def_stap,
      ["VIX " + (("%.1f" % vix) if vix is not None else "—") + " / HY 利差 20 日 " + bp(dhy) + "bp" +
       ("，避险升温 → 防御板块相对占优" if (vix or 0) > 18 or (dhy or 0) > 15 else "，风险偏好平稳"),
       "核心 PCE " + (bp(pce_core, 1) if pce_core is not None else "—") + "%" +
       ("，偏高 → 成本端挤压毛利" if (pce_core or 0) > 3.2 else "，成本压力可控")])
    hc_score = (1 if ((vix or 0) > 18 or (dhy or 0) > 15) else 0) - (1 if (d10 or 0) > 15 else 0)
    U("US_HEALTH", "医疗保健", "Health Care", hc_score,
      ["避险信号（VIX/HY）" + ("→ 防御资金回流医疗" if (vix or 0) > 18 or (dhy or 0) > 15 else "→ 防御吸引力中性"),
       "10Y 利率 20 日 " + bp(d10) + "bp" + ("，利率上行压制长久期现金流估值" if (d10 or 0) > 15 else "，利率端约束缓解")])
    fin_score = (1 if (cur2_20 or 0) > 8 and (dhy or 0) <= 10 else (-1 if (dhy or 0) > 20 or (cur2_20 or 0) < -8 else 0))
    U("US_FINANCIALS", "金融", "Financials", fin_score,
      ["10Y−2Y " + (bp(cur2, 2) if cur2 is not None else "—") + "%，20 日 " + bp(cur2_20) + "bp",
       "HY 利差 " + ("%.0f" % hy) + "bp（20 日 " + bp(dhy) + "bp）" +
       ("，信用走阔压制银行信贷质量预期" if (dhy or 0) > 20 else "，信用风险可控"),
       "NFCI " + (bp(nfci, 2) if nfci is not None else "—")])
    it_score = (-1 if (drr or 0) > 10 else (1 if (drr or 0) < -5 and (ndx_rel or 0) > -1 else
                (-1 if (ndx_rel or 0) < -3 else 0)))
    U("US_IT", "信息技术", "Info Tech", it_score,
      ["10Y 实际利率 " + (bp(rr, 2) if rr is not None else "—") + "%（20 日 " + bp(drr) + "bp）" +
       ("，上行抬高成长股折现率" if (drr or 0) > 10 else ("，回落缓和估值压制" if (drr or 0) < -5 else "，贴现率中性")),
       "纳指/标普 20 日相对 " + bp(ndx_rel, 1) + "%"])
    cs_score = (1 if (drr or 0) < -5 and (ndx_rel or 0) > -1 else (-1 if (drr or 0) > 10 else 0))
    U("US_COMM", "通信服务", "Comm Svcs", cs_score,
      ["实际利率 20 日 " + bp(drr) + "bp；成长与现金流双属性",
       "密歇根信心 " + (("%.0f" % um) if um is not None else "—") + "，跟踪广告预算周期"])
    ut_score = (-1 if (d10 or 0) > 15 else (1 if ((vix or 0) > 18 or (dhy or 0) > 15) else 0))
    U("US_UTIL", "公用事业", "Utilities", ut_score,
      ["10Y " + (bp(y10, 2) if y10 is not None else "—") + "%（20 日 " + bp(d10) + "bp）",
       "VIX " + (("%.1f" % vix) if vix is not None else "—") + ("，避险 + AI 电力需求双支撑" if (vix or 0) > 18 else "，高股息类债属性")])
    re_score = (-1 if (d10 or 0) > 15 or (mort and mort > 6.8) else (1 if (d10 or 0) < -10 else 0))
    U("US_RE", "房地产", "Real Estate", re_score,
      ["30 年房贷利率 " + (bp(mort, 2) if mort is not None else "—") + "%" +
       ("，高位压制 REITs 融资与估值" if (mort or 0) > 6.8 else "，融资压力可控"),
       "10Y 20 日 " + bp(d10) + "bp；实际利率 " + (bp(rr, 2) if rr is not None else "—") + "%"])

    # ---- 中国宏观读数（优先使用实时 CN_CREDIT，修复 CN_M1M2_PP 符号后完全准确） ----
    ppi, ppi3 = _L(cnind.get("CN_PPI_YOY")), _L(cnind.get("CN_PPI_YOY"), 4)
    cpi = _L(cnind.get("CN_CPI_YOY"))
    pmi, pmi3 = _L(cnind.get("CN_PMI_MFG")), _L(cnind.get("CN_PMI_MFG"), 4)
    m1m2, m1m2_prev = _L(cnder.get("CN_M1M2_PP")), _L(cnder.get("CN_M1M2_PP"), 2)
    cred_obj = cnind.get("CN_CREDIT") or cnind.get("CN_SRF_12M") or {}
    sp_pts = [v for _, v in (cred_obj.get("pts") or []) if isinstance(v, (int, float))]
    srf3m = (sp_pts[-1] - sp_pts[-4]) if len(sp_pts) >= 4 else None
    retail, retail3 = _L(cnind.get("CN_RETAIL_YOY")), _L(cnind.get("CN_RETAIL_YOY"), 4)
    exp_yoy = _L(cnind.get("CN_EXPORTS_YOY"))
    fai_yoy = _L(cnind.get("CN_FAI_YOY"))
    house_yoy = _L(cnind.get("CN_HOUSE_YOY"))
    lpr1, lpr3 = _L(cnind.get("CN_LPR1Y")), _L(cnind.get("CN_LPR1Y"), 4)
    cgb10, cgb10_20 = _L(cnind.get("CN_CGB10")), _c(_d20(cnind.get("CN_CGB10")))
    cgb30, cgb30_20 = _L(cnind.get("CN_CGB30")), _c(_d20(cnind.get("CN_CGB30")))
    mg20 = (mg[-1][1] - mg[-21][1]) if mg and len(mg) > 21 else None

    cn_rows = []

    def C(code, name, en, score, drivers):
        m = mom.get(code) or {}
        cn_rows.append({"code": code, "name": name, "en": en,
                        "dir": "利多" if score >= 1 else ("利空" if score <= -1 else "中性"),
                        "score": score, "drivers": drivers,
                        "r20": m.get("r20"), "r60": m.get("r60"),
                        "gap": m.get("gap"), "proxy": m.get("proxy", en)})

    upcycle = (srf3m or 0) > 0
    C("CN_ENERGY", "能源", "Energy",
      (1 if ((ppi or 0) > 1 or (ppi3 is not None and ppi > ppi3)) and (wti60 or 0) >= -5 else (-1 if (ppi or 0) < -2 else 0)),
      ["PPI " + (bp(ppi, 1) if ppi is not None else "—") + "%（3 月前 " + (bp(ppi3, 1) if ppi3 is not None else "—") + "%）" +
       ("，上游价格走强支撑煤/油气盈利与高股息" if (ppi or 0) > 1 else "，工业品偏弱"),
       "WTI 60 日 " + bp(wti60, 1) + "%；中债10Y " + (bp(cgb10, 2) if cgb10 is not None else "—") + "%"])
    mat_score = (1 if (ppi or 0) > 1.5 or ((ppi3 is not None and ppi > ppi3) and upcycle) else (-1 if (ppi or 0) < -2 and not upcycle else 0))
    C("CN_MATERIALS", "材料", "Materials", mat_score,
      ["PPI " + (bp(ppi, 1) if ppi is not None else "—") + "%，上游涨价周期" + ("对有色/化工形成盈利弹性" if (ppi or 0) > 1.5 else "尚未确立"),
       "固投 FAI " + (bp(fai_yoy, 1) if fai_yoy is not None else "—") + "%（内需建材承压，有色看全球铜价）",
       "铜 60 日 " + bp(cu60, 1) + "%"])
    C("CN_INDUSTRIALS", "工业", "Industrials",
      (1 if (exp_yoy or 0) > 8 and (pmi or 0) >= 49.0 else (-1 if (pmi or 0) < 49.5 and not upcycle else 0)),
      ["制造业 PMI " + (("%.1f" % pmi) if pmi is not None else "—") + "，出口同比 " + (bp(exp_yoy, 1) if exp_yoy is not None else "—") + "%" +
       ("（出海/外需工业链明显强于内需）" if (exp_yoy or 0) > 8 else ""),
       "信贷 12M 脉冲 " + (bp(srf3m, 2) if srf3m is not None else "—") + " 万亿；M1−M2 " + (bp(m1m2, 1) if m1m2 is not None else "—") + "pp"])
    C("CN_CONSDISC", "可选消费", "Cons Disc.",
      (1 if (retail or 0) > 4 and (m1m2 or 0) > 0 else (-1 if (retail or 0) < 2 or (retail3 is not None and retail < retail3) else 0)),
      ["社零同比 " + (bp(retail, 1) if retail is not None else "—") + "%（3 月前 " + (bp(retail3, 1) if retail3 is not None else "—") + "%）" +
       ("，内需消费明显偏弱" if (retail or 0) < 2 else "，消费修复"),
       "M1−M2 " + (bp(m1m2, 1) if m1m2 is not None else "—") + "pp，居民资金" + ("活化" if (m1m2 or 0) > 0 else "偏沉淀")])
    C("CN_CONSSTAP", "必需消费", "Cons Staples",
      (1 if ((m1m2 or 0) < 0 and (cpi or 0) >= 0) else 0) - (1 if (retail or 0) < 1 else 0),
      ["CPI " + (bp(cpi, 1) if cpi is not None else "—") + "% vs PPI " + (bp(ppi, 1) if ppi is not None else "—") + "%——剪刀差为负，下游提价难且成本受挤压",
       "社零 " + (bp(retail, 1) if retail is not None else "—") + "%，防御属性强于弹性"])
    C("CN_HEALTH", "医疗保健", "Health Care",
      (1 if ((m1m2 or 0) < 0 or (vix or 0) > 20) else 0),
      ["低利率（中债 10Y " + (bp(cgb10, 2) if cgb10 is not None else "—") + "%）+ 外部避险（VIX " + (("%.1f" % vix) if vix is not None else "—") + "）利好医药防御与创新药估值",
       "结构亮点：创新药出海 BD 与老龄化刚需（定性）"])
    C("CN_FINANCIALS", "金融", "Financials",
      (1 if upcycle else (-1 if (srf3m or 0) < -0.5 else 0)) - (1 if (lpr3 is not None and lpr1 < lpr3) else 0) + (1 if (cgb10 or 9) < 1.8 else 0),
      ["信贷 12M 脉冲 " + (bp(srf3m, 2) if srf3m is not None else "—") + " 万亿；LPR 1Y " + (bp(lpr1, 2) if lpr1 is not None else "—") + "%",
       "低利率环境（10Y " + (bp(cgb10, 2) if cgb10 is not None else "—") + "%）下，国有大行高股息类债价值突出，券商看两融弹性"])
    itc_score = (1 if (m1m2 or 0) > 0 and (mg20 or 0) > 0 else (-1 if (m1m2 or 0) < -2 and (mg20 or 0) < 0 else 0))
    C("CN_IT", "信息技术", "Info Tech", itc_score,
      ["M1−M2 " + (bp(m1m2, 1) if m1m2 is not None else "—") + "pp；低利率（10Y " + (bp(cgb10, 2) if cgb10 is not None else "—") + "%）托底估值，盈利看国产替代与 AI 资本开支",
       "全球映射：纳指/标普 20 日相对 " + bp(ndx_rel, 1) + "%"])
    C("CN_COMM", "通信服务", "Comm Svcs",
      (1 if (cgb10_20 or 0) < -3 or (cgb10 or 9) < 1.8 else 0) + (1 if (ndx_rel or 0) > 1 else 0),
      ["中债 10Y " + (bp(cgb10, 2) if cgb10 is not None else "—") + "%（20 日 " + bp(cgb10_20) + "bp）→ 运营商高股息重估 + AI 算力光模块出海",
       "纳指相对 " + bp(ndx_rel, 1) + "%"])
    C("CN_UTIL", "公用事业", "Utilities",
      (1 if (cgb10_20 or 0) < -3 or (cgb10 or 9) < 1.8 else 0) + (1 if (m1m2 or 0) < 0 else 0),
      ["中债 10Y " + (bp(cgb10, 2) if cgb10 is not None else "—") + "%（20 日 " + bp(cgb10_20) + "bp）→ 低利率下水电/核电类债红利资产稀缺性上升",
       "防御属性：M1−M2 " + (bp(m1m2, 1) if m1m2 is not None else "—") + "pp，红利低波占优"])
    re_score = (-1 if (house_yoy or 0) < -2 or (fai_yoy or 0) < -3 else 0) + (1 if (lpr3 is not None and lpr1 < lpr3) or (cgb30_20 or 0) < -5 else 0)
    C("CN_RE", "房地产", "Real Estate", re_score,
      ["一线二手房价同比 " + (bp(house_yoy, 1) if house_yoy is not None else "—") + "% / 固投 " + (bp(fai_yoy, 1) if fai_yoy is not None else "—") + "%" +
       ("，量价基本面仍处磨底期" if (house_yoy or 0) < -2 else "，价格跌幅收窄"),
       "LPR 1Y " + (bp(lpr1, 2) if lpr1 is not None else "—") + "% / 30Y 国债 " + (bp(cgb30, 2) if cgb30 is not None else "—") + "%，博弈政策托底"])

    return {"us": us_rows, "cn": cn_rows, "updated": datetime.now().strftime("%Y-%m-%d %H:%M")}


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


def main(ind=None, cn=None, quotes=None, prev_stock=None):
    ind = ind or {}
    cnind = (cn.get("ind") or cn) if isinstance(cn, dict) else {}
    cnder = (cn.get("derived") or {}) if isinstance(cn, dict) else {}
    prev_us = (prev_stock or {}).get("us") or {}
    prev_cn = (prev_stock or {}).get("cn") or {}
    t0 = datetime.now()

    # ---------------- US 指数 + 广度/科技周期 ----------------
    with ThreadPoolExecutor(max_workers=5) as ex:
        sp500, ndx, djia = list(ex.map(fred, ["SP500", "NASDAQ100", "DJIA"]))
    if len(sp500) < 500:
        sp500 = yf_daily("^GSPC", "10y")
    if len(ndx) < 500:
        ndx = yf_daily("^NDX", "10y")
    if len(djia) < 500:
        djia = yf_daily("^DJI", "10y")

    with ThreadPoolExecutor(max_workers=4) as ex:
        rsp, spy, iwm, sox = list(ex.map(lambda s: yf_daily(s, "5y"), ["RSP", "SPY", "IWM", "^SOX"]))

    us = {}
    if sp500:
        us["US_SP500"] = idx_obj(sp500, "点", "标普 500", "S&P 500")
        us["US_SP500"]["pts10"] = B.weekly(sp500, 260)
    if ndx:
        us["US_NDX"] = idx_obj(ndx, "点", "纳斯达克 100", "Nasdaq 100")
    if djia:
        us["US_DJIA"] = idx_obj(djia, "点", "道琼斯", "Dow Jones")
    if sp500 and ndx:
        a, b = dict(sp500), dict(ndx)
        rel = sorted([(d, round(b[d] / a[d], 3)) for d in b if d in a])
        us["US_NDXSPX"] = plain_obj(rel, "比值", "纳指100 / 标普500", "NDX/SPX", dec=3, keep=TEN_Y)
    # NEW: Market Breadth (RSP/SPY) & Small/Large (IWM/SPY) & Global Semi Cycle (^SOX)
    if rsp and spy:
        a, b = dict(spy), dict(rsp)
        rel = sorted([(d, round(b[d] / a[d], 4)) for d in b if d in a and a[d]])
        us["US_RSP_SPY"] = plain_obj(rel, "比值", "等权/市值广度 (RSP/SPY)", "S&P Equal/Cap Breadth", dec=4, keep=1260)
        if len(rel) > 21:
            us["US_RSP_SPY"]["r20"] = round((rel[-1][1] / rel[-21][1] - 1) * 100, 2)
            us["US_RSP_SPY"]["r60"] = round((rel[-1][1] / rel[-61][1] - 1) * 100, 2) if len(rel) > 61 else None
    if iwm and spy:
        a, b = dict(spy), dict(iwm)
        rel = sorted([(d, round(b[d] / a[d], 4)) for d in b if d in a and a[d]])
        us["US_IWM_SPY"] = plain_obj(rel, "比值", "罗素2000/标普 (IWM/SPY)", "Small/Large Cap Ratio", dec=4, keep=1260)
        if len(rel) > 21:
            us["US_IWM_SPY"]["r20"] = round((rel[-1][1] / rel[-21][1] - 1) * 100, 2)
    if sox:
        us["US_SOX"] = idx_obj(sox, "点", "费城半导体 SOX", "PHLX Semiconductor", dec=1, keep=1260)

    # Shiller CAPE / ERP
    cape, erp, asof = fetch_shiller()
    if cape:
        us["US_CAPE"] = plain_obj(cape, "倍", "Shiller CAPE", "Shiller CAPE", dec=1)
        us["US_CAPE"]["asof"] = asof
    elif prev_us.get("US_CAPE"):
        us["US_CAPE"] = prev_us["US_CAPE"]
    if erp:
        us["US_ERP"] = plain_obj(erp, "%", "CAPE 盈利收益率 − 10Y 国债", "CAPE EY − GS10", dec=2)
        vals = [v for _, v in erp]
        win = vals[-120:]
        if win:
            us["US_ERP"]["q10"] = round(sum(1 for v in win if v < vals[-1]) / len(win) * 100, 0)
    elif prev_us.get("US_ERP"):
        us["US_ERP"] = prev_us["US_ERP"]

    for sid in ("VIXCLS", "DFII10", "T10YIE", "DGS10", "BAMLH0A0HYM2"):
        o = ind.get(sid)
        if o:
            us[sid] = o

    # ---------------- CN / HK 指数（Tencent + Yahoo Finance 10 年全覆盖） ----------------
    syms = [
        ("CN_CSI300", "sh000300", "000300.SS", "sh000300", False),
        ("CN_CSI500", "sh000905", "000905.SS", "sh000905", False),
        ("CN_CHINEXT", "sz399006", "399006.SZ", "sz399006", False),
        ("CN_SSE", "sh000001", "000001.SS", "sh000001", False),
        ("CN_HSI", "hkHSI", "^HSI", "HSI", True),
        ("CN_HSTECH", "hkHSTECH", None, None, True),
    ]
    idx = {}
    with ThreadPoolExecutor(max_workers=6) as ex:
        got = list(ex.map(lambda s: (s[0], cn_index_hist(s[1], s[2], s[3], s[4])), syms))
    for k, pts in got:
        if pts:
            idx[k] = pts

    cns = {}
    META = {
        "CN_CSI300": ("沪深 300", "CSI 300"),
        "CN_CSI500": ("中证 500", "CSI 500"),
        "CN_CHINEXT": ("创业板指", "ChiNext"),
        "CN_SSE": ("上证指数", "SSE Composite"),
        "CN_HSI": ("恒生指数", "Hang Seng"),
        "CN_HSTECH": ("恒生科技", "HSTECH"),
    }
    for k, pts in idx.items():
        nm, en = META.get(k, (k, k))
        cns[k] = idx_obj(pts, "点", nm, en)

    if idx.get("CN_CSI300") and idx.get("CN_CHINEXT"):
        a, b = dict(idx["CN_CSI300"]), dict(idx["CN_CHINEXT"])
        rel = sorted([(d, round(b[d] / a[d], 3)) for d in b if d in a and a[d]])
        cns["CN_XXDP"] = plain_obj(rel, "比值", "创业板 / 沪深300（小盘相对）", "ChiNext/CSI300", dec=3, keep=TEN_Y)

    # 估值与两融（AKShare 成功则更新，否则无缝保留上次快照）
    amed, a300 = ak_pe()
    if amed:
        o = plain_obj(amed, "倍", "全A 中位 PE-TTM", "All-A Median PE-TTM", dec=1)
        vals = [v for _, v in amed]
        win = vals[-120:]
        if win and len(win) > 12:
            o["q10"] = round(sum(1 for v in win if v < vals[-1]) / len(win) * 100, 0)
        cns["CN_A_PE"] = o
    elif prev_cn.get("CN_A_PE"):
        cns["CN_A_PE"] = prev_cn["CN_A_PE"]

    if a300:
        cns["CN_300_PE"] = plain_obj(a300, "倍", "沪深300 滚动 PE", "CSI300 PE-TTM", dec=1)
        cgb = dict((cnind.get("CN_CGB10") or {}).get("pts") or [])
        if cgb:
            erp_cn, cdates = [], sorted(cgb)
            for d, pe in a300:
                i = bisect.bisect_right(cdates, d)
                if i == 0:
                    continue
                y = cgb[cdates[i - 1]]
                if pe > 0:
                    erp_cn.append((d, 100.0 / pe - y))
            if erp_cn:
                o = plain_obj(erp_cn, "%", "沪深300 盈利收益率 − 中债10Y", "CSI300 EY − CGB10Y", dec=2)
                vals = [v for _, v in erp_cn]
                win = vals[-120:]
                if win and len(win) > 12:
                    o["q10"] = round(sum(1 for v in win if v < vals[-1]) / len(win) * 100, 0)
                cns["CN_ERP"] = o
    else:
        if prev_cn.get("CN_300_PE"):
            cns["CN_300_PE"] = prev_cn["CN_300_PE"]
        if prev_cn.get("CN_ERP"):
            cns["CN_ERP"] = prev_cn["CN_ERP"]

    mg = ak_margin()
    if mg:
        cns["CN_MARGIN"] = plain_obj(mg, "亿元", "两融余额（全市场）", "Margin Balance", dec=0, keep=760)
        cns["CN_MARGIN"]["chg20"] = round(mg[-1][1] - mg[-21][1], 0) if len(mg) > 21 else None
        cns["CN_MARGIN"]["chg60"] = round(mg[-1][1] - mg[-61][1], 0) if len(mg) > 61 else None
    elif prev_cn.get("CN_MARGIN"):
        cns["CN_MARGIN"] = prev_cn["CN_MARGIN"]
        mg = prev_cn["CN_MARGIN"].get("pts") or []

    for sid in ("CN_M1M2_PP", "CN_PMI_MFG", "CN_CGB10", "CN_PPI_YOY", "CN_CREDIT", "CN_SRF_12M"):
        o = cnind.get(sid) or cnder.get(sid) or (ind.get(sid) if sid in ind else None)
        if o:
            cns[sid] = o

    # ---------------- 回测（US / CN / HK 10 年全覆盖） ----------------
    bt = {}

    def slice10(pts):
        return pts[-TEN_Y:]

    for key, src_pts, title, desc in (
        ("us", sp500 or [], "美国 · 标普500 宏观组合",
         "动量 40% + 双均线 30% + 估值回复 30%，标普500 价格指数（不含股息），5bp 成本，10% 波动率目标"),
        ("cn", idx.get("CN_CSI300") or [], "中国 · 沪深300 宏观组合",
         "动量 40% + 双均线 30% + 估值回复 30%，沪深300 价格指数（不含股息），5bp 成本，10% 波动率目标"),
        ("hk", idx.get("CN_HSI") or [], "香港 · 恒生 宏观组合",
         "动量 40% + 双均线 30% + 估值回复 30%，恒生指数价格（不含股息），5bp 成本，10% 波动率目标"),
    ):
        try:
            sp = slice10(src_pts)
            if len(sp) > 500:
                bt[key] = run_bt(sp, [p[0] for p in sp], title, desc)
        except Exception as e:
            print("[warn] bt %s: %s" % (key, str(e)[:120]), file=sys.stderr)

    # ---------------- GICS 11 板块影响表 ----------------
    sectors = None
    try:
        sectors = build_sectors(ind, cnind, cnder, mg, sp500, ndx, idx.get("CN_CSI300"))
    except Exception as e:
        print("[warn] sectors:", str(e)[:160], file=sys.stderr)

    return {"us": us, "cn": cns, "bt": bt, "sectors": sectors,
            "updated": datetime.now().strftime("%Y-%m-%d %H:%M"),
            "build_seconds": round((datetime.now() - t0).total_seconds(), 1)}


if __name__ == "__main__":
    b = main()
    print(json.dumps({
        "us": {k: v.get("last") for k, v in b["us"].items() if v},
        "cn": {k: v.get("last") for k, v in b["cn"].items() if v},
        "bt": {k: (v.get("stats") or {}).get("sharpe") for k, v in b["bt"].items()},
        "sec_us_ok": sum(1 for r in ((b.get("sectors") or {}).get("us") or []) if r.get("r20") is not None),
        "sec_cn_ok": sum(1 for r in ((b.get("sectors") or {}).get("cn") or []) if r.get("r20") is not None),
    }, ensure_ascii=False, indent=1))
