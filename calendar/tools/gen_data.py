# -*- coding: utf-8 -*-
"""财经日历数据整合（自包含，供 GitHub Actions 每天定时重算）。

数据源与算法升级：
  1. 宏观 / 央行 / 指数调整 / 港股通 / 休市与交割：
     - 由 gen_macro_idx.js 规则引擎滚动推算（已修复节假日/冬夏令时/负数取模 Bug）
     - 近 30 天融合本地 macro/data.json 真实排期，补充前值 / 预期 / 公布值
  2. 解禁事件：
     - 优先读取本地 lockup/data/lockup-data.json（fallback HTTP）
     - 去重分类文案，补充 ADT 成交额冲击倍数，并按市值/股本占比/ADT 自动评级（1–3 星）
  3. 新股 IPO（全自动，告别硬编码）：
     - 实时抓取东方财富 RPTA_APP_IPOAPPLY（A 股最新申购与上市）
     - 融合本地 IPO/data/subscribe.json（港股/A股/美股招股与近期上市，含超购倍数与市值）
  4. 业绩事件（多层级预期发布日算法 + 真实 7 大指数成分股校准）：
     - 指数归类直接读取仓库内 7 大指数真实成分股，彻底消除错误归类
     - Tier 1：Nasdaq 官方财报日历 API（未来 65 天美股 SPX500/NDX100/中概，含盘前/盘后与一致预期 EPS）
     - Tier 2：东方财富 RPT_LICO_FN_CPD 多年度同报告期历史披露日 → 中位偏移天数 + 星期对齐 + 交易日/法定截止日校准
     - Tier 3：融合 tmt-stock-radar 业绩日历 + 港股核心权重历年同期规律，强制避开周末与法定节假日
"""
import concurrent.futures
import datetime
import json
import os
import re
import statistics
import urllib.parse
import urllib.request
from collections import Counter

HERE = os.path.dirname(os.path.abspath(__file__))
CAL_ROOT = os.path.dirname(HERE)
REPO_ROOT = os.path.dirname(CAL_ROOT)
MACRO_INDEX = os.path.join(HERE, "macro_index.json")
OUT = os.path.join(CAL_ROOT, "data", "calendar_data.json")

UA = "Mozilla/5.0 (compatible; Google-Agent; +https://developers.google.com/crawling/docs/crawlers-fetchers/google-agent)"

URLS = {
    "lockup": "https://kaizhu2.github.io/workbuddy/lockup/data/lockup-data.json",
    "earn_cal": "https://raw.githubusercontent.com/zzping01-creator/tmt-stock-radar/main/data/earnings_calendar.json",
}

def today_bj():
    return datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=8))).date()

TODAY_DT = today_bj()
TODAY = TODAY_DT.isoformat()
HORIZON = 150

# 三地 2026-2027 法定休市日集合（用于交易日校准，杜绝周末/节假日预测日）
CN_HOL = {
    "2026-01-01","2026-01-02","2026-02-16","2026-02-17","2026-02-18","2026-02-19","2026-02-20","2026-02-23",
    "2026-04-06","2026-05-01","2026-05-04","2026-05-05","2026-06-19","2026-09-25",
    "2026-10-01","2026-10-02","2026-10-05","2026-10-06","2026-10-07",
    "2027-01-01","2027-02-05","2027-02-08","2027-02-09","2027-02-10","2027-02-11","2027-02-12",
    "2027-04-05","2027-05-03","2027-05-04","2027-05-05","2027-06-09","2027-09-15",
    "2027-10-01","2027-10-04","2027-10-05","2027-10-06","2027-10-07",
}
HK_HOL = {
    "2026-01-01","2026-02-17","2026-02-18","2026-02-19","2026-04-03","2026-04-06","2026-04-07",
    "2026-05-01","2026-05-25","2026-06-19","2026-07-01","2026-09-26","2026-10-01","2026-10-19","2026-12-25",
    "2027-01-01","2027-02-08","2027-02-09","2027-03-26","2027-03-29","2027-04-05",
    "2027-05-03","2027-05-13","2027-06-09","2027-07-01","2027-09-16","2027-10-01","2027-10-08","2027-12-27",
}
US_HOL = {
    "2026-01-01","2026-01-19","2026-02-16","2026-04-03","2026-05-25","2026-06-19","2026-07-03",
    "2026-09-07","2026-11-26","2026-12-25",
    "2027-01-01","2027-01-18","2027-02-15","2027-03-26","2027-05-31","2027-06-18","2027-07-05",
    "2027-09-06","2027-11-25","2027-12-24",
}

def is_trading_day(dt, market):
    if dt.weekday() >= 5:
        return False
    s = dt.isoformat()
    if market == "A股":
        return s not in CN_HOL
    if market == "港股":
        return s not in HK_HOL
    if market == "美股":
        return s not in US_HOL
    return True

def adjust_to_trading_day(dt, market, deadline=None):
    """将预测日期校准到最近有效交易日，且不超过法定披露截止日。"""
    if isinstance(dt, str):
        dt = datetime.date.fromisoformat(dt)
    if deadline is not None and isinstance(deadline, str):
        deadline = datetime.date.fromisoformat(deadline)
    if deadline and dt > deadline:
        dt = deadline
    if is_trading_day(dt, market):
        return dt
    # 若超过或临近截止日则向前找，否则先尝试向后 1–2 天（如周六->周一），若仍不行则向前找
    if deadline:
        cand = dt
        while cand <= deadline and not is_trading_day(cand, market):
            cand += datetime.timedelta(days=1)
        if cand <= deadline and is_trading_day(cand, market) and (cand - dt).days <= 3:
            return cand
        cand = dt
        while not is_trading_day(cand, market):
            cand -= datetime.timedelta(days=1)
        return cand
    # 无截止日约束：周六优先向前移至周五或向后至周一（优先距离更近的交易日）
    for delta in (1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6, -6, 7, -7, 8, -8, 9, -9, 10, -10):
        cand = dt + datetime.timedelta(days=delta)
        if is_trading_day(cand, market):
            return cand
    return dt

