# -*- coding: utf-8 -*-
"""CCASS 每日更新：仅重算「异动看板 dash」，注入到已固化的 data.js。

设计要点
--------
* 回测 / 画像字段（style / cohorts / yearly / oos / parts / part_sig /
  part_holdings / part_act / part_last / split / th / bt_* ...）一律不重算，
  原样保留在 data.js 中 —— 这些依赖本地历史大 CSV，按需求固定不动。
* 只更新 asof / generated / dash / live_rows / live_stocks。
* 依赖随仓库提交的轻量文件，可在 GitHub Actions 干净环境直接运行，
  不需要 91M/137M 的历史 bigchanges / holdings / prices 文件。
* 抓取 bigchanges 用 requests.Session（已验证可直连），无需 chromium。
"""
import json
import math
import random
import re
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path

import numpy as np
import pandas as pd
import requests

HERE = Path(__file__).resolve().parent          # CCASS/_pipeline
ROOT = HERE.parent                              # CCASS
DATA_JS = ROOT / "data.js"
HKT = timezone(timedelta(hours=8))

BIG_MV_MIN = 1e9        # 单笔大额转移市值门槛 10 亿港元
MCAP_MIN = 1e10         # 公司总市值门槛 100 亿港元（异动市值的计算口径仍为港股流通市值 f44）
MV_MIN = 1e8            # 异动市值下限 1 亿港元


# ---------------- 抓取 ----------------
UAS = [
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36",
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15",
]


def fetch_bigchanges(attempts=14):
    """多 UA / 多 URL 变体 / 随机参数 + 递增退避，对抗 GitHub 出口 IP 的间歇 403。"""
    base = "https://webb-database.com/ccass/bigchanges.asp"

    def make_url(i):
        r = random.randint(100000, 999999)
        if i % 3 == 0:
            return base + "?r=" + str(r)
        if i % 3 == 1:
            return base
        return "http://webb-database.com/ccass/bigchanges.asp?r=" + str(r)

    referers = [
        "https://webb-database.com/",
        "https://webb-database.com/ccass/bigchanges.asp",
        "https://www.google.com/",
    ]
    sess = requests.Session()
    last = None
    for attempt in range(attempts):
        url = make_url(attempt)
        headers = {
            "User-Agent": UAS[attempt % len(UAS)],
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Accept-Language": "en-US,en;q=0.9",
            "Referer": referers[attempt % len(referers)],
            "Cache-Control": "no-cache",
        }
        try:
            r = sess.get(url, timeout=(10, 40), headers=headers)
            h = r.text
            m = re.search(r"Big CCASS changes on ([\d-]+)", h)
            if m and h.count("chldchg") > 50 and "Forbidden" not in h[:3000]:
                if attempt:
                    print(f"抓取在第 {attempt + 1} 次尝试成功")
                return m.group(1), h
            last = (f"status={r.status_code} len={len(h)} date={m.group(1) if m else None} "
                    f"chldchg={h.count('chldchg')}")
        except Exception as e:
            last = f"exception={type(e).__name__}: {e}"
        if attempt < attempts - 1:
            delay = min(3 + attempt * 2, 20) + random.uniform(0, 2)
            print(f"抓取第 {attempt + 1}/{attempts} 次失败: {last}; {delay:.1f}s 后退避重试…")
            time.sleep(delay)
    print("抓取全部失败(疑似数据源对云端出口 IP 限流): " + str(last))
    return None, None


def fetch_quotes(codes):
    quotes = {}
    sess = requests.Session()
    sess.headers.update({"User-Agent": UAS[0]})
    for k in range(0, len(codes), 60):
        chunk = codes[k:k + 60]
        try:
            r = sess.get("https://qt.gtimg.cn/q=" + ",".join("hk" + c for c in chunk), timeout=(8, 20))
            txt = r.content.decode("gbk", errors="replace")
            for mm in re.finditer(r'v_hk(\d{5})="([^"]*)"', txt):
                f = mm.group(2).split("~")
                price = float(f[3]) if len(f) > 3 and f[3] else np.nan
                mcap = float(f[45]) if len(f) > 45 and f[45] else np.nan
                fmcap = float(f[44]) if len(f) > 44 and f[44] else np.nan
                if not (np.isfinite(fmcap) and fmcap > 0):
                    fmcap = mcap
                cname = f[1].strip() if len(f) > 1 and f[1].strip() else ""
                quotes[mm.group(1).zfill(5)] = dict(price=price, mcap_yi=mcap, fmcap_yi=fmcap, cname=cname)
        except Exception as e:
            print("行情批次失败:", e)
    return quotes


