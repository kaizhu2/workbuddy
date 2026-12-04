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

    return {"us": us, "cn": cns, "bt": bt,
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
