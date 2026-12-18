#!/usr/bin/env python3
"""做空数据分析 · 增量数据更新
每日抓取：
  - 港股沽空(东财) + 港股前复权收盘价(腾讯 qfqday) + 港股通持股(本地 hkconnect) + 港股淡仓(SFC)
  - 美股沽空(FINRA) + 美股前复权收盘价与成交量(Yahoo Finance v8)
自动回补历史末尾缺失/冻结的股价与成交量，更新 short/data/hk.json 与 us.json 的当日榜单、KPI、pxlast、DTC 与图表末尾。
抓取失败时保留旧值，保证站点不中断。
"""
import json, os, re, sys, time, csv, io, urllib.request, datetime, statistics
from concurrent.futures import ThreadPoolExecutor

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))  # short/
REPO = os.path.dirname(BASE)                                        # workbuddy/
DATA = os.path.join(BASE, 'data')
UA = {'User-Agent': 'Mozilla/5.0 (compatible; Google-Agent; +https://developers.google.com/crawling/docs/crawlers-fetchers/google-agent)'}

def get(url, tries=3, timeout=25, headers=None):
    h = dict(UA); h.update(headers or {})
    for i in range(tries):
        try:
            return urllib.request.urlopen(urllib.request.Request(url, headers=h), timeout=timeout).read()
        except Exception:
            if i == tries - 1: raise
            time.sleep(0.6)

def num(s):
    s = str(s).replace(',', '').strip()
    m = re.match(r'(-?[\d.]+)万', s)
    if m: return float(m.group(1)) * 1e4
    m = re.match(r'(-?[\d.]+)亿', s)
    if m: return float(m.group(1)) * 1e8
    try: return float(s)
    except: return None

def latest_weekday():
    d = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=8))).date()
    while d.weekday() >= 5:
        d -= datetime.timedelta(days=1)
    return d

def pending_weekdays(last_iso, max_back=10):
    """列出 chart 最后日期之后缺失的工作日（升序，最多回补 max_back 个）。"""
    out = []
    d = latest_weekday()
    for _ in range(max_back * 2):
        iso = d.strftime('%Y-%m-%d')
        if last_iso and iso <= last_iso:
            break
        out.append(iso)
        d -= datetime.timedelta(days=1)
        while d.weekday() >= 5:
            d -= datetime.timedelta(days=1)
    out.reverse()
    return out

# ---------- 港股前复权日线收盘价（腾讯 fqkline） ----------
def fetch_hk_qfq_prices(codes, days=15):
    """返回 {code: {date: close_price}}"""
    res = {}
    def one(c):
        try:
            url = f"https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param=hk{c},day,,,{days},qfq"
            j = json.loads(get(url, tries=2, timeout=12).decode('utf-8', 'ignore'))
            node = (j.get('data') or {}).get('hk' + c) or {}
            rows = node.get('qfqday') or node.get('day') or []
            out = {}
            for r in rows:
                if len(r) >= 3:
                    try:
                        px = float(r[2])
                        if px > 0:
                            out[r[0]] = round(px, 4)
                    except Exception:
                        pass
            return c, out
        except Exception:
            return c, {}
    with ThreadPoolExecutor(max_workers=16) as ex:
        for c, mp in ex.map(one, codes):
            if mp:
                res[c] = mp
    return res

# ---------- 美股前复权收盘价与成交量（Yahoo Finance v8） ----------
def fetch_us_ohlcv(codes, rng='15d'):
    """返回 {code: {date: (close_price, volume)}}"""
    res = {}
    def one(c):
        sym = c.replace('.', '-')
        try:
            url = f"https://query1.finance.yahoo.com/v8/finance/chart/{sym}?range={rng}&interval=1d"
            j = json.loads(get(url, tries=2, timeout=12).decode('utf-8', 'ignore'))
            r0 = ((j.get('chart') or {}).get('result') or [None])[0]
            if not r0:
                return c, {}
            ts = r0.get('timestamp') or []
            q = ((r0.get('indicators') or {}).get('quote') or [{}])[0]
            adj = ((r0.get('indicators') or {}).get('adjclose') or [{}])[0].get('adjclose')
            closes = adj if adj and len(adj) == len(ts) else (q.get('close') or [])
            vols = q.get('volume') or []
            out = {}
            for i, t in enumerate(ts):
                px = closes[i] if i < len(closes) else None
                vo = vols[i] if i < len(vols) else None
                if px is None or px <= 0:
                    continue
                ds = datetime.datetime.fromtimestamp(t, datetime.timezone.utc).strftime('%Y-%m-%d')
                out[ds] = (round(float(px), 4), int(vo) if vo is not None and vo >= 0 else None)
            return c, out
        except Exception:
            return c, {}
    with ThreadPoolExecutor(max_workers=16) as ex:
        for c, mp in ex.map(one, codes):
            if mp:
                res[c] = mp
    return res