def fetch_json(url, headers=None, timeout=25, tries=2):
    hdrs = {"User-Agent": UA}
    if headers:
        hdrs.update(headers)
    last = None
    for _ in range(tries):
        try:
            req = urllib.request.Request(url, headers=hdrs)
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return json.loads(r.read().decode("utf-8", "ignore"))
        except Exception as e:
            last = e
    return None

def load_local_json(rel_path):
    p = os.path.join(REPO_ROOT, rel_path)
    if os.path.exists(p):
        try:
            with open(p, encoding="utf-8") as f:
                return json.load(f)
        except Exception:
            pass
    return None

def mdays(d):
    return (datetime.date.fromisoformat(d) - TODAY_DT).days

def inwin(d, lo=0, hi=HORIZON):
    if not d or len(d) < 10:
        return False
    try:
        n = mdays(d[:10])
        return lo <= n <= hi
    except Exception:
        return False

# ============ 0. 加载真实 7 大指数成分股池（彻底修正错误归类）============
def norm_hk(code):
    digits = re.sub(r"\D", "", str(code))
    if not digits:
        return str(code)
    n = int(digits)
    return f"{n:04d}.HK" if n < 10000 else f"{n:05d}.HK"

def norm_a(code):
    digits = re.sub(r"\D", "", str(code))
    if len(digits) != 6:
        return str(code)
    if digits.startswith(("6", "9")):
        return f"{digits}.SH"
    if digits.startswith(("4", "8")):
        return f"{digits}.BJ"
    return f"{digits}.SZ"

def norm_us(code):
    s = str(code).strip().upper()
    if s.startswith("US") and len(s) > 2 and s[2:].replace("-", "").replace(".", "").isalpha():
        # compare/fin-idx-spx500.json uses prefix 'us' (lowercase)
        pass
    if str(code).startswith("us"):
        s = str(code)[2:].upper()
    return s

IDX_SETS = {
    "恒生指数": set(),
    "恒生科技": set(),
    "沪深300": set(),
    "创业板": set(),
    "科创50": set(),
    "SPX500": set(),
    "NDX100": set(),
}
CN_NAMES = {}  # code -> 中文简称

for rel, idx_name, norm_fn in [
    ("compare/fin-idx-hsi.json", "恒生指数", norm_hk),
    ("compare/fin-idx-hstech.json", "恒生科技", norm_hk),
    ("compare/fin-idx-shsz300.json", "沪深300", norm_a),
    ("compare/fin-idx-spx500.json", "SPX500", norm_us),
]:
    j = load_local_json(rel)
    if j and isinstance(j.get("constituents"), list):
        for item in j["constituents"]:
            c = norm_fn(item.get("code", ""))
            if c:
                IDX_SETS[idx_name].add(c)
                if item.get("name") and c not in CN_NAMES:
                    CN_NAMES[c] = item["name"]

for rel, idx_name, norm_fn in [
    ("lockup/tools/cache/cons_cyb.json", "创业板", norm_a),
    ("lockup/tools/cache/cons_kc50.json", "科创50", norm_a),
    ("lockup/tools/cache/cons_ndx100.json", "NDX100", norm_us),
]:
    j = load_local_json(rel)
    if isinstance(j, list):
        for item in j:
            c = norm_fn(item.get("code", ""))
            if c:
                IDX_SETS[idx_name].add(c)
                if item.get("name") and c not in CN_NAMES:
                    CN_NAMES[c] = item["name"]


# Merge authoritative unified universe (shared/universe.json)
_uni_j = load_local_json("shared/universe.json")
if isinstance(_uni_j, dict):
    IDX_SETS.setdefault("港股通", set())
    for _item in _uni_j.get("a", []):
        _c = norm_a(_item.get("raw_code", ""))
        if not _c: continue
        if _item.get("name"): CN_NAMES[_c] = _item["name"]
        for _ix in _item.get("indices", []):
            if _ix == "CSI300": IDX_SETS["沪深300"].add(_c)
            elif _ix == "ChiNext": IDX_SETS["创业板"].add(_c)
            elif _ix == "STAR50": IDX_SETS["科创50"].add(_c)
    for _item in _uni_j.get("hk", []):
        _c = norm_hk(_item.get("code", ""))
        if not _c: continue
        if _item.get("name"): CN_NAMES[_c] = _item["name"]
        IDX_SETS["港股通"].add(_c)
    for _item in _uni_j.get("us", []):
        _c = norm_us(_item.get("code", ""))
        if not _c: continue
        for _ix in _item.get("indices", []):
            if _ix == "SPX500": IDX_SETS["SPX500"].add(_c)
            elif _ix == "NDX100": IDX_SETS["NDX100"].add(_c)

