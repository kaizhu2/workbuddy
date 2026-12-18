# -*- coding: utf-8 -*-
"""
港交所 CCASS 全参与者持股抓取 + 托管方/分类画像 + 筹码集中度/背离度/存仓预警 + 实时强度榜。

数据源：
  - 港交所披露易 CCASS 持股查询 searchsdw.aspx（T+1 披露，返回某日某股全部参与者持股）
  - 腾讯行情 qt.gtimg.cn（批量刷新最新总市值/港股流通市值/股价，避免沿用静态旧市值）

产出：
  - CCASS/holdings/{code}.json   每只股票：前十大托管方、分类占比与 1/5/20/60 日变化、
                                 CR5/CR10/HHI 筹码集中度、CCASS存仓率与存仓预警、
                                 机构vs散户背离度、20日标准化转移强度
  - CCASS/live_picks.json        每日重算的多维度实时榜单：
                                 composite（对称综合强度）、concentration（筹码收货/派货）、
                                 smart_money（机构vs散户背离）、deposit（存仓异动预警）、
                                 amount（金额口径）、churn（纯变动率口径）

策略：
  - 股票池 = 画像池（stocks2/*.json，全部市值>50亿）
  - 每只股票维护历史快照 CCASS/_pipeline/ccass_hist/{code}.csv（date,pid,name,pct）
  - 每次运行只抓缺失的目标日期（当日严格校验 + 1/5/20/60 交易日前按窗口容差匹配）
  - 并发 + 重试退避 + 连续失败熔断 + 时间预算，避免被港交所限流
  - 真正幂等：对比忽略 generated 时间戳，数据无变化绝不重写文件
"""
import csv
import json
import math
import os
import random
import re
import threading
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
TECH_SCORES = ROOT.parent / "technical" / "scores.json"


def load_tech_momentum():
    """读取 technical/scores.json 中的港股右侧动量（ma20_dist / tech_state），缺失时返回空字典。"""
    out = {}
    if not TECH_SCORES.exists():
        return out
    try:
        data = json.loads(TECH_SCORES.read_text(encoding="utf-8"))
        for r in data.get("rows", []):
            code = str(r.get("code") or "").zfill(5)
            if code:
                out[code] = {
                    "ma20_dist": r.get("ma20_dist"),
                    "ma60_dist": r.get("ma60_dist"),
                    "tech_state": r.get("tech_state") or r.get("state") or "",
                }
    except Exception:
        pass
    return out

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
NON_CCASS = "非CCASS持股"
TOPN = 10                                 # 前十大托管方

# 严格的自然日窗口容差（防止 d60 静默降级成 28 天或 d1 降级成 7 天）
WINDOW_BOUNDS = {
    "d1":  (1, 4, 1),     # (min_cal_days, max_cal_days, ideal_cal_days)
    "d5":  (5, 10, 7),
    "d20": (22, 36, 28),
    "d60": (70, 100, 84),
}

_budget_sec = float(os.environ.get("CCASS_BUDGET", "900"))
_workers = int(os.environ.get("CCASS_WORKERS", "4"))
_batch_size = int(os.environ.get("CCASS_BATCH", "0"))
_skip_fetch = os.environ.get("CCASS_SKIP_FETCH", "").strip() in ("1", "true", "yes")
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


# ---------------- 实时市值抓取 ----------------
def fetch_live_quotes(codes):
    """批量从腾讯行情获取最新总市值/港股流通市值（亿港元），失败时返回空字典回退静态值。"""
    quotes = {}
    if _skip_fetch or not codes:
        return quotes
    sess = requests.Session()
    sess.headers.update({"User-Agent": UA})
    for k in range(0, len(codes), 60):
        chunk = codes[k:k + 60]
        try:
            r = sess.get("https://qt.gtimg.cn/q=" + ",".join("hk" + c for c in chunk), timeout=(6, 15))
            txt = r.content.decode("gbk", errors="replace")
            for mm in re.finditer(r'v_hk(\d{5})="([^"]*)"', txt):
                f = mm.group(2).split("~")
                try:
                    price = float(f[3]) if len(f) > 3 and f[3] else None
                    mcap = float(f[45]) if len(f) > 45 and f[45] else None
                    fmcap = float(f[44]) if len(f) > 44 and f[44] else None
                except ValueError:
                    continue
                if fmcap is None or fmcap <= 0:
                    fmcap = mcap
                cname = f[1].strip() if len(f) > 1 and f[1].strip() else ""
                if mcap and mcap > 0:
                    quotes[mm.group(1).zfill(5)] = {
                        "price": price,
                        "mcap": round(mcap, 1),
                        "fmcap": round(fmcap, 1) if fmcap else round(mcap, 1),
                        "cname": cname,
                    }
        except Exception as e:
            print(f"行情刷新批次失败({k}): {e}", flush=True)
    return quotes


