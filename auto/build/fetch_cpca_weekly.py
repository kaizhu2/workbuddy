# -*- coding: utf-8 -*-
"""
乘联分会 CPCA · 全国乘用车周度零售 / 批发 / 新能源
=================================================
数据源：中国汽车流通协会官网全文转载的《车市扫描》（乘联分会每周二前后发布）
        https://www.cada.cn/Trends/list_91_N.html       栏目列表（可回溯到 2023）
        https://www.cada.cn/Trends/info_91_<id>.html    正文
        CADA 站对脚本请求返回 200 + 纯 HTML，无需无头浏览器，单篇 < 1 秒。

口径与算法（重要）
------------------
1) 官方每期只给两类数字：
   · 「X月1-D日，全国乘用车市场零售 A 万辆，同比…」   —— 月初至今累计快照
   · 「X月第N周，全国乘用车市场日均零售 B 万辆，同比…」 —— 该周日均
   官方**从不公布单周总量**。

2) 本周段的销量 = 同月相邻两个累计快照相减。
   这是唯一能得到「周销量」的口径，且各段加总 = 官方月末累计
   （已用 9 月校验：21.0+30.5+36.3+38.0+44.4 = 170.2，与官方 1-30 日完全一致）。

3) 图上一律画「周日均」（万辆/日），不画周总量。
   原因：官方周次切分不是等长的，且会随节假日变动——
     2026-09：第一周 9/1–9/6（6 天），第五周 9/28–9/30（3 天）
     2026-10：第一周 10/1–10/7（7 天，国庆整周），第二周 10/8–10/11（4 天）
   若把周总量按 ×7 折算，3 天的月末段会被放大成 100 万辆以上的假峰。
   官方自己也是用日均口径发布，故图上用日均最忠实。

4) 上年同期（真实同期，非倒算）：
   用 2025 年同月的累计快照构造「日速率阶梯曲线」，再对今年同一日历日区间积分。
   例：今年 10/19–10/25，就对 2025 年 10/19–10/25 逐日积分取量。
   覆盖不足 70% 的区间不给同比（返回 None），不插值、不外推。

5) 常规月份同比与官方公布值差异通常在 ±2pp 内；1–2 月受春节错位影响会偏大
   （官方对春节做日期调整，本站按同日历区间），页面已注明。

用法：
      python fetch_cpca_weekly.py            增量（已缓存的期数跳过）
      python fetch_cpca_weekly.py --force    强制重抓
      python fetch_cpca_weekly.py --no-fetch 不联网，仅用缓存重建 js
"""

import calendar
import html as htmllib
import json
import os
import re
import sys
from datetime import date

HERE = os.path.dirname(os.path.abspath(__file__))
# 缓存放在站点目录之外，避免被打包进静态托管
CACHE = os.path.normpath(os.path.join(HERE, ".cache_cada_weekly"))
RAW = os.path.join(HERE, "..", "data", "auto_weekly_raw.json")
OUT = os.path.join(HERE, "..", "data", "auto_weekly_data.js")

LIST_URL = "https://www.cada.cn/Trends/list_91_%d.html"
ART_URL = "https://www.cada.cn/Trends/info_91_%s.html"

SCHEMA = 3                    # raw 数据结构版本
TARGET_START = "2023-01-01"   # 回捞起点（2023 仅用于 2024 的真实同期对比）
FIRST_YEAR = 2024             # 输出起点（2024-01 起）
MAX_PAGES = 34

UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/120 Safari/537.36")


# ---------------------------------------------------------------- 抓取
def fetch(url, timeout=25, retry=2):
    """普通 HTTP 抓取（CADA 站可直接 requests，比无头浏览器快一个数量级）"""
    try:
        import requests
    except ImportError:
        print("  ! 缺少 requests，请用系统 Python 运行（内置 Python 无 requests）")
        return ""
    for i in range(retry):
        try:
            r = requests.get(url, headers={"User-Agent": UA}, timeout=timeout)
            if r.status_code == 200 and len(r.text) > 2000:
                r.encoding = r.apparent_encoding or "utf-8"
                return r.text
            print("  ! HTTP %s %s" % (r.status_code, url[-60:]))
        except Exception as e:
            print("  ! 第 %d 次抓取失败 %s: %s" % (i + 1, url[-50:], type(e).__name__))
    return ""


def plain(h):
    h = re.sub(r"(?is)<(script|style).*?</\1>", " ", h)
    h = re.sub(r"(?s)<[^>]+>", "\n", h)
    h = htmllib.unescape(h)
    return "\n".join(l.strip() for l in h.split("\n") if l.strip())