# ---------- 读取本地 hkconnect 港股通持股占比 ----------
def load_hkconnect_pct(iso):
    p = os.path.join(REPO, 'hkconnect', 'data', 'hkex', f'{iso}.json')
    if not os.path.exists(p):
        return {}
    try:
        j = json.load(open(p, encoding='utf-8'))
        out = {}
        items = j if isinstance(j, list) else (j.get('rows') or j.get('data') or [])
        if isinstance(j, dict) and not items:
            for k, v in j.items():
                if re.fullmatch(r'\d{5}', str(k)) and isinstance(v, dict):
                    pct = v.get('pct') or v.get('ratio')
                    if pct is not None:
                        out[k] = round(float(pct), 2)
        for it in items:
            if isinstance(it, dict):
                c = str(it.get('code') or it.get('c') or '').zfill(5)
                pct = it.get('pct') if it.get('pct') is not None else it.get('ratio')
                if re.fullmatch(r'\d{5}', c) and pct is not None:
                    out[c] = round(float(pct), 2)
        return out
    except Exception:
        return {}

# ---------- 港股当日沽空（东财按个股，区间查询一次抓多日）----------
def hk_short_range(codes, d1, d2):
    """按日期区间抓取东财港股沽空，返回 {date: {code: {r,qty,amt,to}}}"""
    res = {}
    def one(c):
        try:
            url = f"https://hk.eastmoney.com/sellshort.html?code={c}&sdate={d1}&edate={d2}"
            html = get(url).decode('utf-8', 'ignore')
        except Exception:
            return c, {}
        out = {}
        for m in re.finditer(r"<tr[^>]*>(.*?)</tr>", html, re.S):
            tds = re.findall(r"<td[^>]*>(.*?)</td>", m.group(1), re.S)
            if len(tds) < 10: continue
            txt = [re.sub(r"<[^>]+>", "", x).replace("&nbsp;", " ").strip() for x in tds]
            if not re.fullmatch(r"\d{5}", txt[1]) or txt[1] != c: continue
            try: r = num(txt[8].replace('%', ''))
            except Exception: r = None
            out[txt[9]] = {'r': r, 'qty': num(txt[4]), 'amt': num(txt[6]), 'to': num(txt[7])}
        return c, out
    with ThreadPoolExecutor(max_workers=12) as ex:
        for c, per in ex.map(one, codes):
            for ds, v in per.items():
                res.setdefault(ds, {})[c] = v
    return res

def sfc_latest():
    """读取 SFC 最新一期须予申报淡仓 CSV，返回 (结算日, {code:{sh,hkd}})"""
    url = ('https://www.sfc.hk/en/Regulatory-functions/Market/Short-position-reporting/'
           'Aggregated-reportable-short-positions-of-specified-shares/Latest-CSV')
    try:
        r = urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60)
        final = r.geturl(); txt = r.read().decode('utf-8-sig', 'ignore')
        m = re.search(r'(20\d{6})\.csv', final)
        if not m: return None, {}
        ds = m.group(1); dt = f'{ds[:4]}-{ds[4:6]}-{ds[6:]}'
        if '<html' in txt.lower(): return None, {}
        out = {}
        for row in csv.DictReader(io.StringIO(txt)):
            c = (row.get('Stock Code') or '').strip()
            if not c.isdigit(): continue
            try:
                sh = float((row.get('Aggregated Reportable Short Positions (Shares)') or '0').replace(',', '') or 0)
                hkd = float((row.get('Aggregated Reportable Short Positions (HK$)') or '0').replace(',', '') or 0)
            except: continue
            out[c.zfill(5)] = {'sh': sh, 'hkd': hkd}
        return (dt, out) if out else (None, {})
    except Exception:
        return None, {}

def finra_day(date_compact):
    url = f"https://cdn.finra.org/equity/regsho/daily/CNMSshvol{date_compact}.txt"
    try:
        txt = get(url, headers={'Referer': 'https://www.finra.org/'}).decode('utf-8', 'ignore')
        out = {}
        for line in txt.splitlines()[1:]:
            p = line.split('|')
            if len(p) < 5: continue
            try: sv = float(p[2]); tv = float(p[4])
            except: continue
            if tv > 0: out[p[1]] = round(sv / tv * 100, 2)
        return out
    except: return {}

MIN_TURN = 1e7  # 日均成交额下限（本币1000万），先过滤流动性再取榜单