# ---------------- HKEX CCASS 抓取 ----------------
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
    """返回本轮要抓的目标日（带优先级）：当日 > 1/5/20/60 交易日前。

    修复：原版统一用 ±3 自然日容差，导致当日快照被 1~3 天前的旧快照误判为「已覆盖」
    而跳过抓取。现按 horizon 分别设容差：当日严格要求精确匹配（tol=0），其余分层容差。
    """
    wd = weekdays_back(62, anchor)
    # (target_date, priority, calendar_day_tolerance)
    targets = [
        (wd[0], 0, 0),   # 最新交易日：必须精确命中，不跳过每日增量
        (wd[1], 1, 1),   # 1 交易日前
        (wd[5], 2, 2),   # 5 交易日前
        (wd[20], 3, 3),  # 20 交易日前
        (wd[60], 4, 5),  # 60 交易日前
    ]
    have_dates = [date.fromisoformat(h) for h in hist]
    need = []
    for t, pri, tol in targets:
        if pri == 0:
            cover = any(h >= t for h in have_dates)
        else:
            cover = any(abs((t - h).days) <= tol and h < wd[0] for h in have_dates)
        if not cover:
            need.append((t, pri))
    return need


# ---------------- 汇总计算 ----------------
def _snap_concentration(snap):
    """计算单个快照的 CR5、CR10 与 HHI（基于已发行股份百分比）。"""
    pcts = sorted((pct for _, pct in snap.values() if pct > 0), reverse=True)
    cr5 = round(sum(pcts[:5]), 2)
    cr10 = round(sum(pcts[:10]), 2)
    hhi = round(sum(p * p for p in pcts), 1)
    return cr5, cr10, hhi