TITLE_RE = re.compile(r"车市扫描\s*[（(]\s*(\d{4})年(\d{1,2})月(\d{1,2})日\s*-\s*"
                      r"(?:(\d{4})年)?(\d{1,2})月(\d{1,2})日\s*[)）]")


def list_articles():
    """翻栏目列表页，收集车市扫描的 (id, 起始日, 结束日)，按起始日升序"""
    found = {}
    for p in range(1, MAX_PAGES + 1):
        h = fetch(LIST_URL % p)
        if not h:
            break
        rows = 0
        for m in re.finditer(r'href="([^"]*info_91_(\d+)\.html)"[^>]*>(.*?)</a>', h, re.S):
            t = re.sub(r"<[^>]+>", "", m.group(3))
            t = htmllib.unescape(t).strip()
            mm = TITLE_RE.search(t)
            if not mm:
                continue
            y1, m1, d1 = int(mm.group(1)), int(mm.group(2)), int(mm.group(3))
            y2 = int(mm.group(4)) if mm.group(4) else y1 + (1 if int(mm.group(5)) < m1 else 0)
            m2, d2 = int(mm.group(5)), int(mm.group(6))
            found[m.group(2)] = {
                "id": m.group(2),
                "start": "%04d-%02d-%02d" % (y1, m1, d1),
                "end": "%04d-%02d-%02d" % (y2, m2, d2),
            }
            rows += 1
        print("  列表第 %2d 页：%d 期" % (p, rows))
        if not rows:
            break
        if found and min(x["start"] for x in found.values()) < TARGET_START:
            break
    return sorted(found.values(), key=lambda x: x["start"])


# ---------------------------------------------------------------- 解析
# 累计快照句式（变体已枚举）：
#   全国乘用车市场零售 / 乘用车市场零售 / 全国乘用车新能源市场零售 / 新能源乘用车市场零售
#   全国乘用车厂商批发 / 全国乘用车市场厂商批发 / 全国乘用车厂商新能源批发
CUM_RE = re.compile(r"(\d{1,2})月1-(\d{1,2})日[，,]\s*([^，,。；;]{0,22}?)([\d.]+)\s*万辆")


def pct_after(seg):
    """从片段里取「同比…±X%」→ yoy"""
    m = re.search(r"同比[^，,。；;%]{0,16}?去年同期"
                  r"(下降|下滑|减少|增长|上涨|增加|持平|收窄|扩大)\s*([\d.]+)?\s*%", seg)
    if not m:
        m = re.search(r"同比[^，,。；;%]{0,22}?"
                      r"(下降|下滑|减少|增长|上涨|增加|持平)\s*([\d.]+)?\s*%", seg)
    if not m:
        return None
    if m.group(1) == "持平":
        return 0.0
    v = float(m.group(2) or 0)
    return -v if m.group(1) in ("下降", "下滑", "减少") else v


def parse_article(txt):
    """
    返回 cums: {(月, 日): {"ret","ret_yoy","nev","ws","nev_ws"}}
    只取「M月1-D日」月初至今口径。
    """
    cums = {}
    for m in CUM_RE.finditer(txt):
        mon, day, head, v = int(m.group(1)), int(m.group(2)), m.group(3), float(m.group(4))
        is_ws = "批发" in head
        is_ret = "零售" in head
        if not (is_ws or is_ret):
            continue
        is_nev = "新能源" in head
        if is_ws:
            field = "nev_ws" if is_nev else "ws"
        else:
            field = "nev" if is_nev else "ret"
        rec = cums.setdefault("%d-%d" % (mon, day), {})
        rec.setdefault(field, v)
        seg = txt[m.end():m.end() + 120]
        if "。" in seg:
            seg = seg[:seg.index("。")]
        yoy = pct_after(seg)
        if yoy is not None:
            rec.setdefault(field + "_yoy", yoy)
    return cums


