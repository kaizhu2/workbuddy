#!/usr/bin/env python3
"""做空数据分析 · 增量数据更新
每日抓取：港股沽空(东财) / 港股淡仓(SFC) / 美股沽空(FINRA) / 美股淡仓(Nasdaq)，
更新 short/data/hk.json 与 us.json 的当日榜单、KPI、日期与个股图表末尾数据点。
抓取失败时保留旧值，保证站点不中断。
"""
import json, os, re, sys, time, urllib.request, datetime, statistics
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

# ---------- 港股当日沽空（东财按个股，只取已有 code 的榜单更新）----------
def hk_short_snapshot(codes, date_str):
    def parse(html):
        out = {}
        for m in re.finditer(r"<tr[^>]*>(.*?)</tr>", html, re.S):
            tds = re.findall(r"<td[^>]*>(.*?)</td>", m.group(1), re.S)
            if len(tds) < 10: continue
            txt = [re.sub(r"<[^>]+>", "", x).replace("&nbsp;", " ").strip() for x in tds]
            if not re.fullmatch(r"\d{5}", txt[1]): continue
            if txt[9] != date_str: continue
            out[txt[1]] = {'r': num(txt[8].replace('%', '')), 'qty': num(txt[4]), 'amt': num(txt[6]), 'to': num(txt[7])}
        return out
    res = {}
    def one(c):
        try:
            url = f"https://hk.eastmoney.com/sellshort.html?code={c}&sdate={date_str}&edate={date_str}"
            return c, parse(get(url).decode('utf-8', 'ignore'))
        except: return c, {}
    with ThreadPoolExecutor(max_workers=12) as ex:
        for c, d in ex.map(one, codes):
            if d: res[c] = d.get(c, next(iter(d.values()), {}))
    return res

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

def update_hk():
    path = os.path.join(DATA, 'hk.json')
    d = json.load(open(path))
    today = latest_weekday().strftime('%Y-%m-%d')
    # 候选代码：图表里已有的（避免全市场 1000+ 请求超时）
    codes = list(d['chart'].keys())
    snap = hk_short_snapshot(codes, today)
    if snap:
        d['asof_daily'] = today
        names = d['names']
        dl = []
        for c, v in snap.items():
            arr = d['chart'].get(c, [])
            # 找前一日沽空占比作对比
            prev = None
            for row in reversed(arr):
                if row[1] is not None: prev = row[1]; break
            if v['r'] is None: continue
            dl.append({'c': c, 'n': names.get(c, c), 'r': v['r'], 'prev': prev,
                       'chg': round(v['r'] - prev, 2) if prev is not None else 0,
                       'ma': prev or v['r'], 'vsma': 0, 'qty': v.get('qty'), 'to': v.get('to')})
        if dl:
            d['daily_up'] = sorted(dl, key=lambda x: x['chg'], reverse=True)[:10]
            d['daily_dn'] = sorted(dl, key=lambda x: x['chg'])[:10]
            k = d.setdefault('kpi', {})
            k['ratio'] = sorted(dl, key=lambda x: x['r'], reverse=True)[:5]
        # 追加最新点到 chart
        for c, v in snap.items():
            arr = d['chart'].get(c)
            if not arr or v['r'] is None: continue
            if d['chart_dates'] and d['chart_dates'][-1] == today:
                arr[-1][1] = round(v['r'], 2); arr[-1][2] = v.get('amt')
            elif d['chart_dates']:
                d['chart_dates'].append(today)
                for cc, a in d['chart'].items():
                    a.append([None, round(snap[cc]['r'], 2) if cc in snap and snap[cc].get('r') is not None else None,
                              snap[cc].get('amt') if cc in snap else None, a[-1][3] if a else None, a[-1][4] if a else None])
                break
    json.dump(d, open(path, 'w'), ensure_ascii=False, separators=(',', ':'))
    print('HK updated, daily codes', len(snap), 'asof', d['asof_daily'])

def update_us():
    path = os.path.join(DATA, 'us.json')
    d = json.load(open(path))
    td = latest_weekday()
    compact = td.strftime('%Y%m%d'); iso = td.strftime('%Y-%m-%d')
    snap = finra_day(compact)
    if snap:
        d['asof_daily'] = iso
        names = d['names']; dl = []
        for c, r in snap.items():
            if c not in d['chart']: continue
            arr = d['chart'][c]; prev = None
            for row in reversed(arr):
                if row[1] is not None: prev = row[1]; break
            dl.append({'c': c, 'n': names.get(c, c), 'r': r, 'prev': prev,
                       'chg': round(r - prev, 2) if prev is not None else 0, 'ma': prev or r, 'vsma': 0})
        if dl:
            d['daily_up'] = sorted(dl, key=lambda x: x['chg'], reverse=True)[:10]
            d['daily_dn'] = sorted(dl, key=lambda x: x['chg'])[:10]
            d.setdefault('kpi', {})['ratio'] = sorted(dl, key=lambda x: x['r'], reverse=True)[:5]
            for c, r in snap.items():
                arr = d['chart'].get(c)
                if not arr: continue
                if d['chart_dates'] and d['chart_dates'][-1] == iso:
                    arr[-1][1] = r
                elif d['chart_dates']:
                    d['chart_dates'].append(iso)
                    for cc, a in d['chart'].items():
                        a.append([a[-1][0] if a else None, snap.get(cc), a[-1][2] if a else None, None, a[-1][4] if a else None])
                    break
    json.dump(d, open(path, 'w'), ensure_ascii=False, separators=(',', ':'))
    print('US updated, daily codes', len(snap), 'asof', d['asof_daily'])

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
