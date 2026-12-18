#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""公告核心内容摘要。

前端只显示标题，用户真正想知道的是「这条公告说了什么」——回购了多少、
谁增减持、业绩涨跌多少。这些数字都在原文里，所以这里做三件事：

  1. 取正文：A 股 → 巨潮 PDF；港股 → HKEXnews PDF；美股 → SEC 主文档 +
     8-K 的 Ex.99.x 新闻稿（正文本身往往只有一句话，数字都在附件里）。
  2. 按类别抽关键数字：回购金额/股数、增减持比例、业绩营收净利同比、
     分红方案、并购对价、股权激励规模。
  3. 拼成一句中文摘要，写回事件的 `sm` 字段。

摘要只写原文确实出现的数字，抽不到就返回空——宁可没有，不可编造。
"""
import os, re, io, sys, json, time, gzip, html as H
import urllib.request

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_data as B

try:
    import fitz  # PyMuPDF
except Exception:
    fitz = None


# ---------------------------------------------------------------- 取正文
def pdf_text(buf, maxpage=12):
    if not buf or not buf.startswith(b"%PDF"):
        return ""
    if fitz is not None:
        try:
            d = fitz.open(stream=buf, filetype="pdf")
            out = []
            for i, p in enumerate(d):
                if i >= maxpage:
                    break
                out.append(p.get_text("text"))
            d.close()
            return "\n".join(out)
        except Exception:
            pass
    try:
        import subprocess, tempfile
        with tempfile.NamedTemporaryFile(suffix=".pdf", delete=False) as f:
            f.write(buf)
            p = f.name
        r = subprocess.run(["pdftotext", "-layout", p, "-"], capture_output=True, timeout=40)
        os.unlink(p)
        return r.stdout.decode("utf-8", "ignore")
    except Exception:
        return ""


def html_text(buf):
    if not buf:
        return ""
    t = buf.decode("utf-8", "ignore") if isinstance(buf, bytes) else buf
    t = re.sub(r"<script.*?</script>", " ", t, flags=re.S | re.I)
    t = re.sub(r"<style.*?</style>", " ", t, flags=re.S | re.I)
    t = re.sub(r"<(br|/p|/div|/tr|/h\d)[^>]*>", "\n", t, flags=re.I)
    t = re.sub(r"<[^>]+>", " ", t)
    t = H.unescape(t).replace("\xa0", " ")
    return re.sub(r"[ \t\r\n]+", " ", t).strip()


def cninfo_pdf_url(u, dt_str):
    """巨潮的 /download?bulletinId= 在部分网络下 404，
    static.cninfo.com.cn/finalpage/YYYY-MM-DD/{id}.PDF 稳定可用。"""
    m = re.search(r"bulletinId=(\d+)", u or "")
    if not m or not dt_str:
        return None
    return "http://static.cninfo.com.cn/finalpage/%s/%s.PDF" % (dt_str[:10], m.group(1))


def get_text(ev, timeout=45):
    """按市场取公告正文。返回纯文本，失败返回空串。"""
    u = ev.get("u") or ""
    if not u:
        return ""
    mk = ev.get("mk")
    try:
        if mk == "A":
            alt = cninfo_pdf_url(u, ev.get("dt"))
            buf = None
            for cand in ([alt] if alt else []) + [u]:
                try:
                    buf = B.http(cand, timeout=timeout)
                    if buf and buf.startswith(b"%PDF"):
                        break
                except Exception:
                    buf = None
            return pdf_text(buf)
        if mk == "HK":
            buf = B.http(u, timeout=timeout)
            return pdf_text(buf) if buf.startswith(b"%PDF") else html_text(buf)
        if mk == "US":
            buf = B.http(u, timeout=timeout, headers=B.SEC_HEAD)
            txt = html_text(buf)
            # 8-K 正文常为空壳，数字在 Ex.99.1，去同一 accession 目录找
            if re.search(r"8-K|6-K", (ev.get("src") or ""), re.I):
                txt = txt + " " + us_exhibit_text(u)
            return txt
    except Exception:
        return ""
    return ""


def us_exhibit_text(u, timeout=40):
    """SEC 8-K/6-K 的 Ex.99 附件（财报新闻稿）。"""
    m = re.match(r"(https://www\.sec\.gov/Archives/edgar/data/\d+/\d+)/([^/]+)$", u or "")
    if not m:
        return ""
    base = m.group(1)
    try:
        idx = json.loads(B.http(base + "/index.json", timeout=timeout,
                                headers=B.SEC_HEAD).decode("utf-8", "ignore"))
        names = [it["name"] for it in idx.get("directory", {}).get("item", [])]
    except Exception:
        return ""
    cand = [n for n in names if re.search(r"(ex|exh)[-_]?99|99[-_]?1|q\d.*\.htm", n, re.I)
            and n.lower().endswith((".htm", ".html", ".txt"))]
    cand = cand or [n for n in names if re.search(r"ex|99", n, re.I) and n.lower().endswith(".htm")]
    for n in cand[:2]:
        try:
            return html_text(B.http(base + "/" + n, timeout=timeout, headers=B.SEC_HEAD))
        except Exception:
            continue
    return ""


# ---------------------------------------------------------------- 数字工具
MONEY = r"([\d,]+(?:\.\d+)?)\s*(亿元|万元|千元|百万元|港元|港币|美元|元|亿|万)"


def _f(s):
    try:
        return float(str(s).replace(",", ""))
    except Exception:
        return None


def money_cn(v, unit):
    """统一成「X.XX亿元 / XXXX万元」。"""
    if v is None:
        return ""
    u = unit or ""
    if u in ("亿", "亿元"):
        return "%.2f亿元" % v
    if u == "百万元":
        v, u = v * 100, "万元"
    if u in ("万", "万元", "千元"):
        if u == "千元":
            v = v / 10.0  # 千元 → 万元
        if v >= 10000:
            return "%.2f亿元" % (v / 10000)
        return "%.0f万元" % v
    if v >= 1e8:
        return "%.2f亿元" % (v / 1e8)
    if v >= 1e4:
        return "%.0f万元" % (v / 1e4)
    return "%.0f元" % v


def shares_cn(v):
    if v is None:
        return ""
    if v >= 1e8:
        return "%.2f亿股" % (v / 1e8)
    if v >= 1e4:
        return "%.1f万股" % (v / 1e4)
    return "%d股" % int(v)


def pct_cn(v):
    if v is None:
        return ""
    return ("%.2f%%" % v) if abs(v) < 100 else ("%.1f%%" % v)


def one(pattern, txt, flags=re.I):
    m = re.search(pattern, txt, flags)
    return m if m else None


# ---------------------------------------------------------------- A 股
def sm_cn_buyback(t):
    """A 股回购，两种公告形态：
    ① 进展公告的表格摘要：累计已回购股数 X 股 / 占总股本 Z% / 累计已回购金额 Y 元 / 价格区间
    ② 正文叙述：回购…股份 X 股…支付金额 Y 元
    注意「回购股份金额/预计回购金额」是上限区间，不是实际发生额，不能当摘要。"""
    body = re.sub(r"[ \t]*\n[ \t]*", "", t)
    seg = []
    if re.search(r"前十名股东|前十名无限售条件股东|回购股份事项前十名", t[:200]):
        return ""

    def _amt_after(label):
        m = re.search(label + r"[^\d]{0,12}([\d,]+(?:\.\d+)?)\s*(亿元|万元|元)", body)
        return (_f(m.group(1)) if m else None), (m.group(2) if m else "元")

    n = re.search(r"累计已回购股数\s*([\d,]+(?:\.\d+)?)\s*(亿股|万股|股)", body)
    pct = re.search(r"累计已回购股数占总股本比例\s*([\d.]+)\s*%", body)
    amt, unit = _amt_after(r"累计已回购金额(?:（[^）]*）)?")
    # 「累计已回购股数 0 万股 / 占总股本 0%」是方案刚披露、还没买的状态，
    # 写成「累计回购 0 股」毫无信息量，直接把这一支判空
    if n and not (_f(n.group(1)) or 0):
        n, pct, amt = None, None, None
    if n or (amt and pct):
        if n:
            v = _f(n.group(1))
            u = n.group(2)
            if u == "亿股":
                v *= 1e8
            elif u == "万股":
                v *= 1e4
            s1 = "累计回购 %s" % shares_cn(v)
        else:
            s1 = "累计回购"
        if pct:
            s1 += "（占总股本 %s%%）" % pct.group(1)
        if amt:
            s1 += "，金额 %s" % money_cn(amt, unit)
        seg.append(s1)
    if not seg:
        # 叙述式：只认「支付…金额 …元」，避免把「回购价格 154.95 元」当金额
        m = (re.search(r"回购[^\d。]{0,10}?股?份?\s*([\d,]{5,})\s*股[^。]{0,90}?"
                       r"(?:支付(?:的)?(?:总)?金额|支付的款项|金额(?:共|合计|为))[^\d]{0,12}?"
                       r"([\d,]+(?:\.\d+)?)\s*(亿元|万元|元)", body)
             or re.search(r"回购[^\d。]{0,10}?股?份?\s*([\d,]{5,})\s*股", body))
        if m and m.lastindex and m.lastindex >= 2 and m.group(2):
            seg.append("回购 %s，金额 %s" % (shares_cn(_f(m.group(1))),
                                          money_cn(_f(m.group(2)), m.group(3) if m.lastindex >= 3 else "元")))
        elif m:
            seg.append("回购 %s" % shares_cn(_f(m.group(1))))
    pr = re.search(r"(?:实际)?回购价格区间\s*([\d.]+)\s*元/股?\s*[~至-]\s*([\d.]+)\s*元", body)
    if pr and (_f(pr.group(1)) or 0) == 0 and (_f(pr.group(2)) or 0) == 0:
        pr = None                      # 「0 元/股 ~ 0 元/股」= 还没开始买
    if pr:
        seg.append("价格区间 %s–%s 元" % (pr.group(1), pr.group(2)))
    else:
        pr2 = re.search(r"最高价为?人民币?\s*([\d.]+)\s*元/股[^。]{0,24}?最低价为?人民币?\s*([\d.]+)\s*元/股", body)
        if pr2:
            seg.append("价格区间 %s–%s 元" % (pr2.group(2), pr2.group(1)))
    return "；".join(seg)


def sm_cn_holder(t):
    """A 股增减持摘要。要点：
    ① 「增持/减持…股份 X 股」——X 必须是**本次变动数量**，不能是原有持股数；
       原文常写「增持计划实施前，公司控股股东持有公司股份 5,769,352,856 股」，
       这里的数字是持股量而非变动量，必须排除。
    ② 「增持/减持金额不低于 X 亿元」——计划类公告，金额口径。
    """
    seg = []
    body = re.sub(r"[ \t]*\n[ \t]*", "", t)

    pct = one(r"(?:拟?增持|拟?减持|本次(?:增持|减持)|合计(?:增持|减持))[^。，]{0,28}?([\d.]+)\s*%(?:的?股份)?", body) \
        or one(r"(?:增持|减持)[^。]{0,40}?占(?:公司)?总股本(?:的|比例)?(?:约|不超过|不低于)?([\d.]+)\s*%", body)

    n = one(r"(?:增持|减持)[^。，]{0,16}?股份?\s*([\d,]{4,})\s*股", body)
    if n:
        v = _f(n.group(1))
        # 亿级持股数通常是存量，不是本次变动量
        if v and v < 5e8:
            seg.append("%s %s 股" % ("增持" if "增持" in body[max(0, n.start() - 40):n.end()] else "减持",
                                    "{:,}".format(int(v))))
    if pct:
        seg.append("占 %s%%" % pct.group(1))

    after = one(r"(?:本次(?:增持|减持|权益变动)后|变动后|增持后|减持后)[^。]{0,24}?持股[^。]{0,12}?([\d.]+)\s*%", body)
    if after:
        seg.append("变动后持股 %s%%" % after.group(1))

    money = one(r"(?:增持|减持)(?:金额|股份金额|总金额)[^。]{0,10}?(?:不低于|不少于|约为|合计)?\s*"
                r"([\d,]+(?:\.\d+)?)\s*(亿元|万元|元)", body)
    if money:
        seg.append("金额 %s" % money_cn(_f(money.group(1)), money.group(2)))

    who = one(r"(?:股东名称|增持主体|减持主体|信息披露义务人)[：:]\s*"
              r"([\u4e00-\u9fa5A-Za-z0-9（）()·\-]{2,24})", body)
    if who and seg:
        nm = who.group(1).strip()
        # 只接受像名字的结果，避免把「的一致行动人增持公司股份计划」当成主体
        if not re.search(r"公告|计划|关于|公司股份|本次", nm):
            seg.insert(0, nm)
    return "，".join([x for x in seg if x])


def sm_cn_result(t):
    """业绩：公告多为表格，版式是「本期 / 上年同期 / 同比增幅」三列依次排列，
    如  净利润 153,000 ~ 158,000 74,803.87 比上年同期增长 104.53% ~ 111.22%
    所以取「科目 → 第一个数（本期）→ 后面的百分比（同比）」。"""
    seg = []
    body = re.sub(r"[ \t]*\n[ \t]*", "", t)
    mu = re.search(r"单位[:：]\s*(亿元|万元|元)", body)
    unit = mu.group(1) if mu else ("元" if "元" in body[:400] else "万元")
    for label, key in (("净利", r"归属于上市公司?股东的净利润|归母净利润|净利润"),
                       ("营收", r"营业总收入|营业收入")):
        m = re.search(key + r"[^\d\-]{0,24}?([-−]?[\d,]+(?:\.\d+)?)", body)
        if not m or not m.group(1):
            continue
        v = _f(m.group(1).replace("−", "-"))
        if v is None:
            continue
        part = "%s %s" % (label, money_cn(v, unit))
        tail = body[m.end():m.end() + 200]
        tdy = (re.search(r"(?:同比|比上年同期|较上年同期|上年同期)[^%]{0,20}?"
                         r"([-−+]?\d+(?:\.\d+)?)\s*%", tail)
               or re.search(r"([-−+]?\d+(?:\.\d+)?)\s*%[^%]{0,6}?(?:~|至)[^%]{0,4}?(\d+(?:\.\d+)?)\s*%", tail))
        if tdy:
            g1 = _f(tdy.group(1).replace("−", "-"))
            if g1 is not None:
                part += "（同比%+.1f%%" % g1
                rng = re.search(r"([\d.]+)\s*%\s*(?:~|至|-)\s*([\d.]+)\s*%", tail)
                if rng and _f(rng.group(2)):
                    part += " ~ %+.1f%%" % _f(rng.group(2))
                part += "）"
        seg.append(part)
    return "，".join(seg)


def sm_cn_dividend(t):
    """分红：每 10 股派 X 元 / 每股派现 X 元 / 派现总额 Y 亿元 / 转增 Z 股。"""
    seg = []
    body = re.sub(r"[ \t]*\n[ \t]*", "", t)
    m = re.search(r"每\s*10\s*股[^。]{0,12}?派(?:发现金红利|发现金|派)?\s*(?:人民币)?\s*([\d.]+)\s*元", body)
    if m:
        seg.append("每 10 股派现 %s 元" % m.group(1))
    else:
        m2 = re.search(r"每股(?:派发)?(?:现金)?(?:股利|红利|股息)[^。]{0,20}?([\d.]+)\s*元", body)
        if m2:
            seg.append("每股派现 %s 元" % m2.group(1))
    # 总额必须带「合计/总计/派发总额」这类字样，否则「A 股每股现金红利0.05714元」
    # 后面紧跟的数字会被误当总额
    tot = re.search(r"(?:合计|总计|共计|派发总额|分配总额)[^。]{0,16}?"
                    r"([\d,]{5,}(?:\.\d+)?)\s*(亿元|万元|元)", body)
    if tot and (_f(tot.group(1)) or 0) > 0:
        seg.append("派现总额 %s" % money_cn(_f(tot.group(1)), tot.group(2)))
    tr = re.search(r"每\s*10\s*股[^。]{0,16}?转(?:增)?\s*(?:股本)?\s*([\d.]+)\s*股", body)
    if tr:
        seg.append("每 10 股转增 %s 股" % tr.group(1))
    return "，".join(seg)


def sm_cn_pledge(t):
    seg = []
    body = re.sub(r"[ \t]*\n[ \t]*", "", t)
    m = re.search(r"质押[^。]{0,24}?([\d,]{4,})\s*股", body)
    if m:
        seg.append("质押 %s" % shares_cn(_f(m.group(1))))
    r = re.search(r"占(?:其所持|其持股|公司总股本)[^。]{0,10}?([\d.]+)\s*%", body)
    if r:
        seg.append("占比 %s%%" % r.group(1))
    return "，".join(seg)


def sm_cn_incentive(t):
    seg = []
    body = re.sub(r"[ \t]*\n[ \t]*", "", t)
    m = re.search(r"(?:授予|拟授予)[^。]{0,30}?([\d,]{5,})\s*股", body)
    if m:
        seg.append("授予 %s" % shares_cn(_f(m.group(1))))
    r = re.search(r"占(?:公司)?总股本[^。]{0,10}?([\d.]+)\s*%", body)
    if r:
        seg.append("占总股本 %s%%" % r.group(1))
    p = re.search(r"(?:授予价格|行权价格)[^。]{0,10}?([\d.]+)\s*元", body)
    if p:
        seg.append("授予价 %s 元/股" % p.group(1))
    return "，".join(seg)


def sm_cn_mna(t):
    seg = []
    body = re.sub(r"[ \t]*\n[ \t]*", "", t)
    m = re.search(r"(?:交易(?:总)?金额|交易对价|收购价格|转让价款|作价|标的资产)[^。]{0,15}?"
                  r"([\d,]+(?:\.\d+)?)\s*(亿元|万元|元)", body)
    if m and _f(m.group(1)):
        seg.append("交易对价 %s" % money_cn(_f(m.group(1)), m.group(2)))
    r = re.search(r"([\d.]+)\s*%的?(?:股权|股份)", body)
    if r:
        seg.append("标的 %s%% 股权" % r.group(1))
    return "，".join(seg)


# ---------------------------------------------------------------- 港股
def sm_hk_buyback(t):
    """港股翌日披露报表（FF305）B 章：股份購回。

    实际排版是「标签一行、数字各占一行」：
        B. 贖回/購回股份 (擬註銷但截至期終結存日期尚未註銷)
        1). 股份於2026年11月18日購回但尚未註銷
        變動日期 2026年11月18日
        185,000
        0.0101 %
        HKD
        138.143
    所以不能靠「已購回…股份」这种整句标签切段，改为先按条目号 `N).`
    切块，每块里按「股数 / 占比 / HKD / 价格」顺序取数。
    """
    body = re.sub(r"[ \t]*\n[ \t]*", "\n", t)
    mb = re.search(r"(贖回/購回|赎回/购回|股份購回|股份购回)", body)
    if mb:
        body = body[mb.start():]
    rows = []
    for blk in re.split(r"\n\s*\d+\)\.", body)[1:]:
        blk = blk[:600]
        m = re.search(r"(?<![\d.,])([\d,]{4,})\s*\n?\s*(\d+(?:\.\d+)?)\s*%\s*\n?\s*"
                      r"(?:HKD|HK\$)\s*\n?\s*([\d,]+(?:\.\d+)?)", blk)
        if not m:
            m = re.search(r"(?<![\d.,])([\d,]{4,})\s*\n?\s*(\d+(?:\.\d+)?)\s*%", blk)
        if m:
            rows.append(m.groups())
    if not rows:
        return ""
    seen, uniq = set(), []
    for r in rows:
        k = (r[0], r[1], r[2] if len(r) > 2 else "")
        if k in seen:
            continue
        seen.add(k)
        uniq.append(r)
    rows = uniq
    tot = sum(_f(r[0]) or 0 for r in rows)
    if not tot:
        return ""
    prices = [_f(r[2]) for r in rows if len(r) > 2 and _f(r[2])]
    out = "回购 %s 股" % "{:,}".format(int(tot))
    if len(rows) > 1:
        out += "（分 %d 笔）" % len(rows)
    if prices:
        # 按股数加权算平均回购价，比「区间」更接近用户想知道的成本
        wsum = sum((_f(r[0]) or 0) * (_f(r[2]) or 0) for r in rows if len(r) > 2 and _f(r[2]))
        avg = wsum / tot if wsum else sum(prices) / len(prices)
        out += "，均价 HK$%.3f" % avg
        hv = wsum if wsum else tot * (sum(prices) / len(prices))
        out += "，涉资约 %s" % (("%.2f 亿港元" % (hv / 1e8)) if hv >= 1e8 else ("%.0f 万港元" % (hv / 1e4)))
    pcts = [_f(r[1]) for r in rows if len(r) > 1 and _f(r[1]) is not None]
    if pcts and sum(pcts) > 0:
        out += "，占已发行 %.4f%%" % sum(pcts)
    return out


def _hk_nums(seg, n=2):
    """从一段文本里取前 n 个完整数字。

    难点是 PDF 抽表时两个数会粘在一起（「172,902371,760」），必须靠「逗号后
    恰好 3 位」的千分位约定来切。切不出两个数就返回空，不猜。
    """
    out, i = [], 0
    NUMRE = re.compile(r"\(?([-−]?\d{1,3}(?:,\d{3})+|[-−]?\d+)(\.\d+)?\)?")
    while i < len(seg) and len(out) < n:
        m = NUMRE.match(seg, i)
        if not m:
            i += 1
            continue
        out.append(m.group(1) + (m.group(2) or ""))
        i = m.end()
        while i < len(seg) and seg[i] in " .\t":
            i += 1
    return out if len(out) == n else []


def sm_hk_result(t):
    """港股业绩公告。版面五花八门，但真正想知道的只有两件事：收入多少、赚了多少，
    以及同比。做法是**分块**找：先在正文里定位「收入」「本公司应占溢利」这些标签，
    每块只看标签后 70 个字，并且要求：
      * 这一块里不再出现别的科目名（否则说明撞到目录/章节标题）
      * 这一块能切出两个位数相近、量级相近的数字（本期/上年同期）
    满足才写，不满足就跳过这次出现、继续找下一次。全部找不到就不写。
    """
    body = re.sub(r"[ \t]*\n[ \t]*", "", t)
    body = re.sub(r"[ \u3000]+", "", body)
    seg = []
    OTHER = re.compile(r"毛利|銷售成本|销售成本|經營溢利|经营溢利|除稅|除税|每股|資產|资产|負債|负债|"
                       r"現金|现金|附註|附注|業績摘要|业绩摘要|報表|报表")
    PATS = (("收入", r"(?:集團|集团|本公司|本行)?(?:之|的)?(?:總|总)?(?:收入|收益|營業額|营业额)"),
            ("股东应占溢利", r"(?:本公司)?(?:股東應佔|股东应占|擁有人應佔|拥有人应占|股權持有人應佔)"
                            r"(?:溢利|純利|纯利|利潤|利润|虧損|亏损)?"))

    def pctstr(a, b):
        try:
            a = float(re.sub(r"[^\d.\-−]", "", a).replace("−", "-"))
            b = float(re.sub(r"[^\d.\-−]", "", b).replace("−", "-"))
        except Exception:
            return ""
        if not b:
            return ""
        return "（同比%+.1f%%）" % ((a - b) / abs(b) * 100)

    for lab, pat in PATS:
        got = ""
        # ① 叙述句：集团收入增加5.6%至10億4,690萬美元
        m = re.search(pat + r"(?:由[^。，；]{0,70}?)?(增加|上升|增長|增长|減少|减少|下跌|下降)"
                      r"([\d.]+)\s*%(?:至|,|，)([^。，；]{2,40})", body)
        if m:
            got = "%s%s %s%% 至 %s" % (lab, m.group(1), m.group(2), m.group(3).strip())
        # ② 新闻稿：季度收入總額達人民幣339.546億元
        if not got:
            m = re.search(pat + r"(?:總額|总额)?(?:達|达|為|为|錄得|录得)(?:約|约)?"
                          r"((?:人民幣|人民币|美元|港元|HK\$)?\d[\d,]*(?:\.\d+)?"
                          r"(?:百萬|百万|億|亿|萬|万)?(?:港元|美元|人民幣|人民币|元)?)", body)
            if m:
                got = "%s %s" % (lab, m.group(1).strip())
        # ③ 表格：逐个出现位置试，切不出像样的数就换下一个
        if not got:
            for mm in re.finditer(pat, body):
                head = body[max(0, mm.start() - 12):mm.start()]
                tail = body[mm.end():mm.end() + 70]
                cut = OTHER.search(tail)
                if cut and cut.start() < 45:
                    tail = tail[:cut.start()]
                if re.search(r"目錄|目录|報表|报表|附註|附注", head):
                    continue
                nums = _hk_nums(tail, 2)
                if len(nums) < 2:
                    continue
                dig = [len(re.sub(r"\D", "", x)) for x in nums]
                if min(dig) < 5 and not re.search(r"\d\.\d", "".join(nums)):
                    continue          # 金额至少 5 位（或以「亿/万 + 小数」计），否则多半是章节号
                if max(dig) - min(dig) > 1:
                    continue          # 位数差 2 位以上就不是「本期/上年」一对
                mv = [float(re.sub(r"[^\d.]", "", x) or 0) for x in nums]
                if min(mv) <= 0 or (max(mv) / min(mv)) > 5:
                    continue          # 量级差 5 倍以上，多半错位
                unit = ""
                mu = re.match(r"[ \t]*[（(]([^）)]{0,18})[）)]", tail)
                if mu:
                    unit = "（%s）" % mu.group(1)
                got = "%s %s%s，上年 %s" % (lab, nums[0], unit, nums[1])
                pc = pctstr(nums[0], nums[1])
                if pc:
                    got += pc
                break
        if got:
            seg.append(got)
    return "；".join(seg)


HK_MONEY = r"([\d,]+(?:\.\d+)?\s*(?:百萬|百万|億|亿|萬|万|千)?\s*(?:港元|美元|人民幣|人民币|元))"


def _hk_amount(v):
    """『6,555.57百萬元』→ 6555.57e6。"""
    v = re.sub(r"\s+", "", v or "")
    n = _f(re.sub(r"(百萬|百万|億|亿|萬|万|千|港元|美元|人民幣|人民币|元)", "", v))
    if n is None:
        return None
    if "億" in v or "亿" in v:
        n *= 1e8
    elif "百萬" in v or "百万" in v:
        n *= 1e6
    elif "萬" in v or "万" in v:
        n *= 1e4
    elif "千" in v:
        n *= 1e3
    return n


def sm_hk_mna(t, ev_title=""):
    """港股交易类公告（须予披露交易/关连交易/EPC 合同/收购出售）。
    只取两样：交易定性（收购/出售/合同）+ 对价金额；金额太小的不算重要交易。"""
    body = re.sub(r"[ \t]*\n[ \t]*", "", t)
    if re.search(r"投票結果|投票结果|通函|通告|補充公告|补充公告|年報|年报|月報表|月报表", ev_title):
        return ""
    m = re.search(r"(?:總)?(?:代價|代价|合同價|合同价|合同價格|合同价格|合同金額|合同金额|認購價|认购价|"
                  r"交易金額|交易金额|出資額|出资额|投資額|投资额)[^。；]{0,24}?" + HK_MONEY, body)
    v = m.group(1) if m else None
    if not v:
        # 没有明确标签时退一步：取正文里第一个金额，但要求前面带「约/合共」
        m = re.search(r"(?:約|约|合共|總額約|总额约)\s*(?:人民幣|人民币|HK\$|港元)?" + HK_MONEY, body)
        if m:
            v = m.group(1)
    if not v:
        return ""
    amt = _hk_amount(v)
    if amt is not None and amt < 1e7:
        return ""                     # 千万以下的零星交易不值得上摘要
    v = re.sub(r"\s+", "", v)
    n = _f(re.sub(r"(百萬|百万|億|亿|萬|万|千|港元|美元|人民幣|人民币|元)", "", v)) or 0
    if "億" in v or "亿" in v:
        n *= 1e8
    elif "百萬" in v or "百万" in v:
        n *= 1e6
    elif "萬" in v or "万" in v:
        n *= 1e4
    elif "千" in v:
        n *= 1e3
    cur = "港元" if re.search(r"港元|HK\$", v) else ("美元" if "美元" in v else
                                                    ("人民币" if re.search(r"人民幣|人民币", v) else "元"))
    if n >= 1e8:
        money = "%.2f 亿%s" % (n / 1e8, cur)
    elif n >= 1e4:
        money = "%.0f 万%s" % (n / 1e4, cur)
    else:
        money = "%s %s" % ("{:,}".format(int(n)), cur)
    seg = ["对价 %s" % money]
    ti = ev_title
    # 定性也看正文首段，港股标题常只写「主要交易」而不写买卖方向
    # 标题里同时出现「出售」和「收购」时，以标题第一个动词为准
    head_t = ti
    head_b = body[:400]
    def _first(words, txt):
        pos = [txt.find(w) for w in words if w in txt]
        return min(pos) if pos else 10 ** 9
    d_sell = _first(["出售", "減持", "减持", "剝離", "剥离"], head_t)
    d_buy = _first(["收購", "收购", "認購", "认购", "增資", "增资"], head_t)
    if d_sell == d_buy == 10 ** 9:
        d_sell = _first(["賣方", "卖方"], head_b)
        d_buy = _first(["買方", "买方"], head_b)
    if d_sell < d_buy:
        seg.insert(0, "出售资产")
    elif d_buy < d_sell:
        seg.insert(0, "收购")
    elif re.search(r"合同|協議|协议|中標|中标|總承包|总承包", head_t + head_b):
        seg.insert(0, "签订合同")
    return "；".join(seg)


def sm_hk_dividend(t):
    """港股分红：每股股息 X 港元。"""
    body = re.sub(r"[ \t]*\n[ \t]*", "", t)
    m = re.search(r"(?:末期|中期|特別|特别|季度)?股息(?:為|为|每股)?\s*"
                  r"(?:每股)?\s*(HK\$|港元|港幣|港币|美元|人民幣|人民币)?\s*([\d.]+)\s*(港仙|仙|港元|港幣|港币|美元|人民幣|人民币|元)?", body)
    if m and (m.group(1) or m.group(3)):
        u = (m.group(3) or m.group(1) or "港元").replace("港幣", "港元").replace("港币", "港元").replace("人民幣", "人民币")
        return "每股股息 %s %s" % (m.group(2), u)
    return ""


# ---------------------------------------------------------------- 美股
def sm_us(t, src=""):
    """美股：从财报新闻稿抽营收/EPS，或回购额。"""
    seg = []
    if re.search(r"10-K|10-Q|2\.02|results|earnings", (src or "") + " " + t[:600], re.I):
        for label, pat in (
            ("营收", r"(?:net sales|total revenues?|net revenues?|total net sales)\b[^\d$]{0,40}\$\s*"
                     r"([\d,]+(?:\.\d+)?)\s*(billion|million)\b"),
            ("净利", r"(?:net income|net earnings)\b[^\d$]{0,40}\$\s*([\d,]+(?:\.\d+)?)\s*(billion|million)\b"),
            ("EPS", r"(?:diluted earnings per share|earnings per diluted share)\b[^\d$]{0,40}\$\s*([\d.]+)"),
        ):
            m = one(pat, t)
            if m:
                if label == "EPS":
                    seg.append("摊薄 EPS $%s" % m.group(1))
                else:
                    v = _f(m.group(1))
                    if v is None or v <= 0:
                        continue
                    if m.group(2).lower().startswith("b"):
                        if v > 1000:
                            continue
                        seg.append("%s %.1f 亿美元" % (label, v * 10))
                    else:
                        if v >= 1000:
                            seg.append("%s %.2f 亿美元" % (label, v / 100.0))
                        else:
                            seg.append("%s %.0f 百万美元" % (label, v))
            if len(seg) >= 2:
                break
    if not seg:
        m = one(r"(?:repurchased|repurchase of)[^\d$]{0,40}\$\s*([\d,]+(?:\.\d+)?)\s*(billion|million)\b", t)
        if m:
            v = _f(m.group(1)) or 0
            if v > 0:
                if m.group(2).lower().startswith("b"):
                    seg.append("回购 %.1f 亿美元" % (v * 10))
                elif v >= 100:
                    seg.append("回购 %.2f 亿美元" % (v / 100.0))
                else:
                    seg.append("回购 %.0f 百万美元" % v)
    return "，".join(seg)


# ---------------------------------------------------------------- 汇总
def build_summary(ev, txt):
    """按类别给一句话摘要。抽不到返回 ''。"""
    if not txt:
        return ""
    t = txt
    mk = ev.get("mk")
    cats = ev.get("cat") or []
    title = ev.get("t") or ""
    src = ev.get("src") or ""
    # 港股权益披露已自带结论式标题，不再重复生成
    if ev.get("k") == "di":
        return ""
    # 「业绩说明会/股东大会/投资者关系活动」不是业绩公告，抽不出数字也不必抽
    if re.search(r"业绩说明会|業績說明會|說明會|说明会|投资者关系|投資者關係|网上交流", title):
        return ""
    parts = []
    try:
        if mk == "A":
            if "buyback" in cats or "回购" in title:
                parts.append(sm_cn_buyback(t))
            if "increase" in cats or "decrease" in cats:
                parts.append(sm_cn_holder(t))
            if "result" in cats:
                parts.append(sm_cn_result(t))
            if "dividend" in cats:
                parts.append(sm_cn_dividend(t))
            if "pledge" in cats:
                parts.append(sm_cn_pledge(t))
            if "incentive" in cats:
                parts.append(sm_cn_incentive(t))
            if "mna" in cats:
                parts.append(sm_cn_mna(t))
        elif mk == "HK":
            if re.search(r"股份購回|股份购回|回購|回购", title + src) or "buyback" in cats:
                parts.append(sm_hk_buyback(t))
            if "result" in cats:
                parts.append(sm_hk_result(t))
            if "mna" in cats:
                parts.append(sm_hk_mna(t, title))
            if "dividend" in cats:
                parts.append(sm_hk_dividend(t))
        elif mk == "US":
            parts.append(sm_us(t, src))
    except Exception:
        pass
    parts = [p for p in parts if p]
    if not parts:
        return ""
    # 去重：同一片段只留一份
    out, seen = [], set()
    for p in parts:
        for seg in p.split("；"):
            seg = seg.strip()
            if not seg:
                continue
            k = re.sub(r"[\d,.]+", "#", seg)
            if k in seen:
                continue
            seen.add(k)
            out.append(seg)
    return "；".join(out)[:150]


def need_summary(ev):
    """哪些条目值得花时间下载原文：重要且属于有数字可抽的类别。"""
    if (ev.get("imp") or 0) < 1:
        return False
    cats = set(ev.get("cat") or [])
    if not cats & {"buyback", "increase", "decrease", "result", "dividend",
                   "pledge", "incentive", "mna"}:
        return False
    t = ev.get("t") or ""
    if re.search(r"月報表|月报表|proxy|representative|通知信函|股東週年大會|股东周年大会|"
                 r"通函|章程|公司秘書|核數師", t):
        return False
    # 「召开业绩说明会」是会议通知，正文没有财务数字，别占名额
    if re.search(r"业绩说明会|業績說明會|說明會|说明会|投资者关系|投資者關係|"
                 r"网上交流|路演|调研活动|調研", t):
        return False
    return True