def summarize(code, name, fmcap_yi, hist):
    dates = sorted(hist)
    if not dates:
        return None
    cur = dates[-1]
    cur_d = date.fromisoformat(cur)
    snap = hist[cur]

    def match_window(key):
        """严格窗口匹配：仅接受落在 [min_d, max_d] 自然日范围内的缓存快照，
        彻底避免 d60 静默退化成 28 天快照或 d1 退化成 7 天快照。"""
        lo, hi, ideal = WINDOW_BOUNDS[key]
        cands = []
        for d in dates:
            if d >= cur:
                continue
            gap = (cur_d - date.fromisoformat(d)).days
            if lo <= gap <= hi:
                cands.append((abs(gap - ideal), d))
        if not cands:
            return None
        return min(cands)[1]

    d1 = match_window("d1")
    d5 = match_window("d5")
    d20 = match_window("d20")
    d60 = match_window("d60")

    def catpct(day):
        if not day:
            return None
        agg = {}
        for pid, (nm, pct) in hist[day].items():
            c = cat_of(nm, pid)
            agg[c] = agg.get(c, 0.0) + pct
        return agg

    cnow = catpct(cur)
    c1, c5, c20, c60 = catpct(d1), catpct(d5), catpct(d20), catpct(d60)

    def ch(cat, prev):
        """修复：某类别当前或历史为 0% 时仍正常计算差值，而非返回 None。"""
        if prev is None:
            return None
        cur_v = cnow.get(cat, 0.0)
        prev_v = prev.get(cat, 0.0)
        if cur_v == 0.0 and prev_v == 0.0:
            return None
        return round(cur_v - prev_v, 2)

    cats = {}
    for c in CAT_ORDER:
        cats[c] = {
            "pct": round(cnow.get(c, 0.0), 2),
            "chg1": ch(c, c1), "chg5": ch(c, c5),
            "chg20": ch(c, c20), "chg60": ch(c, c60),
        }

    # CCASS 总存仓率与非 CCASS 持股兜底
    ccass_now = round(min(100.0, sum(cnow.values())), 2)

    def ncca(day_map):
        if day_map is None:
            return None
        return round(max(0.0, 100.0 - sum(day_map.values())), 2)

    n_now = ncca(cnow)

    def nchg(prev):
        if prev is None or n_now is None:
            return None
        n_prev = ncca(prev)
        return round(n_now - n_prev, 2) if n_prev is not None else None

    cats[NON_CCASS] = {
        "pct": n_now,
        "chg1": nchg(c1), "chg5": nchg(c5),
        "chg20": nchg(c20), "chg60": nchg(c60),
    }
    ccass_chg20 = round(-cats[NON_CCASS]["chg20"], 2) if cats[NON_CCASS]["chg20"] is not None else None

    # 前十大托管方
    ranked = sorted(snap.items(), key=lambda kv: (-kv[1][1], kv[0]))
    top_raw = ranked[:TOPN]
    top = []
    for pid, (nm, pct) in top_raw:
        def pchg(day):
            if not day:
                return None
            # 修复：历史上未持股（0%）的新进前十托管方，变动为 +pct 而非 None
            prev_pct = hist[day].get(pid, ("", 0.0))[1]
            return round(pct - prev_pct, 2)
        top.append({
            "pid": pid, "name": nm, "cat": cat_of(nm, pid), "pct": round(pct, 2),
            "chg1": pchg(d1), "chg5": pchg(d5), "chg20": pchg(d20), "chg60": pchg(d60),
        })

    # 筹码集中度指标：CR5 / CR10 / HHI 及其 20 日变化
    cr5, cr10, hhi = _snap_concentration(snap)
    cr10_chg20 = hhi_chg20 = None
    if d20:
        _, cr10_prev, hhi_prev = _snap_concentration(hist[d20])
        cr10_chg20 = round(cr10 - cr10_prev, 2)
        hhi_chg20 = round(hhi - hhi_prev, 1)

    # 机构/南向 vs 散户券商 20日背离度 (pp) + 多机构共识增持/减持家数（单家20日变动>=0.10pp）
    smart_retail_20d = None
    retail_chg20 = cats["散户券商"]["chg20"]
    n_buyers_20d = n_sellers_20d = None
    if d20:
        smart_20 = sum((cats[k]["chg20"] or 0.0) for k in ("外资托管行", "外资投行", "港股通"))
        smart_retail_20d = round(smart_20 - (retail_chg20 or 0.0), 2)
        nb = ns = 0
        for pid in sorted(set(snap) | set(hist[d20])):
            cur_p = snap.get(pid, ("", 0.0))[1]
            prev_p = hist[d20].get(pid, ("", 0.0))[1]
            diff = cur_p - prev_p
            if diff >= 0.10:
                nb += 1
            elif diff <= -0.10:
                ns += 1
        n_buyers_20d, n_sellers_20d = nb, ns

    # 20日标准化转移强度：优先用严格 d20；缺失时按实际自然日数折算到 28 自然日(≈20交易日)
    base = d20 or d5 or d1 or d60
    intensity = None
    churn_raw = None
    churn_norm = None
    win_days = None
    if base and fmcap_yi:
        win_days = max(1, (cur_d - date.fromisoformat(base)).days)
        pids = sorted(set(snap) | set(hist[base]))
        churn_raw = sum(abs(snap.get(p, ("", 0))[1] - hist[base].get(p, ("", 0))[1]) for p in pids) / 2.0
        # 仅当窗口偏离 20 交易日（22~36自然日）时做线性折算，避免 1日/5日快照被误排为"最安静"
        scale = 1.0 if 22 <= win_days <= 36 else min(4.0, 28.0 / win_days)
        churn_norm = round(churn_raw * scale, 2)
        intensity = round(churn_norm / 100.0 * fmcap_yi, 1)

    net20 = cats["港股通"]["chg20"]

    return {
        "name": name, "date": cur, "days": len(dates),
        "top10": cr10, "cr5": cr5, "cr10": cr10, "cr10_chg20": cr10_chg20,
        "hhi": hhi, "hhi_chg20": hhi_chg20,
        "ccass_pct": ccass_now, "ccass_chg20": ccass_chg20,
        "smart_retail_20d": smart_retail_20d, "retail_chg20": retail_chg20,
        "n_buyers_20d": n_buyers_20d, "n_sellers_20d": n_sellers_20d,
        "mcap": None, "fmcap": fmcap_yi,
        "cats": cats, "top": top,
        "intensity": intensity, "churn20": churn_norm, "win_days": win_days,
        "net20": net20,
        "ref_dates": {"d1": d1, "d5": d5, "d20": d20, "d60": d60},
    }


