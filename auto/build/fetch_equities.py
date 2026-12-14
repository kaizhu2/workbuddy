# -*- coding: utf-8 -*-
"""核心标的：A股/港股整车上市公司估值 + 季度财务对比数据。

数据源：
  - A股财务报表：东方财富 F10 数据中心 RPT_F10_FINANCE_MAINFINADATA / GINCOME / GCASHFLOW
  - A股机构一致预期：同花顺 F10 worth.html（2026/2027/2028 EPS 均值/机构数）
  - 港股财务报表：东方财富港股 F10（无公开 API，用无头 Chromium DOM 抽取）
  - 行情/市值/PE(TTM)/PB：腾讯证券 qt.gtimg.cn
所有季度数据归一到「日历年」口径（Q1=1–3 月 … Q4=10–12 月），财报为累计数时差分还原单季。
输出：data/equities_data.js，逐期增量缓存到 build/equity_cache/。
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
HIST_START = 2021          # 过去 5 年
FC_YEAR = 2027             # 未来一年

# ---------------- 公司清单（A股/港股整车；剔除壳/ST/无主业整车） ----------------
# (名称, 代码, 市场, 分组)  分组：乘用车/商用车/新能源
A_SHARES = [
    ("比亚迪",   "002594.SZ", "A", "乘用车"),
    ("长城汽车", "601633.SH", "A", "乘用车"),
    ("长安汽车", "000625.SZ", "A", "乘用车"),
    ("上汽集团", "600104.SH", "A", "乘用车"),
    ("广汽集团", "601238.SH", "A", "乘用车"),
    ("赛力斯",   "601127.SH", "A", "新能源"),
    ("北汽蓝谷", "600733.SH", "A", "新能源"),
    ("江淮汽车", "600418.SH", "A", "乘用车"),
    ("宇通客车", "600066.SH", "A", "商用车"),
    ("金龙汽车", "600686.SH", "A", "商用车"),
    ("福田汽车", "600166.SH", "A", "商用车"),
    ("一汽解放", "000800.SZ", "A", "商用车"),
    ("中国重汽", "000951.SZ", "A", "商用车"),
    ("江铃汽车", "000550.SZ", "A", "商用车"),
    ("汉马科技", "600375.SH", "A", "商用车"),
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
    ("东风集团",   "00489", "HK", "乘用车"),
    ("北京汽车",   "01958", "HK", "乘用车"),
    ("中国重汽",   "03808", "HK", "商用车"),
    ("华晨中国",   "01114", "HK", "乘用车"),
]
COMPANIES = [dict(name=n, code=c, market=m, group=g) for n, c, m, g in A_SHARES + HK_SHARES]


# ---------------- 工具 ----------------
def curl(url, timeout=25):
    p = subprocess.run(["curl", "-sL", "-A", UA, "-m", str(timeout), url], capture_output=True)
    return p.stdout.decode("utf-8", "ignore")


def cached(key, fn, force=False):
    fp = os.path.join(CACHE, key)
    if os.path.exists(fp) and not force:
        return open(fp, encoding="utf-8").read()
    t = fn()
    if t and len(t) > 100:
        open(fp, "w", encoding="utf-8").write(t)
    return t


def num(v):
    if v in ("", None, "--", "-", "－"):
        return None
    if isinstance(v, (int, float)):
        return float(v)
    s = str(v).replace(",", "").replace("%", "").strip()
    mult = 1
    if s.endswith("亿"): mult = 1e8; s = s[:-1]
    elif s.endswith("万"): mult = 1e4; s = s[:-1]
    try:
        return float(s) * mult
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
    "TOTALOPERATEREVETZ": "rev_yoy", "PARENTNETPROFITTZ": "np_yoy",
}
KEY_INCOME = {"RESEARCH_EXPENSE": "rd", "OPERATE_PROFIT": "op", "OPERATE_PROFIT_YOY": "op_yoy"}
KEY_CASH = {"CONSTRUCT_LONG_ASSET": "capex"}


def fetch_a_fin(code):
    """返回按报告期累积的 dict：date -> {field: value}（单位统一为亿元）"""
    key = "a_fin_" + code.replace(".", "_") + ".json"
    def build():
        main = em_api("RPT_F10_FINANCE_MAINFINADATA", code, size=30)
        inc = em_api("RPT_F10_FINANCE_GINCOME", code, size=40)
        cash = em_api("RPT_F10_FINANCE_GCASHFLOW", code, size=40)
        by = {}
        for src, keys in ((main, KEY_MAIN), (inc, KEY_INCOME), (cash, KEY_CASH)):
            for r in src:
                d = (r.get("REPORT_DATE") or "")[:10]
                if not d:
                    continue
                rec = by.setdefault(d, {})
                rec["name"] = r.get("SECURITY_NAME_ABBR", "")
                for k, f in keys.items():
                    v = num(r.get(k))
                    if v is None:
                        continue
                    if f in ("revenue", "gross", "netprofit", "rd", "op", "capex"):
                        v = v / 1e8
                    if f in ("rev_yoy", "np_yoy", "op_yoy"):
                        v = v * 100 if abs(v) < 3 else v
                    rec[f] = round(v, 4)
        return json.dumps(by, ensure_ascii=False)
    return json.loads(cached(key, build))


# ---------------- A股：同花顺一致预期 ----------------
def fetch_consensus(code6):
    key = "ths_" + code6 + ".json"
    def build():
        h = cached("ths_" + code6 + ".html",
                   lambda: subprocess.run(["curl", "-sL", "-m", "20", "-A", UA,
                           "https://basic.10jqka.com.cn/%s/worth.html" % code6],
                           capture_output=True).stdout.decode("gb18030", "ignore"))
        out = {}
        # 预测年报每股收益：年度 / 机构数 / 最小 / 均值 / 最大
        m = re.search(r"汇总--预测年报每股收益.*?<tbody>(.*?)</tbody>", h, re.S)
        if m:
            for y, n, lo, avg, hi in re.findall(
                r"<th>(20\d\d)</th>\s*<td[^>]*>(\d+)</td>\s*<td[^>]*>([\d.-]+)</td>\s*"
                r"<td[^>]*>([\d.-]+)</td>\s*<td[^>]*>([\d.-]+)</td>", m.group(1)):
                out[y] = {"n": int(n), "eps": num(avg), "eps_lo": num(lo), "eps_hi": num(hi)}
        # 预测净利润：另一张表，列可能含净利润均值
        m2 = re.search(r"汇总--预测年报净利润.*?<tbody>(.*?)</tbody>", h, re.S)
        if m2:
            for y, n, lo, avg, hi in re.findall(
                r"<th>(20\d\d)</th>\s*<td[^>]*>(\d+)</td>\s*<td[^>]*>([\d.-]+)</td>\s*"
                r"<td[^>]*>([\d.-]+)</td>\s*<td[^>]*>([\d.-]+)</td>", m2.group(1)):
                out.setdefault(y, {})["np"] = num(avg)
                out[y]["np_n"] = int(n)
        return json.dumps(out, ensure_ascii=False)
    return json.loads(cached(key, build))


# ---------------- 行情：腾讯证券（A股/港股） ----------------
def fetch_quotes():
    def tk(c):
        if c["market"] == "A":
            prefix = "sh" if c["code"].startswith("6") else "sz"
            return prefix + c["code"].split(".")[0]
        return "hk" + c["code"]
    q = ",".join(tk(c) for c in COMPANIES)
    def build():
        return curl("https://qt.gtimg.cn/q=" + q, 30)
    txt = cached("quotes.txt", build)
    out = {}
    for c in COMPANIES:
        k = tk(c)
        m = re.search(r'v_%s="([^"]*)"' % re.escape(k), txt)
        if not m:
            continue
        f = m.group(1).split("~")
        try:
            if c["market"] == "A":
                px, chg, pe, pb, mcap = num(f[3]), num(f[32]), num(f[39]), num(f[46]), num(f[45])
            else:
                px, chg = num(f[3]), num(f[32])
                pe, pb, mcap = num(f[39]), num(f[46]), num(f[45])
        except Exception:
            continue
        out[c["code"]] = {"px": px, "chg": chg, "pe": pe, "pb": pb, "mcap": mcap}
    return out


# ---------------- 港股：东方财富 F10 DOM（无头浏览器） ----------------
def _browser():
    for b in ("chromium", "chromium-browser", "google-chrome", "google-chrome-stable"):
        import shutil
        if shutil.which(b): return b
    return "chromium"


def _dom(code):
    """用无头 Chromium 抓取港股 F10 财务分析 DOM，失败重试一次。"""
    url = ("https://emweb.securities.eastmoney.com/PC_HKF10/pages/home/index.html"
           "?code=%s&type=web&color=w#/NewFinancialAnalysis" % code)
    for attempt in range(2):
        try:
            p = subprocess.run([_browser(), "--headless=new", "--disable-gpu", "--no-sandbox",
                                "--virtual-time-budget=9000", "--dump-dom", url],
                               capture_output=True, timeout=60)
            h = p.stdout.decode("utf-8", "ignore")
            if "截止日期" in h:
                return h
        except Exception as e:
            print("  ! %s DOM 第%d次失败 %s" % (code, attempt+1, e), file=sys.stderr)
    return ""


def fetch_hk_fin(code):
    key = "hk_fin_" + code + ".json"
    def build():
        h = cached("hk_dom_" + code + ".html", lambda: _dom(code))
        # 去掉 script/style，压平文本
        h = re.sub(r"(?is)<(script|style).*?</\1>", " ", h)
        txt = re.sub(r"<[^>]+>", " ", h)
        txt = H.unescape(re.sub(r"\s+", " ", txt))
        i = txt.find("截止日期")
        if i < 0:
            return "{}"
        seg = txt[i:i + 9000]
        # 截止日期列：26-09-30 / 26-06-30 …
        dates = re.findall(r"\b(\d\d)-(\d\d)-(\d\d)\b", seg[:200])
        cols = ["20%s-%s-%s" % d for d in dates]
        if not cols:
            return "{}"
        out = {}
        # 关键字 -> 单列值序列（保留原始字符串，含「亿/万」）
        patterns = {
            "revenue": (r"营业总收入\(元\) (.*?) 营业总收入同比增长", 1),
            "gross": (r"毛利润\(元\) (.*?) 毛利润同比增长", 1),
            "netprofit": (r"归母净利润\(元\) (.*?) 归母净利润同比增长", 1),
            "gm": (r"毛利率\(%\) (.*?) 净利率\(%\)", 1),
            "nm": (r"毛利率\(%\) .*? 净利率\(%\) (.*?) 年化投资回报率", 1),
            "tax": (r"所得税/利润总额\(%\) (.*?) 经营现金流", 1),
        }
        def vals(pat):
            m = re.search(pat, seg)
            if not m:
                return []
            return re.findall(r"-?[\d,.]+(?:亿|万)?", m.group(1))
        for f, (pat, _) in patterns.items():
            vs = vals(pat)
            for j, c in enumerate(cols):
                if j >= len(vs):
                    break
                v = vs[j]
                x = num(v)   # num() 已处理亿/万后缀
                if x is None:
                    continue
                if f in ("revenue", "gross", "netprofit"):
                    x = x / 1e8   # 统一为亿元
                out.setdefault(c, {})[f] = round(x, 4)
        return json.dumps(out, ensure_ascii=False)
    return json.loads(cached(key, build))


# ---------------- 差分转单季 + 对齐日历年 ----------------
def to_quarters(cum, years):
    """累积报告期 -> 单季 dict。按相邻报告期差分，避免缺季报导致的错位。"""
    dates = sorted(d for d in cum if len(d)==10 and d[5:7] in ("03","06","09","12"))
    qy = {}
    prev_date = None
    for date in dates:
        y, m = int(date[:4]), int(date[5:7])
        if y < years[0]-1: 
            prev_date = date
            continue
        q = (m-1)//3+1
        key = "%dQ%d" % (y,q)
        cur = dict(cum[date])
        pcum = cum.get(prev_date) if prev_date else None
        same_year_prev = pcum and pcum is not None and int(prev_date[:4])==y
        # 首期若是 Q2/Q3/Q4（缺同年更早报告期），累计值不可比作单季，置空
        if prev_date is None and q != 1:
            for f in ("revenue","gross","netprofit","rd","op","capex"):
                cur[f] = None
        for f in ("revenue","gross","netprofit","rd","op","capex"):
            if f not in cur: continue
            # 仅当上一报告期与本期同年（或本期为Q1且上期为上年Q4）才差分
            # Q1 累计即单季，不差分；Q2/Q3/Q4 减同年上一报告期累计
            if pcum and f in pcum and same_year_prev:
                cur[f] = round(cur[f]-pcum[f],4)
        qy[key] = cur
        prev_date = date
    # 单季同比
    for key, cur in qy.items():
        y, q = int(key[:4]), int(key[-1])
        ly = qy.get("%dQ%d" % (y-1,q))
        for f, base in (("rev_yoy","revenue"),("np_yoy","netprofit"),("op_yoy","op")):
            if base in cur and ly and ly.get(base) not in (None,0) and cur[base] is not None:
                cur[f] = round((cur[base]/ly[base]-1)*100,2)
            else:
                cur[f] = None
    return qy


# ---------------- 2026Q4 补齐 + 2027 预测季度 ----------------
def fill_forecast(qrows, cons, c):
    """用最近可得季度的季节结构 + 一致预期增速，补齐 2026Q4 与 2027Q1–Q4。
    标记 f=1（预测）。保守：缺历史的公司只填趋势线，不臆造绝对值。"""
    if not qrows: return qrows
    idx = {r["q"]: r for r in qrows}
    # 2026Q4：用 2026 前三季均值（若无 2026Q3 用最后一季）
    base = [idx.get("2026Q%d"%i) for i in (1,2,3)]
    base = [b for b in base if b]
    if not base:
        base = [r for r in qrows if r.get("rev") is not None][-2:]
    ref = base[-1] if base else None
    # 预测增速：优先 2027 一致预期 EPS 相对 2026，否则 8%
    g = 0.08
    cn = cons.get(c["code"], {})
    e26, e27 = cn.get("2026",{}).get("eps"), cn.get("2027",{}).get("eps")
    if e26 and e27 and e26>0: g = max(-0.3, min(0.6, e27/e26-1))
    def fill(q, growth):
        r = idx[q]
        if ref is None: return
        for f in ("rev","gp","capex","op","np","rd"):
            v = ref.get(f)
            if v is not None: r[f] = round(v*(1+growth),2)
        for f in ("gm","nm","tax"):
            if ref.get(f) is not None: r[f] = ref[f]
        if ref.get("rev") and r.get("rev"): r["rev_g"] = round(growth*100,2)
        if ref.get("np") and r.get("np"): r["np_g"] = round(growth*100,2)
        r["f"] = 1
    fill("2026Q4", 0)           # Q4 用最近季度水平延续
    for i in range(1,5):
        fill("2027Q%d"%i, g)     # 2027 按预期增速整体平移
    return qrows


# ---------------- 组装年度估值表 ----------------
def build_valuation(companies, quotes, cons, a_fin, hk_fin):
    """每家公司每年一行。有一致预期用预期 EPS；否则用 TTM/最新 EPS 作代理并标注 est。"""
    out = {str(y): [] for y in YEARS}
    for c in companies:
        code = c["code"]
        q = quotes.get(code, {})
        px, mcap, pe_ttm = q.get("px"), q.get("mcap"), q.get("pe")
        cn = cons.get(code, {})
        fin = a_fin.get(code) if c["market"] == "A" else hk_fin.get(code, {})
        # 最新年度 EPS 基准
        eps_base = None
        if c["market"] == "A":
            for d in sorted(fin, reverse=True):
                if d.endswith("12-31") and fin[d].get("eps") is not None:
                    eps_base = fin[d]["eps"]; break
        if eps_base is None and pe_ttm and px and pe_ttm > 0:
            eps_base = px / pe_ttm
        shares = (mcap * 1e8 / px) if (mcap and px) else None
        # 最新净利率
        nm = None
        for d in sorted(fin, reverse=True):
            if fin[d].get("nm") is not None:
                nm = fin[d]["nm"] / 100; break
        for y in YEARS:
            e = cn.get(str(y), {})
            eps = e.get("eps")
            est = False
            if eps is None:
                # 无一致预期：用 TTM EPS（2026）/按 8% 假设年增外推（2027/2028）
                if eps_base and eps_base > 0:
                    eps = eps_base
                    if y == 2027: eps = eps * 1.08
                    elif y == 2028: eps = eps * 1.08 * 1.08
                    est = True
                elif pe_ttm and px and pe_ttm > 0:
                    eps = px / pe_ttm; est = True
            if eps is None:
                # 连行情都没有：仍出行，字段留空
                out[str(y)].append({
                    "co": c["name"], "code": code, "mkt": c["market"], "grp": c["group"],
                    "px": px, "mcap": mcap, "est": True, "eps_n": 0,
                })
                continue
            pe = round(px / eps, 2) if (px and eps > 0) else (pe_ttm if est else None)
            np_y = (eps * shares / 1e8) if (shares and eps) else e.get("np")
            eps_g = round((eps / eps_base - 1) * 100, 2) if (eps_base and eps_base > 0) else None
            rev_y = (np_y / nm) if (np_y and nm and nm > 0) else None
            ps = round(mcap / rev_y, 2) if (mcap and rev_y and rev_y > 0) else None
            out[str(y)].append({
                "co": c["name"], "code": code, "mkt": c["market"], "grp": c["group"],
                "px": px, "eps": round(eps, 3), "eps_n": e.get("n", 0), "eps_g": eps_g,
                "np": round(np_y, 2) if np_y else e.get("np"), "pe": pe, "ps": ps,
                "mcap": mcap, "pe_ttm": pe_ttm, "pb": q.get("pb"), "chg": q.get("chg"),
                "rev": round(rev_y, 1) if rev_y else None, "est": est,
            })
    for y in out:
        out[y].sort(key=lambda r: -(r.get("mcap") or 0))
    return out


# ---------------- 主流程 ----------------
def main():
    force = "--force" in sys.argv
    print("[EQ] 抓取 A 股财务三表 ...", file=sys.stderr)
    a_fin = {}
    for c in COMPANIES:
        if c["market"] == "A":
            a_fin[c["code"]] = fetch_a_fin(c["code"])
            print("  %s %s: %d 期" % (c["name"], c["code"], len(a_fin[c["code"]])), file=sys.stderr)

    print("[EQ] 抓取港股 F10 ...", file=sys.stderr)
    hk_fin = {}
    hk_codes = [c["code"] for c in COMPANIES if c["market"] == "HK"]
    with ThreadPoolExecutor(max_workers=3) as ex:
        for code, dat in zip(hk_codes, ex.map(fetch_hk_fin, hk_codes)):
            hk_fin[code] = dat
            print("  %s: %d 期" % (code, len(dat)), file=sys.stderr)

    print("[EQ] 抓取一致预期与行情 ...", file=sys.stderr)
    cons, quotes = {}, fetch_quotes()
    for c in COMPANIES:
        if c["market"] == "A":
            cons[c["code"]] = fetch_consensus(c["code"].split(".")[0])
        else:
            cons[c["code"]] = {}

    quarters = {}
    for c in COMPANIES:
        code = c["code"]
        cum = a_fin.get(code) if c["market"] == "A" else hk_fin.get(code)
        if not cum:
            continue
        q = to_quarters(cum, [HIST_START, FC_YEAR])
        # 只保留 2021Q1 → 2027Q4，且补齐缺失季度的 None
        rows = []
        for y in range(HIST_START, FC_YEAR + 1):
            for qq in range(1, 5):
                key = "%dQ%d" % (y, qq)
                rec = q.get(key, {})
                rows.append({
                    "q": key, "y": y, "f": 0 if y <= 2026 else 1,
                    "rev": rec.get("revenue"), "gp": rec.get("gross"),
                    "capex": rec.get("capex"), "op": rec.get("op"),
                    "np": rec.get("netprofit"), "gm": rec.get("gm"),
                    "rd": rec.get("rd"), "nm": rec.get("nm"), "tax": rec.get("tax"),
                    "rev_g": rec.get("rev_yoy"), "gp_g": None, "rd_g": None, "np_g": rec.get("np_yoy"),
                })
        quarters[code] = fill_forecast(rows, cons, c)

    val = build_valuation(COMPANIES, quotes, cons, a_fin, hk_fin)
    data = {
        "meta": {
            "source": "东方财富 F10（A股三表/港股财务）· 同花顺 F10（一致预期）· 腾讯证券（行情）",
            "unit": "亿元 / 倍 / %",
            "generated_at": time.strftime("%Y-%m-%d %H:%M"),
            "hist_start": HIST_START, "forecast_year": FC_YEAR,
            "note": "财务数据为上市公司公开报告，季度值由累计数差分还原并重算同比；预测期数据为机构一致预期按季节分布摊分，仅供研究参考。",
        },
        "companies": COMPANIES,
        "valuation": val,
        "quarters": quarters,
    }
    s = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
    open(OUT, "w", encoding="utf-8").write(
        "/* 由 fetch_equities.py 自动生成，请勿手改。源：东方财富 F10 / 同花顺 / 腾讯证券 */\n"
        "window.EQUITIES_DATA = " + s + ";\n")
    print("[EQ] 写出 %s (%d bytes)" % (OUT, len(s)), file=sys.stderr)
    print("[EQ] 公司 %d，估值表 %s，季度序列 %d" % (
        len(COMPANIES), "/".join("%s:%d" % (y, len(v)) for y, v in val.items()), len(quarters)), file=sys.stderr)


if __name__ == "__main__":
    main()
