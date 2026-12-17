# -*- coding: utf-8 -*-
"""核心标的：A股/港股整车上市公司估值 + 季度财务对比数据（系统性修复版）。

数据源：
  - A股财务报表：东方财富 F10 数据中心 RPT_F10_FINANCE_MAINFINADATA / GINCOME / GCASHFLOW
  - A股机构一致预期：同花顺 F10 worth.html（2026/2027/2028 EPS 均值/机构数）
  - 港股财务报表：东方财富港股 F10（无头 Chromium DOM 抽取，财务单位为人民币）
  - 行情/市值/PE(TTM)/PB：腾讯证券；港币兑人民币：Frankfurter API
所有财务值归一到「日历年」口径（Q1=1–3 月 … Q4=10–12 月），累计数差分还原单季。
关键修复：同比不再信任来源的 yoy 字段（单位混乱），统一由单季/同期绝对值重算；
港股补齐研发费用、经营利润、所得税与资本开支；港股行情按汇率折算人民币。
输出：data/equities_data.js，逐期增量缓存到 build/.cache_equity/。
"""
import os, re, json, time, sys, subprocess, html as H
from concurrent.futures import ThreadPoolExecutor

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, "..", "data")
CACHE = os.path.join(HERE, ".cache_equity")
OUT = os.path.join(DATA, "equities_data.js")
os.makedirs(CACHE, exist_ok=True)
os.makedirs(DATA, exist_ok=True)

UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36"
YEARS = [2026, 2027, 2028]
HIST_START = 2021
FC_YEAR = 2027
VER = "v2"

A_SHARES = [
    ("比亚迪",   "002594.SZ", "A", "乘用车"),
    ("长城汽车", "601633.SH", "A", "乘用车"),
    ("长安汽车", "000625.SZ", "A", "乘用车"),
    ("上汽集团", "600104.SH", "A", "乘用车"),
    ("广汽集团", "601238.SH", "A", "乘用车"),
    ("赛力斯",   "601127.SH", "A", "新能源"),
    ("北汽蓝谷", "600733.SH", "A", "新能源"),
    ("江淮汽车", "600418.SH", "A", "乘用车"),
    ("江铃汽车", "000550.SZ", "A", "商用车"),
    ("东风股份", "600006.SH", "A", "商用车"),
]
HK_SHARES = [
    ("吉利汽车",   "00175", "HK", "乘用车"),
    ("比亚迪股份", "01211", "HK", "新能源"),
    ("理想汽车-W", "02015", "HK", "新能源"),
    ("小鹏汽车-W", "09868", "HK", "新能源"),
    ("蔚来-SW",    "09866", "HK", "新能源"),
    ("零跑汽车",   "09863", "HK", "新能源"),
    ("长城汽车",   "02333", "HK", "乘用车"),
    ("广汽集团",   "02238", "HK", "乘用车"),
    ("北京汽车",   "01958", "HK", "乘用车"),
    ("华晨中国",   "01114", "HK", "乘用车"),
]
COMPANIES = [dict(name=n, code=c, market=m, group=g) for n, c, m, g in A_SHARES + HK_SHARES]
COMPANIES.append(dict(name="小米汽车（汽车分部）", code="XIAOMI-AUTO", market="SEG", group="新能源"))

CURATED_PATH = os.path.join(HERE, "hk_quarter_curated.json")
try:
    CURATED = json.load(open(CURATED_PATH, encoding="utf-8"))
except Exception:
    CURATED = {}



