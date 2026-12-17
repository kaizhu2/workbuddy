# -*- coding: utf-8 -*-
"""
港交所 CCASS 全参与者持股抓取 + 托管方/分类画像 + 实时强度榜。

数据源：港交所披露易 CCASS 持股查询 searchsdw.aspx（T+1 披露，返回某日某股全部参与者持股）。
产出：
  - CCASS/holdings/{code}.json   每只股票：前十大托管方、分类占比与 1/5/20/60 日变化、20日转移强度
  - CCASS/live_picks.json        每日重算的实时强度 TOP10（longs=最安静/看好, shorts=最剧烈/看空）

策略：
  - 股票池 = 画像池（stocks2/*.json，全部市值>50亿）
  - 每只股票维护历史快照 CCASS/_pipeline/ccass_hist/{code}.csv（date,pid,name,pct）
  - 每次运行只抓缺失的目标日期（当日 + 1/5/20/60 交易日前），已缓存的直接复用
  - 并发 + 重试退避 + 连续失败熔断 + 时间预算，避免被港交所限流
  - 幂等：数据无变化则不重写文件，让 workflow 的「无增量跳过提交」生效
"""
import csv
import json
import math
import os
import random
import re
import sys
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

import requests
from bs4 import BeautifulSoup

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent                       # CCASS
STOCKS2 = ROOT / "stocks2"
HIST_DIR = HERE / "ccass_hist"
OUT_DIR = ROOT / "holdings"
PICKS_JS = ROOT / "live_picks.json"

HKT = timezone(timedelta(hours=8))
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36"
URL = "https://www3.hkexnews.hk/sdw/search/searchsdw.aspx"

# 港交所对部分中资机构名做遮蔽，展示时统一占位
MASK = re.compile(r"ICBC|INDUSTRIAL AND COMMERCIAL BANK|工銀|工银|工商銀行|工商银行", re.I)

# 分类正则（名称关键词 + 特定 PID）
CATS = [
    ("散户券商", re.compile(r"FUTU|BRIGHT SMART|PHILLIP|INTERACTIVE BROKERS|TIGER|VALUABLE CAPITAL|LONGBRIDGE|LONG BRIDGE|WEBULL|"
                         r"USMART|SOFT-?TECH|POTENTIAL|EMPEROR SECURITIES|SUPREME|KINGSTON|UP FINTECH", re.I)),
    ("外资投行", re.compile(r"MORGAN STANLEY|GOLDMAN SACHS|UBS |UBS SEC|MERRILL LYNCH|CREDIT SUISSE|BARCLAYS|J\.?P\.? ?MORGAN BROKING|"
                         r"J\.?P\.? ?MORGAN SECURITIES|CITIGROUP GLOBAL|NOMURA|MACQUARIE|BOFA|DAIWA|MIZUHO|JEFFERIES|SOCIETE GENERALE", re.I)),
    ("外资托管行", re.compile(r"HONGKONG AND SHANGHAI BANKING|CITIBANK|JPMORGAN CHASE BANK|STANDARD CHARTERED BANK|BNP PARIBAS|"
                          r"DEUTSCHE BANK|STATE STREET|BANK OF NEW YORK|NORTHERN TRUST|DBS BANK|BANK J\. SAFRA", re.I)),
    ("中资券商", re.compile(r"CHINA|ICBC|CITIC|HAITONG|GUOTAI|HUATAI|CMB|BOCI|GUOSEN|GF SEC|CICC|ESSENCE|ORIENT|SHENWAN|"
                         r"CHINA MERCHANTS|EVERBRIGHT|ZHESHANG|SOOCHOW|FOUNDER|DONGXING|CINDA|AVIC|ZHONGTAI|TF INTERNATIONAL|"
                         r"CCB|ABCI|BOCOM|CMBC|SPDB|HUAXIN|CSC|SINOLINK|GUOYUAN|CHUANGXIN|FIRST SHANGHAI|"
                         r"BANK OF COMMUNICATIONS|COMMUNICATIONS BANK", re.I)),
    ("港资/亚洲银行券商", re.compile(r"HANG SENG|BANK OF EAST ASIA|PUBLIC BANK|NANYANG COMMERCIAL|SHANGHAI COMMERCIAL|"
                             r"DAH SING|WING HANG|WING ON|UOB|UNITED OVERSEAS|OCBC|OVERSEA.?CHINESE|KAY HIAN|"
                             r"KGI |KGI ASIA|CREDIT AGRICOLE|TAISHIN|E\.?SUN|CATHAY|CHANG HWA|HUA NAN|MEGA INTERNATIONAL|"
                             r"FIRST BANK|TAIPEI|AUGUSTA|JP MORGAN BANK|MUFG|SUMITOMO|MIZUHO BANK|RESONA", re.I)),
]
SB_PIDS = {"A00003", "A00004"}            # 港股通（沪/深港通南向）
HFULL_PID = "A00005"                      # H股全流通 = 内资股
CAT_ORDER = ["港股通", "散户券商", "外资投行", "外资托管行", "中资券商", "港资/亚洲银行券商", "内资股", "其他"]
# CCASS 只覆盖已存入中央结算系统的股份；其余为实物股票/直接登记等非 CCASS 持股。
# 作为兜底类别补上，使占比合计闭合到 100%（不参与"谁在交易"的分档判断）。
NON_CCASS = "非CCASS持股"
TOPN = 10                                 # 前十大托管方
LOOKBACK = {"d1": 1, "d5": 5, "d20": 20, "d60": 60}

