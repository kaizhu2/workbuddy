#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""IPO 数据增量更新(供 GitHub Actions 调用)。

工作流 steps:  cd IPO/tools && python3 update.py
功能:
  1) 刷新全部已收录标的的现价/总市值/走势, 重算首日/首周/首月/至今涨跌
  2) 重建 pre(上市首15日) 与 hist(上市以来) 序列
  3) 发现 AAStocks 新上市港股并增量纳入(代码/名称/日期/发行价/认购/市值/保荐人/承销团/律师)
  4) 刷新港股律师团(aastocks company-info, 对所有历史代码有效)
只写回 IPO/data/*.json, 不依赖仓库外的参考文件。
"""
import os, re, json, html, sys, time, datetime as dt, math
import requests
from concurrent.futures import ThreadPoolExecutor, as_completed

TOOLS = os.path.dirname(os.path.abspath(__file__))
SITE = os.path.dirname(TOOLS)
DATA = os.path.join(SITE, 'data')
TODAY = dt.date.today()

H = {'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36', 'Referer': 'https://gu.qq.com/'}
EH = {'User-Agent': H['User-Agent'], 'Referer': 'https://quote.eastmoney.com/'}
EMH = {'User-Agent': H['User-Agent'], 'Referer': 'https://data.eastmoney.com/xg/xg/dxsyl.html'}
AH = {'User-Agent': H['User-Agent']}


def load(p):
    with open(p, encoding='utf-8') as f:
        return json.load(f)


def save(p, obj):
    with open(p, 'w', encoding='utf-8') as f:
        json.dump(obj, f, ensure_ascii=False, separators=(',', ':'))


def txt(s):
    s = re.sub(r'<br\s*/?>', ' ', s, flags=re.I)
    s = re.sub('<[^>]+>', ' ', s)
    return re.sub(r'\s+', ' ', html.unescape(s)).strip()


def num(s):
    if not s:
        return None
    s = str(s).replace(',', '').replace('%', '').strip()
    if s in ('-', 'N/A', '—', ''):
        return None
    try:
        return float(s)
    except Exception:
        return None


# ---------- 行情 ----------
def secid(mkt, code):
    if mkt == 'A':
        return ['1.' + code, '0.' + code]
    if mkt == 'HK':
        return ['116.' + code]
    return ['105.' + code, '106.' + code]


def fetch_quote(rec):
    for sid in secid(rec['market'], rec['code']):
        try:
            r = requests.get('https://push2.eastmoney.com/api/qt/stock/get',
                             params={'secid': sid, 'fields': 'f43,f116',
                                     'ut': 'fa5fd1943c7b386f172d6893dbfba10b'},
                             headers=EH, timeout=12)
            d = (r.json() or {}).get('data')
            if d and isinstance(d.get('f43'), (int, float)) and d['f43'] > 0:
                px = d['f43'] / 100
                mc = d.get('f116') or 0
                return rec, {'last': round(px, 4), 'mcapNowYi': round(mc / 1e8, 4)}
        except Exception:
            pass
    return rec, None


def kline_sym(rec):
    m, c = rec['market'], rec['code']
    if m == 'HK':
        return 'hk' + c, 'hkfqkline'
    if m == 'A':
        if c.startswith('6'):
            return 'sh' + c, 'fqkline'
        if c.startswith(('4', '8', '9')):
            return 'bj' + c, 'fqkline'
        return 'sz' + c, 'fqkline'
    return 'us' + c, 'usfqkline'


