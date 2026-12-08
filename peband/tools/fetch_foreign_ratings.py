#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
抓取海外分析师（华尔街投行）对美股的评级与目标价调整，生成静态 JSON 供前端读取。

数据源：stockanalysis.com 的 forecast 页 SvelteKit 数据端点（__data.json）。
该站点是公开网页，其数据端点无需 key；在 GitHub Actions 服务端抓取以绕开浏览器 CORS。

输出：peband/data/foreign-ratings.json
结构：
{
  "updated": "2026-12-08T09:00:00Z",
  "source": "stockanalysis.com",
  "stocks": {
    "AAPL": {
      "curr": "USD", "updated": "2026-12-07",
      "tp": {"avg":348.62,"median":360,"low":261,"high":425,"count":30},
      "tpSeries": [{"date":"2025-12-01","v":271.86}, ...],   // 目标价均值时序
      "actions": [                                             // 最近评级行动（含目标价前→后）
        {"date","firm","analyst","action","rating","ratingOld","ptNow","ptOld","curr"}
      ],
      "recs": [                                                // 近 12 月评级分布
        {"date","strongBuy","buy","hold","sell","strongSell","total","consensus","score"}
      ]
    },
    ...
  }
}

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

BASE = "https://stockanalysis.com/stocks/{ticker}/forecast/__data.json"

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


def fetch_one(ticker, retries=2):
    url = BASE.format(ticker=ticker.lower())
    last = None
    for a in range(retries + 1):
        try:
            r = requests.get(url, headers=UA, timeout=20)
            if r.status_code == 200:
                return ticker, parse_forecast(ticker, r.text), None
            last = f"HTTP {r.status_code}"
        except Exception as e:
            last = str(e)[:80]
        if a < retries:
            time.sleep(0.8 * (a + 1))
    return ticker, None, last


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=os.path.join(os.path.dirname(__file__), "..", "data", "foreign-ratings.json"))
    ap.add_argument("--workers", type=int, default=6)
    args = ap.parse_args()

    stocks = {}
    failed = []
    with ThreadPoolExecutor(max_workers=args.workers) as ex:
        futs = {ex.submit(fetch_one, t): t for t in TICKERS}
        for fu in as_completed(futs):
            ticker, data, err = fu.result()
            if data:
                stocks[ticker] = data
            else:
                failed.append((ticker, err))

    payload = {
        "updated": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "source": "stockanalysis.com",
        "note": "海外华尔街投行对美股的评级与目标价；目标价为原始币种(USD)，未做汇率折算。",
        "stocks": stocks,
    }
    out = os.path.abspath(args.out)
    os.makedirs(os.path.dirname(out), exist_ok=True)
    with open(out, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, separators=(",", ":"))

    print(f"写入 {out}")
    print(f"成功 {len(stocks)}/{len(TICKERS)} 只，失败 {len(failed)}")
    if failed:
        print("失败清单:", failed[:20])


if __name__ == "__main__":
    main()