# ---------------------------------------------------------------- 差分与同期积分
def month_segments(cums_by_day):
    """
    {日: {ret,nev,ws,...}} → [{s,e,days,ret,nev,ws,...}]（本月内按快照日差分）
    不足 5 天的碎段**不合并**：那是月末冲量的真实数据（如 9/28–9/30 日均 14.8 万），
    图上用日均口径天然免疫段长不均。
    """
    days = sorted(cums_by_day)
    prev = {"ret": (0.0, 0), "nev": (0.0, 0), "ws": (0.0, 0), "nev_ws": (0.0, 0)}
    segs = []
    last_d = 0
    for d in days:
        c = cums_by_day[d]
        if c.get("ret") is None or d <= last_d:
            # 该日没有总量快照时，仍推进各分项的累计基准
            for k in prev:
                if c.get(k) is not None:
                    prev[k] = (c[k], d)
            continue
        seg = {"s": last_d + 1, "e": d, "days": d - last_d}
        for k in prev:
            v = c.get(k)
            pv, pd = prev[k]
            if v is None or d <= pd:
                seg[k] = None
            else:
                inc = v - pv
                # 相邻快照天数与基准天数不一致时，按日速率折算到本段（应对跳日快照）
                seg[k] = inc if pd == last_d else inc * (d - last_d) / (d - pd)
            if v is not None:
                prev[k] = (v, d)
        seg["tot_yoy"] = c.get("ret_yoy")
        if seg["ret"] and seg["ret"] > 0:
            segs.append(seg)
        last_d = d
    return segs


def rate_curve(cums_by_day, field):
    """
    构造「日速率阶梯」：[(a, b, rate)] 覆盖该月已知的连续日区间。
    用于对上一年同期做同日历日区间积分。
    """
    out = []
    pv, pd = 0.0, 0
    for d in sorted(cums_by_day):
        v = cums_by_day[d].get(field)
        if v is None or d <= pd:
            continue
        out.append((pd + 1, d, (v - pv) / (d - pd)))
        pv, pd = v, d
    return out


def volume_over(curve, s, e):
    """按日速率积分求 [s,e] 销量 → (vol, covered_days)"""
    vol, cov = 0.0, 0
    for a, b, r in curve:
        lo, hi = max(a, s), min(b, e)
        if hi < lo:
            continue
        vol += r * (hi - lo + 1)
        cov += hi - lo + 1
    return vol, cov


def build(articles, ly_cums, year):
    """
    articles: 本年各期解析结果
    ly_cums:  {(月): {日: {...}}}  上年同期快照，用于真实同期
    返回本周段列表（升序）
    """
    # 本年累计：同日取最新一期披露（后续期可能修订）
    cur = {}
    for a in sorted(articles, key=lambda x: x["end"], reverse=True):
        for key, v in a["cums"].items():
            m, d = [int(x) for x in key.split("-")]
            rec = cur.setdefault(m, {}).setdefault(d, {})
            for f, val in v.items():
                rec.setdefault(f, val)

    rows = []
    for m in sorted(cur):
        for s in month_segments(cur[m]):
            seg = dict(s)
            days = seg["days"]
            r = {
                "s": "%04d-%02d-%02d" % (year, m, seg["s"]),
                "e": "%04d-%02d-%02d" % (year, m, seg["e"]),
                "days": days,
                "ret": round(seg["ret"], 1),
                "perday": round(seg["ret"] / days, 2),
            }
            if seg.get("nev"):
                r["nev"] = round(seg["nev"], 1)
                r["nev_perday"] = round(seg["nev"] / days, 2)
                r["pen"] = round(seg["nev"] / seg["ret"] * 100, 1)
            if seg.get("ws"):
                r["ws"] = round(seg["ws"], 1)
                r["ws_perday"] = round(seg["ws"] / days, 2)

            # ---- 上年同期（同日历日区间积分）
            ly = ly_cums.get(m)
            if ly:
                for field, k_vol, k_pd in (("ret", "ly_ret", "ly_perday"),
                                           ("ws", "ly_ws", "ly_ws_perday")):
                    vol, cov = volume_over(rate_curve(ly, field), seg["s"], seg["e"])
                    if cov >= days * 0.7 and vol > 0:
                        r[k_vol] = round(vol, 1)
                        r[k_pd] = round(vol / cov, 2)
                if r.get("ly_ret"):
                    r["yoy"] = round((seg["ret"] / r["ly_ret"] - 1) * 100, 1)
                if r.get("ly_ws") and r.get("ws"):
                    r["ws_yoy"] = round((seg["ws"] / r["ly_ws"] - 1) * 100, 1)
            rows.append(r)

    # 周环比：按日均比较（消除段长差异），仅同月相邻段，跨月不算
    for i, r in enumerate(rows):
        if i == 0:
            continue
        p0 = rows[i - 1]
        if p0["s"][:7] != r["s"][:7] or not p0.get("perday"):
            continue
        r["mom"] = round((r["perday"] / p0["perday"] - 1) * 100, 1)
    return rows


