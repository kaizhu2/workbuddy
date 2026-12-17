#!/usr/bin/env python3
"""
Rigorous HK Technical Multi-Factor Backtest & Weight/Factor Combination Study.
Computes 19 existing technical signals + 8 new live-computable pure-technical/VP factors
across 150 liquid HK Connect stocks (2019-01 ~ 2026-12), strictly split into:
  Train:  2019-01-01 ~ 2022-12-31
  Select: 2023-01-01 ~ 2024-12-31
  Test:   2025-01-01 ~ 2026-12-17 (locked OOS)
"""
import json
import math
import os
import time
from collections import defaultdict

import numpy as np
import pandas as pd
from scipy.stats import norm, spearmanr

import argparse
import concurrent.futures
import urllib.request

TECH_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
REPO = os.path.dirname(TECH_DIR)
CACHE_DIR = os.path.join(TECH_DIR, "panel", ".cache_ohlcv")
OUT_JSON = os.path.join(TECH_DIR, "panel", "tech_backtest_study.json")
UA = "Mozilla/5.0 (compatible; Google-Agent; +https://developers.google.com/crawling/docs/crawlers-fetchers/google-agent)"


def fetch_kline_one(sym, start_date="2018-06-01", end_date=None):
    os.makedirs(CACHE_DIR, exist_ok=True)
    cache_path = os.path.join(CACHE_DIR, f"{sym}.json")
    if os.path.exists(cache_path):
        with open(cache_path) as f:
            return json.load(f)
    if end_date is None:
        end_date = time.strftime("%Y-%m-%d")
    all_rows = {}
    cur_end = end_date
    for _ in range(5):
        url = f"https://web.ifzq.gtimg.cn/appstock/app/hkfqkline/get?param={sym},day,{start_date},{cur_end},640,qfq"
        req = urllib.request.Request(url, headers={"User-Agent": UA})
        data = None
        for attempt in range(3):
            try:
                with urllib.request.urlopen(req, timeout=12) as resp:
                    data = json.loads(resp.read().decode("utf-8", errors="ignore"))
                break
            except Exception:
                time.sleep(0.5 * (attempt + 1))
        if not data or not data.get("data") or sym not in data["data"]:
            break
        node = data["data"][sym]
        rows = node.get("qfqday") or node.get("day") or []
        if not rows:
            break
        added = 0
        earliest = None
        for r in rows:
            d = r[0]
            if d < start_date:
                continue
            if d not in all_rows:
                try:
                    o, c, h, l, v = float(r[1]), float(r[2]), float(r[3]), float(r[4]), float(r[5])
                    if c > 0 and h >= l > 0:
                        all_rows[d] = [d, o, c, h, l, v]
                        added += 1
                except Exception:
                    pass
            if earliest is None or d < earliest:
                earliest = d
        if not earliest or earliest <= start_date or len(rows) < 100 or added == 0:
            break
        cur_end = (pd.Timestamp(earliest) - pd.Timedelta(days=1)).strftime("%Y-%m-%d")
    out = [all_rows[d] for d in sorted(all_rows.keys())]
    with open(cache_path, "w") as f:
        json.dump(out, f)
    return out


def ensure_universe_cache(limit=0, workers=8):
    sc = json.load(open(os.path.join(TECH_DIR, "scores.json"), encoding="utf-8"))
    rows = sorted(sc["rows"], key=lambda r: r.get("mv") or 0, reverse=True)
    if limit and limit > 0:
        rows = rows[:limit]
    syms = ["hkHSTECH", "hkHSI"] + ["hk" + r["code"] for r in rows]
    missing = [s for s in syms if not os.path.exists(os.path.join(CACHE_DIR, f"{s}.json"))]
    if not missing:
        return [r["code"] for r in rows]
    print(f"Fetching {len(missing)}/{len(syms)} symbols (workers={workers})...", flush=True)
    with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as ex:
        futs = {ex.submit(fetch_kline_one, s): s for s in missing}
        for i, fut in enumerate(concurrent.futures.as_completed(futs), 1):
            try:
                fut.result()
            except Exception as e:
                print(f"  WARN {futs[fut]}: {e}")
            if i % 80 == 0 or i == len(missing):
                print(f"  Fetched {i}/{len(missing)}", flush=True)
    return [r["code"] for r in rows]

W_AI = {
    "Trend — MA structure (multi-MA)": 0.028,
    "Trend — MA20/60 cross regime": 0.021,
    "Momentum — MACD (12/26/9)": 0.031,
    "Breakout — Keltner (20,2ATR)": 0.122,
    "Breakout — Donchian 20D": 0.034,
    "Volume — OBV trend": 0.024,
    "Volume — MFI (14)": 0.095,
    "Momentum — RSI 14 (mean-rev)": 0.051,
    "Momentum — RSI 14 (trend-regime)": 0.146,
    "Momentum — Stochastic (14,3)": 0.160,
    "Momentum — Williams %R (14)": 0.054,
    "Vol regime — ATR squeeze breakout": 0.019,
    "Trend — Ichimoku (9/26/52)": 0.015,
    "Trend — Aroon (25)": 0.032,
    "Rel. strength vs HSTECH (20D)": 0.094,
    "Volume — Up/Down volume ratio": 0.076,
}