def build_picks(results):
    """多维度实时榜单（按回测推荐优先级排序，共 10 套视角）。

    推荐策略（①–④，基于 10 年历史回测结论构建）：
      1. sb_filtered        南向持续净流入 + 排雷（最稳健纯多头）
      2. momentum_consensus 大额增持 + 右侧动量 + 多机构共识
      3. asymmetric_ls      非对称多空组合（多头用南向/机构动量，空头用强度最剧烈+托管存仓压制）
      4. chip_resonance     筹码结构共振（ΔCR10上升 + 机构vs散户背离>0 + 无突发存仓雷）
    基础与单维视角（⑤–⑩，完全兼容旧前端与跨模块引用）：
      5. composite          对称综合强度（排雷/对冲基准）
      6. concentration      单维度·筹码集中度变动 ΔCR10
      7. smart_money        单维度·机构+南向 vs 散户背离
      8. deposit            单维度·CCASS 存仓异动预警
      9. amount             辅助·转移金额口径
     10. churn              辅助·纯变动率%
    """
    valid = [r for r in results if r and r.get("intensity") is not None and r.get("fmcap") and r.get("churn20") is not None]
    if not valid:
        return {"asof": "", "generated": now_str(), "method": "", "longs": [], "shorts": [], "views": {}, "n": 0}

    tech = load_tech_momentum()
    for r in valid:
        tm = tech.get(r["code"], {})
        r["_ma20"] = tm.get("ma20_dist")
        r["_tech"] = tm.get("tech_state") or ""
        r["_amt_raw"] = r["intensity"]
        r["_churn_raw"] = r["churn20"]
        r["_amt_w"] = r["intensity"]
        r["_churn_w"] = r["churn20"]
        r["_days"] = r.get("days") or 0

    def winsorize(key, p=0.99):
        vals = sorted(r[key] for r in valid)
        cap = vals[min(len(vals) - 1, int(p * len(vals)))]
        for r in valid:
            r[key] = min(r[key], cap)

    def rank_pct(pool, getter, out_key):
        order = sorted(pool, key=getter)
        n = len(order)
        for i, r in enumerate(order):
            r[out_key] = i / (n - 1) if n > 1 else 0.5

    winsorize("_churn_w")
    winsorize("_amt_w")
    rank_pct(valid, lambda x: x["_amt_w"], "_rk_amt")
    rank_pct(valid, lambda x: x["_churn_w"], "_rk_churn")
    for r in valid:
        base = 0.55 * r["_rk_churn"] + 0.45 * r["_rk_amt"]
        w = min(1.0, 0.7 + r["_days"] * 0.03)
        r["_score"] = round(0.5 + (base - 0.5) * w, 4)

    def row(r):
        nb = r.get("n_buyers_20d")
        ns = r.get("n_sellers_20d")
        return {
            "code": r["code"],
            "name": r["name"],
            "mcap": r.get("mcap"),
            "intensity": r["intensity"],
            "churn": round(r["_churn_raw"], 2),
            "score": round(r["_score"] * 100, 1),
            "net20": r.get("net20"),
            "cr10": r.get("cr10"),
            "cr10_chg20": r.get("cr10_chg20"),
            "ccass_pct": r.get("ccass_pct"),
            "ccass_chg20": r.get("ccass_chg20"),
            "smart_retail_20d": r.get("smart_retail_20d"),
            "n_buyers_20d": nb,
            "n_sellers_20d": ns,
            "ma20_dist": round(r["_ma20"], 1) if r["_ma20"] is not None else None,
            "tech_state": r["_tech"],
            "date": r["date"],
            "days": r.get("days"),
        }

    # ① 推荐·南向持续净流入 + 排雷（最稳健纯多头）
    # 排雷：剔除综合强度前10% (_score>=0.90) 与突发存仓预警 (ccass_chg20>=1.5pp)，优先机构/南向净承接
    sb_safe = [
        r for r in valid
        if r.get("net20") is not None and r["net20"] > 0
        and r["_score"] < 0.90
        and (r.get("ccass_chg20") is None or r["ccass_chg20"] < 1.5)
        and (r.get("smart_retail_20d") is None or r["smart_retail_20d"] > 0)
    ]
    if len(sb_safe) < 10:
        sb_safe = [r for r in valid if r.get("net20") is not None and r["_score"] < 0.92]
    sb_longs = sorted(sb_safe, key=lambda r: (r["net20"], r.get("smart_retail_20d") or 0), reverse=True)[:10]
    sb_all = [r for r in valid if r.get("net20") is not None]
    sb_shorts = sorted(sb_all, key=lambda r: (r["net20"], -(r["_score"])))[:10]

    # ② 推荐·大额增持 + 右侧动量 + 多机构共识
    mc_pool = [r for r in valid if r.get("n_buyers_20d") is not None and r.get("smart_retail_20d") is not None]
    if mc_pool:
        rank_pct(mc_pool, lambda r: (r["n_buyers_20d"] - (r.get("n_sellers_20d") or 0), r["n_buyers_20d"]), "_rk_cons")
        rank_pct(mc_pool, lambda r: r["smart_retail_20d"], "_rk_sr")
        rank_pct(mc_pool, lambda r: r["_ma20"] if r["_ma20"] is not None else 0.0, "_rk_mom")
        for r in mc_pool:
            r["_mc_score"] = 0.45 * r["_rk_cons"] + 0.35 * r["_rk_sr"] + 0.20 * r["_rk_mom"]
    mc_bull_pool = [
        r for r in mc_pool
        if r["n_buyers_20d"] >= 2 and r["smart_retail_20d"] > 0
        and (r["_ma20"] is None or r["_ma20"] > 0)
        and r["_score"] < 0.92
        and (r.get("ccass_chg20") is None or r["ccass_chg20"] < 1.5)
    ]
    if len(mc_bull_pool) < 10:
        mc_bull_pool = [r for r in mc_pool if r["n_buyers_20d"] >= 1 and (r["_ma20"] is None or r["_ma20"] > -2)]
    mc_longs = sorted(mc_bull_pool, key=lambda r: r["_mc_score"], reverse=True)[:10]
    mc_bear_pool = [r for r in mc_pool if r["_ma20"] is None or r["_ma20"] <= 0]
    if len(mc_bear_pool) < 10:
        mc_bear_pool = mc_pool
    mc_shorts = sorted(mc_bear_pool, key=lambda r: r["_mc_score"])[:10]

    # ③ 推荐·非对称多空组合（多头=南向/机构+右侧动量+排雷，空头=强度最剧烈+托管存仓/派发压制）
    asym_l_pool = [
        r for r in valid
        if r.get("net20") is not None and r.get("smart_retail_20d") is not None
        and r["_score"] < 0.90
        and (r.get("ccass_chg20") is None or r["ccass_chg20"] < 1.5)
    ]
    if asym_l_pool:
        rank_pct(asym_l_pool, lambda r: r["net20"], "_rk_al_sb")
        rank_pct(asym_l_pool, lambda r: r["smart_retail_20d"], "_rk_al_sr")
        rank_pct(asym_l_pool, lambda r: r["_ma20"] if r["_ma20"] is not None else 0.0, "_rk_al_mom")
        for r in asym_l_pool:
            r["_al_score"] = 0.45 * r["_rk_al_sb"] + 0.35 * r["_rk_al_sr"] + 0.20 * r["_rk_al_mom"]
    asym_longs = sorted(asym_l_pool, key=lambda r: r["_al_score"], reverse=True)[:10]

    rank_pct(valid, lambda r: r.get("ccass_chg20") if r.get("ccass_chg20") is not None else 0.0, "_rk_dep")
    rank_pct(valid, lambda r: -(r.get("smart_retail_20d") if r.get("smart_retail_20d") is not None else 0.0), "_rk_sr_neg")
    for r in valid:
        r["_as_score"] = 0.55 * r["_score"] + 0.25 * r["_rk_dep"] + 0.20 * r["_rk_sr_neg"]
    asym_shorts = sorted(valid, key=lambda r: r["_as_score"], reverse=True)[:10]

    # ④ 推荐·筹码结构共振（ΔCR10>0 收货 + 机构vs散户>0 + 无突发存仓雷）
    res_pool = [
        r for r in valid
        if r.get("cr10_chg20") is not None and r.get("smart_retail_20d") is not None
    ]
    if res_pool:
        rank_pct(res_pool, lambda r: r["cr10_chg20"], "_rk_cr")
        rank_pct(res_pool, lambda r: r["smart_retail_20d"], "_rk_res_sr")
        rank_pct(res_pool, lambda r: -(r.get("ccass_chg20") if r.get("ccass_chg20") is not None else 0.0), "_rk_nodep")
        for r in res_pool:
            r["_res_score"] = 0.45 * r["_rk_cr"] + 0.40 * r["_rk_res_sr"] + 0.15 * r["_rk_nodep"]
    res_bull = [
        r for r in res_pool
        if r["cr10_chg20"] > 0 and r["smart_retail_20d"] > 0
        and (r.get("ccass_chg20") is None or r["ccass_chg20"] < 1.0)
    ]
    if len(res_bull) < 10:
        res_bull = [r for r in res_pool if r["cr10_chg20"] >= 0 and r["smart_retail_20d"] >= 0]
    res_longs = sorted(res_bull, key=lambda r: r["_res_score"], reverse=True)[:10]
    res_shorts = sorted(res_pool, key=lambda r: r["_res_score"])[:10]

    # ⑤–⑩ 基础与单维视角（保持与历史版本 100% 兼容）
    active_long_pool = [r for r in valid if r["_churn_raw"] >= 0.02 and r["_days"] >= 2]
    if len(active_long_pool) < 10:
        active_long_pool = valid

    def make_intensity_view(score_key):
        srt_l = sorted(active_long_pool, key=lambda r: r[score_key])
        srt_s = sorted(valid, key=lambda r: r[score_key], reverse=True)
        return {"longs": [row(r) for r in srt_l[:10]], "shorts": [row(r) for r in srt_s[:10]]}

    c_cr = [r for r in valid if r.get("cr10_chg20") is not None]
    cr_up = sorted(c_cr, key=lambda r: r["cr10_chg20"], reverse=True)[:10]
    cr_dn = sorted(c_cr, key=lambda r: r["cr10_chg20"])[:10]

    c_sr = [r for r in valid if r.get("smart_retail_20d") is not None]
    sr_bull = sorted(c_sr, key=lambda r: r["smart_retail_20d"], reverse=True)[:10]
    sr_bear = sorted(c_sr, key=lambda r: r["smart_retail_20d"])[:10]

    c_dep = [r for r in valid if r.get("ccass_chg20") is not None]
    dep_lock = sorted(c_dep, key=lambda r: r["ccass_chg20"])[:10]
    dep_warn = sorted(c_dep, key=lambda r: r["ccass_chg20"], reverse=True)[:10]

    views = {
        "sb_filtered": {"longs": [row(r) for r in sb_longs], "shorts": [row(r) for r in sb_shorts]},
        "momentum_consensus": {"longs": [row(r) for r in mc_longs], "shorts": [row(r) for r in mc_shorts]},
        "asymmetric_ls": {"longs": [row(r) for r in asym_longs], "shorts": [row(r) for r in asym_shorts]},
        "chip_resonance": {"longs": [row(r) for r in res_longs], "shorts": [row(r) for r in res_shorts]},
        "composite": make_intensity_view("_score"),
        "concentration": {"longs": [row(r) for r in cr_up], "shorts": [row(r) for r in cr_dn]},
        "smart_money": {"longs": [row(r) for r in sr_bull], "shorts": [row(r) for r in sr_bear]},
        "deposit": {"longs": [row(r) for r in dep_lock], "shorts": [row(r) for r in dep_warn]},
        "amount": make_intensity_view("_amt_w"),
        "churn": make_intensity_view("_churn_w"),
    }
    # 顶层 longs/shorts 采用「非对称最优多空」：多头=南向/机构右侧动量，空头=强度最剧烈+存仓压制（兼容 brief/ticker/portfolio）
    top = views["asymmetric_ls"]
    return {
        "asof": max((r["date"] for r in valid), default=""),
        "generated": now_str(),
        "method": "按 10 年回测稳健度排序的多维度实时榜单：优先推荐①南向净流入+排雷、②大额增持+右侧动量+多机构共识、③非对称多空组合、④筹码结构共振，同时保留⑤综合强度（排雷基准）及单维度视角。",
        "views": views,
        "longs": top["longs"],
        "shorts": top["shorts"],
        "n": len(valid),
    }