def fetch_kline(rec):
    sym, path = kline_sym(rec)
    url = f'https://web.ifzq.gtimg.cn/appstock/app/{path}/get'
    syms = [sym]
    if rec['market'] == 'US':
        # 美股需带交易所后缀, 逐个尝试取K线最多的
        cands = [sym, sym + '.OQ', sym + '.N']
        best, bestrows = None, []
        for s in cands:
            try:
                j = requests.get(url, params={'param': f'{s},day,,,900,qfq'}, headers=H, timeout=18).json()
                d = (j.get('data') or {}).get(s, {})
                rows = d.get('qfqday') or d.get('day') or []
                if len(rows) > len(bestrows):
                    best, bestrows = s, rows
                if len(rows) >= 30:
                    break
            except Exception:
                pass
        syms = [best] if best else []
        rows = bestrows
    else:
        try:
            j = requests.get(url, params={'param': f'{sym},day,,,900,qfq'}, headers=H, timeout=20).json()
            d = (j.get('data') or {}).get(sym, {})
            rows = d.get('qfqday') or d.get('day') or []
        except Exception:
            rows = []
    parsed = []
    for x in rows:
        try:
            parsed.append([x[0], float(x[2]), float(x[5]) if len(x) > 5 and x[5] else 0])
        except Exception:
            pass
    return rec, parsed


def pct(a, b):
    if not a or not b:
        return None
    return round((a / b - 1) * 100, 2)


def process_series(rec, rows):
    if not rows:
        return rec, None
    ld = rec.get('listDate', '')
    idx = next((i for i, x in enumerate(rows) if x[0] >= ld), None) if ld else 0
    hist_all = rows[idx:] if idx is not None else rows
    if not hist_all:
        return rec, None
    px = rec.get('issuePrice')
    rec['firstClose'] = round(hist_all[0][1], 4)

    def close_at(n):
        return hist_all[n][1] if len(hist_all) > n else hist_all[-1][1]

    rec['ret1'] = pct(hist_all[0][1], px)
    rec['ret5'] = pct(close_at(5), px)
    rec['ret21'] = pct(close_at(21), px)
    rec['retNow'] = pct(close_at(len(hist_all) - 1), px)
    last = hist_all[-1][1]
    if rec.get('mcapNowYi') and last and rec.get('firstClose'):
        rec['mcapListYi'] = round(rec['mcapNowYi'] * rec['firstClose'] / last, 4)
    # pre: 优先取上市日前的真实交易, 否则取上市后首15日
    realpre = [[x[0], x[1]] for x in rows[:idx] if idx] if idx else []
    pre = (realpre or [[x[0], x[1]] for x in hist_all[:15]])[:15]
    step = max(1, math.ceil(len(hist_all) / 280))
    hist = [[x[0], round(x[1], 4), round(x[2], 1)] for i, x in enumerate(hist_all) if i % step == 0 or i == len(hist_all) - 1]
    return rec, {'pre': pre, 'hist': hist}


# ---------- 新增港股 ----------
def parse_list_page(t):
    m = re.search(r'<table class="ns2 dataTable" style="width:100%;">(.*?)</table>', t, re.S)
    if not m:
        return []
    out = []
    for row in re.findall(r'<tr[^>]*>(.*?)</tr>', m.group(1), re.S):
        cells = [txt(c) for c in re.findall(r'<td[^>]*>(.*?)</td>', row, re.S)]
        if len(cells) < 13:
            continue
        code = re.search(r'(\d{5})\.HK', cells[1])
        if not code:
            continue
        out.append({'code': code.group(1), 'name': cells[1].split(' ')[0] if cells[1] else '',
                    'listDate': cells[2].replace('/', '-'), 'offerPrice': num(cells[5]),
                    'listPrice': num(cells[6]), 'subscription': num(cells[7]),
                    'winRate': cells[9]})
    return out


def fetch_new_hk(existing):
    found = []
    for page in range(1, 6):
        try:
            r = requests.get(f'https://www.aastocks.com/tc/stocks/market/ipo/listedipo.aspx?s=3&o=0&page={page}',
                             headers=AH, timeout=25)
            rows = parse_list_page(r.text)
        except Exception:
            rows = []
        for x in rows:
            if x['code'] not in existing and x['listDate'] >= '2021-12-15':
                found.append(x)
        time.sleep(0.3)
    return found[:60]


