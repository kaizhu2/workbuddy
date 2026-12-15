#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""统一发现 A股/港股/美股「近 N 年新上市股票」清单, 剔除 ETF / SPAC / 增发。

供三套数据复用:
  - 日历页 lockup-data.json (fetch_lockup.py)
  - 个股明细库 a/hk/us.json (build_stock_detail.py / update_stock_data.py)
  - 策略回测 strategy-data.json (backtest.py)

口径:
  * 只保留「首次公开发行(IPO)」——真上市日落在窗口内。
  * 剔除 ETF / LOF / 基金 (A股代码段 15/16/51/56/58/159 等; 港美股名称含 ETF/ETN)。
  * 剔除 SPAC (名称/招股书含 Acquisition/特殊目的收购公司/blank check)。
  * 剔除增发/配股/供股再融资 (A股 IPO 申购清单本身不含增发; 港美股按公告类型/招股书甄别)。

结果缓存到 cache/new_listings_{market}_{days}.json (7 天), 保证 workflow 稳定。
"""
import os, re, json, time, datetime as dt, subprocess, urllib.parse

HERE = os.path.dirname(os.path.abspath(__file__))
CACHE = os.path.join(HERE, "cache")
os.makedirs(CACHE, exist_ok=True)
UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/126"}


def _cache_path(market, days):
    return os.path.join(CACHE, f"new_listings_{market}_{days}d.json")


def _load(name, ttl_days=7):
    p = os.path.join(CACHE, name) if not os.path.isabs(name) else name
    if os.path.exists(p) and (time.time() - os.path.getmtime(p)) < ttl_days * 86400:
        try:
            return json.load(open(p, encoding="utf-8"))
        except Exception:
            return None
    return None


def _save(name, obj):
    p = os.path.join(CACHE, name) if not os.path.isabs(name) else name
    with open(p, "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False)


def _curl_json(url, headers=None):
    import subprocess
    h = ["curl", "-sS", "--max-time", "30", "-H", UA["User-Agent"]]
    for k, v in (headers or {}).items():
        h += ["-H", f"{k}: {v}"]
    out = subprocess.run(h + [url], capture_output=True).stdout.decode("utf-8", "ignore")
    return json.loads(out)


def _is_etf_a(code, name=""):
    """A股 ETF/LOF/基金代码段 + 名称关键词"""
    c = str(code)
    if c[:3] in ("159",) or c[:2] in ("15", "16", "51", "52", "53", "54", "56", "58"):
        return True
    return bool(re.search(r"ETF|LOF|基金|REIT", name or "", re.I))


def _is_spac(name=""):
    return bool(re.search(
        r"SPAC|Acquisition Corp|Blank Check|特殊目的收购|特殊目的收购公司",
        name or "", re.I))


def _is_etf_us(name=""):
    return bool(re.search(r"\bETF\b|\bETN\b|Exchange[- ]Traded|ProShares|iShares", name or "", re.I))


# ----------------------------- A股 -----------------------------
def discover_a(days=730, verbose=True):
    """东财 RPTA_APP_IPOAPPLY (IPO 申购/上市清单) → 近 days 天真上市股票。

    该报表本身是 IPO 清单, 天然不含增发/配股; 再按代码段与名称剔除 ETF/LOF/基金。
    """
    hit = _load(_cache_path("a", days))
    if hit is not None:
        return hit
    cutoff = (dt.date.today() - dt.timedelta(days=days)).isoformat()
    rows, pn = [], 1
    base = "https://datacenter-web.eastmoney.com/api/data/v1/get"
    filt = urllib.parse.quote(f"(LISTING_DATE>'{cutoff}')")
    while True:
        url = (base + "?" + urllib.parse.urlencode(dict(
            reportName="RPTA_APP_IPOAPPLY",
            columns="SECURITY_CODE,SECURITY_NAME_ABBR,LISTING_DATE",
            pageSize=500, pageNumber=pn, sortColumns="LISTING_DATE", sortTypes=-1,
            source="WEB", client="WEB")) + "&filter=" + filt)
        try:
            d = _curl_json(url, headers={"Referer": "https://data.eastmoney.com/"})
            res = d.get("result")
            if not res:
                break
            rows += res["data"]
            if pn >= res["pages"]:
                break
            pn += 1
            time.sleep(0.4)
        except Exception as e:
            if verbose:
                print(f"[新股A] 第{pn}页失败: {repr(e)[:100]}")
            break
    out, seen = [], set()
    for r in rows:
        code = str(r.get("SECURITY_CODE") or "").zfill(6)
        ld = (r.get("LISTING_DATE") or "")[:10]
        name = r.get("SECURITY_NAME_ABBR") or ""
        if not code or not ld or ld < cutoff:
            continue
        if code in seen or _is_etf_a(code, name):
            continue
        seen.add(code)
        out.append({"code": code, "name": name, "listDate": ld})
    out.sort(key=lambda x: x["listDate"], reverse=True)
    _save(_cache_path("a", days), out)
    if verbose:
        print(f"[新股A] 近{days}天 IPO {len(out)} 只 (剔除ETF/增发)")
    return out


# ----------------------------- 港股 -----------------------------
def _hk_names(codes):
    """腾讯批量行情取港股名称 (用于 ETF/SPAC 甄别)"""
    import requests
    names = {}
    for i in range(0, len(codes), 60):
        syms = ",".join("hk" + c for c in codes[i:i + 60])
        try:
            r = requests.get("https://qt.gtimg.cn/q=" + syms, headers=UA, timeout=15)
            r.encoding = "gbk"
            for line in r.text.strip().split(";"):
                if "~" in line:
                    p = line.split("~")
                    if len(p) > 3 and p[2]:
                        names[p[2]] = p[1]
        except Exception:
            pass
    return names


def discover_hk(days=730, verbose=True):
    """披露易「配發結果」公告按月扫描 → 近 days 天真上市港股 (code + 上市日)。

    复用 backtest.build_hk_ipos 的缓存; 再按上市日过滤窗口, 用行情名称剔除 ETF/SPAC。
    "配發結果" 本身是 IPO 公告, 不含增发/供股。
    """
    hit = _load(_cache_path("hk", days))
    if hit is not None:
        return hit
    cutoff = (dt.date.today() - dt.timedelta(days=days)).isoformat()
    # 汇总现有 hk_ipos_* 缓存, 并尝试用 backtest 现扫窗口内月份
    ipos = {}
    for fn in os.listdir(CACHE):
        if fn.startswith("hk_ipos_") and fn.endswith(".json"):
            try:
                for x in json.load(open(os.path.join(CACHE, fn), encoding="utf-8")):
                    c = str(x.get("code") or "").zfill(5)
                    ld = x.get("listDate") or ""
                    if c and ld and (c not in ipos or ld < ipos[c]):
                        ipos[c] = ld
            except Exception:
                pass
    # 用 backtest 扫描器只补扫最近 ~5 个月(捕获最新上市), 历史由已跟踪的 hk_ipos_* 缓存覆盖,
    # 避免每次重扫整段窗口导致超时/港股样本为 0。
    try:
        import backtest
        recent = (dt.date.today() - dt.timedelta(days=150)).isoformat()
        scanned = backtest.build_hk_ipos(recent, dt.date.today().isoformat())
        for x in scanned:
            c = str(x["code"]).zfill(5)
            if c not in ipos or x["listDate"] < ipos[c]:
                ipos[c] = x["listDate"]
    except Exception as e:
        if verbose:
            print(f"[新股HK] 披露易补扫跳过: {repr(e)[:100]}")
    cand = {c: ld for c, ld in ipos.items() if ld >= cutoff}
    names = _hk_names(list(cand))
    out = []
    for c, ld in cand.items():
        nm = names.get(c, "")
        if _is_spac(nm) or re.search(r"\bETF\b|\bETN\b|交易所买卖基金", nm, re.I):
            continue
        out.append({"code": c, "name": nm, "listDate": ld})
    out.sort(key=lambda x: x["listDate"], reverse=True)
    _save(_cache_path("hk", days), out)
    if verbose:
        print(f"[新股HK] 近{days}天 IPO {len(out)} 只 (剔除ETF/SPAC)")
    return out


# ----------------------------- 美股 -----------------------------
def discover_us(days=730, verbose=True):
    """SEC EDGAR 424B4 最终招股书 → 近 days 天真上市美股。

    us_ipo.discover_ipo_universe 已内置 _is_spac / _looks_like_ipo 甄别,
    排除 SPAC 壳公司与老股增发/再融资; 424B4 为普通股 IPO, 天然不含 ETF。
    """
    hit = _load(_cache_path("us", days))
    if hit is not None:
        return hit
    try:
        import us_ipo
        cands = us_ipo.discover_ipo_universe(days=days, min_mcap_usd=0, verbose=verbose)
    except Exception as e:
        if verbose:
            print(f"[新股US] SEC 发现失败: {repr(e)[:150]}")
        cands = []
    out = []
    for c in cands:
        nm = c.get("sec_name") or c.get("name") or ""
        if _is_spac(nm) or _is_etf_us(nm):
            continue
        out.append({
            "code": c["ticker"], "name": nm,
            "listDate": c.get("doc_date") or c.get("date_424b4"),
            "price": c.get("price"), "mcap": c.get("mcap"),
        })
    _save(_cache_path("us", days), out)
    if verbose:
        print(f"[新股US] 近{days}天 IPO {len(out)} 只 (剔除ETF/SPAC/增发)")
    return out


def discover(market, days=730, verbose=True):
    return {"a": discover_a, "hk": discover_hk, "us": discover_us}[market](days=days, verbose=verbose)


if __name__ == "__main__":
    import argparse
    ap = argparse.ArgumentParser()
    ap.add_argument("--days", type=int, default=730)
    ap.add_argument("--market", default="a,hk,us")
    a = ap.parse_args()
    for m in a.market.split(","):
        rows = discover(m.strip(), days=a.days)
        print(f"\n=== {m} {len(rows)} 只 ===")
        for r in rows[:8]:
            print(" ", r)
