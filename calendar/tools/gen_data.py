# -*- coding: utf-8 -*-
"""财经日历数据整合（自包含，供 GitHub Actions 每天定时重算）。

数据源全部在线拉取，日期按当天北京时间动态滚动：
  1. 宏观 / 指数调整 / 港股通：由 gen_macro_idx.js 规则推算（workflow 先运行，产出 macro_index.json）
  2. 解禁：workbuddy/lockup-data.json
  3. 业绩：tmt-stock-radar 的 earnings_calendar / earnings_history / hk_universe / us_universe
  4. IPO：人工维护列表（源站无“已招股确定上市日”的结构化接口，见下方 IPO 常量，需按需更新）
"""
import json, os, datetime, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
MACRO_INDEX = os.path.join(HERE, "macro_index.json")
OUT = os.path.join(ROOT, "data", "calendar_data.json")

URLS = {
    "lockup": "https://kaizhu2.github.io/workbuddy/lockup/data/lockup-data.json",
    "earn_cal": "https://raw.githubusercontent.com/zzping01-creator/tmt-stock-radar/main/data/earnings_calendar.json",
    "earn_hist": "https://raw.githubusercontent.com/zzping01-creator/tmt-stock-radar/main/data/earnings_history.json",
    "hk_uni": "https://raw.githubusercontent.com/zzping01-creator/tmt-stock-radar/main/data/mkt/hk_universe.json",
    "us_uni": "https://raw.githubusercontent.com/zzping01-creator/tmt-stock-radar/main/data/mkt/us_universe.json",
}

def today_bj():
    return datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=8))).date()

TODAY = today_bj().isoformat()
HORIZON = 150

def fetch(url, tries=3):
    last = None
    for _ in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "calendar-bot"})
            with urllib.request.urlopen(req, timeout=40) as r:
                return json.loads(r.read().decode("utf-8"))
        except Exception as e:
            last = e
    raise last

def mdays(d):
    return (datetime.date.fromisoformat(d) - datetime.date.fromisoformat(TODAY)).days

def inwin(d, lo=0, hi=HORIZON):
    n = mdays(d)
    return lo <= n <= hi

meta_idx = json.load(open(MACRO_INDEX, encoding="utf-8"))
lockup = fetch(URLS["lockup"])
earn_cal = fetch(URLS["earn_cal"])
earn_hist = fetch(URLS["earn_hist"])
hk_uni = fetch(URLS["hk_uni"])
us_uni = fetch(URLS["us_uni"])

events = []

# ============ 1. 宏观事件（中美两星及以上）============
for e in meta_idx["macro"]:
    region = e["region"]
    if region not in ("美国", "中国"):
        continue
    conf = "确定" if ("官方" in e["note"] or "官网" in e["note"] or "每周" in e["note"]) else "推算"
    events.append({
        "type": "macro", "date": e["date"], "time": e.get("time", ""),
        "title": e["title"], "region": region, "star": e["star"],
        "confidence": conf, "note": e["note"],
    })

# ============ 2. 指数调整（调整日/生效日）+ 港股通 ============
for e in meta_idx["index"]:
    events.append({
        "type": e["kind"], "date": e["date"], "time": e.get("time", ""),
        "title": e["title"], "region": e["region"], "star": e.get("star", 2),
        "confidence": "推算", "note": e["note"],
    })