def enrich_hk_detail(code):
    out = {}
    for sub, keys in [('upcomingipo/company-summary', [('保薦人', 'sponsors'), ('包銷商', 'underwriters'), ('上市市值', 'mcapExact')]),
                      ('upcomingipo/company-info', [('律師', 'lawyers'), ('核數師', 'auditor')])]:
        try:
            t = requests.get(f'https://www.aastocks.com/tc/stocks/market/ipo/{sub}?symbol={code}',
                             headers=AH, timeout=18).text
            for lab, key in keys:
                m = re.search(r'>' + lab + r'</td>\s*<td[^>]*>(.*?)</td>', t, re.S)
                if not m:
                    continue
                v = txt(m.group(1))
                if key == 'mcapExact':
                    nums = re.findall(r'[\d,]+', v)
                    if nums:
                        out['mcapListYi'] = float(nums[0].replace(',', '')) / 1e8
                elif key in ('sponsors', 'underwriters'):
                    out[key] = [z.strip(' 、') for z in re.split(r'\s{2,}|\s+/?\s+', v) if z.strip(' 、') and z.strip(' 、') != 'N/A']
                else:
                    # 律師/核數師: 按 <br> 拆分
                    mm = re.search(r'>' + lab + r'</td>\s*<td[^>]*>(.*?)</td>', t, re.S)
                    names = [txt(z) for z in re.split(r'<br\s*/?>', mm.group(1), flags=re.I)] if mm else [v]
                    out[key] = [z for z in names if z][:8]
        except Exception:
            pass
    return out


# ---------- 主流程 ----------
# ===== 解禁数据：全部官方来源，不做规则推算 =====
SEC_H = {'User-Agent': 'IPO Research Desk research@example.com'}
_LOCKUP_WORD = {'one': 1, 'two': 2, 'three': 3, 'four': 4, 'five': 5, 'six': 6, 'seven': 7,
                'eight': 8, 'nine': 9, 'ten': 10, 'twelve': 12, 'fifteen': 15, 'eighteen': 18}


def _lockup_clean(t):
    return re.sub(r'\s+', ' ', html.unescape(re.sub('<[^>]+>', ' ', t)))


def _lockup_parse_days(t):
    """从 424B4 招股书提取 lock-up 天数（句内含 lock-up 且句式严格匹配）"""
    t2 = _lockup_clean(t)
    durs = []
    for s in re.split(r'(?<=[.;])\s+(?=[A-Z])', t2):
        if not re.search(r'lock[\s\-]*up', s, re.I):
            continue
        pats = [r'(?:period of|for)\s+(?:up to\s+)?(\d{2,3})\s*(?:calendar\s+)?days?',
                r'(\d{2,3})\s*(?:calendar\s+)?days?\s+(?:immediately\s+)?(?:after|following)\s+(?:the\s+date\s+of\s+(?:this|the)\s+(?:final\s+)?prospectus|closing of this offering|the closing of this offering)',
                r'(\d{2,3})[\s\-]*day\s+lock',
                r'period of (one|two|three|four|five|six|seven|eight|nine|ten|twelve|fifteen|eighteen)\s+months',
                r'(one|two|three|four|five|six|seven|eight|nine|ten|twelve|fifteen|eighteen)\s+months?\s+after\s+the\s+date\s+of\s+(?:this|the)\s+prospectus']
        for p in pats:
            for m in re.finditer(p, s, re.I):
                if m.group(1).isdigit():
                    d = int(m.group(1))
                else:
                    d = _LOCKUP_WORD[m.group(1).lower()] * 30
                if 30 <= d <= 420:
                    durs.append(d)
    if not durs:
        return None
    c = {}
    for d in durs:
        c[d] = c.get(d, 0) + 1
    return max(c.items(), key=lambda x: x[1])[0]


def _sec_filings(cik):
    """SEC filings 列表(带磁盘缓存, 供 update.py 运行时增量使用)"""
    cf = os.path.join(TOOLS, 'sec_cache')
    os.makedirs(cf, exist_ok=True)
    p = os.path.join(cf, cik + '_filings.json')
    if os.path.exists(p):
        return json.load(open(p))
    j = requests.get(f'https://data.sec.gov/submissions/CIK{cik}.json', headers=SEC_H, timeout=30).json()
    out = []
    rec = j.get('filings', {}).get('recent', {})
    for i, f in enumerate(rec.get('form', [])):
        if f in ('424B4', '424B5', '424B3'):
            out.append((rec['filingDate'][i], rec['accessionNumber'][i], rec['primaryDocument'][i]))
    json.dump(out, open(p, 'w'))
    return out


