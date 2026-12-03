# -*- coding: utf-8 -*-
"""
抓取「单一来源、口径一致」的行情与基本面数据，写入 market_data.py。

为什么换源：
  之前用 Yahoo key-statistics 的 Forward PE / PS / PB，但 Yahoo 的这几项在港股上
  与实时价不同步（例：腾讯 PS 3.75 vs 实际 3.30；美团 forward PE 12.99 vs 24.75），
  于是「股价 × 倍数」在页面上对不上。现在统一为：
    - 价格：CNBC 实时报价（batch，一次请求多只）
    - 基本面比率：stockanalysis.com 统计页（PE / Forward PE / PS / PB / 每股净资产 /
      每股股息 / 股息率 / 营收 / 净利 / EPS / ROE），同一页面内自洽：
      PE × EPS = 价格、PS × 营收 = 市值、PB × 每股净资产 = 价格。

字段：
  PRICES[symbol]  = 实时价（HKD）
  FUND[symbol]    = dict(pe, fwd_pe, ps, pb, bvps, dps, div_yield, payout, eps, rev, ni, mcap, roe, src)
"""
import json, re, sys, time, urllib.request

sys.path.insert(0, "/workspace/hk-valuation")
from constants import HSI, HSTECH

HDR = {"User-Agent": ("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
                      "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0 Safari/537.36"),
       "Accept-Language": "en-US,en;q=0.9"}

CODES = []
for c, _, _ in HSI + HSTECH:
    if c not in CODES:
        CODES.append(c)

UNIT = {"T": 1e12, "B": 1e9, "M": 1e6, "K": 1e3}


def num(s):
    """'3.10T' -> 3.1e12；'1.54%' -> 1.54；'n/a'/None -> None"""
    if s is None:
        return None
    s = str(s).strip().replace(",", "").replace("%", "")
    if s in ("", "n/a", "N/A", "-", "--"):
        return None
    m = re.match(r"^-?\d+(\.\d+)?([TBMK])?$", s)
    if not m:
        return None
    v = float(re.sub(r"[TBMK]$", "", s))
    return v * UNIT.get(m.group(2) or "", 1)


def fetch_cnbc():
    out = {}
    for i in range(0, len(CODES), 12):
        chunk = CODES[i:i + 12]
        u = ("https://quote.cnbc.com/quote-html-webservice/restQuote/symbolType/symbol?symbols="
             + "%7C".join(chunk) +
             "&requestMethod=itv&noform=1&partnerId=2&fund=1&exthrs=1&output=json&events=1")
        d = json.load(urllib.request.urlopen(urllib.request.Request(u, headers=HDR), timeout=30))
        for q in d["FormattedQuoteResult"]["FormattedQuote"]:
            out[q["symbol"]] = {"last": num(q.get("last")), "name": q.get("name"),
                                "hi": num(q.get("yrhiprice")), "lo": num(q.get("yrloprice"))}
        time.sleep(0.2)
    return out


def fetch_sa(code):
    """返回 stockanalysis 统计页字段；统计页 404 时退回概览页。"""
    import requests
    num_ = code.split(".")[0]
    r = requests.get(f"https://stockanalysis.com/quote/hkg/{num_}/statistics/", headers=HDR, timeout=25)
    if r.status_code == 200:
        rows = re.findall(r"<tr[^>]*>(.*?)</tr>", r.text, re.S)
        d = {}
        for row in rows:
            cells = re.findall(r"<td[^>]*>(.*?)</td>", row, re.S)
            if len(cells) == 2:
                lab = re.sub(r"<[^>]+>", "", cells[0]).strip()
                val = re.sub(r"<[^>]+>", "", cells[1]).strip()
                d[lab] = val
        div = d.get("Dividend Per Share")
        return {
            "pe": num(d.get("PE Ratio")), "fwd_pe": num(d.get("Forward PE")),
            "ps": num(d.get("PS Ratio")), "pb": num(d.get("PB Ratio")),
            "bvps": num(d.get("Book Value Per Share")), "dps": num(div),
            "div_yield": num(d.get("Dividend Yield")), "payout": num(d.get("Payout Ratio")),
            "eps": num(d.get("Earnings Per Share (EPS)")), "rev": num(d.get("Revenue")),
            "mcap": num(d.get("Market Cap")), "roe": num(d.get("Return on Equity (ROE)")),
            "src": "stockanalysis/statistics",
        }
    # 概览页兜底（少数股票统计页 404）
    r = requests.get(f"https://stockanalysis.com/quote/hkg/{num_}/", headers=HDR, timeout=25)
    if r.status_code != 200:
        return None
    t = r.text

    def grab(label):
        i = t.find(">" + label + "<")
        if i < 0:
            return None
        vals = [x.strip() for x in re.findall(r">([^<>]{1,24})<", t[i:i + 400])
                if x.strip() and x.strip() != label]
        return vals[0] if vals else None

    div_raw = grab("Dividend") or ""
    m = re.match(r"([\d.,]+)\s*\(([\d.]+)%\)", div_raw)
    return {
        "pe": num(grab("PE Ratio")), "fwd_pe": num(grab("Forward PE")),
        "ps": None, "pb": None, "bvps": None,
        "dps": num(m.group(1)) if m else None,
        "div_yield": float(m.group(2)) if m else None,
        "payout": None, "eps": num(grab("EPS")), "rev": num(grab("Revenue (ttm)")),
        "mcap": num(grab("Market Cap")), "roe": None,
        "src": "stockanalysis/overview",
    }


def main():
    prices = fetch_cnbc()
    fund = {}
    for code in CODES:
        try:
            f = fetch_sa(code)
        except Exception as e:
            print("ERR", code, e)
            f = None
        if f:
            fund[code] = f
            print(code, f["pe"], f["fwd_pe"], f["ps"], f["pb"], f["eps"])
        time.sleep(0.15)

    # 概览页没有 PS/PB：用「市值 ÷ 营收」补 PS
    for code, f in fund.items():
        if f["ps"] is None and f["mcap"] and f["rev"]:
            f["ps"] = round(f["mcap"] / f["rev"], 2)

    with open("/workspace/hk-valuation/market_data.py", "w", encoding="utf-8") as fh:
        fh.write("# -*- coding: utf-8 -*-\n")
        fh.write('"""行情与基本面原始数据（自动生成，勿手改）。\n\n')
        fh.write("PRICES: CNBC 实时报价；FUND: stockanalysis.com 统计页。\n")
        fh.write('"""\n\n')
        def py(obj):
            return (json.dumps(obj, ensure_ascii=False)
                    .replace("null", "None").replace("true", "True").replace("false", "False"))
        fh.write("PRICES = " + py({k: v["last"] for k, v in prices.items()}) + "\n\n")
        fh.write("RANGE52 = " + py({k: [v["hi"], v["lo"]] for k, v in prices.items()}) + "\n\n")
        fh.write("FUND = " + py(fund) + "\n")
    print("prices", len(prices), "fund", len(fund))


if __name__ == "__main__":
    main()
