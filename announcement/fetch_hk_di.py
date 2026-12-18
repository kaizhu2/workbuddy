#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""港交所「披露权益」(SFC Disclosure of Interests, DI) 抓取器。

与 HKEXnews 公告是**两套完全不同的系统**：
  公告  → www1.hkexnews.hk（公司公告，自愿 + 法定披露）
  DI    → di.hkex.com.hk（大股东 / 董事 / 最高行政人员持股权益变动申报）

站点特性（实测，都踩过）：
  1. 只能按「股份代号 或 公司名」检索。空条件会把搜索表单退回首页并提示
     "請輸入股份代號或名稱"，**拿不到"当日全市场"列表**——只能逐只查。
  2. 检索入口 NSSrchCorp.aspx 是 ASP.NET WebForms，必须带 __VIEWSTATE /
     __EVENTVALIDATION POST；返回页里才有 sid（上市公司内部 ID）。
  3. 真正结果表在 NSAllFormList.aspx?sa2=an&sid=..&sd=..&ed=..，GET 可取，
     pg 分页，单页 100 条，lblRecCount 给出总条数。
  4. 列表页「買入／賣出或涉及的股份數目 / 持有權益的股份數目」是**绝对值**，
     不带正负号；光看这两列无法判断增持还是减持（BlackRock 的 1313/1314
     正好相反）。正确做法是取「緊接在有關事件之前 / 之後的股份總數」做差，
     这两个数在明细页 NSForm2/NSForm3A 里。
  5. 好倉(L) 与淡倉(S) 是两条线，摘要只讲好倉，淡仓单独标注。

