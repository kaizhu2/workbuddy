#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
国家队载体：近 20 个交易日的「日内分时累计资金流」均值曲线。

数据源：新浪 5 分钟 K 线（腾讯 minute 接口只给当日，day 接口只给 5 天，
        新浪 5 分钟 K 线 datalen=1100 可覆盖约 23 个交易日）。

口径与页面日频资金流一致（Chaikin 成交额方向）：
    单根 K 线资金流 = 成交额 × (2×收盘 - 最高 - 最低) / (最高 - 最低)
    当日分时累计资金流 = 从开盘到该分钟的逐根累加（亿元）
对最近 20 个完整交易日按「日内时间点」求均值，得到一条可复用的基准曲线。

输出：ETF/build/intraday_avg.json
  {
    "days": 20, "asof": "YYYY-MM-DD",
    "times": ["09:35", ..., "15:00"],       # 48 个 5 分钟点
    "avg":   [x1, ... x48],                  # 国家队组合 20 日均值（亿元，累计）
    "per_etf": {"sh510300": {"avg":[...], "days":20}, ...}
  }

注意：本脚本不参与每日必跑链路的强校验；失败时 mkdata.py 会回退为上次结果。
"""
import json
import os
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "intraday_avg.json")

# 与 mkdata.py 的 STATE_TEAM 保持一致（21 只）
STATE_TEAM = [
    "sh510050", "sh510210", "sh510300", "sh510310", "sh510330",
    "sh510500", "sh510590", "sh512100", "sh512500", "sz159629",
    "sz159915", "sz159919", "sz159922", "sz159952", "sh563360",
    "sh563800", "sh588000", "sh588080", "sh588090", "sh589000",
    "sz159845",
]

SINA = ("https://quotes.sina.cn/cn/api/openapi.php/CN_MarketDataService.getKLineData"
        "?symbol={code}&scale=5&ma=no&datalen=1100")
UA = {"User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/120 Safari/537.36"}

# A 股 5 分钟 K 线终点（48 个），09:35~11:30 + 13:05~15:00
SLOTS = ([f"{9:02d}:{m:02d}" for m in range(35, 60, 5)] +
         [f"{10:02d}:{m:02d}" for m in range(0, 60, 5)] +
         [f"{11:02d}:{m:02d}" for m in range(0, 35, 5)] +
         [f"{13:02d}:{m:02d}" for m in range(5, 60, 5)] +
         [f"{14:02d}:{m:02d}" for m in range(0, 60, 5)] + ["15:00"])


def fetch_kline(code, retry=3):
    url = SINA.format(code=code)
    for i in range(retry):
        try:
            req = urllib.request.Request(url, headers=UA)
            with urllib.request.urlopen(req, timeout=25) as r:
                txt = r.read().decode("utf-8", "ignore")
            start, end = txt.find("["), txt.rfind("]")
            if start < 0 or end <= start:
                raise ValueError("no json array")
            data = json.loads(txt[start:end + 1])
            if isinstance(data, dict):
                data = data.get("data") or []
            if not isinstance(data, list) or not data:
                raise ValueError("empty kline")
            return data
        except Exception:
            if i == retry - 1:
                return None
            time.sleep(1.2 * (i + 1))
    return None


def day_curve(rows):
    """把某一天的 5 分钟 K 线转成 48 点分时累计资金流（亿元）。

    关键：分母用「当日全局最高/最低」，与日频 Chaikin 口径完全一致——
    收盘时累计值 = 当日成交额 × (2×收盘 − 日高 − 日低)/(日高 − 日低)，
    正好等于 fetch.py 算出的日频 flow，分时曲线因此可与日频数据互相校验。
    """
    parsed = []
    for r in rows:
        try:
            t = str(r["day"])[11:16]
            parsed.append((t, float(r["high"]), float(r["low"]),
                           float(r["close"]), float(r["amount"]) / 1e8))
        except Exception:
            continue
    if not parsed:
        return {}
    H = max(p[1] for p in parsed)
    L = min(p[2] for p in parsed)
    rng = H - L
    out = {}
    cum_amt = 0.0
    prev_close = None
    for t, hi, lo, cl, amt in parsed:
        cum_amt += amt                       # 当日累计成交额（亿元）
        if rng > 0:
            mfm = (2 * cl - H - L) / rng
        else:
            mfm = 0.0 if prev_close is None else (1.0 if cl >= prev_close else -1.0)
        # 与日频/快照口径一致：累计成交额 × 价格位置
        # 这样收盘末点 = 全天成交额 × (2×收盘 − 日高 − 日低)/(日高 − 日低) = 日频 flow
        out[t] = round(cum_amt * max(-1.0, min(1.0, mfm)), 4)
        prev_close = cl
    # 低流动性品种个别分钟无成交，用前值补齐
    last = 0.0
    for s in SLOTS:
        if s in out:
            last = out[s]
        else:
            out[s] = last
    return out


def etf_avg20(code, raw_rows):
    """返回该 ETF 的 20 日分时均值曲线，以及实际使用的天数。"""
    byday = {}
    for r in raw_rows:
        d = str(r.get("day", ""))[:10]
        if len(d) == 10:
            byday.setdefault(d, []).append(r)
    full = []
    for d in sorted(byday):
        cv = day_curve(byday[d])
        if len(cv) >= len(SLOTS) * 0.8:      # 容忍少量缺失分钟
            full.append((d, cv))
    if not full:
        return None, 0
    # 剔除最后一天（可能盘中未收盘），取前 20 个完整日
    full = full[:-1][-20:]
    if not full:
        return None, 0
    avg = [round(sum(cv[s] for _, cv in full) / len(full), 4) for s in SLOTS]
    return avg, len(full)


def main():
    results = {}
    t0 = time.time()
    with ThreadPoolExecutor(max_workers=8) as ex:
        futs = {ex.submit(fetch_kline, c): c for c in STATE_TEAM}
        for fut in as_completed(futs):
            c = futs[fut]
            rows = fut.result()
            if not rows:
                print(f"  ! {c} 分时数据不可用")
                continue
            avg, nd = etf_avg20(c, rows)
            if avg:
                results[c] = {"avg": avg, "days": nd}
                print(f"  {c} 近 {nd} 日完整分时")
            else:
                print(f"  ! {c} 无完整分时日")

    if not results:
        print("ERROR 没有拿到任何分时数据，保留上次结果")
        return 1

    # 组合均值：先按 ETF 求 20 日均值，再横向相加（线性，等价先加后平均）
    combo = [round(sum(v["avg"][i] for v in results.values()), 4) for i in range(len(SLOTS))]
    # 天数取中位数，避免个别低流动性 ETF 把整体拉低
    ds = sorted(v["days"] for v in results.values())
    days = ds[len(ds) // 2]

    out = {
        "generated_at": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        "days": days,
        "n": len(results),
        "times": SLOTS,
        "avg": combo,
        "per_etf": results,
    }
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
    print(f"OK {len(results)} 只 / {days} 日 / {len(SLOTS)} 点 -> {OUT} ({time.time()-t0:.1f}s)")
    print("末点组合 20 日均值:", combo[-1], "亿")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
