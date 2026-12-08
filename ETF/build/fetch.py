#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""ETF 看板数据抓取 + 指标计算（第二版）"""
import json, time, math, sys, re, os
import urllib.request
import pandas as pd, numpy as np

UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0 Safari/537.36"}
OUT = os.environ.get("ETF_HOME") or os.path.dirname(os.path.abspath(__file__))
NOW = pd.Timestamp.now(tz="Asia/Shanghai")
TODAY = NOW.strftime("%Y-%m-%d")

def get(url, tries=4, timeout=25, headers=None, enc=None):
    h = dict(UA); h.update(headers or {})
    last = None
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers=h)
            with urllib.request.urlopen(req, timeout=timeout) as r:
                raw = r.read()
            return raw.decode(enc) if enc else raw.decode("utf-8", "ignore")
        except Exception as e:
            last = e
            wait = (10 if "501" in repr(e) else 1.5) * (i + 1)
            time.sleep(wait)
    print("  FAIL", url[:80], repr(last)[:80], file=sys.stderr)
    return None

def tx_kline(code, n=320):
    u = f"https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param={code},day,,,{n},qfq"
    t = get(u, tries=6)
    if not t: return None
    try:
        d = json.loads(t)["data"][code]
    except Exception:
        return None
    rows = d.get("qfqday") or d.get("day") or []
    recs = []
    for r in rows:
        try: recs.append((r[0], float(r[1]), float(r[2]), float(r[3]), float(r[4]), float(r[5])))
        except Exception: continue
    if not recs: return None
    df = pd.DataFrame(recs, columns=["date", "open", "close", "high", "low", "vol"])
    return df.drop_duplicates("date").sort_values("date").reset_index(drop=True)

def sina_kline(code, n=320):
    """腾讯 501/限流时的备用源：新浪日线（成交量单位=股，换算成手）"""
    u = ("https://money.finance.sina.com.cn/quotes_service/api/json_v2.php/CN_MarketData.getKLineData"
         f"?symbol={code}&scale=240&ma=no&datalen={n}")
    t = get(u, tries=3, timeout=20)
    if not t or t.strip() in ("null", "[]", ""):
        return None
    try:
        arr = json.loads(t)
    except Exception:
        return None
    recs = []
    for r in arr:
        try:
            recs.append((r["day"], float(r["open"]), float(r["close"]), float(r["high"]),
                         float(r["low"]), float(r["volume"]) / 100.0))
        except Exception:
            continue
    if not recs:
        return None
    df = pd.DataFrame(recs, columns=["date", "open", "close", "high", "low", "vol"])
    return df.drop_duplicates("date").sort_values("date").reset_index(drop=True)


def curl_get(url, tries=3, timeout=30):
    """urllib 被 Nasdaq 403，改用 curl"""
    import subprocess
    for i in range(tries):
        try:
            p = subprocess.run(["curl", "-sS", "--max-time", str(timeout),
                                "-H", "User-Agent: Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0 Safari/537.36",
                                "-H", "Accept: application/json, text/plain, */*",
                                "-H", "Accept-Language: en-US,en;q=0.9",
                                url], capture_output=True, text=True)
            if p.returncode == 0 and p.stdout.strip().startswith("{"):
                return p.stdout
        except Exception:
            pass
        time.sleep(1.5 * (i + 1))
    print("  FAIL", url[:80], file=sys.stderr)
    return None

def nq_hist(sym, frm="2025-08-01", to=None):
    to = to or time.strftime("%Y-%m-%d")
    u = (f"https://api.nasdaq.com/api/quote/{sym}/historical?assetclass=etf"
         f"&fromdate={frm}&todate={to}&limit=9999")
    t = curl_get(u)
    if not t: return None
    try: rows = json.loads(t)["data"]["tradesTable"]["rows"]
    except Exception: return None
    recs = []
    for r in rows:
        try:
            dt = pd.to_datetime(r["date"]).strftime("%Y-%m-%d")
            f = lambda k: float(str(r[k]).replace(",", "").replace("$", "") or 0)
            recs.append((dt, f("open"), f("close"), f("high"), f("low"), f("volume")))
        except Exception: continue
    if not recs: return None
    df = pd.DataFrame(recs, columns=["date", "open", "close", "high", "low", "vol"])
    return df.drop_duplicates("date").sort_values("date").reset_index(drop=True)

