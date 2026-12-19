#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
L3 跨模块合成快照构建器 (tools/build_l3_cache.py)
从仓库现有本地数据源提炼轻量级 shared/l3-snapshot.json，供：
  - brief/index.html（每日投研晨报）
  - ticker/index.html（单股全景工作台）
  - portfolio/index.html（组合风控工作台）
极速加载（替代浏览器端下载 76MB events/data.js + 11.5MB short/data/hk.json + 9.6MB hkconnect/series.json + 5.5MB ah_data.js）。
"""
import datetime
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "shared" / "l3-snapshot.json"
CN_TZ = datetime.timezone(datetime.timedelta(hours=8))

# 常用繁体→简体映射（兜底规范港股简称）
T2S = {
    "處": "处", "盤": "盘", "還": "还", "週": "周", "審": "审", "級": "级", "辦": "办", "國": "国",
    "勵": "励", "組": "组", "營": "营", "戶": "户", "終": "终", "歷": "历", "協": "协", "純": "纯",
    "擔": "担", "變": "变", "論": "论", "倉": "仓", "決": "决", "贖": "赎", "無": "无", "責": "责",
    "獨": "独", "篩": "筛", "貸": "贷", "與": "与", "評": "评", "損": "损", "資": "资", "權": "权",
    "遺": "遗", "討": "讨", "業": "业", "過": "过", "約": "约", "併": "并", "產": "产", "強": "强",
    "見": "见", "績": "绩", "調": "调", "發": "发", "讓": "让", "據": "据", "證": "证", "時": "时",
    "釋": "释", "實": "实", "層": "层", "報": "报", "準": "准", "價": "价", "職": "职", "開": "开",
    "認": "认", "劃": "划", "歸": "归", "執": "执", "訴": "诉", "動": "动", "議": "议", "規": "规",
    "債": "债", "計": "计", "監": "监", "則": "则", "獎": "奖", "條": "条", "確": "确", "額": "额",
    "聯": "联", "預": "预", "連": "连", "選": "选", "財": "财", "銷": "销", "訟": "讼", "紀": "纪",
    "違": "违", "結": "结", "點": "点", "內": "内", "關": "关", "項": "项", "員": "员", "負": "负",
    "東": "东", "會": "会", "淨": "净", "衝": "冲", "擁": "拥", "屬": "属", "簡": "简", "換": "换",
    "離": "离", "質": "质", "風": "风", "續": "续", "經": "经", "環": "环", "採": "采", "託": "托",
    "盡": "尽", "佔": "占", "辭": "辞", "購": "购", "閱": "阅", "問": "问", "顧": "顾", "復": "复",
    "總": "总", "務": "务", "險": "险", "別": "别", "錢": "钱", "際": "际", "記": "记", "潤": "润",
    "數": "数", "師": "师", "轉": "转", "償": "偿", "騰": "腾", "訊": "讯", "華": "华", "豐": "丰",
    "網": "网", "團": "团", "車": "车", "藥": "药", "醫": "医", "銀": "银", "電": "电", "氣": "气",
    "鐵": "铁", "農": "农", "廣": "广", "亞": "亚", "龍": "龙", "鳳": "凤", "創": "创", "維": "维",
    "達": "达", "邁": "迈", "賽": "赛", "雲": "云", "體": "体", "學": "学", "樂": "乐", "視": "视",
    "億": "亿", "萬": "万", "匯": "汇", "滙": "汇", "郵": "邮", "儲": "储", "礦": "矿", "鋼": "钢",
    "鋁": "铝", "銅": "铜", "陸": "陆", "島": "岛", "灣": "湾", "邊": "边", "頭": "头", "機": "机",
    "構": "构", "寧": "宁", "長": "长", "發": "发", "國": "国", "眾": "众", "雙": "双", "萬": "万",
    "億": "亿", "寶": "宝", "馬": "马", "鳥": "鸟", "鳳": "凤", "黃": "黄", "黑": "黑", "點": "点",
    "傳": "传", "統": "统", "線": "线", "纜": "缆", "纖": "纤", "紙": "纸", "紡": "纺", "織": "织",
    "絲": "丝", "綠": "绿", "紅": "红", "藍": "蓝", "麗": "丽", "陽": "阳", "陰": "阴", "隱": "隐",
    "開": "开", "門": "门", "問": "问", "聞": "闻", "間": "间", "閃": "闪", "閱": "阅", "隊": "队",
    "際": "际", "隨": "随", "陸": "陆", "電": "电", "震": "震", "靈": "灵", "飛": "飞", "餐": "餐",
    "飲": "饮", "飾": "饰", "館": "馆", "首": "首", "騰": "腾", "魚": "鱼", "麥": "麦", "麵": "面",
}

ANN_KEEP_KINDS = {
    "buyback", "insider", "result", "issue", "dividend",
    "increase", "decrease", "mna", "pledge", "incentive"
}


def t2s(s):
    if not s:
        return s
    return "".join(T2S.get(ch, ch) for ch in str(s))


def load_json(rel):
    p = ROOT / rel
    if not p.exists():
        return {}
    try:
        return json.loads(p.read_text(encoding="utf-8"))
    except Exception:
        return {}


def load_js_json(rel):
    p = ROOT / rel
    if not p.exists():
        return {}
    try:
        raw = p.read_text(encoding="utf-8")
        eq = raw.find("=")
        if eq < 0:
            return {}
        return json.loads(raw[eq + 1:].strip().rstrip(";"))
    except Exception:
        return {}


def norm_code(c):
    s = str(c or "").strip().upper()
    # Strip leading market prefixes like HK:, US:, SH:, SZ:
    s = re.sub(r"^(HK|SH|SZ|SS|US):", "", s)
    # Strip trailing suffixes like .HK, .SH, .SZ, .US
    s = re.sub(r"\.(HK|SH|SZ|SS|US)$", "", s)
    if s.isdigit() and len(s) < 5:
        s = s.zfill(5)
    return s


def extract_si_shares(v):
    """兼容 short/data/hk.json 的 {'sh':..., 'hkd':...} 对象与纯数字两种格式。"""
    if v is None:
        return None
    if isinstance(v, dict):
        sh = v.get("sh")
        return float(sh) if sh is not None else None
    try:
        return float(v)
    except Exception:
        return None


def extract_si_hkd(v):
    if isinstance(v, dict) and v.get("hkd") is not None:
        try:
            return float(v["hkd"])
        except Exception:
            return None
    return None


def latest_non_null(arr):
    if not isinstance(arr, list):
        return None
    for v in arr:
        if isinstance(v, (int, float)):
            return float(v)
    return None


def build_macro_snapshot(fx_gov=None):
    m = load_json("macro/data.json")
    if not m:
        return {}
    ind = m.get("ind") or {}
    derived = m.get("derived") or {}

    def last_ind(key):
        obj = ind.get(key)
        if not isinstance(obj, dict):
            return None
        val = obj.get("last")
        if val is None and obj.get("pts"):
            val = obj["pts"][-1][1]
        return {"v": round(float(val), 3) if val is not None else None, "d": obj.get("date") or ""}

    vix = last_ind("VIXCLS")
    us10y = last_ind("DGS10")
    real10y = last_ind("DFII10")
    t10y2y = last_ind("T10Y2Y")
    hy_oas = last_ind("BAMLH0A0HYM2")
    cpi_obj = derived.get("cpi_yoy") or {}
    cpi = {"v": round(float(cpi_obj["last"]), 2), "d": cpi_obj.get("date", "")} if cpi_obj.get("last") is not None else None

    cny_val = None
    if isinstance(fx_gov, dict) and fx_gov.get("USDCNY") is not None:
        cny_val = round(float(fx_gov["USDCNY"]), 4)
    else:
        cny = m.get("cny") or {}
        if isinstance(cny, dict) and cny.get("last") is not None:
            cny_val = round(float(cny["last"]), 4)
        elif isinstance(m.get("fx"), list):
            for x in m["fx"]:
                if "CNY" in str(x.get("en", "")).upper() or "CNY" in str(x.get("code", "")).upper():
                    cny_val = x.get("price")
                    break

    gold_val = None
    for x in (m.get("cmd") or []):
        if str(x.get("en", "")).lower() == "gold" or "黄金" in str(x.get("name", "")):
            gold_val = x.get("price")
            break

    vix_v = vix["v"] if vix and vix["v"] is not None else 16.0
    hy_v = hy_oas["v"] if hy_oas and hy_oas["v"] is not None else 3.5
    if vix_v >= 25 or hy_v >= 4.5:
        regime = {"tag": "Risk-Off (高波动避险)", "tone": "warn", "note": f"VIX {vix_v:.1f} / HY OAS {hy_v:.2f}%，建议压缩净敞口并防高 Beta 回撤"}
    elif vix_v >= 20 or hy_v >= 3.8:
        regime = {"tag": "Neutral-Cautious (震荡偏谨慎)", "tone": "neu", "note": f"VIX {vix_v:.1f} / HY OAS {hy_v:.2f}%，重视选股 Alpha 与对冲保护"}
    else:
        regime = {"tag": "Risk-On (低波顺周期)", "tone": "ok", "note": f"VIX {vix_v:.1f} / HY OAS {hy_v:.2f}%，风险偏好平稳"}

    return {
        "updated": m.get("updated_cn") or "",
        "regime": regime,
        "vix": vix,
        "us10y": us10y,
        "real10y": real10y,
        "t10y2y": t10y2y,
        "hy_oas": hy_oas,
        "cpi_yoy": cpi,
        "sofr": last_ind("SOFR"),
        "ig_oas": last_ind("BAMLC0A0CM"),
        "usdcny": cny_val,
        "usdcny_asof": (fx_gov or {}).get("asof") if isinstance(fx_gov, dict) else None,
        "gold": gold_val,
    }


def build_calendar_upcoming(today_iso):
    cal = load_json("calendar/data/calendar_data.json")
    evs = cal.get("events") or []
    t0 = datetime.date.fromisoformat(today_iso)
    out = []
    for e in evs:
        ds = str(e.get("date") or "")[:10]
        if len(ds) != 10:
            continue
        try:
            dd = (datetime.date.fromisoformat(ds) - t0).days
        except Exception:
            continue
        if 0 <= dd <= 14:
            out.append({
                "d": ds,
                "dd": dd,
                "cat": e.get("cat") or e.get("type") or "",
                "mkt": e.get("mkt") or e.get("market") or "",
                "title": (e.get("title") or e.get("name") or "")[:60],
                "code": norm_code(e.get("code") or ""),
                "imp": e.get("imp") or e.get("stars") or 0,
            })
    out.sort(key=lambda x: (x["dd"], -(x["imp"] or 0)))
    return out[:60]


def sample_indices(total_len, n_pts=12, step=5):
    """取最近 ~56 个交易日等步长(默认5日=周频)采样索引，保证包含最新交易日。"""
    if total_len <= 0:
        return []
    idxs = []
    pos = total_len - 1
    while pos >= 0 and len(idxs) < n_pts:
        idxs.append(pos)
        pos -= step
    idxs.reverse()
    return idxs


def build_stocks_index(today_iso):
    stocks = {}

    def touch(code, name=None, prefer_name=False):
        k = norm_code(code)
        if not k:
            return None
        if k not in stocks:
            stocks[k] = {"n": t2s(name) if name else k}
        elif name and (prefer_name or stocks[k].get("n") == k):
            stocks[k]["n"] = t2s(name)
        return stocks[k]

    # 1. hkconnect meta + latest southbound ratio & 20d delta
    hk_meta = load_json("hkconnect/data/meta.json")
    for x in (hk_meta.get("stocks") or []):
        o = touch(x.get("c"), x.get("n"))
        if o:
            if x.get("s"):
                o["s"] = x["s"]
            if x.get("i"):
                o["i"] = x["i"]

    hk_ser = load_json("hkconnect/data/series.json")
    hk_dates = hk_ser.get("dates") or []
    hk_ratios = hk_ser.get("ratio") or {}
    if hk_dates and hk_ratios:
        for c, arr in hk_ratios.items():
            if not isinstance(arr, list) or not arr:
                continue
            last_r = next((v for v in reversed(arr) if v is not None), None)
            if last_r is None:
                continue
            prev20 = arr[-21] if len(arr) >= 21 and arr[-21] is not None else None
            o = touch(c)
            if o:
                o["hkc"] = round(float(last_r), 2)
                if prev20 is not None:
                    o["hkc20"] = round(float(last_r) - float(prev20), 2)

    # 2. short/data/hk.json — Simplified names, SI, SI%, HKD value, mcap(亿), SR%, DTC, ADV(亿港元), 12W sparkline
    sh = load_json("short/data/hk.json")
    sh_names = sh.get("names") or {}
    si_last = sh.get("si_last") or {}
    si_prev = sh.get("si_prev") or {}
    mcap_map = sh.get("mcap") or {}
    px_map = sh.get("pxlast") or {}
    shares_map = sh.get("shares") or {}
    charts = sh.get("chart") or {}
    chart_dates = sh.get("chart_dates") or []

    sp_idx = sample_indices(len(chart_dates), n_pts=12, step=5) if chart_dates else []
    sp_dates = [chart_dates[i][5:] for i in sp_idx] if sp_idx else []  # MM-DD

    all_sh_codes = set(sh_names) | set(si_last) | set(charts)
    for c in all_sh_codes:
        # short/data/hk.json uses clean Simplified Chinese names; prefer them for consistent search/display
        o = touch(c, sh_names.get(c), prefer_name=bool(sh_names.get(c)))
        if not o:
            continue
        px = px_map.get(c)
        if px is not None:
            o["px"] = round(float(px), 3)
        mc = mcap_map.get(c)
        if mc is not None and float(mc) > 0:
            mc_f = float(mc)
            o["mc"] = round(mc_f / 1e8, 1) if mc_f > 1e6 else round(mc_f, 1)

        si_sh = extract_si_shares(si_last.get(c))
        si_prev_sh = extract_si_shares(si_prev.get(c))
        si_hkd = extract_si_hkd(si_last.get(c))
        tot_sh = shares_map.get(c)
        if si_sh is not None:
            o["si"] = round(si_sh / 1e4, 1)  # 万股
            if si_hkd is not None:
                o["siV"] = round(si_hkd / 1e8, 2)  # 亿港元
            if tot_sh and float(tot_sh) > 0:
                o["siPct"] = round(si_sh / float(tot_sh) * 100.0, 2)
                if si_prev_sh is not None:
                    o["siChg"] = round((si_sh - si_prev_sh) / float(tot_sh) * 100.0, 3)
            if si_prev_sh is not None:
                o["siP"] = round(si_prev_sh / 1e4, 1)

        arr = charts.get(c) or []
        if arr:
            last_sr = next((row[1] for row in reversed(arr) if len(row) > 1 and row[1] is not None), None)
            if last_sr is not None:
                o["sr"] = round(float(last_sr), 2)
            turns = [float(row[2]) for row in reversed(arr) if len(row) > 2 and row[2] and float(row[2]) > 0][:20]
            if turns:
                avg_turn = sum(turns) / len(turns)
                o["adv"] = round(avg_turn / 1e8, 2)  # 近20日日均成交额（亿港元）
                if px and float(px) > 0 and si_sh is not None:
                    avg_vol = avg_turn / float(px)
                    if avg_vol > 0:
                        o["dtc"] = round(si_sh / avg_vol, 1)

            # 12-week Sparkline aligned to sp_idx (when chart len matches chart_dates)
            if sp_idx and len(arr) == len(chart_dates):
                sp_p = [round(float(arr[i][0]), 2) if len(arr[i]) > 0 and arr[i][0] is not None else None for i in sp_idx]
                sp_s = [round(float(arr[i][1]), 1) if len(arr[i]) > 1 and arr[i][1] is not None else None for i in sp_idx]
                sp_h = [round(float(arr[i][3]), 2) if len(arr[i]) > 3 and arr[i][3] is not None else None for i in sp_idx]
                sp_obj = {"p": sp_p, "s": sp_s}
                if any(v is not None for v in sp_h):
                    sp_obj["h"] = sp_h
                o["sp"] = sp_obj

    # 3. technical/scores.json — 量化技术面与多因子评分 (866 HK Connect stocks)
    tech_data = load_json("technical/scores.json")
    tech_asof = tech_data.get("asof") or ""
    for row in (tech_data.get("rows") or []):
        k = norm_code(row.get("code"))
        if not k or k not in stocks:
            continue
        t_obj = {}
        if row.get("comp_tech") is not None:
            t_obj["tc"] = round(float(row["comp_tech"]), 3)
        if row.get("comp_pctile") is not None:
            t_obj["tp"] = round(float(row["comp_pctile"]), 1)
        if row.get("comp_v2") is not None:
            t_obj["cv2"] = round(float(row["comp_v2"]), 3)
        if row.get("comp_v2_pct") is not None:
            t_obj["cv2p"] = round(float(row["comp_v2_pct"]), 1)
        if row.get("tech_state"):
            t_obj["ts"] = str(row["tech_state"])
        for src_k, dst_k in [("rsi", "rsi"), ("ma20_dist", "m20"), ("ma60_dist", "m60"), ("ret_YTD", "ytd"), ("from_52h", "h52")]:
            v = row.get(src_k)
            if isinstance(v, (int, float)):
                t_obj[dst_k] = round(float(v), 1)
        if t_obj:
            stocks[k]["tech"] = t_obj

    # 4. events/data.js — extract up to 3 most recent key events per stock
    ev_obj = load_js_json("events/data.js")
    if ev_obj:
        ev_map = ev_obj.get("events") or {}
        for c, node in ev_map.items():
            k = norm_code(c)
            if k not in stocks:
                continue
            evs = (node.get("ev") or []) if isinstance(node, dict) else []
            if not evs:
                continue
            recent = sorted(evs, key=lambda x: str(x.get("d") or ""), reverse=True)[:3]
            stocks[k]["ev"] = [[str(x.get("d") or ""), str(x.get("t") or ""), str(x.get("st") or "")[:24]] for x in recent]

    # 5. compare/fin-data.json — fix HK:0700 prefix & rec["data"][field] time series structure
    cf = load_json("compare/fin-data.json")
    for c, rec in (cf.get("stocks") or {}).items():
        if not str(c).upper().startswith("HK:") and not (str(c).isdigit() and len(str(c)) <= 5):
            continue
        k = norm_code(c)
        if k not in stocks or not isinstance(rec, dict):
            continue
        data_map = rec.get("data") if isinstance(rec.get("data"), dict) else rec
        val = {}
        for src_k, dst_k in [
            ("roe", "roe"),
            ("revenueGrowth", "revG"),
            ("grossMargin", "gm"),
            ("netMargin", "nm"),
            ("operatingMargin", "om"),
        ]:
            raw_v = data_map.get(src_k)
            num_v = latest_non_null(raw_v) if isinstance(raw_v, list) else (float(raw_v) if isinstance(raw_v, (int, float)) else None)
            if num_v is not None:
                val[dst_k] = round(num_v * 100 if abs(num_v) <= 2 else num_v, 1)
        if val:
            val["src"] = "compare"
            stocks[k]["fin"] = val

    # 5b. shared/yf-consensus.json fallback for fin metrics (roe, revG, gm, om)
    yf_obj = load_json("shared/yf-consensus.json")
    for c, rec in (yf_obj.get("stocks") or {}).items():
        k = norm_code(c)
        if k not in stocks or not isinstance(rec, dict):
            continue
        fin = stocks[k].get("fin") or {}
        changed = False
        for src_k, dst_k in [("roe", "roe"), ("revenueGrowth", "revG"), ("grossMargin", "gm"), ("operatingMargin", "om")]:
            if dst_k not in fin and isinstance(rec.get(src_k), (int, float)):
                v = float(rec[src_k])
                fin[dst_k] = round(v * 100 if abs(v) <= 2 else v, 1)
                changed = True
        if changed:
            fin.setdefault("src", "yf")
            stocks[k]["fin"] = fin

    # 6. AHPremium/data/ah_data.js — A/H premium & historical percentile for dual-listed HK stocks
    ah_obj = load_js_json("AHPremium/data/ah_data.js")
    ah_asof = (ah_obj.get("meta") or {}).get("asof") or ""
    for item in (ah_obj.get("stocks") or []):
        hk_c = norm_code(item.get("hk"))
        if not hk_c or hk_c not in stocks:
            continue
        prem = item.get("latestPrem")
        if prem is None:
            continue
        ser = item.get("series") or []
        prems = [float(r[3]) for r in ser if isinstance(r, list) and len(r) >= 4 and isinstance(r[3], (int, float))]
        pct = None
        if len(prems) >= 5:
            below = sum(1 for x in prems if x <= float(prem))
            pct = round(below / len(prems) * 100.0, 0)
        stocks[hk_c]["ah"] = {
            "a": str(item.get("a") or ""),
            "p": round(float(prem), 2),
            "pa": round(float(item["latestA"]), 2) if item.get("latestA") is not None else None,
            "ph": round(float(item["latestH"]), 2) if item.get("latestH") is not None else None,
            "pp": pct,
        }

    # 7. announcement/data/events.js — recent 14-day key announcements for HK stocks
    ann_obj = load_js_json("announcement/data/events.js")
    ann_asof = ann_obj.get("asof") or ""
    t0 = datetime.date.fromisoformat(today_iso)
    cutoff_ymd = (t0 - datetime.timedelta(days=14)).strftime("%Y%m%d")
    ann_by_code = {}
    for row in (ann_obj.get("rows") or []):
        # cols: ['i','m','c','t','d','k','p','u','s','g','x']
        if len(row) < 6 or row[1] != "HK":
            continue
        d_raw = str(row[4] or "")
        ymd = d_raw[:8]
        if len(ymd) != 8 or ymd < cutoff_ymd:
            continue
        kinds = [x.strip() for x in str(row[5] or "").split(",") if x.strip()]
        if not any(x in ANN_KEEP_KINDS for x in kinds):
            continue
        k = norm_code(row[2])
        if k not in stocks:
            continue
        ds = f"{ymd[:4]}-{ymd[4:6]}-{ymd[6:8]}"
        title = t2s(str(row[3] or "")).strip()[:36]
        bucket = ann_by_code.setdefault(k, [])
        if len(bucket) < 3:
            bucket.append([ds, ",".join(kinds), title])
    for k, items in ann_by_code.items():
        stocks[k]["ann"] = items

    # 8. Unified Universe (shared/universe.json) + YF Consensus + US Short
    uni = load_json("shared/universe.json")
    yfc = (load_json("shared/yf-consensus.json").get("stocks") or {})
    us_sh = load_json("short/data/us.json")
    us_px = us_sh.get("pxlast") or {}

    for mkt_key, mkt_tag in (("hk", "HK"), ("a", "A"), ("us", "US")):
        for item in (uni.get(mkt_key) or []):
            raw_c = item.get("raw_code") if mkt_key == "a" else item.get("code")
            o = touch(raw_c, item.get("name"), prefer_name=(mkt_key != "hk"))
            if not o:
                continue
            o["mkt"] = mkt_tag
            if item.get("sector") and not o.get("s"):
                o["s"] = item["sector"]
            if item.get("indices"):
                o["idx"] = item["indices"]
            k = norm_code(raw_c)
            yf_d = yfc.get(k) or yfc.get(item.get("code")) or {}
            if yf_d:
                if yf_d.get("price") is not None and o.get("px") is None:
                    o["px"] = round(float(yf_d["price"]), 3)
                if yf_d.get("marketCap") is not None and o.get("mc") is None:
                    o["mc"] = round(float(yf_d["marketCap"]) / 1e8, 1)
                if yf_d.get("forwardPE") is not None:
                    o["fpe"] = round(float(yf_d["forwardPE"]), 1)
                if yf_d.get("targetMean") is not None:
                    o["tp"] = round(float(yf_d["targetMean"]), 2)
                if yf_d.get("recKey"):
                    o["rec"] = yf_d["recKey"]
            if mkt_tag == "US" and o.get("px") is None and k in us_px and us_px[k] is not None:
                o["px"] = round(float(us_px[k]), 2)

    # Also attach A/US announcements to matched stocks
    for row in (ann_obj.get("rows") or []):
        if len(row) < 6 or row[1] not in ("A", "US"):
            continue
        d_raw = str(row[4] or "")
        ymd = d_raw[:8]
        if len(ymd) != 8 or ymd < cutoff_ymd:
            continue
        kinds = [x.strip() for x in str(row[5] or "").split(",") if x.strip()]
        if not any(x in ANN_KEEP_KINDS for x in kinds):
            continue
        k = norm_code(row[2])
        if k not in stocks:
            continue
        ds = f"{ymd[:4]}-{ymd[4:6]}-{ymd[6:8]}"
        title = t2s(str(row[3] or "")).strip()[:36]
        bucket = stocks[k].setdefault("ann", [])
        if len(bucket) < 3:
            bucket.append([ds, ",".join(kinds), title])

    asof = {
        "short_daily": sh.get("asof_daily") or "",
        "short_si": sh.get("asof_si") or "",
        "hkconnect": hk_dates[-1] if hk_dates else "",
        "technical": tech_asof,
        "ah": ah_asof,
        "ann": ann_asof,
    }
    return stocks, asof, sp_dates


def build_l3_snapshot():
    now_cn = datetime.datetime.now(CN_TZ)
    today_iso = now_cn.strftime("%Y-%m-%d")
    l1 = load_json("shared/l1-governance.json")
    macro = build_macro_snapshot(l1.get("fx"))
    cal_upcoming = build_calendar_upcoming(today_iso)
    stocks, asof, sp_dates = build_stocks_index(today_iso)
    asof["macro"] = macro.get("updated") or ""
    fx = l1.get("fx") or {}

    payload = {
        "generated_at": now_cn.strftime("%Y-%m-%d %H:%M"),
        "asof": asof,
        "fx": fx,
        "sp_dates": sp_dates,
        "macro": macro,
        "calendar_14d": cal_upcoming,
        "stocks": stocks,
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    sz_kb = OUT.stat().st_size / 1024
    print(f"[L3 Snapshot] Wrote {OUT} ({sz_kb:.1f} KB, {len(stocks)} stocks, {len(cal_upcoming)} upcoming cal events)")
    for sample in ("00700", "01088", "09903"):
        if sample in stocks:
            print(f"[L3 Snapshot] Sample {sample}:", stocks[sample])
    return payload


if __name__ == "__main__":
    build_l3_snapshot()