# ============ 3. 解禁事件 ============
LOCKUP_CAT = {
    "ipo_corner": "基石/战配解禁", "ipo_holder": "控股/PE解禁",
    "pe_place": "定增/配售解禁", "incentive": "股权激励解禁", "other": "其他解禁",
}
for mkt, key in [("A股", "a"), ("港股", "hk"), ("美股", "us")]:
    for e in lockup.get(key, []):
        d = e.get("date", "")
        if not inwin(d):
            continue
        mcap = e.get("mcapWan")
        ratio = e.get("ratioTotal")
        note_bits = [LOCKUP_CAT.get(e.get("catKey"), "解禁")]
        if e.get("cat"):
            note_bits.append(e["cat"])
        if mcap is not None:
            amt = mcap / 10000.0
            unit = "亿元" if mkt == "A股" else ("亿港元" if mkt == "港股" else "亿美元")
            note_bits.append(f"解禁市值约 {amt:.1f}{unit}")
        if ratio is not None:
            note_bits.append(f"占总股本 {ratio:.2f}%")
        if e.get("est"):
            note_bits.append("按规则推算")
        if e.get("note"):
            note_bits.append(e["note"])
        conf = "推算" if e.get("est") else "确定"
        events.append({
            "type": "lockup", "date": d, "time": "",
            "title": f"{e.get('name','')} 解禁",
            "stock": e.get("name", ""), "code": e.get("code", ""),
            "market": mkt, "confidence": conf, "note": " · ".join(note_bits),
        })

# ============ 4. 新股 IPO（已招股/申购且确定上市日，人工维护）============
IPO = [
    {"date": "2026-12-16", "stock": "保济元和TCM", "code": "07682.HK", "market": "港股", "price": "1.29-1.55港元", "apply": "12/08-12/11", "note": "香港最大中成药集团，招股价1.29-1.55港元，12/08-12/11招股，12/16上市"},
    {"date": "2026-12-18", "stock": "晶存科技", "code": "06800.HK", "market": "港股", "price": "216-230港元", "apply": "12/10-12/15", "note": "内地领先独立嵌入式存储器厂商，12/10-12/15招股，预期12/18上市；联席保荐招商证券(香港)、国泰君安融资"},
    {"date": "2026-12-22", "stock": "宇隆科技", "code": "301698", "market": "A股", "price": "待披露", "apply": "申购日 12/22", "note": "创业板新股，12/22申购，发行价与上市日以交易所公告为准（申购日列示，上市日待定）"},
    {"date": "2026-12-23", "stock": "鑫巨宏", "code": "920316", "market": "A股", "price": "待披露", "apply": "申购日 12/23", "note": "北交所新股，12/23申购，发行价与上市日以交易所公告为准（申购日列示，上市日待定）"},
    {"date": "2026-12-16", "stock": "羲禾科技", "code": "688815", "market": "A股", "price": "88.70元", "apply": "申购日 12/16", "note": "科创板硅光集成芯片头部厂商，发行价88.70元/股，12/16申购，上市日以交易所公告为准"},
    {"date": "2026-12-10", "stock": "优邦科技", "code": "301639", "market": "A股", "price": "28.08元", "apply": "申购日 12/10", "note": "创业板新股，发行价28.08元/股，12/10申购，上市日以交易所公告为准"},
]
for ipo in IPO:
    tag = "上市" if ipo["market"] == "港股" else "申购/待上市"
    events.append({
        "type": "ipo", "date": ipo["date"], "time": "",
        "title": f"{ipo['stock']} {tag}",
        "stock": ipo["stock"], "code": ipo["code"], "market": ipo["market"],
        "price": ipo["price"], "confidence": "确定" if ipo["market"] == "港股" else "申购确定/上市待定",
        "note": ipo["note"],
    })

# ============ 5. 业绩事件（7大指数去重股票池）============
IDX_HSI = {"0700.HK","9988.HK","9618.HK","9999.HK","3690.HK","9888.HK","1024.HK","9961.HK","0941.HK","0728.HK","0762.HK","9880.HK"}
IDX_HSTECH = {"0700.HK","9988.HK","9618.HK","9999.HK","3690.HK","9888.HK","1024.HK","9961.HK","1698.HK","9626.HK","2076.HK","0780.HK","9899.HK","9911.HK","2518.HK","2618.HK","0020.HK","9698.HK"}
IDX_HSCEI = {"0700.HK","9988.HK","9618.HK","9999.HK","3690.HK","9888.HK","0941.HK","0728.HK","0762.HK"}
IDX_CN_A = {
    "601138.SH":"沪深300","688256.SH":"科创50","300476.SZ":"创业板","002463.SZ":"沪深300",
    "688111.SH":"科创50","688981.SH":"科创50","688347.SH":"科创50","300308.SZ":"创业板",
    "688008.SH":"科创50","688041.SH":"科创50","000977.SZ":"沪深300","603019.SH":"沪深300",
    "002475.SZ":"沪深300","002555.SZ":"沪深300","002371.SZ":"沪深300","300502.SZ":"创业板",
    "300418.SZ":"创业板","300413.SZ":"创业板","002624.SZ":"沪深300","002027.SZ":"沪深300",
    "002230.SZ":"沪深300","300059.SZ":"创业板","300750.SZ":"创业板","600519.SH":"沪深300",
}
IDX_US = {"PDD":"NDX100","YMM":"NDX100","PONY":"NDX100","VIPS":"NDX100","TAL":"NDX100",
          "MOMO":"NDX100","IQ":"NDX100","HUYA":"NDX100","BIDU":"NDX100","JD":"NDX100",
          "BABA":"NDX100","NTES":"NDX100"}