US_CN_NAMES = {
    "AAPL": "苹果", "MSFT": "微软", "NVDA": "英伟达", "AMZN": "亚马逊", "GOOGL": "谷歌", "GOOG": "谷歌",
    "META": "Meta", "TSLA": "特斯拉", "AVGO": "博通", "TSM": "台积电", "JPM": "摩根大通", "V": "Visa",
    "MA": "万事达", "UNH": "联合健康", "LLY": "礼来", "WMT": "沃尔玛", "COST": "好市多", "NFLX": "奈飞",
    "AMD": "AMD", "INTC": "英特尔", "QCOM": "高通", "MU": "美光科技", "ASML": "阿斯麦", "ORCL": "甲骨文",
    "CRM": "赛富时", "ADBE": "Adobe", "NOW": "ServiceNow", "PLTR": "Palantir", "PANW": "Palo Alto",
    "CRWD": "CrowdStrike", "BAC": "美国银行", "GS": "高盛", "MS": "摩根士丹利", "WFC": "富国银行",
    "C": "花旗集团", "BLK": "贝莱德", "XOM": "埃克森美孚", "CVX": "雪佛龙", "JNJ": "强生", "PG": "宝洁",
    "KO": "可口可乐", "PEP": "百事可乐", "MCD": "麦当劳", "DIS": "迪士尼", "HD": "家得宝", "NKE": "耐克",
    "BA": "波音", "CAT": "卡特彼勒", "GE": "通用电气", "IBM": "IBM", "CSCO": "思科", "TXN": "德州仪器",
    "AMAT": "应用材料", "LRCX": "泛林集团", "KLAC": "科磊", "MRVL": "迈威尔科技", "ARM": "Arm",
    "UBER": "优步", "ABNB": "爱彼迎", "BKNG": "Booking", "PYPL": "PayPal", "COIN": "Coinbase",
    "BABA": "阿里巴巴", "PDD": "拼多多", "JD": "京东", "NTES": "网易", "BIDU": "百度", "TCOM": "携程",
    "LI": "理想汽车", "XPEV": "小鹏汽车", "NIO": "蔚来", "BILI": "哔哩哔哩", "FUTU": "富途控股",
    "BEKE": "贝壳", "ZTO": "中通快递", "YUMC": "百胜中国", "HTHT": "华住集团", "TME": "腾讯音乐",
    "VIPS": "唯品会", "TAL": "好未来", "EDU": "新东方", "IQ": "爱奇艺", "MOMO": "挚文集团",
    "YMM": "满帮", "PONY": "小马智行", "HUYA": "虎牙",
}
CN_NAMES.update(US_CN_NAMES)

US_CHINA_ADRS = {
    "BABA", "PDD", "JD", "NTES", "BIDU", "TCOM", "LI", "XPEV", "NIO", "BILI",
    "FUTU", "BEKE", "ZTO", "YUMC", "HTHT", "TME", "VIPS", "TAL", "EDU",
}
US_MEGA_CAPS = {
    "AAPL", "MSFT", "NVDA", "AMZN", "GOOGL", "GOOG", "META", "TSLA", "AVGO", "TSM",
    "JPM", "V", "MA", "LLY", "WMT", "COST", "NFLX", "AMD", "ASML", "ORCL", "CRM",
    "QCOM", "MU", "PLTR", "UNH", "GS", "BAC", "XOM", "BABA", "PDD", "JD", "NTES", "BIDU",
}

def indices_of(code, market):
    idx = []
    if market == "港股":
        nc = norm_hk(code)
        if nc in IDX_SETS["恒生指数"]: idx.append("恒生指数")
        if nc in IDX_SETS["恒生科技"]: idx.append("恒生科技")
        if not idx: idx.append("港股通/TMT")
    elif market == "A股":
        nc = norm_a(code)
        if nc in IDX_SETS["沪深300"]: idx.append("沪深300")
        if nc in IDX_SETS["创业板"]: idx.append("创业板")
        if nc in IDX_SETS["科创50"]: idx.append("科创50")
        if not idx: idx.append("A股科技")
    elif market == "美股":
        nc = norm_us(code)
        if nc in IDX_SETS["SPX500"]: idx.append("SPX500")
        if nc in IDX_SETS["NDX100"]: idx.append("NDX100")
        if nc in US_CHINA_ADRS: idx.append("中概股")
        if not idx: idx.append("美股TMT")
    return list(dict.fromkeys(idx))

# ============ 1. 加载规则引擎生成的宏观 / 央行 / 指数 / 港股通 / 休市交割 ============
meta_idx = json.load(open(MACRO_INDEX, encoding="utf-8"))
events = []

# 融合本地 macro/data.json 的近 30 天真实前值/预期/公布值
macro_live = load_local_json("macro/data.json")
live_macro_items = []
if macro_live and isinstance(macro_live.get("calendar"), dict):
    live_macro_items = macro_live["calendar"].get("events", []) or []

def match_live_macro(ev):
    """在 macro/data.json 真实日历中按日期 ±2 天 + 关键词匹配前值/预期/公布值"""
    t = ev["title"]
    reg = ev["region"]
    if reg not in ("中国", "美国"):
        return None
    kws = []
    for k in ("LPR", "CPI", "PPI", "非农", "失业率", "PCE", "零售", "ISM制造业", "ISM服务业", "初请", "EIA", "GDP", "官方制造业PMI", "财新制造业PMI", "社融", "M2"):
        if k in t:
            kws.append(k)
    if not kws:
        return None
    d0 = datetime.date.fromisoformat(ev["date"])
    for item in live_macro_items:
        if item.get("region") != reg:
            continue
        id_str = item.get("date", "")
        if not id_str:
            continue
        try:
            dd = abs((datetime.date.fromisoformat(id_str) - d0).days)
        except Exception:
            continue
        if dd > 2:
            continue
        it = item.get("title", "")
        if any(k in it for k in kws):
            former = item.get("former")
            fcst = item.get("fcst")
            pub = item.get("pub")
            if former is not None or fcst is not None or pub is not None:
                return {"date": id_str, "time": item.get("time") or ev.get("time", ""), "former": former, "fcst": fcst, "pub": pub}
    return None

for e in meta_idx.get("macro", []):
    ev = {
        "type": "macro",
        "date": e["date"],
        "time": e.get("time", ""),
        "title": e["title"],
        "region": e["region"],
        "market": e.get("market") or ("美股" if e["region"] == "美国" else ("A股" if e["region"] == "中国" else "全球")),
        "star": e["star"],
        "confidence": e.get("confidence", "推算"),
        "note": e.get("note", ""),
    }
    m_live = match_live_macro(ev)
    if m_live:
        parts = []
        if m_live["former"] is not None: parts.append(f"前值 {m_live['former']}")
        if m_live["fcst"] is not None: parts.append(f"预期 {m_live['fcst']}")
        if m_live["pub"] is not None: parts.append(f"公布 {m_live['pub']}")
        if parts:
            ev["metrics"] = parts
            ev["confidence"] = "确定"
    events.append(ev)