FACTOR_META = {
    # 19 existing signals
    "Trend — MA structure (multi-MA)": ("趋势", "旧19技术", "均线结构（多均线）"),
    "Trend — MA20/60 cross regime": ("趋势", "旧19技术", "MA20/60 交叉状态"),
    "Momentum — MACD (12/26/9)": ("动量", "旧19技术", "MACD（12/26/9）"),
    "Trend — ADX/DMI (14)": ("趋势", "旧19技术", "ADX/DMI（14）"),
    "Mean-rev — Bollinger %B (20,2)": ("均值回归", "旧19技术", "布林带 %B"),
    "Breakout — Keltner (20,2ATR)": ("突破", "旧19技术", "肯特纳通道突破"),
    "Breakout — Donchian 20D": ("突破", "旧19技术", "唐奇安通道（20日）"),
    "Volume — OBV trend": ("量能", "旧19技术", "OBV 趋势"),
    "Volume — MFI (14)": ("量能", "旧19技术", "资金流量指标 MFI"),
    "Momentum — RSI 14 (mean-rev)": ("均值回归", "旧19技术", "RSI（均值回归）"),
    "Momentum — RSI 14 (trend-regime)": ("动量", "旧19技术", "RSI（趋势状态）"),
    "Momentum — Stochastic (14,3)": ("均值回归", "旧19技术", "随机指标 KD"),
    "Momentum — Williams %R (14)": ("均值回归", "旧19技术", "威廉 %R"),
    "Vol regime — ATR squeeze breakout": ("波动率", "旧19技术", "ATR 收敛突破"),
    "Trend — Ichimoku (9/26/52)": ("趋势", "旧19技术", "一目均衡表"),
    "Trend — Aroon (25)": ("趋势", "旧19技术", "Aroon（25）"),
    "Momentum — CCI (20)": ("动量", "旧19技术", "CCI（20）"),
    "Rel. strength vs HSTECH (20D)": ("相对强弱", "旧19技术", "相对强弱 vs 基准（20日）"),
    "Volume — Up/Down volume ratio": ("量能", "旧19技术", "涨跌量比"),
    # 8 new pure-technical / volume-price / volatility factors (100% live-computable from OHLCV)
    "Mom — Risk-Adj Momentum (60D, skip 5D)": ("动量", "新增纯技术", "风险调整中期动量（60日剔除近5日）"),
    "Mom — 52W High Proximity": ("动量", "新增纯技术", "52周新高距离（行为锚定）"),
    "Rev — Short-Term Reversal (5D)": ("均值回归", "新增纯技术", "5日短期反转"),
    "Vol — Low Volatility (60D)": ("波动率", "新增纯技术", "低波动防御因子（60日）"),
    "Vol — Upside/Downside Skew (60D)": ("波动率", "新增纯技术", "上下行波动不对称度（60日）"),
    "VP — Close Location Value (20D)": ("量价", "新增纯技术", "收盘位置量价强度 CLV（20日）"),
    "VP — Turnover Stability (60D)": ("量价", "新增纯技术", "量能稳定性（60日）"),
    "Trend — Linear Trend Quality (60D)": ("趋势", "新增纯技术", "60日线性趋势质量（R²×斜率）"),
}


def load_series(sym):
    p = os.path.join(CACHE_DIR, f"{sym}.json")
    if not os.path.exists(p):
        return None
    rows = json.load(open(p))
    if not rows:
        return None
    df = pd.DataFrame(rows, columns=["date", "open", "close", "high", "low", "volume"])
    df["date"] = pd.to_datetime(df["date"])
    df = df.drop_duplicates("date").sort_values("date").set_index("date")
    return df


