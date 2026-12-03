#!/usr/bin/env python3
"""
FX & commodity universe: live quotes + 10y history + systematic backtests.
=========================================================================
    {"fx": [...], "cmd": [...], "bt": {...}, "pf": {...}}

History
  FX          ECB 参考汇率 (frankfurter.dev, daily ~15y)；失败回落到 FRED DEX*
  Commodity   AKShare futures_foreign_hist (外盘主力连续, daily 10y)
  Brent       FRED DCOILBRENTEU
  Carry       各国 3M 利率（OECD / ECB / BoE）− 美国 3M（DTB3）
Live quotes
  Tencent wh<PAIR> / hf_<SYM>

Every backtest number below is produced by re-running this file.
"""
from __future__ import annotations

import json
import math
import os
import time
import warnings
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta

import requests

import backtest as B

warnings.filterwarnings("ignore")

HERE = os.path.dirname(os.path.abspath(__file__))
CACHE = os.path.join(HERE, ".cache", "cmd.json")
CN_CACHE = os.path.join(HERE, ".cache", "cn.json")
FRED = "https://fred.stlouisfed.org/graph/fredgraph.csv"
_fred = requests.Session()
_session = requests.Session()
_session.headers.update({"User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
                                      "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0 Safari/537.36"})
YEARS = int(os.environ.get("BT_YEARS", "15"))

# code, name, en, fred_id, invert, dec, grp, rate_id(本币短端)
FX = [
    ("whEURUSD", "欧元 / 美元", "EURUSD", "DEXUSEU", False, 4, "g10", "ECBDFR"),
    ("whUSDJPY", "美元 / 日元", "USDJPY", "DEXJPUS", False, 2, "g10", "IR3TIB01JPM156N"),
    ("whGBPUSD", "英镑 / 美元", "GBPUSD", "DEXUSUK", False, 4, "g10", "IUDSOIA"),
    ("whUSDCHF", "美元 / 瑞郎", "USDCHF", "DEXSZUS", False, 4, "g10", "IR3TIB01CHM156N"),
    ("whUSDCAD", "美元 / 加元", "USDCAD", "DEXCAUS", False, 4, "g10", "IR3TIB01CAM156N"),
    ("whAUDUSD", "澳元 / 美元", "AUDUSD", "DEXUSAL", False, 4, "g10", "IR3TIB01AUM156N"),
    ("whNZDUSD", "纽元 / 美元", "NZDUSD", "DEXUSNZ", False, 4, "g10", "IR3TIB01NZM156N"),
    ("whUSDCNY", "美元 / 人民币", "USDCNY", "DEXCHUS", False, 4, "asia", "CN_LPR"),
    ("whUSDHKD", "美元 / 港元", "USDHKD", "DEXHKUS", False, 4, "asia", None),
    ("whUSDSGD", "美元 / 新元", "USDSGD", "DEXSIUS", False, 4, "asia", None),
    ("", "美元 / 韩元", "USDKRW", "DEXKOUS", False, 1, "asia", "IR3TIB01KRM156N"),
    ("whEURGBP", "欧元 / 英镑", "EURGBP", "XEURGBP", False, 4, "cross", None),
    ("whUSDTWD", "美元 / 新台币", "USDTWD", "DEXTAUS", False, 2, "asia", None),
    ("", "美元 / 泰铢", "USDTHB", "DEXTHUS", False, 2, "asia", None),
    ("", "美元 / 印度卢比", "USDINR", "DEXINUS", False, 2, "em", None),
    ("", "美元 / 南非兰特", "USDZAR", "DEXSFUS", False, 3, "em", "IR3TIB01ZAM156N"),
    ("", "美元 / 巴西雷亚尔", "USDBRL", "DEXBZUS", False, 3, "em", None),
    ("", "美元 / 墨西哥比索", "USDMXN", "DEXMXUS", False, 3, "em", "IR3TIB01MXM156N"),
]