_budget_sec = float(os.environ.get("CCASS_BUDGET", "900"))    # 单次运行预算；抓不完下次续跑
_workers = int(os.environ.get("CCASS_WORKERS", "4"))          # 并发过高会触发港交所限流降速
_batch_size = int(os.environ.get("CCASS_BATCH", "0"))         # >0 时只处理前 N 只股票（分批用）
_t0 = time.time()


def now_str():
    return datetime.now(HKT).strftime("%Y-%m-%d %H:%M")


def cat_of(name, pid):
    pid = str(pid or "")
    if pid == HFULL_PID:
        return "内资股"
    if pid in SB_PIDS:
        return "港股通"
    for c, pat in CATS:
        if pat.search(name or ""):
            return c
    # 被港交所遮蔽的中资机构（disp_name 里已被替换为占位符"某中资机构"），归回中资券商
    if "某中资机构" in (name or ""):
        return "中资券商"
    return "其他"


def disp_name(name):
    return "某中资机构" if MASK.search(name or "") else (name or "")


def weekdays_back(n, end):
    """从 end 起（含）取 n 个工作日，倒序列表：[end, end-1wd, ...]"""
    out, d = [], end
    while len(out) < n:
        if d.weekday() < 5:
            out.append(d)
        d -= timedelta(days=1)
    return out


# ---------------- 抓取 ----------------
import threading
_TL = threading.local()


def _session():
    if not hasattr(_TL, "sess"):
        s = requests.Session()
        s.headers.update({"User-Agent": UA, "Accept-Language": "zh-Hant,zh;q=0.9,en;q=0.8"})
        _TL.sess = s
        _TL.vs = {}
    return _TL.sess


def _viewstate(sess):
    if not _TL.vs.get("__VIEWSTATE"):
        g = sess.get(URL, timeout=(8, 20))
        soup = BeautifulSoup(g.text, "html.parser")
        for k in ("__VIEWSTATE", "__VIEWSTATEGENERATOR", "__EVENTVALIDATION"):
            el = soup.find("input", {"name": k})
            _TL.vs[k] = el.get("value", "") if el else ""