def bn_klines(sym, limit=400):
    u = f"https://data-api.binance.vision/api/v3/klines?symbol={sym}&interval=1d&limit={limit}"
    t = get(u)
    if not t: return None
    try: arr = json.loads(t)
    except Exception: return None
    recs = []
    for k in arr:
        dt = pd.to_datetime(k[0], unit="ms") + pd.Timedelta(hours=8)
        recs.append((dt.strftime("%Y-%m-%d"), float(k[1]), float(k[4]), float(k[2]), float(k[3]), float(k[7])))
    df = pd.DataFrame(recs, columns=["date", "open", "close", "high", "low", "vol"])
    return df.drop_duplicates("date").sort_values("date").reset_index(drop=True)

# ---- 去掉未收盘的部分K线 ----
def trim_partial(df, mkt):
    if df is None or len(df) == 0: return df
    last = df["date"].iloc[-1]
    if last != TODAY: return df
    closed = {"CN": NOW.hour * 60 + NOW.minute >= 15 * 60,
              "HK": NOW.hour * 60 + NOW.minute >= 16 * 60 + 10,
              "US": True, "CRYPTO": NOW.hour * 60 + NOW.minute >= 8 * 60}[mkt]
    return df if closed else df.iloc[:-1]

def enrich(df, mult, fx):
    df = df.copy()
    df["amount"] = df["vol"] * mult * df["close"] / 1e8 * fx       # 亿元人民币
    rng = (df["high"] - df["low"]).replace(0, np.nan)
    mfm = ((df["close"] - df["low"]) - (df["high"] - df["close"])) / rng
    df["flow"] = df["amount"] * mfm.fillna(0).clip(-1, 1)
    df["ret"] = df["close"].pct_change()
    return df

