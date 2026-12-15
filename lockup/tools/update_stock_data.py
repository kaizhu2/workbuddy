#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""lockup 个股数据统一增量更新 (A股/港股/美股 + 债券/公司行动/补充事件)

可本地运行, 也可由 GitHub Actions 每日调度 (见 .github/workflows/lockup-data-update.yml)。
步骤:
 1. 刷新港股通名单/上市日缓存 (fetch_lockup, 强制刷新名单)
 2. 增量解析近期港股IPO披露易「配发结果公告」禁售承诺 (hk_official, 自动覆盖新上市)
 3. 重建 a/hk/us 明细 + index (build_stock_detail; A股解禁全量重抓, 自动含新股)
 4. 美股: 现价刷新 + SEC 招股书自动发现新IPO(lock-up 期限/股数按招股书原文核定);
    人工条目中标注"待校准"的, 用 cache/us_calibrated.json 的招股书核定数据升级
 5. 重建 bond(可转债) / equity_actions(股本变动) / extra(送转/配售锁定/港股CB)
"""
import os, sys, json, time, subprocess, datetime as dt

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TOOLS = os.path.join(ROOT, "tools")
CACHE = os.path.join(TOOLS, "cache")
OUT = os.path.join(ROOT, "data", "stock")
UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/126"}
sys.path.insert(0, TOOLS)


def run(script, **kw):
    print(f"\n===== {script} =====", flush=True)
    r = subprocess.run([sys.executable, os.path.join(TOOLS, script)], cwd=TOOLS, **kw)
    if r.returncode != 0:
        print(f"!! {script} 退出码 {r.returncode} (继续后续步骤)")


def force_refresh_caches():
    """删除带时效的缓存前先备份, 保证 workflow 每次都拉新名单/行情; 失败可回滚"""
    import shutil
    for name in ("ggt_list.json", "hk_quotes.json"):
        p = os.path.join(CACHE, name)
        if os.path.exists(p):
            shutil.copy2(p, p + ".bak")
            os.remove(p)


def restore_caches_if_missing():
    """名单/行情拉取失败时回滚到备份, 绝不让空数据覆盖已有结果"""
    import shutil
    for name in ("ggt_list.json",):
        p = os.path.join(CACHE, name)
        ok = os.path.exists(p) and os.path.getsize(p) > 100
        if not ok:
            bak = p + ".bak"
            if os.path.exists(bak):
                shutil.copy2(bak, p)
                print("!! 拉取失败, 回滚缓存:", name)
            else:
                raise RuntimeError("ggt_list 缓存缺失且无备份, 中止以免覆盖港股数据")


def _ggt_via_curl():
    """深交所对 requests 指纹会重置连接, 用 curl 拉港股通名单"""
    import subprocess, urllib.parse
    h = ["curl", "-sS", "--max-time", "25", "-H", "User-Agent: Mozilla/5.0",
         "-H", "Referer: https://www.szse.cn/szhk/hkbussiness/underlylist/"]
    rows, pno = [], 1
    while True:
        url = ("https://www.szse.cn/api/report/ShowReport/data?" +
               urllib.parse.urlencode(dict(SHOWTYPE="JSON", CATALOGID="SGT_GGTBDQD",
                                           TABKEY="tab1", PAGENO=pno, random="0.123")))
        out = subprocess.run(h + [url], capture_output=True).stdout.decode("utf-8", "ignore")
        d = json.loads(out)[0]
        rows += d["data"]
        if len(rows) >= int(d["metadata"]["recordcount"]):
            break
        pno += 1
        if pno > 60:
            break
    return [{"code": r["zqdm"], "name": r["zqjc"]} for r in rows]


def retry_ggt(times=3):
    """强制重试港股通名单拉取(删缓存→重拉, requests失败改用curl), 全部失败则回滚备份"""
    import fetch_lockup
    for i in range(times):
        try:
            p = os.path.join(CACHE, "ggt_list.json")
            if os.path.exists(p):
                os.remove(p)
            try:
                ggt = fetch_lockup.get_ggt_list()
            except Exception:
                ggt = _ggt_via_curl()
            if ggt and len(ggt) > 100:
                fetch_lockup.save_cache("ggt_list.json", ggt)
                return ggt
        except Exception as e:
            print(f"!! ggt 第{i+1}次失败:", repr(e)[:120])
            time.sleep(3)
    restore_caches_if_missing()
    return fetch_lockup.get_ggt_list()


def refresh_hk_official():
    """增量解析近期港股IPO官方禁售承诺 (港股通 + 近2年新上市, 剔除ETF/SPAC)"""
    import hk_official, importlib
    importlib.reload(hk_official)
    import fetch_lockup, new_listings
    ggt = retry_ggt()
    # 合并港股通名单 + 近2年新上市(含非港股通), 统一口径
    new_hk = new_listings.discover_hk(days=730)
    by = {s["code"]: s for s in ggt}
    for x in new_hk:
        by.setdefault(x["code"], {"code": x["code"], "name": x.get("name") or x["code"]})
    stock_list = list(by.values())
    listing = fetch_lockup.get_hk_listing_dates([s["code"] for s in stock_list])
    for x in new_hk:
        if x["code"] not in listing:
            listing[x["code"]] = x["listDate"]
    # 只对最近 24 个月内上市、且尚未有官方解析的股票做增量解析
    official = hk_official.load("hk_official.json", 3650) or {}
    cutoff = (dt.date.today() - dt.timedelta(days=730)).isoformat()
    todo = [s for s in stock_list if listing.get(s["code"], "") >= cutoff and s["code"] not in official]
    print(f"[HK官方] 待增量解析新IPO: {len(todo)} 只 {[s['code'] for s in todo][:12]}")
    if todo:
        hk_official.fetch_official_lockups(todo, listing)
    restore_caches_if_missing()


def refresh_us():
    """美股: 现价刷新 + 新上市美股自动发现(SEC EDGAR 招股书核定)

    自动发现不再依赖东方财富 push2 (GitHub Runner 上会地域性失效),
    改用 SEC EDGAR 官方接口:
      - 全文检索 424B4(最终招股书) 发现 IPO
      - 解析招股书得到 lock-up 期限 / 发行价 / 锁定股数
      - 腾讯批量行情刷新现价
    """
    import requests
    import build_stock_detail as bsd
    import us_ipo

    def sina_px(code):
        """新浪美股日K 末条收盘价 (备用价源, 腾讯失败时兜底)"""
        try:
            r = requests.get("https://stock.finance.sina.com.cn/usstock/api/json_v2.php/US_MinKService.getDailyK",
                             params={"symbol": code, "___qn": 3}, headers=UA, timeout=15)
            a = json.loads(r.text)
            return round(float(a[-1]["c"]), 2) if a else None
        except Exception:
            return None

    old = json.load(open(os.path.join(OUT, "us.json")))
    us, new_codes = {}, []

    # 招股书校准数据 (由 calibrate_us.py 生成, 静态提交到仓库, 供人工条目升级)
    cal_path = os.path.join(CACHE, "us_calibrated.json")
    cal = {}
    if os.path.exists(cal_path):
        try:
            cal = json.load(open(cal_path, encoding="utf-8"))
        except Exception:
            cal = {}

    # 1) 腾讯批量行情 (0.2s/40只, 远快于新浪逐个请求)
    manual_codes = [c for c, *_ in bsd.US_MANUAL]
    quotes = us_ipo.qq_quotes(manual_codes)
    print(f"[US] 腾讯行情有效 {len(quotes)}/{len(manual_codes)} 只")

    for code, name, ld, evs in bsd.US_MANUAL:
        p = quotes.get(code, {}).get("price") or sina_px(code) or (old.get(code, {}).get("e") or [{}])[0].get(6)
        c = cal.get(code)
        if c and c.get("lock_days"):
            # 招股书核定: 用招股书原文替换人工推算 (锚点 doc_date > 提交日 > 上市日)
            cand = {
                "doc_date": c.get("doc_date") or c.get("source_date") or c.get("listing_day"),
                "price": c.get("price") or p,
                "lock_days": c.get("lock_days"),
                "lock_shares": c.get("lock_shares"),
                "shares_out": c.get("shares_out"),
                "tranche_shares": c.get("tranche_shares") or {},
            }
            cevents, _ = us_ipo.build_events(cand)
            if cevents:
                e = []
                for ev in cevents:
                    ev = list(ev)
                    ev[5] = round(ev[3] * p, 1) if (ev[3] and p) else None
                    e.append(ev)
                us[code] = {"n": name, "ld": ld, "ts": None, "e": e}
                print(f"    ~ {code} 招股书核定 {len(e)} 批 (锚点 {cand['doc_date']})")
                continue
        # 无招股书数据: 保留人工推算条目
        e = []
        for (d, t, k, sh, r, holders, note) in evs:
            mcap = round(sh * p, 1) if (p and sh) else None
            e.append([d, t, k, sh, r, mcap, p, len(holders), holders, note, 1])
        us[code] = {"n": name, "ld": ld, "ts": None, "e": e}

    # 2) SEC EDGAR 自动发现近2年新上市美股 (lock-up 期限按招股书核定)
    #    统一口径: days=730, 不设市值门槛; us_ipo 已剔除 SPAC/增发, 这里再叠加 ETF 名称过滤
    try:
        import new_listings
        cands = us_ipo.discover_ipo_universe(days=730, min_mcap_usd=0)
        cands = [c for c in cands
                 if not new_listings._is_spac(c.get("sec_name") or c.get("name") or "")
                 and not new_listings._is_etf_us(c.get("sec_name") or c.get("name") or "")]
    except Exception as e:
        print("!! SEC IPO 发现失败:", repr(e)[:200])
        cands = []

    for cand in cands:
        code = cand["ticker"]
        if code in us or not code.isalpha():
            continue
        events, basis = us_ipo.build_events(cand)
        if not events:
            continue
        ld = cand.get("doc_date") or cand.get("date_424b4")
        us[code] = {"n": cand.get("sec_name") or cand["name"], "ld": ld,
                    "ts": None, "e": events}
        new_codes.append(code)
        print(f"    + {code} {cand['name'][:26]:28s} {ld} lock={cand.get('lock_days')} [{basis}]")

    with open(os.path.join(OUT, "us.json"), "w", encoding="utf-8") as f:
        json.dump(us, f, ensure_ascii=False, separators=(",", ":"))
    print(f"[US] {len(us)} 只 (SEC 自动发现新增: {len(new_codes)} -> {new_codes})")
    return new_codes


def update_us_index():
    """重算 index.json 的 us 部分 (需在 build_stock_detail 之后运行, 保留 A/HK 部分)"""
    p = os.path.join(OUT, "index.json")
    idx = json.load(open(p))
    us = json.load(open(os.path.join(OUT, "us.json")))
    rows = []
    today = dt.date.today().isoformat()
    for code, v in us.items():
        fut = [e for e in v["e"] if e[0] >= today]
        rows.append([code, v["n"], "us", len(v["e"]), fut[0][0] if fut else None, fut[0][4] if fut else None])
    idx["us"] = sorted(rows, key=lambda x: x[0])
    idx["asof"] = today
    with open(p, "w", encoding="utf-8") as f:
        json.dump(idx, f, ensure_ascii=False, separators=(",", ":"))
    print("[index] us 部分已更新:", len(rows), "只")


def main():
    t0 = time.time()
    force_refresh_caches()
    try:
        refresh_hk_official()
    except Exception as e:
        print("!! hk_official 增量失败:", repr(e)[:200])
    restore_caches_if_missing()             # 绝不让空名单覆盖港股
    run("build_stock_detail.py")           # a/hk/us 明细 + index (A股全量, 自动含新股)
    try:
        refresh_us()                        # 美股现价 + 新IPO自动发现
        update_us_index()
    except Exception as e:
        print("!! refresh_us 失败:", repr(e)[:200])
    run("build_bond.py")                    # A股可转债
    run("build_equity.py")                  # 港股股本变动/公司行动
    run("build_extra.py")                   # 送转股/配售锁定期/港股CB
    # 汇总
    print(f"\n===== 汇总 ({time.time()-t0:.0f}s) =====")
    for f in ("index.json", "a.json", "hk.json", "us.json", "bond.json", "equity_actions.json", "extra.json"):
        p = os.path.join(OUT, f)
        if os.path.exists(p):
            d = json.load(open(p))
            n = d.get("n") or (len(d.get("d", d)) if isinstance(d.get("d", {}), dict) else "?")
            print(f"  {f}: asof={d.get('asof')} n={n}")
    # 最终校验: 港股数据量异常则报错退出(非零退出码让 workflow 显式失败)
    hk = json.load(open(os.path.join(OUT, "hk.json")))
    if len(hk) < 100:
        print(f"!! 校验失败: hk.json 仅 {len(hk)} 只, 数据异常")
        sys.exit(1)


if __name__ == "__main__":
    main()