def indices_of(code, market):
    idx = []
    if code in IDX_HSI: idx.append("恒生指数")
    if code in IDX_HSTECH: idx.append("恒生科技")
    if code in IDX_HSCEI: idx.append("恒生国企")
    if code in IDX_CN_A: idx.append(IDX_CN_A[code])
    if code in IDX_US: idx.append(IDX_US[code])
    if not idx:
        idx.append({"港股":"恒生指数","A股":"沪深300","美股":"SPX500"}.get(market, "其他"))
    return list(dict.fromkeys(idx))

for r in earn_cal["rows"]:
    d = r.get("date")
    if not d or not inwin(d):
        continue
    code = r["code"]; market = r["market"]
    last_d = r.get("last_date")
    note_bits = []
    if last_d:
        note_bits.append(f"上次业绩 {last_d}（{r.get('last_period') or ''}）")
    if r.get("note"):
        note_bits.append(r["note"])
    note_bits.append(f"报告期 {r.get('period') or '—'}")
    note_bits.append("以交易所/公司公告为准")
    status = r.get("status", "预测")
    conf = {"确定":"确定","预约":"预约","预测":"预测"}.get(status, "预测")
    events.append({
        "type": "earnings", "date": d, "time": "",
        "title": f"{r['name']} 业绩发布",
        "stock": r["name"], "code": code, "market": market,
        "indices": indices_of(code, market), "freq": r.get("freq"),
        "last_date": last_d, "period": r.get("period"),
        "status": status, "confidence": conf, "note": " · ".join(note_bits),
    })