def _us_lockup(r):
    """美股单只: 424B4 lock-up 条款 → 解禁日(招股书日+天数)"""
    try:
        tick = _us_lockup.tickers
    except AttributeError:
        tick = _us_lockup.tickers = {v['ticker'].upper(): str(v['cik_str']).zfill(10)
                                     for v in requests.get('https://www.sec.gov/files/company_tickers.json',
                                                           headers=SEC_H, timeout=30).json().values()}
    cik = tick.get(r['code'].upper())
    if not cik:
        return None
    try:
        fl = _sec_filings(cik)
    except Exception:
        return None
    cand = [x for x in fl if x[0] <= r['listDate']] or fl
    if not cand:
        return None
    cand.sort(key=lambda x: x[0])
    pick = cand[-1]
    dtf, acc, doc = pick
    key = acc.replace('-', '')
    url = f'https://www.sec.gov/Archives/edgar/data/{int(cik)}/{key}/{doc}'
    try:
        t = requests.get(url, headers=SEC_H, timeout=45).text
    except Exception:
        return None
    if len(t) < 5000:
        return None
    days = _lockup_parse_days(t)
    if not days:
        return None
    try:
        end = (dt.date.fromisoformat(dtf) + dt.timedelta(days=days)).isoformat()
    except Exception:
        return None
    return end, days, dtf


_SPAC_NAME = re.compile(r'\b(acquisition corp|acquisition corporation|acquisition company|blank check|special purpose acquisition)\b', re.I)


def filter_spacs(us_records):
    """返回需剔除的 SPAC 代码列表: SIC 6770 / 名称特征 / 招股书自我描述"""
    codes = []
    tick = {v['ticker'].upper(): str(v['cik_str']).zfill(10)
            for v in requests.get('https://www.sec.gov/files/company_tickers.json', headers=SEC_H, timeout=30).json().values()}
    for r in us_records:
        if _SPAC_NAME.search(r.get('name', '')):
            codes.append(r['code'])
            continue
        cik = tick.get(r['code'].upper())
        if not cik:
            continue
        try:
            j = submissions_for_spac(cik)
            if str(j.get('sic') or '') == '6770' or 'blank check' in (j.get('sicDescription') or '').lower():
                codes.append(r['code'])
                continue
            t = _us_lockup_text(cik, r['listDate'])
            if t and re.search(r'(?:we|the company|our company)\s+(?:are|is)\s+(?:a |an )?(?:newly organized |newly incorporated )?(?:blank check company|special purpose acquisition company)', t, re.I):
                codes.append(r['code'])
        except Exception:
            pass
    return codes


def submissions_for_spac(cik):
    cf = os.path.join(TOOLS, 'sec_cache')
    p = os.path.join(cf, cik + '_sub.json')
    if os.path.exists(p):
        return json.load(open(p))
    j = requests.get(f'https://data.sec.gov/submissions/CIK{cik}.json', headers=SEC_H, timeout=30).json()
    json.dump(j, open(p, 'w'))
    return j


def _us_lockup_text(cik, listDate):
    fl = _sec_filings(cik)
    cand = [x for x in fl if x[0] <= listDate] or fl
    if not cand:
        return ''
    cand.sort(key=lambda x: x[0])
    dtf, acc, doc = cand[-1]
    key = acc.replace('-', '')
    p = os.path.join(TOOLS, 'sec_cache', key + '.htm')
    if os.path.exists(p):
        return _lockup_clean(open(p, encoding='utf-8', errors='ignore').read())
    return ''


