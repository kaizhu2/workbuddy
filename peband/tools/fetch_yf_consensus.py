#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
抓取 Yahoo Finance 一致预期、核心财务指标、EPS 预期修正趋势、分析师评级分布与 10 年拆合股事件，
生成静态 JSON（peband/data/yf-consensus.json）与元数据（peband/data/meta.json）供前端直读。

关键数据准确性处理：
  1. 明确区分 quoteCurrency（报价币种，如 HKD）与 financialCurrency（财报/一致预期币种，如 CNY），
     避免港股中资股（腾讯/阿里/比亚迪等）出现 ~17% 汇率错配。
  2. Yahoo Finance 自身对中资港股的 forwardPE 常误用「港币股价 ÷ 人民币 EPS」，本脚本不直接信任
     未折算的 forwardPE，而是输出完整的 0y/+1y/0q/+1q 原始财报币种预测及 quoteCurrency 的 forwardEps，
     由前端按实时汇率精确计算时间加权 NTM EPS / NTM PE / NTM PS。
  3. 对 BRK.B 等双层股权异常的 bookValue（Yahoo 偶发返回 A 股每股净资产 53 万美元）自动清洗剔除。
  4. 同步从 Yahoo v8 chart 拉取 10 年权威拆股 / 合股 / 分拆事件（events.splits），
     让前端复权零分红失真、同时正确处理拆股（如 10:1、3:1）与合股（如 1:8）。
