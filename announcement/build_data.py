#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
build_data.py — 港美A股公告终端 数据管道
产出(写入 ./data/):
  universe.json  三大市场公司名录 + 默认重点列表(市值前50)
  feed.jsonl     公告事件流(增量, 按 id 去重)
  events.json    前端直接消费的紧凑数组(由 feed.jsonl 压缩)
"""
import os, re, json, time, gzip, io, sys, random, datetime as dt
import urllib.request, urllib.parse, urllib.error

ROOT = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(ROOT, "data")
os.makedirs(DATA, exist_ok=True)
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0 Safari/537.36"
UA_SEC = "HKA-Announcement-Desk research contact@example.com"   # SEC 要求可识别的 UA

def http(url, headers=None, data=None, retries=3, timeout=40, gz=True):
    h = {"User-Agent": UA, "Accept": "*/*", "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8"}
    if gz:
        h["Accept-Encoding"] = "gzip, deflate"
    if headers:
        h.update(headers)
    last = None
    for i in range(retries):
        try:
            req = urllib.request.Request(url, headers=h, data=data)
            r = urllib.request.urlopen(req, timeout=timeout)
            b = r.read()
            if r.headers.get("Content-Encoding") == "gzip":
                b = gzip.decompress(b)
            return b
        except Exception as e:
            last = e
            time.sleep(2.0 * (i + 1) + random.random() * 1.5)
    raise last

def jload(url, **kw):
    return json.loads(http(url, **kw).decode("utf-8", "ignore"))

def jloads_loose(txt):
    txt = txt.strip()
    if txt.startswith("jsonp") or txt.startswith("var "):
        i, j = txt.find("("), txt.rfind(")")
        txt = txt[i + 1:j]
    return json.loads(txt)

TODAY = dt.date.today()

# ---------------------------------------------------------------- 文本清洗
ENT = {"&#x2f;": "/", "&#x27;": "'", "&#39;": "'", "&amp;": "&", "&quot;": '"', "&lt;": "<",
       "&gt;": ">", "&nbsp;": " ", "<br/>": " ", "<br>": " ", "<br />": " "}
def clean(t):
    if not t:
        return ""
    for k, v in ENT.items():
        t = t.replace(k, v)
    t = re.sub(r"<[^>]+>", " ", t)
    t = t.replace("\\u0026", "&").replace("\\u003c", "<").replace("\\u003e", ">")
    return re.sub(r"\s+", " ", t).strip()

# ---------------------------------------------------------------- 分类 / 重要性
# 类别: buyback 回购 / increase 增持 / decrease 减持 / result 业绩 / incentive 股权激励
#       pledge 质押 / issue 融资 / mna 并购重组 / dividend 分红 / insider 内部人变动 / other 其他
CAT_RULES = [
    ("buyback",   r"股份購回|股份购回|回購|回购|share repurchase|repurchase|buy-?back|Share Buyback|Repurchase"),
    ("increase",  r"增持|增加持股|權益增加|权益增加|股份增持|權益變動|权益变动|權益披露|权益披露|"
                  r"股份權益|shareholding|持股增加|權益變動觸及|acquisition of (?:shares|interests)|"
                  r"增持公司股份權益|Disclosure of Interests"),
    ("decrease",  r"減持|减持|出售股份|減持股份|decrease in (?:shareholding|holdings)|disposal of (?:shares|interests)|"
                  r"股權變動|股权变动|股份權益減少|權益減少|减持公司股份權益"),
    ("incentive", r"股權激勵|股权激励|股份獎勵|股份奖励|購股權|购股权|股票期權|限制性股票|員工持股|员工持股|share (?:scheme|option|award)|Share Award|Share Option|Restricted Share|Employee Stock|ESOP"),
    ("result",    r"業績|业绩|業績報告|年度業績|中期業績|季度業績|盈利警告|盈利預警|正面盈利預告|虧損|亏损|業績快報|results|annual results|interim results|quarterly|earnings|profit (?:warning|alert)|guidance|財務報表|财务报表|10-K|10-Q|8-K.*Results"),
    ("pledge",    r"質押|质押|股份抵押|pledge|charg(e|ing) of shares"),
    ("issue",     r"配售|供股|發行股份|发行股份|可轉債|可转债|票據|票据|placing|rights issue|issue of shares|convertible|subscription|公開發售"),
    ("mna",       r"收購|收购|合併|合并|要約|要约|私有化|重大交易|非常重大|主要交易|"
                 r"須予披露的?交易|须予披露的?交易|須予披露及關連交易|关连交易|關連交易|"
                 r"acquisition|merger|takeover|scheme of arrangement|disposal|very substantial"),
    ("dividend",  r"股息|分红|分派|派息|利潤分配|利润分配|權益分派|权益分派|dividend|distribution|末期股息|中期股息|特別股息|special dividend"),
    ("insider",   r"董事.*變動|董事.*变动|委任|辭任|辞任|股東週年|股东周年|董事會|董事会|change in directors|appointment|resignation|board change|annual general meeting|"
                  r"翌日披露報表|翌日披露报表|已發行股份變動|已发行股份变动"),
]
CAT_RE = [(c, re.compile(p, re.I)) for c, p in CAT_RULES]
CAT_NAME = {"buyback": "回购", "increase": "增持", "decrease": "减持", "incentive": "股权激励",
            "result": "业绩", "pledge": "质押", "issue": "融资", "mna": "并购重组",
            "dividend": "分红", "insider": "人事治理", "other": "其他"}

HIGH_KW = re.compile(
    r"回購|回购|repurchase|buy-?back|增持|減持|减持|increase in|decrease in|盈利警告|盈利預警|profit warning|"
    r"正面盈利|negative profit|業績|业绩|results|年度業績|中期業績|季度業績|10-K|10-Q|8-K|"
    r"股權激勵|股权激励|股份獎勵|share award|share option|購股權|购股权|限制性股票|股票期權|員工持股|员工持股|ESOP|"
    r"私有化|privatisation|privatization|要約|要约|takeover|合併|merger|收購|收购|acquisition|"
    r"非常重大|very substantial|重大出售|major transaction|配售|placing|供股|rights issue|"
    r"股息|分红|分紅|派息|現金紅利|现金红利|dividend|特別股息|special dividend|利润分配|利潤分配|權益分派|权益分派|"
    r"分拆|spin-?off|清盤|清盘|liquidation|停牌|復牌|suspension|resumption|澄清|clarification|內幕消息|inside information|"
    r"回購報告|回购报告", re.I)
MID_KW = re.compile(
    r"股東週年|股东周年|通函|circular|proxy|representative|董事|director|委任|appoint|辭任|辞任|resign|"
    r"持續關連|持续关连|continuing connected|關連交易|关连交易|connected transaction|購股權|章程|articles|"
    r"質押|质押|股份抵押|pledge|變更|变更|change|核數師|核数师|auditor|公司秘書|公司秘书|company secretary|"
    r"8-K|6-K|13D|13G|SC 13", re.I)

_NOISE_RESULT_RE = re.compile(r"業績說明會|业绩说明会|說明會|说明会|投資者關係|投资者关系|網上交流|网上交流|路演|調研活動|调研活动")
_NO_DECREASE_RE = re.compile(r"不減持|不减持|未減持|未减持|終止減持|终止减持|放棄減持|放弃减持|目標公司(?:之)?出售股份|目标公司(?:之)?出售股份")
_UNIT_MERGE_RE = re.compile(r"合併單位|合并单位|股份合併|股份合并|合股")
_ROUTINE_BUYBACK_RE = re.compile(r"前十名股東|前十名股东|前十名無限售|前十名无限售|法律意見書|法律意见书|核查意見|核查意见|獨立財務顧問|独立财务顾问")

def classify(title, cat_text=""):
    t = title or ""
    blob = t + " " + (cat_text or "")
    cats = []
    for c, rx in CAT_RE:
        if rx.search(blob):
            cats.append(c)
    # 排除常见误判：
    # 1) 业绩说明会/投资者关系活动不是财报业绩
    if "result" in cats and _NOISE_RESULT_RE.search(t):
        cats = [c for c in cats if c != "result"]
    # 2) 「承诺不减持 / 届满未减持 / 收购目标公司之出售股份」不是股东减持
    if "decrease" in cats and _NO_DECREASE_RE.search(t):
        cats = [c for c in cats if c != "decrease"]
    # 3) 「合并单位 / 股份合并」不是并购重组
    if "mna" in cats and _UNIT_MERGE_RE.search(t):
        cats = [c for c in cats if c != "mna"]
    if not cats:
        cats = ["other"]

    # 重要度: 2 重要 / 1 普通 / 0 常规(低)
    if HIGH_KW.search(blob):
        imp = 2
    elif MID_KW.search(blob):
        imp = 1
    else:
        imp = 0

    # 纯例行文件降级（但回购/增减持等实质权益变动不降级）
    if re.search(r"月報表|月报表|monthly return|翌日披露|next day disclosure|proxy form|representative|"
                 r"財務報表|财务报表|年報|年报|annual report|中期報告|中期报告|interim report|"
                 r"environmental, social|環境、社會|ESG|未來三年股東分紅回報規劃|未来三年股东分红回报规划", blob, re.I):
        if not re.search(r"回購|回购|repurchase|增持|減持|减持|權益變動|权益变动", blob, re.I):
            imp = 0

    # 业绩说明会 / 回购前十名股东 / 中介核查意见 / 法律意见书 降为常规
    if _NOISE_RESULT_RE.search(t) or _ROUTINE_BUYBACK_RE.search(t):
        imp = 0
    # 承诺不减持属偏利好普通事项，不标为减持重要
    if _NO_DECREASE_RE.search(t) and "mna" not in cats:
        imp = min(imp, 1)

    # 实质权益变动 / 质押：
    if ("buyback" in cats or "increase" in cats or "decrease" in cats) and not _ROUTINE_BUYBACK_RE.search(t):
        imp = max(imp, 2)
    if "pledge" in cats:
        imp = max(imp, 1)
        if re.search(r"控股股東|控股股东|實際控制人|实际控制人|第一大股東|第一大股东", t):
            imp = 2
    # 须予披露交易 / 关连交易 / 主要交易 属普通以上
    if ("mna" in cats and re.search(r"須予披露|须予披露|主要交易|非常重大|關連交易|关连交易", blob)) \
       and imp == 0:
        imp = 1
    return cats, imp

def classify_us_form(f, items_i="", desc=""):
    f = (f or "").upper().strip()
    it = str(items_i or "")
    blob = f + " " + (desc or "") + " " + it
    cat = SEC_FORM_CAT.get(f, "other")
    cats = [cat]
    if f == "8-K":
        cats = []
        if re.search(r"2\.02|2\.06|4\.02|Results of Operations", blob, re.I):
            cats.append("result")
        if re.search(r"2\.01", it):
            cats.append("mna")
        if re.search(r"3\.02", it):
            cats.append("issue")
        if re.search(r"5\.02|5\.07|5\.01", it):
            cats.append("insider")
        if not cats:
            cats = ["other"]
    elif re.search(r"2\.02|Results of Operations", blob, re.I):
        cats = ["result"]
    if f in ("4", "5") and re.search(r"P - Purchase|purchase", blob, re.I):
        cats = ["increase"]
    imp = 2 if f in HIGH_FORM else (1 if f in MID_FORM else 0)
    if f in ("3", "4", "5"):
        imp = 0
    if f == "8-K":
        if re.search(r"2\.02|2\.01|2\.06|4\.02|5\.02|1\.01|1\.02|1\.03|3\.01|8\.01", it, re.I):
            imp = 2
        else:
            imp = 1
    return cats, imp

def classify_event(e):
    """按事件来源（港股 DI / 美股 SEC / A股·港股公告）分别套用准确分类与重要性，
    避免 reclassify 破坏美股 Form 分类和港股 DI 增减持方向。"""
    if e.get("k") == "di":
        di = e.get("di") or {}
        rc = str(di.get("rc") or "")
        dN = di.get("dN")
        if rc in ("1705", "1706"):
            return ["insider"], 1
        if rc in ("1305", "1306", "1307", "1308"):
            return ["pledge"], 2
        if dN not in (None, 0):
            return (["increase"] if dN > 0 else ["decrease"]), 2
        try:
            from di_codes import RC
            dirn = RC.get(rc, ("", "", 0))[2]
        except Exception:
            dirn = 0
        if dirn > 0:
            return ["increase"], 2
        if dirn < 0:
            return ["decrease"], 2
        return ["insider"], 1
    if e.get("mk") == "US":
        src = e.get("src") or ""
        m = re.match(r"^([^\[]+?)(?:\s*\[(.*)\])?$", src.strip())
        form = m.group(1).strip() if m else src.strip()
        items_i = m.group(2).strip() if (m and m.group(2)) else ""
        return classify_us_form(form, items_i, e.get("t") or "")
    return classify(e.get("t") or "", e.get("src") or "")


# ================================================================ 名录构建
def em_get(report, columns="ALL", page=1, size=500, sort=None, filt=None):
    q = {"reportName": report, "columns": columns, "pageSize": size, "pageNumber": page}
    if sort:
        q["sortColumns"], q["sortTypes"] = sort
    if filt:
        q["filter"] = filt
    return jload("https://datacenter-web.eastmoney.com/api/data/v1/get?" + urllib.parse.urlencode(q),
                 headers={"Referer": "https://quote.eastmoney.com/"})

def tencent_quotes(syms):
    """批量行情: 返回 {sym: [fields]}  ; 市值统一折算为『亿』(港币/美元/人民币原币)
    单批失败时重试并降批大小，避免一批限流导致整名录丢股票。"""
    out = {}
    i = 0
    while i < len(syms):
        chunk = syms[i:i + 60]
        ok = False
        for attempt in range(3):
            try:
                txt = http("https://qt.gtimg.cn/q=" + ",".join(chunk),
                           headers={"Referer": "https://finance.qq.com/"}).decode("gbk", "ignore")
                got = 0
                for line in txt.split(";"):
                    if '"' not in line:
                        continue
                    f = line.split('"')[1].split("~")
                    if len(f) < 50 or not f[2]:
                        continue
                    out[f[2]] = f
                    got += 1
                ok = True
                break
            except Exception:
                time.sleep(1.0 * (attempt + 1))
        if not ok:
            # 整批失败：逐个重试，仍失败就丢弃这批（宁可少几只也不能全丢）
            for s in chunk:
                try:
                    t = http("https://qt.gtimg.cn/q=" + s,
                             headers={"Referer": "https://finance.qq.com/"}).decode("gbk", "ignore")
                    for line in t.split(";"):
                        if '"' not in line:
                            continue
                        f = line.split('"')[1].split("~")
                        if len(f) >= 50 and f[2]:
                            out[f[2]] = f
                    time.sleep(0.05)
                except Exception:
                    pass
        i += 60
        time.sleep(0.15)
    return out

def mk_id(*parts):
    return "|".join(str(p) for p in parts)

def norm_date(s, fallback=""):
    """'04/12/2025 22:57' 或 '2025-12-04 22:57' → ISO；缺日期时用 fallback"""
    s = (s or "").strip()
    m = re.match(r"(\d{2})/(\d{2})/(\d{4})(?:\s+(\d{2}):(\d{2}))?", s)
    if m:
        d, mo, y, hh, mm = m.groups()
        return f"{y}-{mo}-{d}T{hh or '00'}:{mm or '00'}"
    m = re.match(r"(\d{4})-(\d{2})-(\d{2})[ T]?(\d{2})?:?(\d{2})?", s)
    if m:
        y, mo, d, hh, mm = m.groups()
        return f"{y}-{mo}-{d}T{hh or '00'}:{mm or '00'}"
    # 仅有时间
    m = re.match(r"(\d{2}):(\d{2})", s)
    if m and fallback:
        return fallback + "T" + m.group(1) + ":" + m.group(2)
    return fallback

# ---------------------------------------------------------------- A 股名录
def build_universe_a():
    rows, seen = [], set()
    # 交易日: 取最近 10 天内最新的 TRADE_DATE
    trade_date = None
    for back in range(0, 12):
        d = (TODAY - dt.timedelta(days=back)).strftime("%Y-%m-%d")
        try:
            r = em_get("RPT_VALUEANALYSIS_DET", "SECURITY_CODE,TRADE_DATE", 1, 1,
                       ("TRADE_DATE", -1), f"(TRADE_DATE='{d}')")
            if r.get("result") and r["result"]["data"]:
                trade_date = d
                break
        except Exception:
            time.sleep(0.5)
    if not trade_date:
        trade_date = TODAY.strftime("%Y-%m-%d")
    for p in range(1, 4):          # 前 1500 名足够
        try:
            r = em_get("RPT_VALUEANALYSIS_DET",
                       "SECURITY_CODE,SECURITY_NAME_ABBR,TOTAL_MARKET_CAP,SECUCODE,BOARD_NAME",
                       p, 500, ("TOTAL_MARKET_CAP", -1), f"(TRADE_DATE='{trade_date}')")
        except Exception:
            break
        data = (r.get("result") or {}).get("data") or []
        if not data:
            break
        for x in data:
            c = x["SECURITY_CODE"]
            if not c or c in seen:
                continue
            seen.add(c)
            mc = (x.get("TOTAL_MARKET_CAP") or 0) / 1e8      # 亿人民币
            mk = "SH" if str(x.get("SECUCODE", "")).endswith(".SH") else "SZ"
            if c.startswith(("8", "4", "9")):
                mk = "BJ"
            rows.append({"c": c, "n": x["SECURITY_NAME_ABBR"] or c, "e": "", "mk": "A",
                         "ex": mk, "mc": round(mc, 1), "ind": x.get("BOARD_NAME") or ""})
        time.sleep(0.25)
    rows.sort(key=lambda x: -x["mc"])
    return rows, trade_date

# ---------------------------------------------------------------- 港股名录
HK_SEED = """00700 09988 03690 00005 01299 00939 01398 00941 02318 01810 09618 09888 09999 01211 09961
00981 02628 00883 01088 02319 02020 09633 02331 06862 06618 00270 00241 01177 01093 02269 01109
00688 00016 00001 00823 02388 03968 03328 03988 00728 00762 00291 01876 01928 00027 00002 00003
00006 00012 00019 00066 01997 00388 00011 00023 02688 01044 00101 00083 01113 00868 00669 02313
01038 00087 00902 00992 01929 00386 00857 00753 00670 00696 00267 00788 01378 03993 02015 09868
09866 00020 00960 01918 01336 02601 02328 00995 00916 00836 00839 01071 01193 00358 01800
00303 00322 00363 00659 00026 00029 00034 00041 00062 00069 00135 00151 00175 00179 00293
00656 00683 00683 00636 00817 00880 00968 01099 01112 01128 01138 01186 01209 01233 01238
01288 01308 01313 01339 01347 01359 01368 01398 01415 01448 01478 01498 01513 01516 01530
01568 01579 01588 01610 01618 01628 01638 01658 01666 01668 01691 01717 01766 01772 01776
01787 01797 01800 01811 01816 01818 01821 01833 01836 01839 01866 01877 01880 01888 01898
01919 01951 01952 01963 01972 01988 01999 02001 02005 02007 02009 02013 02018 02038 02039
02057 02066 02068 02099 02128 02138 02150 02162 02171 02186 02196 02202 02208 02218 02232
02238 02255 02282 02309 02314 02319 02333 02338 02342 02356 02357 02359 02367 02369 02380
02382 02386 02388 02393 02400 02423 02600 02607 02611 02618 02628 02678 02688 02689 02699
02727 02768 02772 02777 02778 02799 02813 02858 02866 02869 02877 02880 02883 02886 02899
03301 03306 03309 03311 03319 03320 03323 03328 03331 03333 03339 03347 03360 03368 03377
03380 03383 03389 03393 03396 03398 03399 03606 03618 03633 03658 03662 03669 03681 03690
03698 03699 03800 03808 03813 03818 03833 03866 03868 03877 03886 03888 03898 03900 03903
03908 03913 03918 03933 03958 03963 03968 03969 03983 03988 03990 03993 03996 03998 06030
06049 06060 06066 06068 06078 06098 06099 06116 06127 06138 06158 06160 06169 06178 06185
06186 06196 06230 06288 06600 06601 06606 06608 06609 06616 06618 06622 06628 06633 06639
06655 06660 06666 06669 06680 06682 06689 06690 06698 06699 06806 06808 06811 06818 06820
06821 06823 06826 06828 06830 06833 06837 06839 06855 06858 06862 06865 06872 06878 06881
06882 06885 06886 06888 06889 06893 06896 06898 06908 06909 06911 06913 06919 06922 06928
06933 06936 06939 06955 06958 06963 06966 06968 06969 06978 06979 06988 06989 06990 06993
06996 06998 06999 09857 09858 09860 09863 09866 09868 09869 09878 09879 09880 09885 09886
09888 09889 09890 09896 09898 09899 09900 09901 09906 09908 09909 09911 09913 09919 09922
09923 09926 09928 09929 09930 09932 09933 09936 09939 09955 09958 09959 09960 09963 09966
09968 09969 09979 09982 09983 09985 09987 09988 09989 09992 09993 09995 09996 09997 09998
09999 80011 80016 80020 80051 80057 80068 80078 80082 80088 80100 80108 80118 80128 80138"""
HK_SEED = sorted(set(HK_SEED.split()))

def hk_stock_list():
    """东财港股正股名录：3039 只（主板 + 创业板），已剔除窝轮/牛熊证/ETF 等衍生品。
    返回 {code: {name, type, board, ind}}

    注意：东财接口偶发限流，单页失败会中断整个循环，导致名录只剩一部分
    （实测曾只拿到 0 条，港股大盘股小米直接消失）。这里对每页重试 3 次，
    单页失败只跳过该页而不是 break，保证名录完整。"""
    out = {}
    for p in range(1, 12):
        d = None
        for attempt in range(3):
            try:
                r = em_get("RPT_HKF10_INFO_SECURITYINFO",
                           "SECURITY_CODE,SECURITY_NAME_ABBR,SECURITY_TYPE,BOARD,BELONG_INDUSTRY",
                           p, 500)
                d = (r.get("result") or {}).get("data") or []
                if d:
                    break
            except Exception:
                pass
            time.sleep(1.2 * (attempt + 1))
        if not d:
            print("  [HK名录] 第 %d 页取不到，跳过" % p, flush=True)
            continue
        for x in d:
            c = (x.get("SECURITY_CODE") or "").strip()
            if not c:
                continue
            out[c] = {"n": x.get("SECURITY_NAME_ABBR") or c,
                      "tp": x.get("SECURITY_TYPE") or "",
                      "bd": x.get("BOARD") or "",
                      "ind": x.get("BELONG_INDUSTRY") or ""}
        time.sleep(0.25)
    return out


def build_universe_hk():
    lst = hk_stock_list()
    # 补充：feed 里出现过公告、但东财名录暂缺的代码（新股/退市/特殊证券）
    ev = load_feed()
    extra = set()
    for e in ev.values():
        if e.get("mk") == "HK" and e.get("c") and e["c"] not in lst:
            extra.add(e["c"])
    if extra:
        # 排除窝轮/牛熊证等衍生品（名称含「熊/购/沽/牛证/权证」或代码在 10000 以上且为衍生品）
        q0 = tencent_quotes(["hk" + c for c in sorted(extra)])
        keep = []
        for c, f in q0.items():
            nm = f[1] or ""
            if re.search(r"[牛熊购沽]|窝轮|权证|杠杆|反向|每日|指数|债|票据|基金|ETF|优先股", nm):
                continue
            keep.append(c)
        extra = set(keep)
    wl = load_watchlist()
    if wl:
        for c in (wl.get("HK") or []):
            if c and c not in lst:
                extra.add(c)
    for c in HK_SEED:
        if c not in lst:
            extra.add(c)
    codes = list(lst.keys()) + sorted(extra)
    q = tencent_quotes(["hk" + c for c in codes])
    rows = {}
    for c, f in q.items():
        try:
            mc = float(f[45])
        except Exception:
            mc = 0
        if mc <= 0:
            continue
        info = lst.get(c, {})
        rows[c] = {"c": c, "n": f[1] or info.get("n") or c, "e": f[46] or "",
                   "mk": "HK", "ex": "HK", "mc": round(mc, 1),
                   "ind": info.get("ind", ""), "cur": "HKD"}
    # 行业补充（东财港股 F10）
    try:
        prof = {}
        for p in range(1, 8):
            r = em_get("RPT_HKF10_INFO_ORGPROFILE", "SECURITY_CODE,BELONG_INDUSTRY", p, 500)
            d = (r.get("result") or {}).get("data") or []
            if not d:
                break
            for x in d:
                prof[x["SECURITY_CODE"]] = x.get("BELONG_INDUSTRY") or ""
            time.sleep(0.2)
        for c in rows:
            if not rows[c]["ind"]:
                rows[c]["ind"] = prof.get(c, "")
    except Exception:
        pass
    return sorted(rows.values(), key=lambda x: -x["mc"])

# ---------------------------------------------------------------- 美股名录
US_SEED = """AAPL MSFT NVDA AMZN GOOGL GOOG META AVGO TSLA BRK.B LLY JPM WMT V MA ORCL XOM COST JNJ HD PG
NFLX ABBV BAC CRM KO MRK AMD PEP TMO ADBE CSCO WFC LRCX ABT LIN MCD INTU QCOM TXN AMGN ISRG CAT IBM
GE VZ NOW DIS PFE UBER PM RTX SPGI AXP BKNG UNP MS GS AMAT HON T NEE SYK PLTR BLK TJX VRTX LOW TMO
MU LMT ADI SBUX MDT BSX GILD SCHW INTC CB ADP REGN KLAC PANW ETN DUK SO BMY CI ELV MDLZ ADI APH
REGN VRTX FI ADSK SNPS CDNS MRVL ABNB PYPL CRWD PANW ANET FTNT WDAY TEAM DDOG ZS OKTA MDB NET
SNOW SHOP SQ COIN HOOD MSTR ARM SMCI DELL HPQ HPE ON ASML TSM BABA PDD JD NTES BIDU TCOM LI XPEV
NIO BEKE YUMC ZTO TME FUTU TIGR HTHT EDU GDS VIPS WB MOMO YY IQ ATHM KC BILI NIU HUYA DOYU
CVX COP SLB EOG MPC PSX VLO OXY HAL EOG FANG DVN PXD HES MRO APA
BA GD NOC LHX HII TDG TXT CARR OTIS JCI ETN EMR ROK PH CMI DE PCAR URI FAST WSO GWW POOL
NKE SBUX MCD YUM CMG DRI DARDEN LULU TJX ROST BURL GPS M KSS JWN DKS BBY DG DLTR COST TGT WMT
AMT PLD CCI EQIX SPG O DLR PSA WELL AVB EQR VTR ARE BXP MAA UDR ESS CPT KIM VNO SLG
D UK D HR UNH CVS CI ELV HUM CNC MOH
T AT VZ TMUS CMCSA CHTR DIS WBD PARA NFLX FOXA NWSA OMC IPG
XOM CVX BP SHEL TTE E COP SU CNQ IMO CVE OVV AR EC
LIN APD ECL SHW PPG DD EMN ALB FCX NEM GOLD AEM WPM
"""
US_SEED = sorted(set(US_SEED.split()))
def build_universe_us():
    seed = ["us" + c for c in US_SEED]
    q = tencent_quotes(seed)
    rows = {}
    for c, f in q.items():
        try:
            mc = float(f[45])
        except Exception:
            mc = 0
        if mc <= 0:
            continue
        rows[c] = {"c": c, "n": f[1], "e": f[46] or "", "mk": "US", "ex": "US",
                   "mc": round(mc, 1), "ind": "", "cur": "USD"}
    try:
        prof = {}
        for p in range(1, 4):
            r = em_get("RPT_USF10_INFO_ORGPROFILE", "SECURITY_CODE,BELONG_INDUSTRY", p, 500)
            d = (r.get("result") or {}).get("data") or []
            if not d:
                break
            for x in d:
                prof[x["SECURITY_CODE"]] = x.get("BELONG_INDUSTRY") or ""
        for c in rows:
            rows[c]["ind"] = prof.get(c, "")
    except Exception:
        pass
    return sorted(rows.values(), key=lambda x: -x["mc"])


# ================================================================ 公告抓取: 港股 (HKEXnews)
HKX = "https://www1.hkexnews.hk"
HK_HEAD = {"Referer": "https://www1.hkexnews.hk/search/titlesearch.xhtml?lang=zh"}

def hk_search(stock_id="-1", frm=None, to=None, row=250, lang="ZH", t1="-2", title=""):
    q = {"sortDir": "0", "sortByOptions": "DateTime", "category": "0", "market": "SEHK",
         "stockId": stock_id, "documentType": "-1", "fromDate": frm, "toDate": to,
         "title": title, "searchType": "0", "t1code": t1, "t2Gcode": "-2", "t2code": "-2",
         "rowRange": row, "lang": lang}
    txt = http(HKX + "/search/titleSearchServlet.do?" + urllib.parse.urlencode(q), headers=HK_HEAD,
               timeout=45, retries=3).decode("utf-8-sig", "ignore")
    d = json.loads(txt)
    return json.loads(d.get("result") or "[]"), d.get("recordCnt", 0)

# 港交所权益披露(SFC DI)按股票抓取：DI 站点直连不稳定，用 HKEXnews 内 "Disclosure of Interests" 分类兜底
DOI_T1 = ["40200"]   # Takeovers Code - dealing disclosures / DI 相关分类

def hk_stock_map():
    """从东财港股 F10 拉 代码→stockId(港交所内部id) 不可得，改用 HKEX 活跃股票表"""
    arr = json.loads(http(HKX + "/ncms/script/eds/activestock_sehk_e.json",
                          headers={"Referer": HKX}).decode("utf-8-sig", "ignore"))
    return {x["c"]: x["i"] for x in arr}, {x["c"]: x["n"] for x in arr}

def url_hk_doc(link):
    if not link:
        return ""
    if link.startswith("http"):
        return link
    return HKX + link



def fetch_hk_stock(code, sid, frm, to):
    """单股按月分片查询（港交所接口在多日窗口下会漏数据，必须切片）"""
    out = []
    d0 = dt.date.fromisoformat(frm)
    d1 = dt.date.fromisoformat(to)
    win = d0
    while win <= d1:
        w2 = min(win + dt.timedelta(days=14), d1)
        try:
            rows, _ = hk_search(str(sid), win.strftime("%Y%m%d"), w2.strftime("%Y%m%d"), row=250, lang="ZH")
        except Exception:
            rows = []
        for x in rows:
            title = clean(x.get("TITLE") or "")
            cat = clean(x.get("LONG_TEXT") or x.get("SHORT_TEXT") or "")
            cats, imp = classify(title, cat)
            out.append({
                "id": mk_id("HK", x.get("NEWS_ID") or (code + (x.get("DATE_TIME") or ""))),
                "mk": "HK", "c": code, "t": normalize_hk_title(title),
                "dt": norm_date(x.get("DATE_TIME"), win.strftime("%Y-%m-%d")), "cat": cats, "imp": imp,
                "u": url_hk_doc(x.get("FILE_LINK")), "src": cat,
                "sz": x.get("FILE_INFO") or "", "tp": x.get("FILE_TYPE") or "",
            })
        win = w2 + dt.timedelta(days=1)
        time.sleep(0.35)
    return out

def hk_day_map(d1):
    """单日全市场公告 → {code: [row]}（港交所单次返回上限约 3000，单日不会超）"""
    r, cnt = hk_search("-1", d1.replace("-", ""), d1.replace("-", ""), row=3000, lang="ZH")
    out = {}
    for x in r:
        out.setdefault(x.get("STOCK_CODE", ""), []).append(x)
    return out

def fetch_hk_map(want, frm, to, verbose=False):
    """按日抓取全市场再按股票过滤：比逐只查询稳健（逐只查询对历史日期常返回空）"""
    out = []
    d0 = dt.date.fromisoformat(frm)
    d1 = dt.date.fromisoformat(to)
    day = d0
    while day <= d1:
        if day.weekday() < 5:
            ds = day.strftime("%Y-%m-%d")
            try:
                m = hk_day_map(ds)
            except Exception:
                m = {}
            n = 0
            for code in want:
                for x in m.get(code, []):
                    title = clean(x.get("TITLE") or "")
                    cat = clean(x.get("LONG_TEXT") or x.get("SHORT_TEXT") or "")
                    cats, imp = classify(title, cat)
                    out.append({
                        "id": mk_id("HK", x.get("NEWS_ID") or (code + (x.get("DATE_TIME") or ""))),
                        "mk": "HK", "c": code, "t": normalize_hk_title(title),
                        "dt": norm_date(x.get("DATE_TIME")), "cat": cats, "imp": imp,
                        "u": url_hk_doc(x.get("FILE_LINK")), "src": cat,
                        "sz": x.get("FILE_INFO") or "", "tp": x.get("FILE_TYPE") or "",
                    })
                    n += 1
            if verbose:
                print(f"  {ds} 全市场 {sum(len(v) for v in m.values())} 条 / 命中 {n}", flush=True)
            time.sleep(0.25)
        day += dt.timedelta(days=1)
    return out

def fetch_hk(codes_with_id, frm, to, lang="ZH"):
    """codes_with_id: [(code, stock_id)]，逐日分片拉取，返回事件"""
    out = []
    for code, sid in codes_with_id:
        try:
            rows, _ = hk_search(str(sid), frm, to, row=250, lang=lang)
        except Exception as e:
            time.sleep(0.6)
            continue
        for x in rows:
            title = clean(x.get("TITLE") or "")
            cat = clean(x.get("LONG_TEXT") or x.get("SHORT_TEXT") or "")
            cats, imp = classify(title, cat)
            out.append({
                "id": mk_id("HK", x.get("NEWS_ID") or (code + (x.get("DATE_TIME") or ""))),
                "mk": "HK", "c": code, "t": normalize_hk_title(title),
                "dt": norm_date(x.get("DATE_TIME")), "cat": cats, "imp": imp,
                "u": url_hk_doc(x.get("FILE_LINK")), "src": cat,
                "sz": x.get("FILE_INFO") or "", "tp": x.get("FILE_TYPE") or "",
            })
        time.sleep(0.28)
    return out

def normalize_hk_title(t):
    """繁体→简体（港股公告标题为繁体，统一转简体便于阅读与检索）"""
    try:
        from t2s_table import T2S
        return (t or "").translate(str.maketrans(T2S))
    except Exception:
        return t or ""

# ================================================================ A 股 (巨潮资讯)
CNINFO = "http://www.cninfo.com.cn"
CN_HEAD = {"Referer": CNINFO + "/new/commonUrl/pageOfSearch?url=disclosure/list/search",
           "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8"}

def cninfo_page(code, org, col, frm, to, pn=1):
    d = {"pageNum": pn, "pageSize": 30, "column": col, "tabName": "fulltext", "plate": "",
         "stock": f"{code},{org}" if org else "", "searchkey": "", "secdate": "",
         "tDate": "", "type": "", "isHLtitle": "true",
         "seDate": f"{frm}~{to}" if frm else ""}
    txt = http(CNINFO + "/new/hisAnnouncement/query",
               headers=CN_HEAD, data=urllib.parse.urlencode(d).encode(), timeout=45)
    return json.loads(txt.decode("utf-8", "ignore"))

CN_ORG_MAP = os.path.join(DATA, "cn_org.json")

def cn_org_lookup(code):
    """巨潮官方搜索接口取 orgId。
    注意：orgId 不是简单规律（600519→gssh0600519，但 601398→jjxt0000019、
    300750→GD165627、000333→9900005965），必须实查，否则该股公告一律返回 0 条。"""
    if os.path.exists(CN_ORG_MAP):
        try:
            m = json.load(open(CN_ORG_MAP, encoding="utf-8"))
        except Exception:
            m = {}
    else:
        m = {}
    if code in m:
        return m[code]
    org, col = cn_org(code)          # 规律兜底
    try:
        txt = http(CNINFO + "/new/information/topSearch/query", headers=CN_HEAD,
                   data=urllib.parse.urlencode({"keyWord": code, "maxNum": 10}).encode(),
                   timeout=30)
        r = json.loads(txt.decode("utf-8", "ignore"))
        for x in (r or []):
            if x.get("code") == code and x.get("orgId"):
                m[code] = x["orgId"]
                org = x["orgId"]
                break
        json.dump(m, open(CN_ORG_MAP, "w", encoding="utf-8"), ensure_ascii=False)
    except Exception:
        pass
    return org

def cn_org(code):
    """巨潮组织ID规律(仅作兜底): 沪 gssh+代码 / 深 gssz+代码 / 北 gfbj+代码"""
    if code.startswith(("6", "9")):
        return "gssh0" + code, "sse"
    if code.startswith(("4", "8")):
        return "gfbj0" + code, "bj"
    return "gssz0" + code, "szse"

def cninfo_stock(code, frm, to, maxpage=30):
    org = cn_org_lookup(code)
    col = cn_org(code)[1]
    out, seen = [], set()
    pn = 1
    while pn <= maxpage:
        d = {"pageNum": pn, "pageSize": 30, "column": col, "tabName": "fulltext",
             "isHLtitle": "true", "stock": f"{code},{org}", "searchkey": "",
             "secdate": "", "tDate": "", "type": "", "seDate": f"{frm}~{to}", "plate": ""}
        try:
            txt = http(CNINFO + "/new/hisAnnouncement/query", headers=CN_HEAD,
                       data=urllib.parse.urlencode(d).encode(), timeout=40)
            r = json.loads(txt.decode("utf-8", "ignore"))
        except Exception:
            break
        arr = r.get("announcements") or []
        if not arr:
            break
        for a in arr:
            if (a.get("secCode") or "").strip() != code:
                continue
            if a.get("announcementId") in seen:
                continue
            seen.add(a.get("announcementId"))
            out.append(a)
        tot = r.get("totalAnnouncement") or 0
        if pn * 30 >= tot:
            break
        pn += 1
        time.sleep(0.1)
    return out

def fetch_cn(codes, frm, to):
    out = []
    for code in codes:
        for a in cninfo_stock(code, frm, to):
            title = clean(a.get("announcementTitle") or "")
            cats, imp = classify(title, a.get("announcementTypeName") or "")
            try:
                dtv = dt.datetime.utcfromtimestamp(int(a.get("announcementTime")) / 1000) + dt.timedelta(hours=8)
                dts = dtv.strftime("%Y-%m-%dT%H:%M")
            except Exception:
                dts = ""
            aid = str(a.get("announcementId") or "")
            out.append({
                "id": mk_id("CN", aid or (code + title[:12])),
                "mk": "A", "c": code, "t": title, "dt": dts, "cat": cats, "imp": imp,
                "u": (CNINFO + "/new/announcement/download?bulletinId=" + aid) if aid else "",
                "src": clean(a.get("announcementTypeName") or ""),
                "sz": (str(a.get("adjunctSize") or "") + "KB") if a.get("adjunctSize") else "",
                "tp": a.get("adjunctType") or "PDF",
            })
        time.sleep(0.08)
    return out


# ================================================================ 美股 (SEC EDGAR)
SEC_HEAD = {"User-Agent": UA_SEC, "Accept-Encoding": "gzip, deflate", "Host": "www.sec.gov"}

def sec_ticker_map():
    txt = http("https://www.sec.gov/files/company_tickers.json", headers={"User-Agent": UA_SEC}).decode("utf-8")
    d = json.loads(txt)
    out = {}
    for _, v in d.items():
        out[v["ticker"].upper()] = (str(v["cik_str"]).zfill(10), v["title"])
    return out

SEC_CIK_MANUAL = {
    # SEC company_tickers.json 未收录 / ticker 已变更的公司，手工指定 CIK
    "AVB": "0000915912", "WBD": "0001437107", "HES": "0000004447",
    "EQR": "0000906107", "MRO": "0000101778", "JWN": "0000072333",
    "BRK": "0001067983", "GOOGL": "0001652044", "PXD": "0001038357",
    "IPG": "0000052713", "SQ": "0001512673",
}

def sec_cik_for(ticker, tk=None, ename=""):
    """按 ticker 取 CIK。SEC 的 company_tickers.json 只收录部分市场，
    依次尝试：手工表 → 类别后缀 → 去分隔符 → SEC 全文搜索（ticker）→ 全文搜索（英文名）。"""
    t = ticker.upper()
    if t in SEC_CIK_MANUAL:
        return (SEC_CIK_MANUAL[t], t)
    tk = tk if tk is not None else sec_ticker_map()
    if t in tk:
        return tk[t]
    for c in (t + "-A", t + "-B", t + "-C", t + "L", t[:-1] if t.endswith("L") else t):
        if c in tk:
            return tk[c]
    key = t.replace(".", "").replace("-", "")
    for k, v in tk.items():
        if k.replace(".", "").replace("-", "") == key:
            return v

    def _search(term, want_ticker):
        try:
            q = {"keys": "", "forms": "", "ciks": "", "entityName": term, "start": 0, "from": 0,
                 "size": 200, "category": "custom", "startDate": "", "endDate": "", "sortKey": "",
                 "sortOrder": "", "dateRange": "all", "type": ""}
            d = json.loads(http("https://efts.sec.gov/LATEST/search-index?" + urllib.parse.urlencode(q),
                                headers={"User-Agent": UA_SEC}).decode("utf-8"))
            best = None
            for h in d.get("hits", {}).get("hits", []):
                src = h.get("_source", {})
                for nm in (src.get("display_names") or []):
                    nm2 = re.sub(r"\s+\(CIK.*", "", nm).strip()
                    if want_ticker:
                        m = re.search(r"\(([A-Z][A-Z0-9.\-]{0,6})\)\s+\(CIK", nm)
                        if not (m and m.group(1) == want_ticker and src.get("ciks")):
                            continue
                    elif not src.get("ciks"):
                        continue
                    cik = str(src["ciks"][0]).zfill(10)
                    if re.search(r"\b(INC|CORP|CORPORATION|LTD|PLC|HOLDINGS|CO|COMPANY|GRP|"
                                 r"L\.P|N\.V|AG|SA|GROUP)\b", nm2, re.I):
                        return (cik, nm2)
                    if not best:
                        best = (cik, nm2)
            return best
        except Exception:
            return None

    def _norm_words(s):
        return set(w for w in re.findall(r"[A-Za-z]{3,}", (s or "").upper())
                   if w not in ("INC", "CORP", "THE", "AND", "LTD", "PLC", "CO", "GROUP",
                                "CORPORATION", "COMPANY", "HOLDINGS", "CLASS", "TRUST", "LP"))

    def _exact_by_name(full):
        """按公司全名精确匹配 SEC 搜索结果（归一化后完全相等）"""
        try:
            q = {"keys": "", "forms": "", "ciks": "", "entityName": full, "start": 0, "from": 0,
                 "size": 40, "category": "custom", "startDate": "", "endDate": "", "sortKey": "",
                 "sortOrder": "", "dateRange": "all", "type": ""}
            d = json.loads(http("https://efts.sec.gov/LATEST/search-index?" + urllib.parse.urlencode(q),
                                headers={"User-Agent": UA_SEC}).decode("utf-8"))
            key = re.sub(r"[^A-Za-z0-9]", "", (full or "").upper())
            for h in d.get("hits", {}).get("hits", []):
                src = h.get("_source", {})
                for nm in (src.get("display_names") or []):
                    nm2 = re.sub(r"\s+\(CIK.*", "", nm).strip()
                    if re.sub(r"[^A-Za-z0-9]", "", nm2.upper()) == key and src.get("ciks"):
                        return (str(src["ciks"][0]).zfill(10), nm2)
            return None
        except Exception:
            return None

    hit = _search(t, t)
    if hit:
        return hit
    if ename:
        # 用英文名精确匹配 SEC 的 display_names（归一化后完全相等），
        # 再用 CIK 校验：拉一次 submissions 确认公司名一致，避免张冠李戴
        got = _exact_by_name(ename)
        if got:
            cik, nm = got
            try:
                d = jload("https://data.sec.gov/submissions/CIK%s.json" % cik,
                          headers={"User-Agent": UA_SEC})
                real = (d.get("name") or "").upper()
                want = re.sub(r"[^A-Z0-9]", "", (ename or "").upper())
                gotn = re.sub(r"[^A-Z0-9]", "", real)
                if want and (want in gotn or gotn in want):
                    return (cik, real)
            except Exception:
                pass
            return (cik, nm)
    return None

# 关注度高的表单类型
SEC_FORM_CAT = {
    "8-K": "other", "10-Q": "result", "10-K": "result", "20-F": "result", "6-K": "other",
    "DEF 14A": "insider", "SC 13D": "increase", "SC 13G": "increase", "SC 13D/A": "increase",
    "SC 13G/A": "increase", "3": "insider", "4": "insider", "5": "insider",
    "S-1": "issue", "S-3": "issue", "424B4": "issue", "DEFM14A": "mna", "S-4": "mna", "SC TO-I": "buyback", "SC TO-T": "mna",
}
SEC_FORM_NAME = {
    "8-K": "重大事项", "10-Q": "季报", "10-K": "年报", "20-F": "年报(外国发行人)", "6-K": "境外发行人临时报告",
    "DEF 14A": "股东会委托书", "SC 13D": "大股东权益(积极)", "SC 13G": "大股东权益(被动)",
    "SC 13D/A": "大股东权益变更", "SC 13G/A": "大股东权益变更", "3": "内部人首次持股",
    "4": "内部人交易", "5": "内部人年度持股", "S-1": "IPO注册", "S-3": "增发注册",
    "424B4": "招股书", "DEFM14A": "并购委托书", "S-4": "并购注册", "SC TO-I": "要约回购", "SC TO-T": "要约收购",
}
# 例行/噪声表单：424B* 是招股补充文件、144 是卖出通知、FWP 是定价说明，均不入库
SEC_SKIP = {"144", "ARS", "D", "PX14A6G", "FWP", "S-8", "11-K", "SD", "TA-1",
            "TA-2", "X-17A-5", "MSD", "MA-I", "ABS-15G", "C", "D/A", "UPLOAD", "CORRESP", "IRANNOTICE",
            "424B2", "424B3", "424B4", "424B5", "424B7", "424B8", "F-1", "F-3", "F-4", "F-6",
            "F-7", "F-8", "F-9", "F-10", "F-80", "POS AM", "EFFECT", "RW", "AW", "PREC14A",
            "DEFA14A", "SC 14D9F", "SC 14D1F"}
HIGH_FORM = {"10-K", "10-Q", "8-K", "SC 13D", "SC 13D/A", "DEFM14A", "S-4", "SC TO-I", "SC TO-T"}
# 8-K 条款（Item）中文对照
SEC_ITEM = {
    "1.01": "订立重要协议", "1.02": "终止重要协议", "1.03": "破产或托管",
    "2.01": "完成收购或处置资产", "2.02": "业绩与经营结果", "2.03": "新增重大债务",
    "2.04": "触发加速赎回", "2.05": "重组成本", "2.06": "重大减值",
    "3.01": "退市或交易终止", "3.02": "未登记股权发行", "3.03": "证券持有人权利变更",
    "4.01": "会计师变更", "4.02": "前期财报不可依赖", "5.01": "控制权变更",
    "5.02": "董事与高管变动", "5.03": "公司章程修订", "5.04": "临时停牌通知",
    "5.05": "道德准则修订", "5.06": "壳公司状态变更", "5.07": "股东投票结果",
    "5.08": "股东董事提名", "6.01": "ABS信息", "7.01": "临时披露信息", "8.01": "其他事项",
    "9.01": "财务报表与附件",
}
def sec_item_text(items):
    if not items:
        return ""
    parts = []
    for it in re.findall(r"\d+\.\d+", items):
        parts.append(SEC_ITEM.get(it, it))
    return " / ".join(parts[:4])
MID_FORM = {"20-F", "6-K", "DEF 14A", "SC 13G", "SC 13G/A", "S-1", "S-3", "424B4"}

def fetch_us(ciks, frm, to):
    """ciks: [(ticker, cik10)]"""
    out = []
    for tk, cik in ciks:
        try:
            d = jload(f"https://data.sec.gov/submissions/CIK{cik}.json",
                      headers={"User-Agent": UA_SEC})
        except Exception:
            time.sleep(0.4)
            continue
        rec = d.get("filings", {}).get("recent", {})
        forms = rec.get("form", [])
        dates = rec.get("filingDate", [])
        accs = rec.get("accessionNumber", [])
        docs = rec.get("primaryDocument", [])
        descs = rec.get("primaryDocDescription", [])
        items = rec.get("items", [])
        for i, f in enumerate(forms):
            fd = dates[i] if i < len(dates) else ""
            if not fd or fd < frm or fd > to:
                continue
            f = (f or "").upper().strip()
            if f in SEC_SKIP or f.startswith("13F") or f.startswith("N-") or f.startswith("425"):
                continue
            acc = accs[i] if i < len(accs) else ""
            docn = docs[i] if i < len(docs) else ""
            items_i = items[i] if i < len(items) else ""
            accn = acc.replace("-", "")
            url = f"https://www.sec.gov/Archives/edgar/data/{int(cik)}/{accn}/{docn}" if acc and docn else \
                  f"https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK={cik}&type={urllib.parse.quote(f)}"
            cats, imp = classify_us_form(f, items_i or "", descs[i] if i < len(descs) else "")
            nm = SEC_FORM_NAME.get(f, f)
            itxt = sec_item_text(items_i)
            out.append({
                "id": mk_id("US", cik, acc or f + fd),
                "mk": "US", "c": tk,
                "t": nm + ((" · " + itxt) if itxt else ((" · " + descs[i]) if (i < len(descs) and descs[i]) else "")),
                "dt": fd + "T16:00", "cat": cats, "imp": imp, "u": url,
                "src": f + (f" [{items_i}]" if items_i else ""), "sz": "", "tp": "HTML",
            })
        time.sleep(0.22)
    return out


# ================================================================ 抓取编排
FEED = os.path.join(DATA, "feed.jsonl.gz")
UNIV = os.path.join(DATA, "universe.json")
# 用户自定义重点池（页面编辑后同步到这里）；云端 DI 抓取与 universe.top 都读它
WATCHLIST = os.path.join(DATA, "watchlist.json")

def load_watchlist():
    """读取自定义重点池。缺失/损坏时返回 None，走默认的市值前 50。"""
    try:
        w = json.load(open(WATCHLIST, encoding="utf-8"))
        if all(isinstance(w.get(k), list) for k in ("A", "HK", "US")) and any(w.get(k) for k in ("A", "HK", "US")):
            return w
    except Exception:
        pass
    return None
EVENTS = os.path.join(DATA, "events.js")

def load_feed():
    ev = {}
    if os.path.exists(FEED):
        opener = gzip.open if FEED.endswith(".gz") else open
        with opener(FEED, "rt", encoding="utf-8") as f:
            for line in f:
                line = line.strip()
                if not line:
                    continue
                try:
                    o = json.loads(line)
                    ev[o["id"]] = o
                except Exception:
                    pass
    return ev

def save_feed(ev):
    """feed 用 gzip 存储：文本体积约为原来的 1/5"""
    tmp = FEED + ".tmp"
    with gzip.open(tmp, "wt", encoding="utf-8") as f:
        for o in ev.values():
            f.write(json.dumps(o, ensure_ascii=False, separators=(",", ":")) + "\n")
    os.replace(tmp, FEED)

MARK = os.path.join(DATA, "state.json")
def load_state():
    if os.path.exists(MARK):
        try:
            return json.load(open(MARK, encoding="utf-8"))
        except Exception:
            pass
    return {}

def save_state(st):
    json.dump(st, open(MARK, "w", encoding="utf-8"), ensure_ascii=False, indent=1)

def parallel(fn, items, workers=8):
    from concurrent.futures import ThreadPoolExecutor
    if not items:
        return []
    res = []
    with ThreadPoolExecutor(max_workers=workers) as ex:
        for r in ex.map(fn, items):
            if r:
                res += r
    return res

def iso(d):
    return d.strftime("%Y-%m-%d")

def run_update(market, days=7, codes=None, verbose=True):
    """market: A / HK / US"""
    st = load_state()
    uni = json.load(open(UNIV, encoding="utf-8"))
    lst = uni[market]["all"]
    if codes:
        want = set(codes)
        lst = [x for x in lst if x["c"] in want]
    key = "last_" + market
    today = TODAY
    # 增量窗口：从上次成功日期往前推 1 天（补齐时差/延迟），首次用 days
    last = st.get(key)
    if last:
        frm = dt.date.fromisoformat(last) - dt.timedelta(days=1)
    else:
        frm = today - dt.timedelta(days=days)
    if frm > today:
        frm = today - dt.timedelta(days=1)
    if verbose:
        print(f"[{market}] 窗口 {iso(frm)} → {iso(today)}  股票 {len(lst)}", flush=True)

    ev = load_feed()
    before = len(ev)

    if market == "A":
        # 逐只并发
        def one(x):
            try:
                return fetch_cn([x["c"]], iso(frm), iso(today))
            except Exception:
                return []
        got = parallel(one, lst, workers=10)
    elif market == "HK":
        sid, _ = hk_stock_map()
        pairs = [(x["c"], sid.get(x["c"])) for x in lst if sid.get(x["c"])]
        got = []
        BATCH = 60
        for i in range(0, len(pairs), BATCH):
            chunk = pairs[i:i + BATCH]
            def one(p):
                try:
                    return fetch_hk_stock(p[0], p[1], iso(frm), iso(today))
                except Exception:
                    return []
            got += parallel(one, chunk, workers=2)
            # 每批落盘，避免长任务中断丢进度
            ev = load_feed()
            for e in got:
                if e["id"] not in ev:
                    e["fi"] = today.isoformat()
                ev[e["id"]] = e
            save_feed(ev)
            if verbose:
                print(f"[{market}] 已完成 {min(i+BATCH, len(pairs))}/{len(pairs)} 只，库内 {len(ev)} 条", flush=True)
    else:
        tk = sec_ticker_map()
        pairs = []
        for x in lst:
            base = x["c"].split(".")[0].upper()
            hit = sec_cik_for(base, tk, x.get("e") or "")
            if hit:
                pairs.append((base, hit[0]))
        def one(p):
            try:
                return fetch_us([p], iso(frm), iso(today))
            except Exception:
                return []
        got = parallel(one, pairs, workers=5)

    for e in got:
        old = ev.get(e["id"])
        if old:
            # 保留首次入库时间与已生成的摘要，避免重复抓取时丢失摘要
            e["fi"] = old.get("fi") or today.isoformat()
            if old.get("sm") and not e.get("sm"):
                e["sm"] = old["sm"]
            if old.get("di") and not e.get("di"):
                e["di"] = old["di"]
        else:
            e["fi"] = today.isoformat()
        ev[e["id"]] = e
    save_feed(ev)
    st[key] = iso(today)
    save_state(st)
    if verbose:
        print(f"[{market}] 新增 {len(got)} 条 / 净增 {len(ev)-before} 条，库内共 {len(ev)} 条", flush=True)
    return len(got)

def build_universe(verbose=True):
    a, td = build_universe_a()
    hk = build_universe_hk()
    us = build_universe_us()
    # 美股代码统一成裸 Ticker 显示
    for x in us:
        x["c"] = x["c"].split(".")[0]
    wl = load_watchlist()
    def top_of(mk, arr):
        if wl:
            want = [c for c in wl[mk] if c]
            have = {x["c"] for x in arr}
            # 只取仍在名录内的代码，保持用户编辑的顺序；不再用市值前 50 补齐
            return [c for c in want if c in have]
        return [x["c"] for x in arr[:50]]
    u = {
        "asof": TODAY.isoformat(),
        "aTradeDate": td,
        "A": {"name": "A股", "all": a, "top": top_of("A", a), "cur": "CNY"},
        "HK": {"name": "港股", "all": hk, "top": top_of("HK", hk), "cur": "HKD"},
        "US": {"name": "美股", "all": us, "top": top_of("US", us), "cur": "USD"},
    }
    if wl:
        for mk in ("A", "HK", "US"):
            have = {x["c"] for x in u[mk]["all"]}
            u[mk]["top"] = [c for c in (wl.get(mk) or []) if c in have]
    json.dump(u, open(UNIV, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    if verbose:
        print(f"名录: A {len(a)} / HK {len(hk)} / US {len(us)}  写到 {UNIV}", flush=True)
    return u

def absorb_orphans(verbose=True):
    """把重点池中缺失的代码（如接口偶发漏掉的蓝筹 00939/02319）补进 universe，
    避免把港股上万只窝轮/牛熊证/债券代码混入正股名录。"""
    u = json.load(open(UNIV, encoding="utf-8"))
    known = {mk: {x["c"] for x in u[mk]["all"]} for mk in ("A", "HK", "US")}
    orp = {}
    wl = load_watchlist()
    if wl:
        for mk in ("A", "HK", "US"):
            for c in (wl.get(mk) or []):
                if c and c not in known[mk]:
                    orp[(mk, c)] = 1
    if not orp:
        if verbose:
            print("重点池名录外代码: 0", flush=True)
        return 0
    # A / HK 用腾讯行情补名称与市值
    q = {}
    syms = []
    for (mk, c) in orp:
        if mk == "A":
            syms.append(("sh" if c[0] == "6" else ("bj" if c[0] in "48" else "sz")) + c)
        elif mk == "HK":
            syms.append("hk" + c)
    if syms:
        res = tencent_quotes(syms)
        for s, f in res.items():
            q[s.lower()] = f
    for (mk, c), n in orp.items():
        nm, mc, ind = c, None, ""
        if mk == "A":
            f = q.get(c.lower()) or q.get((("sh" if c[0] == "6" else ("bj" if c[0] in "48" else "sz")) + c).lower())
            if f:
                nm = clean(f[1]) or c
                try:
                    mc = round(float(f[45]), 1) if f[45] else None
                except Exception:
                    mc = None
        elif mk == "HK":
            f = q.get(c.lower()) or q.get(("hk" + c).lower())
            if f:
                nm = clean(f[1]) or c
                try:
                    mc = float(f[45]) if f[45] else None
                except Exception:
                    mc = None
        u[mk]["all"].append({"c": c, "n": nm, "e": "", "mk": mk, "ex": "", "mc": mc, "ind": ind})
    json.dump(u, open(UNIV, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    if verbose:
        print(f"名录外代码补入: {len(orp)} 只 -> {UNIV}", flush=True)
    return len(orp)

def pack(min_days=14, quota=None, cap=60000):
    """把 feed 压成前端数组；按市场分配配额，保证三地都不被某一大市场挤掉。
    重要性分层保留：重要/普通条目优先，常规条目（含 Form 3/4/5 内部人交易、
    港股月报表等噪声）按份额抽稀，避免淹没真正的重大公告。"""
    u = json.load(open(UNIV, encoding="utf-8"))
    ev = load_feed()
    cutoff = (TODAY - dt.timedelta(days=min_days)).isoformat()
    if quota is None:
        quota = {"A": 20000, "HK": 15000, "US": 8000}

    def keep(e):
        if (e.get("dt") or "")[:10] < cutoff:
            return False
        src = (e.get("src") or "")
        # 例行文件：月报表（不含回购）、ESG 报告等噪声直接丢弃
        if re.search(r"月報表|月报表|Monthly Return|年報|Annual Report|中報|Interim Report|"
                     r"季報|季度報告|環境.*環境.*報告|ESG|可持續發展", src, re.I) \
           and "buyback" not in (e.get("cat") or []):
            return False
        # 港股纯噪声：ETF/杠杆产品每日交易资料、衍生权证与牛熊证上市文件。
        # 这类文件在港股占了 8 万条以上，会把真正的公司公告挤出配额。
        if re.search(r"交易所買賣基金的交易資料|交易所买卖基金的交易资料|"
                     r"槓桿及反向產品的交易資料|杠杆及反向产品的交易资料|"
                     r"補充上市文件\s*－\s*(衍生權證|牛熊證)|"
                     r"補充上市文件\s*-\s*(衍生權證|牛熊證)|"
                     r"發行公告\s*－\s*(衍生權證|牛熊證)", src):
            return False
        return True

    def is_routine(e):
        """常规条目：美股 Form 3/4/5 内部人交易、SC 13G 之类，单股占比过大会淹没重点。
        注意：回购类（翌日披露报表-股份购回）绝对不算常规——小米、腾讯的回购公告
        动辄上百条，如果按常规抽稀，最重要的回购信号会被丢掉。"""
        if e.get("imp", 0) >= 1:
            return False
        if set(e.get("cat") or []) & {"buyback", "increase", "decrease", "mna"}:
            return False
        src = (e.get("src") or "")
        return bool(re.match(r"^(3|4|5)\b", src)) or src.startswith("SCHEDULE")

    picked = []
    for mk, q in quota.items():
        rs = [e for e in ev.values() if e.get("mk") == mk and keep(e)]
        rs.sort(key=lambda x: x.get("dt") or "", reverse=True)
        key = [e for e in rs if not is_routine(e)]
        rou = [e for e in rs if is_routine(e)]

        per = {}
        for e in key:
            per.setdefault(e.get("c"), []).append(e)
        # 每只股票内部也按时间降序，保底时取最新的
        for c in per:
            per[c].sort(key=lambda x: x.get("dt") or "", reverse=True)

        # 两级发放：先大市值（>=1000 亿）足额 60 条，剩余配额再按
        # 中小市值「同等份额」摊分。这样既能保证龙头公司完整，又不会
        # 因为 A 股 1337 只中盘股、港股 2395 只小盘股把配额吃光。
        mc = {x["c"]: (x.get("mc") or 0) for x in u[mk]["all"]}
        big = [c for c in per if (mc.get(c) or 0) >= 1000]
        big.sort(key=lambda c: -(mc.get(c) or 0))
        must, seen = [], set()
        BIG_N = 60
        for c in big:
            take = per[c][:BIG_N]
            must += take
            seen.update(e.get("id") for e in take)

        # 中小市值：按剩余配额均摊，每只至少 6 条、最多 30 条
        small = [c for c in per if c not in set(big)]
        small.sort(key=lambda c: -(mc.get(c) or 0))
        left = max(0, q - len(must))
        # 预留 12% 给全局日期回填，保证近期公告不漏
        share = int(left * 0.88 / max(1, len(small))) if small else 0
        share = max(6, min(30, share))
        for c in small:
            if len(must) >= int(q * 0.88):
                break
            take = per[c][:share]
            must += take
            seen.update(e.get("id") for e in take)

        rest = [e for e in key if e.get("id") not in seen]
        n_rou = min(len(rou), int(q * 0.25))
        n_key = min(len(rest), q - len(must) - n_rou)
        n_rou = min(len(rou), q - len(must) - n_key)
        chunk = must + rest[:max(0, n_key)] + rou[:max(0, n_rou)]
        if len(chunk) > q:
            chunk = chunk[:q]
        picked += chunk
        if len(key) + len(rou) < q:
            print("  [%s] 实际可用 %d 条 < 配额 %d" % (mk, len(key) + len(rou), q), flush=True)
    picked.sort(key=lambda x: x.get("dt") or "", reverse=True)
    if len(picked) > cap:
        picked = picked[:cap]

    # 列名不能重名：k 已用于「分类」，来源另用 g，摘要用 x
    # i=id m=市场 c=代码 t=标题 d=时间 k=分类 p=重要性 u=链接 s=来源说明 g=来源标记 x=摘要
    cols = ["i", "m", "c", "t", "d", "k", "p", "u", "s", "g", "x"]
    # URL 前缀字典压缩：三类公告源前缀高度固定，抽出来可省掉约 4MB
    UPRE = [
        "http://www.cninfo.com.cn/new/announcement/download?bulletinId=",
        "https://www1.hkexnews.hk/listedco/listconews/sehk/",
        "https://www.sec.gov/Archives/edgar/data/",
    ]
    arr = []
    for e in picked:
        d = (e.get("dt") or "")          # 2026-12-04T17:25
        ds = d[:10].replace("-", "") + (d[11:16].replace(":", "") if len(d) >= 16 else "0000")
        url = e.get("u") or ""
        for pi, p in enumerate(UPRE):
            if url.startswith(p):
                url = "%d|%s" % (pi, url[len(p):])   # 0|1225707267 之类
                break
        arr.append([e["id"], e["mk"], e["c"], e["t"], ds,
                    ",".join(e.get("cat") or []), e.get("imp", 0),
                    url, (e.get("src") or "")[:30],
                    e.get("k") or "",                     # g: 来源标记（di = 权益披露）
                    (e.get("sm") or "")[:150]])           # x: 核心内容摘要
    comp = {"asof": u["asof"], "aTradeDate": u.get("aTradeDate"), "cols": cols,
            "upre": UPRE, "rows": arr, "markets": {}}

    # 实时抓取所需的检索 id：A 股巨潮 orgId / 港交所 stockId / SEC CIK。
    # 前端「单只查询」点击后按这些 id 直接调源站接口实时抓一年数据。
    ids = {"A": {}, "HK": {}, "US": {}}
    try:
        orgp = os.path.join(DATA, "cn_org.json")
        if os.path.exists(orgp):
            ids["A"] = json.load(open(orgp, encoding="utf-8"))
    except Exception:
        pass
    try:
        ids["HK"] = hk_stock_map()[0]
    except Exception:
        pass
    try:
        tkm = sec_ticker_map()
        tkm.update({k: (v, k) for k, v in SEC_CIK_MANUAL.items()})
    except Exception:
        tkm = {}
    for x in u["US"]["all"]:
        hit = tkm.get(x["c"])
        if hit:
            ids["US"][x["c"]] = hit[0] if isinstance(hit, tuple) else hit

    # 港交所 DI 的 sid 映射（重点池）：cache/di_sid.json 由 fetch_hk_di_inc 运行时保存。
    # 有了它前端抓 DI 可跳过 POST 检索入口，直接走 GET 列表页。
    di_sid = {}
    try:
        dsid_p = os.path.join(DATA, "cache", "di_sid.json")
        if os.path.exists(dsid_p):
            di_sid = json.load(open(dsid_p, encoding="utf-8"))
    except Exception:
        pass

    for mk in ("A", "HK", "US"):
        # 全量下发名录：截断会导致 900 名之后的股票搜不到
        # （A 股 1500 只 / 港股 3195 只，原先各只下发 900 只）
        comp["markets"][mk] = {
            "name": u[mk]["name"], "cur": u[mk]["cur"], "top": u[mk]["top"],
            "all": [[x["c"], x["n"], x["mc"], x.get("ind") or "",
                     ids[mk].get(x["c"]) or ""] for x in u[mk]["all"]],
            "nAll": len(u[mk]["all"]),
        }
    # 注：每只股票的检索 ID 已随 markets[mk].all[i][4] 下发，不再冗余写入 comp["ids"]/diSid（省 ~400KB）
    js = "window.ANN_DATA=" + json.dumps(comp, ensure_ascii=False, separators=(",", ":")) + ";"
    open(EVENTS, "w", encoding="utf-8").write(js)
    from collections import Counter
    print(f"打包: {len(arr)} 条 {dict(Counter(x[1] for x in arr))} → {len(js)/1024/1024:.1f} MB", flush=True)
    return len(arr)


def merge_shard(path):
    """把分片文件合并进 feed（按 id 去重）。用于 fetch_*_shard / fetch_hk_day 的产物。"""
    if not path or not os.path.exists(path):
        print("分片文件不存在:", path)
        return 0
    ev = load_feed()
    before = len(ev)
    n = 0
    # 逐行按 bytes 读：抓取过程中网络抖动可能在 UTF-8 多字节字符中间断开，
    # 产生半截行。用 text 模式读会让整个文件的解码直接抛异常，
    # 改为按字节读、只在行首做 errors='ignore'，坏行跳过即可。
    nbad = 0
    with open(path, "rb") as f:
        for raw in f:
            raw = raw.strip()
            if not raw:
                continue
            try:
                line = raw.decode("utf-8", "ignore")
                o = json.loads(line)
            except Exception:
                nbad += 1
                continue
            old = ev.get(o.get("id"))
            if old is None:
                n += 1
            else:
                if old.get("fi") and not o.get("fi"):
                    o["fi"] = old["fi"]
                if old.get("sm") and not o.get("sm"):
                    o["sm"] = old["sm"]
                if old.get("di") and not o.get("di"):
                    o["di"] = old["di"]
            ev[o["id"]] = o
    save_feed(ev)
    print(f"合并 {path}: 新增 {n} 条，库内 {before} → {len(ev)}"
          + (f"（跳过 {nbad} 条损坏行）" if nbad else ""))
    return n


if __name__ == "__main__":
    import argparse
    ap = argparse.ArgumentParser()
    ap.add_argument("cmd", choices=["universe", "update", "pack", "all", "merge-shard", "reclassify", "absorb-orphans"])
    ap.add_argument("--market", default="")
    ap.add_argument("--days", type=int, default=7)
    ap.add_argument("--file", default="")
    a = ap.parse_args()
    if a.cmd == "universe":
        build_universe()
    elif a.cmd == "update":
        for m in (a.market.split(",") if a.market else ["A", "HK", "US"]):
            run_update(m, days=a.days)
        pack()
    elif a.cmd == "merge-shard":
        merge_shard(a.file)
    elif a.cmd == "reclassify":
        ev = load_feed()
        ch = 0
        for e in ev.values():
            cats, imp = classify_event(e)
            if e.get("cat") != cats or e.get("imp") != imp:
                e["cat"], e["imp"] = cats, imp
                ch += 1
        print(f"重分类: {len(ev)} 条，{ch} 条被更新")
        save_feed(ev)
    elif a.cmd == "absorb-orphans":
        absorb_orphans()
    elif a.cmd == "pack":
        pack()
    else:
        build_universe()
        for m in ("HK", "US", "A"):
            run_update(m, days=120)
        pack()
