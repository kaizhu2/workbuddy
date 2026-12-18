#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
抓取海外分析师（华尔街投行 / 港股大行）对美股、港股的评级与目标价调整，生成静态 JSON 供前端读取。

数据源：stockanalysis.com 的 forecast 页 SvelteKit 数据端点（__data.json）。
  - 美股：https://stockanalysis.com/stocks/{ticker}/forecast/__data.json
  - 港股：https://stockanalysis.com/quote/hkg/{code}/forecast/__data.json
该站点是公开网页，其数据端点无需 key；在 GitHub Actions 服务端抓取以绕开浏览器 CORS。

输出：peband/data/foreign-ratings.json
结构：
{
  "updated": "2026-12-08T09:00:00Z",
  "source": "stockanalysis.com",
  "stocks": {
    "AAPL": { ... },          // 美股用 ticker 作 key
    "0700.HK": { ... },       // 港股用 4 位代码 + .HK 作 key（与前端 sym.code 一致）
    ...
  }
}
每条记录内含 curr / updated / tp / tpSeries / actions / recs，港美股同构。

用法：python3 peband/tools/fetch_foreign_ratings.py [--out peband/data/foreign-ratings.json]
"""
import argparse
import json
import os
import sys
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone

try:
    import requests
except ImportError:
    print("需要 requests: pip install requests", file=sys.stderr)
    sys.exit(1)

UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
                    "(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
      "Accept": "application/json,text/plain,*/*"}

BASE_US = "https://stockanalysis.com/stocks/{ticker}/forecast/__data.json"
# 港股在 stockanalysis 用 4 位数字代码（如 0700 / 9988），与前端 sym.code 去掉 .HK 后一致
BASE_HK = "https://stockanalysis.com/quote/hkg/{code}/forecast/__data.json"

# 美股标的池：主题清单核心 + 主流大盘/热门股。ticker 用站点 URL 形式（. 保留，/ 用 -）
TICKERS = [
    # 科技巨头
    "AAPL", "MSFT", "GOOGL", "GOOG", "AMZN", "NVDA", "META", "TSLA",
    # 半导体
    "AVGO", "AMD", "TSM", "INTC", "MU", "QCOM", "TXN", "ARM", "SMCI", "MRVL",
    # 软件 / 互联网
    "CRM", "ORCL", "ADBE", "NOW", "NFLX", "PYPL", "UBER", "ABNB", "SHOP", "SNOW",
    "PLTR", "CRWD", "PANW", "DDOG", "MDB", "TEAM", "WDAY", "INTU", "ADP",
    # 金融
    "JPM", "BAC", "GS", "MS", "WFC", "C", "BLK", "SCHW", "AXP", "V", "MA",
    "BRK.B", "BRK.A", "SPGI", "CME", "ICE", "AON", "MMC", "PGR",
    # 医药 / 生物
    "LLY", "UNH", "JNJ", "ABBV", "MRK", "PFE", "AMGN", "GILD", "VRTX", "REGN",
    "ISRG", "TMO", "ABT", "DHR", "BMY",
    # 消费
    "WMT", "COST", "HD", "MCD", "NKE", "SBUX", "DIS", "KO", "PEP", "PG",
    "PM", "MO", "TGT", "LOW", "BKNG",
    # 能源 / 工业
    "XOM", "CVX", "COP", "SLB", "CAT", "BA", "GE", "HON", "UPS", "UNP",
    # 通信
    "TMUS", "VZ", "T", "CMCSA",
    # 中概股
    "BABA", "PDD", "JD", "BIDU", "NIO", "LI", "XPEV", "TCEHY",
]
TICKERS = list(dict.fromkeys(TICKERS))  # 去重保序

# 港股标的池：恒指/恒科成分 + 港股通热门。代码为 4 位数字（与前端 sym.code 去掉 .HK 一致）。
# stockanalysis 会按此代码请求 /quote/hkg/{code}/forecast/ ；无覆盖的会自动跳过。
HK_CODES = [
    # 科技互联网
    "0700", "9988", "3690", "1810", "1024", "9888", "9618", "9999", "2015", "9868",
    "9866", "2382", "0268", "1357", "3888", "0992", "0752", "0302", "1119", "1896",
    "6088", "9898", "2518", "2400", "0909", "0749", "0689", "1797", "1944", "2359",
    # 金融 / 保险 / 地产
    "1299", "2318", "0939", "1398", "3988", "0388", "2628", "3328", "0011", "2388",
    "0688", "1109", "0016", "0017", "0096", "0123", "2202", "0960", "1918", "0817",
    "2007", "3333", "3900", "2777", "0884", "0813", "0604", "0083", "0101", "1997",
    # 医药 / 生物
    "1177", "6160", "1801", "2269", "9926", "1093", "0853", "6618", "0241", "1952",
    "9995", "1877", "6855", "9969", "3349", "2162", "1530", "2616", "6978", "6677",
    # 消费 / 餐饮 / 运动
    "1929", "2020", "2331", "6100", "0780", "0291", "2319", "0151", "0322", "0220",
    "1044", "6979", "0168", "1128", "6862", "9633", "6186", "1458", "1579", "2150",
    # 能源 / 公用 / 电信
    "0883", "0857", "0386", "1088", "1816", "0836", "0002", "0006", "1038", "0941",
    "0762", "0728", "1211", "0175", "2333", "2238", "0489", "1585", "3808", "1157",
    # 博彩 / 酒店 / 其他 + 补全恒指/恒科全部成分
    "0027", "1928", "1128", "2282", "0880", "2015", "0341", "0590", "0169", "0293",
    "0038", "0107", "0719", "2039", "0522", "0576", "0777", "0285", "0412", "0525",
    "0005", "0001", "0003", "0012", "0019", "0020", "0066", "0270", "0823", "0981",
    "1347", "1876", "2013", "2057", "2899", "3968", "6060", "6690", "9626", "9896",
    "9961", "9992",
]
HK_CODES = list(dict.fromkeys(HK_CODES))  # 去重保序


def deref(data, v):
    """解引用 SvelteKit devalue 格式：整数是 data 数组索引（布尔值除外）。"""
    if isinstance(v, int) and not isinstance(v, bool) and 0 <= v < len(data):
        return data[v]
    return v


def parse_forecast(ticker, raw):
    """从 __data.json 解析出目标价/评级数据；无数据返回 None。"""
    try:
        doc = json.loads(raw)
    except Exception:
        return None
    for node in doc.get("nodes", []):
        data = node.get("data")
        if not (isinstance(data, list) and len(data) > 20 and isinstance(data[0], dict) and "ratings" in data[0]):
            continue
        root = data[0]
        D = lambda v: deref(data, v)

        # 目标价时序
        tgt = D(root.get("targets"))
        chart = D(tgt.get("chart")) if isinstance(tgt, dict) else []
        tp_series = []
        for c in (chart or []):
            p = D(c)
            date, val = D(p.get("t")), D(p.get("c"))
            if isinstance(date, str) and isinstance(val, (int, float)):
                tp_series.append({"date": date[:10], "v": round(float(val), 2)})

        # 最近评级行动
        actions = []
        for i in (D(root.get("ratings", [])) or []):
            a = D(i)
            if not isinstance(a, dict):
                continue
            actions.append({
                "date": str(D(a.get("date")) or "")[:10],
                "firm": D(a.get("firm")) or "",
                "analyst": D(a.get("analyst")) or "",
                "action": D(a.get("action_rt")) or "",
                "rating": D(a.get("rating_new")) or "",
                "ratingOld": D(a.get("rating_old")) or "",
                "ptNow": D(a.get("pt_now")),
                "ptOld": D(a.get("pt_old")),
                "curr": D(a.get("curr")),
            })

        # 近 12 月评级分布
        recs = []
        for i in (D(root.get("recommendations", [])) or []):
            r = D(i)
            if not isinstance(r, dict):
                continue
            recs.append({
                "date": str(D(r.get("date")) or "")[:10],
                "strongBuy": D(r.get("strongBuy")), "buy": D(r.get("buy")),
                "hold": D(r.get("hold")), "sell": D(r.get("sell")),
                "strongSell": D(r.get("strongSell")), "total": D(r.get("total")),
                "consensus": D(r.get("consensus")), "score": D(r.get("score")),
            })

        pt = D(root.get("priceTargets")) or {}
        cur = D(pt.get("currency"))
        out = {
            "curr": cur,
            "updated": str(D(tgt.get("updated")) if isinstance(tgt, dict) else "")[:10] or None,
            "tp": {
                "avg": D(pt.get("avg")), "median": D(pt.get("median")),
                "low": D(pt.get("low")), "high": D(pt.get("high")),
                "count": D(pt.get("numPriceTargets")),
            },
            "tpSeries": tp_series,
            "actions": actions,
            "recs": recs,
        }
        if not (out["actions"] or out["tpSeries"] or recs):
            return None
        return out
    return None


def fetch_one(key, mkt, retries=2):
    """mkt: 'US' | 'HK'；返回的 key 与前端 sym.code 一致（港股加 .HK 后缀）。"""
    if mkt == 'HK':
        url = BASE_HK.format(code=key)
    else:
        url = BASE_US.format(ticker=key.lower())
    last = None
    for a in range(retries + 1):
        try:
            r = requests.get(url, headers=UA, timeout=20)
            if r.status_code == 200:
                out_key = key + '.HK' if mkt == 'HK' else key
                data = parse_forecast(key, r.text)
                if data:
                    data['mkt'] = mkt
                return out_key, data, None
            last = f"HTTP {r.status_code}"
        except Exception as e:
            last = str(e)[:80]
        if a < retries:
            time.sleep(0.8 * (a + 1))
    return key, None, last


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=os.path.join(os.path.dirname(__file__), "..", "data", "foreign-ratings.json"))
    ap.add_argument("--workers", type=int, default=6)
    ap.add_argument("--skip-hk", action="store_true", help="只抓美股（调试用）")
    ap.add_argument("--skip-us", action="store_true", help="只抓港股（调试用）")
    args = ap.parse_args()

    jobs = []
    if not args.skip_us:
        jobs += [(t, 'US') for t in TICKERS]
    if not args.skip_hk:
        jobs += [(c, 'HK') for c in HK_CODES]

    stocks = {}
    failed = []
    with ThreadPoolExecutor(max_workers=args.workers) as ex:
        futs = {ex.submit(fetch_one, k, m): (k, m) for k, m in jobs}
        for fu in as_completed(futs):
            key, data, err = fu.result()
            if data:
                stocks[key] = data
            else:
                failed.append((key, err))

    payload = {
        "updated": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "source": "stockanalysis.com",
        "note": "华尔街投行(美股) / 港股大行对港股的评级与目标价；目标价为原始币种(USD/HKD)，未做汇率折算。",
        "stocks": stocks,
    }
    out = os.path.abspath(args.out)
    os.makedirs(os.path.dirname(out), exist_ok=True)
    with open(out, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, separators=(",", ":"))

    n_us = sum(1 for v in stocks.values() if v.get('mkt') == 'US')
    n_hk = sum(1 for v in stocks.values() if v.get('mkt') == 'HK')
    print(f"写入 {out}")
    print(f"成功 {len(stocks)}/{len(jobs)} 只（美股 {n_us}/{len(TICKERS)}，港股 {n_hk}/{len(HK_CODES)}），失败 {len(failed)}")
    if failed:
        print("失败清单:", failed[:30])


if __name__ == "__main__":
    main()
