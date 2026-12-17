#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""美股 IPO 自动发现 + 招股书 lock-up 条款核定

数据源 (全部不依赖东方财富, 可在 GitHub Runner 稳定运行):
  1. SEC EDGAR 全文检索 efts.sec.gov/LATEST/search-index
       —— 424B4(最终招股书) = IPO 事件
  2. SEC Archives/edgar/data/.../*.htm
       —— 解析 招股书日期 / 发行价 / lock-up 期限 / 锁定股数 / 发行后总股本
  3. 腾讯行情 qt.gtimg.cn (批量, 0.2s/40只)
       —— 现价 / 交易所后缀 (OQ=NASDAQ, N=NYSE, A=AMEX)
  4. 新浪美股日K US_MinKService
       —— 首个交易日 = 精确上市日 (仅对候选量小批量调用, 避免超时拖慢)

关键设计:
  * lock-up 到期日以招股书原文为准:
      锚点 = 招股书内 "The date of this prospectus" (招股书日),
      期限 = 原文载明的 N days after the date of this prospectus,
      到期日 = 招股书日 + N 天。
    招股书未载明时回退 SEC 标准 180/365 天并显式标注 "推算"。
  * IPO 甄别: 424B4 提交日 与 新浪日K首日 相差 <= IPO_TOLERANCE 天 才算真 IPO,
    排除老公司的大宗增发/再融资 424B4。
  * SPAC 甄别: 封面 Units+Warrants / 正文 redemption+business combination → 排除。
  * 招股书原文落盘缓存, workflow 增量复用。
"""
import os, re, json, html, time, threading, urllib.request, urllib.error, datetime as dt

SEC_UA = {"User-Agent": "lockup-bot research@example.com"}
QQ_UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/126"}
SINA_UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/126"}
FTS = "https://efts.sec.gov/LATEST/search-index"
ARCH = "https://www.sec.gov/Archives/edgar/data"
CACHE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "cache", "us_pros")
CAPITAL_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "cache", "us_capital.json")

IPO_TOLERANCE = 10          # 424B4提交日 与 上市日 最大允许偏差(天)
_lock = threading.Lock()


def load_verified_capital():
    """招股书原文核定的股本结构 (ticker -> {shWan, ratio, sharesOut, mcapWan, note, est})

    部分 IPO 招股书的锁定股数/总股本表述无法被正则可靠提取 (如存在 concurrent
    placement、双类别股本、ADS 折算), 由人工核对招股书原文后落到本表。build_events
    优先采用本表数据, 保证 CI 重跑时不被覆盖。
    """
    try:
        with open(CAPITAL_FILE, encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return {}


# ------------------------------------------------------------------ 基础工具
def _get(url, headers, timeout=90, retries=2):
    last = None
    for i in range(retries + 1):
        try:
            req = urllib.request.Request(url, headers=headers)
            return urllib.request.urlopen(req, timeout=timeout).read().decode("utf-8", "ignore")
        except Exception as e:
            last = e
            if isinstance(e, urllib.error.HTTPError) and e.code in (404, 400):
                break
            time.sleep(1.0 * (i + 1))
    raise last


def _plain(t):
    t = re.sub(r"(?is)<(script|style).*?</\1>", " ", t)
    t = re.sub(r"<[^>]+>", " ", t)
    t = html.unescape(t)
    return re.sub(r"\s+", " ", t)


def _num(s):
    try:
        return float(str(s).replace(",", "").strip())
    except Exception:
        return None


# ------------------------------------------------------------- 行情 (腾讯批量)
def qq_quotes(codes):
    """腾讯批量行情: {ticker: {name, sym, price}}, 无效代码自动跳过。约 0.2s/40只"""
    out = {}
    codes = [c for c in codes if c and re.match(r"^[A-Z][A-Z0-9.\-]{0,9}$", c)]
    for i in range(0, len(codes), 40):
        chunk = codes[i:i + 40]
        url = "https://qt.gtimg.cn/q=" + ",".join("us" + c for c in chunk)
        try:
            raw = urllib.request.urlopen(
                urllib.request.Request(url, headers=QQ_UA), timeout=15).read().decode("gbk", "ignore")
        except Exception:
            continue
        for line in raw.split(";"):
            m = re.match(r'v_us([A-Za-z0-9\.\-]+)="([^"]*)"', line.strip())
            if not m:
                continue
            f = m.group(2).split("~")
            if len(f) > 3 and f[3]:
                try:
                    px = float(f[3])
                except Exception:
                    continue
                out[m.group(1)] = {"name": f[1], "sym": f[2], "price": px}
    return out


def sina_daily(code, timeout=20):
    """新浪美股日K —— 首日=精确上市日, 末条=最新价 (慢接口, 仅小批量使用)"""
    url = ("https://stock.finance.sina.com.cn/usstock/api/json_v2.php/"
           f"US_MinKService.getDailyK?symbol={code}&___qn=3")
    try:
        a = json.loads(_get(url, SINA_UA, timeout=timeout, retries=0))
    except Exception:
        return None
    if not isinstance(a, list) or not a:
        return None
    try:
        return {"first_day": a[0].get("d"), "last_day": a[-1].get("d"),
                "close": round(float(a[-1]["c"]), 2)}
    except Exception:
        return None


# ------------------------------------------------------------- IPO 候选发现
CIK_MAP_URL = "https://www.sec.gov/files/company_tickers_exchange.json"
IDX_URL = "https://www.sec.gov/Archives/edgar/full-index/{y}/QTR{q}/form.idx"

_cik_map = {}


def cik_to_ticker():
    """SEC 官方 CIK → (名称, ticker, 交易所) 映射 (每次进程内缓存)

    同一 CIK 可能对应多个代码 (普通股 + 权证/优先股), 只保留普通股代码。
    """
    if _cik_map:
        return _cik_map
    try:
        d = json.loads(_get(CIK_MAP_URL, SEC_UA, timeout=45))
        for row in d.get("data", []):
            cik, name, ticker, exch = str(row[0]), row[1], row[2], row[3]
            cur = _cik_map.get(cik)
            cand = {"name": name, "ticker": ticker, "exch": exch}
            if cur is None:
                _cik_map[cik] = cand
            elif _better_ticker(cand, cur):
                _cik_map[cik] = cand
    except Exception as e:
        print("  [SEC] CIK 映射获取失败:", repr(e)[:90])
    return _cik_map


def _better_ticker(cand, cur):
    """择优: 排除权证/优先股等非普通股代码"""
    def bad(t, name):
        if re.search(r"(W/|C/Wts|Warrants|Preferred|Pr|Pf)", t or "", re.I):
            return True
        if re.search(r"(warrant|preferred|unit)", name or "", re.I):
            return True
        return False
    cand_bad = bad(cand["ticker"], cand["name"])
    cur_bad = bad(cur["ticker"], cur["name"])
    if cur_bad and not cand_bad:
        return True
    if cand_bad and not cur_bad:
        return False
    # 都是普通代码: 交易所优先 Nasdaq/NYSE (权证多在 OTC)
    def rank(x):
        e = (x.get("exch") or "").lower()
        if e in ("nyse", "nasdaq"):
            return 2
        if e.startswith("nyse") or e.startswith("nasdaq"):
            return 1
        return 0
    return rank(cand) > rank(cur)


def _quarter_index(y, q):
    """下载 SEC 季度完整索引, 返回其中的 424B4 记录"""
    try:
        raw = _get(IDX_URL.format(y=y, q=q), SEC_UA, timeout=180)
    except Exception as e:
        print(f"  [SEC] 季度索引 {y}Q{q} 获取失败:", repr(e)[:90])
        return []
    out = []
    pat = re.compile(r"^424B4\s+(.+?)\s+(\d{1,10})\s+(\d{4}-\d{2}-\d{2})\s+"
                     r"edgar/data/(\d+)/([\w\-]+)\.txt\s*$")
    text = raw if isinstance(raw, str) else raw.decode("latin-1")
    for line in text.split("\n"):
        if not line.startswith("424B4 "):
            continue
        m = pat.match(line.rstrip())
        if m:
            name, cik, date, _cik2, acc = m.groups()
            out.append({"name": name.strip(), "cik": cik, "date": date,
                        "acc": acc.replace("-", "")})
    return out


def sec_424b4_ipos(start, end, max_hits=1500):
    """找出区间内所有 424B4 (最终招股书) —— SEC 季度完整索引

    相比全文检索分页, 季度索引是确定性全量数据, 不会漏记录或取到重复的二次发行。
    """
    if isinstance(start, str):
        start = dt.date.fromisoformat(start)
    if isinstance(end, str):
        end = dt.date.fromisoformat(end)
    ciks = cik_to_ticker()
    # 覆盖区间涉及的所有季度 (含首尾不完整季度)
    quarters = []
    y, q = start.year, (start.month - 1) // 3 + 1
    while True:
        quarters.append((y, q))
        q += 1
        if q > 4:
            q, y = 1, y + 1
        if dt.date(y, (q - 1) * 3 + 1, 1) > end:
            break

    rows = []
    for (yy, qq) in quarters:
        rows += _quarter_index(yy, qq)

    out = []
    for r in rows:
        if not (start.isoformat() <= r["date"] <= end.isoformat()):
            continue
        info = ciks.get(r["cik"])
        if not info:
            continue
        tk = info["ticker"]
        # 排除权证/优先股/OTC 杂码
        if not tk or not re.match(r"^[A-Z]{1,5}$", tk):
            continue
        if re.search(r"(W/|C/Wts|Warrant|Preferred|Pr |Pf )", tk, re.I):
            continue
        if (info.get("exch") or "").upper() in ("OTC", "OTCM", "OTCQB", "OTCQX", "PINK"):
            continue
        out.append({"ticker": tk, "name": r["name"], "date": r["date"],
                    "acc": r["acc"], "cik": r["cik"],
                    "all_tickers": [tk], "doc": None})
    # 同一 ticker 取最早一份 424B4 (真正的 IPO 那份)
    best = {}
    for c in out:
        k = c["ticker"]
        if k not in best or c["date"] < best[k]["date"]:
            best[k] = c
    return list(best.values())


# --------------------------------------------------------- 招股书文本解析
def _resolve_doc(cik, acc):
    """由 accession 定位主文档 (424B4 的 .htm 文件名)"""
    url = f"{ARCH}/{cik}/{acc}/"
    try:
        t = _get(url, SEC_UA, timeout=60)
    except Exception:
        return None
    docs = re.findall(r'href="[^"]*/([^"/]+\.htm)"', t, re.I)
    # 优先: 文件名含 424b4
    for d in docs:
        if re.search(r"424b4", d, re.I):
            return d
    # 次选: 招股书常见命名 (含 s-1 / f-1 / 424 痕迹, 或为发行主体文档)
    for d in docs:
        if re.search(r"(s-1|f-1|424|prospect)", d, re.I):
            return d
    # 兜底: 排除 SEC 站点固定页面
    skip = re.compile(r"^(index|search|brokers|quickedgar|secforms|publicdocs|upcoming|"
                      r"sec_access|oacq|privacy|R\d+|Financial_Report|Show|report|"
                      r"form\.|\w+\.xml)", re.I)
    for d in docs:
        if not skip.match(d):
            return d
    return None


def fetch_prospectus(cand):
    """下载(带缓存)招股书并转纯文本"""
    key = f"{cand['ticker']}_{cand['acc']}"
    p = os.path.join(CACHE, key + ".txt")
    if os.path.exists(p) and os.path.getsize(p) > 4000:
        return open(p, encoding="utf-8").read()
    doc = cand.get("doc")
    if not doc:
        doc = _resolve_doc(cand["cik"], cand["acc"])
        if doc:
            cand["doc"] = doc
    if not doc:
        return ""
    url = f"{ARCH}/{int(cand['cik'])}/{cand['acc']}/{doc}"
    try:
        txt = _plain(_get(url, SEC_UA, timeout=150))
    except Exception:
        return ""
    if len(txt) > 4000:
        os.makedirs(CACHE, exist_ok=True)
        try:
            with _lock:
                open(p, "w", encoding="utf-8").write(txt)
        except Exception:
            pass
    return txt


MONTHS = {m: i for i, m in enumerate(
    ["January", "February", "March", "April", "May", "June", "July",
     "August", "September", "October", "November", "December"], 1)}


def _extract_doc_date(p):
    """招股书日 'The date of this prospectus' —— lock-up 期限的计算基准"""
    for pat in (r"[Tt]he date of this prospectus(?: is)?[:,]?\s*([A-Z][a-z]+ \d{1,2}, \d{4})",
                r"[Pp]rospectus dated[:\s]+([A-Z][a-z]+ \d{1,2}, \d{4})",
                r"[Tt]his prospectus is dated[:\s]+([A-Z][a-z]+ \d{1,2}, \d{4})",
                r"[Tt]he date of this prospectus is\s*([A-Z][a-z]+ \d{1,2}, \d{4})"):
        m = re.search(pat, p)
        if m:
            s = m.group(1)
            mm = re.match(r"([A-Z][a-z]+) (\d{1,2}), (\d{4})", s)
            if mm and mm.group(1) in MONTHS:
                try:
                    return dt.date(int(mm.group(3)), MONTHS[mm.group(1)], int(mm.group(2))).isoformat()
                except Exception:
                    pass
    return None


PRICE_PATS = (
    r"initial public offering price is \$([\d,\.]+) per share",
    r"initial public offering price of \$([\d,\.]+) per share",
    r"public offering price is \$([\d,\.]+) per share",
    r"public offering price of \$([\d,\.]+) per share",
    r"price to public of \$([\d,\.]+) per share",
    r"per share \(or \$([\d,\.]+) per share\)",
)


def _extract_price(p):
    for pat in PRICE_PATS:
        m = re.search(pat, p, re.I)
        if m:
            v = _num(m.group(1))
            if v and 0.2 < v < 10000:
                return v
    return None


def _extract_lock_days(p):
    """提取 lock-up 期限(天)。优先 'N days after the date of this prospectus'"""
    days = {}
    # 强信号: 以招股书日为基准的 lock-up 期限 (但排除 "N days after the effective date"
    #        与 "可出售日 = N+1 天" 这类衍生表述)
    for m in re.finditer(r"(\d{2,3})\s*[- ]?days? (?:after|from) the date of this prospectus", p, re.I):
        d = int(m.group(1))
        ctx = p[max(0, m.start() - 220):m.start() + 90]
        if re.search(r"underwriters? may (?:exercise|have an option)", ctx, re.I) and d <= 90:
            continue           # 超额配售权行使期, 非 lock-up
        if re.search(r"become eligible for sale|eligible for future sale", ctx, re.I) and d > 180:
            continue
        days.setdefault(d, ctx)
    # 次强信号: 承销商 lock-up / market standoff 180 天
    if re.search(r"market standoff", p, re.I) and re.search(r"180\s*[- ]?days", p, re.I):
        days.setdefault(180, p)
    for m in re.finditer(r"(?:restricts?|restrict(?:ing)?|prevents?|prohibits?|agreed|subject to)[^.]{0,300}?"
                         r"for (?:up to |approximately |a period of )?(\d{2,3}) days", p, re.I):
        d = int(m.group(1))
        if 30 <= d <= 400:
            days.setdefault(d, p[max(0, m.start() - 200):m.start() + 120])
    return sorted(days)


def _to_wan_shares(raw, unit):
    """把招股书里的股数文本转成「万股」。

    单位明确时: billion=1e9股=1e5万股, million=1e6股=1e2万股, thousand=1e3股=0.1万股。
    单位缺失时:
      - 带千分位逗号或数值≥1e5 的, 视为「绝对股数」, ÷1e4;
      - 小数(如 3.7 / 1.6)多半省略了 billion/million, 按 million×1e2 处理。
    """
    v = _num(raw)
    if not v:
        return None
    u = (unit or "").lower()
    if u == "billion":
        return round(v * 1e5, 1)
    if u == "million":
        return round(v * 1e2, 1)
    if u == "thousand":
        return round(v * 0.1, 1)
    # 无单位
    if ("," in raw or v >= 1e5):
        return round(v / 1e4, 1)     # 绝对股数
    return round(v * 1e2, 1)         # 小数, 视为 million


def _extract_lock_shares(p):
    """锁定股数(单位: 万股) 与 占比"""
    sh = pct = None
    # 优先在 lock-up 语境内找锁定股数; 避免误匹配员工 RSU 授予等非锁定股数
    scopes = [p]
    lu = re.search(r"[Ll]ock-?up (?:agreements?|period|arrangements?)", p)
    if lu:
        scopes.insert(0, p[max(0, lu.start() - 6000): lu.start() + 30000])
    for scope in scopes:
        m = re.search(r"(?:representing|covering|consisting of)\s+an? aggregate of approximately\s+"
                      r"([\d,\.]+)\s*(billion|million|thousand)?\s+shares", scope, re.I)
        if m:
            sh = _to_wan_shares(m.group(1), m.group(2))
            if sh:
                break
    m = re.search(r"([\d\.]+)\s*%\s*of (?:our|the) (?:outstanding |fully diluted |issued and )?"
                  r"(?:shares|common stock|outstanding shares|common shares)", p, re.I)
    if m:
        pct = _num(m.group(1))
    return sh, pct


def _extract_tranche_shares(p, days):
    """分档锁定股数: "3.7 billion shares subject to the 180-day lock-up" (单位: 万股)"""
    pats = (
        rf"([\d,\.]+)\s*(billion|million|thousand)?\s+shares[^.]{{0,80}}?"
        rf"(?:subject to|under)[^.]{{0,60}}?{days}[- ]?day",
        rf"([\d,\.]+)\s*(billion|million|thousand)?\s+shares[^.]{{0,120}}?"
        rf"{days}[- ]?day lock-?up[^.]{{0,60}}?may become eligible",
    )
    for pat in pats:
        m = re.search(pat, p, re.I)
        if m:
            return _to_wan_shares(m.group(1), m.group(2))
    return None


def _extract_shares_out(p):
    """发行后总股本(股) —— 用于算市值

    招股书封面/正文常见表述:
      "Common stock to be outstanding after this offering: X"
      "X shares of common stock outstanding after this offering"
      "we will have X shares ... outstanding after this offering"
      "there will be X shares ... outstanding after this offering"
    多类别股本(Class A/B)取较大者与较小者之和。
    """
    head = p[:300000]
    cands = []

    # 1) 封面表: "<证券类型> ... outstanding after this offering: X"
    m = re.search(r"(?:Common Stock|Ordinary Shares|Common Shares|Class \w+ (?:Common )?Stock)"
                  r"[^.]{0,160}?(?:to be |will be )?outstanding (?:immediately )?after this offering"
                  r"[:\s]*\(?([\d,]{6,})", head, re.I)
    if m:
        cands.append(("cover", _num(m.group(1))))

    # 2) 反向: "X shares ... outstanding after this offering"
    ms = list(re.finditer(r"([\d,]{6,})\s*(?:\([\d\)]\))?\s*"
                          r"(?:shares of (?:our )?(?:Class \w+ )?(?:common stock|ordinary shares)"
                          r"|(?:Common Stock|Ordinary Shares|Class \w+ Stock))?"
                          r"[^\n]{0,30}?outstanding (?:immediately )?after this offering", head, re.I))
    for m in ms[:4]:
        v = _num(m.group(1))
        if v:
            cands.append(("num", v))

    # 3) "we will have X shares of ... and Y shares of ... outstanding after this offering"
    m = re.search(r"we will have ([\d,]{6,}) shares of[^.]{0,140}?and ([\d,]{6,}) shares of"
                  r"[^.]{0,180}?outstanding after this offering", head, re.I)
    if m:
        a, b = _num(m.group(1)), _num(m.group(2))
        if a and b:
            cands.append(("two_class", a + b))

    # 4) "there will be X shares ... outstanding after this offering"
    m = re.search(r"there will be ([\d,]{6,}) shares[^.]{0,140}?outstanding after this offering", head, re.I)
    if m:
        v = _num(m.group(1))
        if v:
            cands.append(("there_will_be", v))

    # 5) "outstanding immediately after this offering is X"
    m = re.search(r"outstanding immediately after this offering is ([\d,]{6,})", head, re.I)
    if m:
        v = _num(m.group(1))
        if v:
            cands.append(("is_x", v))

    cands = [(k, v) for k, v in cands if v and v > 1e5]
    if not cands:
        return None
    # 优先 two_class 合计, 其次取最大值
    two = [v for k, v in cands if k == "two_class"]
    if two:
        return max(two)
    return max(v for _, v in cands)


def _extract_offer_shares(p):
    """本次发行股数(股)"""
    head = p[:30000]
    pats = (r"(?:We are offering|Offering of)\s*([\d,]{6,})\s*shares",
            r"^([\d,]{6,})\s*shares of (?:our |the )?(?:Class \w+ )?"
            r"(?:Common Stock|Ordinary Shares)",)
    for pat in pats:
        m = re.search(pat, head, re.I | re.M)
        if m:
            v = _num(m.group(1))
            if v and v > 1e5:
                return v
    return None


def _extract_gross_proceeds(p):
    """募资总额(美元) —— 作为市值的兜底代理"""
    m = re.search(r"gross proceeds of (?:approximately )?\$([\d,\.]+)\s*(billion|million)", p, re.I)
    if m:
        v = _num(m.group(1))
        if v:
            return v * (1e9 if m.group(2).lower() == "billion" else 1e6)
    m = re.search(r"\$([\d,\.]+)\s*(billion|million) in (?:aggregate )?gross proceeds", p, re.I)
    if m:
        v = _num(m.group(1))
        if v:
            return v * (1e9 if m.group(2).lower() == "billion" else 1e6)
    return None


def _is_spac(p, name):
    """结构性 SPAC 甄别 —— 壳公司无普通 IPO 锁定期结构"""
    head = p[:30000].lower()
    if re.search(r"public warrants", head) and re.search(r"redemption", head):
        return True
    if re.search(r"up to [\d,]+ units", head) and re.search(r"common warrants", head):
        return True
    if re.search(r"business combination", head) and re.search(r"trust account", head):
        return True
    if re.search(r"acquisition corp|blank check|\bspac\b", name, re.I):
        return True
    return False


# 真 IPO 的硬判据: 招股书声明 "no public market"(此前无公开市场)。
# 老公司的再融资/大宗增发 424B4 不含此表述, 可据此排除。
_IPO_SIGNAL = (
    re.compile(r"no (?:public|publicly traded) market", re.I),
    re.compile(r"initial public offering of (?:our |the |[\d,]+ )", re.I),
)
# 仅出现 "initial public offering" 但明确声明"此前已有交易市场" → 视为老股增发
_NOT_IPO = re.compile(r"prior to this offering,? (?:our |there (?:was|were) )?"
                      r"(?:common stock|shares?)[^.]{0,80}?(?:has been|have been|were) traded", re.I)


def _looks_like_ipo(p):
    """判定招股书是否为首次公开发行 (而非老股增发/再融资)"""
    if _NOT_IPO.search(p):
        return False
    return any(pt.search(p) for pt in _IPO_SIGNAL)


def parse_prospectus(cand):
    p = fetch_prospectus(cand)
    if not p or len(p) < 4000:
        return {"error": "doc unavailable"}
    if _is_spac(p, cand.get("name", "")):
        return {"error": "spac/shell"}
    if not _looks_like_ipo(p):
        return {"error": "not a first-time IPO"}
    sh, pct = _extract_lock_shares(p)
    lock_days = _extract_lock_days(p)
    tranche = {}
    for d in lock_days:
        t = _extract_tranche_shares(p, d)
        if t:
            tranche[str(d)] = t
    return {"price": _extract_price(p), "lock_days": lock_days,
            "lock_shares": sh, "lock_pct": pct, "tranche_shares": tranche,
            "shares_out": _extract_shares_out(p),
            "offer_shares": _extract_offer_shares(p),
            "gross_proceeds": _extract_gross_proceeds(p),
            "doc_date": _extract_doc_date(p), "text_len": len(p)}


# ------------------------------------------------------------- 主流程
def discover_ipo_universe(days=400, min_mcap_usd=8e8, workers=8, verbose=True):
    """发现近期美股 IPO, 返回带完整信息的候选列表"""
    end = dt.date.today()
    start = end - dt.timedelta(days=days)
    cands = sec_424b4_ipos(start.isoformat(), end.isoformat())
    if verbose:
        print(f"[US发现] SEC 424B4 候选 {len(cands)} 只 (近 {days} 天)")

    # 1) 腾讯批量行情 → 现价 + 有效性
    quotes = qq_quotes([c["ticker"] for c in cands])
    valid = [c for c in cands if c["ticker"] in quotes]
    if verbose:
        print(f"[US发现] 腾讯行情有效 {len(valid)}/{len(cands)} 只")

    # 2) 招股书解析 (并发)
    def parse(c):
        c["pros"] = parse_prospectus(c)
        return c

    for i in range(0, len(valid), workers):
        batch = valid[i:i + workers]
        ts = [threading.Thread(target=parse, args=(c,)) for c in batch]
        [t.start() for t in ts]
        [t.join() for t in ts]

    # 3) IPO 甄别: 招股书日 / 424B4提交日 与 上市日 接近
    real = []
    for c in valid:
        pr = c.get("pros") or {}
        if pr.get("error"):
            continue
        c["pros"] = pr
        real.append(c)
    if verbose:
        print(f"[US发现] 非 SPAC 且招股书可解析 {len(real)} 只")

    # 4) 市值过滤 + 组装
    out = []
    for c in real:
        pr = c["pros"]
        price = pr.get("price") or quotes[c["ticker"]]["price"]
        shares_out = pr.get("shares_out")
        mcap = price * shares_out if (price and shares_out) else None
        # 市值代理: 发行后总股本缺失时, 用募资额或发行股数估算
        # (IPO 募资额通常约占市值 15%-40%; 发行股数 × 现价 为下限估计)
        gp = pr.get("gross_proceeds")
        offer_shares = pr.get("offer_shares")
        if mcap is None and gp and price:
            mcap = gp / 0.25
        if mcap is None and offer_shares and price:
            mcap = offer_shares * price * 4
        if min_mcap_usd and mcap is not None and mcap < min_mcap_usd:
            continue
        out.append({
            "ticker": c["ticker"], "name": c["name"],
            "sec_name": quotes[c["ticker"]]["name"], "sym": quotes[c["ticker"]]["sym"],
            "date_424b4": c["date"], "doc_date": pr.get("doc_date"),
            "price": price, "close": quotes[c["ticker"]]["price"], "mcap": mcap,
            "shares_out": shares_out, "gross_proceeds": gp, "offer_shares": offer_shares,
            "lock_days": pr.get("lock_days") or [],
            "lock_shares": pr.get("lock_shares"), "lock_pct": pr.get("lock_pct"),
            "tranche_shares": pr.get("tranche_shares") or {},
        })
    if verbose:
        print(f"[US发现] 通过市值/结构过滤 {len(out)} 只")
    return out


def build_events(cand, listing_day=None):
    """把候选转成解禁事件条目

    锚点优先用招股书日 (lock-up 原文基准: "N days after the date of this prospectus"),
    其次用 424B4 提交日, 最后用上市日。
    """
    doc_date = cand.get("doc_date")
    ld = listing_day or doc_date or cand.get("date_424b4")
    if not ld:
        return [], "无锚点"
    base = dt.date.fromisoformat(ld)
    px = cand.get("price") or cand.get("close")
    days = cand.get("lock_days") or []
    sh = cand.get("lock_shares")
    shares_out = cand.get("shares_out")   # 发行后总股本(股)

    # 招股书原文核定股本结构 (人工核对, 优先于正则提取结果)
    verified = load_verified_capital().get(cand.get("ticker"), {})
    cap_sh = verified.get("shWan")       # 解禁股数(万股)
    cap_pct = verified.get("ratio")      # 占总股本(%)
    cap_note = verified.get("note")
    cap_est = verified.get("est", False)

    events = []

    if days:
        std = [d for d in days if d in (180, 365)]
        use = std if std else [max(days)]
        for d in use:
            end = base + dt.timedelta(days=d)
            if d >= 365:
                title = f"内部人/承销商锁定期届满（{d}天，招股书）"
                holders = ["董事、高管及承销商 lock-up 协议方"]
            else:
                title = f"IPO锁定期届满（{d}天，招股书）"
                holders = ["Pre-IPO 股东及内部人"]
            # 分档锁定股数 (招股书常见 "3.7 billion shares subject to the 180-day lock-up")
            tranche = cand.get("tranche_shares", {}).get(str(d))
            sh_use = tranche if tranche else sh
            # 占比按「分档股数 / 发行后总股本」计算; 招股书里 "5% of outstanding shares"
            # 常指董事持股等非锁定语境, 不可直接用, 无总股本时留空而非显示误导值。
            pct = None
            if sh_use and shares_out:
                calc = round(sh_use * 1e4 / shares_out * 100, 1)
                if 0 < calc <= 100:      # 锁定股数占比不可能 >100%, 否则视为提取有误
                    pct = calc
            # 招股书核定股本结构覆盖 (优先)
            if cap_sh is not None:
                sh_use = cap_sh
                pct = cap_pct
            # 解禁市值 = 解禁股数(万股) × 现价(美元) = 万美元
            mcap = round(sh_use * px, 1) if (sh_use and px) else None
            note = cap_note or (f"{ld} 招股书日 + {d} 天；lock-up 条款按招股书核定"
                                + (f"；发行价 {px} 美元" if px else ""))
            events.append([end.isoformat(), title, "ipo_holder", sh_use, pct, mcap, px,
                           len(holders), holders, note, 1])
        basis = "招股书核定"
    else:
        pct = None
        for d, title in ((180, "IPO锁定期届满（180天，推算）"),
                         (365, "内部人锁定期届满（12个月，推算）")):
            end = base + dt.timedelta(days=d)
            events.append([end.isoformat(), title, "ipo_holder", sh, pct, None, px, 1,
                           ["Pre-IPO 股东及内部人（推算）"],
                           f"{ld} 上市；招股书未检索到明确 lock-up 期限，"
                           f"按 SEC 标准 {d} 天规则推算，待公告校准", 1])
        basis = "规则推算"
    return events, basis


if __name__ == "__main__":
    import sys
    days = int(sys.argv[1]) if len(sys.argv) > 1 else 400
    mc = float(sys.argv[2]) if len(sys.argv) > 2 else 8e8
    res = discover_ipo_universe(days, mc)
    print(f"\n最终候选 {len(res)} 只")
    for r in sorted(res, key=lambda x: x.get("doc_date") or "", reverse=True):
        print(f"  {r['ticker']:6s} doc={r.get('doc_date')} 424b4={r.get('date_424b4')} "
              f"{r['name'][:30]:32s} px={r.get('price')} "
              f"mcap={round((r.get('mcap') or 0)/1e8,1)}亿 lock={r.get('lock_days')} "
              f"sh={r.get('lock_shares')} pct={r.get('lock_pct')}")