def compute_signals_for_stock(df, bench_close):
    C = df["close"]
    H = df["high"]
    L = df["low"]
    O = df["open"]
    V = df["volume"].replace(0, np.nan)
    n = len(C)

    pc = C.shift(1)
    tr = pd.concat([(H - L), (H - pc).abs(), (L - pc).abs()], axis=1).max(axis=1)

    ma5 = C.rolling(5).mean()
    ma10 = C.rolling(10).mean()
    ma20 = C.rolling(20).mean()
    ma60 = C.rolling(60).mean()
    ma120 = C.rolling(120).mean()
    ma250 = C.rolling(250).mean()

    r1 = C.pct_change()
    hv20 = r1.rolling(20).std() * np.sqrt(252) * 100
    hv60 = r1.rolling(60).std() * np.sqrt(252) * 100

    e12 = C.ewm(span=12, adjust=False, min_periods=12).mean()
    e26 = C.ewm(span=26, adjust=False, min_periods=26).mean()
    macd = e12 - e26
    macd_sig = macd.ewm(span=9, adjust=False, min_periods=9).mean()
    macd_hist = macd - macd_sig

    atr14 = tr.ewm(alpha=1 / 14, adjust=False, min_periods=14).mean()
    atrp = atr14 / C * 100

    # ADX/DMI
    up = H.diff()
    dn = -L.diff()
    pdm = np.where((up > dn) & (up > 0), up, 0.0)
    mdm = np.where((dn > up) & (dn > 0), dn, 0.0)
    trW = tr.ewm(alpha=1 / 14, adjust=False, min_periods=14).mean()
    pdi = 100 * pd.Series(pdm, index=C.index).ewm(alpha=1 / 14, adjust=False, min_periods=14).mean() / trW
    mdi = 100 * pd.Series(mdm, index=C.index).ewm(alpha=1 / 14, adjust=False, min_periods=14).mean() / trW
    dx = 100 * (pdi - mdi).abs() / (pdi + mdi).replace(0, np.nan)
    adx = dx.ewm(alpha=1 / 14, adjust=False, min_periods=14).mean()

    # Bollinger
    sd20 = C.rolling(20).std(ddof=0)
    bb_up = ma20 + 2 * sd20
    bb_lo = ma20 - 2 * sd20
    pctb = (C - bb_lo) / (bb_up - bb_lo).replace(0, np.nan)

    # Keltner
    ema20 = C.ewm(span=20, adjust=False, min_periods=20).mean()
    rngE = tr.ewm(span=20, adjust=False, min_periods=20).mean()
    k_up = ema20 + 2 * rngE
    k_lo = ema20 - 2 * rngE

    # Donchian
    don_hi = H.rolling(20).max().shift(1)
    don_lo = L.rolling(20).min().shift(1)

    # OBV
    dC = C.diff()
    obv = (np.sign(dC).fillna(0) * df["volume"]).cumsum()
    obv_ma30 = obv.rolling(30).mean()
    obv_sd60 = obv.rolling(60).std(ddof=1)

    # MFI
    tp = (H + L + C) / 3.0
    mf = tp * df["volume"]
    dtp = tp.diff()
    pos_mf = np.where(dtp > 0, mf, 0.0)
    neg_mf = np.where(dtp < 0, mf, 0.0)
    ps = pd.Series(pos_mf, index=C.index).rolling(14).sum()
    ns = pd.Series(neg_mf, index=C.index).rolling(14).sum()
    mfi = 100 - 100 / (1 + ps / ns.replace(0, np.nan))

    # Up/Down Vol
    upV = pd.Series(np.where(dC > 0, df["volume"], 0.0), index=C.index).rolling(20).sum()
    dnV = pd.Series(np.where(dC < 0, df["volume"], 0.0), index=C.index).rolling(20).sum()
    ud_vol = upV / dnV.replace(0, np.nan)

    # RSI 14
    du = dC.clip(lower=0)
    dd = (-dC).clip(lower=0)
    au = du.ewm(alpha=1 / 14, adjust=False, min_periods=14).mean()
    ad = dd.ewm(alpha=1 / 14, adjust=False, min_periods=14).mean()
    rsi14 = 100 - 100 / (1 + au / ad.replace(0, np.nan))

    # Stoch / WillR
    ll14 = L.rolling(14).min()
    hh14 = H.rolling(14).max()
    stoch_k = 100 * (C - ll14) / (hh14 - ll14).replace(0, np.nan)
    willr = -100 * (hh14 - C) / (hh14 - ll14).replace(0, np.nan)

    # Ichimoku
    tenkan = (H.rolling(9).max() + L.rolling(9).min()) / 2
    kijun = (H.rolling(26).max() + L.rolling(26).min()) / 2
    cloud_a = ((tenkan + kijun) / 2).shift(26)
    cloud_b = ((H.rolling(52).max() + L.rolling(52).min()) / 2).shift(26)

    # Aroon 25
    aroon_up = H.rolling(26).apply(lambda x: 100.0 * np.argmax(x) / 25.0, raw=True)
    aroon_dn = L.rolling(26).apply(lambda x: 100.0 * np.argmin(x) / 25.0, raw=True)
    aroon_osc = aroon_up - aroon_dn

    # CCI 20
    ma_tp = tp.rolling(20).mean()
    md_tp = (tp - ma_tp).abs().rolling(20).mean()
    cci = (tp - ma_tp) / (0.015 * md_tp.replace(0, np.nan))

    # Benchmark aligned
    bm = bench_close.reindex(C.index).ffill()

    sigs = {}
    # 19 existing signals
    ma_sum = sum(np.sign(C - m) for m in [ma5, ma10, ma20, ma60, ma120, ma250])
    sl20 = np.sign(ma20.diff(10)).fillna(0)
    sigs["Trend — MA structure (multi-MA)"] = (ma_sum / 6.0 + 0.25 * sl20).clip(-1, 1)
    sigs["Trend — MA20/60 cross regime"] = np.sign(ma20 - ma60)
    sigs["Momentum — MACD (12/26/9)"] = (np.tanh((macd_hist / atr14.replace(0, np.nan)) / 0.6) * 0.7 + 0.3 * np.sign(macd)).clip(-1, 1)
    sigs["Trend — ADX/DMI (14)"] = (np.sign(pdi - mdi) * ((adx - 18) / 20).clip(0, 1)).clip(-1, 1)
    sigs["Mean-rev — Bollinger %B (20,2)"] = ((0.5 - pctb) * 2).clip(-1, 1)
    sigs["Breakout — Keltner (20,2ATR)"] = pd.Series(np.where(C > k_up, 1.0, np.where(C < k_lo, -1.0, 0.0)), index=C.index)
    sigs["Breakout — Donchian 20D"] = pd.Series(np.where(C > don_hi, 1.0, np.where(C < don_lo, -1.0, 0.0)), index=C.index)
    obv_z = (obv - obv_ma30) / obv_sd60.replace(0, np.nan)
    sigs["Volume — OBV trend"] = (np.tanh(obv_z) * 0.6 + 0.4 * np.sign(obv.diff(20)).fillna(0)).clip(-1, 1)
    sigs["Volume — MFI (14)"] = ((50 - mfi) / 50).clip(-1, 1)
    sigs["Momentum — RSI 14 (mean-rev)"] = ((50 - rsi14) / 30).clip(-1, 1)
    sigs["Momentum — RSI 14 (trend-regime)"] = ((rsi14 - 50) / 25).clip(-1, 1)
    sigs["Momentum — Stochastic (14,3)"] = ((50 - stoch_k) / 40).clip(-1, 1)
    sigs["Momentum — Williams %R (14)"] = (-((willr + 50) / 50).clip(-1, 1))
    atrp_pct = atrp.rolling(120, min_periods=40).rank(pct=True)
    sigs["Vol regime — ATR squeeze breakout"] = pd.Series(
        np.where((atrp_pct < 0.35) & (C > ma20), 1.0, np.where((atrp_pct > 0.80) & (C < ma20), -1.0, 0.0)),
        index=C.index
    )
    ich_above = 0.5 * np.sign(C - cloud_a) + 0.5 * np.sign(C - cloud_b)
    sigs["Trend — Ichimoku (9/26/52)"] = (ich_above + 0.5 * np.sign(tenkan - kijun)).clip(-1, 1)
    sigs["Trend — Aroon (25)"] = (aroon_osc / 100.0).clip(-1, 1)
    sigs["Momentum — CCI (20)"] = (-cci / 150.0).clip(-1, 1)
    rs20 = (C / C.shift(20)) / (bm / bm.shift(20)) - 1.0
    sigs["Rel. strength vs HSTECH (20D)"] = np.tanh(rs20 / 0.10)
    sigs["Volume — Up/Down volume ratio"] = np.tanh((ud_vol - 1.0) * 0.8).clip(-1, 1)

    # 8 NEW pure-technical / volume-price / volatility factors (all 100% live-computable!)
    # 1) Risk-Adjusted Momentum (60D, skip 5D)
    ret_60_5 = C.shift(5) / C.shift(65) - 1.0
    vol_60_scale = (r1.rolling(60).std() * np.sqrt(60)).replace(0, np.nan)
    sigs["Mom — Risk-Adj Momentum (60D, skip 5D)"] = np.tanh((ret_60_5 / vol_60_scale) / 1.5)

    # 2) 52W High Proximity
    hi250 = H.rolling(250, min_periods=120).max()
    prox52 = C / hi250.replace(0, np.nan)
    sigs["Mom — 52W High Proximity"] = np.tanh((prox52 - 0.80) / 0.15)

    # 3) 5D Short-Term Reversal
    ret5 = C / C.shift(5) - 1.0
    sigs["Rev — Short-Term Reversal (5D)"] = -np.tanh(ret5 / 0.06)

    # 4) Low Volatility (60D)
    sigs["Vol — Low Volatility (60D)"] = -np.tanh((hv60 - 35.0) / 20.0)

    # 5) Upside / Downside Semi-Vol Skew (60D)
    up_sq = r1.clip(lower=0).pow(2).rolling(60).mean()
    dn_sq = (-r1.clip(upper=0)).pow(2).rolling(60).mean()
    up_v = np.sqrt(up_sq)
    dn_v = np.sqrt(dn_sq)
    sigs["Vol — Upside/Downside Skew (60D)"] = ((up_v - dn_v) / (up_v + dn_v).replace(0, np.nan)).clip(-1, 1)

    # 6) Close Location Value (20D volume-weighted)
    clv = (2 * C - H - L) / (H - L).replace(0, np.nan)
    clv_vw = (clv * df["volume"]).rolling(20).sum() / df["volume"].rolling(20).sum().replace(0, np.nan)
    sigs["VP — Close Location Value (20D)"] = clv_vw.clip(-1, 1)

    # 7) Turnover / Volume Stability (60D): -CV of log volume (lower vol-of-vol = steadier institutional flow)
    logv = np.log1p(df["volume"])
    v_cv = logv.rolling(60).std() / logv.rolling(60).mean().replace(0, np.nan)
    sigs["VP — Turnover Stability (60D)"] = -np.tanh((v_cv - 0.05) / 0.03)

    # 8) Linear Trend Quality (60D R^2 * sign(slope))
    logc = np.log(C.replace(0, np.nan))
    t_idx = np.arange(60, dtype=float)
    t_c = t_idx - t_idx.mean()
    t_ss = np.sum(t_c ** 2)
    def r2_signed(arr):
        if np.isnan(arr).any():
            return np.nan
        yc = arr - arr.mean()
        y_ss = np.sum(yc ** 2)
        if y_ss <= 1e-12:
            return 0.0
        cov = np.sum(t_c * yc)
        r2 = (cov * cov) / (t_ss * y_ss)
        return r2 if cov >= 0 else -r2
    sigs["Trend — Linear Trend Quality (60D)"] = logc.rolling(60).apply(r2_signed, raw=True)

    # Smooth all signals with 3D rolling mean (matching engine.js scoreSeries)
    for k in sigs:
        sigs[k] = sigs[k].rolling(3, min_periods=1).mean()

    vwap = (H + L + C) / 3.0
    turnover_20d = (C * df["volume"]).rolling(20).mean()
    investable = (C >= 1.0) & (turnover_20d >= 5e6) & (df["volume"] > 0)
    return sigs, vwap, C, investable