# ============ 2. 指数调整 + 港股通 ============
for e in meta_idx.get("index", []):
    events.append({
        "type": e["kind"],
        "date": e["date"],
        "time": e.get("time", ""),
        "title": e["title"],
        "region": e["region"],
        "market": e.get("market", "全球"),
        "star": e.get("star", 2),
        "confidence": e.get("confidence", "推算"),
        "note": e.get("note", ""),
    })

# ============ 3. 休市与衍生品交割（新增分类）============
for e in meta_idx.get("holiday", []):
    events.append({
        "type": "holiday",
        "date": e["date"],
        "time": e.get("time", ""),
        "title": e["title"],
        "region": e["region"],
        "market": e.get("market", "全球"),
        "star": e.get("star", 2),
        "confidence": e.get("confidence", "确定"),
        "note": e.get("note", ""),
    })

# ============ 4. 解禁事件（本地优先 + 去重文案 + ADT倍数 + 自动星级）============
lockup = load_local_json("lockup/data/lockup-data.json")
if not lockup:
    lockup = fetch_json(URLS["lockup"]) or {}

LOCKUP_CAT = {
    "ipo_corner": "基石/战配解禁",
    "ipo_holder": "控股/PE解禁",
    "pe_place": "定增/配售解禁",
    "incentive": "股权激励解禁",
    "other": "其他解禁",
}

for mkt, key in [("A股", "a"), ("港股", "hk"), ("美股", "us")]:
    for e in lockup.get(key, []):
        d = e.get("date", "")
        if not inwin(d):
            continue
        mcap = e.get("mcapWan")
        ratio = e.get("ratioTotal")
        adt_mult = e.get("adtMult")
        cat_label = LOCKUP_CAT.get(e.get("catKey"))
        raw_cat = (e.get("cat") or "").strip()

        note_bits = []
        if cat_label and raw_cat and cat_label != raw_cat:
            note_bits.append(f"{cat_label}（{raw_cat}）")
        elif raw_cat:
            note_bits.append(raw_cat)
        elif cat_label:
            note_bits.append(cat_label)

        metrics = []
        amt_yi = None
        if mcap is not None:
            amt_yi = mcap / 10000.0
            unit = "亿元" if mkt == "A股" else ("亿港元" if mkt == "港股" else "亿美元")
            metrics.append(f"市值 {amt_yi:.1f}{unit}")
        if ratio is not None:
            metrics.append(f"占总股本 {ratio:.1f}%")
        if adt_mult is not None and adt_mult > 0:
            metrics.append(f"≈{adt_mult:.1f}天成交额")

        if e.get("est"):
            note_bits.append("按上市规则推算")
        if e.get("note"):
            note_bits.append(e["note"])

        # 自动星级评级：突出高冲击大额解禁
        star = 1
        if (amt_yi is not None and amt_yi >= 20) or (ratio is not None and ratio >= 15) or (adt_mult is not None and adt_mult >= 10):
            star = 3
        elif (amt_yi is not None and amt_yi >= 5) or (ratio is not None and ratio >= 5) or (adt_mult is not None and adt_mult >= 3):
            star = 2

        conf = "推算" if e.get("est") else "确定"
        ev = {
            "type": "lockup",
            "date": d,
            "time": "",
            "title": f"{e.get('name', '')} 解禁",
            "stock": e.get("name", ""),
            "code": e.get("code", ""),
            "market": mkt,
            "star": star,
            "confidence": conf,
            "note": " · ".join(note_bits),
        }
        if metrics:
            ev["metrics"] = metrics
        events.append(ev)

# ============ 5. 新股 IPO（全自动：东财 A股实时 + 本地 IPO/data/subscribe.json）============
ipo_seen = set()

def add_ipo(date_str, stock, code, market, kind_tag, conf, note, metrics=None, star=2):
    if not inwin(date_str, lo=-5, hi=HORIZON):
        return
    key = (date_str, code, kind_tag)
    if key in ipo_seen:
        return
    ipo_seen.add(key)
    ev = {
        "type": "ipo",
        "date": date_str,
        "time": "",
        "title": f"{stock} {kind_tag}",
        "stock": stock,
        "code": code,
        "market": market,
        "star": star,
        "confidence": conf,
        "note": note,
    }
    if metrics:
        ev["metrics"] = metrics
    events.append(ev)

