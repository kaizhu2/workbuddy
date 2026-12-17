#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""ETF 看板数据抓取 + 指标计算（第三版：多源兜底 + 动态汇率 + 扩展 A股/港股/中美黄金/美股Top50/BTC）"""
import json, time, math, sys, re, os
import urllib.request
import urllib.parse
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

def yahoo_hist(sym, rng="14mo"):
    """美股 ETF / 指数主力数据源：Yahoo Finance Chart API（稳定支持 IBIT 等及指数 ^GSPC/^NDX）"""
    qsym = urllib.parse.quote(sym, safe="")
    u = f"https://query1.finance.yahoo.com/v8/finance/chart/{qsym}?range={rng}&interval=1d"
    t = get(u, tries=4, timeout=25)
    if not t:
        return None
    try:
        j = json.loads(t)
        res = j["chart"]["result"][0]
        ts = res.get("timestamp") or []
        q = res["indicators"]["quote"][0]
        opens, closes, highs, lows, vols = (
            q.get("open", []), q.get("close", []), q.get("high", []),
            q.get("low", []), q.get("volume", [])
        )
    except Exception:
        return None
    recs = []
    for i, sec in enumerate(ts):
        try:
            o, c, h, l = opens[i], closes[i], highs[i], lows[i]
            v = vols[i] if i < len(vols) and vols[i] is not None else 0.0
            if None in (o, c, h, l):
                continue
            dt = pd.to_datetime(sec, unit="s", utc=True).tz_convert("America/New_York").strftime("%Y-%m-%d")
            recs.append((dt, float(o), float(c), float(h), float(l), float(v)))
        except Exception:
            continue
    if not recs:
        return None
    df = pd.DataFrame(recs, columns=["date", "open", "close", "high", "low", "vol"])
    return df.drop_duplicates("date", keep="last").sort_values("date").reset_index(drop=True)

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
    """美股 ETF 备用数据源：Nasdaq 官方历史行情"""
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

def fetch_fx_rates():
    """实时获取 USD/CNY 与 HKD/CNY 汇率，失败时使用合理兜底值"""
    usdcny, hkdcny = 6.70, 0.855
    for sym, key in [("CNY=X", "usd"), ("HKDCNY=X", "hkd")]:
        df = yahoo_hist(sym, rng="10d")
        if df is not None and len(df) > 0:
            val = float(df["close"].iloc[-1])
            if key == "usd" and 5.5 < val < 8.5:
                usdcny = round(val, 4)
            elif key == "hkd" and 0.7 < val < 1.1:
                hkdcny = round(val, 4)
    return usdcny, hkdcny

# ---- 去掉未收盘的部分K线 ----
def trim_partial(df, mkt):
    if df is None or len(df) == 0: return df
    last = df["date"].iloc[-1]
    if last != TODAY: return df
    closed = {"CN": NOW.hour * 60 + NOW.minute >= 15 * 60,
              "HK": NOW.hour * 60 + NOW.minute >= 16 * 60 + 10,
              "US": True, "GOLD": NOW.hour * 60 + NOW.minute >= 15 * 60,
              "BTC": True, "CRYPTO": NOW.hour * 60 + NOW.minute >= 8 * 60}.get(mkt, True)
    return df if closed else df.iloc[:-1]

def enrich(df, mult, fx):
    df = df.copy()
    df["amount"] = df["vol"] * mult * df["close"] / 1e8 * fx       # 亿元人民币
    rng = (df["high"] - df["low"]).replace(0, np.nan)
    mfm = ((df["close"] - df["low"]) - (df["high"] - df["close"])) / rng
    df["flow"] = df["amount"] * mfm.fillna(0).clip(-1, 1)
    df["ret"] = df["close"].pct_change()
    return df