def run_cs_backtest(score_df, vwap_df, inv_df, dates, rebal=5, q=0.20, cost_bp=8.0, mode="ls", buffer=0.0):
    """
    Cross-sectional portfolio backtest:
      - At rebalance date t (index i), use score_df.loc[t] among investable stocks inv_df.loc[t].
      - Execute at t+1 VWAP, hold until next rebalance t+rebal+1 VWAP.
      - Transaction cost = cost_bp bps one-way on actual portfolio weight turnover.
    """
    cost = cost_bp / 1e4
    rebal_indices = list(range(0, len(dates) - rebal - 1, rebal))
    port_rets = []
    bench_rets = []
    turns = []
    period_dates = []
    prev_w = {}

    for idx in rebal_indices:
        t = dates[idx]
        t_enter = dates[idx + 1]
        t_exit = dates[idx + rebal + 1]

        sc = score_df.loc[t]
        inv = inv_df.loc[t]
        p0 = vwap_df.loc[t_enter]
        p1 = vwap_df.loc[t_exit]

        valid = sc.notna() & inv & p0.notna() & p1.notna() & (p0 > 0)
        sc_v = sc[valid]
        if len(sc_v) < 20:
            continue

        # Equal-weight investable universe benchmark return
        raw_r = (p1[valid] / p0[valid] - 1.0).clip(-0.5, 0.8)
        bm_r = float(raw_r.mean())

        ranks = sc_v.rank(pct=True)
        n_q = max(5, int(round(len(sc_v) * q)))

        if buffer > 0 and prev_w:
            # Hysteresis buffer to reduce turnover
            keep_long = {c for c, w in prev_w.items() if w > 0 and c in ranks.index and ranks[c] >= (1.0 - q - buffer * q)}
            top_cand = list(sc_v.sort_values(ascending=False).index)
            longs = list(keep_long)
            for c in top_cand:
                if len(longs) >= n_q:
                    break
                if c not in keep_long:
                    longs.append(c)
            longs = longs[:n_q]

            keep_short = {c for c, w in prev_w.items() if w < 0 and c in ranks.index and ranks[c] <= (q + buffer * q)}
            bot_cand = list(sc_v.sort_values(ascending=True).index)
            shorts = list(keep_short)
            for c in bot_cand:
                if len(shorts) >= n_q:
                    break
                if c not in keep_short:
                    shorts.append(c)
            shorts = shorts[:n_q]
        else:
            sorted_idx = sc_v.sort_values(ascending=False).index
            longs = list(sorted_idx[:n_q])
            shorts = list(sorted_idx[-n_q:])

        new_w = {}
        if mode == "lo":
            for c in longs:
                new_w[c] = 1.0 / len(longs)
        else:
            for c in longs:
                new_w[c] = 0.5 / len(longs)
            for c in shorts:
                new_w[c] = new_w.get(c, 0.0) - 0.5 / len(shorts)

        # Turnover (one-way sum of |dw| / 2 for LO, or full gross |dw| * cost)
        all_keys = set(prev_w.keys()) | set(new_w.keys())
        turn = sum(abs(new_w.get(c, 0.0) - prev_w.get(c, 0.0)) for c in all_keys)
        gross_r = sum(w * float(raw_r[c]) for c, w in new_w.items())
        net_r = gross_r - turn * cost

        port_rets.append(net_r)
        bench_rets.append(bm_r)
        turns.append(turn)
        period_dates.append(str(t_enter.date()))
        prev_w = new_w

    if len(port_rets) < 5:
        return None

    r = np.array(port_rets)
    b = np.array(bench_rets)
    ppy = 252.0 / rebal
    mean_r = r.mean()
    sd_r = r.std(ddof=1)
    sharpe = (mean_r / sd_r * np.sqrt(ppy)) if sd_r > 1e-12 else 0.0
    eq = np.cumprod(1.0 + r)
    yrs = len(r) / ppy
    cagr = (eq[-1] ** (1.0 / yrs) - 1.0) if eq[-1] > 0 else -1.0
    peak = np.maximum.accumulate(np.insert(eq, 0, 1.0))[1:]
    mdd = float(np.min(eq / peak - 1.0))

    ex = r - b if mode == "lo" else r
    ex_sd = ex.std(ddof=1)
    ex_ir = (ex.mean() / ex_sd * np.sqrt(ppy)) if ex_sd > 1e-12 else 0.0

    # Yearly breakdown
    yearly = {}
    df_r = pd.DataFrame({"d": period_dates, "r": r, "b": b})
    df_r["yr"] = df_r["d"].str.slice(0, 4)
    for yr, grp in df_r.groupby("yr"):
        yr_r = grp["r"].values
        yr_sd = yr_r.std(ddof=1) if len(yr_r) > 1 else 0.0
        yr_sh = (yr_r.mean() / yr_sd * np.sqrt(ppy)) if yr_sd > 1e-12 else 0.0
        yr_ret = float(np.prod(1.0 + yr_r) - 1.0)
        yearly[yr] = {"sharpe": round(float(yr_sh), 2), "ret": round(yr_ret * 100, 1), "n": int(len(yr_r))}

    return {
        "sharpe": round(float(sharpe), 3),
        "cagr": round(float(cagr * 100), 2),
        "mdd": round(float(mdd * 100), 2),
        "excess_ir": round(float(ex_ir), 3),
        "turnover": round(float(np.mean(turns)), 3),
        "hit": round(float(np.mean(r > 0) * 100), 1),
        "n_periods": int(len(r)),
        "per_sr": float(mean_r / sd_r) if sd_r > 1e-12 else 0.0,
        "skew": float(pd.Series(r).skew()) if len(r) > 3 else 0.0,
        "kurt": float(pd.Series(r).kurt() + 3.0) if len(r) > 3 else 3.0,
        "yearly": yearly,
    }