# ---------------------------------------------------------------- 主流程
def load_raw():
    if os.path.exists(RAW):
        try:
            with open(RAW, encoding="utf-8") as f:
                return json.load(f)
        except Exception as e:
            print("  ! raw 文件损坏（%s），改为从缓存重建" % type(e).__name__)
    return {"meta": {}, "articles": []}


TITLE_ONLY = re.compile(r"(\d{4})年(\d{1,2})月(\d{1,2})日\s*-\s*"
                        r"(?:(\d{4})年)?(\d{1,2})月(\d{1,2})日")


def scan_cache():
    """缓存 HTML 的 <title> 里就有期次日期，可脱离列表页自愈重建"""
    out = []
    if not os.path.isdir(CACHE):
        return out
    for fn in sorted(os.listdir(CACHE)):
        if not fn.endswith(".html"):
            continue
        aid = fn[:-5]
        h = open(os.path.join(CACHE, fn), encoding="utf-8", errors="ignore").read(6000)
        t = re.search(r"<title>(.*?)</title>", h, re.S)
        mm = TITLE_ONLY.search(t.group(1)) if t else None
        if not mm:
            continue
        y1, m1, d1 = int(mm.group(1)), int(mm.group(2)), int(mm.group(3))
        y2 = int(mm.group(4)) if mm.group(4) else y1 + (1 if int(mm.group(5)) < m1 else 0)
        out.append({"id": aid,
                    "start": "%04d-%02d-%02d" % (y1, m1, d1),
                    "end": "%04d-%02d-%02d" % (y2, int(mm.group(5)), int(mm.group(6)))})
    return sorted(out, key=lambda x: x["start"])


YEAR = None


