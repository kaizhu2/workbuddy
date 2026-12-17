#!/usr/bin/env python3
"""做空数据分析 · 增量数据更新
每日抓取：港股沽空(东财) / 港股淡仓(SFC) / 美股沽空(FINRA) / 美股淡仓(Nasdaq)，
更新 short/data/hk.json 与 us.json 的当日榜单、KPI、日期与个股图表末尾数据点。
抓取失败时保留旧值，保证站点不中断。
"""
import json, os, re, sys, time, csv, io, urllib.request, datetime, statistics
from concurrent.futures import ThreadPoolExecutor

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))  # short/
DATA = os.path.join(BASE, 'data')
UA = {'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'}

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
    d = datetime.date.today()
    while d.weekday() >= 5:
        d -= datetime.timedelta(days=1)
    return d

def pending_weekdays(last_iso, max_back=10):
    """列出 chart 最后日期之后缺失的工作日（升序，最多回补 max_back 个）。
    数据源（东财/FINRA）均支持按历史日期查询，任何运行时刻都能补齐最新已发布的数据，
    避免"当日数据未发布导致抓 0 个代码、前一天数据永远缺失"的问题。"""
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

# ---------- 港股当日沽空（东财按个股，区间查询一次抓多日，只取已有 code）----------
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
        return dt, out if out else (None, {})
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
    """近20个有效交易日日均成交额（从最新往回取，与前端 avgTurn20 口径一致）；
    港股 chart 第2列为成交额(港元)，美股为股数需乘价。"""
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
    """返回日均成交额达标的候选代码集合（先过滤流动性）。"""
    return [c for c in codes if (avg_turn(d, c, market) or 0) >= MIN_TURN]

def update_hk():
    path = os.path.join(DATA, 'hk.json')
    d = json.load(open(path))
    # 候选代码：图表里已有的（避免全市场 1000+ 请求超时）
    codes = liquid_codes(d, list(d['chart'].keys()), 'hk')  # 先剔除流动性不足者
    names = d['names']
    # 逐日回补 chart 最后日期之后缺失的工作日（当日数据未发布则跳过）
    pend = pending_weekdays(d['chart_dates'][-1] if d.get('chart_dates') else None)
    rng = hk_short_range(codes, pend[0], pend[-1]) if pend else {}
    for iso in pend:
        snap = rng.get(iso, {})
        if not snap:
            print('HK', iso, 'no data yet, skip')
            continue
        # 追加 chart 列（全代码，缺数据的记 None）
        d['chart_dates'].append(iso)
        for cc, a in d['chart'].items():
            v = snap.get(cc)
            a.append([None,
                      round(v['r'], 2) if v and v.get('r') is not None else None,
                      (v.get('to') or v.get('amt')) if v else None,
                      a[-1][3] if a else None, a[-1][4] if a else None])
        # 以该日重建日频榜单
        dl = []
        for c in codes:
            v = snap.get(c)
            if not v or v.get('r') is None: continue
            arr = d['chart'].get(c, [])
            prev = None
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
    # ---------- SFC 周度淡仓：有新一期则整体重算榜单/边际市值/图表 SI ----------
    si_date, si_rows = sfc_latest()
    if si_date and si_rows and si_date > d.get('asof_si', ''):
        d['asof_si'] = si_date
        shares = d.get('shares', {})
        pxlast = d.get('pxlast', {})
        names = d.get('names', {})
        prev_all = d.get('si_prev', {}) or d.get('si_last', {})
        sl = []; mv = []
        for c, v in si_rows.items():
            if c not in d.get('chart', {}): continue
            prev = prev_all.get(c, {})
            sh = shares.get(c) or 0
            sipct = round(v['sh'] / sh * 100, 2) if sh else None
            prevsipct = round(prev.get('sh', 0) / sh * 100, 2) if sh and prev.get('sh') else None
            delta = v['sh'] - prev.get('sh', 0)
            rec = {'c': c, 'n': names.get(c, c), 'd': si_date,
                   'si': round(v['sh']), 'sihkd': round(v['hkd'] / 1e6, 1),
                   'chg': round(delta / prev['sh'] * 100, 2) if prev.get('sh') else 0,
                   'sipct': sipct, 'sipct_chg': round(sipct - prevsipct, 3) if sipct is not None and prevsipct is not None else None,
                   'mcap': round((d.get('mcap', {}).get(c) or 0) / 1e9, 1)}
            sl.append(rec)
            mv.append({**rec, 'prevsi': round(prev.get('sh', 0)), 'delta': round(delta),
                       'dval': round(delta * (pxlast.get(c) or 0) / 1e6, 2)})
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
        d['si_prev'] = d.get('si_last', {})
        d['si_last'] = si_rows
        print('SFC updated, asof', si_date, 'codes', len(si_rows))
    json.dump(d, open(path, 'w'), ensure_ascii=False, separators=(',', ':'))
    print('HK updated, asof_daily', d['asof_daily'], 'chart tail', d['chart_dates'][-1] if d.get('chart_dates') else None)

def update_us():
    path = os.path.join(DATA, 'us.json')
    d = json.load(open(path))
    names = d['names']
    liquid = set(liquid_codes(d, list(d['chart'].keys()), 'us'))  # 先剔除流动性不足者
    # 逐日回补 chart 最后日期之后缺失的工作日（FINRA 按日期发布文件，未发布则跳过）
    pend = pending_weekdays(d['chart_dates'][-1] if d.get('chart_dates') else None)
    for iso in pend:
        snap = finra_day(iso.replace('-', ''))
        if not snap:
            print('US', iso, 'no file yet, skip')
            continue
        d['chart_dates'].append(iso)
        for cc, a in d['chart'].items():
            a.append([a[-1][0] if a else None, snap.get(cc), a[-1][2] if a else None, None, a[-1][4] if a else None])
        dl = []
        for c in liquid:
            r = snap.get(c)
            if r is None or c not in d['chart']: continue
            arr = d['chart'][c]; prev = None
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
    json.dump(d, open(path, 'w'), ensure_ascii=False, separators=(',', ':'))
    print('US updated, asof_daily', d['asof_daily'], 'chart tail', d['chart_dates'][-1] if d.get('chart_dates') else None)

def verify():
    for f in ['hk.json', 'us.json']:
        p = os.path.join(DATA, f)
        d = json.load(open(p))
        assert len(d['chart']) > 100, f
        assert d.get('daily_up'), f + ' no daily'
        assert os.path.getsize(p) > 1_000_000, f + ' too small'
        print('verify ok', f, d['n'], 'codes')

if __name__ == '__main__':
    update_hk()
    update_us()
    verify()
    print('DONE')