"""
import argparse
import datetime
import json
import os
import re
import sys
import time
import urllib.parse
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

try:
    import requests
except ImportError:
    print("需要 requests: pip install requests", file=sys.stderr)
    sys.exit(1)

HERE = Path(__file__).resolve().parent
PEBAND_DIR = HERE.parent
DATA_DIR = PEBAND_DIR / "data"
OUT_DEFAULT = DATA_DIR / "yf-consensus.json"
META_PATH = DATA_DIR / "meta.json"
CN_TZ = datetime.timezone(datetime.timedelta(hours=8))

UA = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
)

# 美股核心标的池（含默认主题、科技巨头、半导体、软件、金融、医药、消费、能源、中概）
US_TICKERS = [
    "AAPL", "MSFT", "GOOGL", "GOOG", "AMZN", "NVDA", "META", "TSLA",
    "AVGO", "AMD", "TSM", "INTC", "MU", "QCOM", "TXN", "ARM", "SMCI", "MRVL", "ASML", "KLAC", "LRCX", "AMAT",
    "CRM", "ORCL", "ADBE", "NOW", "NFLX", "PYPL", "UBER", "ABNB", "SHOP", "SNOW",
    "PLTR", "CRWD", "PANW", "DDOG", "MDB", "TEAM", "WDAY", "INTU", "ADP", "APP", "COIN", "HOOD",
    "JPM", "BAC", "GS", "MS", "WFC", "C", "BLK", "SCHW", "AXP", "V", "MA",
    "BRK.B", "BRK.A", "SPGI", "CME", "ICE", "AON", "MMC", "PGR",
    "LLY", "UNH", "JNJ", "ABBV", "MRK", "PFE", "AMGN", "GILD", "VRTX", "REGN",
    "ISRG", "TMO", "ABT", "DHR", "BMY", "NVO",
    "WMT", "COST", "HD", "MCD", "NKE", "SBUX", "DIS", "KO", "PEP", "PG",
    "PM", "MO", "TGT", "LOW", "BKNG", "CMG",
    "XOM", "CVX", "COP", "SLB", "CAT", "BA", "GE", "HON", "UPS", "UNP", "DE",
    "TMUS", "VZ", "T", "CMCSA",
    "BABA", "PDD", "JD", "BIDU", "NIO", "LI", "XPEV", "NTES", "TCOM", "TME", "FUTU",
]

# 港股核心标的池（自动合并 universe.js 全量 HSI + HSTECH 成分 + 常见热门港股）
HK_EXTRA = [
    "0700.HK", "9988.HK", "3690.HK", "1810.HK", "1024.HK", "9618.HK", "9888.HK", "9999.HK",
    "1211.HK", "2015.HK", "9868.HK", "9866.HK", "0981.HK", "9961.HK", "2382.HK", "0285.HK",
    "0005.HK", "1299.HK", "0939.HK", "1398.HK", "3988.HK", "3968.HK", "3328.HK", "2388.HK",
    "0388.HK", "2318.HK", "2628.HK", "0941.HK", "0728.HK", "0762.HK", "0883.HK", "0857.HK",
    "0386.HK", "1088.HK", "2899.HK", "1816.HK", "0836.HK", "0002.HK", "0003.HK", "0006.HK",
    "1038.HK", "0001.HK", "0011.HK", "0012.HK", "0016.HK", "0017.HK", "0019.HK", "0066.HK",
    "0823.HK", "1109.HK", "0688.HK", "1997.HK", "0101.HK", "0270.HK", "0291.HK", "1876.HK",
    "2319.HK", "2020.HK", "2331.HK", "9633.HK", "6862.HK", "1929.HK", "0322.HK", "0220.HK",
    "0168.HK", "9896.HK", "9992.HK", "6690.HK", "0175.HK", "2333.HK", "0027.HK", "1928.HK",
    "1177.HK", "1093.HK", "2269.HK", "2359.HK", "6160.HK", "1801.HK", "9926.HK", "6618.HK",
    "0241.HK", "0992.HK", "0268.HK", "1347.HK", "0020.HK", "9626.HK", "6060.HK", "0780.HK",
    "9898.HK", "2013.HK", "0909.HK", "2057.HK", "3888.HK", "1357.HK", "2400.HK", "9903.HK",
    "2525.HK", "0522.HK", "0293.HK", "1530.HK", "6186.HK",
]

# A 股核心标的池（默认主题 + 沪深300/科创/创业板高关注度龙头）
A_TICKERS = [
    # 白酒与消费
    "600519.SH", "000858.SZ", "000568.SZ", "600809.SH", "002304.SZ",
    "000333.SZ", "000651.SZ", "600690.SH", "600887.SH", "603288.SH", "601888.SH",
    # 银行与金融
    "601398.SH", "601939.SH", "601288.SH", "600036.SH", "601166.SH", "601988.SH",
    "601328.SH", "000001.SZ", "601318.SH", "601628.SH", "601601.SH", "600030.SH", "300059.SZ",
    # 新能源 / 汽车 / 电力
    "300750.SZ", "002594.SZ", "601012.SH", "300274.SZ", "600900.SH", "601985.SH",
    "601088.SH", "601857.SH", "600028.SH", "600938.SH",
    # 科技 / 半导体 / AI / 通信
    "688981.SH", "688256.SH", "688041.SH", "002371.SZ", "601138.SH", "002475.SZ",
    "300308.SZ", "300502.SZ", "000063.SZ", "002415.SZ", "600941.SH", "601728.SH", "600050.SH",
    "002230.SZ", "688111.SH", "603501.SH", "603986.SH",
    # 医药 / 制造 / 资源
    "600276.SH", "300760.SZ", "603259.SH", "300015.SZ", "601899.SH", "603993.SH",
    "600309.SH", "600031.SH", "600585.SH", "601668.SH", "601919.SH", "002352.SZ",
]


def load_universe_hk():
    """从 peband/universe.js 解析全部港股代码，避免与页面样本列表脱节。"""
    u_file = PEBAND_DIR / "universe.js"
    if not u_file.exists():
        return []
    txt = u_file.read_text(encoding="utf-8", errors="ignore")
    return re.findall(r'code:\s*"(\d{4}\.HK)"', txt)


def to_yf_symbol(code):
    """站内标准代码（0700.HK / 600519.SH / 002594.SZ / BRK.B / NVDA）→ Yahoo Finance 代码。"""
    s = str(code or "").strip().upper()
    if s.endswith(".SH"):
        return s[:-3] + ".SS"
    if s.endswith(".SZ") or s.endswith(".HK"):
        return s
    return s.replace(".", "-")


def _raw(obj, key):
    v = (obj or {}).get(key)
    if isinstance(v, dict):
        return v.get("raw")
    return v


def _rnum(v, ndigits=4):
    if v is None or isinstance(v, bool):
        return None
    try:
        f = float(v)
        if f != f or f in (float("inf"), float("-inf")):
            return None
        return round(f, ndigits)
    except Exception:
        return None


def _parse_split_ratio(ratio_str, num=None, den=None):
    if num and den and float(den) > 0:
        f = float(num) / float(den)
        if f > 0:
            return round(f, 6)
    if isinstance(ratio_str, str) and ":" in ratio_str:
        parts = ratio_str.split(":", 1)
        try:
            a, b = float(parts[0]), float(parts[1])
            if a > 0 and b > 0:
                return round(a / b, 6)
        except Exception:
            pass
    return None


class YahooClient:
    def __init__(self):
        self.sess = requests.Session()
        self.sess.headers.update({"User-Agent": UA, "Accept": "application/json,*/*"})
        self.crumb = None

    def ensure_crumb(self):
        if self.crumb:
            return self.crumb
        for host in ("https://query2.finance.yahoo.com", "https://query1.finance.yahoo.com"):
            try:
                self.sess.get("https://fc.yahoo.com", timeout=10)
                r = self.sess.get(f"{host}/v1/test/getcrumb", timeout=10)
                if r.status_code == 200 and r.text.strip() and "<" not in r.text:
                    self.crumb = r.text.strip()
                    return self.crumb
            except Exception:
                continue
        return None

    def fetch_summary(self, yf_sym, retries=2):
        mods = "price,financialData,defaultKeyStatistics,earningsTrend,summaryDetail,recommendationTrend"
        crumb = self.ensure_crumb()
        for attempt in range(retries + 1):
            host = "query2.finance.yahoo.com" if attempt % 2 == 0 else "query1.finance.yahoo.com"
            url = f"https://{host}/v10/finance/quoteSummary/{urllib.parse.quote(yf_sym)}?modules={mods}"
            if crumb:
                url += f"&crumb={urllib.parse.quote(crumb)}"
            try:
                r = self.sess.get(url, timeout=14)
                if r.status_code == 200:
                    res = ((r.json().get("quoteSummary") or {}).get("result") or [None])[0]
                    if res:
                        return res
                elif r.status_code in (401, 403):
                    self.crumb = None
                    crumb = self.ensure_crumb()
                elif r.status_code == 404:
                    return None
            except Exception:
                pass
            if attempt < retries:
                time.sleep(0.5 * (attempt + 1))
        return None

    def fetch_splits(self, yf_sym):
        """从 Yahoo v8 chart 拉取近 10 年权威拆股/合股/分拆事件 [[YYYY-MM-DD, factor], ...]（用 1d 保证精确除权日）。"""
        url = (
            f"https://query1.finance.yahoo.com/v8/finance/chart/{urllib.parse.quote(yf_sym)}"
            f"?range=10y&interval=1d&events=splits&includePrePost=false"
        )
        try:
            r = self.sess.get(url, timeout=12)
            if r.status_code != 200:
                return []
            res = ((r.json().get("chart") or {}).get("result") or [None])[0] or {}
            splits = (res.get("events") or {}).get("splits") or {}
            out = []
            for ts_str, ev in sorted(splits.items(), key=lambda kv: int(kv[0])):
                dt = datetime.datetime.fromtimestamp(int(ts_str), tz=datetime.timezone.utc).strftime("%Y-%m-%d")
                fac = _parse_split_ratio(ev.get("splitRatio"), ev.get("numerator"), ev.get("denominator"))
                if fac and abs(fac - 1.0) > 1e-4:
                    out.append([dt, fac])
            return out
        except Exception:
            return []

    def fetch_fx(self):
        """拉取权威实时汇率（USD 基准），内置进 yf-consensus.json 避免浏览器端 CORS 或过时兜底汇率。"""
        fx = {"USD": 1.0, "CNY": 6.71, "HKD": 7.83}
        try:
            r = self.sess.get("https://api.frankfurter.dev/v1/latest?base=USD&symbols=CNY,HKD,EUR,GBP,JPY,SGD", timeout=10)
            if r.status_code == 200:
                rates = (r.json() or {}).get("rates") or {}
                for k, v in rates.items():
                    if isinstance(v, (int, float)) and v > 0:
                        fx[k] = round(float(v), 5)
                return fx
        except Exception:
            pass
        return fx

    def fetch_stock(self, code):
        yf_sym = to_yf_symbol(code)
        res = self.fetch_summary(yf_sym)
        if not res:
            return code, None
        splits = self.fetch_splits(yf_sym)

        pr = res.get("price") or {}
        fd = res.get("financialData") or {}
        ks = res.get("defaultKeyStatistics") or {}
        sd = res.get("summaryDetail") or {}
        et = (res.get("earningsTrend") or {}).get("trend") or []
        rt = (res.get("recommendationTrend") or {}).get("trend") or []

        q_cur = pr.get("currency") or sd.get("currency") or ""
        f_cur = fd.get("financialCurrency") or q_cur or ""
        px = _raw(fd, "currentPrice") or _raw(pr, "regularMarketPrice")

        # 清洗异常 bvps（例如 BRK-B Yahoo 返回 Class A 净资产 53.6 万美元导致 PB=0.001）
        bvps = _raw(ks, "bookValue")
        pb = _raw(ks, "priceToBook")
        if px and px > 0 and bvps and bvps > 0:
            calc_pb = px / bvps
            if calc_pb < 0.05 or calc_pb > 500:
                bvps = None
                pb = None

        q_est = []
        y_est = {}
        for item in et:
            per = item.get("period")
            if per not in ("0q", "+1q", "0y", "+1y"):
                continue
            ee = item.get("earningsEstimate") or {}
            re_ = item.get("revenueEstimate") or {}
            et_ = item.get("epsTrend") or {}
            er_ = item.get("epsRevisions") or {}
            entry = {
                "period": per,
                "endDate": item.get("endDate"),
                "epsAvg": _rnum(_raw(ee, "avg"), 4),
                "epsLow": _rnum(_raw(ee, "low"), 4),
                "epsHigh": _rnum(_raw(ee, "high"), 4),
                "epsGrowth": _rnum(_raw(ee, "growth"), 4),
                "revAvg": _rnum(_raw(re_, "avg"), 0),
                "revLow": _rnum(_raw(re_, "low"), 0),
                "revHigh": _rnum(_raw(re_, "high"), 0),
                "revGrowth": _rnum(_raw(re_, "growth"), 4),
                "nAnalysts": _raw(ee, "numberOfAnalysts") or _raw(re_, "numberOfAnalysts"),
                "epsTrend": {
                    "cur": _rnum(_raw(et_, "current"), 4),
                    "d7": _rnum(_raw(et_, "7daysAgo"), 4),
                    "d30": _rnum(_raw(et_, "30daysAgo"), 4),
                    "d60": _rnum(_raw(et_, "60daysAgo"), 4),
                    "d90": _rnum(_raw(et_, "90daysAgo"), 4),
                },
                "epsRev": {
                    "up7": _raw(er_, "upLast7days"),
                    "up30": _raw(er_, "upLast30days"),
                    "dn7": _raw(er_, "downLast7days"),
                    "dn30": _raw(er_, "downLast30days"),
                },
            }
            if per in ("0q", "+1q"):
                q_est.append(entry)
            else:
                y_est[per] = entry

        # 最新一月评级分布
        rec_trend = None
        if rt:
            r0 = rt[0]
            rec_trend = {
                "strongBuy": r0.get("strongBuy") or 0,
                "buy": r0.get("buy") or 0,
                "hold": r0.get("hold") or 0,
                "sell": r0.get("sell") or 0,
                "strongSell": r0.get("strongSell") or 0,
            }

        div_yield = _raw(sd, "dividendYield") or _raw(sd, "trailingAnnualDividendYield")

        record = {
            "yf": yf_sym,
            "quoteCurrency": q_cur,
            "financialCurrency": f_cur,
            "price": _rnum(px, 4),
            "mcap": _rnum(_raw(pr, "marketCap"), 0),
            "sharesOut": _rnum(_raw(ks, "sharesOutstanding"), 0),
            "floatShares": _rnum(_raw(ks, "floatShares"), 0),
            "forwardEps": _rnum(_raw(ks, "forwardEps"), 4),
            "trailingEps": _rnum(_raw(ks, "trailingEps"), 4),
            "bvps": _rnum(bvps, 4),
            "pb": _rnum(pb, 4),
            "evToEbitda": _rnum(_raw(ks, "enterpriseToEbitda"), 2),
            "peg": _rnum(_raw(ks, "pegRatio"), 2),
            "dividendYield": _rnum(div_yield, 4),
            "roe": _rnum(_raw(fd, "returnOnEquity"), 4),
            "grossMargin": _rnum(_raw(fd, "grossMargins"), 4),
            "operatingMargin": _rnum(_raw(fd, "operatingMargins"), 4),
            "profitMargin": _rnum(_raw(fd, "profitMargins"), 4),
            "freeCashflow": _rnum(_raw(fd, "freeCashflow"), 0),
            "revenueGrowth": _rnum(_raw(fd, "revenueGrowth"), 4),
            "earningsGrowth": _rnum(_raw(fd, "earningsGrowth"), 4),
            "targetMean": _rnum(_raw(fd, "targetMeanPrice"), 2),
            "targetMedian": _rnum(_raw(fd, "targetMedianPrice"), 2),
            "targetHigh": _rnum(_raw(fd, "targetHighPrice"), 2),
            "targetLow": _rnum(_raw(fd, "targetLowPrice"), 2),
            "nAnalysts": _raw(fd, "numberOfAnalystOpinions"),
            "recMean": _rnum(_raw(fd, "recommendationMean"), 2),
            "recKey": fd.get("recommendationKey") if fd.get("recommendationKey") != "none" else None,
            "recTrend": rec_trend,
            "quarters": q_est,
            "years": y_est,
            "splits": splits,
        }
        # 剔除空 None 键减小 JSON 体积
        record = {k: v for k, v in record.items() if v is not None and v != [] and v != {}}
        return code, record


def update_meta(yf_count, yf_live, now_cn, now_utc):
    meta = {}
    if META_PATH.exists():
        try:
            meta = json.loads(META_PATH.read_text(encoding="utf-8"))
        except Exception:
            meta = {}
    meta["generated_at"] = now_cn
    meta["updated_utc"] = now_utc
    meta["yf_count"] = yf_count
    meta["yf_live_fetched"] = yf_live
    fr_path = DATA_DIR / "foreign-ratings.json"
    if fr_path.exists():
        try:
            fr = json.loads(fr_path.read_text(encoding="utf-8"))
            meta["fr_updated"] = fr.get("updated")
            meta["fr_count"] = len(fr.get("stocks") or {})
        except Exception:
            pass
    META_PATH.write_text(json.dumps(meta, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=str(OUT_DEFAULT))
    ap.add_argument("--workers", type=int, default=8)
    ap.add_argument("--limit", type=int, default=0, help="仅调试用：限制抓取数量")
    args = ap.parse_args()

    codes = list(dict.fromkeys(load_universe_hk() + HK_EXTRA + US_TICKERS + A_TICKERS))
    if args.limit > 0:
        codes = codes[: args.limit]

    out_path = Path(args.out).resolve()
    existing = {}
    if out_path.exists():
        try:
            existing = (json.loads(out_path.read_text(encoding="utf-8")).get("stocks") or {})
        except Exception:
            existing = {}

    client = YahooClient()
    client.ensure_crumb()

    stocks = dict(existing)
    fetched = 0
    failed = []

    with ThreadPoolExecutor(max_workers=args.workers) as ex:
        futs = {ex.submit(client.fetch_stock, c): c for c in codes}
        for fu in as_completed(futs):
            c = futs[fu]
            try:
                code, rec = fu.result()
                if rec:
                    stocks[code] = rec
                    fetched += 1
                else:
                    failed.append(c)
            except Exception as e:
                failed.append(f"{c}:{str(e)[:40]}")

    now_cn = datetime.datetime.now(CN_TZ).strftime("%Y-%m-%d %H:%M")
    now_utc = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    fx_rates = client.fetch_fx()
    payload = {
        "source": "Yahoo Finance (v10 quoteSummary + v8 daily splits)",
        "generated_at": now_cn,
        "updated_utc": now_utc,
        "fx": fx_rates,
        "count": len(stocks),
        "stocks": stocks,
    }
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    update_meta(len(stocks), fetched, now_cn, now_utc)
    print(f"[peband YF] 写入 {out_path}：本次成功 {fetched}/{len(codes)}，总计 {len(stocks)} 只，失败 {len(failed)}")
    if failed:
        print("失败样本:", failed[:20])


if __name__ == "__main__":
    main()
