#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""港股稳健抓取器。

港交所 titleSearchServlet 的两个坑（都踩过）：
  1. 跨多日窗口会静默截断：一次查 15 天以上，返回条数被压到 ~140 条上限，
     超出部分直接丢弃，且 recordCnt 也只报截断后的数 → 必须小窗口切片。
  2. 单日全市场查询不截断（实测单日 1800 条可完整取回），是唯一能拿到
     "全市场不漏" 的方式。

策略：两条腿走路
  A) 全市场逐日扫描（weekday 才查）→ 覆盖当天所有上市公司，不依赖名录
  B) 名录内单股 15 天分片 → 补 A 中因分页/限流可能漏掉的条目

结果按 id 去重后写入 feed。
"""
import os, sys, json, re, time, datetime as dt

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_data as B

OUT = os.path.join(B.DATA, "hk_day.jsonl")


def ev_from_row(code, x, fallback=""):
    title = B.clean(x.get("TITLE") or "")
    cat = B.clean(x.get("LONG_TEXT") or x.get("SHORT_TEXT") or "")
    cats, imp = B.classify(title, cat)
    return {
        "id": B.mk_id("HK", x.get("NEWS_ID") or (code + (x.get("DATE_TIME") or ""))),
        "mk": "HK", "c": code, "t": B.normalize_hk_title(title),
        "dt": B.norm_date(x.get("DATE_TIME"), fallback), "cat": cats, "imp": imp,
        "u": B.url_hk_doc(x.get("FILE_LINK")), "src": cat,
        "sz": x.get("FILE_INFO") or "", "tp": x.get("FILE_TYPE") or "",
    }


def scan_market_days(frm, to, out_f, verbose=True):
    """A) 全市场逐日扫描。每只股票一行：STOCK_CODE 可能是 '00700<br/>80700'。"""
    d0 = dt.date.fromisoformat(frm)
    d1 = dt.date.fromisoformat(to)
    day = d0
    n_all = 0
    while day <= d1:
        if day.weekday() >= 5:          # 周末港交所无公告，跳过
            day += dt.timedelta(days=1)
            continue
        ds = day.strftime("%Y-%m-%d")
        rows = []
        for attempt in range(3):
            try:
                rows, rec_cnt = B.hk_search("-1", day.strftime("%Y%m%d"), day.strftime("%Y%m%d"),
                                            row=3000, lang="ZH")
                if rec_cnt and int(rec_cnt) > len(rows):
                    print("  [警告] %s 港交所返回 %d/%s 条，可能存在截断" % (ds, len(rows), rec_cnt), flush=True)
                break
            except Exception:
                time.sleep(2.0 * (attempt + 1))
        n = 0
        for x in rows:
            raw_code = (x.get("STOCK_CODE") or "").replace("<br/>", " ").replace("<br>", " ")
            # 一条公告可能对应多个股票代码（同步上市 / ETF 合订），分隔符有
            # "," / "&" / 空白 三种形态，必须全部拆开，否则会粘成
            # "031970919783197" 这种假代码，按股票查询时永远命中不到
            for code in re.split(r"[,&\s]+", raw_code):
                code = code.strip()
                if not code:
                    continue
                if code.isdigit() and 1 <= len(code) <= 5:
                    code = code.zfill(5)
                elif len(code) == 6 and code.startswith("0") and code.isdigit():
                    # ETF「基金代号+股份代号」格式：083081 → 83081
                    code = code[1:]
                elif len(code) > 5 and code.isdigit():
                    # 极少数粘连：按 5 位一组切开
                    parts = [code[i:i + 5] for i in range(0, len(code), 5)]
                    for pc in parts:
                        if len(pc) == 5:
                            out_f.write(json.dumps(ev_from_row(pc, x, ds), ensure_ascii=False,
                                                   separators=(",", ":")) + "\n")
                            n += 1
                    continue
                if len(code) != 5:
                    continue
                out_f.write(json.dumps(ev_from_row(code, x, ds), ensure_ascii=False,
                                       separators=(",", ":")) + "\n")
                n += 1
        out_f.flush()
        n_all += n
        if verbose:
            print("  %s 全市场 %d 条(原始 %d) → %d 行" % (ds, len(rows), len(rows), n), flush=True)
        time.sleep(0.25)
        day += dt.timedelta(days=1)
    return n_all


def scan_stocks_shards(codes_with_id, frm, to, out_f, verbose=True):
    """B) 名录内单股 15 天分片补漏。"""
    n = 0
    for code, sid in codes_with_id:
        try:
            for e in B.fetch_hk_stock(code, sid, frm, to):
                out_f.write(json.dumps(e, ensure_ascii=False, separators=(",", ":")) + "\n")
                n += 1
        except Exception:
            pass
        out_f.flush()
        if verbose and n and n % 200 < 5:
            print("  单股分片累计 %d 条" % n, flush=True)
    return n


if __name__ == "__main__":
    days = int(sys.argv[1]) if len(sys.argv) > 1 else 120
    # --fast 只跑全市场逐日扫描（几分钟），跳过 3000 只单股分片（半小时以上）。
    # GitHub Actions 的日常增量用 --fast，手动全量补漏才跑完整两路。
    fast = "--fast" in sys.argv
    today = dt.date.today()
    frm = today - dt.timedelta(days=days)
    uni = json.load(open(B.UNIV, encoding="utf-8"))
    sid, _ = B.hk_stock_map()
    pairs = [(x["c"], sid.get(x["c"])) for x in uni["HK"]["all"] if sid.get(x["c"])]
    print("[HK] 窗口 %s → %s  名录 %d 只%s" %
          (frm, today, len(pairs), "  (仅全市场逐日)" if fast else ""), flush=True)
    with open(OUT, "w", encoding="utf-8") as f:
        a = scan_market_days(frm.isoformat(), today.isoformat(), f)
        print("[HK] 全市场逐日 %d 行" % a, flush=True)
        b = 0
        if not fast:
            b = scan_stocks_shards(pairs, frm.isoformat(), today.isoformat(), f)
            print("[HK] 单股分片 %d 行" % b, flush=True)
    print("[HK] -> %s" % OUT, flush=True)