CATS = [
    dict(key="us_btc", name="美股 BTC 相关 ETF", short="美股BTC", mkt="US", bench_mkt="CRYPTO", fx=6.675, mult=1,
         bench=[("BTCUSDT", "BTC 现货 (Binance, 美元)")],
         funds=[("IBIT", "iShares 比特币 ETF"), ("FBTC", "Fidelity 比特币 ETF"), ("BITB", "Bitwise 比特币 ETF"),
                ("ARKB", "ARK 21Shares 比特币"), ("GBTC", "灰度比特币信托"), ("HODL", "VanEck 比特币 ETF"),
                ("BTCO", "Invesco 比特币 ETF")]),
    dict(key="us_gold", name="美股黄金相关 ETF", short="美股黄金", mkt="US", bench_mkt="CRYPTO", fx=6.675, mult=1,
         bench=[("PAXGUSDT", "黄金现货 PAXG (美元/盎司)")],
         funds=[("GLD", "SPDR 黄金 ETF"), ("IAU", "iShares 黄金 ETF"), ("GLDM", "SPDR 迷你黄金"),
                ("GDX", "VanEck 金矿股 ETF"), ("GDXJ", "VanEck 小盘金矿 ETF")]),
    dict(key="a_large", name="A 股宽基 ETF（沪深300 / 上证50 / 上证综指 / A500 / 中证500）", short="A股大盘", mkt="CN", fx=1.0, mult=100,
         bench=[("sh000300", "沪深300"), ("sh000016", "上证50"), ("sh000905", "中证500"), ("sh000001", "上证综指")],
         funds=[("sh510300", "沪深300ETF(华泰柏瑞)"), ("sh510050", "上证50ETF"), ("sh510210", "上证指数ETF"),
                ("sh510330", "沪深300ETF(华夏)"), ("sz159919", "沪深300ETF(嘉实)"),
                ("sh510310", "沪深300ETF(易方达)"), ("sh563360", "A500ETF(华泰柏瑞)"), ("sh563800", "A500ETF(广发)"),
                ("sh510500", "中证500ETF(南方)"), ("sh512500", "中证500ETF(华夏)"),
                ("sz159922", "中证500ETF(嘉实)"), ("sh510590", "中证500ETF(平安)")]),
    dict(key="a_chinext", name="创业板 ETF", short="创业板", mkt="CN", fx=1.0, mult=100,
         bench=[("sz399006", "创业板指"), ("sz399673", "创业板50")],
         funds=[("sz159915", "创业板ETF(易方达)"), ("sz159949", "创业板50ETF"), ("sz159957", "创业板ETF(华夏)"),
                ("sz159948", "创业板ETF(南方)"), ("sz159952", "创业板ETF(广发)")]),
    dict(key="a_star", name="科创板 ETF", short="科创板", mkt="CN", fx=1.0, mult=100,
         bench=[("sh000688", "科创50")],
         funds=[("sh588000", "科创50ETF(华夏)"), ("sh588080", "科创50ETF(易方达)"), ("sh588120", "科创100ETF(国泰)"),
                ("sh588090", "科创50ETF(华泰柏瑞)"), ("sh589000", "科创综指ETF(华夏)"),
                ("sh588060", "科创50ETF(广发)"), ("sh589050", "科创综指ETF(兴业)")]),
    dict(key="a_small", name="A 股小盘股 ETF", short="A股小盘", mkt="CN", fx=1.0, mult=100,
         bench=[("sh000852", "中证1000"), ("sz399303", "国证2000")],
         funds=[("sh512100", "中证1000ETF(南方)"), ("sz159845", "中证1000ETF(华夏)"),
                ("sz159629", "中证1000ETF(富国)"), ("sh563300", "中证2000ETF(华泰柏瑞)"),
                ("sz159531", "中证2000ETF(南方)")]),
    dict(key="a_med", name="A 股医药行业 ETF", short="A股医药", mkt="CN", fx=1.0, mult=100,
         bench=[("sh000933", "中证医药"), ("sz399989", "中证医疗")],
         funds=[("sh512010", "医药ETF(易方达)"), ("sz159929", "医药ETF(汇添富)"),
                ("sh512170", "医疗ETF(华宝)"), ("sz159992", "创新药ETF(银华)"),
                ("sh512290", "生物医药ETF(国泰)")]),
    dict(key="hk_med", name="港股医药行业 ETF", short="港股医药", mkt="HK", fx=1.0, mult=1,
         bench=[("HK_MED", "港股医药等权指数(自建)")],
         funds=[("sh513120", "港股创新药ETF(广发)"), ("sz159892", "恒生医药ETF(华夏)"),
                ("sh513060", "恒生医疗ETF(博时)"), ("sz159615", "恒生生物科技ETF(南方)")]),
    dict(key="a_tech", name="A 股科技 / 半导体 / 芯片 ETF", short="A股芯片", mkt="CN", fx=1.0, mult=100,
         bench=[("sh000685", "科创芯片"), ("sz980017", "国证芯片")],
         funds=[("sh512480", "半导体ETF(国联安)"), ("sz159995", "芯片ETF(华夏)"),
                ("sh512760", "芯片ETF(国泰)"), ("sh588200", "科创芯片ETF(嘉实)"),
                ("sz159813", "半导体ETF(鹏华)"), ("sh561980", "半导体设备ETF(招商)")]),
    dict(key="hk_tech", name="港股科技 / 半导体 / 芯片 ETF", short="港股科技", mkt="HK", fx=1.0, mult=1,
         bench=[("hkHSTECH", "恒生科技指数")],
         funds=[("sh513180", "恒生科技ETF(华夏)"), ("sh513130", "恒生科技ETF(华泰柏瑞)"),
                ("sz159740", "恒生科技ETF(大成)"), ("sh513010", "恒生科技ETF(易方达)"),
                ("sh513380", "恒生科技ETF(广发)")]),
    dict(key="hk_index", name="港股主要指数 ETF（含 A 股对应 ETF）", short="港股指数", mkt="HK", fx=1.0, mult=1,
         bench=[("hkHSI", "恒生指数"), ("hkHSCEI", "恒生中国企业指数")],
         funds=[("hk02800", "盈富基金(恒指)"), ("sh513600", "恒生指数ETF(南方)"), ("hk02828", "恒生中国企业ETF"),
                ("sz159920", "恒生ETF(华夏)"), ("sh513660", "恒生ETF(华夏)"), ("hk03033", "南方恒生科技")]),
]

HK_MED_NAMES = ["hk02269", "hk06160", "hk01801", "hk01093", "hk01177", "hk09926", "hk01530", "hk03692"]

def hk_med_index(n=320):
    dfs = []
    for c in HK_MED_NAMES:
        d = tx_kline(c, n)
        if d is not None and len(d) > 120:
            d = d.set_index("date")["close"]
            dfs.append((d / d.iloc[0]).rename(c))
        time.sleep(0.3)
    if not dfs: return None
    m = pd.concat(dfs, axis=1).dropna()
    s = m.mean(axis=1) * 1000
    df = pd.DataFrame({"date": s.index, "open": s.values, "close": s.values, "high": s.values, "low": s.values, "vol": 0.0})
    return df.reset_index(drop=True)