SUPPLEMENT = [
    ("2027-01-27","0700.HK","腾讯控股","港股",["恒生指数","恒生科技"],"2026-11-18"),
    ("2027-03-18","9988.HK","阿里巴巴","港股",["恒生指数","恒生科技"],"2026-11-19"),
    ("2027-03-24","3690.HK","美团","港股",["恒生指数","恒生科技"],"2026-11-17"),
    ("2027-03-19","1810.HK","小米集团","港股",["恒生指数","恒生科技"],None),
    ("2027-03-25","1211.HK","比亚迪股份","港股",["恒生指数"],None),
    ("2027-03-26","2318.HK","中国平安","港股",["恒生指数"],None),
    ("2027-03-20","0388.HK","香港交易所","港股",["恒生指数"],None),
    ("2027-03-23","9888.HK","百度集团","港股",["恒生指数","恒生科技"],"2026-11-16"),
    ("2027-03-17","1024.HK","快手","港股",["恒生科技"],"2026-11-19"),
    ("2027-03-22","9618.HK","京东集团","港股",["恒生指数","恒生科技"],"2026-11-17"),
    ("2027-04-28","600519.SH","贵州茅台","A股",["沪深300"],None),
    ("2027-04-25","300750.SZ","宁德时代","A股",["创业板","沪深300"],None),
    ("2027-04-27","601318.SH","中国平安","A股",["沪深300"],None),
    ("2027-04-26","600036.SH","招商银行","A股",["沪深300"],None),
    ("2027-04-29","000858.SZ","五粮液","A股",["沪深300"],None),
    ("2027-04-24","002594.SZ","比亚迪","A股",["沪深300"],None),
    ("2027-04-22","300059.SZ","东方财富","A股",["创业板","沪深300"],None),
    ("2027-04-28","688981.SH","中芯国际","A股",["科创50","沪深300"],None),
    ("2027-04-27","688256.SH","寒武纪","A股",["科创50"],None),
    ("2027-04-21","688041.SH","海光信息","A股",["科创50"],None),
    ("2027-01-28","AAPL","苹果","美股",["SPX500","NDX100"],None),
    ("2027-01-27","MSFT","微软","美股",["SPX500","NDX100"],None),
    ("2027-02-04","NVDA","英伟达","美股",["SPX500","NDX100"],None),
    ("2027-02-03","AMZN","亚马逊","美股",["SPX500","NDX100"],None),
    ("2027-02-05","GOOGL","谷歌","美股",["SPX500","NDX100"],None),
    ("2027-02-04","META","Meta","美股",["SPX500","NDX100"],None),
    ("2027-01-28","TSLA","特斯拉","美股",["SPX500","NDX100"],None),
    ("2027-01-14","JPM","摩根大通","美股",["SPX500"],None),
    ("2027-01-20","V","Visa","美股",["SPX500"],None),
    ("2027-02-02","AVGO","博通","美股",["SPX500","NDX100"],None),
    ("2027-01-29","AMD","AMD","美股",["SPX500","NDX100"],None),
]
have = {(e.get("code"), e.get("type")) for e in events if e.get("type") == "earnings"}
for d, code, name, market, idxs, last_d in SUPPLEMENT:
    if not inwin(d) or (code, "earnings") in have:
        continue
    have.add((code, "earnings"))
    if market == "A股":
        note = "A股年报/一季报法定披露截止 4/30；按披露规律预测，最终以交易所预约披露日为准"
        period = "2026年报/2027一季报"; freq = "年报/季报"
    elif market == "港股":
        note = "港股年度业绩通常在 3 月底前公布；按历史披露规律预测，以公司董事会会议通告为准"
        period = "FY26"; freq = "年报"
    else:
        note = "美股 Q4 财报季通常在 1-2 月；按历史披露规律预测，以公司 IR 公告为准"
        period = "4Q26"; freq = "季报"
    if last_d:
        note = f"上次业绩 {last_d} · " + note
    events.append({
        "type": "earnings", "date": d, "time": "",
        "title": f"{name} 业绩发布", "stock": name, "code": code,
        "market": market, "indices": idxs, "freq": freq,
        "last_date": last_d, "period": period,
        "status": "预测", "confidence": "预测", "note": note,
    })

# ============ 排序与统计 ============
events.sort(key=lambda e: (e["date"], e.get("time", ""), e["type"]))
from collections import Counter
type_counts = Counter(e["type"] for e in events)
counts7 = Counter(e["type"] for e in events if 0 <= mdays(e["date"]) <= 7)
now = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=8))).strftime("%Y-%m-%d %H:%M")

meta = {
    "generated_at": now,
    "today": TODAY,
    "window": {"start": TODAY, "end": (datetime.date.fromisoformat(TODAY) + datetime.timedelta(days=HORIZON)).isoformat()},
    "sources": [
        "宏观事件 / 指数调整：workbuddy 宏观看板（kaizhu2.github.io/workbuddy/macro）规则推算",
        "解禁事件：workbuddy 解禁日历（kaizhu2.github.io/workbuddy/lockup）",
        "新股 IPO：东方财富 / 财联社 / 利弗莫尔新股日程（已招股确定上市日）",
        "业绩事件：tmt-stock-radar 业绩日历（7 大指数成分股去重池，历史日 + 规则预测）",
    ],
}
types = {
    "macro": "宏观事件", "index": "指数调整", "connect": "港股通调整",
    "lockup": "解禁事件", "ipo": "新股IPO", "earnings": "业绩事件",
}
out = {
    "meta": meta, "types": types,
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