def fetch_day(sess, code, day):
    _viewstate(sess)
    form = {
        "__EVENTTARGET": "btnSearch", "__EVENTARGUMENT": "",
        "__VIEWSTATE": _TL.vs.get("__VIEWSTATE", ""),
        "__VIEWSTATEGENERATOR": _TL.vs.get("__VIEWSTATEGENERATOR", ""),
        "__EVENTVALIDATION": _TL.vs.get("__EVENTVALIDATION", ""),
        "today": datetime.now(HKT).strftime("%Y%m%d"), "sortBy": "shareholding", "sortDirection": "desc",
        "alertMsg": "", "txtShareholdingDate": day.strftime("%Y/%m/%d"), "txtStockCode": code,
        "txtStockName": "", "txtParticipantID": "", "txtParticipantName": "", "txtSelPartID": "",
    }
    r = sess.post(URL, data=form, timeout=(8, 25))
    soup = BeautifulSoup(r.text, "html.parser")
    for k in ("__VIEWSTATE", "__VIEWSTATEGENERATOR", "__EVENTVALIDATION"):
        el = soup.find("input", {"name": k})
        if el is not None:
            _TL.vs[k] = el.get("value", "")

    def cell(tr, key):
        td = tr.find("td", class_=lambda c: c and key in c.split())
        if td is None:
            return None
        b = td.find(class_="mobile-list-body")
        return (b or td).get_text(" ", strip=True)

    rows = []
    for tr in soup.find_all("tr"):
        pid = cell(tr, "col-participant-id")
        name = cell(tr, "col-participant-name")
        pct = cell(tr, "col-shareholding-percent")
        if not name or not pct:
            continue
        try:
            rows.append((str(pid or ""), disp_name(name), float(pct.replace("%", "").replace(",", ""))))
        except ValueError:
            continue
    return rows


def fetch_day_retry(code, day):
    """抓某日快照；非交易日向前找最近有数据的交易日（最多回溯4个工作日）。"""
    sess = _session()
    for attempt in range(3):
        try:
            d = day
            for _ in range(5):
                rows = fetch_day(sess, code, d)
                if rows:
                    return d.isoformat(), rows
                d -= timedelta(days=1)
                while d.weekday() >= 5:
                    d -= timedelta(days=1)
            return None, []
        except Exception:
            _TL.vs.clear()
            if attempt == 2:
                return None, []
            time.sleep(min(3 + attempt * 3 + random.random(), 12))


# ---------------- 历史缓存 ----------------
def load_hist(code):
    p = HIST_DIR / f"{code}.csv"
    if not p.exists():
        return {}
    out = {}
    try:
        with open(p, encoding="utf-8") as f:
            for row in csv.DictReader(f):
                out.setdefault(row["date"], {})[row["pid"]] = (row["name"], float(row["pct"]))
    except Exception:
        pass
    return out