def sync_lockup(records):
    """解禁来源: WorkBuddy lockup 日历 → A股东财解禁明细 → 美股 424B4 招股书; 官方未收录置空"""
    # 0) 清除任何无来源的值(旧版推算兜底)
    for r in records:
        if (r.get('lockupCorner') or r.get('lockupHolder')) and not r.get('lockupSource'):
            r['lockupCorner'] = None
            r['lockupHolder'] = None
        r.pop('lockupEst', None)
    # 1) WorkBuddy 解禁日历
    try:
        cal = requests.get('https://kaizhu2.github.io/workbuddy/lockup/data/lockup-data.json', timeout=30).json()
        idx = {}
        for k, mkt in [('a', 'A'), ('hk', 'HK'), ('us', 'US')]:
            for e in cal.get(k, []):
                if e.get('est'):
                    continue
                idx.setdefault((mkt, e['code']), []).append(e)
        for r in records:
            es = idx.get((r['market'], r['code']))
            if not es:
                continue
            corner = []
            holder = []
            notes = []
            for e in es:
                cat = e.get('cat') or ''
                ck = e.get('catKey')
                if ck == 'ipo_corner' or (ck == 'mixed' and re.search(r'基石|战略配售|机构配售', cat)):
                    corner.append(e)
                elif ck == 'ipo_holder' or ck == 'mixed':
                    holder.append(e)
                elif ck == 'ipo_place':
                    corner.append(e)
                notes.append(f"{e.get('date')} {cat}")
            if corner or holder:
                if corner:
                    r['lockupCorner'] = min(e['date'] for e in corner if e.get('date'))
                if holder:
                    r['lockupHolder'] = min(e['date'] for e in holder if e.get('date'))
                r['lockupSource'] = 'WorkBuddy 解禁日历（官方披露/招股书核定）'
                r['lockupNote'] = '；'.join(notes[:2])
    except Exception as ex:
        print('lockup calendar fetch failed:', str(ex)[:120], file=sys.stderr, flush=True)
    n1 = sum(1 for r in records if r.get('lockupCorner') or r.get('lockupHolder'))
    # 2) A股缺口: 东财限售解禁明细
    for r in records:
        if r['market'] != 'A' or r.get('lockupCorner') or r.get('lockupHolder'):
            continue
        try:
            j = requests.get('https://datacenter-web.eastmoney.com/api/data/v1/get',
                             params={'reportName': 'RPT_LIFT_STAGE', 'columns': 'ALL', 'source': 'WEB',
                                     'client': 'WEB', 'pageNumber': 1, 'pageSize': 50,
                                     'filter': f'(SECURITY_CODE="{r["code"]}")'},
                             headers=EMH, timeout=25).json()
            rows = (j.get('result') or {}).get('data') or []
            corner = []
            holder = []
            types = []
            for e in rows:
                ty = e.get('FREE_SHARES_TYPE') or ''
                dte = (e.get('FREE_DATE') or '')[:10]
                if not dte or '首发' not in ty:
                    continue
                types.append(f'{dte} {ty}')
                if '战略配售' in ty or '机构配售' in ty or '网下' in ty:
                    corner.append(dte)
                elif '原股东' in ty or '一般股份' in ty:
                    holder.append(dte)
            if corner or holder:
                if corner:
                    r['lockupCorner'] = min(corner)
                if holder:
                    r['lockupHolder'] = min(holder)
                r['lockupSource'] = '东方财富限售解禁明细（IPO 相关批次）'
                r['lockupNote'] = '；'.join(sorted(set(types))[:2])
        except Exception:
            pass
    n2 = sum(1 for r in records if r.get('lockupCorner') or r.get('lockupHolder'))
    # 3) 美股缺口: 424B4 lock-up 条款
    for r in records:
        if r['market'] != 'US' or r.get('lockupCorner') or r.get('lockupHolder'):
            continue
        info = _us_lockup(r)
        if info:
            end, days, dtf = info
            r['lockupCorner'] = end
            r['lockupHolder'] = end
            r['lockupSource'] = f'SEC 424B4 招股书（{dtf} + {days} 天）'
            r['lockupNote'] = f'招股书 lock-up 条款：{days} 天'
    n3 = sum(1 for r in records if r.get('lockupCorner') or r.get('lockupHolder'))
    print(f'lockup sync: calendar/total {n1}, +A {n2}, +US {n3}', file=sys.stderr, flush=True)