def avg_turn(d, c, market):
    arr = d.get('chart', {}).get(c, [])
    vals = []
    for row in reversed(arr):
        v = row[2] if len(row) > 2 else None
        if v is None: continue
        if market != 'hk':
            p = row[0] if len(row) > 0 else None
            if p is None: continue
            v = p * v
        vals.append(v)
        if len(vals) >= 20: break
    return sum(vals) / len(vals) if vals else None

def liquid_codes(d, codes, market):
    return [c for c in codes if (avg_turn(d, c, market) or 0) >= MIN_TURN]


# ---------- 行业映射与多维雷达计算（全市场温度计 / Funding Short&Long / 行业热力 / 逼空象限 / 持续异动 / 南向背离） ----------
def load_gics_map():
    mp = {}
    p1 = os.path.join(REPO, 'technical', 'gics_sector.json')
    if os.path.exists(p1):
        try:
            for k, v in json.load(open(p1, encoding='utf-8')).items():
                if isinstance(v, str) and v:
                    mp[str(k).upper()] = v
        except Exception:
            pass
    p2 = os.path.join(REPO, 'fraud', 'stock_sector.json')
    if os.path.exists(p2):
        try:
            for k, v in json.load(open(p2, encoding='utf-8')).items():
                if isinstance(v, dict) and v.get('zh') and ':' in k:
                    mk, cc = k.split(':', 1)
                    if mk in ('HK', 'US'):
                        c_norm = cc.zfill(5) if mk == 'HK' else cc.upper()
                        mp.setdefault(c_norm, v['zh'])
        except Exception:
            pass
    # 统一 GICS 中文简称
    norm_sec = {
        '可选消费': '非必需消费', '非必需消费品': '非必需消费', '日常消费': '必需消费',
        '必选消费': '必需消费', '医疗保健': '医疗健康', '通讯服务': '通信服务',
        '信息技术': '科技', '信息科技': '科技', '原材料': '材料',
    }
    return {k: norm_sec.get(v, v) for k, v in mp.items()}

def pct_ranks(vals_dict, higher_is_higher=True):
    items = [(k, v) for k, v in vals_dict.items() if v is not None]
    if not items:
        return {}
    items.sort(key=lambda x: x[1], reverse=not higher_is_higher)
    n = len(items)
    if n == 1:
        return {items[0][0]: 0.5}
    return {k: i / (n - 1) for i, (k, _) in enumerate(items)}