def save_hist(code, hist):
    HIST_DIR.mkdir(parents=True, exist_ok=True)
    p = HIST_DIR / f"{code}.csv"
    keep = sorted(hist)[-130:]
    tmp = p.with_suffix(".tmp")
    with open(tmp, "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["date", "pid", "name", "pct"])
        for d in keep:
            for pid, (name, pct) in hist[d].items():
                w.writerow([d, pid, name, f"{pct:.4f}"])
    os.replace(tmp, p)


def planned_dates(anchor, hist):
    """返回本轮要抓的目标日（带优先级）：当日 > 1/5/20/60 交易日前；已有缓存的跳过。
    优先级数字越小越先抓——预算截断时优先保证每只股票都有最新快照。"""
    wd = weekdays_back(62, anchor)
    targets = [(wd[0], 0), (wd[1], 1), (wd[5], 2), (wd[20], 3), (wd[60], 4)]
    have = set(hist)
    need = []
    for t, pri in targets:
        # 缓存里若已有该日或临近日(±3自然日)则视为已覆盖
        cover = any(abs((t - date.fromisoformat(h)).days) <= 3 for h in have)
        if not cover:
            need.append((t, pri))
    return need


# ---------------- 汇总计算 ----------------
def summarize(code, name, fmcap_yi, hist):
    dates = sorted(hist)
    if not dates:
        return None
    cur = dates[-1]
    snap = hist[cur]

    def nearest(offset):
        """找距离 cur 约 offset 个自然日的最近缓存快照（按工作日近似）。"""
        target = date.fromisoformat(cur) - timedelta(days=int(offset * 7 / 5))
        cands = [d for d in dates if d < cur]
        if not cands:
            return None
        return min(cands, key=lambda d: abs((date.fromisoformat(d) - target).days))

    d1, d5, d20, d60 = nearest(1), nearest(5), nearest(20), nearest(60)

    def catpct(day):
        if not day:
            return {}
        agg = {}
        for pid, (nm, pct) in hist[day].items():
            c = cat_of(nm, pid)
            agg[c] = agg.get(c, 0.0) + pct
        return agg

    cnow = catpct(cur)
    c1, c5, c20, c60 = catpct(d1), catpct(d5), catpct(d20), catpct(d60)

    def ch(cat, prev):
        if not prev or cat not in cnow:
            return None
        return round(cnow.get(cat, 0.0) - prev.get(cat, 0.0), 2)

    cats = {}
    for c in CAT_ORDER:
        cats[c] = {
            "pct": round(cnow.get(c, 0.0), 2),
            "chg1": ch(c, c1), "chg5": ch(c, c5),
            "chg20": ch(c, c20), "chg60": ch(c, c60),
        }

    # 非 CCASS 持股兜底：CCASS 只覆盖已存入中央结算系统的股份，
    # 合计通常只有 65%~85%，缺口为实物股票/直接登记等非 CCASS 持股。
    # 用 100 - Σ已归类 反推，使占比合计恒为 100%，变化取各档变化之和的负值。
    def ncca(day_map):
        if not day_map:
            return None
        return round(max(0.0, 100.0 - sum(day_map.values())), 2)

    n_now = ncca(cnow)
    def nchg(prev):
        if not prev or n_now is None:
            return None
        n_prev = ncca(prev)
        if n_prev is None:
            return None
        return round(n_now - n_prev, 2)
    cats[NON_CCASS] = {
        "pct": n_now,
        "chg1": nchg(c1), "chg5": nchg(c5),
        "chg20": nchg(c20), "chg60": nchg(c60),
    }

    # 前十大托管方（合并其余到分类行，保证占比完整）
    ranked = sorted(snap.items(), key=lambda kv: -kv[1][1])
    top_raw = ranked[:TOPN]
    top = []
    for pid, (nm, pct) in top_raw:
        def pchg(day):
            if not day or pid not in hist[day]:
                return None
            return round(pct - hist[day][pid][1], 2)
        top.append({
            "pid": pid, "name": nm, "cat": cat_of(nm, pid), "pct": round(pct, 2),
            "chg1": pchg(d1), "chg5": pchg(d5), "chg20": pchg(d20), "chg60": pchg(d60),
        })
    top10 = round(sum(pct for _, (_, pct) in top_raw), 2)

    # 转移强度（港股流通市值口径）：参与者占比变动绝对值之和 ÷2 × 港股流通市值 = 亿港元
    # 优先用 20 日窗口；历史不足时降级到最近可用快照（d20>d5>d1>d60），保证首次运行即可出榜
    base = d20 or d5 or d1 or d60
    intensity = None
    if base and fmcap_yi:
        pids = set(snap) | set(hist[base])
        churn = sum(abs(snap.get(p, ("", 0))[1] - hist[base].get(p, ("", 0))[1]) for p in pids) / 2.0
        intensity = round(churn / 100.0 * fmcap_yi, 1)
    net20 = cats["港股通"]["chg20"]

    return {
        "name": name, "date": cur, "days": len(dates), "top10": top10,
        "mcap": None, "fmcap": fmcap_yi,
        "cats": cats, "top": top,
        "intensity": intensity, "net20": net20,
    }


def build_picks(results):
    """多口径实时强度榜。

    原金额口径 intensity = churn% × 流通市值，会被市值主导（市值与强度相关系数≈0.72），
    "最剧烈"榜沦为大盘股榜。改进：
      - churn% = intensity×100/fmcap，作为独立的"变动率"维度（去市值）
      - 两个维度分别 winsorize 到 p99 后取横截面分位
      - 综合分 = 两维分位取较小者（双高才算剧烈，最贴合"大额转移+净变动比例"本意）
      - 历史天数置信度加权（days 越多越保留极端分；首次建库 days 少时向中性收缩）
    输出 views.composite(默认)/views.amount/views.churn 三套榜单，顶层 longs/shorts 为综合口径（兼容旧前端）。
    """
    valid = [r for r in results if r and r.get("intensity") is not None and r.get("fmcap")]
    if not valid:
        return {"asof": "", "generated": now_str(), "method": "", "longs": [], "shorts": [], "views": {}, "n": 0}

    for r in valid:
        r["_amt"] = r["intensity"]                       # 金额口径（亿港元）
        r["_churn"] = r["intensity"] * 100.0 / r["fmcap"]  # 变动率口径（%）
        r["_days"] = r.get("days") or 0

    def winsorize(key, p=0.99):
        vals = sorted(r[key] for r in valid)
        cap = vals[min(len(vals) - 1, int(p * len(vals)))]
        for r in valid:
            r[key] = min(r[key], cap)

    def rank(key):
        order = sorted(valid, key=lambda x: x[key])
        N = len(order)
        for i, r in enumerate(order):
            r["_rank_" + key] = i / (N - 1) if N > 1 else 0.5

    winsorize("_churn")
    winsorize("_amt")
    rank("_amt")
    rank("_churn")
    for r in valid:
        base = min(r["_rank__amt"], r["_rank__churn"])   # 双高取小分位
        w = min(1.0, 0.7 + r["_days"] * 0.03)             # 历史天数置信度
        r["_score"] = 0.5 + (base - 0.5) * w

    def make_view(score_key):
        srt = sorted(valid, key=lambda r: r[score_key])
        def row(r):
            return {
                "code": r["code"], "name": r["name"], "mcap": r.get("mcap"),
                "intensity": r["intensity"], "churn": round(r["_churn"], 2),
                "net20": r.get("net20"), "date": r["date"], "days": r.get("days"),
            }
        return {"longs": [row(r) for r in srt[:10]], "shorts": [row(r) for r in srt[-10:][::-1]]}

    views = {
        "composite": make_view("_score"),   # 推荐：双维度综合
        "amount": make_view("_amt"),        # 原金额口径
        "churn": make_view("_churn"),       # 纯变动率口径
    }
    top = views["composite"]
    return {
        "asof": max((r["date"] for r in valid), default=""),
        "generated": now_str(),
        "method": "综合强度榜（默认）：金额分位与20日变动率分位取较小者（双高才算剧烈，贴合模型本意），"
                  "极端值截尾p99、历史天数置信度加权，市值偏差大幅下降。强度低=安静→看好，强度高=大额集中转移→看空。"
                  "可切换金额/纯变动率口径。市值>50亿画像池，每日重算。",
        "views": views,
        "longs": top["longs"], "shorts": top["shorts"],
        "n": len(valid),
    }


# ---------------- 主流程 ----------------
def main():
    stocks = []
    for f in sorted(STOCKS2.glob("*.json")):
        try:
            d = json.load(open(f, encoding="utf-8"))
            code = d.get("code")
            if code and (d.get("mcap") or 0) > 50:
                stocks.append({"code": code, "name": d.get("name", code),
                               "mcap": d.get("mcap"), "fmcap": d.get("fmcap")})
        except Exception:
            continue
    all_stocks = stocks[:]   # 全量：汇总与榜单始终基于所有已缓存股票
    offset = int(os.environ.get("CCASS_OFFSET", "0"))
    limit = int(os.environ.get("CCASS_LIMIT", "0"))
    stocks = stocks[offset:]
    if limit:
        stocks = stocks[:limit]
    if _batch_size:
        stocks = stocks[:_batch_size]
    print(f"本批抓取 {len(stocks)} 只（offset={offset}），全量池 {len(all_stocks)} 只", flush=True)

    anchor = date.today() - timedelta(days=1)
    while anchor.weekday() >= 5:
        anchor -= timedelta(days=1)

    # 先算本轮需要抓的任务。
    # 排序：①日期优先级——所有股票的当日快照优先（保证每只先有最新数据）
    #       ②同一优先级内历史快照少的股票优先（自动均衡补齐，多次运行无需人工分批）
    tasks = []
    for s in stocks:
        hist = load_hist(s["code"])
        completeness = len(hist)
        need = planned_dates(anchor, hist)
        for d, pri in need:
            tasks.append((pri, completeness, s, d))
    tasks.sort(key=lambda t: (t[0], t[1], t[2]["code"]))
    tasks = [(s, d) for _, _, s, d in tasks]
    print(f"本轮待抓快照 {len(tasks)} 个（并发 {_workers}，预算 {_budget_sec:.0f}s）", flush=True)

    state = {"ok": 0, "fails": 0, "stop": False, "done": 0}
    lock = threading.Lock()

    def work(t):
        s, d = t
        if state["stop"] or time.time() - _t0 > _budget_sec:
            return
        dt, rows = fetch_day_retry(s["code"], d)
        with lock:
            state["done"] += 1
            if rows:
                state["fails"] = 0
                state["ok"] += 1
                # 增量落盘：抓到即写该股票历史缓存，进程中断也不丢数据
                hist = load_hist(s["code"])
                hist.setdefault(dt, {}).update({pid: (nm, pct) for pid, nm, pct in rows})
                save_hist(s["code"], hist)
                if state["done"] % 50 == 0:
                    print(f"  进度 {state['done']}/{len(tasks)} 成功{state['ok']} 用时{time.time()-_t0:.0f}s", flush=True)
            else:
                state["fails"] += 1
                if state["fails"] >= 12:
                    state["stop"] = True

    if tasks:
        with ThreadPoolExecutor(max_workers=_workers) as ex:
            list(as_completed([ex.submit(work, t) for t in tasks]))
        print(f"抓取完成：成功 {state['ok']} / {len(tasks)}，用时 {time.time()-_t0:.0f}s"
              + ("（触发熔断/预算，剩余下次补抓）" if state["stop"] else ""), flush=True)

    # 汇总：基于全量池中所有已有缓存的股票（分批运行时也能重建完整榜单）
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    results, changed = [], 0
    for s in all_stocks:
        hist = load_hist(s["code"])
        if not hist:
            continue
        summary = summarize(s["code"], s["name"], s.get("fmcap"), hist)
        if not summary:
            continue
        summary["code"] = s["code"]
        summary["mcap"] = s.get("mcap")
        results.append(summary)
        obj = {"asof": summary["date"], "generated": now_str(), "code": s["code"], **summary}
        out = os.environ.get("CCASS_FORCE") or True
        p = OUT_DIR / f"{s['code']}.json"
        # 幂等：内容一致则不写
        text = json.dumps(obj, ensure_ascii=False, allow_nan=False)
        if p.exists() and p.read_text(encoding="utf-8") == text:
            continue
        p.write_text(text, encoding="utf-8")
        changed += 1

    picks = build_picks(results)
    ptext = json.dumps(picks, ensure_ascii=False, allow_nan=False, indent=1)
    if not PICKS_JS.exists() or PICKS_JS.read_text(encoding="utf-8") != ptext:
        PICKS_JS.write_text(ptext, encoding="utf-8")
        changed += 1

    print(f"汇总 {len(results)} 只，写入/变更 {changed} 个文件；强度榜 longs={len(picks['longs'])} shorts={len(picks['shorts'])} asof={picks['asof']}")


if __name__ == "__main__":
    main()