CMD = [
    ("hf_GC", "COMEX 黄金", "Gold", "ak", "GC", 2, "美元/盎司", 5),
    ("hf_SI", "COMEX 白银", "Silver", "ak", "SI", 3, "美元/盎司", 6),
    ("hf_HG", "COMEX 铜", "Copper", "ak", "HG", 2, "美分/磅", 6),
    ("hf_CL", "WTI 原油", "WTI Crude", "ak", "CL", 2, "美元/桶", 6),
    ("hf_OIL", "布伦特原油", "Brent", "fred", "DCOILBRENTEU", 2, "美元/桶", 6),
    ("hf_NG", "Henry Hub 天然气", "Nat Gas", "ak", "NG", 3, "美元/百万英热", 8),
    ("hf_C", "CBOT 玉米", "Corn", "ak", "C", 1, "美分/蒲式耳", 8),
    ("hf_S", "CBOT 大豆", "Soybean", "ak", "S", 1, "美分/蒲式耳", 8),
    ("hf_W", "CBOT 小麦", "Wheat", "ak", "W", 1, "美分/蒲式耳", 8),
]


# --------------------------------------------------------------------------
def fred_hist(sid, years=YEARS):
    start = (datetime.now() - timedelta(days=365 * years + 40)).strftime("%Y-%m-%d")
    for _ in range(3):
        try:
            r = _fred.get(FRED, params={"id": sid, "cosd": start}, timeout=30)
            if r.status_code != 200:
                return []
            out = []
            for line in r.text.strip().split("\n")[1:]:
                p = line.split(",")
                if len(p) < 2 or p[1] in ("", "."):
                    continue
                try:
                    out.append((p[0], float(p[1])))
                except ValueError:
                    continue
            return out
        except Exception:
            time.sleep(1.2)
    return []


def frank_hist(sym, years=YEARS):
    """ECB 参考汇率（frankfurter.dev）日频，比 FRED H.10 更新更快（T-1）。"""
    start = (datetime.now() - timedelta(days=365 * years)).strftime("%Y-%m-%d")
    end = datetime.now().strftime("%Y-%m-%d")
    for _ in range(2):
        try:
            r = requests.get("https://api.frankfurter.dev/v1/%s..%s" % (start, end),
                             params={"base": "USD", "symbols": sym}, timeout=40)
            if r.status_code != 200:
                time.sleep(1.0)
                continue
            j = r.json()
            out = [(d, float(v[sym])) for d, v in sorted((j.get("rates") or {}).items()) if sym in v]
            if out:
                return out
        except Exception:
            time.sleep(1.2)
    return []


def ak_hist(sym):
    import akshare as ak
    for _ in range(2):
        try:
            df = ak.futures_foreign_hist(symbol=sym)
            out = []
            for _, r in df.iterrows():
                try:
                    out.append((str(r["date"])[:10], float(r["close"])))
                except Exception:
                    continue
            if out:
                return sorted(out)
        except Exception:
            time.sleep(1.5)
    return []


def load(path, default=None):
    try:
        with open(path, encoding="utf-8") as fh:
            return json.load(fh)
    except Exception:
        return default if default is not None else {}


def eq_pairs(h, pnl, step=5):
    v, out = 1.0, []
    for i, r in enumerate(pnl):
        v *= 1 + r
        if i % step == 0:
            out.append([h[i][0], round(v, 4)])
    return out


def bh_pairs(h, step=5):
    base = h[0][1]
    return [[h[i][0], round(h[i][1] / base, 4)] for i in range(0, len(h), step)]


