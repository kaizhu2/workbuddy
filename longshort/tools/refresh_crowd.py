#!/usr/bin/env python3
"""刷新 longshort 的淡仓/南向参考表（crowd / crowd_date / fund / fund_date）。

数据源（复用 lockup/hkconnect 每日已抓取的基建，不重复造轮子）：
  - lockup/hkconnect/data/short/si.json       SFC 周度淡仓（周五披露，7 天后才可得）
  - lockup/hkconnect/data/series.json         港股通持股比例 + 持股股数（日频，T+1 披露）
  - lockup/hkconnect/data/daily/YYYY-MM-DD.json  港股通持股明细（日频）
  - 腾讯 K 线 hkfqkline                        成交量 / 成交额（用于回补天数、净做空流量）

时点对齐（关键，避免未来函数）：
  - 淡仓周报 w 的披露日 = w + 7 天；信号日 t 只用「披露日 <= t」的最近一期。
    由此选出的最新一期作为 crowd_date。
  - 南向持股 T 日盘后披露，信号日 t 用 t-1 的持股。
  - 成交额/成交量用截至信号日的滚动均值。

crowd[code] = [si, d2c, nsf, sichg, sb, ok]
  si    淡仓占流通盘 %   = 淡仓股数 / 流通股数 × 100
  d2c   回补天数          = 淡仓股数 / 近 20 日日均成交量
  nsf   净做空流量(4周)  = (本期淡仓市值 − 4 周前) / 近 4 周成交额 × 100
  sichg 淡仓 4 周变动 %  = (本期淡仓股数 − 4 周前) / 4 周前 × 100
  sb    南向净买/市值 %  = 近 20 日港股通持股增加股数 / 流通股数 × 100
  ok    是否有完整淡仓数据
"""
import json, os, sys, time, datetime, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))          # .../longshort
WB = os.path.dirname(ROOT)                                                   # .../workbuddy
HK = os.path.join(WB, "lockup", "hkconnect", "data")
CFG_PATH = os.path.join(ROOT, "live_config.js")
UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"}
KLINE = "https://web.ifzq.gtimg.cn/appstock/app/hkfqkline/get?param=hk{code},day,,,120,qfq"


def load_cfg():
    s = open(CFG_PATH, encoding="utf-8").read()
    return json.loads(s[s.index("=") + 1:s.rindex("}") + 1]), s


def save_cfg(cfg):
    body = "window.STOCK_CFG=" + json.dumps(cfg, ensure_ascii=False, separators=(",", ":")) + ";\n"
    open(CFG_PATH, "w", encoding="utf-8").write(body)
    return len(body) // 1024


def kline(code, tries=3):
    """返回 [(date, close, vol, amount), ...]，amount 单位港元。"""
    url = KLINE.format(code=code)
    for _ in range(tries):
        try:
            req = urllib.request.Request(url, headers=UA)
            d = json.load(urllib.request.urlopen(req, timeout=25))
            node = d["data"]["hk" + code]
            arr = node.get("qfqday") or node.get("day") or []
            out = []
            for r in arr:
                try:
                    dt, close, vol, amt = r[0], float(r[2]), float(r[5]), float(r[8])
                except (IndexError, ValueError, TypeError):
                    continue
                out.append((dt, close, vol, amt * 1e4))  # 成交额字段单位是万港元
            if out:
                return out
        except Exception:
            time.sleep(0.6)
    return []


def pick_latest_si_week(si, signal_date, min_cover=1200):
    """按 point-in-time 选最新已披露的完整周：披露日 = 周五 + 7 天 <= signal_date。"""
    usable = []
    for w in si["weeks"]:
        pub = datetime.date.fromisoformat(w) + datetime.timedelta(days=7)
        if pub <= signal_date and len(si["rows"].get(w, [])) >= min_cover:
            usable.append(w)
    return usable[-1] if usable else None


