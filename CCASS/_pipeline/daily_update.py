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
* 抓取 bigchanges 用 requests（已验证可直连），无需 chromium。
"""
import json, re, math, random, time
from pathlib import Path
from datetime import datetime

import numpy as np
import pandas as pd
import requests

HERE = Path(__file__).resolve().parent          # CCASS/_pipeline
ROOT = HERE.parent                              # CCASS
DATA_JS = ROOT / "data.js"
BIG_MV_MIN = 1e9        # 单笔大额转移市值门槛 10 亿港元
MCAP_MIN = 1e10         # 公司总市值门槛 100 亿港元（异动市值的计算口径仍为港股市值 f44）
MV_MIN = 1e8            # 异动市值下限 1 亿港元


# ---------------- 抓取 ----------------
UAS = [
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36",
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121 Safari/537.36",
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17 Safari/605.1.15",
]


def fetch_bigchanges(attempts=14):
    """多 UA / 多 URL 变体 / 随机参数 + 递增退避, 对抗 GitHub 出口 IP 的间歇 403。

    数据源 webb-database.com 会对 GitHub Actions 的共享云出口 IP 间歇限流(403)。
    这里把重试窗口拉长到约 2~3 分钟(带抖动的递增退避), 并在全部失败时返回
    ``(None, None)`` 由调用方优雅跳过 —— 绝不因数据源临时限流而让定时 workflow
    抛出红色失败。webb 站点本身在 https/http、带/不带随机参数下内容一致, 轮换
    这些变体可绕过部分基于单一 URL 的缓存/拦截。
    """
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
            r = requests.get(url, timeout=40, headers=headers)
            h = r.text
            m = re.search(r"Big CCASS changes on ([\d-]+)", h)
            # 成功判据: 有日期、有足够数据行、且不是 403 拦截页
            if m and h.count("chldchg") > 50 and "Forbidden" not in h[:3000]:
                if attempt:
                    print(f"抓取在第 {attempt+1} 次尝试成功")
                return m.group(1), h
            last = (f"status={r.status_code} len={len(h)} date={m.group(1) if m else None} "
                    f"chldchg={h.count('chldchg')}")
        except Exception as e:
            last = f"exception={type(e).__name__}: {e}"
        if attempt < attempts - 1:
            delay = min(3 + attempt * 2, 20) + random.uniform(0, 2)
            print(f"抓取第 {attempt+1}/{attempts} 次失败: {last}; {delay:.1f}s 后退避重试…")
            time.sleep(delay)
    print("抓取全部失败(疑似数据源对云端出口 IP 限流): " + str(last))
    return None, None


def fetch_quotes(codes):
    quotes = {}
    for k in range(0, len(codes), 60):
        chunk = codes[k:k + 60]
        try:
            r = requests.get("https://qt.gtimg.cn/q=" + ",".join("hk" + c for c in chunk), timeout=20)
            txt = r.content.decode("gbk", errors="replace")
            for mm in re.finditer(r'v_hk(\d{5})="([^"]*)"', txt):
                f = mm.group(2).split("~")
                price = float(f[3]) if len(f) > 3 and f[3] else np.nan
                mcap = float(f[45]) if len(f) > 45 and f[45] else np.nan
                fmcap = float(f[44]) if len(f) > 44 and f[44] else np.nan
                if not (np.isfinite(fmcap) and fmcap > 0):
                    fmcap = mcap
                cname = f[1].strip() if len(f) > 1 and f[1].strip() else ""   # 中文简称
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
        # 数据源临时限流/不可达：优雅跳过，保留上一份 data.js 快照。
        # 不要让定时 workflow 报红——这是外部数据源的临时现象，不是看板故障；
        # 后续时点( workflow 配了多个 cron )会自动重试。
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
    # 异常清洗：完全不剔除（单行 >60%、股票级 >300% 均保留）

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
    style_map = {r["key"]: dict(mean_bp=r["mean_bp"], t=r["t"]) for r in bt["style_all"]}
    TOP_PIDS = set(json.load(open(HERE / "top_pids.json", encoding="utf-8")))

    # 行情
    codes = sorted(ev.code.unique())
    quotes = fetch_quotes(codes)
    print("行情:", len(quotes), "/", len(codes))
    ev["mktcap"] = ev.code.map(lambda c: quotes.get(c, {}).get("mcap_yi", np.nan) * 1e8 if c in quotes else np.nan)
    ev["float_mcap"] = ev.code.map(lambda c: quotes.get(c, {}).get("fmcap_yi", np.nan) * 1e8 if c in quotes else np.nan)
    ev["price"] = ev.code.map(lambda c: quotes.get(c, {}).get("price", np.nan))
    # 中文简称覆盖 webb 英文全称（行情缺失时保留原英文名）
    ev["name"] = ev.apply(lambda r: quotes.get(r.code, {}).get("cname") or r["name"], axis=1)
    ev = ev[ev.mktcap >= MCAP_MIN]   # 仅保留总市值 >= 100 亿港元
    print("总市值>=100亿后:", len(ev), "行", ev.code.nunique(), "只")

    def sname(pid, fallback):
        nm = p2n.get(pid if pid is not None else -1, "")
        return (nm[:14] or fallback) if nm else fallback

    dash = []
    for c, gdf in ev.groupby("code"):
        is_top = bool(TOP_PIDS) and gdf.partID.dropna().astype(int).isin(TOP_PIDS).any()
        net_chg = float(gdf.chg.sum())                       # 全部转入转出相抵后的净额
        cap0 = gdf.float_mcap.iloc[0] if np.isfinite(gdf.float_mcap.iloc[0]) else np.nan
        big_mv = float(gdf.chg.abs().max() * cap0) if np.isfinite(cap0) else 0.0
        if abs(net_chg) < 0.003 and big_mv < BIG_MV_MIN:     # 净变动<0.3% 且 无单笔>=10亿 → 剔除
            continue

        # 卖方→买方 配对分析
        sell = gdf[gdf.chg < 0].sort_values("chg")
        buy = gdf[gdf.chg > 0].sort_values("chg", ascending=False)
        srem = {r.partID: -r.chg for _, r in sell.iterrows() if pd.notna(r.partID)}
        srem_t = {r.partID: r.ptype for _, r in sell.iterrows()}
        srem_n = {r.partID: str(r.pname)[:14] for _, r in sell.iterrows()}
        remb = {r.partID: r.chg for _, r in buy.iterrows() if pd.notna(r.partID)}
        remb_t = {r.partID: r.ptype for _, r in buy.iterrows()}
        remb_n = {r.partID: str(r.pname)[:14] for _, r in buy.iterrows()}
        sl, bl = list(srem.items()), list(remb.items())
        si = bi = 0
        pairs = []
        while si < len(sl) and bi < len(bl):
            sp, sv = sl[si]
            bp, bv = bl[bi]
            amt = min(sv, bv)
            if amt > 0:
                pairs.append((sp, bp, amt))
            srem[sp] -= amt
            remb[bp] -= amt
            if srem[sp] <= 0:
                si += 1
            if remb[bp] <= 0:
                bi += 1

        num = den = 0.0
        detail = []
        for sp, bp, amt in pairs:
            sb, bb_ = SIG_S.get(sp), SIG_B.get(bp)
            vals = [x[0] for x in (sb, bb_) if x]
            if vals:
                bpv = float(np.mean(vals)); src = "具名"
                tag = f"{sname(sp, srem_t.get(sp,'?'))} → {sname(bp, remb_t.get(bp,'?'))}"
            else:
                st = style_map.get(f"{srem_t.get(sp,'oth')}→{remb_t.get(bp,'oth')}")
                if not st:
                    continue
                bpv = st["mean_bp"]; src = "类型"
                tag = f"{srem_t.get(sp,'oth')}→{remb_t.get(bp,'oth')}"
            w = amt * np.tanh(amt / 0.01)
            num += bpv * np.tanh(amt / 0.01) * w; den += w
            detail.append(dict(kind=tag, rel=amt, bp=bpv, src=src))
        for p, v in srem.items():
            if v >= 0.0025:
                sb = SIG_S.get(p)
                if sb:
                    bpv, src, tag = sb[0], "具名", f"{sname(p, srem_n.get(p,''))} 净转出CCASS"
                else:
                    st = style_map.get(srem_t.get(p, "oth"))
                    if not st:
                        continue
                    bpv, src, tag = st["mean_bp"], "类型", f"{srem_t.get(p,'oth')}→外部 净转出CCASS"
                w = v * np.tanh(v / 0.01)
                num += bpv * np.tanh(v / 0.01) * w; den += w
                detail.append(dict(kind=tag, rel=v, bp=bpv, src=src))
        for p, v in remb.items():
            if v >= 0.0025:
                bb2 = SIG_B.get(p)
                if bb2:
                    bpv, src, tag = bb2[0], "具名", f"外部→{sname(p, remb_n.get(p,''))} 净转入CCASS"
                else:
                    st = style_map.get(remb_t.get(p, "oth"))
                    if not st:
                        continue
                    bpv, src, tag = st["mean_bp"], "类型", f"外部→{remb_t.get(p,'oth')} 净转入CCASS"
                w = v * np.tanh(v / 0.01)
                num += bpv * np.tanh(v / 0.01) * w; den += w
                detail.append(dict(kind=tag, rel=v, bp=bpv, src=src))
        if den <= 0:
            continue
        score_bp = num / den
        score = 100 * np.tanh(score_bp / 80)
        sug = "偏多" if score >= 25 else ("偏空" if score <= -25 else "观望")

        cap = gdf.float_mcap.iloc[0] if np.isfinite(gdf.float_mcap.iloc[0]) else np.nan
        mv_raw = float((gdf.chg.abs() * cap).sum()) if np.isfinite(cap) else np.nan
        mv_chg = min(mv_raw, cap) if np.isfinite(mv_raw) and np.isfinite(cap) else mv_raw
        if not (np.isfinite(mv_chg) and mv_chg >= MV_MIN):   # 异动市值 < 1 亿剔除
            continue

        net_in_rel = net_chg                                  # 净额 = 全部转入−转出相抵
        detail.sort(key=lambda x: -abs(x["rel"]))
        detail.insert(0, dict(kind="净额(全部转入−转出相抵)", rel=float(net_in_rel), bp=0.0, src="净额"))
        tags = []
        if mv_chg >= 1e9:
            tags.append("异动超10亿")
        if is_top:
            tags.append("TOP20参与者")
        if big_mv >= BIG_MV_MIN:
            tags.append(f"大额转移{big_mv/1e8:.0f}亿")
        if np.isfinite(mv_raw) and np.isfinite(cap) and mv_raw > cap:
            tags.append("口径存疑")
        if net_in_rel >= 0.005:
            tags.append(f"净转入CCASS+{net_in_rel*100:.1f}%")
        elif net_in_rel <= -0.005:
            tags.append(f"净转出CCASS{net_in_rel*100:.1f}%")
        if gdf.chg.abs().max() >= 0.01:
            tags.append("超1%大额")
        detail.sort(key=lambda x: -abs(x["rel"]))
        dash.append(dict(code=c, name=gdf.name.iloc[0], day=asof,
                         chg_net=net_chg, mv_changed=mv_chg, big_mv=float(big_mv),
                         mktcap=float(gdf.mktcap.iloc[0]) if np.isfinite(gdf.mktcap.iloc[0]) else None,
                         float_mcap=float(gdf.float_mcap.iloc[0]) if np.isfinite(gdf.float_mcap.iloc[0]) else None,
                         score=float(score), sug=sug, tags=tags,
                         detail=detail[:4], n_parts=int(len(gdf)), top20=bool(is_top)))
    dash.sort(key=lambda x: -(x["mv_changed"] or 0))
    print("看板:", len(dash), "只")

    # ---- 注入 data.js：只改每日字段，其余原样保留 ----
    raw = DATA_JS.read_text(encoding="utf-8")
    m = re.match(r"\s*window\.CCASS_DATA\s*=\s*(\{.*\})\s*;?\s*$", raw, re.S)
    if not m:
        raise RuntimeError("data.js 格式异常，无法解析 window.CCASS_DATA")
    data = json.loads(m.group(1))
    # 幂等：若 asof 与看板内容都与上次一致(多个定时时点/重复触发常见), 不刷新
    # generated、不写文件，让 workflow 的「无增量，跳过提交」真正生效，避免空提交。
    new_dash = clean(dash)
    if (data.get("asof") == asof and data.get("dash") == new_dash
            and data.get("live_rows") == len(ev) and data.get("live_stocks") == len(dash)):
        print(f"SKIP: asof={asof} 与看板内容无变化，未改动 data.js（幂等）")
        return
    data["asof"] = asof
    data["generated"] = datetime.now().isoformat()
    data["dash"] = new_dash
    data["live_rows"] = len(ev)
    data["live_stocks"] = len(dash)
    out = "window.CCASS_DATA=" + json.dumps(clean(data), ensure_ascii=False, allow_nan=False)
    DATA_JS.write_text(out, encoding="utf-8")
    print(f"已更新 {DATA_JS.name}: asof={asof}, dash={len(dash)}, live_rows={len(ev)}")


if __name__ == "__main__":
    main()