def compute_radar(d, market):
    ch = d.get('chart', {})
    dates = d.get('chart_dates', [])
    names = d.get('names', {})
    shares = d.get('shares', {})
    pxlast = d.get('pxlast', {})
    si_last = d.get('si_last', {})
    gics = load_gics_map()

    # 1. 市场做空温度计（近 60 个交易日）
    n_days = len(dates)
    win_start = max(0, n_days - 60)
    ext_thr = 25.0 if market == 'hk' else 55.0
    liq_set = set(liquid_codes(d, list(ch.keys()), market))
    t_dates, t_med, t_ext = [], [], []
    for i in range(win_start, n_days):
        srs = []
        for c in liq_set:
            a = ch.get(c)
            if a and i < len(a) and a[i][1] is not None:
                srs.append(a[i][1])
        if len(srs) >= 20:
            t_dates.append(dates[i])
            t_med.append(round(statistics.median(srs), 2))
            t_ext.append(round(sum(1 for x in srs if x >= ext_thr) / len(srs) * 100, 1))
    mkt_trend = {'dates': t_dates, 'median_sr': t_med, 'extreme_pct': t_ext, 'ext_thr': ext_thr}

    # 从榜单里补充美股精确 d2c（若有）
    us_d2c_map = {}
    if market != 'hk':
        for lst_k in ('si_up', 'si_dn', 'mv_up', 'mv_dn'):
            for it in (d.get(lst_k) or []):
                if it.get('c') and it.get('d2c') is not None:
                    us_d2c_map[it['c']] = float(it['d2c'])

    # 2. 个股横截面特征计算（仅流动性达标标的）
    feats = {}
    for c in liq_set:
        arr = ch.get(c) or []
        if len(arr) < 25:
            continue
        pxs = [r[0] for r in arr if r[0] is not None and r[0] > 0]
        srs = [r[1] for r in arr if r[1] is not None]
        sis = [r[4] for r in arr if r[4] is not None]
        if len(pxs) < 20 or len(srs) < 15:
            continue
        px_now = pxs[-1]
        px_5 = pxs[-6] if len(pxs) >= 6 else pxs[0]
        px_60 = pxs[-61] if len(pxs) >= 61 else pxs[0]
        ret5d = round((px_now / px_5 - 1) * 100, 2) if px_5 > 0 else 0.0
        mom60 = round((px_now / px_60 - 1) * 100, 2) if px_60 > 0 else 0.0
        sr_now = srs[-1]
        sr_20 = srs[-20:]
        sr_ma20 = sum(sr_20) / len(sr_20)
        sr_std20 = statistics.pstdev(sr_20) if len(sr_20) >= 5 else 0.0
        # 连续高于 20 日均天数
        streak = 0
        for v in reversed(srs):
            if v > sr_ma20:
                streak += 1
            else:
                break
        sr_streak_excess = round(sum(srs[-streak:]) / streak - sr_ma20, 2) if streak > 0 else 0.0

        si_now = sis[-1] if sis else None
        si_40 = sis[-40] if len(sis) >= 40 else (sis[0] if sis else None)
        si_chg40 = round(si_now - si_40, 3) if (si_now is not None and si_40 is not None) else None

        at20 = avg_turn(d, c, market) or 0.0
        # DTC 计算
        dtc = None
        sival_m = None
        if market == 'hk':
            sh_si = (si_last.get(c) or {}).get('sh')
            if sh_si is None and si_now is not None and shares.get(c):
                sh_si = si_now / 100.0 * shares[c]
            px_use = pxlast.get(c) or px_now
            if sh_si and at20 > 0 and px_use > 0:
                dtc = round(sh_si / (at20 / px_use), 1)
                sival_m = round(sh_si * px_use / 1e6, 1)
        else:
            if c in us_d2c_map:
                dtc = round(us_d2c_map[c], 1)
            elif si_now is not None:
                # 估算：以近20日日均换手推算近似 DTC
                vols20 = [r[2] for r in arr[-25:] if r[2] is not None and r[2] > 0][-20:]
                if vols20 and d.get('mcap', {}).get(c) and px_now > 0:
                    est_sh = d['mcap'][c] / px_now
                    dtc = round((si_now / 100.0 * est_sh) / (sum(vols20) / len(vols20)), 1)

        # 港股通 20 日持股占比变动
        conn_now, conn_chg20 = None, None
        if market == 'hk':
            conns = [r[3] for r in arr if r[3] is not None]
            if len(conns) >= 2:
                conn_now = round(conns[-1], 2)
                c20 = conns[-21] if len(conns) >= 21 else conns[0]
                conn_chg20 = round(conns[-1] - c20, 2)

        feats[c] = {
            'c': c, 'n': names.get(c, c), 'sec': gics.get(c, '其他'),
            'px': round(px_now, 2), 'ret5d': ret5d, 'mom60': mom60,
            'sr': round(sr_now, 2), 'sr_ma20': round(sr_ma20, 2), 'sr_std20': round(sr_std20, 2),
            'sr_vsma': round(sr_now - sr_ma20, 2), 'streak': streak, 'streak_ex': sr_streak_excess,
            'si': round(si_now, 2) if si_now is not None else None, 'si_chg40': si_chg40,
            'dtc': dtc, 'sival': sival_m, 'turn20m': round(at20 / 1e6, 1),
            'conn': conn_now, 'conn_chg20': conn_chg20,
        }

    # 3. Funding Short & Funding Long 雷达（限定高流动性大中盘 >= 5000万本币，不足 40 只则放宽至 2000万）
    fund_pool = [f for f in feats.values() if f['turn20m'] >= 50.0 and f['si'] is not None]
    if len(fund_pool) < 40:
        fund_pool = [f for f in feats.values() if f['turn20m'] >= 20.0 and f['si'] is not None]
    r_si = pct_ranks({f['c']: f['si'] for f in fund_pool}, True)
    r_dtc = pct_ranks({f['c']: (f['dtc'] if f['dtc'] is not None else f['sr_ma20']) for f in fund_pool}, True)
    r_mom = pct_ranks({f['c']: f['mom60'] for f in fund_pool}, True)
    r_sr = pct_ranks({f['c']: f['sr_ma20'] for f in fund_pool}, True)
    r_turn = pct_ranks({f['c']: f['turn20m'] for f in fund_pool}, True)
    r_srstd_low = pct_ranks({f['c']: f['sr_std20'] for f in fund_pool}, False)
    r_conn = pct_ranks({f['c']: f['conn_chg20'] for f in fund_pool if f['conn_chg20'] is not None}, True) if market == 'hk' else {}

    fs_list, fl_list = [], []
    for f in fund_pool:
        c = f['c']
        # Funding Short: 高淡仓 + 高DTC/沽空中枢 + 弱动量 + 高流动性/低沽空波动 + (港股南向逆势承接)
        fs_sc = (0.35 * r_si.get(c, 0.5)
                 + 0.20 * r_dtc.get(c, 0.5)
                 + 0.25 * (1.0 - r_mom.get(c, 0.5))
                 + 0.10 * (0.5 * r_turn.get(c, 0.5) + 0.5 * r_srstd_low.get(c, 0.5))
                 + 0.10 * (r_conn.get(c, 0.5) if market == 'hk' else r_sr.get(c, 0.5)))
        # Funding Long: 极低淡仓 + 低沽空占比 + 强动量 + 高流动性 + (港股南向加仓)
        fl_sc = (0.30 * (1.0 - r_si.get(c, 0.5))
                 + 0.20 * (1.0 - r_sr.get(c, 0.5))
                 + 0.35 * r_mom.get(c, 0.5)
                 + 0.15 * (0.5 * r_turn.get(c, 0.5) + 0.5 * r_conn.get(c, 0.5) if market == 'hk' else r_turn.get(c, 0.5)))
        fs_list.append({**f, 'fscore': round(fs_sc * 100, 1)})
        fl_list.append({**f, 'fscore': round(fl_sc * 100, 1)})

    fs_list.sort(key=lambda x: x['fscore'], reverse=True)
    fl_list.sort(key=lambda x: x['fscore'], reverse=True)

    # De-grossing / 逼空监控（对比 Funding Short Top20 与 Funding Long Top20 近 5 日平均涨跌幅）
    fs20 = fs_list[:20]
    fl20 = fl_list[:20]
    fs_r5 = round(sum(x['ret5d'] for x in fs20) / len(fs20), 2) if fs20 else 0.0
    fl_r5 = round(sum(x['ret5d'] for x in fl20) / len(fl20), 2) if fl20 else 0.0
    spread5 = round(fs_r5 - fl_r5, 2)
    if spread5 >= 3.0 and fl_r5 <= -1.0:
        regime, r_cls, r_desc = '去杠杆 / 逼空预警', 'up', 'Funding Short 篮子显著跑赢且拥挤多头回撤，提示机构正在降总仓位（De-grossing），警惕空头回补踩踏。'
    elif spread5 >= 2.0:
        regime, r_cls, r_desc = '空头回补偏强', 'gd', '高淡仓弱势股近 5 日明显反弹跑赢拥挤多头，存在阶段性风格切换或空头平仓。'
    elif spread5 <= -2.0:
        regime, r_cls, r_desc = '主线趋势占优', 'down', '拥挤多头持续跑赢 Funding Short 篮子，机构多空结构顺风运行，暂无去杠杆迹象。'
    else:
        regime, r_cls, r_desc = '多空结构均衡', 'flat', 'Funding Short 与 Funding Long 近 5 日表现分化温和，市场杠杆结构平稳。'

    def slim(x):
        return {k: x[k] for k in ('c', 'n', 'sec', 'si', 'dtc', 'sr_ma20', 'mom60', 'ret5d', 'turn20m', 'conn_chg20', 'fscore') if x.get(k) is not None}

    funding = {
        'degross': {'fs_ret5d': fs_r5, 'fl_ret5d': fl_r5, 'spread5': spread5, 'regime': regime, 'cls': r_cls, 'desc': r_desc},
        'short10': [slim(x) for x in fs_list[:10]],
        'long10': [slim(x) for x in fl_list[:10]],
    }

    # 4. 行业做空集中度
    sec_buckets = {}
    for f in feats.values():
        sec_buckets.setdefault(f['sec'], []).append(f)
    sectors = []
    for sec, arr_f in sec_buckets.items():
        if sec == '其他' and len(arr_f) < 5:
            continue
        si_vals = [x['si'] for x in arr_f if x['si'] is not None]
        sr_vals = [x['sr'] for x in arr_f if x['sr'] is not None]
        vs_vals = [x['sr_vsma'] for x in arr_f if x['sr_vsma'] is not None]
        top_st = max(arr_f, key=lambda x: (x['si'] or 0, x['sr_ma20']))
        sectors.append({
            'sec': sec, 'n': len(arr_f),
            'med_si': round(statistics.median(si_vals), 2) if si_vals else None,
            'med_sr': round(statistics.median(sr_vals), 2) if sr_vals else None,
            'vs_ma20': round(statistics.median(vs_vals), 2) if vs_vals else 0.0,
            'top_c': top_st['c'], 'top_n': top_st['n'], 'top_si': top_st['si'],
        })
    sectors.sort(key=lambda x: (x['med_si'] if x['med_si'] is not None else -1, x['med_sr'] or 0), reverse=True)

    # 5. 逼空风险象限（SI% × DTC × 5日涨跌）
    sq_cands = [f for f in feats.values() if f['si'] is not None and f['si'] > 0]
    sq_cands.sort(key=lambda x: ((x['si'] or 0) * max(1.0, (x['dtc'] or x['sr_ma20'] / 5.0))), reverse=True)
    squeeze_pts = [
        {'c': x['c'], 'n': x['n'], 'sec': x['sec'], 'si': x['si'],
         'dtc': x['dtc'] if x['dtc'] is not None else round(x['sr_ma20'] / 4.0, 1),
         'dtc_est': x['dtc'] is None,
         'ret5d': x['ret5d'], 'sr': x['sr'], 'turn20m': x['turn20m']}
        for x in sq_cands[:75]
    ]

    # 6. 持续异动榜（连续 >= 4 日高于 20 日均 & 近 40 日淡仓递增最多）
    persist_sr = sorted([f for f in feats.values() if f['streak'] >= 4],
                        key=lambda x: (x['streak'], x['streak_ex']), reverse=True)[:10]
    persist_si = sorted([f for f in feats.values() if f['si_chg40'] is not None and f['si_chg40'] > 0],
                        key=lambda x: x['si_chg40'], reverse=True)[:10]
    persist = {
        'sr': [{'c': x['c'], 'n': x['n'], 'sr': x['sr'], 'ma': x['sr_ma20'], 'streak': x['streak'], 'ex': x['streak_ex'], 'ret5d': x['ret5d']} for x in persist_sr],
        'si': [{'c': x['c'], 'n': x['n'], 'si': x['si'], 'chg40': x['si_chg40'], 'dtc': x['dtc'], 'ret5d': x['ret5d']} for x in persist_si],
    }

    # 7. 港股专属：外资淡仓 vs 南向资金背离榜
    hk_div = None
    if market == 'hk':
        with_conn = [f for f in feats.values() if f['conn_chg20'] is not None and f['si'] is not None]
        battle = sorted([f for f in with_conn if f['conn_chg20'] > 0.15 and f['si'] >= 1.0],
                        key=lambda x: x['conn_chg20'] * (1 + x['si']), reverse=True)[:10]
        bear = sorted([f for f in with_conn if f['conn_chg20'] < -0.10 and ((f['si_chg40'] or 0) > 0 or f['sr_vsma'] > 0)],
                      key=lambda x: (-x['conn_chg20']) * (1 + max(0, f['si_chg40'] or 0)), reverse=True)[:10]
        hk_div = {
            'battle': [{'c': x['c'], 'n': x['n'], 'si': x['si'], 'conn': x['conn'], 'conn_chg20': x['conn_chg20'], 'dtc': x['dtc'], 'ret5d': x['ret5d']} for x in battle],
            'bear': [{'c': x['c'], 'n': x['n'], 'si': x['si'], 'si_chg40': x['si_chg40'], 'conn': x['conn'], 'conn_chg20': x['conn_chg20'], 'ret5d': x['ret5d']} for x in bear],
        }

    d['radar'] = {
        'mkt_trend': mkt_trend,
        'funding': funding,
        'sectors': sectors,
        'squeeze_pts': squeeze_pts,
        'persist': persist,
        'hk_div': hk_div,
    }