# ================= 类别定义 =================
# 注意：国家队 ETF（21只，见 mkdata.py STATE_TEAM）的标签与成分股保持原样不变！
# 市场归属（mkt）：CN(A股) / HK(港股) / US(美股前50大股票ETF) / GOLD(中美黄金ETF) / BTC(比特币ETF)
CATS = [
    # ---------- 1. BTC ETF（独立页面 btc.html）----------
    dict(key="us_btc", name="美股现货比特币 ETF", short="比特币ETF", mkt="BTC", bench_mkt="CRYPTO",
         bench=[("BTCUSDT", "BTC 现货 (Binance, 美元)")],
         funds=[("IBIT", "iShares 比特币 ETF"), ("FBTC", "Fidelity 比特币 ETF"), ("GBTC", "灰度比特币信托"),
                ("BTC", "灰度迷你比特币信托"), ("BITB", "Bitwise 比特币 ETF"), ("ARKB", "ARK 21Shares 比特币"),
                ("HODL", "VanEck 比特币 ETF"), ("EZBC", "富兰克林比特币 ETF"), ("BRRR", "CoinShares 比特币 ETF"),
                ("BTCO", "Invesco 比特币 ETF")]),

    # ---------- 2. 黄金 ETF（独立页面 gold.html，覆盖中国 + 美国市场）----------
    dict(key="cn_gold", name="中国市场黄金与黄金股 ETF", short="中国黄金", mkt="GOLD", bench_mkt="CN",
         bench=[("sh518880", "华安黄金ETF(跟踪SGE Au9999)"), ("PAXGUSDT", "国际黄金现货 PAXG (美元/盎司)")],
         funds=[("sh518880", "黄金ETF(华安)"), ("sz159937", "黄金ETF基金(博时)"), ("sz159934", "黄金ETF(易方达)"),
                ("sh518800", "黄金基金ETF(国泰)"), ("sh518850", "黄金ETF(华夏)"), ("sh518660", "黄金ETF(工银)"),
                ("sh518680", "金ETF(富国)"), ("sh517520", "黄金股ETF(永赢)"), ("sz159562", "黄金股ETF(华夏)")]),
    dict(key="us_gold", name="美国市场黄金与金矿股 ETF", short="美股黄金", mkt="GOLD", bench_mkt="CRYPTO",
         bench=[("PAXGUSDT", "黄金现货 PAXG (美元/盎司)"), ("GC=F", "COMEX 黄金期货 (美元/盎司)")],
         funds=[("GLD", "SPDR 黄金 ETF"), ("IAU", "iShares 黄金 ETF"), ("GLDM", "SPDR 迷你黄金"),
                ("SGOL", "abrdn 实物黄金 ETF"), ("IAUM", "iShares 微型黄金 ETF"), ("AAAU", "高盛实物黄金 ETF"),
                ("GDX", "VanEck 金矿股 ETF"), ("GDXJ", "VanEck 小盘金矿 ETF")]),

    # ---------- 3. 美股股票 ETF（独立页面 us.html，严格涵盖美股前 50 大股票类 ETF）----------
    dict(key="us_core", name="美股核心大盘宽基 ETF（标普500 / 全市场 / 道指）", short="美股宽基", mkt="US",
         bench=[("^GSPC", "标普500指数"), ("^DJI", "道琼斯工业指数")],
         funds=[("VOO", "Vanguard 标普500 ETF"), ("IVV", "iShares 核心标普500"), ("SPY", "SPDR 标普500 ETF"),
                ("VTI", "Vanguard 全美股市 ETF"), ("SPYM", "SPDR 组合标普500"), ("RSP", "Invesco 等权标普500"),
                ("ITOT", "iShares 核心全美股市"), ("SCHX", "Schwab 美国大盘 ETF"), ("VV", "Vanguard 美国大盘 ETF"),
                ("IWB", "iShares 罗素1000 ETF"), ("DIA", "SPDR 道琼斯工业 ETF"), ("SCHB", "Schwab 全美宽基 ETF")]),
    dict(key="us_growth", name="美股科技与成长 ETF（纳指100 / 科技 / 半导体 / 成长）", short="美股成长", mkt="US",
         bench=[("^NDX", "纳斯达克100指数"), ("SMH", "VanEck 半导体指数")],
         funds=[("QQQ", "Invesco 纳指100 ETF"), ("VUG", "Vanguard 美国成长 ETF"), ("VGT", "Vanguard 信息技术 ETF"),
                ("IWF", "iShares 罗素1000成长"), ("XLK", "SPDR 科技板块 ETF"), ("QQQM", "Invesco 迷你纳指100"),
                ("IVW", "iShares 标普500成长"), ("SCHG", "Schwab 大盘成长 ETF"), ("SMH", "VanEck 半导体 ETF"),
                ("SPYG", "SPDR 组合标普成长"), ("QUAL", "iShares MSCI美国质量")]),
    dict(key="us_value", name="美股价值、红利与防御行业 ETF（价值 / 红利 / 金融 / 医疗）", short="美股价值", mkt="US",
         bench=[("VTV", "Vanguard 美国价值基准"), ("SCHD", "Schwab 美国红利基准")],
         funds=[("VTV", "Vanguard 美国价值 ETF"), ("SCHD", "Schwab 美国红利股 ETF"), ("VIG", "Vanguard 红利增长 ETF"),
                ("IWD", "iShares 罗素1000价值"), ("VYM", "Vanguard 高股息 ETF"), ("XLF", "SPDR 金融板块 ETF"),
                ("IVE", "iShares 标普500价值"), ("XLV", "SPDR 医疗保健 ETF"), ("JEPI", "摩根大通股票溢价收益"),
                ("DGRO", "iShares 核心红利增长")]),
    dict(key="us_smid", name="美股中小盘广度 ETF（标普中盘 / 小盘 / 罗素2000）", short="美股中小盘", mkt="US",
         bench=[("^RUT", "罗素2000指数"), ("IJH", "标普400中盘基准")],
         funds=[("IJH", "iShares 核心标普中盘"), ("VO", "Vanguard 美国中盘 ETF"), ("IJR", "iShares 核心标普小盘"),
                ("VB", "Vanguard 美国小盘 ETF"), ("IWM", "iShares 罗素2000 ETF"), ("IWR", "iShares 罗素中盘 ETF"),
                ("DFAC", "Dimensional 核心股票2")]),
    dict(key="us_intl", name="美股挂牌全球与非美股票 ETF（发达市场 / 新兴市场 / 全球）", short="美股全球", mkt="US",
         bench=[("VXUS", "Vanguard 全球除美股市"), ("IEMG", "MSCI 新兴市场基准")],
         funds=[("VEA", "Vanguard 发达市场 ETF"), ("IEFA", "iShares 核心MSCI发达"), ("VXUS", "Vanguard 全球除美 ETF"),
                ("IEMG", "iShares 核心新兴市场"), ("VWO", "Vanguard 新兴市场 ETF"), ("VT", "Vanguard 全球股市 ETF"),
                ("EFA", "iShares MSCI EAFE"), ("SCHF", "Schwab 国际发达股票"), ("VEU", "Vanguard 全球除美大中盘"),
                ("IXUS", "iShares 核心国际总股")]),

    # ---------- 4. A股 ETF（cn.html，保留国家队 21 只原样，扩充大规模宽基与核心行业）----------
    dict(key="a_large", name="A 股宽基 ETF（沪深300 / 上证50 / 上证综指 / A500 / 中证500 / 深100）", short="A股大盘", mkt="CN",
         bench=[("sh000300", "沪深300"), ("sh000016", "上证50"), ("sh000905", "中证500"), ("sh000001", "上证综指")],
         funds=[("sh510300", "沪深300ETF(华泰柏瑞)"), ("sh510050", "上证50ETF"), ("sh510210", "上证指数ETF"),
                ("sh510330", "沪深300ETF(华夏)"), ("sz159919", "沪深300ETF(嘉实)"),
                ("sh510310", "沪深300ETF(易方达)"), ("sh563360", "A500ETF(华泰柏瑞)"), ("sh563800", "A500ETF(广发)"),
                ("sh510500", "中证500ETF(南方)"), ("sh512500", "中证500ETF(华夏)"),
                ("sz159922", "中证500ETF(嘉实)"), ("sh510590", "中证500ETF(平安)"),
                ("sz159338", "中证A500ETF(国泰)"), ("sh512050", "A500ETF(华夏)"), ("sz159901", "深证100ETF(易方达)")]),
    dict(key="a_chinext", name="创业板 ETF", short="创业板", mkt="CN",
         bench=[("sz399006", "创业板指"), ("sz399673", "创业板50")],
         funds=[("sz159915", "创业板ETF(易方达)"), ("sz159949", "创业板50ETF"), ("sz159957", "创业板ETF(华夏)"),
                ("sz159948", "创业板ETF(南方)"), ("sz159952", "创业板ETF(广发)")]),
    dict(key="a_star", name="科创板 ETF", short="科创板", mkt="CN",
         bench=[("sh000688", "科创50")],
         funds=[("sh588000", "科创50ETF(华夏)"), ("sh588080", "科创50ETF(易方达)"), ("sh588120", "科创100ETF(国泰)"),
                ("sh588090", "科创50ETF(工银瑞信)"), ("sh589000", "科创综指ETF(华夏)"),
                ("sh588060", "科创50ETF(广发)"), ("sh589050", "科创综指ETF(兴业)")]),
    dict(key="a_small", name="A 股小盘股 ETF", short="A股小盘", mkt="CN",
         bench=[("sh000852", "中证1000"), ("sz399303", "国证2000")],
         funds=[("sh512100", "中证1000ETF(南方)"), ("sz159845", "中证1000ETF(华夏)"),
                ("sz159629", "中证1000ETF(富国)"), ("sh563300", "中证2000ETF(华泰柏瑞)"),
                ("sz159531", "中证2000ETF(南方)")]),
    dict(key="a_tech", name="A 股科技 / 芯片 / 通信 / AI ETF", short="A股科技", mkt="CN",
         bench=[("sh000685", "科创芯片"), ("sz980017", "国证芯片")],
         funds=[("sh512480", "半导体ETF(国联安)"), ("sz159995", "芯片ETF(华夏)"),
                ("sh512760", "芯片ETF(国泰)"), ("sh588200", "科创芯片ETF(嘉实)"),
                ("sz159813", "半导体ETF(鹏华)"), ("sh561980", "半导体设备ETF(招商)"),
                ("sh515880", "通信ETF(国泰)"), ("sh515050", "通信ETF(华夏)"), ("sz159819", "人工智能ETF(易方达)")]),
    dict(key="a_div", name="A 股红利与低波防御 ETF", short="A股红利", mkt="CN",
         bench=[("sh000922", "中证红利")],
         funds=[("sh510880", "红利ETF(华泰柏瑞)"), ("sh512890", "红利低波ETF(华泰柏瑞)"),
                ("sh515180", "红利ETF(易方达)"), ("sh515080", "中证红利ETF(招商)")]),
    dict(key="a_fin", name="A 股金融与券商银行 ETF", short="A股金融", mkt="CN",
         bench=[("sz399975", "中证全指证券"), ("sz399986", "中证银行")],
         funds=[("sh512880", "证券ETF(国泰)"), ("sh512000", "券商ETF(华宝)"),
                ("sh512800", "银行ETF(华宝)"), ("sh510230", "金融ETF(国泰)")]),
    dict(key="a_cons", name="A 股消费与资源周期 ETF", short="A股消费周期", mkt="CN",
         bench=[("sh000932", "中证消费"), ("sh000819", "中证有色金属")],
         funds=[("sh512690", "酒ETF(鹏华)"), ("sz159928", "消费ETF(汇添富)"), ("sh515170", "食品饮料ETF(华夏)"),
                ("sh515220", "煤炭ETF(国泰)"), ("sh512400", "有色金属ETF(南方)"), ("sz159870", "化工ETF(鹏华)"),
                ("sh512660", "军工ETF(国泰)"), ("sh515790", "光伏ETF(华泰柏瑞)")]),
    dict(key="a_med", name="A 股医药行业 ETF", short="A股医药", mkt="CN",
         bench=[("sh000933", "中证医药"), ("sz399989", "中证医疗")],
         funds=[("sh512010", "医药ETF(易方达)"), ("sz159929", "医药ETF(汇添富)"),
                ("sh512170", "医疗ETF(华宝)"), ("sz159992", "创新药ETF(银华)"),
                ("sh512290", "生物医药ETF(国泰)")]),

    # ---------- 5. 港股 ETF（hk.html，修正 hk03033 归类、修复 HKD 汇率、扩充红利与互联网龙头）----------
    dict(key="hk_index", name="港股主要指数与金融 ETF（本地 + 跨境）", short="港股指数", mkt="HK",
         bench=[("hkHSI", "恒生指数"), ("hkHSCEI", "恒生中国企业指数")],
         funds=[("hk02800", "盈富基金(恒指)"), ("hk02828", "恒生中国企业ETF"), ("sh513600", "恒生指数ETF(南方)"),
                ("sz159920", "恒生ETF(华夏)"), ("sh513660", "沪港通恒生ETF(华夏)"),
                ("sh513090", "香港证券ETF(易方达)"), ("sh513190", "港股通金融ETF(华夏)")]),
    dict(key="hk_tech", name="港股科技与互联网 ETF（含本地恒科 + 跨境中概）", short="港股科技", mkt="HK",
         bench=[("hkHSTECH", "恒生科技指数")],
         funds=[("hk03033", "南方恒生科技(港)"), ("hk03067", "安硕恒生科技(港)"), ("hk03032", "恒生科技ETF(港)"),
                ("sh513180", "恒生科技ETF(华夏)"), ("sh513130", "恒生科技ETF(华泰柏瑞)"),
                ("sz159740", "恒生科技ETF(大成)"), ("sh513010", "恒生科技ETF(易方达)"),
                ("sh513380", "恒生科技ETF(广发)"), ("sh513050", "中概互联网ETF(易方达)"),
                ("sh513330", "恒生互联网ETF(华夏)"), ("sz159792", "港股通互联网ETF(富国)"),
                ("sz159636", "港股通科技30ETF(工银)")]),
    dict(key="hk_div", name="港股高股息红利 ETF", short="港股红利", mkt="HK",
         bench=[("hkHSI", "恒生指数")],
         funds=[("sh513530", "港股通红利ETF(华泰柏瑞)"), ("sh513630", "港股低波红利ETF(摩根)"),
                ("hk03110", "GX恒生高股息率ETF(港)")]),
    dict(key="hk_med", name="港股医药与创新药 ETF", short="港股医药", mkt="HK",
         bench=[("HK_MED", "港股医药等权指数(自建)")],
         funds=[("sh513120", "港股创新药ETF(广发)"), ("sz159316", "港股通创新药ETF(易方达)"),
                ("sz159892", "恒生医药ETF(华夏)"), ("sh513060", "恒生医疗ETF(博时)"),
                ("sz159615", "恒生生物科技ETF(南方)"), ("hk03069", "华夏恒生生科(港)")]),
]