def main():
    cache = {}
    def kline(code, mkt):
        if code in cache: return cache[code]
        if code == "HK_MED":
            d = hk_med_index()
        elif code.endswith("USDT"):
            d = bn_klines(code)
        elif code[:2] in ("sh", "sz"):
            d = tx_kline(code)
            if d is None:
                d = sina_kline(code)                    # 腾讯限流/501 时切新浪
        elif code[:2] == "hk":
            d = tx_kline(code)
        else:
            d = nq_hist(code)
        if d is not None and code != "HK_MED":
            d = trim_partial(d, mkt)
        cache[code] = d
        time.sleep(0.8)
        return d

    out = {"generated_at": NOW.strftime("%Y-%m-%d %H:%M:%S"), "tz": "Asia/Shanghai",
           "fx": {"USDCNY": 6.675, "HKDCNY": round(6.675 / 7.836662, 4)}, "cats": []}

    for c in CATS:
        print("==", c["name"], flush=True)
        funds = []
        for code, label in c["funds"]:
            df = kline(code, c["mkt"])
            if df is None or len(df) < 60:
                print("   skip", code, flush=True); continue
            mult = 100.0 if code[:2] in ("sh", "sz") else 1.0     # A股ETF成交量单位=手
            d = enrich(df, mult, c["fx"]).tail(250).reset_index(drop=True)
            last = d.iloc[-1]
            funds.append(dict(code=code, label=label,
                              series=[[r.date, round(r.close, 4), round(r.flow, 3), round(r.amount, 4)] for r in d.itertuples()],
                              px=round(float(last.close), 4),
                              chg1=round(float(last.ret) * 100, 2) if pd.notna(last.ret) else 0.0,
                              flow1=round(float(last.flow), 2),
                              flow5=round(float(d["flow"].tail(5).sum()), 2),
                              flow20=round(float(d["flow"].tail(20).sum()), 2),
                              flow60=round(float(d["flow"].tail(60).sum()), 2),
                              amt20=round(float(d["amount"].tail(20).mean()), 2),
                              last_date=str(last.date)))
            print(f"   {code:10s} {label[:16]:18s} n={len(d)} px={last.close:.3f} f1={last.flow:8.2f} f20={d['flow'].tail(20).sum():9.2f}", flush=True)

        benches = []
        for code, label in c["bench"]:
            df = kline(code, c.get("bench_mkt", c["mkt"]))
            if df is None or len(df) < 60:
                print("   bench skip", code, flush=True); continue
            d = df.tail(250).reset_index(drop=True)
            benches.append(dict(code=code, label=label,
                                series=[[r.date, round(r.close, 4)] for r in d.itertuples()],
                                px=round(float(d["close"].iloc[-1]), 2),
                                last_date=str(d["date"].iloc[-1])))
            print(f"   bench {code:10s} {label[:16]:18s} n={len(d)} px={d['close'].iloc[-1]:.2f}", flush=True)
        out["cats"].append(dict(key=c["key"], name=c["name"], short=c["short"], mkt=c["mkt"],
                                funds=funds, bench=benches))
        json.dump(out, open(f"{OUT}/raw.json", "w"), ensure_ascii=False)
        time.sleep(0.6)

    # 实时快照
    live = {}
    q = get("https://qt.gtimg.cn/q=sh000001,sh000300,sz399006,sh000688,hkHSI,hkHSTECH,usSPY,usIBIT", enc="gbk")
    if q:
        for line in q.split(";"):
            m = re.match(r'v_(\w+)="(.*)"', line.strip())
            if m:
                f = m.group(2).split("~")
                if len(f) > 32:
                    live[m.group(1)] = dict(name=f[1], px=f[3], chg=f[31], pct=f[32])
    b = get("https://data-api.binance.vision/api/v3/ticker/24hr?symbol=BTCUSDT")
    if b:
        try:
            j = json.loads(b)
            live["BTCUSDT"] = dict(name="BTC/USDT", px=j["lastPrice"], pct=j["priceChangePercent"])
        except Exception: pass
    out["live"] = live
    json.dump(out, open(f"{OUT}/raw.json", "w"), ensure_ascii=False)
    print("saved", len(out["cats"]), "live", len(live))

if __name__ == "__main__":
    main()