def update_hk():
    path = os.path.join(DATA, 'hk.json')
    d = json.load(open(path, encoding='utf-8'))
    all_codes = list(d['chart'].keys())
    codes = liquid_codes(d, all_codes, 'hk')
    names = d['names']

    # 1. 拉取近 15 日港股前复权收盘价（同时用于回补历史末尾 None 股价 + 填充新增交易日 + 刷新 pxlast）
    hk_px = fetch_hk_qfq_prices(all_codes, days=15)
    cd = d.get('chart_dates', [])
    backfilled = 0
    if cd and hk_px:
        tail_idx = range(max(0, len(cd) - 15), len(cd))
        for cc, a in d['chart'].items():
            pmap = hk_px.get(cc)
            if not pmap: continue
            for i in tail_idx:
                if i < len(a) and a[i][0] is None and cd[i] in pmap:
                    a[i][0] = pmap[cd[i]]
                    backfilled += 1
            # 同步更新 pxlast
            last_dates = sorted(pmap.keys())
            if last_dates:
                d.setdefault('pxlast', {})[cc] = pmap[last_dates[-1]]
    print('HK backfilled missing prices:', backfilled, 'px fetched codes:', len(hk_px))

    # 2. 逐日回补 chart 最后日期之后缺失的工作日
    pend = pending_weekdays(d['chart_dates'][-1] if d.get('chart_dates') else None)
    rng = hk_short_range(codes, pend[0], pend[-1]) if pend else {}
    for iso in pend:
        snap = rng.get(iso, {})
        if not snap:
            print('HK', iso, 'no data yet, skip')
            continue
        conn_map = load_hkconnect_pct(iso)
        d['chart_dates'].append(iso)
        for cc, a in d['chart'].items():
            v = snap.get(cc)
            px = (hk_px.get(cc) or {}).get(iso)
            if px is None and a:
                px = a[-1][0]
            conn_v = conn_map.get(cc)
            if conn_v is None and a:
                conn_v = a[-1][3]
            a.append([px,
                      round(v['r'], 2) if v and v.get('r') is not None else None,
                      (v.get('to') or v.get('amt')) if v else None,
                      conn_v, a[-1][4] if a else None])
            if px is not None:
                d.setdefault('pxlast', {})[cc] = px
        dl = []
        for c in codes:
            v = snap.get(c)
            if not v or v.get('r') is None: continue
            arr = d['chart'].get(c, [])
            hist_r = [row[1] for row in arr[:-1] if row[1] is not None]
            prev = hist_r[-1] if hist_r else None
            ma20 = round(sum(hist_r[-20:]) / len(hist_r[-20:]), 2) if hist_r else v['r']
            dl.append({'c': c, 'n': names.get(c, c), 'r': v['r'], 'prev': prev,
                       'chg': round(v['r'] - prev, 2) if prev is not None else 0,
                       'ma': ma20, 'vsma': round(v['r'] - ma20, 2), 'qty': v.get('qty'), 'to': v.get('to')})
        if dl:
            d['asof_daily'] = iso
            d['daily_up'] = sorted(dl, key=lambda x: x['chg'], reverse=True)[:10]
            d['daily_dn'] = sorted(dl, key=lambda x: x['chg'])[:10]
            k = d.setdefault('kpi', {})
            k['ratio'] = sorted(dl, key=lambda x: x['r'], reverse=True)[:5]
        print('HK', iso, 'daily codes', len(snap), 'ranked', len(dl))

    # 3. SFC 周度淡仓（修复：与上一期 si_last 比较而非上两期 si_prev；同步过滤流动性并计算 DTC）
    si_date, si_rows = sfc_latest()
    if si_date and si_rows and si_date > d.get('asof_si', ''):
        d['asof_si'] = si_date
        shares = d.get('shares', {})
        pxlast = d.get('pxlast', {})
        names = d.get('names', {})
        liq_set = set(liquid_codes(d, all_codes, 'hk'))
        prev_all = d.get('si_last', {}) or d.get('si_prev', {})
        sl = []; mv = []
        for c, v in si_rows.items():
            if c not in d.get('chart', {}) or c not in liq_set: continue
            prev = prev_all.get(c, {})
            sh = shares.get(c) or 0
            sipct = round(v['sh'] / sh * 100, 2) if sh else None
            prevsipct = round(prev.get('sh', 0) / sh * 100, 2) if sh and prev.get('sh') else None
            delta = v['sh'] - prev.get('sh', 0)
            px = pxlast.get(c) or 0
            at = avg_turn(d, c, 'hk')
            dtc = round(v['sh'] / (at / px), 1) if (at and px > 0 and at > 0) else None
            rec = {'c': c, 'n': names.get(c, c), 'd': si_date,
                   'si': round(v['sh']), 'sihkd': round(v['hkd'] / 1e6, 1),
                   'chg': round(delta / prev['sh'] * 100, 2) if prev.get('sh') else 0,
                   'sipct': sipct, 'sipct_chg': round(sipct - prevsipct, 3) if sipct is not None and prevsipct is not None else None,
                   'dtc': dtc,
                   'mcap': round((sh * px if sh and px else (d.get('mcap', {}).get(c) or 0)) / 1e9, 1)}
            sl.append(rec)
            mv.append({**rec, 'prevsi': round(prev.get('sh', 0)), 'delta': round(delta),
                       'dval': round(delta * px / 1e6, 2)})
        d['si_up'] = sorted([x for x in sl if x['sipct_chg'] is not None], key=lambda x: x['sipct_chg'], reverse=True)[:10]
        d['si_dn'] = sorted([x for x in sl if x['sipct_chg'] is not None], key=lambda x: x['sipct_chg'])[:10]
        d['mv_up'] = sorted(mv, key=lambda x: x['dval'], reverse=True)[:10]
        d['mv_dn'] = sorted(mv, key=lambda x: x['dval'])[:10]
        k = d.setdefault('kpi', {})
        k['si_up'] = d['si_up'][:5]; k['si_dn'] = d['si_dn'][:5]
        k['mv_up'] = d['mv_up'][:5]; k['mv_dn'] = d['mv_dn'][:5]
        for c, v in si_rows.items():
            arr = d['chart'].get(c)
            if not arr: continue
            sh = shares.get(c) or 0
            if not sh: continue
            siv = round(v['sh'] / sh * 100, 3)
            for i, dt in enumerate(d['chart_dates']):
                if dt >= si_date: arr[i][4] = siv
        d['si_prev'] = prev_all
        d['si_last'] = si_rows
        print('SFC updated, asof', si_date, 'codes', len(si_rows))

    compute_radar(d, 'hk')
    json.dump(d, open(path, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print('HK updated, asof_daily', d['asof_daily'], 'chart tail', d['chart_dates'][-1] if d.get('chart_dates') else None)

def update_us():
    path = os.path.join(DATA, 'us.json')
    d = json.load(open(path, encoding='utf-8'))
    all_codes = list(d['chart'].keys())
    names = d['names']

    # 1. 拉取近 15 日美股前复权收盘价与真实成交量（回补此前被平盘复制的末尾行情 + 补全 pxlast）
    us_ohlcv = fetch_us_ohlcv(all_codes, rng='15d')
    cd = d.get('chart_dates', [])
    pxlast = d.setdefault('pxlast', {})
    backfilled = 0
    if cd and us_ohlcv:
        tail_idx = range(max(0, len(cd) - 15), len(cd))
        for cc, a in d['chart'].items():
            omap = us_ohlcv.get(cc)
            if not omap: continue
            for i in tail_idx:
                if i < len(a) and cd[i] in omap:
                    px, vo = omap[cd[i]]
                    if a[i][0] != px or (vo is not None and a[i][2] != vo):
                        a[i][0] = px
                        if vo is not None:
                            a[i][2] = vo
                        backfilled += 1
            last_dates = sorted(omap.keys())
            if last_dates:
                pxlast[cc] = omap[last_dates[-1]][0]
    print('US backfilled/refreshed price+vol cells:', backfilled, 'fetched codes:', len(us_ohlcv))

    liquid = set(liquid_codes(d, all_codes, 'us'))
    # 2. 逐日回补 FINRA 每日沽空
    pend = pending_weekdays(d['chart_dates'][-1] if d.get('chart_dates') else None)
    for iso in pend:
        snap = finra_day(iso.replace('-', ''))
        if not snap:
            print('US', iso, 'no file yet, skip')
            continue
        d['chart_dates'].append(iso)
        for cc, a in d['chart'].items():
            omap = us_ohlcv.get(cc) or {}
            px, vo = omap.get(iso, (a[-1][0] if a else None, a[-1][2] if a else None))
            if vo is None and a:
                vo = a[-1][2]
            a.append([px, snap.get(cc), vo, None, a[-1][4] if a else None])
            if px is not None:
                pxlast[cc] = px
        dl = []
        for c in liquid:
            r = snap.get(c)
            if r is None or c not in d['chart']: continue
            arr = d['chart'][c]
            hist_r = [row[1] for row in arr[:-1] if row[1] is not None]
            prev = hist_r[-1] if hist_r else None
            ma20 = round(sum(hist_r[-20:]) / len(hist_r[-20:]), 2) if hist_r else r
            dl.append({'c': c, 'n': names.get(c, c), 'r': r, 'prev': prev,
                       'chg': round(r - prev, 2) if prev is not None else 0,
                       'ma': ma20, 'vsma': round(r - ma20, 2)})
        if dl:
            d['asof_daily'] = iso
            d['daily_up'] = sorted(dl, key=lambda x: x['chg'], reverse=True)[:10]
            d['daily_dn'] = sorted(dl, key=lambda x: x['chg'])[:10]
            d.setdefault('kpi', {})['ratio'] = sorted(dl, key=lambda x: x['r'], reverse=True)[:5]
        print('US', iso, 'codes', len(snap), 'ranked', len(dl))

    compute_radar(d, 'us')
    json.dump(d, open(path, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print('US updated, asof_daily', d['asof_daily'], 'chart tail', d['chart_dates'][-1] if d.get('chart_dates') else None)

def verify():
    for f in ['hk.json', 'us.json']:
        p = os.path.join(DATA, f)
        d = json.load(open(p, encoding='utf-8'))
        assert len(d['chart']) > 100, f
        assert d.get('daily_up'), f + ' no daily'
        assert os.path.getsize(p) > 1_000_000, f + ' too small'
        print('verify ok', f, d['n'], 'codes')

if __name__ == '__main__':
    update_hk()
    update_us()
    verify()
    print('DONE')