HK_MED_NAMES = ["hk02269", "hk06160", "hk01801", "hk01093", "hk01177", "hk09926", "hk01530", "hk03692"]

def hk_med_index(n=320):
    dfs = []
    for c in HK_MED_NAMES:
        d = tx_kline(c, n)
        if d is not None and len(d) > 120:
            d = d.set_index("date")["close"]
            dfs.append((d / d.iloc[0]).rename(c))
        time.sleep(0.25)
    if not dfs: return None
    m = pd.concat(dfs, axis=1).dropna()
    s = m.mean(axis=1) * 1000
    df = pd.DataFrame({"date": s.index, "open": s.values, "close": s.values, "high": s.values, "low": s.values, "vol": 0.0})
    return df.reset_index(drop=True)

def main():
    usdcny, hkdcny = fetch_fx_rates()
    print(f"FX rates: USDCNY={usdcny}, HKDCNY={hkdcny}", flush=True)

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
            # 美股 ETF / 指数：Yahoo Finance 优先，失败时回退 Nasdaq API
            d = yahoo_hist(code)
            if (d is None or len(d) < 60) and not code.startswith("^") and "=" not in code:
                d2 = nq_hist(code)
                if d2 is not None and (d is None or len(d2) > len(d)):
                    d = d2
        if d is not None and code != "HK_MED":
            eff_mkt = "CN" if code[:2] in ("sh", "sz") else ("HK" if code[:2] == "hk" else mkt)
            d = trim_partial(d, eff_mkt)
        cache[code] = d
        time.sleep(0.25 if code[:2] not in ("sh", "sz", "hk") else 0.35)
        return d

    def code_fx(code):
        """按单只 ETF 挂牌交易所动态决定折算人民币汇率，修复港股本地 ETF 未按 HKDCNY 折算的问题"""
        if code[:2] in ("sh", "sz"):
            return 1.0
        if code[:2] == "hk":
            return hkdcny
        return usdcny

    out = {"generated_at": NOW.strftime("%Y-%m-%d %H:%M:%S"), "tz": "Asia/Shanghai",
           "fx": {"USDCNY": usdcny, "HKDCNY": hkdcny}, "cats": []}

    for c in CATS:
        print("==", c["name"], flush=True)
        funds = []
        for code, label in c["funds"]:
            df = kline(code, c["mkt"])
            if df is None or len(df) < 60:
                print("   skip", code, flush=True); continue
            mult = 100.0 if code[:2] in ("sh", "sz") else 1.0     # A股ETF成交量单位=手
            fx = code_fx(code)
            d = enrich(df, mult, fx).tail(250).reset_index(drop=True)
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
            print(f"   {code:10s} {label[:18]:18s} fx={fx:.3f} n={len(d)} px={last.close:.3f} f1={last.flow:8.2f} f20={d['flow'].tail(20).sum():9.2f}", flush=True)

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
            print(f"   bench {code:10s} {label[:18]:18s} n={len(d)} px={d['close'].iloc[-1]:.2f}", flush=True)
        out["cats"].append(dict(key=c["key"], name=c["name"], short=c["short"], mkt=c["mkt"],
                                funds=funds, bench=benches))
        json.dump(out, open(f"{OUT}/raw.json", "w"), ensure_ascii=False)
        time.sleep(0.3)

    # 实时快照
    live = {}
    q = get("https://qt.gtimg.cn/q=sh000001,sh000300,sz399006,sh000688,hkHSI,hkHSTECH,usSPY,usQQQ,usGLD,usIBIT", enc="gbk")
    if q:
        for line in q.split(";"):
            m = re.match(r'v_(\w+)="(.*)"', line.strip())
            if m:
                f = m.group(2).split("~")
                if len(f) > 32:
                    live[m.group(1)] = dict(name=f[1], px=f[3], chg=f[31], pct=f[32])
    for sym, label in [("BTCUSDT", "BTC/USDT"), ("PAXGUSDT", "黄金 PAXG")]:
        b = get(f"https://data-api.binance.vision/api/v3/ticker/24hr?symbol={sym}")
        if b:
            try:
                j = json.loads(b)
                live[sym] = dict(name=label, px=j["lastPrice"], pct=j["priceChangePercent"])
            except Exception: pass
    out["live"] = live
    json.dump(out, open(f"{OUT}/raw.json", "w"), ensure_ascii=False)
    print("saved", len(out["cats"]), "live", len(live))

if __name__ == "__main__":
    main()