# ---------------- 解析 ----------------
def parse_events(h):
    recs = []
    for r in re.findall(r"<tr[^>]*>(.*?)</tr>", h, re.S):
        if "chldchg" not in r:
            continue
        tds = [re.sub("<[^>]+>", "", t).strip() for t in re.findall(r"<td[^>]*>(.*?)</td>", r, re.S)]
        lk = [x.replace("&amp;", "&") for x in re.findall(r'href="([^"]+)"', r)]
        if len(tds) < 6 or not lk:
            continue
        pm = re.search(r"[?&]part=(\d+)", lk[1]) if len(lk) > 1 else None
        try:
            chg = float(tds[4])
        except ValueError:
            continue
        recs.append(dict(code=tds[1].zfill(5), name=tds[2].split(":")[0],
                         partID=int(pm.group(1)) if pm else None, pname=tds[3], chg=chg / 100.0))
    return pd.DataFrame(recs)


def clean(o):
    if isinstance(o, dict):
        return {k: clean(v) for k, v in o.items()}
    if isinstance(o, list):
        return [clean(x) for x in o]
    if isinstance(o, float) and not math.isfinite(o):
        return None
    return o


# ---------------- 主流程 ----------------
def main():
    asof, h = fetch_bigchanges()
    if not asof or not h:
        print("SKIP: 数据源 webb-database.com 本轮不可达，未改动 data.js；后续时点自动重试。")
        return
    ev = parse_events(h)
    if len(ev) == 0:
        raise RuntimeError("解析到 0 条事件，疑似页面结构变化，中止以保护 data.js")
    print(f"日期 {asof} | 事件行 {len(ev)} | 股票 {ev.code.nunique()}")

    # 参与者类型 / 名字
    pf = pd.read_csv(HERE / "participants_full.csv")
    p2t = dict(zip(pf.c0.astype(int), pf.c1.fillna("").str[0].map(
        {"B": "brok", "C": "cust", "A": "cc", "N": "oth", "P": "oth"})))
    p2n = dict(zip(pf.c0.astype(int), pf.c2.astype(str)))
    ev["ptype"] = ev.partID.map(lambda p: p2t.get(p, "oth") if pd.notna(p) else "oth")
    ev.loc[ev.pname.str.contains("HKSCC NOMINEES", case=False, na=False), "ptype"] = "cc"

    # 具名参与者历史风格（10 年, n>=30）
    def sigmap(path):
        d = {}
        for r in pd.read_csv(path).itertuples():
            if r.n >= 30 and np.isfinite(r.mean_bp):
                d[int(r.part)] = (float(r.mean_bp), float(r.t))
        return d

    SIG_B = sigmap(HERE / "parts_buy_10y.csv")
    SIG_S = sigmap(HERE / "parts_sell_10y.csv")
    bt = json.load(open(HERE / "backtest10y.json", encoding="utf-8"))
    # 按 (type, key) 建索引，避免「净转入」与「净转出」同 key 互相覆盖
    style_map = {(r["type"], r["key"]): dict(mean_bp=r["mean_bp"], t=r["t"]) for r in bt["style_all"]}
    TOP_PIDS = set(json.load(open(HERE / "top_pids.json", encoding="utf-8")))

    # 行情
    codes = sorted(ev.code.unique())
    quotes = fetch_quotes(codes)
    print("行情:", len(quotes), "/", len(codes))
    ev["mktcap"] = ev.code.map(lambda c: quotes.get(c, {}).get("mcap_yi", np.nan) * 1e8 if c in quotes else np.nan)
    ev["float_mcap"] = ev.code.map(lambda c: quotes.get(c, {}).get("fmcap_yi", np.nan) * 1e8 if c in quotes else np.nan)
    ev["price"] = ev.code.map(lambda c: quotes.get(c, {}).get("price", np.nan))
    ev["name"] = ev.apply(lambda r: quotes.get(r.code, {}).get("cname") or r["name"], axis=1)
    ev = ev[ev.mktcap >= MCAP_MIN]   # 仅保留总市值 >= 100 亿港元
    print("总市值>=100亿后:", len(ev), "行", ev.code.nunique(), "只")

    def sname(pid, fallback):
        nm = p2n.get(pid if pid is not None else -1, "")
        return (nm[:14] or fallback) if nm else fallback

    dash = []
    for c, gdf in ev.groupby("code"):
        is_top = bool(TOP_PIDS) and gdf.partID.dropna().astype(int).isin(TOP_PIDS).any()
        net_chg = float(gdf.chg.sum())
        cap0 = gdf.float_mcap.iloc[0] if np.isfinite(gdf.float_mcap.iloc[0]) else np.nan
        big_mv = float(gdf.chg.abs().max() * cap0) if np.isfinite(cap0) else 0.0
        if abs(net_chg) < 0.003 and big_mv < BIG_MV_MIN:
            continue

        # 卖方→买方 贪心大额配对分析（按剩余量动态扣减，避免重复计入）
        sell = gdf[gdf.chg < 0].sort_values("chg")
        buy = gdf[gdf.chg > 0].sort_values("chg", ascending=False)
        srem = []
        for _, r in sell.iterrows():
            if pd.notna(r.partID):
                srem.append([int(r.partID), r.ptype, str(r.pname)[:14], float(-r.chg)])
        remb = []
        for _, r in buy.iterrows():
            if pd.notna(r.partID):
                remb.append([int(r.partID), r.ptype, str(r.pname)[:14], float(r.chg)])

        si = bi = 0
        pairs = []
        while si < len(srem) and bi < len(remb):
            sp, stype, sn, sv = srem[si]
            bp, btype, bn, bv = remb[bi]
            amt = min(sv, bv)
            if amt > 1e-9:
                pairs.append((sp, stype, sn, bp, btype, bn, amt))
            srem[si][3] -= amt
            remb[bi][3] -= amt
            if srem[si][3] <= 1e-9:
                si += 1
            if remb[bi][3] <= 1e-9:
                bi += 1

        num = den = 0.0
        detail = []
        for sp, stype, sn, bp, btype, bn, amt in pairs:
            sb, bb_ = SIG_S.get(sp), SIG_B.get(bp)
            vals = [x[0] for x in (sb, bb_) if x]
            if vals:
                bpv = float(np.mean(vals))
                src = "具名"
                tag = f"{sname(sp, sn or stype)} → {sname(bp, bn or btype)}"
            else:
                st = style_map.get(("转移对", f"{stype}→{btype}"))
                if not st:
                    continue
                bpv = st["mean_bp"]
                src = "类型"
                tag = f"{stype}→{btype}"
            w = amt * np.tanh(amt / 0.01)
            num += bpv * np.tanh(amt / 0.01) * w
            den += w
            detail.append(dict(kind=tag, rel=amt, bp=bpv, src=src))

        for sp, stype, sn, v in srem:
            if v >= 0.0025:
                sb = SIG_S.get(sp)
                if sb:
                    bpv, src, tag = sb[0], "具名", f"{sname(sp, sn)} 净转出CCASS"
                else:
                    st = style_map.get(("净转出", stype))
                    if not st:
                        continue
                    bpv, src, tag = st["mean_bp"], "类型", f"{stype}→外部 净转出CCASS"
                w = v * np.tanh(v / 0.01)
                num += bpv * np.tanh(v / 0.01) * w
                den += w
                detail.append(dict(kind=tag, rel=v, bp=bpv, src=src))

        for bp, btype, bn, v in remb:
            if v >= 0.0025:
                bb2 = SIG_B.get(bp)
                if bb2:
                    bpv, src, tag = bb2[0], "具名", f"外部→{sname(bp, bn)} 净转入CCASS"
                else:
                    st = style_map.get(("净转入", btype))
                    if not st:
                        continue
                    bpv, src, tag = st["mean_bp"], "类型", f"外部→{btype} 净转入CCASS"
                w = v * np.tanh(v / 0.01)
                num += bpv * np.tanh(v / 0.01) * w
                den += w
                detail.append(dict(kind=tag, rel=v, bp=bpv, src=src))

        if den <= 0:
            continue
        score_bp = num / den
        score = 100 * np.tanh(score_bp / 80)
        sug = "偏多" if score >= 25 else ("偏空" if score <= -25 else "观望")

        # 异动涉及市值：取 max(总转入比例, 总转出比例) × 港股流通市值，
        # 既避免内部互转被双倍计数，又精确保留单边净存仓/提仓规模。
        cap = gdf.float_mcap.iloc[0] if np.isfinite(gdf.float_mcap.iloc[0]) else np.nan
        buy_sum = float(gdf.loc[gdf.chg > 0, "chg"].sum())
        sell_sum = float((-gdf.loc[gdf.chg < 0, "chg"]).sum())
        gross_rel = max(buy_sum, sell_sum)
        mv_raw = float(gross_rel * cap) if np.isfinite(cap) else np.nan
        mv_chg = min(mv_raw, cap) if np.isfinite(mv_raw) and np.isfinite(cap) else mv_raw
        if not (np.isfinite(mv_chg) and mv_chg >= MV_MIN):
            continue

        net_in_rel = net_chg
        detail.sort(key=lambda x: -abs(x["rel"]))
        # 保留前 3 条主要转移构成，并将「净额」固定置于末尾作为汇总行
        detail = detail[:3] + [dict(kind="净额(全部转入−转出相抵)", rel=float(net_in_rel), bp=0.0, src="净额")]

        tags = []
        if mv_chg >= 1e9:
            tags.append("异动超10亿")
        if is_top:
            tags.append("TOP20参与者")
        if big_mv >= BIG_MV_MIN:
            tags.append(f"大额转移{big_mv / 1e8:.0f}亿")
        if np.isfinite(mv_raw) and np.isfinite(cap) and mv_raw > cap:
            tags.append("口径存疑")
        if net_in_rel >= 0.005:
            tags.append(f"净转入CCASS+{net_in_rel * 100:.1f}%")
        elif net_in_rel <= -0.005:
            tags.append(f"净转出CCASS{net_in_rel * 100:.1f}%")
        if gdf.chg.abs().max() >= 0.01:
            tags.append("超1%大额")

        dash.append(dict(code=c, name=gdf.name.iloc[0], day=asof,
                         chg_net=net_chg, mv_changed=mv_chg, big_mv=float(big_mv),
                         mktcap=float(gdf.mktcap.iloc[0]) if np.isfinite(gdf.mktcap.iloc[0]) else None,
                         float_mcap=float(gdf.float_mcap.iloc[0]) if np.isfinite(gdf.float_mcap.iloc[0]) else None,
                         score=float(score), sug=sug, tags=tags,
                         detail=detail, n_parts=int(len(gdf)), top20=bool(is_top)))
    dash.sort(key=lambda x: -(x["mv_changed"] or 0))
    print("看板:", len(dash), "只")

    # ---- 注入 data.js：只改每日字段，其余原样保留 ----
    raw = DATA_JS.read_text(encoding="utf-8")
    m = re.match(r"\s*window\.CCASS_DATA\s*=\s*(\{.*\})\s*;?\s*$", raw, re.S)
    if not m:
        raise RuntimeError("data.js 格式异常，无法解析 window.CCASS_DATA")
    data = json.loads(m.group(1))
    new_dash = clean(dash)
    if (data.get("asof") == asof and data.get("dash") == new_dash
            and data.get("live_rows") == len(ev) and data.get("live_stocks") == len(dash)):
        print(f"SKIP: asof={asof} 与看板内容无变化，未改动 data.js（幂等）")
        return
    data["asof"] = asof
    data["generated"] = datetime.now(HKT).strftime("%Y-%m-%d %H:%M")
    data["dash"] = new_dash
    data["live_rows"] = len(ev)
    data["live_stocks"] = len(dash)
    out = "window.CCASS_DATA=" + json.dumps(clean(data), ensure_ascii=False, allow_nan=False)
    DATA_JS.write_text(out, encoding="utf-8")
    print(f"已更新 {DATA_JS.name}: asof={asof}, dash={len(dash)}, live_rows={len(ev)}")


if __name__ == "__main__":
    main()