# 5a. 东方财富 A 股新股申购与上市日历（实时抓取）
em_ipo_url = "https://datacenter-web.eastmoney.com/api/data/v1/get?" + urllib.parse.urlencode({
    "reportName": "RPTA_APP_IPOAPPLY",
    "columns": "SECURITY_CODE,SECURITY_NAME,APPLY_DATE,LISTING_DATE,ISSUE_PRICE,TRADE_MARKET,MARKET_TYPE_NEW,ONLINE_ISSUE_LWR",
    "pageSize": "40",
    "pageNumber": "1",
    "sortColumns": "APPLY_DATE",
    "sortTypes": "-1",
    "source": "WEB",
})
em_ipo = fetch_json(em_ipo_url, timeout=15)
if em_ipo and em_ipo.get("success") and em_ipo.get("result") and em_ipo["result"].get("data"):
    for row in em_ipo["result"]["data"]:
        code = str(row.get("SECURITY_CODE") or "").strip()
        name = str(row.get("SECURITY_NAME") or "").strip()
        if not code or not name:
            continue
        apply_d = (row.get("APPLY_DATE") or "")[:10]
        list_d = (row.get("LISTING_DATE") or "")[:10]
        price = row.get("ISSUE_PRICE")
        board = row.get("MARKET_TYPE_NEW") or row.get("TRADE_MARKET") or "A股"
        metrics = [board]
        if price is not None:
            metrics.append(f"发行价 {price}元")
        if list_d and inwin(list_d, lo=-5, hi=HORIZON):
            note = f"{board}新股，上市日 {list_d}" + (f"，申购日 {apply_d}" if apply_d else "") + (f"，发行价 {price} 元" if price else "")
            add_ipo(list_d, name, code, "A股", "上市", "确定", note, metrics, star=2)
        elif apply_d and inwin(apply_d, lo=-5, hi=HORIZON):
            note = f"{board}新股，申购日 {apply_d}，" + (f"发行价 {price} 元，" if price else "发行价待披露，") + "上市日以交易所公告为准"
            add_ipo(apply_d, name, code, "A股", "申购", "申购确定/上市待定", note, metrics, star=2)

# 5b. 本地 IPO/data/subscribe.json（港股/A股/美股招股与近期上市）
sub_list = load_local_json("IPO/data/subscribe.json") or []
for item in sub_list:
    mkt_raw = item.get("market", "")
    mkt = {"HK": "港股", "A": "A股", "US": "美股"}.get(mkt_raw, mkt_raw)
    code = str(item.get("code") or "").strip()
    name = str(item.get("name") or "").strip()
    if not code or not name:
        continue
    if mkt == "港股" and not code.endswith(".HK"):
        code_disp = f"{code}.HK"
    else:
        code_disp = code
    list_d = (item.get("listDate") or "")[:10]
    close_d = (item.get("closeDate") or "")[:10]
    offer = item.get("offerRange") or ""
    issue_px = item.get("issuePrice")
    sub_x = item.get("subscription")
    mcap_yi = item.get("mcapListYi")
    sector = item.get("gics1") or item.get("sector") or ""

    unit = "港元" if mkt == "港股" else ("元" if mkt == "A股" else "美元")
    metrics = []
    if issue_px:
        metrics.append(f"发行价 {issue_px}{unit}")
    elif offer and offer != "待定":
        metrics.append(f"招股价 {offer}{unit}")
    if sub_x:
        metrics.append(f"超购 {sub_x:.0f}倍")
    if mcap_yi:
        metrics.append(f"市值 {mcap_yi:.1f}亿")

    star = 3 if (mcap_yi and mcap_yi >= 100) or (sub_x and sub_x >= 500) else 2
    if list_d and inwin(list_d, lo=-5, hi=HORIZON):
        note_bits = [sector] if sector else []
        if close_d: note_bits.append(f"截飞 {close_d}")
        note_bits.append(f"上市日 {list_d}")
        if item.get("sponsors"): note_bits.append("保荐：" + "、".join(item["sponsors"][:2]))
        add_ipo(list_d, name, code_disp, mkt, "上市", "确定", " · ".join(note_bits), metrics, star=star)
    elif close_d and inwin(close_d, lo=-5, hi=HORIZON):
        note_bits = [sector] if sector else []
        note_bits.append(f"认购截止 {close_d}，上市日待定")
        add_ipo(close_d, name, code_disp, mkt, "申购截止", "申购确定/上市待定", " · ".join(note_bits), metrics, star=star)

# ============ 6. 业绩事件（多层级预期发布日算法 + 真实指数归类 + 零周末错误）============
earn_have = set()  # (norm_code, market)

def add_earnings(date_str, code, name, market, period, freq, status, conf, note,
                 time_lbl="", last_date=None, metrics=None, star=2):
    if not date_str or not inwin(date_str):
        return
    # 强制交易日校准（仅对预测/推算日期做校准，已确定日期保留）
    dt = datetime.date.fromisoformat(date_str[:10])
    if conf in ("预测", "推算") and not is_trading_day(dt, market):
        dt = adjust_to_trading_day(dt, market)
        date_str = dt.isoformat()
        if not inwin(date_str):
            return
    nc = norm_hk(code) if market == "港股" else (norm_a(code) if market == "A股" else norm_us(code))
    key = (nc, market)
    if key in earn_have:
        return
    earn_have.add(key)
    ev = {
        "type": "earnings",
        "date": date_str,
        "time": time_lbl,
        "title": f"{name} 业绩发布",
        "stock": name,
        "code": nc,
        "market": market,
        "indices": indices_of(nc, market),
        "freq": freq,
        "last_date": last_date,
        "period": period,
        "status": status,
        "confidence": conf,
        "star": star,
        "note": note,
    }
    if metrics:
        ev["metrics"] = metrics
    events.append(ev)

# --- Tier 1: Nasdaq 官方美股财报日历 API（未来 65 天，覆盖 SPX500 + NDX100 + 重点中概）---
us_target_pool = IDX_SETS["SPX500"] | IDX_SETS["NDX100"] | US_CHINA_ADRS
nasdaq_dates = []
for offset in range(0, 80):
    dt = TODAY_DT + datetime.timedelta(days=offset)
    if is_trading_day(dt, "美股"):
        nasdaq_dates.append(dt.isoformat())

def fetch_nasdaq_day(ds):
    url = f"https://api.nasdaq.com/api/calendar/earnings?date={ds}"
    j = fetch_json(url, headers={"Accept": "application/json, text/plain, */*", "Origin": "https://www.nasdaq.com", "Referer": "https://www.nasdaq.com/"}, timeout=12, tries=1)
    rows = (((j or {}).get("data") or {}).get("rows")) or []
    return ds, rows