def main():
    global YEAR
    force = "--force" in sys.argv
    no_fetch = "--no-fetch" in sys.argv
    os.makedirs(CACHE, exist_ok=True)
    os.makedirs(os.path.join(HERE, "..", "data"), exist_ok=True)

    raw = load_raw()
    done = {a["id"]: a for a in raw.get("articles", [])}

    # 旧版 raw 的 cums 是 list，改为 dict 结构；有缓存 HTML 时直接重解析，不联网
    if raw.get("schema") != SCHEMA:
        print("  数据结构版本升级（%s → %s），从缓存重解析…" % (raw.get("schema"), SCHEMA))
        fixed = 0
        for aid, a in done.items():
            cf = os.path.join(CACHE, aid + ".html")
            if os.path.exists(cf):
                a["cums"] = parse_article(plain(open(cf, encoding="utf-8", errors="ignore").read()))
                fixed += 1
            else:
                a.pop("cums", None)
        done = {k: v for k, v in done.items() if isinstance(v.get("cums"), dict)}
        print("  重解析 %d 期" % fixed)

    if no_fetch:
        if not done:
            for a in scan_cache():
                done[a["id"]] = dict(a, cums={})
        # 补齐尚未解析的期数（全部从本地缓存 HTML 解析，不联网）
        miss = 0
        for a in list(done.values()):
            if isinstance(a.get("cums"), dict) and a["cums"]:
                continue
            cf = os.path.join(CACHE, a["id"] + ".html")
            if not os.path.exists(cf):
                done.pop(a["id"], None)
                continue
            a["cums"] = parse_article(plain(open(cf, encoding="utf-8", errors="ignore").read()))
            miss += 1
        arts = sorted(done.values(), key=lambda x: x["start"])
        print("① 使用缓存，共 %d 期（其中 %d 期本次解析）" % (len(arts), miss))
    else:
        print("① 拉取 CADA「车市扫描」栏目列表…")
        lst = list_articles()
        if not lst:
            print("  ! 列表页未取到，改用本地缓存重建")
            arts = sorted(done.values(), key=lambda x: x["start"])
        else:
            print("  共 %d 期（%s ~ %s）" % (len(lst), lst[0]["start"], lst[-1]["start"]))
            print("② 逐期解析…")
            new_cnt = 0
            for k, a in enumerate(lst):
                aid = a["id"]
                if aid in done and not force:
                    continue
                cf = os.path.join(CACHE, aid + ".html")
                if os.path.exists(cf) and not force:
                    h = open(cf, encoding="utf-8", errors="ignore").read()
                else:
                    h = fetch(ART_URL % aid)
                    if len(h) < 2000:
                        print("  ! %s 抓取异常，跳过" % aid)
                        continue
                    open(cf, "w", encoding="utf-8").write(h)
                cums = parse_article(plain(h))
                done[aid] = {"id": aid, "start": a["start"], "end": a["end"], "cums": cums}
                new_cnt += 1
                print("  [%3d/%d] %s~%s  快照%d" %
                      (k + 1, len(lst), a["start"], a["end"], len(cums)))
            print("  新增 %d 期" % new_cnt)
            arts = sorted([done[x["id"]] for x in lst if x["id"] in done],
                          key=lambda x: x["start"])

    if not arts:
        print("! 无可用数据")
        return

    by_year = {}
    for a in arts:
        by_year.setdefault(int(a["end"][:4]), []).append(a)

    def cums_for(y):
        """上年同期的累计快照（按月份归并，供同期积分）"""
        out = {}
        for a in by_year.get(y, []):
            m = int(a["end"][5:7])
            for key, v in a["cums"].items():
                mm, dd = [int(x) for x in key.split("-")]
                if mm not in (m, m - 1):      # 跨月快照（如上月末）归到对应月
                    continue
                rec = out.setdefault(mm, {}).setdefault(dd, {})
                for f, val in v.items():
                    rec.setdefault(f, val)
        return out

    YEARS = sorted(y for y in by_year if y >= FIRST_YEAR and len(by_year[y]) >= 6)
    rows = []
    for Y in YEARS:
        rows.extend(build(by_year[Y], cums_for(Y - 1), Y))
    YEAR = max(YEARS)

    # ---- 校验：本月周段加总 vs 官方月内累计
    for YV in YEARS:
        mon_off = {}
        for a in by_year[YV]:
            for key, v in a["cums"].items():
                m, d = [int(x) for x in key.split("-")]
                if v.get("ret") is not None and d >= mon_off.get(m, (0, 0))[0]:
                    mon_off[m] = (d, v["ret"], v.get("ret_yoy"))
        print("③ %d 年月度校验（周段加总 vs 官方累计）：" % YV)
        for m in sorted(mon_off):
            d, off, off_yoy = mon_off[m]
            sel = [x for x in rows if int(x["s"][:4]) == YV and int(x["s"][5:7]) == m]
            got = sum(x["ret"] for x in sel)
            diff = got / off - 1 if off else 0
            cmp_ = [x for x in sel if x.get("ly_ret")]
            got_c = sum(x["ret"] for x in cmp_)
            ly = sum(x["ly_ret"] for x in cmp_)
            dyoy = (got_c / ly - 1) * 100 if ly else None
            print("   %02d月 至%d日 官方%.1f 本表%.1f (%+.1f%%)  官方同比%s 同期实采同比%s" % (
                m, d, off, got, diff * 100,
                ("%+.0f%%" % off_yoy) if off_yoy is not None else "—",
                ("%+.0f%%" % dyoy) if dyoy is not None else "—"))

    payload = {
        "meta": {
            "source": "乘联分会 CPCA《车市扫描》（中国汽车流通协会 cada.cn 转载）",
            "generated_at": date.today().isoformat(),
            "year": YEAR,
            "start": "%d-01" % min(YEARS),
            "unit": "万辆",
            "method": "相邻快照相减得周段销量；图上用周日均；同比对上年同日历日区间积分",
        },
        "weeks": rows,
    }

    raw["schema"] = SCHEMA
    raw["meta"] = payload["meta"]
    raw["articles"] = arts
    tmp = RAW + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(raw, f, ensure_ascii=False, indent=1, default=str)
    os.replace(tmp, RAW)

    js = ("/* 自动生成，请勿手改。源：fetch_cpca_weekly.py */\n"
          "window.AUTO_WEEKLY = " + json.dumps(payload, ensure_ascii=False, indent=1) + ";\n")
    tmp2 = OUT + ".tmp"
    with open(tmp2, "w", encoding="utf-8") as f:
        f.write(js)
    os.replace(tmp2, OUT)

    noyoy = [x for x in rows if x.get("yoy") is None]
    print("④ 写入 %d 个周段（%d），缺同比 %d 段 / 缺批发 %d 段 → %s" % (
        len(rows), YEAR, len(noyoy),
        len([x for x in rows if not x.get("ws")]),
        os.path.relpath(OUT, HERE)))
    for w in rows[-5:]:
        print("   %s~%s %2d天 日均%s (%s万辆) 同比%s 批发日均%s 渗透%s%%" % (
            w["s"][5:], w["e"][5:], w["days"], w["perday"], w["ret"],
            ("%+.0f%%" % w["yoy"]) if w.get("yoy") is not None else "—",
            w.get("ws_perday", "—"), w.get("pen", "—")))


if __name__ == "__main__":
    main()