def _write_if_changed(path, obj, indent=None):
    """真正幂等写入：比较时忽略 generated 字段，避免无数据变动时产生无意义 git diff。"""
    if path.exists():
        try:
            old = json.loads(path.read_text(encoding="utf-8"))
            old_cmp = {k: v for k, v in old.items() if k != "generated"}
            new_cmp = {k: v for k, v in obj.items() if k != "generated"}
            if old_cmp == new_cmp:
                return False
        except Exception:
            pass
    text = json.dumps(obj, ensure_ascii=False, allow_nan=False, indent=indent)
    path.write_text(text, encoding="utf-8")
    return True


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

    # 批量刷新最新市值（防止沿用旧静态市值）
    live_q = fetch_live_quotes([s["code"] for s in stocks])
    if live_q:
        print(f"实时市值刷新成功: {len(live_q)} / {len(stocks)}", flush=True)
        for s in stocks:
            q = live_q.get(s["code"])
            if q:
                s["mcap"] = q["mcap"]
                s["fmcap"] = q["fmcap"]
                if q["cname"]:
                    s["name"] = q["cname"]

    all_stocks = stocks[:]
    offset = int(os.environ.get("CCASS_OFFSET", "0"))
    limit = int(os.environ.get("CCASS_LIMIT", "0"))
    stocks = stocks[offset:]
    if limit:
        stocks = stocks[:limit]
    if _batch_size:
        stocks = stocks[:_batch_size]
    print(f"本批处理 {len(stocks)} 只（offset={offset}），全量池 {len(all_stocks)} 只，skip_fetch={_skip_fetch}", flush=True)

    # 使用 HKT 日期计算最新 CCASS 披露基准日（T-1 工作日）
    anchor = datetime.now(HKT).date() - timedelta(days=1)
    while anchor.weekday() >= 5:
        anchor -= timedelta(days=1)

    tasks = []
    if not _skip_fetch:
        for s in stocks:
            hist = load_hist(s["code"])
            completeness = len(hist)
            need = planned_dates(anchor, hist)
            for d, pri in need:
                tasks.append((pri, completeness, s, d))
        tasks.sort(key=lambda t: (t[0], t[1], t[2]["code"]))
        tasks = [(s, d) for _, _, s, d in tasks]
        print(f"本轮待抓快照 {len(tasks)} 个（anchor={anchor}，并发 {_workers}，预算 {_budget_sec:.0f}s）", flush=True)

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

    # 汇总：基于全量池中所有已有缓存的股票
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
        p = OUT_DIR / f"{s['code']}.json"
        if _write_if_changed(p, obj):
            changed += 1

    picks = build_picks(results)
    if _write_if_changed(PICKS_JS, picks, indent=1):
        changed += 1

    print(f"汇总 {len(results)} 只，写入/变更 {changed} 个文件；"
          f"强度榜 longs={len(picks['longs'])} shorts={len(picks['shorts'])} asof={picks['asof']}")


if __name__ == "__main__":
    main()
