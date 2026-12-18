#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
港交所披露易「配發結果公告」禁售承诺解析器
来源: HKEXnews 披露易 (www1.hkexnews.hk) 配发结果公告 PDF —— 官方一手数据
输出: 每只近期IPO股票的锁定期明细 {股东类别, 股份数, 占比, 禁售到期日}
股东类别: 控股股东(取最大行) / 首次公开发售前投资者(PE) / 现有股东 / 基石投资者
"""
import json, os, re, time, datetime as dt
import concurrent.futures as cf
import requests
import fitz  # PyMuPDF

UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120"}
CACHE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "cache")

DATE_RE = re.compile(r"(\d{4})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日")
NUM_RE = re.compile(r"^[\d,]+$")
PCT_RE = re.compile(r"^[\d.]+%$")

SECTION_PATTERNS = [
    ("ctrl",     re.compile(r"^控股股東")),
    ("pe",       re.compile(r"^首次公開發售前投資者")),
    ("other",    re.compile(r"^其他(现有股东|現有股東)")),
    ("corner",   re.compile(r"^基石投資者")),
    ("existing", re.compile(r"^現有股東")),
    ("other2",   re.compile(r"^(主導創業投資者|核心關連人士|其他投資者)")),
]
CAT_BY_SECTION = {
    "ctrl":     ("控股股东解禁", "ipo_holder"),
    "pe":       ("PE/Pre-IPO股东解禁", "ipo_holder"),
    "existing": ("Pre-IPO现有股东解禁", "ipo_holder"),
    "corner":   ("IPO基石投资者解禁", "ipo_corner"),
    "other":    ("PE/Pre-IPO股东解禁", "ipo_holder"),
    "other2":   ("控股股东/PE股东解禁", "ipo_holder"),
}
STOP = re.compile(r"^(附註|附注|公眾持股量|公開持股量|其他╱|其他/|全球發售的|發售統計數字)")
JUNK_PAT = re.compile(r"持有緊隨|禁售承諾的本公司|獲分配的|發售股份數目|佔發售|須遵守禁售|最後一天|概約百分比|轉換調整|佔緊隨")
CONT_RE = re.compile(r"^（[^）]*期間）$|^\(\d+\)$|^\d{1,2}$|^\*\s*$|^\*$")

NOISE_HOLDER_RE = re.compile(
    r"^(控股股東|基石投資者|現有股東|首次公開發售前投資者|其他投資者|小計|小计|合計|合计|總計|总计)"
    r"(\s*[（(]?\s*附[註注]\s*\d+\s*[)）]?|\s*附[註注]\s*\d+)*$"
)

def clean_holder_name(name):
    n = name or ""
    n = re.sub(r"^.*?(?:個月期間|十二個月期間|六個月期間|禁售承諾的最後\s*一天|最後\s*一天|最後日期)[）)\s]*", "", n)
    n = re.sub(r"（(?:首六|首十二|次六).*$", "", n)
    n = re.sub(r"附[註注]\s*\d+", "", n)
    n = re.sub(r"[（(]\s*\d*\s*[)）]", "", n)
    n = re.sub(r"^[\s.\-—–·:：,，;；()（）]+", "", n)
    n = re.sub(r"[\s.\-—–·:：,，;；]+$", "", n)
    n = re.sub(r"\s+", " ", n).strip()
    if not n or len(n) < 2 or NOISE_HOLDER_RE.match(n):
        return ""
    return n[:60]

def next_weekday(d):
    while d.weekday() >= 5:
        d += dt.timedelta(days=1)
    return d

def unlock_date_from_lockup_end(end_iso):
    """港交所配发结果公告披露的是「禁售承诺最后一天」，实际可上市流通日为次日（遇周末顺延至周一）。"""
    d = dt.date.fromisoformat(end_iso) + dt.timedelta(days=1)
    return next_weekday(d).isoformat()



def _cache(name):
    return os.path.join(CACHE, name)

def load(name, max_age_days=3650):
    p = _cache(name)
    if os.path.exists(p) and (time.time() - os.path.getmtime(p)) < max_age_days * 86400:
        try:
            with open(p, encoding="utf-8") as f:
                return json.load(f)
        except Exception:
            return None
    return None

def save(name, obj):
    os.makedirs(CACHE, exist_ok=True)
    with open(_cache(name), "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False)


def get_stock_id(code):
    r = requests.get("https://www1.hkexnews.hk/search/prefix.do",
                     params=dict(callback="cb", lang="ZH", type="A", name=code, market="SEHK"),
                     headers=UA, timeout=15).text
    m = re.search(r'"stockId":(\d+)', r)
    return int(m.group(1)) if m else None


def find_allotment_pdfs(code, stock_id, listing_iso, limit=3):
    """上市日前后 20 天的公告里找「配發結果」公告, 优先原始公告(排除修訂/更正/補充)"""
    ld = dt.date.fromisoformat(listing_iso)
    frm = (ld - dt.timedelta(days=20)).strftime("%Y%m%d")
    to = (ld + dt.timedelta(days=10)).strftime("%Y%m%d")
    r = requests.get("https://www1.hkexnews.hk/search/titleSearchServlet.do", headers=UA, params=dict(
        sortDir=0, sortByOptions="DateTime", category=0, market="SEHK", stockId=stock_id,
        documentType=-1, fromDate=frm, toDate=to, title="", searchType=0,
        t1code=-2, t2Gcode=-2, t2code=-2, t3code=-2, lang="ZH"), timeout=20).json()
    rows = json.loads(r.get("result") or "[]")
    matches = []
    for row in rows:
        blob = row.get("SHORT_TEXT", "") + row.get("TITLE", "")
        if "配發結果" in blob and row.get("FILE_TYPE") == "PDF":
            matches.append("https://www1.hkexnews.hk" + row["FILE_LINK"])
    primary = [u for u in matches if not re.search(r"修訂|更正|補充|澄清", u)]
    secondary = [u for u in matches if u not in primary]
    return (primary + secondary)[:limit]


def _norm_row(name, shares_txt, pct_txt, dates):
    if not dates:
        return None
    d = dates[-1]
    return {"name": (name or "")[:60], "shares": shares_txt, "pct": pct_txt,
            "end": dt.date(int(d[0]), int(d[1]), int(d[2])).isoformat(), "subtotal": False}


def _parse_tables(pdf_path):
    """主解析: PyMuPDF find_tables 表格识别 + 章节归属"""
    doc = fitz.open(pdf_path)
    out = []
    last_sec = None

    def classify(t):
        if "控股股東" in t or "單一最大股東" in t or "關鍵人士" in t:
            return "ctrl"
        if "首次公開發售前投資者" in t:
            return "pe"
        if "基石投資者" in t:
            return "corner"
        if "現有股東" in t or "现有股东" in t or "目標公司董事" in t or "其他僱員" in t:
            return "existing"
        return None

    for page in doc:
        rows = {}
        for x0, y0, x1, y1, w, *_ in page.get_text("words"):
            key = round(y0 / 3)
            rows.setdefault(key, []).append((x0, w))
        headers = []
        for key in sorted(rows):
            txt = " ".join(w for _, w in sorted(rows[key])).strip()
            if len(txt) < 30:
                c = classify(txt)
                if c:
                    headers.append((key * 3, c))
        try:
            tables = page.find_tables().tables
        except Exception:
            tables = []
        for tb in tables:
            y0 = tb.bbox[1]
            above = [c for y, c in headers if y < y0 - 2]
            if above:
                last_sec = above[-1]
            elif last_sec is None:
                continue
            sec = last_sec
            for r in tb.extract():
                if not r or len(r) < 3:
                    continue
                name = (r[0] or "").strip()
                if not name or "名稱" in name or "姓名" in name:
                    continue
                m = re.search(r"[\d,]{6,}", r[1] or "")
                if not m:
                    continue
                cell = r[-1] or ""
                dates = DATE_RE.findall(cell.replace("\n", ""))
                is_sub = name in ("小計", "小计")
                if is_sub and sec != "ctrl":
                    continue
                pctm = re.findall(r"\b\d{1,3}(?:\.\d+)?%", "|".join((c or "") for c in r[2:-1]))
                name = re.sub(r"\(\d+\)", "", name).replace("\n", "")
                row = _norm_row(name, int(m.group(0).replace(",", "")),
                                float(pctm[-1].rstrip("%")) if pctm else None, dates)
                if row:
                    row["subtotal"] = is_sub
                    row["sec"] = sec
                    out.append(row)
    doc.close()
    sections = {}
    for r in out:
        sections.setdefault(r["sec"], []).append(r)
    return sections


def _parse_linear(pdf_path):
    """兜底解析: 无线框表格(如部分A+H公告)用文本行缓冲重建"""
    doc = fitz.open(pdf_path)
    txt = "\n".join(p.get_text() for p in doc)
    doc.close()
    lines = [l.strip() for l in txt.splitlines() if l.strip()]
    sections = {}
    cur = None
    i, n = 0, len(lines)
    while i < n:
        t = lines[i]
        sec = None
        for key, pat in SECTION_PATTERNS:
            if pat.match(t) and len(t) < 30:
                sec = key
                break
        if sec:
            cur = sec
            i += 1
            continue
        if cur is None or t in ("投資者", "名稱", "姓名／名稱") or t.startswith(("附註", "附注", "公眾持股量", "公開持股量")):
            if cur is not None and t.startswith(("附註", "附注", "公眾持股量", "公開持股量")):
                cur = None
            i += 1
            continue
        if JUNK_PAT.search(t) and not DATE_RE.search(t):
            i += 1
            continue
        buf = [t]
        j = i + 1
        while j < n:
            nx = lines[j]
            if nx in ("投資者", "名稱", "姓名／名稱") or (JUNK_PAT.search(nx) and not DATE_RE.search(nx)):
                break
            buf.append(nx)
            j += 1
            joined = " ".join(buf)
            if DATE_RE.search(joined) and re.search(r"[\d,]{6,}", joined):
                while j < n:
                    nx2 = lines[j]
                    if CONT_RE.match(nx2):
                        j += 1
                        continue
                    if DATE_RE.search(nx2) and "期間" in nx2:
                        buf.append(nx2)
                        j += 1
                        continue
                    break
                break
        joined = " ".join(buf)
        dates = DATE_RE.findall(joined)
        nums = re.findall(r"[\d,]{6,}", joined)
        pcts = re.findall(r"\b\d{1,3}(?:\.\d+)?%", joined)
        if dates and nums:
            is_sub = "小計" in joined
            name = DATE_RE.sub(" ", joined)
            name = re.sub(r"[\d,，.%]+", " ", name)
            name = re.sub(r"（[^）]*期間）|\(\d+\)|附註\d*", " ", name)
            name = re.sub(r"\s+", " ", name).strip(" ()（）")
            d = dates[-1]
            sections.setdefault(cur, []).append({
                "name": name[:60], "shares": max(int(x.replace(",", "")) for x in nums),
                "pct": float(pcts[-1].rstrip("%")) if pcts else None,
                "end": dt.date(int(d[0]), int(d[1]), int(d[2])).isoformat(),
                "subtotal": is_sub, "sec": cur})
        i = j
    return sections


def parse_lockup_section(pdf_path):
    """表格识别优先, 无线框表格用线性兜底"""
    secs = _parse_tables(pdf_path)
    if not any(secs.values()):
        secs = _parse_linear(pdf_path)
    return secs


def summarize(sections):
    """聚合为解禁事件:
    - ctrl节: 用公告小計; 无小計取最大行(行间存在个人/平台包含关系)
    - 其他节: 按到期日逐行加总
    - 跨节去重: ctrl节股东若已完整出现在其他节(如existing为超集)则丢弃ctrl, 避免重复计数
    - 占比: 仅在单一来源且能对应公告披露值时给出, 多节合并不显示以免误导"""
    from collections import Counter

    def norm(n):
        return re.sub(r"\s|（[^）]*）|\([^)]*\)|公司|有限|集團|企業", "", n or "").lower()

    contribs = []   # {section,date,shares,pct,holders,rows}
    for sec, rows in sections.items():
        if sec == "ctrl":
            data = [r for r in rows if not r.get("subtotal")]
            sub = next((r for r in rows if r.get("subtotal")), None)
            def _pack_details(rs):
                seen_h = {}
                for r in rs:
                    nm = clean_holder_name(r.get("name"))
                    if not nm:
                        continue
                    k = norm(nm)
                    if k not in seen_h or (r.get("shares") or 0) > (seen_h[k].get("shares") or 0):
                        seen_h[k] = {"name": nm, "shares": r.get("shares") or 0, "pct": r.get("pct")}
                return sorted(seen_h.values(), key=lambda x: -(x.get("shares") or 0))

            if sub and data:
                ends = Counter(r["end"] for r in data)
                dets = _pack_details(data)
                contribs.append(dict(section=sec, date=sub.get("end") or (ends.most_common(1)[0][0] if ends else None),
                                     shares=sub["shares"], pct=sub.get("pct"),
                                     holders=[x["name"] for x in dets[:8]],
                                     holderDetails=dets[:15], rows=data))
            elif data:
                top = max(data, key=lambda r: r["shares"])
                dets = _pack_details([top] + [r for r in data if r is not top])
                contribs.append(dict(section=sec, date=top["end"], shares=top["shares"], pct=top["pct"],
                                     holders=[x["name"] for x in dets[:8]],
                                     holderDetails=dets[:15], rows=data))
        else:
            by_date = {}
            seen = {}
            for r in rows:
                if r.get("subtotal"):
                    continue
                key = (norm(r["name"]), r["end"])
                if key in seen:            # 同节同股东同日期去重
                    seen[key]["shares"] = max(seen[key]["shares"], r["shares"])
                    continue
                seen[key] = r
                g = by_date.setdefault(r["end"], {"shares": 0, "holders": [], "pcts": [], "rows": []})
                g["shares"] += r["shares"]
                if r.get("pct"):
                    g["pcts"].append(r["pct"])
                g["holders"].append(r["name"])
                g["rows"].append(r)
            for end, g in by_date.items():
                dets = []
                for r in g["rows"]:
                    nm = clean_holder_name(r.get("name"))
                    if nm:
                        dets.append({"name": nm, "shares": r.get("shares") or 0, "pct": r.get("pct")})
                dets.sort(key=lambda x: -(x.get("shares") or 0))
                contribs.append(dict(section=sec, date=end, shares=g["shares"],
                                     pct=round(sum(g["pcts"]), 2) if g["pcts"] else None,
                                     holders=[x["name"] for x in dets[:10]],
                                     holderDetails=dets[:20], rows=g["rows"]))

    # ctrl 节股东若已完整包含于其他节(同日期), 丢弃(超集覆盖)
    for c in [c for c in contribs if c["section"] == "ctrl"]:
        if not c["rows"]:
            continue
        others = [x for x in contribs if x["section"] != "ctrl" and x["date"] == c["date"]]
        other_names = set()
        for x in others:
            for r in x["rows"]:
                other_names.add(norm(r["name"]))
        ctrl_names = {norm(r["name"]) for r in c["rows"]}
        if ctrl_names and ctrl_names <= other_names:
            c["drop"] = True

    merged = {}
    for c in contribs:
        if c.get("drop") or not c["date"]:
            continue
        c["cat"], c["catKey"] = CAT_BY_SECTION[c["section"]]
        m = merged.setdefault(c["date"], dict(date=c["date"], shares=0, pct=None, cat=[], catKey=c["catKey"], holders=[], holderDetails=[], src_sections=[]))
        m["shares"] += c["shares"]
        if c.get("pct") is not None and not m["src_sections"]:
            m["pct"] = c["pct"]          # 单一来源时保留披露占比
        m["cat"].append(c["cat"])
        m["holders"] += c["holders"]
        m["holderDetails"] += c.get("holderDetails") or []
        m["src_sections"].append(c["section"])
    for m in merged.values():
        if len(set(m["src_sections"])) > 1:
            m["pct"] = None   # 多类股东合并, 单一披露占比不再适用
        # 去重并按持股数降序排列 holderDetails
        dedup = {}
        for hd in m.get("holderDetails") or []:
            k = norm(hd["name"])
            if k not in dedup or (hd.get("shares") or 0) > (dedup[k].get("shares") or 0):
                dedup[k] = hd
        m["holderDetails"] = sorted(dedup.values(), key=lambda x: -(x.get("shares") or 0))[:20]
        m["holders"] = [x["name"] for x in m["holderDetails"]]
    return list(merged.values())


def fetch_official_lockups(stocks, listing_map):
    """stocks: [{code,name}]; listing_map: {code: listing_iso}
    返回 {code: {events:[...], src: url}}"""
    out = load("hk_official.json") or {}
    todo = []
    today = dt.date.today()
    for s in stocks:
        code, ld = s["code"], listing_map.get(s["code"])
        if not ld:
            continue
        try:
            ld_ = dt.date.fromisoformat(ld)
        except Exception:
            continue
        # 上市未满约16个月的才有锁定期事件需要解析
        if ld_ < today - dt.timedelta(days=500):
            continue
        if code in out and out[code].get("events"):
            continue          # 仅缓存成功结果; 失败条目每次运行自动重试
        todo.append(s)
    if todo:
        # 并行下载 PDF (requests 线程安全), 串行解析 (PyMuPDF 非线程安全)
        def dl(s):
            code = s["code"]
            try:
                sid = get_stock_id(code)
                if not sid:
                    return code, []
                urls = find_allotment_pdfs(code, sid, listing_map[code])
                paths = []
                for k, url in enumerate(urls):
                    pdf = os.path.join(CACHE, f"allot_{code}_{k}.pdf")
                    if not os.path.exists(pdf):
                        rr = requests.get(url, headers=UA, timeout=40)
                        rr.raise_for_status()
                        with open(pdf, "wb") as f:
                            f.write(rr.content)
                    paths.append((pdf, url))
                return code, paths
            except Exception:
                return code, []
        with cf.ThreadPoolExecutor(6) as ex:
            results = dict(ex.map(dl, todo))
        done = 0
        for code, paths in results.items():
            if not paths:
                out[code] = {"events": [], "src": None, "note": "未找到配发结果公告"}
                continue
            best = None
            for pdf, url in paths:
                try:
                    secs = parse_lockup_section(pdf)
                    evs = summarize(secs)
                except Exception:
                    continue
                if evs and (best is None or len(evs) > len(best["events"])):
                    best = {"events": evs, "src": url}
            if best:
                out[code] = best
            else:
                out[code] = {"events": [], "src": paths[0][1], "note": "公告中未解析到禁售承诺章节"}
            done += 1
            if done % 10 == 0:      # 增量落盘, 中断可续
                save("hk_official.json", out)
        save("hk_official.json", out)
    return out


if __name__ == "__main__":
    import sys
    # 单测: python3 hk_official.py 07618 2025-12-11
    code, ld = sys.argv[1], sys.argv[2]
    sid = get_stock_id(code)
    print("stockId:", sid)
    url = find_allotment_pdf(code, sid, ld)
    print("pdf:", url)
    import fitz as _f
    pdf = f"/tmp/allot_{code}.pdf"
    open(pdf, "wb").write(requests.get(url, headers=UA, timeout=40).content)
    secs = parse_lockup_section(pdf)
    for k, v in secs.items():
        print(k, len(v), v[:3])
    print(json.dumps(summarize(secs), ensure_ascii=False, indent=1))