# ---------------- 工具 ----------------
def curl(url, timeout=25):
    p = subprocess.run(["curl", "-sL", "-A", UA, "-m", str(timeout), url],
                       stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    return p.stdout.decode("utf-8", "ignore")


def cached(key, fn, force=False):
    fp = os.path.join(CACHE, key)
    if os.path.exists(fp) and not force:
        return open(fp, encoding="utf-8").read()
    t = fn()
    if t and len(t) > 100:
        open(fp, "w", encoding="utf-8").write(t)
        return t
    if os.path.exists(fp):
        return open(fp, encoding="utf-8").read()
    return t


IN_CI = os.environ.get("GITHUB_ACTIONS") == "true" or ("--refresh" in sys.argv)
REFRESH_FIN = IN_CI and (time.localtime().tm_wday in (0, 3) or "--refresh" in sys.argv)


def num(v):
    if v in ("", None, "--", "-", "－"):
        return None
    if isinstance(v, (int, float)):
        return float(v)
    s = str(v).replace(",", "").replace("%", "").strip()
    neg = s.startswith("-")
    if neg:
        s = s[1:]
    mult = 1
    if s.endswith("亿"): mult = 1e8; s = s[:-1]
    elif s.endswith("万"): mult = 1e4; s = s[:-1]
    try:
        x = float(s) * mult
        return -x if neg else x
    except Exception:
        return None


def em_api(rn, code, cols="ALL", size=60):
    url = ("https://datacenter-web.eastmoney.com/api/data/v1/get?reportName=%s"
           "&columns=%s&filter=(SECUCODE%%3D%%22%s%%22)&pageNumber=1&pageSize=%d"
           "&sortColumns=REPORT_DATE&sortTypes=-1") % (rn, cols, code, size)
    for attempt in range(3):
        try:
            d = json.loads(curl(url, 30))
            r = d.get("result")
            if r and r.get("data"):
                return r["data"]
            if d.get("message") == "服务器繁忙" or d.get("code") in (9201, 9501):
                return []
        except Exception:
            pass
        time.sleep(1.5 * (attempt + 1))
    return []


# ---------------- A股：东方财富三表 ----------------
KEY_MAIN = {
    "TOTALOPERATEREVE": "revenue", "MLR": "gross", "PARENTNETPROFIT": "netprofit",
    "EPSJB": "eps", "XSMLL": "gm", "XSJLL": "nm", "TAXRATE": "tax",
}
KEY_INCOME = {
    "RESEARCH_EXPENSE": "rd", "ME_RESEARCH_EXPENSE": "rd",
    "OPERATE_PROFIT": "op", "INCOME_TAX": "tax_exp", "TOTAL_PROFIT": "pretax",
}
KEY_CASH = {"CONSTRUCT_LONG_ASSET": "capex", "NETCASH_OPERATE": "ocf"}
KEY_BAL = {
    "MONETARYFUNDS": "cash", "TRADE_FINASSET_NOTFVTPL": "fin_asset",
    "SHORT_LOAN": "st_debt", "LONG_LOAN": "lt_debt",
    "NONCURRENT_LIAB_1YEAR": "nc_1y", "BOND_PAYABLE": "bond",
    "TOTAL_ASSETS": "assets", "TOTAL_LIABILITIES": "liab",
    "TOTAL_PARENT_EQUITY": "equity",
    "ACCOUNTS_PAYABLE": "ap", "NOTE_PAYABLE": "npay",
}


def fetch_a_fin(code):
    key = "a_fin_v3_%s.json" % (code.replace(".", "_"))
    v2_fp = os.path.join(CACHE, "a_fin_v2_%s.json" % (code.replace(".", "_")))
    def build():
        by = {}
        if os.path.exists(v2_fp):
            try:
                by = json.load(open(v2_fp, encoding="utf-8"))
            except Exception:
                by = {}
        sources = []
        if not by:
            sources.append((em_api("RPT_F10_FINANCE_MAINFINADATA", code, size=40), KEY_MAIN))
            sources.append((em_api("RPT_F10_FINANCE_GINCOME", code, size=50), KEY_INCOME))
        sources.append((em_api("RPT_F10_FINANCE_GCASHFLOW", code, size=24), KEY_CASH))
        sources.append((em_api("RPT_F10_FINANCE_GBALANCE", code, size=12), KEY_BAL))
        for src, keys in sources:
            for r in src:
                d = (r.get("REPORT_DATE") or "")[:10]
                if not d:
                    continue
                rec = by.setdefault(d, {})
                if not rec.get("name"):
                    rec["name"] = r.get("SECURITY_NAME_ABBR", "")
                for k, f in keys.items():
                    v = num(r.get(k))
                    if v is None:
                        continue
                    if f in ("revenue", "gross", "netprofit", "rd", "op", "capex", "ocf",
                             "tax_exp", "pretax", "cash", "fin_asset", "st_debt", "lt_debt",
                             "nc_1y", "bond", "assets", "liab", "equity", "ap", "npay"):
                        v = v / 1e8
                    rec[f] = round(v, 4)
        return json.dumps(by, ensure_ascii=False)
    return json.loads(cached(key, build, force=REFRESH_FIN))


# ---------------- A股：同花顺一致预期 ----------------
def fetch_consensus(code6):
    key = "ths_" + code6 + ".json"
    def build():
        h = cached("ths_" + code6 + ".html",
                   lambda: subprocess.run(["curl", "-sL", "-m", "20", "-A", UA,
                           "https://basic.10jqka.com.cn/%s/worth.html" % code6],
                           stdout=subprocess.PIPE, stderr=subprocess.PIPE).stdout.decode("gb18030", "ignore"),
                   force=IN_CI)
        out = {}
        m = re.search(r"汇总--预测年报每股收益.*?<tbody>(.*?)</tbody>", h, re.S)
        if m:
            for y, n, lo, avg, hi in re.findall(
                r"<th>(20\d\d)</th>\s*<td[^>]*>(\d+)</td>\s*<td[^>]*>([\d.-]+)</td>\s*"
                r"<td[^>]*>([\d.-]+)</td>\s*<td[^>]*>([\d.-]+)</td>", m.group(1)):
                out[y] = {"n": int(n), "eps": num(avg), "eps_lo": num(lo), "eps_hi": num(hi)}
        m2 = re.search(r"汇总--预测年报净利润.*?<tbody>(.*?)</tbody>", h, re.S)
        if m2:
            for y, n, lo, avg, hi in re.findall(
                r"<th>(20\d\d)</th>\s*<td[^>]*>(\d+)</td>\s*<td[^>]*>([\d.-]+)</td>\s*"
                r"<td[^>]*>([\d.-]+)</td>\s*<td[^>]*>([\d.-]+)</td>", m2.group(1)):
                out.setdefault(y, {})["np"] = num(avg)
                out[y]["np_n"] = int(n)
        return json.dumps(out, ensure_ascii=False)
    return json.loads(cached(key, build, force=IN_CI))


# ---------------- 行情 + 汇率 ----------------
def fetch_fx_hkd_cny():
    def build():
        return curl("https://api.frankfurter.app/latest?from=HKD&to=CNY", 15)
    try:
        d = json.loads(cached("fx_hkd_cny.json", build, force=IN_CI))
        return float(d["rates"]["CNY"])
    except Exception:
        return 0.91


def fetch_quotes(fx):
    def tk(c):
        if c["market"] == "A":
            return ("sh" if c["code"].startswith("6") else "sz") + c["code"].split(".")[0]
        return "hk" + c["code"]
    q = ",".join(tk(c) for c in COMPANIES if c["market"] in ("A", "HK"))
    txt = cached("quotes.txt", lambda: curl("https://qt.gtimg.cn/q=" + q, 30), force=IN_CI)
    out = {}
    for c in COMPANIES:
        if c["market"] not in ("A", "HK"):
            continue
        k = tk(c)
        m = re.search(r'v_%s="([^"]*)"' % re.escape(k), txt)
        if not m:
            continue
        f = m.group(1).split("~")
        try:
            px = num(f[3]); chg = num(f[32]); pe = num(f[39])
            if c["market"] == "A":
                pb = num(f[46]); mcap = num(f[45]); px_cny = px; mcap_cny = mcap
            else:
                pb = num(f[58]); mcap = num(f[45])
                px_cny = px * fx if px else None
                mcap_cny = mcap * fx if mcap else None
            out[c["code"]] = {"px": px, "px_cny": px_cny, "chg": chg, "pe": pe,
                              "pb": pb, "mcap": mcap_cny,
                              "mcap_hkd": mcap if c["market"] == "HK" else None}
        except Exception:
            continue
    return out


# ---------------- Yahoo Finance 一致预期 + 资产负债/现金流 ----------------
def _to_yf_sym(code, market):
    if market == "SEG" and code == "XIAOMI-AUTO":
        return "1810.HK"
    if market == "HK":
        return "%04d.HK" % int(code)
    if code.endswith(".SH"):
        return code.replace(".SH", ".SS")
    return code


def fetch_yf_all(companies):
    """通过 Yahoo Finance v10 quoteSummary 获取机构一致预期（含港股）、目标价、ROE、EV/EBITDA、现金/负债/OCF/FCF。"""
    import tempfile
    fp = os.path.join(CACHE, "yf_auto_v1.json")
    if os.path.exists(fp) and not IN_CI and (time.time() - os.path.getmtime(fp)) < 6 * 3600:
        try:
            d = json.load(open(fp, encoding="utf-8"))
            if len(d) >= 15:
                return d
        except Exception:
            pass
    ck = tempfile.mktemp(suffix=".cookie")
    out = {}
    try:
        subprocess.run(["curl", "-sL", "-c", ck, "-A", UA, "-m", "12", "https://fc.yahoo.com"],
                       stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        crumb = subprocess.run(["curl", "-sL", "-b", ck, "-A", UA, "-m", "12",
                                "https://query2.finance.yahoo.com/v1/test/getcrumb"],
                               stdout=subprocess.PIPE, stderr=subprocess.PIPE).stdout.decode("utf-8", "ignore").strip()
        if not crumb:
            raise RuntimeError("empty crumb")

        def raw(obj, k):
            v = (obj or {}).get(k)
            return v.get("raw") if isinstance(v, dict) else v

        for c in companies:
            sym = _to_yf_sym(c["code"], c["market"])
            u = ("https://query2.finance.yahoo.com/v10/finance/quoteSummary/%s"
                 "?modules=financialData,defaultKeyStatistics,earningsTrend&crumb=%s") % (sym, crumb)
            txt = subprocess.run(["curl", "-sL", "-b", ck, "-A", UA, "-m", "15", u],
                                 stdout=subprocess.PIPE, stderr=subprocess.PIPE).stdout.decode("utf-8", "ignore")
            try:
                res = json.loads(txt)["quoteSummary"]["result"][0]
            except Exception:
                continue
            fd = res.get("financialData") or {}
            ks = res.get("defaultKeyStatistics") or {}
            et = (res.get("earningsTrend") or {}).get("trend") or []
            yrs = {}
            for t in et:
                p = t.get("period")
                if p not in ("0y", "+1y"):
                    continue
                ed = t.get("endDate") or ""
                yr = ed[:4] if len(ed) >= 4 else ("2026" if p == "0y" else "2027")
                ee = t.get("earningsEstimate") or {}
                re_ = t.get("revenueEstimate") or {}
                eps_avg = raw(ee, "avg")
                eps_n = raw(ee, "numberOfAnalysts")
                rev_avg = raw(re_, "avg")
                yrs[yr] = {
                    "eps": round(eps_avg, 4) if eps_avg is not None else None,
                    "n": int(eps_n) if eps_n is not None else 0,
                    "rev": round(rev_avg / 1e8, 2) if rev_avg is not None else None,
                }
            cash = raw(fd, "totalCash")
            debt = raw(fd, "totalDebt")
            ocf = raw(fd, "operatingCashflow")
            fcf = raw(fd, "freeCashflow")
            roe = raw(fd, "returnOnEquity")
            out[c["code"]] = {
                "yf": sym,
                "fin_ccy": fd.get("financialCurrency") or "CNY",
                "px": raw(fd, "currentPrice"),
                "target_px": round(raw(fd, "targetMeanPrice"), 2) if raw(fd, "targetMeanPrice") else None,
                "target_hi": round(raw(fd, "targetHighPrice"), 2) if raw(fd, "targetHighPrice") else None,
                "target_lo": round(raw(fd, "targetLowPrice"), 2) if raw(fd, "targetLowPrice") else None,
                "rec_n": int(raw(fd, "numberOfAnalystOpinions") or 0),
                "rec_key": fd.get("recommendationKey") or "",
                "rec_mean": round(raw(fd, "recommendationMean"), 2) if raw(fd, "recommendationMean") else None,
                "roe": round(roe * 100, 2) if roe is not None else None,
                "ev_ebitda": round(raw(ks, "enterpriseToEbitda"), 2) if raw(ks, "enterpriseToEbitda") is not None else None,
                "cash": round(cash / 1e8, 2) if cash is not None else None,
                "debt": round(debt / 1e8, 2) if debt is not None else None,
                "ocf": round(ocf / 1e8, 2) if ocf is not None else None,
                "fcf": round(fcf / 1e8, 2) if fcf is not None else None,
                "yrs": yrs,
            }
        if out:
            open(fp, "w", encoding="utf-8").write(json.dumps(out, ensure_ascii=False))
    except Exception as e:
        print("  ! Yahoo Finance 拉取异常: %s" % e, file=sys.stderr)
        if os.path.exists(fp):
            try:
                out = json.load(open(fp, encoding="utf-8"))
            except Exception:
                pass
    finally:
        if os.path.exists(ck):
            try:
                os.remove(ck)
            except Exception:
                pass
    return out


# ---------------- 港股：东方财富 F10 DOM ----------------
def _browser():
    for b in ("chromium", "chromium-browser", "google-chrome", "google-chrome-stable"):
        import shutil
        if shutil.which(b): return b
    return "chromium"


def _dom(code):
    url = ("https://emweb.securities.eastmoney.com/PC_HKF10/pages/home/index.html"
           "?code=%s&type=web&color=w#/NewFinancialAnalysis" % code)
    for attempt in range(2):
        try:
            p = subprocess.run([_browser(), "--headless=new", "--disable-gpu", "--no-sandbox",
                                "--virtual-time-budget=9000", "--dump-dom", url],
                               stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=60)
            h = p.stdout.decode("utf-8", "ignore")
            if "截止日期" in h and "利润表" in h:
                return h
        except Exception as e:
            print("  ! %s DOM 第%d次失败 %s" % (code, attempt+1, e), file=sys.stderr)
    return ""


def _flat(html_text):
    h = re.sub(r"(?is)<(script|style).*?</\1>", " ", html_text)
    return H.unescape(re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", h)))


def _dates_after(txt, anchor, count=8):
    i = txt.find(anchor)
    if i < 0:
        return []
    ds = re.findall(r"\b(\d\d)-(\d\d)-(\d\d)\b", txt[i:i+400])
    return ["20%s-%s-%s" % d for d in ds[:count]]


def _row_vals(txt, start_pat, end_pat, n):
    m = re.search(start_pat + r"(.*?)" + end_pat, txt)
    if not m:
        return []
    out = []
    for v in re.findall(r"-?[\d,.]+(?:亿|万)?|--", m.group(1)):
        if v == "--":
            out.append(None)
        else:
            x = num(v)
            out.append(x / 1e8 if x is not None and ("亿" in v or "万" in v) else x)
    return out[:n]


def fetch_hk_fin(code):
    key = "hk_fin_%s_%s.json" % (VER, code)
    def build():
        h = cached("hk_dom_" + code + ".html", lambda: _dom(code))
        if not h:
            return "{}"
        t = _flat(h)
        if "截止日期" not in t:
            return "{}"
        cols = _dates_after(t, "截止日期", 8)
        if not cols:
            return "{}"
        n = len(cols)
        out = {}
        def put(field, vals):
            for j, v in enumerate(vals[:n]):
                if v is not None:
                    out.setdefault(cols[j], {})[field] = round(v, 4)
        put("revenue", _row_vals(t, r"营业总收入\(元\) ", r"营业总收入同比增长", n))
        put("gross",   _row_vals(t, r"毛利润\(元\) ", r"毛利润同比增长", n))
        put("netprofit", _row_vals(t, r"归母净利润\(元\) ", r"归母净利润同比增长", n))
        put("gm", _row_vals(t, r"毛利率\(%\) ", r"净利率\(%\)", n))
        put("nm", _row_vals(t, r"净利率\(%\) ", r"年化投资回报率", n))
        put("tax", _row_vals(t, r"所得税/利润总额\(%\) ", r"经营现金流/营业收入", n))
        put("rd", _row_vals(t, r"利润表 显示空行.*?研发费用 ", r"以股份为基础的付款", n))
        put("op", _row_vals(t, r"利润表 显示空行.*?经营溢利 ", r"财务收入净额", n))
        put("pretax", _row_vals(t, r"利润表 显示空行.*?税前利润 ", r"所得税费用", n))
        put("tax_exp", _row_vals(t, r"利润表 显示空行.*?所得税费用 ", r"持续经营业务税后利润", n))
        # 部分港股（如东风集团）主要指标表为空，改从利润表直接取绝对值
        if not any("revenue" in v for v in out.values()):
            inc_cols = _dates_after(t, "利润表 显示空行", 8)
            if inc_cols:
                ni = len(inc_cols)
                out = {}
                def puti(field, vals):
                    for j, v in enumerate(vals[:ni]):
                        if v is not None:
                            out.setdefault(inc_cols[j], {})[field] = round(v, 4)
                puti("revenue", _row_vals(t, r"利润表 显示空行.*?营运收入合计 ", r"销售成本", ni))
                puti("gross", _row_vals(t, r"利润表 显示空行.*?毛利 ", r"其他收益", ni))
                puti("netprofit", _row_vals(t, r"利润表 显示空行.*?除税后溢利:母公司擁有人 ", r"每股指标", ni))
                puti("rd", _row_vals(t, r"利润表 显示空行.*?研发费用 ", r"以股份为基础的付款", ni))
                puti("op", _row_vals(t, r"利润表 显示空行.*?经营溢利 ", r"财务收入净额", ni))
                puti("pretax", _row_vals(t, r"利润表 显示空行.*?税前利润 ", r"所得税费用", ni))
                puti("tax_exp", _row_vals(t, r"利润表 显示空行.*?所得税费用 ", r"持续经营业务税后利润", ni))
        cf_cols = _dates_after(t, "现金流量表 显示空行", 8)
        if cf_cols:
            a = _row_vals(t, r"现金流量表 显示空行.*?购入物业、厂房及设备 ", r"购建无形资产及其他资产", len(cf_cols))
            b = _row_vals(t, r"现金流量表 显示空行.*?购建无形资产及其他资产 ", r"出售╱部分出售合营公司", len(cf_cols))
            for j, d in enumerate(cf_cols):
                x, y = (a[j] if j < len(a) else None), (b[j] if j < len(b) else None)
                if x is not None or y is not None:
                    out.setdefault(d, {})["capex"] = round(abs(x or 0) + abs(y or 0), 4)
        return json.dumps(out, ensure_ascii=False)
    return json.loads(cached(key, build, force=REFRESH_FIN))


# ---------------- 差分转单季 + 对齐日历年 ----------------
ABS_KEYS = ("revenue", "gross", "netprofit", "rd", "op", "capex", "ocf", "tax_exp", "pretax")


def to_quarters(cum, years):
    dates = sorted(d for d in cum if len(d) == 10 and d[5:7] in ("03", "06", "09", "12"))
    qy = {}
    for date in dates:
        y, m = int(date[:4]), int(date[5:7])
        q = (m - 1) // 3 + 1
        key = "%dQ%d" % (y, q)
        cur = {k: v for k, v in cum[date].items() if k != "name"}
        prev = None
        if q > 1:
            pm = 3 * (q - 1)
            pd = "%d-%02d-%02d" % (y, pm, 31 if pm in (3, 12) else 30)
            if pd in cum:
                prev = cum[pd]
            if prev is None:
                for f in ABS_KEYS:
                    cur[f] = None
        if prev:
            for f in ABS_KEYS:
                if f in cur and f in prev:
                    cur[f] = round(cur[f] - prev[f], 4)
                elif f in cur:
                    cur[f] = None
        qy[key] = cur
    for key, r in qy.items():
        if r.get("revenue"):
            if r.get("gross") is not None:
                r["gm"] = round(r["gross"] / r["revenue"] * 100, 2)
            if r.get("netprofit") is not None:
                r["nm"] = round(r["netprofit"] / r["revenue"] * 100, 2)
        if r.get("pretax") and r.get("tax_exp") is not None:
            r["tax"] = round(r["tax_exp"] / r["pretax"] * 100, 2)
        r.setdefault("gm", None); r.setdefault("nm", None); r.setdefault("tax", None)
    for key, cur in qy.items():
        y, q = int(key[:4]), int(key[-1])
        ly = qy.get("%dQ%d" % (y - 1, q))
        for f, out in (("revenue", "rev_yoy"), ("netprofit", "np_yoy"), ("op", "op_yoy"),
                       ("gross", "gp_yoy"), ("rd", "rd_yoy")):
            if cur.get(f) is not None and ly and ly.get(f) not in (None, 0):
                cur[out] = round((cur[f] / ly[f] - 1) * 100, 2)
            else:
                cur[out] = None
    return qy


# ---------------- 港股季度补充（公告口径） ----------------
def merge_curated(qrows, code, cum=None):
    """用 hk_quarter_curated.json 补齐港股季度（半年度用 hy=1 标记）。

    规则：先清空该公司原有季度绝对值（港股 F10 只有半年报，差分会把半年值错位到单季），
    再按公告补入；Q2/Q4 缺失时用「半年报/年报 − 已披露季度」还原，毛利率由毛利÷收入重算。
    """
    cur = CURATED.get(code) or {}
    if not cur:
        return qrows
    cum = cum or {}
    idx = {r["q"]: r for r in qrows}
    FIELDS = ("rev", "gp", "np", "op", "rd", "capex")
    for r in qrows:
        for f in FIELDS + ("gm", "nm", "tax"):
            r[f] = None
        r.pop("hy", None)

    # 1) 公告口径直接写入
    for k, v in cur.items():
        if k.startswith("_"):
            continue
        if "H" in k:                       # 半年度：YH1 -> Q2，YH2 -> Q4，标记 hy=1
            y, h = k.split("H")
            qk = "%sQ%d" % (y, 2 if h == "1" else 4)
            r = idx.get(qk)
            if not r:
                continue
            r["hy"] = 1
        else:
            r = idx.get(k)
            if not r:
                continue
        for f in FIELDS:
            if v.get(f) is not None:
                r[f] = round(v[f], 2)
        if v.get("gm") is not None and r.get("gp") is None and r.get("rev"):
            r["gp"] = round(r["rev"] * v["gm"] / 100, 2)

    # 2) 用半年报/年报差额还原 Q2 / Q4（仅对按季度披露的公司，hy 行不动）
    for y in sorted({r["y"] for r in qrows}):
        h1 = cum.get("%d-06-30" % y) or {}
        fy = cum.get("%d-12-31" % y) or {}
        q1, q2, q3, q4 = (idx.get("%dQ%d" % (y, i)) for i in (1, 2, 3, 4))
        if q2 and not q2.get("hy") and h1.get("revenue") and q1 and q1.get("rev"):
            if q2.get("rev") is None:
                q2["rev"] = round(h1["revenue"] - q1["rev"], 2)
            if q2.get("gp") is None and h1.get("gross") is not None and q1.get("gp") is not None:
                q2["gp"] = round(h1["gross"] - q1["gp"], 2)
            if q2.get("np") is None and h1.get("netprofit") is not None and q1.get("np") is not None:
                q2["np"] = round(h1["netprofit"] - q1["np"], 2)
        if q4 and not q4.get("hy") and fy.get("revenue") and h1.get("revenue") and q1 and q1.get("rev") and q3 and q3.get("rev"):
            if q4.get("rev") is None:
                q4["rev"] = round(fy["revenue"] - h1["revenue"] - q3["rev"], 2)
            if q4.get("gp") is None and fy.get("gross") is not None and h1.get("gross") is not None and q3.get("gp") is not None:
                q4["gp"] = round(fy["gross"] - h1["gross"] - q3["gp"], 2)
            if q4.get("np") is None and fy.get("netprofit") is not None and h1.get("netprofit") is not None and q3.get("np") is not None:
                q4["np"] = round(fy["netprofit"] - h1["netprofit"] - q3["np"], 2)

    # 3) 毛利率 / 净利率与同比
    for r in qrows:
        if r.get("rev") and r.get("gp") is not None:
            r["gm"] = round(r["gp"] / r["rev"] * 100, 2)
        if r.get("rev") and r.get("np") is not None:
            r["nm"] = round(r["np"] / r["rev"] * 100, 2)
        y, q = r["y"], int(r["q"][-1])
        ly = idx.get("%dQ%d" % (y - 1, q))
        for f, out in (("rev", "rev_g"), ("gp", "gp_g"), ("np", "np_g"), ("rd", "rd_g")):
            if r.get(f) is not None and ly and ly.get(f) not in (None, 0):
                r[out] = round((r[f] / ly[f] - 1) * 100, 2)
    return qrows


# ---------------- 预测季度 ----------------
def fill_forecast(qrows, cons, c):
    idx = {r["q"]: r for r in qrows}
    e26 = (cons.get(c["code"], {}).get("2026") or {}).get("eps")
    e27 = (cons.get(c["code"], {}).get("2027") or {}).get("eps")
    growth = None
    if e26 and e27 and e26 > 0:
        growth = max(-0.40, min(0.60, e27 / e26 - 1))
    # 收入类按最近一个实际季度的同比外推；净利润按一致预期 EPS 增速，两者不可混用
    rev_g = None
    for q in sorted(idx):
        r0 = idx[q]
        if r0.get("f") or not q.endswith("Q3"):
            continue
        prev = idx.get("%dQ3" % (r0["y"] - 1))
        if prev and prev.get("rev") and r0.get("rev"):
            rev_g = max(-0.30, min(0.50, r0["rev"] / prev["rev"] - 1))
    def fill(q, srcq, g, est):
        r, src = idx.get(q), idx.get(srcq)
        if not r or not src:
            return
        mult = 1 + (g or 0)
        rmult = 1 + (rev_g or 0)
        for f in ("rev", "gp", "capex", "op", "rd"):
            v = src.get(f)
            r[f] = round(v * rmult, 2) if v is not None else None
        v = src.get("np")
        r["np"] = round(v * mult, 2) if v is not None else None
        for f in ("gm", "nm", "tax"):
            r[f] = src.get(f)
        r["rev_g"] = round((rev_g or 0) * 100, 2) if src.get("rev") is not None else None
        r["np_g"] = round(g * 100, 2) if g is not None and src.get("np") is not None else None
        if src.get("hy"):
            r["hy"] = 1
        r["f"] = 1
        r["est"] = 1 if est else 0
    fill("2026Q4", "2025Q4", 0, True)
    for i in range(1, 5):
        fill("2027Q%d" % i, "2026Q%d" % i, growth, growth is None)
    return qrows


# ---------------- 小米汽车分部（只取汽车业务） ----------------
XIAOMI_AUTO = {
    # 来源：小米集团季度业绩公告「智能电动汽车及AI等创新业务」分部
    "2024Q2": dict(rev=64.0, np=None), "2024Q3": dict(rev=97.0, np=None),
    "2024Q4": dict(rev=167.0, np=-7.0), "2025Q1": dict(rev=186.0, np=-5.0),
    "2025Q2": dict(rev=213.0, np=None), "2025Q3": dict(rev=290.0, np=7.0),
    "2025Q4": dict(rev=372.0, np=11.0), "2026Q1": dict(rev=199.0, np=-31.0),
    "2026Q2": dict(rev=249.0, np=-26.0), "2026Q3": dict(rev=239.0, np=-34.0),
}


def xiaomi_quarters():
    rows = []
    for y in range(HIST_START, FC_YEAR + 1):
        for q in range(1, 5):
            key = "%dQ%d" % (y, q)
            d = XIAOMI_AUTO.get(key, {})
            rows.append({"q": key, "y": y, "f": 1 if y >= 2027 else 0,
                         "rev": d.get("rev"), "gp": None, "capex": None, "op": None,
                         "np": d.get("np"), "gm": None, "rd": None, "nm": None, "tax": None,
                         "rev_g": None, "gp_g": None, "rd_g": None, "np_g": None})
    for i, r in enumerate(rows):
        if i >= 4 and rows[i-4].get("rev") and r.get("rev") is not None:
            r["rev_g"] = round((r["rev"] / rows[i-4]["rev"] - 1) * 100, 2)
    return fill_forecast(rows, {}, dict(code="XIAOMI-AUTO", market="SEG"))


# ---------------- 资产负债表与财务健康汇总 ----------------
def build_health(companies, quotes, a_fin, quarters, yf_map, fx):
    """汇总每家公司最新现金/负债/净现金/资产负债率/OCF/FCF/ROE/一致目标价/AH溢价。"""
    ah_pairs = [("002594.SZ", "01211"), ("601633.SH", "02333"), ("601238.SH", "02238")]
    ah_prem = {}
    for ac, hc in ah_pairs:
        pa = (quotes.get(ac) or {}).get("px_cny")
        ph = (quotes.get(hc) or {}).get("px_cny")
        if pa and ph and ph > 0:
            prem = round((pa / ph - 1) * 100, 1)
            ah_prem[ac] = prem
            ah_prem[hc] = prem

    out = {}
    for c in companies:
        code = c["code"]
        q = quotes.get(code, {})
        yf = yf_map.get(code, {})
        rows = [r for r in quarters.get(code, []) if not r.get("f")]
        # TTM OCF & CAPEX (from A-share quarters if available)
        ocf4 = [r.get("ocf") for r in rows if r.get("ocf") is not None][-4:]
        cap4 = [r.get("capex") for r in rows if r.get("capex") is not None][-4:]
        rev4 = [r.get("rev") for r in rows if r.get("rev") is not None][-4:]
        ocf_ttm = round(sum(ocf4), 2) if len(ocf4) >= 4 else yf.get("ocf")
        cap_ttm = round(sum(cap4), 2) if len(cap4) >= 4 else None
        fcf_ttm = round(ocf_ttm - cap_ttm, 2) if (ocf_ttm is not None and cap_ttm is not None) else yf.get("fcf")
        if fcf_ttm is None and yf.get("fcf") is not None:
            fcf_ttm = yf.get("fcf")

        cash = yf.get("cash")
        debt = yf.get("debt")
        debt_ratio = None
        ap_total = None
        ap_days = None
        bs_date = None
        if c["market"] == "A":
            af = a_fin.get(code, {})
            bds = sorted(d for d, r in af.items() if r.get("assets"))
            if bds:
                bs_date = bds[-1]
                br = af[bs_date]
                cash_a = (br.get("cash") or 0) + (br.get("fin_asset") or 0)
                debt_a = (br.get("st_debt") or 0) + (br.get("lt_debt") or 0) + (br.get("nc_1y") or 0) + (br.get("bond") or 0)
                if cash_a > 0:
                    cash = round(cash_a, 2)
                if br.get("liab") is not None and br.get("assets"):
                    debt = round(debt_a, 2)
                    debt_ratio = round(br["liab"] / br["assets"] * 100, 1)
                ap_v = (br.get("ap") or 0) + (br.get("npay") or 0)
                if ap_v > 0:
                    ap_total = round(ap_v, 2)
                    ttm_r = sum(rev4) if len(rev4) >= 4 else None
                    if ttm_r and ttm_r > 0:
                        ap_days = round(ap_v / (ttm_r * 0.85) * 365, 0)
        elif c["market"] == "HK" and yf.get("fin_ccy") == "HKD":
            if cash is not None: cash = round(cash * fx, 2)
            if debt is not None: debt = round(debt * fx, 2)
            if ocf_ttm is not None: ocf_ttm = round(ocf_ttm * fx, 2)
            if fcf_ttm is not None: fcf_ttm = round(fcf_ttm * fx, 2)

        net_cash = round(cash - debt, 2) if (cash is not None and debt is not None) else None
        px = q.get("px")
        tgt = yf.get("target_px")
        upside = round((tgt / px - 1) * 100, 1) if (px and tgt and px > 0 and c["market"] != "SEG") else None
        out[code] = {
            "bs_date": bs_date,
            "cash": cash,
            "debt": debt,
            "net_cash": net_cash,
            "debt_ratio": debt_ratio,
            "ap_total": ap_total,
            "ap_days": ap_days,
            "ocf_ttm": ocf_ttm,
            "capex_ttm": cap_ttm,
            "fcf_ttm": fcf_ttm,
            "roe": yf.get("roe"),
            "ev_ebitda": yf.get("ev_ebitda"),
            "target_px": tgt if c["market"] != "SEG" else None,
            "target_hi": yf.get("target_hi") if c["market"] != "SEG" else None,
            "target_lo": yf.get("target_lo") if c["market"] != "SEG" else None,
            "upside": upside,
            "rec_key": yf.get("rec_key") or "",
            "rec_n": yf.get("rec_n") or 0,
            "ah_prem": ah_prem.get(code),
            "parent_px": yf.get("px") if c["market"] == "SEG" else None,
            "parent_target": yf.get("target_px") if c["market"] == "SEG" else None,
        }
    return out


# ---------------- 年度估值表 ----------------
def build_valuation(companies, quotes, cons, a_fin, hk_fin, quarters, health=None):
    health = health or {}
    out = {str(y): [] for y in YEARS}
    for c in companies:
        code = c["code"]
        q = quotes.get(code, {})
        px, px_cny = q.get("px"), q.get("px_cny")
        mcap, pe_ttm, pb = q.get("mcap"), q.get("pe"), q.get("pb")
        cn = cons.get(code, {})
        rows = quarters.get(code, [])
        act = [r for r in rows if not r.get("f")]
        # 半年报口径公司（hy=1）：TTM = 最近两个半年，而不是最近四个"季度"
        half = bool(act) and any(r.get("hy") for r in act[-2:])
        n_q = 2 if half else 4
        rev4 = [r["rev"] for r in act if r.get("rev") is not None][-n_q:]
        np4 = [r["np"] for r in act if r.get("np") is not None][-n_q:]
        ttm_rev = sum(rev4) if rev4 else None
        ttm_np = sum(np4) if np4 else None
        # 半年报公司（港股常见）：用「本期 H1 + 上一完整年度 − 上年同期 H1」还原 TTM
        if (ttm_rev is None or ttm_np is None) and c["market"] == "HK":
            hk = hk_fin.get(code, {})
            ds = sorted(hk)
            h1s = [d for d in ds if d.endswith("-06-30")]
            if h1s:
                cur = h1s[-1]; y = int(cur[:4])
                fy = "%d-12-31" % (y - 1); ph1 = "%d-06-30" % (y - 1)
                if ttm_rev is None and all(d in hk and "revenue" in hk[d] for d in (cur, fy, ph1)):
                    ttm_rev = hk[cur]["revenue"] + hk[fy]["revenue"] - hk[ph1]["revenue"]
                if ttm_np is None and all(d in hk and "netprofit" in hk[d] for d in (cur, fy, ph1)):
                    ttm_np = hk[cur]["netprofit"] + hk[fy]["netprofit"] - hk[ph1]["netprofit"]
        ttm_eps = (ttm_np * 1e8 / (mcap * 1e8 / px_cny)) if (ttm_np is not None and mcap and px_cny) else None
        eps_base = ttm_eps
        # 收入增速：优先 TTM 同比（需 8 个实际季度），港股不足 8 期时用 2025 vs 2024 年度口径
        rev_g = None
        nonf_rev = [r["rev"] for r in rows if not r.get("f") and r.get("rev") is not None]
        if len(nonf_rev) >= 8:
            cur4, pre4 = sum(nonf_rev[-4:]), sum(nonf_rev[-8:-4])
            if pre4:
                rev_g = round((cur4 / pre4 - 1) * 100, 2)
        if rev_g is None and c["market"] == "HK":
            hk = hk_fin.get(code, {})
            r24 = hk.get("2024-12-31", {}).get("revenue")
            r25 = hk.get("2025-12-31", {}).get("revenue")
            if r24 and r25:
                rev_g = round((r25 / r24 - 1) * 100, 2)
        for y in YEARS:
            e = cn.get(str(y), {})
            eps, np_y = e.get("eps"), e.get("np")
            est = False
            if eps is None:
                eps = eps_base
                est = True
                if eps is not None and y > 2026:
                    eps = eps * (1.08 ** (y - 2026))
            base_eps = (cn.get(str(y - 1), {}).get("eps") or eps_base)
            eps_g = round((eps / base_eps - 1) * 100, 2) if (eps and base_eps and base_eps > 0) else None
            if est:
                eps_g = None   # EPS 由 TTM 外推而非一致预期时，增速无意义，留空而不是显示 0.0%
            pe = round(px_cny / eps, 2) if (px_cny and eps and eps > 0) else None
            if np_y is None and eps is not None and mcap and px_cny and not est:
                np_y = eps * (mcap * 1e8 / px_cny) / 1e8
            if np_y is None and ttm_np is not None:
                np_y = ttm_np          # 无一致预期时用 TTM 净利润兜底（小米分部等）
            if np_y is None and eps is not None and mcap and px_cny:
                np_y = eps * (mcap * 1e8 / px_cny) / 1e8
            ps = round(mcap / ttm_rev, 2) if (mcap and ttm_rev and ttm_rev > 0) else None
            hl = health.get(code, {})
            out[str(y)].append({
                "co": c["name"], "code": code, "mkt": c["market"], "grp": c["group"],
                "px": px, "px_cny": round(px_cny, 3) if px_cny else None,
                "mcap": round(mcap, 1) if mcap else None,
                "rev": round(ttm_rev, 1) if ttm_rev else None,
                "rev_g": rev_g,
                "np": round(np_y, 2) if np_y is not None else None,
                "eps": round(eps, 3) if eps is not None else None,
                "eps_n": e.get("n", 0), "eps_g": eps_g,
                "pe": pe, "pe_ttm": pe_ttm,
                "ps": ps, "pb": pb, "chg": q.get("chg"), "est": est,
                "target_px": hl.get("target_px"),
                "upside": hl.get("upside"),
                "net_cash": hl.get("net_cash"),
                "fcf": hl.get("fcf_ttm"),
                "roe": hl.get("roe"),
                "ev_ebitda": hl.get("ev_ebitda"),
                "rec_key": hl.get("rec_key"),
                "ah_prem": hl.get("ah_prem"),
            })
    for y in out:
        out[y].sort(key=lambda r: -(r.get("mcap") or 0))
    return out


# ---------------- 主流程 ----------------
def main():
    print("[EQ] 抓取 A 股财务三表（含资产负债/经营现金流）...", file=sys.stderr)
    a_fin = {}
    a_list = [c for c in COMPANIES if c["market"] == "A"]
    with ThreadPoolExecutor(max_workers=5) as ex:
        for c, dat in zip(a_list, ex.map(lambda x: fetch_a_fin(x["code"]), a_list)):
            a_fin[c["code"]] = dat
            print("  %s %s: %d 期" % (c["name"], c["code"], len(dat)), file=sys.stderr)

    print("[EQ] 抓取港股 F10 ...", file=sys.stderr)
    hk_fin = {}
    hk_codes = [c["code"] for c in COMPANIES if c["market"] == "HK"]
    with ThreadPoolExecutor(max_workers=3) as ex:
        for code, dat in zip(hk_codes, ex.map(fetch_hk_fin, hk_codes)):
            hk_fin[code] = dat
            print("  %s: %d 期" % (code, len(dat)), file=sys.stderr)

    print("[EQ] 抓取一致预期（同花顺 + Yahoo Finance）、行情与汇率 ...", file=sys.stderr)
    fx = fetch_fx_hkd_cny()
    yf_map = fetch_yf_all(COMPANIES)
    cons, quotes = {}, fetch_quotes(fx)
    for c in COMPANIES:
        code = c["code"]
        if c["market"] == "A":
            cons[code] = fetch_consensus(code.split(".")[0])
            # 若同花顺无覆盖，回退 Yahoo Finance
            if not cons[code] and code in yf_map:
                yf_yrs = (yf_map[code].get("yrs") or {})
                cons[code] = {yr: {"eps": v["eps"], "n": v["n"]} for yr, v in yf_yrs.items() if v.get("eps") is not None}
        elif c["market"] == "HK":
            yf_d = yf_map.get(code, {})
            yf_yrs = yf_d.get("yrs") or {}
            mult = fx if yf_d.get("fin_ccy") == "HKD" else 1.0
            c_hk = {}
            for yr, v in yf_yrs.items():
                if v.get("eps") is not None and (v.get("n") or 0) >= 1:
                    c_hk[yr] = {"eps": round(v["eps"] * mult, 4), "n": v["n"]}
            cons[code] = c_hk
        else:
            cons[code] = {}

    quarters = {}
    for c in COMPANIES:
        code = c["code"]
        if c["market"] == "SEG":
            quarters[code] = xiaomi_quarters()
            continue
        cum = a_fin.get(code) if c["market"] == "A" else hk_fin.get(code)
        if not cum:
            continue
        q = to_quarters(cum, [HIST_START, FC_YEAR])
        rows = []
        for y in range(HIST_START, FC_YEAR + 1):
            for qq in range(1, 5):
                key = "%dQ%d" % (y, qq)
                rec = q.get(key, {})
                rows.append({
                    "q": key, "y": y, "f": 1 if y >= 2027 else 0,
                    "rev": rec.get("revenue"), "gp": rec.get("gross"),
                    "capex": rec.get("capex"), "ocf": rec.get("ocf"),
                    "op": rec.get("op"),
                    "np": rec.get("netprofit"), "gm": rec.get("gm"),
                    "rd": rec.get("rd"), "nm": rec.get("nm"), "tax": rec.get("tax"),
                    "rev_g": rec.get("rev_yoy"), "gp_g": rec.get("gp_yoy"),
                    "rd_g": rec.get("rd_yoy"), "np_g": rec.get("np_yoy"),
                    "hy": rec.get("hy") or None,
                })
        rows = merge_curated(rows, code, cum)
        quarters[code] = fill_forecast(rows, cons, c)

    health = build_health(COMPANIES, quotes, a_fin, quarters, yf_map, fx)
    val = build_valuation(COMPANIES, quotes, cons, a_fin, hk_fin, quarters, health)
    data = {
        "meta": {
            "source": "东方财富 F10（A股三表/资产负债/现金流 · 港股财务）· 同花顺 F10 + Yahoo Finance（A/H一致预期与目标价）· 腾讯证券（行情）· Frankfurter（HKD/CNY）",
            "unit": "亿元 / 倍 / % · 港股市值与现价已折算人民币",
            "generated_at": time.strftime("%Y-%m-%d %H:%M"),
            "hist_start": HIST_START, "forecast_year": FC_YEAR,
            "fx_hkd_cny": fx,
            "note": "单季值由累计数差分还原；所有同比由单季绝对值重算。港股一致预期、目标价、ROE、净现金与自由现金流接入 Yahoo Finance 机构数据（替代原 8% 机械外推）；A股资产负债表与经营现金流取自东方财富 F10。小米仅取智能电动汽车等创新业务分部。",
        },
        "companies": COMPANIES,
        "valuation": val,
        "health": health,
        "quarters": quarters,
    }
    s = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
    open(OUT, "w", encoding="utf-8").write(
        "/* 由 fetch_equities.py 自动生成，请勿手改。源：东方财富 F10 / 同花顺 / 腾讯证券 */\n"
        "window.EQUITIES_DATA = " + s + ";\n")
    print("[EQ] 写出 %s (%d bytes)" % (OUT, len(s)), file=sys.stderr)
    print("[EQ] 公司 %d，估值 %s，季度序列 %d，HKD/CNY %.4f" % (
        len(COMPANIES), "/".join("%s:%d" % (y, len(v)) for y, v in val.items()), len(quarters), fx), file=sys.stderr)


if __name__ == "__main__":
    main()