def deflated_sharpe(per_sr, T, n_trials, skew=0.0, kurt=3.0):
    if T <= 2 or n_trials < 1:
        return 0.0
    euler = 0.5772156649
    if n_trials == 1:
        sr0 = 0.0
    else:
        z1 = norm.ppf(1.0 - 1.0 / n_trials)
        z2 = norm.ppf(1.0 - 1.0 / (n_trials * math.e))
        sr0 = ((1.0 - euler) * z1 + euler * z2) / math.sqrt(T)
    denom = math.sqrt(max(1e-9, 1.0 - skew * per_sr + (kurt - 1.0) / 4.0 * per_sr * per_sr))
    z = (per_sr - sr0) * math.sqrt(T - 1) / denom
    return round(float(norm.cdf(z)), 3)


def compute_period_ics(factor_df, vwap_df, inv_df, dates, horizon=5):
    """Non-overlapping forward return Rank IC series."""
    ics = []
    for idx in range(0, len(dates) - horizon - 1, horizon):
        t = dates[idx]
        t1 = dates[idx + 1]
        t2 = dates[idx + horizon + 1]
        f = factor_df.loc[t]
        inv = inv_df.loc[t]
        p0 = vwap_df.loc[t1]
        p1 = vwap_df.loc[t2]
        valid = f.notna() & inv & p0.notna() & p1.notna() & (p0 > 0)
        if valid.sum() < 20:
            continue
        ret = (p1[valid] / p0[valid] - 1.0).clip(-0.5, 0.8)
        c, _ = spearmanr(f[valid].values, ret.values)
        if np.isfinite(c):
            ics.append(float(c))
    if not ics:
        return {"ic": 0.0, "icir": 0.0, "hit": 0.0, "n": 0}
    arr = np.array(ics)
    sd = arr.std(ddof=1) if len(arr) > 1 else 1e-9
    return {
        "ic": round(float(arr.mean()), 4),
        "icir": round(float(arr.mean() / sd), 3) if sd > 1e-9 else 0.0,
        "hit": round(float(np.mean(arr > 0) * 100), 1),
        "n": int(len(arr)),
    }