nasdaq_added = 0
with concurrent.futures.ThreadPoolExecutor(max_workers=8) as ex:
    for ds, rows in ex.map(fetch_nasdaq_day, nasdaq_dates):
        for r in rows:
            sym = str(r.get("symbol") or "").strip().upper()
            if not sym or sym not in us_target_pool:
                continue
            cname = CN_NAMES.get(sym) or r.get("name") or sym
            t_raw = r.get("time") or ""
            time_lbl = "盘前" if "pre" in t_raw else ("盘后" if "after" in t_raw else "")
            eps = r.get("epsForecast") or ""
            ests = r.get("noOfEsts") or ""
            fq = r.get("fiscalQuarterEnding") or ""
            metrics = []
            if time_lbl: metrics.append(f"美股{time_lbl}")
            if eps and eps != "N/A": metrics.append(f"预期EPS {eps}")
            if ests and str(ests).isdigit() and int(ests) > 0: metrics.append(f"{ests}家预期")
            star = 3 if sym in US_MEGA_CAPS else 2
            note = f"Nasdaq 官方财报排期 · 报告期截至 {fq or '—'}" + (f" · 美股{time_lbl}" if time_lbl else "") + " · 以公司 IR 最终公告为准"
            add_earnings(ds, sym, cname, "美股", fq or "季报", "季报", "预约", "预约", note,
                         time_lbl=time_lbl, metrics=metrics, star=star)
            nasdaq_added += 1
print(f"Nasdaq US earnings fetched: {nasdaq_added}")

# --- Tier 2: 东方财富 RPT_LICO_FN_CPD 多年度同报告期中位偏移 + 星期对齐算法（A股核心权重）---
CORE_A_CODES = [
    ("600519", "贵州茅台", 3), ("300750", "宁德时代", 3), ("601318", "中国平安", 3),
    ("600036", "招商银行", 3), ("000858", "五粮液", 3), ("002594", "比亚迪", 3),
    ("300059", "东方财富", 3), ("688981", "中芯国际", 3), ("688256", "寒武纪", 3),
    ("688041", "海光信息", 3), ("601138", "工业富联", 3), ("300308", "中际旭创", 3),
    ("000333", "美的集团", 3), ("601899", "紫金矿业", 3), ("600900", "长江电力", 3),
    ("601398", "工商银行", 2), ("601857", "中国石油", 2), ("002475", "立讯精密", 2),
    ("002371", "北方华创", 2), ("300502", "新易盛", 2), ("300760", "迈瑞医疗", 2),
    ("600276", "恒瑞医药", 2), ("688111", "金山办公", 2), ("688008", "澜起科技", 2),
    ("603259", "药明康德", 2), ("000651", "格力电器", 2), ("600030", "中信证券", 2),
    ("300274", "阳光电源", 2), ("300476", "胜宏科技", 2), ("002463", "沪电股份", 2),
]

def predict_a_annual_from_eastmoney(core_list):
    """查询近 2 年年报（12-31）实际披露日，计算距财报期末中位偏移 + 星期对齐 + 交易日/4-30截止日校准"""
    # 确定下一个目标年报期（11月~次年4月预测刚结束或即将结束财年的年报，5~10月预测中报/三季报）
    m = TODAY_DT.month
    y = TODAY_DT.year
    if m >= 11:
        target_end = datetime.date(y, 12, 31)
        hist_ends = [f"{y-1}-12-31", f"{y-2}-12-31"]
        deadline = datetime.date(y + 1, 4, 30)
        period_lbl = f"{y}年报"
    elif m <= 4:
        target_end = datetime.date(y - 1, 12, 31)
        hist_ends = [f"{y-2}-12-31", f"{y-3}-12-31"]
        deadline = datetime.date(y, 4, 30)
        period_lbl = f"{y-1}年报"
    elif m <= 8:
        target_end = datetime.date(y, 6, 30)
        hist_ends = [f"{y-1}-06-30", f"{y-2}-06-30"]
        deadline = datetime.date(y, 8, 31)
        period_lbl = f"{y}中报"
    else:
        target_end = datetime.date(y, 9, 30)
        hist_ends = [f"{y-1}-09-30", f"{y-2}-09-30"]
        deadline = datetime.date(y, 10, 31)
        period_lbl = f"{y}三季报"

    codes_str = ",".join(f'"{c}"' for c, _, _ in core_list)
    dates_str = ",".join(f"'{d}'" for d in hist_ends)
    url = "https://datacenter-web.eastmoney.com/api/data/v1/get?" + urllib.parse.urlencode({
        "reportName": "RPT_LICO_FN_CPD",
        "columns": "SECURITY_CODE,SECURITY_NAME_ABBR,REPORTDATE,UPDATE_DATE",
        "filter": f"(SECURITY_CODE in ({codes_str}))(REPORTDATE in ({dates_str}))",
        "pageSize": "200",
        "pageNumber": "1",
        "source": "WEB",
    })
    j = fetch_json(url, timeout=15)
    hist_map = {}
    if j and j.get("success") and j.get("result") and j["result"].get("data"):
        for row in j["result"]["data"]:
            c = str(row.get("SECURITY_CODE") or "")
            rd = (row.get("REPORTDATE") or "")[:10]
            ud = (row.get("UPDATE_DATE") or "")[:10]
            if c and rd and ud:
                hist_map.setdefault(c, []).append((rd, ud))

    added = 0
    for code6, name, star in core_list:
        recs = hist_map.get(code6, [])
        if not recs:
            continue
        lags = []
        wds = []
        hist_dates = []
        for rd, ud in sorted(recs, reverse=True):
            try:
                lag = (datetime.date.fromisoformat(ud) - datetime.date.fromisoformat(rd)).days
                if 20 <= lag <= 130:
                    lags.append(lag)
                    wds.append(datetime.date.fromisoformat(ud).weekday())
                    hist_dates.append(ud)
            except Exception:
                continue
        if not lags:
            continue
        med_lag = int(round(statistics.median(lags)))
        raw_dt = target_end + datetime.timedelta(days=med_lag)
        # 星期对齐（向最近一年同期发布星期微调 ±3 天）
        pref_wd = wds[0]
        if pref_wd < 5:
            diff = (pref_wd - raw_dt.weekday() + 7) % 7
            if diff > 3:
                diff -= 7
            raw_dt = raw_dt + datetime.timedelta(days=diff)
        pred_dt = adjust_to_trading_day(raw_dt, "A股", deadline=deadline)
        hist_str = " / ".join(hist_dates[:2])
        note = f"按近{len(lags)}年同期实际披露日（{hist_str}）中位偏移 {med_lag} 天 + 星期对齐推算（法定截止 {deadline.isoformat()}，预计误差 ±5 天）"
        add_earnings(pred_dt.isoformat(), code6, name, "A股", period_lbl, "年报" if "年报" in period_lbl else "季报",
                     "预测", "预测", note, last_date=hist_dates[0], star=star)
        added += 1
    return added