def main():
    ipo_path = os.path.join(DATA, 'ipo.json')
    records = load(ipo_path)
    print(f'IPO records: {len(records)}', file=sys.stderr, flush=True)

    # 1) 刷新行情
    with ThreadPoolExecutor(max_workers=16) as ex:
        futs = [ex.submit(fetch_quote, r) for r in records]
        for f in as_completed(futs):
            r, q = f.result()
            if q:
                r.update(q)
    print('quotes refreshed', file=sys.stderr, flush=True)

    # 2) 刷新走势 + 重算指标
    series = {}
    with ThreadPoolExecutor(max_workers=12) as ex:
        futs = [ex.submit(fetch_kline, r) for r in records]
        for f in as_completed(futs):
            r, rows = f.result()
            r, s = process_series(r, rows)
            if s:
                series[r['market'] + '|' + r['code']] = s
    print('series rebuilt', len(series), file=sys.stderr, flush=True)

    # 3) 新增港股
    existing = set(r['code'] for r in records if r['market'] == 'HK')
    newhk = fetch_new_hk(existing)
    print(f'new HK candidates: {len(newhk)}', file=sys.stderr, flush=True)
    for x in newhk:
        d = enrich_hk_detail(x['code'])
        rec = {'market': 'HK', 'code': x['code'], 'name': x['name'], 'sector': '其他',
               'listDate': x['listDate'], 'issuePrice': x['offerPrice'] or x['listPrice'],
               'subscription': x['subscription'], 'winRate': x['winRate'],
               'mcapListYi': d.get('mcapListYi'), 'raiseYi': None,
               'mcapExact': None, 'sponsors': d.get('sponsors') or [],
               'underwriters': d.get('underwriters') or [], 'lawyers': d.get('lawyers') or [],
               'auditor': d.get('auditor') or [], 'source': 'AAStocks 新增IPO',
               'lockupCorner': None, 'lockupHolder': None, 'lockupEst': True}
        records.append(rec)
        r, rows = fetch_kline(rec)
        r, s = process_series(r, rows)
        r, q = fetch_quote(r)
        if q:
            r.update(q)
        if s:
            series[r['market'] + '|' + r['code']] = s

    # 4) 刷新港股律师团
    def refresh_lawyer(r):
        if r['market'] != 'HK':
            return r
        try:
            t = requests.get(f'https://www.aastocks.com/tc/stocks/market/ipo/upcomingipo/company-info?symbol={r["code"]}',
                             headers=AH, timeout=15).text
            m = re.search(r'>律師</td>\s*<td[^>]*>(.*?)</td>', t, re.S)
            if m:
                names = [txt(x) for x in re.split(r'<br\s*/?>', m.group(1), flags=re.I)]
                names = [z for z in names if z]
                if names:
                    r['lawyers'] = names[:8]
        except Exception:
            pass
        return r

    with ThreadPoolExecutor(max_workers=10) as ex:
        futs = [ex.submit(refresh_lawyer, r) for r in records if r['market'] == 'HK']
        hkidx = [i for i, r in enumerate(records) if r['market'] == 'HK']
        for f, i in zip(as_completed(futs), hkidx):
            records[i] = f.result()
    print('lawyers refreshed', file=sys.stderr, flush=True)

    # 4b) 刷新A股认购倍数/保荐人/承销商/行业 (东方财富打新收益率)
    try:
        eu = 'https://datacenter-web.eastmoney.com/api/data/v1/get'
        basep = {'reportName': 'RPTA_APP_IPOAPPLY', 'columns': 'ALL',
                 'sortColumns': 'LISTING_DATE,SECURITY_CODE', 'sortTypes': '-1,-1',
                 'source': 'WEB', 'client': 'WEB',
                 'filter': '(LISTING_DATE>=\'2021-12-01\')(TRADE_MARKET_CODE!="069001017")'}
        j = requests.get(eu, params={**basep, 'pageNumber': 1, 'pageSize': 500}, headers=EMH, timeout=30).json()
        pages = j['result']['pages']
        emap = {}
        for pg in range(1, pages + 1):
            jj = requests.get(eu, params={**basep, 'pageNumber': pg, 'pageSize': 500}, headers=EMH, timeout=30).json()
            for row in jj['result']['data']:
                emap[row['SECURITY_CODE']] = row
        def split_org(v):
            return [x.strip() for x in re.split(r'[,，、;；]', str(v)) if x.strip()] if v else []
        acnt = 0
        for r in records:
            if r['market'] != 'A' or r['code'] not in emap:
                continue
            e = emap[r['code']]; acnt += 1
            try:
                v = float(e.get('ONLINE_ES_MULTIPLE'))
                if v > 0: r['subscription'] = round(v, 2)
            except Exception:
                pass
            if split_org(e.get('RECOMMEND_ORG')): r['sponsors'] = split_org(e['RECOMMEND_ORG'])
            if split_org(e.get('UNDERWRITER_ORG')): r['underwriters'] = split_org(e['UNDERWRITER_ORG'])
            if e.get('INDUSTRY_NAME'): r['csrcIndustry'] = e['INDUSTRY_NAME']
            if e.get('MAIN_BUSINESS'): r['mainBusiness'] = e['MAIN_BUSINESS']
            r['subSource'] = '东方财富打新收益率(网上超额认购倍数)'
        print('A-share subscription/intermediaries refreshed', acnt, file=sys.stderr, flush=True)
    except Exception as ex:
        print('A-share EM refresh failed:', str(ex)[:120], file=sys.stderr, flush=True)

    # 5) 派生字段 + 解禁兜底
    for r in records:
        try:
            ld = dt.date.fromisoformat(r['listDate'])
        except Exception:
            continue
        add = lambda m: (dt.date(ld.year + (ld.month - 1 + m) // 12, (ld.month - 1 + m) % 12 + 1,
                                 min(ld.day, [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][(ld.month - 1 + m) % 12])).isoformat())
        fx = {'HK': 0.92, 'US': 7.1, 'A': 1}[r['market']]
        r['mcapNowCnyYi'] = round((r.get('mcapNowYi') or 0) * fx, 2)
        r['mcapListCnyYi'] = round((r.get('mcapListYi') or 0) * fx, 2)

    # 5c) 美股 SPAC 过滤（SIC 6770 Blank Checks / 名称特征），CRUD 时防混回
    try:
        drop = filter_spacs([r for r in records if r['market'] == 'US'])
        if drop:
            codes = set(drop)
            records = [r for r in records if not (r['market'] == 'US' and r['code'] in codes)]
            print('SPAC removed:', sorted(codes), file=sys.stderr, flush=True)
    except Exception as ex:
        print('SPAC filter failed:', str(ex)[:120], file=sys.stderr, flush=True)

    # 5b) 解禁数据同步（全部官方来源，不做推算）
    try:
        sync_lockup(records)
    except Exception as ex:
        print('lockup sync failed:', str(ex)[:150], file=sys.stderr, flush=True)

    records = [r for r in records if r.get('issuePrice') and r.get('listDate')]
    save(ipo_path, records)

    for mkt in ['HK', 'A', 'US']:
        p = os.path.join(DATA, f'series_{mkt}.json')
        s = load(p)
        for r in records:
            if r['market'] == mkt:
                k = r['code']
                if k in series:
                    s[k] = series[mkt + '|' + k]
        save(p, s)

    # 更新时间戳
    upd = os.path.join(SITE, '..', 'updates.json')
    if os.path.exists(upd):
        try:
            u = load(upd)
            u.setdefault('items', {})['ipo'] = dt.datetime.now().strftime('%Y-%m-%d %H:%M')
            save(upd, u)
        except Exception:
            pass

    print(f'done: {len(records)} IPOs, {len(series)} series', file=sys.stderr, flush=True)


if __name__ == '__main__':
    main()