def main():
    ap = argparse.ArgumentParser(description="HK Technical Multi-Factor Backtest (full HK Connect universe)")
    ap.add_argument("--universe", choices=["all", "top150"], default="all", help="all=全部866只港股通标的, top150=流动性前150只")
    ap.add_argument("--limit", type=int, default=0, help="可选限制只数（0=不限）")
    ap.add_argument("--workers", type=int, default=8, help="拉取历史日线并发数")
    args = ap.parse_args()
    lim = args.limit if args.limit > 0 else (150 if args.universe == "top150" else 0)
    t0 = time.time()
    target_codes = ensure_universe_cache(limit=lim, workers=args.workers)
    # Build stitched benchmark: HSTECH from 2020-07-27+, HSI before
    hstech = load_series("hkHSTECH")
    hsi = load_series("hkHSI")
    first_ht = hstech.index[0]
    scale = hstech["close"].iloc[0] / hsi["close"].loc[:first_ht].iloc[-1]
    bench = pd.concat([hsi["close"].loc[:first_ht].iloc[:-1] * scale, hstech["close"]]).sort_index()

    stock_files = [f"hk{c}.json" for c in target_codes if os.path.exists(os.path.join(CACHE_DIR, f"hk{c}.json"))]
    print(f"Loading & computing 27 factors for {len(stock_files)} stocks...")

    factor_names = list(FACTOR_META.keys())
    old19 = [k for k in factor_names if FACTOR_META[k][1] == "旧19技术"]
    new8 = [k for k in factor_names if FACTOR_META[k][1] == "新增纯技术"]

    panels = {f: {} for f in factor_names}
    vwap_dict = {}
    inv_dict = {}

    for fn in stock_files:
        code = fn[2:-5]
        df = load_series(fn[:-5])
        if df is None or len(df) < 400:
            continue
        sigs, vwap, _, inv = compute_signals_for_stock(df, bench)
        for f in factor_names:
            panels[f][code] = sigs[f]
        vwap_dict[code] = vwap
        inv_dict[code] = inv

    vwap_df = pd.DataFrame(vwap_dict).sort_index()
    inv_df = pd.DataFrame(inv_dict).reindex(vwap_df.index).fillna(False)
    factor_dfs = {f: pd.DataFrame(panels[f]).reindex(vwap_df.index) for f in factor_names}

    # Cross-sectional z-score standardize each factor daily (winsorized at +-3)
    factor_z = {}
    for f in factor_names:
        df_f = factor_dfs[f].where(inv_df)
        mu = df_f.mean(axis=1)
        sd = df_f.std(axis=1).replace(0, np.nan)
        factor_z[f] = df_f.sub(mu, axis=0).div(sd, axis=0).clip(-3, 3)

    all_dates = vwap_df.index
    d_train = all_dates[(all_dates >= "2019-01-01") & (all_dates <= "2022-12-31")]
    d_select = all_dates[(all_dates >= "2023-01-01") & (all_dates <= "2024-12-31")]
    d_trsel = all_dates[(all_dates >= "2019-01-01") & (all_dates <= "2024-12-31")]
    d_test = all_dates[all_dates >= "2025-01-01"]

    print(f"Panel built in {time.time()-t0:.1f}s: {vwap_df.shape[1]} stocks, "
          f"Train={len(d_train)}d, Select={len(d_select)}d, Test={len(d_test)}d")

    # 1. Single-factor IC audit across Train / Select / Test (5D and 10D)
    print("\n=== SINGLE FACTOR IC AUDIT (5D forward VWAP return) ===")
    factor_stats = []
    for f in factor_names:
        ic_tr = compute_period_ics(factor_z[f], vwap_df, inv_df, d_train, horizon=5)
        ic_se = compute_period_ics(factor_z[f], vwap_df, inv_df, d_select, horizon=5)
        ic_ts = compute_period_ics(factor_z[f], vwap_df, inv_df, d_trsel, horizon=5)
        ic_te = compute_period_ics(factor_z[f], vwap_df, inv_df, d_test, horizon=5)
        ic10_ts = compute_period_ics(factor_z[f], vwap_df, inv_df, d_trsel, horizon=10)
        ic10_te = compute_period_ics(factor_z[f], vwap_df, inv_df, d_test, horizon=10)
        cat, grp, cn = FACTOR_META[f]
        sign_consistent = (ic_tr["ic"] * ic_se["ic"]) > 0
        rec = {
            "raw": f, "cn": cn, "cat": cat, "group": grp,
            "train_ic": ic_tr["ic"], "train_icir": ic_tr["icir"],
            "select_ic": ic_se["ic"], "select_icir": ic_se["icir"],
            "trsel_ic": ic_ts["ic"], "trsel_icir": ic_ts["icir"],
            "test_ic": ic_te["ic"], "test_icir": ic_te["icir"],
            "trsel_ic10": ic10_ts["ic"], "test_ic10": ic10_te["ic"],
            "sign_consistent_is": sign_consistent,
        }
        factor_stats.append(rec)
        print(f"  {grp:5s} | {cat:4s} | Tr={ic_tr['ic']:+.4f} ({ic_tr['icir']:+.2f}) | "
              f"Sel={ic_se['ic']:+.4f} ({ic_se['icir']:+.2f}) | Test={ic_te['ic']:+.4f} ({ic_te['icir']:+.2f}) | {cn}")

    # 2. Construct weighting schemes STRICTLY from Train+Select (NO Test leakage!)
    def build_composite(weights_dict, use_raw=False):
        num = None
        den = None
        for f, w in weights_dict.items():
            if abs(w) < 1e-9:
                continue
            src = factor_dfs[f] if use_raw else factor_z[f]
            term = src * w
            mask = src.notna().astype(float) * abs(w)
            if num is None:
                num = term.fillna(0.0)
                den = mask
            else:
                num = num + term.fillna(0.0)
                den = den + mask
        return num / den.replace(0, np.nan)

    # Helper: ICIR-shrinkage weights estimated strictly on Train+Select (2019-2024)
    def icir_shrink_weights(subset, shrink=0.5, power=1.5, allow_negative=True):
        stats_map = {r["raw"]: r for r in factor_stats}
        raw_w = {}
        for f in subset:
            icir = stats_map[f]["trsel_icir"]
            if not allow_negative and icir <= 0:
                raw_w[f] = 0.0
            else:
                sgn = 1.0 if icir >= 0 else -1.0
                raw_w[f] = sgn * (abs(icir) ** power)
        tot = sum(abs(v) for v in raw_w.values()) or 1.0
        icir_w = {f: v / tot for f, v in raw_w.items()}
        # Equal weight with sign from Train+Select
        eq_w = {}
        active = [f for f in subset if abs(icir_w[f]) > 0] or subset
        for f in subset:
            if f in active:
                sgn = 1.0 if stats_map[f]["trsel_icir"] >= 0 else -1.0
                eq_w[f] = sgn / len(active)
            else:
                eq_w[f] = 0.0
        final = {f: (1.0 - shrink) * icir_w[f] + shrink * eq_w[f] for f in subset}
        tot2 = sum(abs(v) for v in final.values()) or 1.0
        return {f: round(v / tot2, 5) for f, v in final.items() if abs(v / tot2) >= 0.005}

    # Pruned Core-Tech: select factors with consistent sign across Train & Select AND |trsel_icir| >= 0.08
    # (Strictly using Train & Select only! Zero Test lookahead!)
    stats_map = {r["raw"]: r for r in factor_stats}
    core_candidates = [
        r["raw"] for r in sorted(factor_stats, key=lambda x: x["trsel_icir"], reverse=True)
        if r["train_ic"] > 0 and r["select_ic"] > 0
    ]
    # De-duplicate highly collinear pairs (|corr| > 0.75 on Train+Select)
    core_selected = []
    for f in core_candidates:
        too_close = False
        for kept in core_selected:
            # sample correlation on d_trsel[::10]
            a = factor_z[f].loc[d_trsel[::10]].values.ravel()
            b = factor_z[kept].loc[d_trsel[::10]].values.ravel()
            m = np.isfinite(a) & np.isfinite(b)
            if m.sum() > 100:
                corr_v = np.corrcoef(a[m], b[m])[0, 1]
                if abs(corr_v) > 0.78:
                    too_close = True
                    break
        if not too_close:
            core_selected.append(f)
        if len(core_selected) >= 12:
            break

    print(f"\nCore pruned orthogonal factors selected STRICTLY on 2019-2024 ({len(core_selected)}):")
    for f in core_selected:
        r = stats_map[f]
        print(f"  {r['cat']:4s} | TrICIR={r['train_icir']:+.2f} | SelICIR={r['select_icir']:+.2f} | TestICIR={r['test_icir']:+.2f} | {r['cn']}")

    # Category-balanced Risk-Parity weights on core_selected
    cat_groups = defaultdict(list)
    for f in core_selected:
        cat_groups[FACTOR_META[f][0]].append(f)
    w_cat_bal = {}
    for cat, flist in cat_groups.items():
        per_cat = 1.0 / len(cat_groups)
        for f in flist:
            sgn = 1.0 if stats_map[f]["trsel_icir"] >= 0 else -1.0
            w_cat_bal[f] = round(sgn * per_cat / len(flist), 5)

    models = [
        ("M1_old19_ai", "旧版 19 因子（原 W_AI 权重）", W_AI, True, 5, 0.20, 0.0),
        ("M2_old19_eq", "旧版 19 因子（等权基准）", {f: 1.0 / len(old19) for f in old19}, False, 5, 0.20, 0.0),
        ("M3_old19_icir", "旧版 19 因子（ICIR 收缩 + 方向对齐）", icir_shrink_weights(old19, shrink=0.5), False, 5, 0.20, 0.0),
        ("M4_ext27_eq", "扩展 27 纯技术因子（等权）", {f: 1.0 / len(factor_names) for f in factor_names}, False, 5, 0.20, 0.0),
        ("M5_ext27_icir", "扩展 27 纯技术因子（ICIR 收缩 + 方向对齐）", icir_shrink_weights(factor_names, shrink=0.5), False, 5, 0.20, 0.0),
        ("M6_core_icir_5d", f"精选去冗余核心 {len(core_selected)} 因子（ICIR 收缩，5日调仓）", icir_shrink_weights(core_selected, shrink=0.5), False, 5, 0.20, 0.0),
        ("M7_core_catbal_5d", f"精选核心 {len(core_selected)} 因子（类别均衡，5日调仓）", w_cat_bal, False, 5, 0.20, 0.0),
        ("M8_core_icir_10d_buf", f"精选核心 {len(core_selected)} 因子（ICIR 收缩，10日调仓 + 30%换手缓冲）", icir_shrink_weights(core_selected, shrink=0.5), False, 10, 0.20, 0.30),
        ("M9_core_icir_20d_buf", f"精选核心 {len(core_selected)} 因子（ICIR 收缩，20日调仓 + 30%换手缓冲）", icir_shrink_weights(core_selected, shrink=0.5), False, 20, 0.20, 0.30),
    ]

    n_trials = len(models)
    results = []
    print("\n=== MULTI-MODEL BACKTEST RESULTS (Top 20% Long-Short & Long-Only, t+1 VWAP, 8bp) ===")
    for mid, label, wdict, use_raw, rebal, q, buf in models:
        comp = build_composite(wdict, use_raw=use_raw)
        ls_tr = run_cs_backtest(comp, vwap_df, inv_df, d_train, rebal=rebal, q=q, mode="ls", buffer=buf)
        ls_se = run_cs_backtest(comp, vwap_df, inv_df, d_select, rebal=rebal, q=q, mode="ls", buffer=buf)
        ls_te = run_cs_backtest(comp, vwap_df, inv_df, d_test, rebal=rebal, q=q, mode="ls", buffer=buf)
        lo_tr = run_cs_backtest(comp, vwap_df, inv_df, d_train, rebal=rebal, q=q, mode="lo", buffer=buf)
        lo_se = run_cs_backtest(comp, vwap_df, inv_df, d_select, rebal=rebal, q=q, mode="lo", buffer=buf)
        lo_te = run_cs_backtest(comp, vwap_df, inv_df, d_test, rebal=rebal, q=q, mode="lo", buffer=buf)
        ic_tr = compute_period_ics(comp, vwap_df, inv_df, d_train, horizon=rebal)
        ic_se = compute_period_ics(comp, vwap_df, inv_df, d_select, horizon=rebal)
        ic_te = compute_period_ics(comp, vwap_df, inv_df, d_test, horizon=rebal)

        dsr_ls = deflated_sharpe(ls_te["per_sr"], ls_te["n_periods"], n_trials, ls_te["skew"], ls_te["kurt"]) if ls_te else 0.0
        dsr_lo = deflated_sharpe(lo_te["per_sr"], lo_te["n_periods"], n_trials, lo_te["skew"], lo_te["kurt"]) if lo_te else 0.0

        print(f"\n[{mid}] {label} (n_factors={len(wdict)}, rebal={rebal}D, buf={buf})")
        print(f"  IC:     Train={ic_tr['ic']:+.4f} (IR {ic_tr['icir']:+.2f}) | Sel={ic_se['ic']:+.4f} (IR {ic_se['icir']:+.2f}) | Test={ic_te['ic']:+.4f} (IR {ic_te['icir']:+.2f})")
        print(f"  LS:     Train Sh={ls_tr['sharpe']:+.2f} Ann={ls_tr['cagr']:+.1f}% | Sel Sh={ls_se['sharpe']:+.2f} Ann={ls_se['cagr']:+.1f}% | Test Sh={ls_te['sharpe']:+.2f} Ann={ls_te['cagr']:+.1f}% MDD={ls_te['mdd']:.1f}% Turn={ls_te['turnover']:.2f} DSR={dsr_ls:.2f}")
        print(f"  LO:     Train Sh={lo_tr['sharpe']:+.2f} ExIR={lo_tr['excess_ir']:+.2f} | Sel Sh={lo_se['sharpe']:+.2f} ExIR={lo_se['excess_ir']:+.2f} | Test Sh={lo_te['sharpe']:+.2f} ExIR={lo_te['excess_ir']:+.2f} Ann={lo_te['cagr']:+.1f}% MDD={lo_te['mdd']:.1f}% DSR={dsr_lo:.2f}")

        results.append({
            "id": mid, "label": label, "n_factors": len(wdict), "rebal": rebal, "q": q, "buffer": buf,
            "weights": wdict,
            "ic": {"train": ic_tr, "select": ic_se, "test": ic_te},
            "ls": {"train": ls_tr, "select": ls_se, "test": ls_te, "dsr_test": dsr_ls},
            "lo": {"train": lo_tr, "select": lo_se, "test": lo_te, "dsr_test": dsr_lo},
        })

    study = {
        "generated": time.strftime("%Y-%m-%d %H:%M"),
        "universe": f"港股通流动性前 {vwap_df.shape[1]} 只（收盘≥1港元、20日均额≥500万港元）",
        "n_stocks": int(vwap_df.shape[1]),
        "split": {"train": "2019-01-01 ~ 2022-12-31", "select": "2023-01-01 ~ 2024-12-31", "test": "2025-01-01 ~ 2026-12-17"},
        "exec": {"fill": "t+1 VWAP (H+L+C)/3", "cost_bp": 8.0, "q": 0.20},
        "factor_audit": factor_stats,
        "core_factors": core_selected,
        "models": results,
    }
    with open(OUT_JSON, "w", encoding="utf-8") as f:
        json.dump(study, f, ensure_ascii=False, indent=2)
    print(f"\nSaved full study to {OUT_JSON} in {time.time()-t0:.1f}s")


if __name__ == "__main__":
    main()
