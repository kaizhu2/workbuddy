#!/usr/bin/env python3
"""重算 longshort 淡仓因子 IC —— point-in-time 对齐 vs 前视（对照）。

背景：lsfac.d_si / lofac.{d2c,nsf4w,si_chg4w,si_pct} 的冻结 IC 生成脚本已丢失，
无法确认当时是否做了「周五披露 + 7 天后才可得」的发布滞后对齐。
本脚本用 hkconnect 的 si.json 周度淡仓 + 腾讯 K 线，在同一份数据上重算两套 IC：

  PIT（对齐）：  淡仓周 w 的信号在其披露日 w+7 收盘后才可用，
                 前瞻收益从披露日（或其后首个交易日）收盘起算。
  NAIVE（前视）：淡仓周 w 的信号在 w 周五收盘就"可用"（现实中拿不到），
                 前瞻收益从 w 周五收盘起算 —— 即潜在未来函数的上界。

两套 IC 的差异 = 淡仓数据未对齐会造成的偏差。输出 old vs new 对照，
用于更新 live_config.js 的 lsfac_research / lofac_research。

因子定义（与 tools/refresh_crowd.py 的 crowd 快照同口径）：
  si_pct    淡仓股数 / 流通股数 × 100（流通股 = 港股通持股股数 / 持股比例 反推）
  si_chg4w  (sh_w − sh_{w−4}) / sh_{w−4} × 100        [lsfac 里叫 d_si]
  nsf4w     (hkd_w − hkd_{w−4}) / 期间 20 交易日成交额 × 100
  d2c       sh_w / 近 20 日日均成交量
  d_d2c     (d2c_w − d2c_{w−4}) / d2c_{w−4} × 100
"""
import json, os, sys, time, datetime, urllib.request
from statistics import mean, stdev

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WB = os.path.dirname(ROOT)
HK = os.path.join(WB, "lockup", "hkconnect", "data")
CFG_PATH = os.path.join(ROOT, "live_config.js")
UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"}
KLINE = "https://web.ifzq.gtimg.cn/appstock/app/hkfqkline/get?param=hk{code},day,,,400,qfq"


def load_cfg():
    s = open(CFG_PATH, encoding="utf-8").read()
    return json.loads(s[s.index("=") + 1:s.rindex("}") + 1])


def kline(code, tries=3):
    """[(date, close, vol, amount)]，amount 港元。"""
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
                    out.append((r[0], float(r[2]), float(r[5]), float(r[8]) * 1e4))
                except (IndexError, ValueError, TypeError):
                    continue
            if out:
                return out
        except Exception:
            time.sleep(0.5)
    return []


def rank(xs):
    order = sorted(range(len(xs)), key=lambda i: xs[i])
    rk = [0.0] * len(xs)
    i = 0
    while i < len(order):
        j = i
        while j + 1 < len(order) and xs[order[j + 1]] == xs[order[i]]:
            j += 1
        v = (i + j) / 2.0 + 1
        for k in range(i, j + 1):
            rk[order[k]] = v
        i = j + 1
    return rk


def spearman(a, b):
    if len(a) < 3:
        return None
    ra, rb = rank(a), rank(b)
    ma, mb = mean(ra), mean(rb)
    num = sum((x - ma) * (y - mb) for x, y in zip(ra, rb))
    den = (sum((x - ma) ** 2 for x in ra) * sum((y - mb) ** 2 for y in rb)) ** 0.5
    return num / den if den > 0 else None


def ic_stats(ics):
    n = len(ics)
    if n < 8:
        return None
    m = mean(ics)
    sd = stdev(ics)
    if sd <= 0:
        return None
    ir = m / sd
    return {"ic": round(m, 4), "ic_sd": round(sd, 4), "ir": round(ir, 3),
            "t": round(ir * n ** 0.5, 2), "pos": round(sum(1 for x in ics if x > 0) / n, 3),
            "n": n}