流程：POST 搜索拿 sid → GET 列表 → GET 明细页补齐变动前后 → 生成一句话摘要。
"""
import os, re, sys, json, time, random, datetime as dt
import urllib.parse
import html as H

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_data as B
from di_codes import RC

BASE = "https://di.hkex.com.hk/di/"
ENTRY = BASE + "NSSrchCorp.aspx?src=MAIN&lang=ZH"

_TD = re.compile(r'<td[^>]*class="tbCell"[^>]*>(.*?)</td>', re.S | re.I)
_NUM = re.compile(r"-?[\d,]+(?:\.\d+)?")

# 表示"转仓 / 权益性质改变"而非买卖的原因码：动作词直接取代号表
LED_RC = {"1312": +1, "1314": +1, "1313": -1, "1402": 0, "1502": +1}
TRANSFER_RC = {"1301", "1303", "1304", "1305", "1306", "1307", "1308",
               "1309", "1310", "1312", "1313", "1314", "1315", "1316",
               "1701", "1702", "1705", "1706", "1710", "1711"}


def _txt(s):
    s = re.sub(r"<br\s*/?>", "|", s or "")
    s = re.sub(r"<[^>]+>", "", s)
    s = H.unescape(s).replace("\xa0", " ")
    return s.strip()


def _num(s):
    if s is None:
        return None
    m = _NUM.search(str(s).replace(" ", ""))
    if not m:
        return None
    try:
        return float(m.group(0).replace(",", ""))
    except Exception:
        return None


def fmt_qty(q):
    """股数口语化：1.07亿股 / 12.3万股 / 3,358股"""
    if q is None:
        return "—"
    a = abs(q)
    sign = "-" if q < 0 else ""
    if a >= 1e8:
        return "%s%.2f亿股" % (sign, a / 1e8)
    if a >= 1e4:
        return "%s%.1f万股" % (sign, a / 1e4)
    return "%s%s股" % (sign, "{:,}".format(int(a)))


def fmt_money(v):
    if not v:
        return ""
    if v >= 1e8:
        return "%.2f亿" % (v / 1e8)
    if v >= 1e4:
        return "%.1f万" % (v / 1e4)
    return "%.0f" % v


class DI:
    """一个实例内复用 sid 缓存，避免重复 POST 检索入口。"""

    def __init__(self, verbose=False, detail=True):
        self.sid = {}
        self.v = verbose
        self.detail = detail
        self.hid = {}
        self._refresh()

    # ---------------------------------------------------------------- 会话
    def _refresh(self):
        h = B.http(ENTRY).decode("utf-8", "ignore")
        def g(n):
            m = re.search(r'name="%s"[^>]*value="([^"]*)"' % n, h)
            return m.group(1) if m else ""
        self.hid = {"__VIEWSTATE": g("__VIEWSTATE"),
                    "__VIEWSTATEGENERATOR": g("__VIEWSTATEGENERATOR"),
                    "__EVENTVALIDATION": g("__EVENTVALIDATION")}

    def lookup(self, code):
        """股份代号 → (sid, corpn_enc, 法团名)。找不到返回 None。"""
        code = str(code).strip()
        if code in self.sid:
            return self.sid[code]
        today = dt.date.today()
        frm = today - dt.timedelta(days=10)
        data = dict(self.hid)
        data.update({
            "__EVENTTARGET": "", "__EVENTARGUMENT": "",
            "txtStockCode": code.zfill(5), "txtCorpName": "",
            "ddlStartDateDD": "%02d" % frm.day, "ddlStartDateMM": "%02d" % frm.month,
            "ddlStartDateYYYY": str(frm.year),
            "ddlEndDateDD": "%02d" % today.day, "ddlEndDateMM": "%02d" % today.month,
            "ddlEndDateYYYY": str(today.year), "TOP": "", "cmdSearch": "Search",
        })
        h = None
        for attempt in range(3):
            try:
                h = B.http(ENTRY, data=urllib.parse.urlencode(data).encode(),
                           headers={"Content-Type": "application/x-www-form-urlencoded",
                                    "Referer": ENTRY}).decode("utf-8", "ignore")
                break
            except Exception:
                if attempt == 2:
                    self.sid[code] = None
                    return None
                time.sleep(2 + attempt * 2)
        m = re.search(r'NSAllFormList\.aspx\?sa2=an&sid=(\d+)&corpn=([^&"]+)', h or "")
        if not m:
            self.sid[code] = None
            return None
        nm = re.search(r'<td class="tbCell"[^>]*>\s*%s.*?</td>\s*<td[^>]*>(.*?)</td>'
                       % re.escape(code.zfill(5)), h, re.S)
        name = _txt(nm.group(1)) if nm else ""
        hit = (m.group(1), m.group(2), name)
        self.sid[code] = hit
        return hit

    # ---------------------------------------------------------------- 列表
    def list_forms(self, code, frm, to, maxpage=10):
        """某只股票在 [frm,to] 内的「所有披露權益通知」原始行。"""
        hit = self.lookup(code)
        if not hit:
            return []
        sid, corpn, _ = hit
        sd = frm.strftime("%d/%m/%Y")
        ed = to.strftime("%d/%m/%Y")
        rows, seen, total = [], set(), None
        for pg in range(1, maxpage + 1):
            u = (BASE + "NSAllFormList.aspx?sa2=an&sid=%s&corpn=%s&sd=%s&ed=%s&cid=0&sa1=cl"
                 "&scsd=%s&sced=%s&sc=%s&src=MAIN&lang=ZH&g_lang=zh-HK&pg=%d"
                 % (sid, corpn, urllib.parse.quote(sd), urllib.parse.quote(ed),
                    urllib.parse.quote(sd, safe=""), urllib.parse.quote(ed, safe=""),
                    str(code).zfill(5), pg))
            try:
                h = B.http(u).decode("utf-8", "ignore")
            except Exception:
                break
            if total is None:
                m = re.search(r'id="lblRecCount">(\d+)', h)
                total = int(m.group(1)) if m else 0
            body = h[h.find('id="grdPaging"'):]
            if "</table>" in body:
                body = body[:body.find("</table>")]
            nrows = 0
            for tr in re.findall(r"<tr[^>]*>(.*?)</tr>", body, re.S | re.I):
                tds = _TD.findall(tr)
                if len(tds) < 8:
                    continue
                fid = _txt(tds[0]).split("|")[0].strip()
                if not fid or fid in seen:
                    continue
                seen.add(fid)
                nrows += 1
                rows.append(self._row(fid, tds, str(code).zfill(5)))
            if nrows == 0 or (total and len(rows) >= total):
                break
            time.sleep(0.15)
        return rows

    def _row(self, fid, tds, code):
        who = _txt(tds[1]).split("|")[0].strip()
        rc_raw = _txt(tds[2])
        m = re.search(r"(\d{3,5})", rc_raw)
        rc = m.group(1) if m else ""
        pool = "S" if "(S)" in rc_raw else ("P" if "(P)" in rc_raw else "L")
        qty = _num(_txt(tds[3]).split("|")[0])
        price_txt = _txt(tds[4])
        price = _num(price_txt)
        hold_raw = [x for x in _txt(tds[5]).split("|") if x.strip()]
        hold, hold_s = None, None
        if hold_raw:
            hold = _num(hold_raw[0])
            if len(hold_raw) > 1:
                hold_s = _num(hold_raw[1])
        pct_raw = [x for x in _txt(tds[6]).split("|") if x.strip()]
        pct = _num(pct_raw[0]) if pct_raw else None
        pct_s = _num(pct_raw[1]) if len(pct_raw) > 1 else None
        dtxt = _txt(tds[7]).split("|")[0]
        d = ""
        m = re.match(r"(\d{2})/(\d{2})/(\d{4})", dtxt)
        if m:
            d = "%s-%s-%s" % (m.group(3), m.group(2), m.group(1))
        form = "NSForm2.aspx" if fid.startswith("CS") else "NSForm3A.aspx"
        return {"fid": fid, "who": who, "rc": rc, "pool": pool, "qty": qty,
                "price": price, "priceTxt": price_txt.strip(),
                "hold": hold, "holdS": hold_s, "pct": pct, "pctS": pct_s,
                "date": d, "code": code,
                "url": BASE + form + "?fn=" + fid + "&lang=ZH&g_lang=zh-HK"}

    # ---------------------------------------------------------------- 明细
    def detail_of(self, row):
        """取明细页「事件前 / 事件后」持股，补出真实变动幅度。"""
        h = None
        for i in range(2):
            try:
                h = B.http(row["url"]).decode("utf-8", "ignore")
                break
            except Exception:
                time.sleep(1.5 + i)
        if not h:
            return None
        t = re.sub(r"<script.*?</script>", " ", h, flags=re.S | re.I)
        t = re.sub(r"<[^>]+>", "|", t)
        t = H.unescape(t).replace("\xa0", " ")
        t = re.sub(r"[ \t\r\n]+", " ", t)

        def blk(key):
            i = t.find(key)
            if i < 0:
                return None
            seg = t[i:i + 400]
            # 好倉|1,068,726,254|5.01
            m = re.search(r"好倉\|+\s*([\d,]+)\|+\s*([\d.]+)", seg)
            return m.groups() if m else None

        pre = blk("緊接在有關事件之前的股份總數")
        post = blk("緊接在有關事件之後的股份總數")
        if not pre or not post:
            return None
        pre_n, pre_p = _num(pre[0]), _num(pre[1])
        post_n, post_p = _num(post[0]), _num(post[1])
        iss = None
        m = re.search(r"該類別的已發行股份的數目\|:\|\s*\|*([\d,]+)", t)
        if m:
            iss = _num(m.group(1))
        return {"preN": pre_n, "preP": pre_p, "postN": post_n, "postP": post_p,
                "dN": (post_n - pre_n) if (pre_n is not None and post_n is not None) else None,
                "dP": round(post_p - pre_p, 2) if (pre_p is not None and post_p is not None) else None,
                "issued": iss}


# ---------------------------------------------------------------- 摘要生成
def summarize(row, det=None):
    """一句话讲清：谁、做了什么、变动多少、结果持股多少。
    例：BlackRock 减持 2,438 万股，持股 5.01% → 4.97%"""
    who = row["who"] or "股东"
    act_word, act_desc, dirn = RC.get(row["rc"], ("权益变动", "", 0))
    dN = det.get("dN") if det else None
    dP = det.get("dP") if det else None
    preP = det.get("preP") if det else None
    postP = det.get("postP") if det else None
    pct = postP if postP is not None else row["pct"]
    q = dN if dN not in (None, 0) else row["qty"]

    led = LED_RC.get(row["rc"], 0)          # 证券借贷：借出/收回属技术性增减
    if row["rc"] in TRANSFER_RC:
        act = act_word                      # 转仓/保证权益等，用官方原因词
    elif dN is not None and dN != 0:
        act = "增持" if dN > 0 else "减持"
    elif led > 0:
        act = "增持"
    elif led < 0:
        act = "减持"
    elif dirn > 0:
        act = "增持"
    elif dirn < 0:
        act = "减持"
    else:
        act = act_word

    seg = []
    seg.append("%s %s" % (act, fmt_qty(abs(q))) if q else act)
    if preP is not None and postP is not None and dP is not None and abs(dP) >= 0.005:
        seg.append("%.2f%% → %.2f%%" % (preP, postP))
    elif pct is not None:
        seg.append("现持股 %.2f%%" % pct)
    if row["price"] and q:
        seg.append("均价 HK$%s" % ("%.3f" % row["price"] if row["price"] < 100 else "%.2f" % row["price"]))
        if dN:
            seg.append("涉资约 %s 港元" % fmt_money(abs(dN) * row["price"]))
    txt = "%s %s" % (who, "，".join(seg))
    if preP is not None and postP is not None and preP >= 5 > postP:
        txt += "（跌破 5% 披露线）"
    elif preP is not None and postP is not None and postP >= 5 > preP:
        txt += "（升穿 5% 披露线）"
    elif preP is not None and postP is not None and preP < 5 <= postP:
        txt += "（升至 5% 以上）"
    if row.get("pctS"):
        txt += "；淡仓 %.2f%%" % row["pctS"]
    return txt


def to_events(rows, di=None, corp="", want_detail=True):
    """DI 行 → feed 事件。标题即结论；di 字段供前端做结构化展示。"""
    out = []
    for r in rows:
        det = di.detail_of(r) if (want_detail and di is not None) else None
        if want_detail and det is None and di is not None:
            time.sleep(0.4)
            det = di.detail_of(r)
        title = summarize(r, det)
        dN = det["dN"] if det else None
        rc = str(r["rc"] or "")
        _, _, dirn = RC.get(rc, ("", "", 0))
        if rc in ("1705", "1706"):
            cats, imp = ["insider"], 1
        elif rc in ("1305", "1306", "1307", "1308"):
            cats, imp = ["pledge"], 2
        elif dN not in (None, 0):
            cats, imp = (["increase"] if dN > 0 else ["decrease"]), 2
        elif dirn > 0:
            cats, imp = ["increase"], (2 if det is not None else 1)
        elif dirn < 0:
            cats, imp = ["decrease"], (2 if det is not None else 1)
        else:
            cats, imp = ["insider"], 1
        out.append({
            "id": B.mk_id("HK-DI", r["fid"]),
            "mk": "HK", "c": r["code"], "t": title,
            "dt": (r["date"] or "") + "T17:00" if r["date"] else "",
            "cat": cats, "imp": imp,
            "u": r["url"],
            "src": "权益披露 · " + RC.get(r["rc"], (r["rc"],))[0],
            "k": "di",
            "di": {"who": r["who"], "rc": r["rc"],
                   "why": RC.get(r["rc"], ("", "", 0))[1],
                   "qty": r["qty"], "dN": dN,
                   "preP": det["preP"] if det else None,
                   "postP": det["postP"] if det else None,
                   "pct": r["pct"], "pctS": r["pctS"],
                   "price": r["price"], "pool": r["pool"], "corp": corp},
        })
    return out


if __name__ == "__main__":
    codes = sys.argv[1:] or ["00700", "01810"]
    days = int(os.environ.get("DI_DAYS", "30"))
    di = DI(verbose=True)
    t = dt.date.today()
    for c in codes:
        rows = di.list_forms(c, t - dt.timedelta(days=days), t)
        print("\n== %s  共 %d 条" % (c, len(rows)))
        for e in to_events(rows, di, want_detail=True):
            print("  %s  %s" % (e["dt"][:10], e["t"]))