def build(limit=None):
    cfg, _ = load_cfg()
    codes = list(cfg["crowd"].keys())          # 只更新已有淡仓覆盖的标的
    if limit:
        codes = codes[:limit]
    if not codes:
        print("no crowd codes, skip"); return

    si = json.load(open(os.path.join(HK, "short", "si.json"), encoding="utf-8"))
    series = json.load(open(os.path.join(HK, "series.json"), encoding="utf-8"))
    dates = series["dates"]
    ratio = series["ratio"]     # 港股通持股比例 %（日频）
    shares = series["shares"]   # 港股通持股股数（日频）

    # 信号日：以 hkconnect 南向数据最新交易日为准（T+1 披露，故持股用 t-1）
    daily_dir = os.path.join(HK, "daily")
    sb_dates = sorted(f[:-5] for f in os.listdir(daily_dir) if f.endswith(".json") and not f.endswith(".empty"))
    signal_date = datetime.date.fromisoformat(sb_dates[-1])
    week = pick_latest_si_week(si, signal_date)
    if not week:
        print("no point-in-time SI week available, skip"); return

    si_row = {r["c"]: r for r in si["rows"][week]}
    # 前 4 周的淡仓（用于 4 周变动）
    wi = si["weeks"].index(week)
    prev_week = si["weeks"][max(0, wi - 4)]
    si_prev = {r["c"]: r for r in si["rows"].get(prev_week, [])}

    # 持股/成交的对齐索引：signal_date 对应的最后一个交易日索引（保守用 t-1）
    def idx_at(d):
        idx = None
        for i, x in enumerate(dates):
            if x <= d:
                idx = i
            else:
                break
        return idx
    ti = idx_at(signal_date.isoformat())
    t1 = max(0, (ti or 0) - 1)          # 南向持股 t-1
    t20 = max(0, t1 - 19)               # 近 20 日窗口起点
    amt20 = 20                          # 成交额窗口（与 nsf 口径一致用 4 周≈20 交易日）

    new_crowd = {}
    ok_n = 0
    t0 = time.time()
    for j, code in enumerate(codes):
        r = si_row.get(code)
        sh = float(r.get("sh") or 0) if r else 0.0
        hkd = float(r.get("hkd") or 0) if r else 0.0
        rp = si_prev.get(code)
        sh_prev = float(rp.get("sh") or 0) if rp else 0.0
        hkd_prev = float(rp.get("hkd") or 0) if rp else 0.0

        # 流通股数：港股通持股股数 / 持股比例（analysis.py 同款反推）
        shs = shares.get(code, [])
        rat = ratio.get(code, [])
        total = None
        if t1 < len(shs) and t1 < len(rat) and shs[t1] and rat[t1] and rat[t1] > 0:
            total = shs[t1] / (rat[t1] / 100.0)

        si_pct = round(sh / total * 100, 2) if (sh and total and total > 0) else None
        sichg = round((sh - sh_prev) / sh_prev * 100, 1) if (sh and sh_prev > 0) else None

        # 南向净买/市值：近 20 日持股增加 / 流通股数
        sb = None
        if t1 < len(shs) and t20 < len(shs) and total and total > 0:
            sb = round((shs[t1] - shs[t20]) / total * 100, 2)

        # 回补天数 & 净做空流量：需要成交量/额
        d2c = nsf = None
        kl = kline(code)
        if kl and len(kl) >= 20:
            vols = [x[2] for x in kl[-20:]]
            amts = [x[3] for x in kl[-amt20:]]
            vavg = sum(vols) / len(vols)
            amt_sum = sum(amts)
            if vavg > 0 and sh:
                d2c = round(sh / vavg, 1)
            if amt_sum > 0 and hkd:
                nsf = round((hkd - hkd_prev) / amt_sum * 100, 2)

        ok = bool(sh and total and total > 0)
        new_crowd[code] = [si_pct, d2c, nsf, sichg, sb, ok]
        if ok:
            ok_n += 1
        if (j + 1) % 50 == 0:
            print(f"  {j+1}/{len(codes)}  {((time.time()-t0)):.0f}s", flush=True)

    prev_week = cfg.get("crowd_date")
    cfg["crowd"] = new_crowd
    cfg["crowd_date"] = week
    cfg["fund_date"] = signal_date.isoformat()
    cfg["_comment"] = (cfg.get("_comment") or "").replace(
        "frozen research artifacts, as requested.",
        "bt/lsfac.ic/combo & lofac.ic/combo/deploy are research artifacts; "
        "crowd/fund refreshed by tools/refresh_crowd.py with point-in-time alignment.")
    kb = save_cfg(cfg)
    print(f"crowd_date {prev_week} -> {week} | signal_date {signal_date} | ok {ok_n}/{len(codes)} | live_config.js {kb}KB")


if __name__ == "__main__":
    lim = int(sys.argv[1]) if len(sys.argv) > 1 and sys.argv[1].isdigit() else None
    build(lim)