def main():
    cfg = load_cfg()
    codes = list(cfg["crowd"].keys())
    si = json.load(open(os.path.join(HK, "short", "si.json"), encoding="utf-8"))
    series = json.load(open(os.path.join(HK, "series.json"), encoding="utf-8"))
    sdates, shares, ratio = series["dates"], series["shares"], series["ratio"]

    weeks = si["weeks"]
    # 每周行的 code -> (sh, hkd)
    wk_rows = {}
    for w in weeks:
        wk_rows[w] = {r["c"]: (float(r.get("sh") or 0), float(r.get("hkd") or 0))
                      for r in si["rows"].get(w, [])}

    # 流通股：给定日期 -> 总股本（用 series 里 <= 该日的最后一天反推）
    def total_at(code, d):
        shs, rat = shares.get(code), ratio.get(code)
        if not shs or not rat:
            return None
        idx = None
        for i, x in enumerate(sdates):
            if x <= d:
                idx = i
            else:
                break
        if idx is None or idx >= len(shs) or idx >= len(rat):
            return None
        s, r = shs[idx], rat[idx]
        return s / (r / 100.0) if (s and r and r > 0) else None

    # 抓 K 线
    kl = {}
    t0 = time.time()
    for j, c in enumerate(codes):
        kl[c] = kline(c)
        if (j + 1) % 60 == 0:
            print(f"  kline {j+1}/{len(codes)} {time.time()-t0:.0f}s", flush=True)
    print(f"kline done {sum(1 for v in kl.values() if v)}/{len(codes)} in {time.time()-t0:.0f}s")

    # 交易日索引（用一只流动性好的标的的日期序列作日历）
    cal = sorted({x[0] for c in codes for x in kl.get(c, [])})
    def cal_idx(d):     # 第一个 >= d 的交易日索引；无则 None
        for i, x in enumerate(cal):
            if x >= d:
                return i
        return None

    H_LO, H_LS = 5, 10          # 前瞻收益：lofac 周频 5 日 / lsfac 10 日
    MIN_COVER = 15              # 单期截面最少样本

    def fwd_ret(entry_i, h):
        """entry_i 收盘买入，h 个交易日后收盘卖出的收益。"""
        if entry_i is None or entry_i + h >= len(cal):
            return None
        d0, d1 = cal[entry_i], cal[entry_i + h]
        out = {}
        for c in codes:
            rows = kl.get(c) or []
            px = {x[0]: x[1] for x in rows}
            p0, p1 = px.get(d0), px.get(d1)
            if p0 and p1 and p0 > 0:
                out[c] = p1 / p0 - 1
        return out

    def window_avg(code, end_i, key, n=20):
        rows = kl.get(code) or []
        if end_i is None or end_i - n + 1 < 0:
            return None
        vals, d0, d1 = [], cal[end_i - n + 1], cal[end_i]
        for x in rows:
            if d0 <= x[0] <= d1:
                vals.append(x[key])
        return sum(vals) / len(vals) if len(vals) >= n * 0.8 else None

    def build_panels(mode):
        """mode='pit'：披露日入场；mode='naive'：周 w 五收盘入场（前视对照）。"""
        panels = []   # (label, entry_date, {code: {factor: value}})
        for k, w in enumerate(weeks):
            if k < 4:
                continue
            rows = wk_rows[w]
            prows = wk_rows[weeks[k - 4]]
            if mode == "pit":
                entry_dt = datetime.date.fromisoformat(w) + datetime.timedelta(days=7)
                entry_i = cal_idx(entry_dt.isoformat())
                # 披露日若非交易日，cal_idx 已取其后首个交易日
                total_d = entry_dt.isoformat()
                vol_end_i = amt_end_i = entry_i
            else:
                entry_i = cal_idx(w)          # w 周五（或其后首个交易日）
                total_d = w
                vol_end_i = amt_end_i = entry_i
            if entry_i is None:
                continue
            prev_vol_i = entry_i - 20      # 4 周 ≈ 20 交易日，用于 d_d2c
            fac = {}
            for c, (sh, hkd) in rows.items():
                if sh <= 0:
                    continue
                total = total_at(c, total_d)
                psh, phkd = prows.get(c, (0.0, 0.0))
                f = {}
                if total and total > 0:
                    f["si_pct"] = sh / total * 100
                if psh > 0:
                    f["si_chg4w"] = (sh - psh) / psh * 100
                    if phkd > 0:
                        amt = window_avg_sum(c, amt_end_i, 20)
                        if amt and amt > 0:
                            f["nsf4w"] = (hkd - phkd) / amt * 100
                v = window_avg(c, vol_end_i, 2, 20)
                if v and v > 0:
                    f["d2c"] = sh / v
                    pv = window_avg(c, prev_vol_i, 2, 20)
                    if pv and pv > 0 and psh > 0:
                        f["d_d2c"] = (sh / v - psh / pv) / (psh / pv) * 100
                if f:
                    fac[c] = f
            if len(fac) >= MIN_COVER:
                panels.append((w, entry_i, fac))
        return panels

    def window_avg_sum(code, end_i, n):
        rows = kl.get(code) or []
        if end_i is None or end_i - n + 1 < 0:
            return None
        vals, d0, d1 = [], cal[end_i - n + 1], cal[end_i]
        for x in rows:
            if d0 <= x[0] <= d1:
                vals.append(x[3])
        return sum(vals) if len(vals) >= n * 0.8 else None

    def run_ic(mode, h):
        panels = build_panels(mode)
        series_ics = {f: [] for f in ["si_pct", "si_chg4w", "nsf4w", "d2c", "d_d2c"]}
        for w, entry_i, fac in panels:
            fr = fwd_ret(entry_i, h)
            if not fr:
                continue
            for f in series_ics:
                xs, ys = [], []
                for c, fdict in fac.items():
                    v = fdict.get(f)
                    # d_d2c：需要 4 周前的 d2c（用 naive/pit 各自的 entry 时点近似）
                    r = fr.get(c)
                    if v is not None and r is not None:
                        xs.append(v), ys.append(r)
                ic = spearman(xs, ys)
                if ic is not None:
                    series_ics[f].append(ic)
        return {f: ic_stats(v) for f, v in series_ics.items()}

    out = {}
    for mode in ["pit", "naive"]:
        out[mode] = {"lo5": run_ic(mode, H_LO), "ls10": run_ic(mode, H_LS)}
        print(f"--- {mode} done ---")
        for tag, d in out[mode].items():
            for f, s in d.items():
                if s:
                    print(f"  {tag} {f:9s} ic={s['ic']:+.4f} ir={s['ir']:+.3f} t={s['t']:+.2f} pos={s['pos']:.2f} n={s['n']}")
    json.dump(out, open("/tmp/si_ic_report.json", "w"), indent=1)
    print("saved /tmp/si_ic_report.json")


if __name__ == "__main__":
    main()