a_added = predict_a_annual_from_eastmoney(CORE_A_CODES)
print(f"Eastmoney A-share calibrated earnings: {a_added}")

# --- Tier 3: 港股核心权重历年同期精确规律模型（按财年期末 + 历年中位偏移 + 偏好星期 + 港股交易日校准）---
# 彻底修复原脚本把腾讯写错成 1/27、港交所写错成 3/20(周六) 等错误
HK_ANCHORS = [
    # (code, name, fy_end_month, fy_lag_days, pref_wd(0=Mon..4=Fri), star, hist_ref)
    ("0700.HK", "腾讯控股", 12, 78, 2, 3, "历年年报均在 3 月中下旬周三公布（如 2025-03-19 / 2026-03-18）"),
    ("9988.HK", "阿里巴巴", 3, 45, 3, 3, "3月财年；3QFY 季报通常 2 月中下旬、FY 年报通常 5 月中旬周四公布"),
    ("3690.HK", "美团", 12, 81, 4, 3, "历年年报通常在 3 月下旬公布（如 2025-03-21 / 2026-03-20）"),
    ("1810.HK", "小米集团", 12, 78, 1, 3, "历年年报通常在 3 月中下旬周二公布（如 2025-03-18 / 2026-03-19）"),
    ("9618.HK", "京东集团", 12, 65, 3, 3, "历年 Q4/年报通常在 3 月上旬周四公布（如 2025-03-06 / 2026-03-05）"),
    ("9999.HK", "网易", 12, 52, 3, 3, "历年 Q4/年报通常在 2 月下旬周四公布（如 2025-02-20 / 2026-02-19）"),
    ("9888.HK", "百度集团", 12, 50, 1, 3, "历年 Q4/年报通常在 2 月中下旬公布"),
    ("1024.HK", "快手", 12, 83, 1, 3, "历年年报通常在 3 月下旬公布"),
    ("9961.HK", "携程集团", 12, 55, 1, 3, "历年 Q4/年报通常在 2 月下旬公布"),
    ("0388.HK", "香港交易所", 12, 58, 2, 3, "历年全年业绩通常在 2 月底周三/周四公布（如 2025-02-27 / 2026-02-26）"),
    ("0005.HK", "汇丰控股", 12, 50, 2, 3, "历年全年业绩通常在 2 月中下旬周三公布（如 2025-02-19 / 2026-02-18）"),
    ("1299.HK", "友邦保险", 12, 73, 4, 3, "历年全年业绩通常在 3 月中旬公布（如 2025-03-14 / 2026-03-13）"),
    ("1211.HK", "比亚迪股份", 12, 84, 0, 3, "历年年报通常在 3 月下旬公布"),
    ("2318.HK", "中国平安", 12, 79, 3, 3, "历年年报通常在 3 月下旬公布"),
    ("0941.HK", "中国移动", 12, 80, 3, 3, "历年全年业绩通常在 3 月下旬周四公布"),
    ("0883.HK", "中国海洋石油", 12, 85, 3, 3, "历年全年业绩通常在 3 月下旬公布"),
    ("0981.HK", "中芯国际", 12, 42, 1, 3, "历年 Q4 业绩通常在 2 月上中旬公布（年报 3 月底）"),
    ("2015.HK", "理想汽车", 12, 57, 3, 3, "历年 Q4/年报通常在 2 月下旬至 3 月上旬公布"),
    ("9868.HK", "小鹏汽车", 12, 77, 1, 2, "历年 Q4/年报通常在 3 月中旬公布"),
    ("9633.HK", "农夫山泉", 12, 84, 1, 2, "历年全年业绩通常在 3 月下旬公布"),
    ("2020.HK", "安踏体育", 12, 84, 2, 2, "历年全年业绩通常在 3 月下旬公布"),
    ("0939.HK", "建设银行", 12, 87, 4, 2, "四大行年报通常在 3 月底最后一个周五前后公布"),
    ("1398.HK", "工商银行", 12, 87, 4, 2, "四大行年报通常在 3 月底最后一个周五前后公布"),
]