def carry_series(dates, rate_pts, us_pts, invert_note=""):
    """forward-fill monthly policy rates onto daily dates, return diff in pp."""
    if not rate_pts or not us_pts:
        return None
    r = sorted(rate_pts); u = sorted(us_pts)
    out, ri, ui, rv, uv = [], 0, 0, None, None
    for d in dates:
        while ri < len(r) and r[ri][0] <= d:
            rv = r[ri][1]; ri += 1
        while ui < len(u) and u[ui][0] <= d:
            uv = u[ui][1]; ui += 1
        out.append(None if (rv is None or uv is None) else rv - uv)
    return out


# --------------------------------------------------------------------------
def build():
    t0 = time.time()
    cache = load(CACHE, {})
    today = datetime.now().strftime("%Y-%m-%d")

    # ---- FX history ----
    def one_fx(row):
        code, name, en, fid, inv, dec, grp, rate = row
        if en == "EURGBP":
            return en, []
        pts = fred_hist(fid) if fid else []
        if inv:
            pts = [(d, 1.0 / v) for d, v in pts if v]
        return en, pts

    fx_hist = {}
    with ThreadPoolExecutor(max_workers=8) as ex:
        for en, pts in ex.map(one_fx, FX):
            if pts:
                fx_hist[en] = pts
    # FRED H.10 有约 10 天发布滞后，会拖累 20/60 日动量；改用 ECB 日频（T-1）覆盖全序列。
    # 统一用 base=USD 报价，XXX/USD 形态的货币对取倒数，保证口径一致。
    ECB_CCY = {"EURUSD": "EUR", "USDJPY": "JPY", "GBPUSD": "GBP", "USDCHF": "CHF",
               "USDCAD": "CAD", "AUDUSD": "AUD", "NZDUSD": "NZD", "USDCNY": "CNY",
               "USDHKD": "HKD", "USDSGD": "SGD", "USDKRW": "KRW", "USDTHB": "THB",
               "USDINR": "INR", "USDZAR": "ZAR", "USDBRL": "BRL", "USDMXN": "MXN"}
    INV = {"EURUSD", "GBPUSD", "AUDUSD", "NZDUSD"}
    with ThreadPoolExecutor(max_workers=4) as ex:
        got = list(zip(ECB_CCY, ex.map(frank_hist, ECB_CCY.values())))
    for en, pts in got:
        if len(pts) > 600:
            fx_hist[en] = [(d, (1.0 / v) if en in INV else v) for d, v in pts if v]

    if fx_hist.get("EURUSD") and fx_hist.get("GBPUSD"):
        a = dict(fx_hist["EURUSD"])
        fx_hist["EURGBP"] = sorted([(d, a[d] / v) for d, v in fx_hist["GBPUSD"] if d in a])

    # ---- policy rates for carry ----
    rate_ids = sorted({r[7] for r in FX if r[7] and r[7] not in ("CN_LPR",)})
    rates = {}
    with ThreadPoolExecutor(max_workers=8) as ex:
        for sid, pts in zip(rate_ids, ex.map(fred_hist, rate_ids)):
            if pts:
                rates[sid] = pts
    us_rate = fred_hist("DTB3")
    cn = load(CN_CACHE, {})
    if cn.get("ind", {}).get("CN_LPR1Y"):
        rates["CN_LPR"] = [(p[0], p[1]) for p in cn["ind"]["CN_LPR1Y"]["pts"]]

    # ---- commodity history (cache 12h) ----
    cmd_hist, need = {}, []
    for row in CMD:
        ck = "%s|%s" % (row[4], row[3])
        hit = cache.get(ck)
        if hit and hit.get("date") == today and len(hit.get("pts") or []) > 100:
            cmd_hist[row[0]] = [tuple(x) for x in hit["pts"]]
        else:
            need.append(row)

    def one_cmd(row):
        return row[0], row[4], row[3], (ak_hist(row[4]) if row[3] == "ak" else fred_hist(row[4]))

    if need:
        with ThreadPoolExecutor(max_workers=4) as ex:
            for code, sym, src, pts in ex.map(one_cmd, need):
                ck = "%s|%s" % (sym, src)
                if pts:
                    cmd_hist[code] = pts
                    cache[ck] = {"date": today, "pts": [[d, v] for d, v in pts]}
                elif cache.get(ck):
                    cmd_hist[code] = [tuple(x) for x in cache[ck]["pts"]]
        with open(CACHE, "w", encoding="utf-8") as fh:
            json.dump(cache, fh)

    # ---- quotes ----
    codes = [r[0] for r in FX if r[0]] + [r[0] for r in CMD]
    quotes = {}
    try:
        r = _session.get("https://qt.gtimg.cn/q=" + ",".join(codes), timeout=25)
        r.encoding = "gbk"
        for line in r.text.split(";"):
            line = line.strip()
            if not line.startswith("v_") or "=" not in line:
                continue
            key = line[2:line.index("=")]
            body = line[line.index('"') + 1:line.rindex('"')] if '"' in line else ""
            if not body:
                continue
            f = body.split("~") if not key.startswith("hf_") else body.split(",")
            try:
                if key.startswith("hf_"):
                    price, prev, pct = float(f[0]), float(f[7]), float(f[1])
                    ts = (f[12] or "") + " " + (f[6] or "")
                else:
                    price, prev, pct = float(f[3]), float(f[6]), float(f[13])
                    ts = f[5]
                quotes[key] = {"price": price, "prev": prev, "chg": round(price - prev, 6),
                               "pct": round(pct, 3), "time": ts}
            except Exception:
                continue
    except Exception:
        pass

    # ---- assemble ----
    fx, bt = [], {}
    for row in FX:
        code, name, en, fid, inv, dec, grp, rate = row
        h = fx_hist.get(en) or []
        q = quotes.get(code) if code else None
        px = [v for _, v in h]
        item = {
            "code": code, "name": name, "en": en, "dec": dec, "grp": grp,
            "price": round(q["price"], dec) if q else (round(h[-1][1], dec) if h else None),
            "prev": round(q["prev"], dec) if q else (round(h[-2][1], dec) if len(h) > 1 else None),
            "pct": q["pct"] if q else (round((h[-1][1] / h[-2][1] - 1) * 100, 2) if len(h) > 1 and h[-2][1] else None),
            "time": q["time"] if q else (h[-1][0] if h else None),
            "live": bool(q), "pts": B.weekly(h, 180),
        }
        if len(h) > 260:
            item["r20"] = round((px[-1] / px[-21] - 1) * 100, 2)
            item["r60"] = round((px[-1] / px[-61] - 1) * 100, 2)
            item["r120"] = round((px[-1] / px[-121] - 1) * 100, 2)
            item["r250"] = round((px[-1] / px[-251] - 1) * 100, 2)
            live = q["price"] if q else px[-1]
            item["hi52"] = round(max(max(px[-252:]), live), dec)
            item["lo52"] = round(min(min(px[-252:]), live), dec)
            item["pos52"] = round((live - item["lo52"]) / (item["hi52"] - item["lo52"] or 1) * 100, 0)
        fx.append(item)

        if len(h) > 400:
            carry = None
            if rate and rates.get(rate) and us_rate:
                carry = carry_series([d for d, _ in h], rates[rate], us_rate)
            st, pnl = B.run(px, "combo", cost_bp=2.0, extra=carry)
            if st:
                per = {}
                for k in ("tsmom", "ma", "donchian", "value", "carry"):
                    s2, _ = B.run(px, k, cost_bp=2.0, extra=carry)
                    if s2:
                        per[k] = s2
                a, b = B.sig_tsmom(px), B.sig_ma(px)
                c = B.sig_value(px)
                parts = [(a[-1], .35), (b[-1], .25), (c[-1], .15)]
                if carry:
                    parts.append((B.sig_carry(carry)[-1], .25))
                pos = sum(p * w for p, w in parts) / sum(w for _, w in parts)
                bt[en] = {"name": name, "kind": "fx", "combo": st, "per": per,
                          "bh": B.buy_hold(px), "eq": eq_pairs(h, pnl, max(1, len(pnl) // 80)),
                          "bheq": bh_pairs(h, max(1, len(h) // 80)),
                          "pos": round(pos, 2), "carry": (round(carry[-1], 2) if carry and carry[-1] is not None else None),
                          "start": h[0][0], "end": h[-1][0], "cost": 2.0}
        if rate and rates.get(rate) and us_rate and len(h) > 260:
            cc = carry_series([d for d, _ in h], rates[rate], us_rate)
            if cc and cc[-1] is not None:
                fx[-1]["carry"] = round(cc[-1], 2)

    cmd = []
    for row in CMD:
        code, name, en, src, sym, dec, unit, cost = row
        h = cmd_hist.get(code) or []
        q = quotes.get(code)
        px = [v for _, v in h]
        item = {
            "code": code, "name": name, "en": en, "dec": dec, "unit": unit,
            "price": round(q["price"], dec) if q else (round(h[-1][1], dec) if h else None),
            "prev": round(q["prev"], dec) if q else (round(h[-2][1], dec) if len(h) > 1 else None),
            "pct": q["pct"] if q else (round((h[-1][1] / h[-2][1] - 1) * 100, 2) if len(h) > 1 and h[-2][1] else None),
            "time": q["time"] if q else (h[-1][0] if h else None),
            "live": bool(q), "pts": B.weekly(h, 180), "cost": cost,
        }
        if len(h) > 260:
            item["r20"] = round((px[-1] / px[-21] - 1) * 100, 2)
            item["r60"] = round((px[-1] / px[-61] - 1) * 100, 2)
            item["r120"] = round((px[-1] / px[-121] - 1) * 100, 2)
            item["r250"] = round((px[-1] / px[-251] - 1) * 100, 2)
            live = q["price"] if q else px[-1]
            item["hi52"] = round(max(max(px[-252:]), live), dec)
            item["lo52"] = round(min(min(px[-252:]), live), dec)
            item["pos52"] = round((live - item["lo52"]) / (item["hi52"] - item["lo52"] or 1) * 100, 0)
        cmd.append(item)

        if len(h) > 400:
            st, pnl = B.run(px, "combo", cost_bp=cost)
            if st:
                per = {}
                for k in ("tsmom", "ma", "donchian", "value"):
                    s2, _ = B.run(px, k, cost_bp=cost)
                    if s2:
                        per[k] = s2
                a, b, c = B.sig_tsmom(px), B.sig_ma(px), B.sig_value(px)
                pos = (a[-1] * .4 + b[-1] * .3 + c[-1] * .3)
                bt[en] = {"name": name, "kind": "cmd", "combo": st, "per": per,
                          "bh": B.buy_hold(px), "eq": eq_pairs(h, pnl, max(1, len(pnl) // 80)),
                          "bheq": bh_pairs(h, max(1, len(h) // 80)),
                          "pos": round(pos, 2), "start": h[0][0], "end": h[-1][0], "cost": cost}

    # ---- portfolios (date-aligned, equal risk, constant vol scaling) ----
    def rotate(h, cost, kinds=("tsmom", "ma", "donchian", "value"), look=756):
        """月度 walk-forward：用过去 3 年夏普挑一个策略，下个月用它。无未来函数。"""
        px = [v for _, v in h]
        pnls = {}
        for k in kinds:
            st, p = B.run(px, k, cost_bp=cost)
            if p:
                pnls[k] = p
        if not pnls:
            return None
        out, cur = [0.0] * len(px), None
        for i in range(len(px)):
            if i % 21 == 0 and i > look:
                best, bs = None, -9
                for k, p in pnls.items():
                    seg = p[i - look:i]
                    mu = sum(seg) / len(seg)
                    sd = (sum((x - mu) ** 2 for x in seg) / len(seg)) ** .5
                    sh = mu / sd if sd else 0
                    if sh > bs:
                        bs, best = sh, k
                cur = best
            if cur:
                out[i] = pnls[cur][i]
        rv = B.rolling_std(out, 60)
        res = []
        for i, r in enumerate(out):
            lev = 0 if i < 61 or not rv[i - 1] else min(2.0, 0.10 / (rv[i - 1] * math.sqrt(252)))
            res.append(r * lev)
        return B.stats(res), res

    def portfolio(panel, kind, cost, label):
        series = {}
        for code, h in panel.items():
            px = [v for _, v in h]
            extra = None
            rid = RATE_OF.get(code)
            if kind == "carry":
                if not rid or not rates.get(rid) or not us_rate:
                    continue
                extra = carry_series([d for d, _ in h], rates[rid], us_rate)
                if not extra or extra[-1] is None:
                    continue
            if kind == "rotate":
                st, pnl = rotate(h, cost)
            else:
                st, pnl = B.run(px, kind, cost_bp=cost, extra=extra)
            if pnl and st and st["days"] > 800:
                series[code] = dict(zip([d for d, _ in h], pnl))
        if len(series) < 3:
            return None
        dates = sorted(set.intersection(*[set(v) for v in series.values()]))
        agg = [sum(v[d] for v in series.values()) / len(series) for d in dates]
        mu = sum(agg) / len(agg)
        sd = math.sqrt(sum((r - mu) ** 2 for r in agg) / (len(agg) - 1))
        k = 0.10 / (sd * math.sqrt(252)) if sd else 1.0
        out = [r * k for r in agg]
        st = B.stats(out)
        if not st:
            return None
        step = max(1, len(dates) // 80)
        eq, v = [], 1.0
        for i, r in enumerate(out):
            v *= 1 + r
            if i % step == 0:
                eq.append([dates[i], round(v, 4)])
        return {"name": label, "stats": st, "eq": eq, "n": len(series),
                "start": dates[0], "end": dates[-1]}

    RATE_OF = {r[2]: r[7] for r in FX}
    pf = {}
    for key, panel, kind, cost, label in (
        ("fx_carry", {k: v for k, v in fx_hist.items() if len(v) > 600}, "carry", 2.0, "外汇套息 · 多高息空低息"),
        ("fx_trend", {k: v for k, v in fx_hist.items() if len(v) > 600}, "tsmom", 2.0, "外汇趋势 · 12M 动量"),
        ("cmd_trend", {k: v for k, v in cmd_hist.items() if len(v) > 600}, "tsmom", 6.0, "商品趋势 · 12M 动量"),
        ("all_trend", {k: v for k, v in list(fx_hist.items()) + list(cmd_hist.items()) if len(v) > 600}, "tsmom", 4.0, "多资产趋势 · 21 个市场"),
    ):
        r = portfolio(panel, kind, cost, label)
        if r:
            pf[key] = r

    # 策略轮动组合（walk-forward 选策略）
    r = portfolio({k: v for k, v in fx_hist.items() if len(v) > 600}, "rotate", 2.0, "外汇策略轮动 · 月度换策略")
    if r:
        pf["fx_rotate"] = r

    print("markets: %d fx, %d cmd, %d backtests, %d portfolios in %.0fs"
          % (len(fx), len(cmd), len(bt), len(pf), time.time() - t0), flush=True)
    return {"fx": fx, "cmd": cmd, "bt": bt, "pf": pf}


if __name__ == "__main__":
    d = build()
    for k in list(d["bt"])[:6]:
        v = d["bt"][k]
        print("%-10s combo Sharpe %5.2f CAGR %6.2f%% DD %6.1f%% pos %5.2f" %
              (k, v["combo"]["sharpe"], v["combo"]["cagr"], v["combo"]["maxdd"], v["pos"]))
    for k, v in d["pf"].items():
        print(k, v["stats"])
