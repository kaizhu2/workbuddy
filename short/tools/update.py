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