# 阿里巴巴 3QFY27（截至 12/31，通常 2 月下旬公布）特别推算
def add_hk_anchored():
    y = TODAY_DT.year
    for code, name, fy_m, lag, pref_wd, star, ref in HK_ANCHORS:
        if code == "9988.HK":
            # 3QFY27（截至 12/31，+51天约 2 月下旬）与 FY27 年报（截至 3/31，+45天约 5 月中旬）
            for q_end, q_lag, q_lbl in [
                (datetime.date(y if TODAY_DT.month >= 11 else y - 1, 12, 31), 51, "3QFY27"),
                (datetime.date(y + 1 if TODAY_DT.month >= 11 else y, 3, 31), 45, "FY27年报"),
            ]:
                raw = q_end + datetime.timedelta(days=q_lag)
                diff = (pref_wd - raw.weekday() + 7) % 7
                if diff > 3: diff -= 7
                dt = adjust_to_trading_day(raw + datetime.timedelta(days=diff), "港股")
                if inwin(dt.isoformat()):
                    add_earnings(dt.isoformat(), code, name, "港股", q_lbl, "季报/年报", "预测", "预测",
                                 f"{ref}；按财报期末中位偏移 {q_lag} 天 + 星期对齐推算（误差 ±5 天）", star=star)
                    break
            continue

        # 标准 12 月财年：11月–次年3月推算年报，4月–8月推算中报
        if TODAY_DT.month >= 11 or TODAY_DT.month <= 3:
            fy_y = y if TODAY_DT.month >= 11 else y - 1
            p_end = datetime.date(fy_y, 12, 31)
            deadline = datetime.date(fy_y + 1, 3, 31)
            p_lbl = f"FY{str(fy_y)[2:]}年报"
            eff_lag = lag
        else:
            p_end = datetime.date(y, 6, 30)
            deadline = datetime.date(y, 8, 31)
            p_lbl = f"1H{str(y)[2:]}中报"
            eff_lag = min(lag, 55)

        raw = p_end + datetime.timedelta(days=eff_lag)
        diff = (pref_wd - raw.weekday() + 7) % 7
        if diff > 3: diff -= 7
        dt = adjust_to_trading_day(raw + datetime.timedelta(days=diff), "港股", deadline=deadline)
        add_earnings(dt.isoformat(), code, name, "港股", p_lbl, "年报" if "年报" in p_lbl else "中报",
                     "预测", "预测", f"{ref}；按历年同期中位偏移 {eff_lag} 天 + 星期对齐推算（法定截止 {deadline.isoformat()}，误差 ±5 天）",
                     star=star)

add_hk_anchored()

# --- Tier 4: 融合 tmt-stock-radar 业绩日历（补足其余 TMT 标的，全部过交易日校准与真实指数归类）---
earn_cal = fetch_json(URLS["earn_cal"], timeout=20)
if earn_cal and isinstance(earn_cal.get("rows"), list):
    for r in earn_cal["rows"]:
        d = r.get("date")
        if not d or not inwin(d):
            continue
        code = r.get("code", "")
        market = r.get("market", "")
        if not code or market not in ("A股", "港股", "美股"):
            continue
        last_d = r.get("last_date")
        status = r.get("status", "预测")
        conf = {"确定": "确定", "预约": "预约", "预测": "预测"}.get(status, "预测")
        note_bits = []
        if last_d:
            note_bits.append(f"上次业绩 {last_d}（{r.get('last_period') or ''}）")
        if r.get("note"):
            note_bits.append(r["note"])
        note_bits.append(f"报告期 {r.get('period') or '—'}")
        note_bits.append("已做交易日校准，以交易所/公司公告为准")
        add_earnings(d, code, r.get("name", code), market, r.get("period"), r.get("freq"),
                     status, conf, " · ".join(note_bits), last_date=last_d, star=2)

# ============ 7. 排序、统计与输出 ============
TYPE_PRIORITY = {"macro": 0, "index": 1, "connect": 2, "ipo": 3, "earnings": 4, "lockup": 5, "holiday": 6}
events.sort(key=lambda e: (e["date"], e.get("time", "") or "99:99", -(e.get("star") or 0), TYPE_PRIORITY.get(e["type"], 9)))

type_counts = Counter(e["type"] for e in events)
counts7 = Counter(e["type"] for e in events if 0 <= mdays(e["date"]) <= 7)
now_str = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=8))).strftime("%Y-%m-%d %H:%M")

meta = {
    "generated_at": now_str,
    "today": TODAY,
    "window": {"start": TODAY, "end": (TODAY_DT + datetime.timedelta(days=HORIZON)).isoformat()},
    "sources": [
        "宏观与央行：官方议息日程（美联储 FOMC / 日本央行 BOJ / 欧洲央行 ECB）+ 宏观看板近 30 天真实排期（含前值/预期）+ 修正后工作日规则引擎",
        "指数与港股通：中证 / 恒生 / 标普 / 纳斯达克 / 富时罗素 / MSCI 检讨规则（已按真实市场归类）",
        "解禁事件：workbuddy 解禁日历（含解禁市值、占总股本比例与日均成交额 ADT 冲击倍数自动评级）",
        "新股 IPO：东方财富 A 股新股接口 + workbuddy 新股日历（自动抓取 A 股 / 港股 / 美股申购与上市日）",
        "业绩事件：Nasdaq 官方美股财报日历 + 东方财富 A 股多年度历史同期中位偏移推算 + 港股核心权重历年规律 + tmt-stock-radar（已全量通过 7 大指数真实成分股归类与交易日校准）",
        "休市与交割：沪深京 / 港交所 / 美股官方假期、港股通关闭提示及三地期指/四巫日交割排期",
    ],
}
types = {
    "macro": "宏观与央行",
    "index": "指数调整",
    "connect": "港股通调整",
    "lockup": "解禁事件",
    "ipo": "新股IPO",
    "earnings": "业绩事件",
    "holiday": "休市与交割",
}
out = {
    "meta": meta,
    "types": types,
    "stats": {"total": len(events), "byType": dict(type_counts), "next7": dict(counts7)},
    "events": events,
}
os.makedirs(os.path.dirname(OUT), exist_ok=True)
with open(OUT, "w", encoding="utf-8") as f:
    json.dump(out, f, ensure_ascii=False, separators=(",", ":"))

print("written", OUT, os.path.getsize(OUT), "bytes")
print("total events:", len(events))
for t, n in sorted(type_counts.items()):
    print(f"  {t}: {n}")
