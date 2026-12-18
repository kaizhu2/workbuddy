#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""事件分析页全量数据修复与近5年曲线重建脚本 (独立可复现, 不依赖外部容器路径)

系统性修复:
  1. 事件基准日口径统一:
     - A股法定公告日(东财 NOTICE_DATE / 巨潮 T00:00)统一标注 tm='盘前'(前日收盘为基准, 当日反应),
       仅巨潮带真实 >=15:00 时间戳的保留 tm='盘后';
     - 美股 SEC 8-K/6-K 以 acceptanceDateTime 换算美东日期 et_date 为事件日 d(修复 17:30 ET 后
       filingDate 顺延次日导致基准日错后1天的 223 条偏差);
     - 中概股港股业绩按 UTC 精确时刻换算 HKT(UTC+8) 确定港股事件日与时段;
     - 指数纳入/剔除按口径区分中证周五收市后('盘后')与新浪周一开盘生效('盘前');
     - 入通曲线与其余大类统一基准日(t=-1 为 0%, t=0 为反应首日)并补齐逐样本数据与市值分档;
     - 修复港美股除息日对已前复权行情误做二次扣减的偏差。
  2. 全市场事件抓取补齐(2021-01-01 至今):
     - A股: 东财全量 业绩(修复85%缺失与REPORTDATE错年)、分红/送转、大股东增减持、业绩预告;
     - 港股: 东财全量 F10分红/特别股息/送转、F10 IPO发行价、A+H季报补齐、回收代码IPO前脏数据清洗;
     - 美股: 东财全量池 F10 IPO+交易所后缀、F10分红/特别股息、F10拆合股(+splitAdjust)、
             SEC EDGAR 8-K 2.02/2.03 与 6-K 时刻核实(含 CB/公开债补齐, 修复 SQ->XYZ)。
  3. 统计计算修复:
     - 重建 eventCounts 为分市场字典 {all, a, hk, us}(修复页面显示事件 0 次);
     - 近5年事件平均走势改为黄金比例5年时间分层均匀抽样(修复原按日期倒序扎堆单周大盘行情偏差)。
"""
import collections
import datetime
import gzip
import json
import os
import re
import sys
import time
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
EVENTS_DIR = os.path.join(ROOT, 'events')
DATA_JS = os.path.join(EVENTS_DIR, 'data.js')
FEED_GZ = os.path.join(ROOT, 'announcement', 'data', 'feed.jsonl.gz')
UNIV_JSON = os.path.join(ROOT, 'announcement', 'data', 'universe.json')
LOCKUP_DIR = os.path.join(ROOT, 'lockup', 'data', 'stock')

CACHE_DIR = os.environ.get('EV_CACHE_DIR') or os.path.join(os.path.dirname(os.path.abspath(__file__)), '.rebuild_cache')
KLINE_DIR = os.path.join(CACHE_DIR, 'klines')
os.makedirs(KLINE_DIR, exist_ok=True)

TODAY = datetime.date.today()
ASOF = TODAY.strftime('%Y-%m-%d')
CUT5 = '2021-01-01'

UA = {'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0 Safari/537.36'}
UA_EM = dict(UA, Referer='https://data.eastmoney.com/')
UA_SEC = {'User-Agent': 'WorkbuddyEventDesk research@example.com', 'Accept-Encoding': 'gzip, deflate'}
UA_TX = dict(UA, Referer='https://gu.qq.com/')
UA_SINA = dict(UA, Referer='https://finance.sina.com.cn/')

def parse_date(s):
    y, m, d = map(int, s[:10].split('-'))
    return datetime.date(y, m, d)

def http_json(url, headers=None, timeout=20, retries=3, sleep_base=0.6):
    h = dict(UA)
    if headers:
        h.update(headers)
    last = None
    for i in range(retries):
        try:
            req = urllib.request.Request(url, headers=h)
            with urllib.request.urlopen(req, timeout=timeout) as r:
                b = r.read()
                if r.headers.get('Content-Encoding') == 'gzip':
                    b = gzip.decompress(b)
                return json.loads(b.decode('utf-8', 'ignore'))
        except Exception as e:
            last = e
            time.sleep(sleep_base * (i + 1))
    raise last

def em_page(report, filt, cols, page, size=500, sort=None):
    q = {'reportName': report, 'columns': cols, 'pageSize': str(size), 'pageNumber': str(page)}
    if filt:
        q['filter'] = filt
    if sort:
        q['sortColumns'], q['sortTypes'] = sort
    url = 'https://datacenter-web.eastmoney.com/api/data/v1/get?' + urllib.parse.urlencode(q)
    d = http_json(url, UA_EM, timeout=25, retries=3)
    res = d.get('result') or {}
    return res.get('pages') or 0, res.get('data') or []

def em_fetch_all(cache_name, report, filt, cols, sort=None, max_pages=600, workers=6):
    cp = os.path.join(CACHE_DIR, cache_name + '.json')
    if os.path.exists(cp):
        with open(cp, encoding='utf-8') as f:
            rows = json.load(f)
        print(f'[cache] {cache_name}: {len(rows)} rows', flush=True)
        return rows
    t0 = time.time()
    pages, first = em_page(report, filt, cols, 1, 500, sort)
    pages = min(pages, max_pages)
    all_rows = list(first)
    print(f'[fetch] {cache_name}: pages={pages}, page1={len(first)}', flush=True)
    if pages > 1:
        def _one(p):
            try:
                _, data = em_page(report, filt, cols, p, 500, sort)
                return p, data
            except Exception:
                return p, []
        with ThreadPoolExecutor(max_workers=workers) as ex:
            futs = [ex.submit(_one, p) for p in range(2, pages + 1)]
            done = 1
            for f in as_completed(futs):
                _, data = f.result()
                all_rows.extend(data)
                done += 1
                if done % 50 == 0 or done == pages:
                    print(f'  {cache_name}: {done}/{pages} pages, {len(all_rows)} rows ({time.time()-t0:.1f}s)', flush=True)
    with open(cp, 'w', encoding='utf-8') as f:
        json.dump(all_rows, f, ensure_ascii=False, separators=(',', ':'))
    print(f'[done] {cache_name}: {len(all_rows)} rows in {time.time()-t0:.1f}s', flush=True)
    return all_rows

def em_fetch_batched(cache_name, report, codes, extra_filt, cols, batch_size=45, workers=5):
    cp = os.path.join(CACHE_DIR, cache_name + '.json')
    if os.path.exists(cp):
        with open(cp, encoding='utf-8') as f:
            rows = json.load(f)
        print(f'[cache] {cache_name}: {len(rows)} rows', flush=True)
        return rows
    t0 = time.time()
    batches = [codes[i:i + batch_size] for i in range(0, len(codes), batch_size)]
    all_rows = []
    def _batch(b):
        in_str = ','.join(f'"{c}"' for c in b)
        flt = f'(SECURITY_CODE in ({in_str}))' + (extra_filt or '')
        out = []
        try:
            pages, data = em_page(report, flt, cols, 1, 500)
            out.extend(data)
            for p in range(2, min(pages, 40) + 1):
                _, d2 = em_page(report, flt, cols, p, 500)
                out.extend(d2)
        except Exception:
            pass
        return out
    with ThreadPoolExecutor(max_workers=workers) as ex:
        futs = [ex.submit(_batch, b) for b in batches]
        done = 0
        for f in as_completed(futs):
            all_rows.extend(f.result())
            done += 1
            if done % 10 == 0 or done == len(batches):
                print(f'  {cache_name}: {done}/{len(batches)} batches, {len(all_rows)} rows ({time.time()-t0:.1f}s)', flush=True)
    with open(cp, 'w', encoding='utf-8') as f:
        json.dump(all_rows, f, ensure_ascii=False, separators=(',', ':'))
    print(f'[done] {cache_name}: {len(all_rows)} rows in {time.time()-t0:.1f}s', flush=True)
    return all_rows

def us_et_offset(dt_utc):
    y = dt_utc.year
    def nth_sun(yr, mo, n):
        d0 = datetime.date(yr, mo, 1)
        return datetime.date(yr, mo, 1 + (6 - d0.weekday()) % 7 + 7 * (n - 1))
    d = dt_utc.date()
    return -4 if nth_sun(y, 3, 2) <= d < nth_sun(y, 11, 1) else -5

def sec_timing(utc_str):
    dt = datetime.datetime.strptime(utc_str[:19], '%Y-%m-%dT%H:%M:%S')
    off = us_et_offset(dt)
    et = dt + datetime.timedelta(hours=off)
    bj = dt + datetime.timedelta(hours=8)
    hhmm = et.hour * 60 + et.minute
    if hhmm < 570:
        tm = '盘前'
    elif hhmm < 960:
        tm = '盘中'
    else:
        tm = '盘后'
    return et.strftime('%Y-%m-%d'), f'{et.hour:02d}:{et.minute:02d}', tm, bj.strftime('%Y-%m-%d %H:%M:%S')

def strip_bonus_from_payplan(text):
    s = str(text or '')
    s = re.sub(r'(\d)((?:[送转]\s*[\d.]+\s*股?)+)', r'\1', s)
    s = re.sub(r'\s*[送转]\s*[\d.]+\s*股', '', s)
    return s

def ipo_norm(s):
    s = str(s or '').strip()
    for a, b in (('（', '('), ('）', ')'), ('－', '-'), ('—', '-'), ('–', '-'), ('\u3000', '')):
        s = s.replace(a, b)
    s = re.sub(r'\(.*?\)', '', s)
    s = re.sub(r'-(W|SW|S|B|R|Z|SB|WR|WS)$', '', s, flags=re.I)
    return s.replace(' ', '').upper()

CN_CONCEPT = {
    '09988': ('BABA', '阿里巴巴－Ｗ'), '09961': ('TCOM', '携程集团-S'),
    '09888': ('BIDU', '百度集团-SW'),   '09626': ('BILI', '哔哩哔哩－Ｗ'),
    '09618': ('JD',   '京东集团-SW'),   '09999': ('NTES', '网易'),
    '02015': ('LI',   '理想汽车－Ｗ'),   '09868': ('XPEV', '小鹏集团－Ｗ'),
    '09866': ('NIO',  '蔚来-SW'),       '09898': ('WB',   '微博-SW'),
    '09901': ('EDU',  '新东方-S'),      '02423': ('BEKE', '贝壳－Ｗ'),
    '09987': ('YUMC', '百胜中国'),      '02057': ('ZTO',  '中通快递－Ｗ'),
    '01179': ('HTHT', '华住集团-S'),    '09991': ('BZUN', '宝尊电商-W'),
    '09698': ('GDS',  '万国数据-SW'),
}

# ================= 1. LOAD EXISTING DATA.JS & UNIVERSE =================
print('=== STEP 1: Load existing events/data.js & universe ===', flush=True)
raw_js = open(DATA_JS, encoding='utf-8').read()
D = json.loads(raw_js[raw_js.index('{'):raw_js.rindex('}') + 1])
NAMES = D['names']
MARKETS = D['markets']
US_SUFFIX = D.get('usSuffix') or {}
EV = D['events']
SPLIT_ADJUST = D.get('splitAdjust') or {}

# Ensure XYZ (Block Inc, renamed from SQ in Jan 2025) is in index
if 'XYZ' not in NAMES:
    NAMES['XYZ'] = 'Block Inc'
    MARKETS['XYZ'] = 'us'

UNIV_MC = {}
UNIV_US = set()
if os.path.exists(UNIV_JSON):
    uni = json.load(open(UNIV_JSON, encoding='utf-8'))
    for k, mk in (('A', 'a'), ('HK', 'hk'), ('US', 'us')):
        for r in uni[k]['all']:
            c = r['c']
            if c not in NAMES:
                NAMES[c] = r.get('n') or c
                MARKETS[c] = mk
            if mk == 'us':
                UNIV_US.add(c)
            try:
                mc = float(r.get('mc') or 0)
                if mc > 0:
                    UNIV_MC[c] = mc
            except Exception:
                pass
    if 'SQ' in UNIV_MC and 'XYZ' not in UNIV_MC:
        UNIV_MC['XYZ'] = UNIV_MC['SQ']
    UNIV_US.add('XYZ')

# Shares fallback for market cap
SHARES = {}
for fn in ('a.json', 'hk.json', 'us.json'):
    fp = os.path.join(LOCKUP_DIR, fn)
    if not os.path.exists(fp):
        continue
    dd = json.load(open(fp, encoding='utf-8'))
    if isinstance(dd.get('d'), dict):
        dd = dd['d']
    for c, v in dd.items():
        if isinstance(v, dict) and v.get('ts'):
            try:
                SHARES[c] = float(v['ts'])
            except Exception:
                pass

# Also load existing market caps from existing curves samples so we never lose mc_map coverage!
for mdict in [D.get('curves', {})] + list((D.get('curvesByMkt') or {}).values()):
    for grp in (mdict or {}).values():
        if not grp:
            continue
        nodes = [grp.get('all')] + list((grp.get('subs') or {}).values())
        for nd in nodes:
            if not nd:
                continue
            for r in nd.get('samples') or []:
                if len(r) > 13 and r[13] is not None and r[0] not in UNIV_MC:
                    try:
                        UNIV_MC[r[0]] = float(r[13])
                    except Exception:
                        pass

print(f'Loaded: names={len(NAMES)}, events_stocks={len(EV)}, univ_mc={len(UNIV_MC)}', flush=True)

def ensure_node(code, mkt=None):
    if code not in EV:
        mk = mkt or MARKETS.get(code) or ('a' if re.match(r'^\d{6}$', code) else ('hk' if re.match(r'^\d{5}$', code) else 'us'))
        if code not in NAMES:
            NAMES[code] = code
        if code not in MARKETS:
            MARKETS[code] = mk
        EV[code] = {'n': NAMES.get(code, code), 'mkt': mk, 'ev': []}
    return EV[code]

def add_ev(code, d, t, st, desc='', extra=None, no_cut=False, mkt=None):
    if not d or len(d) < 10:
        return
    d = d[:10]
    if not re.match(r'^\d{4}-\d{2}-\d{2}$', d):
        return
    if not no_cut and d < CUT5:
        return
    node = ensure_node(code, mkt)
    e = {'d': d, 't': str(t), 'st': str(st or ''), 'desc': str(desc or '')}
    if extra:
        e['x'] = extra
    node['ev'].append(e)

# ================= 2. A-SHARE FULL STRUCTURED REPAIR =================
print('\n=== STEP 2: A-share full structured fetch (Earnings, Dividends, Holders, Preannounce) ===', flush=True)

# 2A. A-share Earnings (RPT_LICO_FN_CPD) -> query per REPORTDATE sorted by SECURITY_CODE ASC
#     (unique key per report date -> 0 tie-pagination skips, 100% complete 24/24 coverage!)
a_earn_cp = os.path.join(CACHE_DIR, 'a_earnings_by_rd_2021_2026.json')
if os.path.exists(a_earn_cp):
    a_earn_rows = json.load(open(a_earn_cp, encoding='utf-8'))
    print(f'[cache] a_earnings_by_rd_2021_2026: {len(a_earn_rows)} rows', flush=True)
else:
    t0 = time.time()
    report_dates = []
    for yr in range(2020, TODAY.year + 1):
        for md in ('03-31', '06-30', '09-30', '12-31'):
            rd = f'{yr}-{md}'
            if '2020-12-31' <= rd <= ASOF:
                report_dates.append(rd)
    a_earn_rows = []
    def _fetch_rd(rd):
        out = []
        flt = f'(SECURITY_TYPE_CODE in ("058001001","058001008"))(REPORTDATE=\'{rd}\')'
        try:
            pages, data = em_page('RPT_LICO_FN_CPD', flt, 'SECURITY_CODE,REPORTDATE,NOTICE_DATE,SJLTZ', 1, 500, ('SECURITY_CODE', '1'))
            out.extend(data)
            for p in range(2, min(pages, 25) + 1):
                _, d2 = em_page('RPT_LICO_FN_CPD', flt, 'SECURITY_CODE,REPORTDATE,NOTICE_DATE,SJLTZ', p, 500, ('SECURITY_CODE', '1'))
                out.extend(d2)
        except Exception:
            pass
        return rd, out
    with ThreadPoolExecutor(max_workers=6) as ex:
        futs = [ex.submit(_fetch_rd, rd) for rd in report_dates]
        done = 0
        for f in as_completed(futs):
            rd, rows = f.result()
            a_earn_rows.extend(rows)
            done += 1
            if done % 6 == 0 or done == len(report_dates):
                print(f'  a_earnings_by_rd: {done}/{len(report_dates)} periods, {len(a_earn_rows)} rows ({time.time()-t0:.1f}s)', flush=True)
    with open(a_earn_cp, 'w', encoding='utf-8') as f:
        json.dump(a_earn_rows, f, ensure_ascii=False, separators=(',', ':'))
    print(f'[done] a_earnings_by_rd_2021_2026: {len(a_earn_rows)} rows in {time.time()-t0:.1f}s', flush=True)
# Deduplicate by (code, report_ym): keep earliest NOTICE_DATE (ignores later restatements)
a_earn_best = {}
for r in a_earn_rows:
    code = str(r.get('SECURITY_CODE') or '').strip()
    if code not in MARKETS or MARKETS.get(code) != 'a':
        continue
    nd = (r.get('NOTICE_DATE') or '')[:10]
    rd = (r.get('REPORTDATE') or '')[:10]
    if not nd or nd < CUT5 or nd > ASOF or not rd or len(rd) < 10:
        continue
    # Sanity check: report date cannot be > 15 months before notice date (filters old restated rows)
    try:
        gap_days = (parse_date(nd) - parse_date(rd)).days
        if gap_days < -5 or gap_days > 240:
            continue
    except Exception:
        continue
    key = (code, rd[:7])
    prev = a_earn_best.get(key)
    if prev is None or nd < prev[0]:
        a_earn_best[key] = (nd, rd, r.get('SJLTZ'))

# Clear old corrupted A-share earnings and inject clean full set with tm='盘前'
for c, v in EV.items():
    if v.get('mkt') == 'a':
        v['ev'] = [e for e in v['ev'] if e['t'] != '业绩']

n_ae = 0
for (code, ym), (nd, rd, yoy) in a_earn_best.items():
    if rd.endswith('12-31'):
        sub = '年报业绩'
    elif rd.endswith('06-30'):
        sub = '中报业绩'
    elif rd.endswith('03-31'):
        sub = '一季报业绩'
    elif rd.endswith('09-30'):
        sub = '三季报业绩'
    else:
        sub = '业绩公告'
    desc = f'{sub} {ym}'
    if yoy is not None:
        try:
            yv = float(yoy)
            desc += f" 净利同比{'+' if yv >= 0 else ''}{yv:.1f}%"
        except Exception:
            pass
    # Empirically verified: A-share statutory NOTICE_DATE is morning publication -> 盘前 (reacts on nd, base=nd-1)
    add_ev(code, nd, '业绩', sub, desc, {'tm': '盘前'}, mkt='a')
    n_ae += 1
print(f'A-share earnings rebuilt: {n_ae} records across {len(set(k[0] for k in a_earn_best))} stocks', flush=True)

# 2B. A-share Dividends & Bonus Shares (RPT_SHAREBONUS_DET)
a_div_rows = em_fetch_all(
    'a_dividends_2021_2026',
    'RPT_SHAREBONUS_DET',
    f'(EX_DIVIDEND_DATE>=\'{CUT5}\')',
    'SECURITY_CODE,EX_DIVIDEND_DATE,PLAN_NOTICE_DATE,PRETAX_BONUS_RMB,BONUS_RATIO,IT_RATIO,IMPL_PLAN_PROFILE',
    ('EX_DIVIDEND_DATE', '-1'),
    max_pages=120,
    workers=6
)
# Replace A-share 派息 with complete clean set (keeping any special dividends from announcements)
for c, v in EV.items():
    if v.get('mkt') == 'a':
        v['ev'] = [e for e in v['ev'] if e['t'] != '派息']

n_adiv = 0
n_abonus = 0
for r in a_div_rows:
    code = str(r.get('SECURITY_CODE') or '').strip()
    if MARKETS.get(code) != 'a':
        continue
    ex = (r.get('EX_DIVIDEND_DATE') or '')[:10]
    notice = (r.get('PLAN_NOTICE_DATE') or '')[:10]
    cash = r.get('PRETAX_BONUS_RMB') or 0
    bonus = float(r.get('BONUS_RATIO') or 0)
    it_r = float(r.get('IT_RATIO') or 0)
    plan = str(r.get('IMPL_PLAN_PROFILE') or '').strip()
    if not ex or ex < CUT5:
        continue
    # Bonus / transfer shares -> 合股拆股 / 送转股
    if bonus + it_r > 0:
        factor = round(1.0 + (bonus + it_r) / 10.0, 6)
        add_ev(code, ex, '合股拆股', '送转股', f'除权除息: {plan}', {'ratio': factor, 'tm': '盘前'}, mkt='a')
        SPLIT_ADJUST.setdefault(code, {})[ex] = {'f': factor, 'st': '送转股', 'ratio': str(factor), 'desc': plan[:80]}
        n_abonus += 1
    # Cash dividend -> 派息 / 特别股息
    if cash and float(cash) > 0:
        clean_plan = strip_bonus_from_payplan(plan)
        special = ('特别' in plan) or (float(cash) >= 50)
        if special:
            if notice and notice >= CUT5:
                add_ev(code, notice, '宣布特别股息', '特别分红预案', f'分红预案: {clean_plan}', {'tm': '盘前'}, mkt='a')
            add_ev(code, ex, '派发特别股息', '特别分红实施', f'除权除息: {clean_plan}', {'tm': '盘前'}, mkt='a')
        else:
            add_ev(code, ex, '派息', '现金分红除权', f'除权除息: {clean_plan}', {'tm': '盘前'}, mkt='a')
            if notice and notice >= CUT5 and notice != ex:
                add_ev(code, notice, '派息', '分红预案公告', f'分红预案: {clean_plan}', {'tm': '盘前'}, mkt='a')
        n_adiv += 1
print(f'A-share dividends rebuilt: {n_adiv} cash divs, {n_abonus} bonus/transfer splits', flush=True)

# 2C. A-share Shareholder Increase/Decrease (RPT_SHARE_HOLDER_INCREASE, 2021-2026)
a_hold_rows = em_fetch_all(
    'a_holders_2021_2026',
    'RPT_SHARE_HOLDER_INCREASE',
    f'(NOTICE_DATE>=\'{CUT5}\')',
    'SECURITY_CODE,NOTICE_DATE,DIRECTION,CHANGE_NUM,HOLDER_NAME,CHANGE_RATE',
    ('NOTICE_DATE', '-1'),
    max_pages=200,
    workers=6
)
# Aggregate by (code, notice_date, dir) to avoid multiple rows on same day
a_hold_agg = collections.defaultdict(lambda: {'shares': 0.0, 'rate': 0.0, 'holders': []})
for r in a_hold_rows:
    code = str(r.get('SECURITY_CODE') or '').strip()
    if MARKETS.get(code) != 'a':
        continue
    nd = (r.get('NOTICE_DATE') or '')[:10]
    if not nd or nd < CUT5 or nd > ASOF:
        continue
    dstr = str(r.get('DIRECTION') or '')
    if '增持' in dstr:
        t = '大股东增持'; st = '增持'
    elif '减持' in dstr:
        t = '大股东减持'; st = '减持'
    else:
        continue
    agg = a_hold_agg[(code, nd, t, st)]
    try:
        agg['shares'] += abs(float(r.get('CHANGE_NUM') or 0))
    except Exception:
        pass
    try:
        agg['rate'] += abs(float(r.get('CHANGE_RATE') or 0))
    except Exception:
        pass
    hn = str(r.get('HOLDER_NAME') or '').strip()
    if hn and hn not in agg['holders'] and len(agg['holders']) < 2:
        agg['holders'].append(hn)

n_ahold = 0
for (code, nd, t, st), agg in a_hold_agg.items():
    who = '、'.join(agg['holders']) if agg['holders'] else '股东'
    sh_txt = f"{agg['shares']:.1f}万股" if agg['shares'] > 0 else ''
    rt_txt = f"（占总股本{agg['rate']:.2f}%）" if agg['rate'] > 0 else ''
    desc = f"{who}{st}{sh_txt}{rt_txt}"
    add_ev(code, nd, t, st, desc, {'tm': '盘前'}, mkt='a')
    n_ahold += 1
print(f'A-share holder changes supplemented: {n_ahold} daily events', flush=True)

# 2D. A-share Earnings Pre-announcements (RPT_PUBLIC_OP_NEWPREDICT, 2021-2026)
#     PREDICT_FINANCE_CODE="004" = 归属于上市公司股东的净利润 (full ~33,449 records!)
a_pre_rows = em_fetch_all(
    'a_preannounce_004_2021_2026',
    'RPT_PUBLIC_OP_NEWPREDICT',
    f'(PREDICT_FINANCE_CODE="004")(NOTICE_DATE>=\'{CUT5}\')',
    'SECURITY_CODE,NOTICE_DATE,REPORT_DATE,PREDICT_TYPE,ADD_AMP_LOWER,ADD_AMP_UPPER',
    ('NOTICE_DATE,SECURITY_CODE', '-1,1'),
    max_pages=150,
    workers=6
)
n_apre = 0
for r in a_pre_rows:
    code = str(r.get('SECURITY_CODE') or '').strip()
    if MARKETS.get(code) != 'a':
        continue
    nd = (r.get('NOTICE_DATE') or '')[:10]
    if not nd or nd < CUT5 or nd > ASOF:
        continue
    pt = str(r.get('PREDICT_TYPE') or '').strip()
    rd = (r.get('REPORT_DATE') or '')[:7]
    if any(k in pt for k in ('预增', '略增', '扭亏', '续盈')):
        st = '正面预增'
    elif any(k in pt for k in ('预减', '略减', '首亏', '续亏', '增亏', '减亏')):
        st = '负面预警' if '减亏' not in pt else '业绩预告'
    else:
        st = '业绩预告'
    lo, hi = r.get('ADD_AMP_LOWER'), r.get('ADD_AMP_UPPER')
    amp = ''
    try:
        if lo is not None and hi is not None:
            amp = f' 净利同比{float(lo):+.1f}%~{float(hi):+.1f}%'
        elif lo is not None:
            amp = f' 净利同比{float(lo):+.1f}%'
    except Exception:
        pass
    desc = f'{rd} {pt}{amp}'.strip()
    add_ev(code, nd, '业绩预告/盈喜盈警', st, desc, {'tm': '盘前'}, mkt='a')
    n_apre += 1
print(f'A-share earnings pre-announcements supplemented: {n_apre} events', flush=True)

# ================= 3. HK FULL STRUCTURED REPAIR =================
print('\n=== STEP 3: HK full structured fetch (Dividends, Special Divs, IPO, A+H Quarterly Earnings) ===', flush=True)

# 3A. HK IPO info (RPT_HKF10_INFO_SECURITYINFO)
hk_sec_rows = em_fetch_all(
    'hk_secinfo_all',
    'RPT_HKF10_INFO_SECURITYINFO',
    '',
    'SECURITY_CODE,LISTING_DATE,ISSUE_PRICE,SECURITY_NAME_ABBR',
    None,
    max_pages=20,
    workers=4
)
# Build A-share IPO date & name lookup for AH classification
a_by_norm = {}
a_ipo_date = {}
for c, v in EV.items():
    if v.get('mkt') == 'a':
        nm = ipo_norm(NAMES.get(c, ''))
        if nm:
            a_by_norm.setdefault(nm, c)
        for e in v['ev']:
            if e['t'] == 'IPO':
                a_ipo_date[c] = e['d']
                break

n_hk_ipo = 0
hk_ipo_map = {}
for r in hk_sec_rows:
    code = str(r.get('SECURITY_CODE') or '').strip().zfill(5)
    ld = (r.get('LISTING_DATE') or '')[:10]
    px = r.get('ISSUE_PRICE')
    if not ld or not re.match(r'^\d{4}-\d{2}-\d{2}$', ld):
        continue
    hk_ipo_map[code] = (ld, px)
    if code not in MARKETS:
        continue
    if any(e['t'] == 'IPO' for e in EV.get(code, {}).get('ev', [])):
        continue
    if code in CN_CONCEPT:
        sub = '美股双重上市'
    else:
        ac = a_by_norm.get(ipo_norm(NAMES.get(code, '')))
        sub = 'AH上市' if (ac and a_ipo_date.get(ac, '9999') <= ld) else 'IPO上市'
    desc = '港股新股上市' + (f' · 发行价 {px} 港元' if px else '')
    add_ev(code, ld, 'IPO', sub, desc, {'px': px} if px else None, no_cut=True, mkt='hk')
    n_hk_ipo += 1
print(f'HK IPO supplemented: {n_hk_ipo} stocks', flush=True)

# 3B. HK Full Dividends (RPT_HKF10_INFO_DIVIDEND, >= 2021-01-01)
hk_div_rows = em_fetch_all(
    'hk_dividends_2021_2026',
    'RPT_HKF10_INFO_DIVIDEND',
    f'(EX_DIVIDEND_DATE>=\'{CUT5}\')',
    'SECURITY_CODE,NOTICE_DATE,EX_DIVIDEND_DATE,PLAN_EXPLAIN,ASSIGN_PERIOD,IS_DIVIDEND',
    ('EX_DIVIDEND_DATE', '-1'),
    max_pages=60,
    workers=5
)
n_hk_div = 0
for r in hk_div_rows:
    code = str(r.get('SECURITY_CODE') or '').strip().zfill(5)
    if MARKETS.get(code) != 'hk':
        continue
    ex = (r.get('EX_DIVIDEND_DATE') or '')[:10]
    nd = (r.get('NOTICE_DATE') or '')[:10]
    plan = str(r.get('PLAN_EXPLAIN') or '').strip()
    per = str(r.get('ASSIGN_PERIOD') or '').strip()
    if not ex or ex < CUT5:
        continue
    if not plan or any(k in plan for k in ('不派息', '不分配', '无派息')):
        continue
    # Pure bonus share without cash
    has_cash = bool(re.search(r'派\s*[\d.]|港币|港元|HKD|美元|人民币|元', plan))
    mb = re.search(r'每\s*(\d+(?:,\d+)*)\s*股\s*(?:派送|转|送)\s*(\d+)\s*股', plan)
    if mb and not has_cash:
        base_n = float(mb.group(1).replace(',', ''))
        fac = round(1.0 + float(mb.group(2)) / base_n, 6) if base_n > 0 else None
        if fac:
            add_ev(code, ex, '合股拆股', '送转股', plan, {'ratio': fac, 'tm': '盘前'}, mkt='hk')
            SPLIT_ADJUST.setdefault(code, {})[ex] = {'f': fac, 'st': '送转股', 'ratio': str(fac), 'desc': plan[:80]}
        continue
    is_special = ('特别' in plan) or ('特別' in plan) or ('特别' in per) or ('特別' in per)
    if is_special:
        add_ev(code, ex, '派发特别股息', '特别股息除息', plan, {'notice': nd, 'tm': '盘前'}, mkt='hk')
        if nd and nd >= CUT5 and nd <= ASOF:
            add_ev(code, nd, '宣布特别股息', '特别股息预案', plan, {'ex': ex}, mkt='hk')
    else:
        add_ev(code, ex, '派息', '现金分红除息', plan, {'notice': nd, 'tm': '盘前'}, mkt='hk')
        if nd and nd >= CUT5 and nd <= ASOF and nd != ex:
            add_ev(code, nd, '派息', '分红预案公告', plan, {'ex': ex}, mkt='hk')
    n_hk_div += 1
print(f'HK dividends supplemented: {n_hk_div} records', flush=True)

# 3C. HK A+H Quarterly Earnings Supplement (uses AHPremium/pipeline/ah_map_seed.json + name fallback)
ah_hk_to_a = {}
ah_seed_path = os.path.join(ROOT, 'AHPremium', 'pipeline', 'ah_map_seed.json')
if os.path.exists(ah_seed_path):
    try:
        for row in json.load(open(ah_seed_path, encoding='utf-8')):
            hkc = str(row.get('hk') or '').strip().zfill(5)
            ac = str(row.get('a') or '').strip()
            if hkc and ac:
                ah_hk_to_a[hkc] = ac
    except Exception:
        pass
n_ah_earn = 0
for hk_code, mk in list(MARKETS.items()):
    if mk != 'hk':
        continue
    ac = ah_hk_to_a.get(hk_code) or a_by_norm.get(ipo_norm(NAMES.get(hk_code, '')))
    if not ac or ac not in EV:
        continue
    a_earns = [e for e in EV[ac]['ev'] if e['t'] == '业绩']
    if len(a_earns) < 8:
        continue
    hk_earns = [e for e in EV.get(hk_code, {}).get('ev', []) if e['t'] == '业绩']
    existing_yms = set()
    for e in hk_earns:
        m = re.search(r'(\d{4}-\d{2})', e.get('desc', ''))
        if m:
            existing_yms.add(m.group(1))
    # Only supplement if HK is clearly missing periods (e.g. Q1/Q3 or older years)
    for ae in a_earns:
        m = re.search(r'(\d{4}-\d{2})', ae.get('desc', ''))
        ym = m.group(1) if m else None
        if not ym or ym in existing_yms:
            continue
        # Check HK IPO date so we don't add pre-IPO earnings
        hk_ld = (hk_ipo_map.get(hk_code) or ('', None))[0]
        if hk_ld and ae['d'] < hk_ld:
            continue
        # A+H companies publish synchronously (evening before A statutory date = HK 盘前 of A statutory date)
        add_ev(hk_code, ae['d'], '业绩', ae['st'], ae['desc'], {'tm': '盘前'}, mkt='hk')
        existing_yms.add(ym)
        n_ah_earn += 1
print(f'HK A+H quarterly earnings supplemented: {n_ah_earn} records (ah_map={len(ah_hk_to_a)})', flush=True)

# ================= 4. US FULL STRUCTURED REPAIR (EASTMONEY F10 + SEC EDGAR) =================
print('\n=== STEP 4: US full structured fetch (F10 IPO/Div/Split + SEC 8-K/6-K) ===', flush=True)

us_codes = sorted([c for c, m in MARKETS.items() if m == 'us'])
print(f'US stock universe: {len(us_codes)} tickers', flush=True)

# 4A. US F10 Security Info (IPO date, issue price, exchange suffix)
us_sec_rows = em_fetch_batched(
    'us_secinfo_all',
    'RPT_USF10_INFO_SECURITYINFO',
    us_codes,
    '',
    'SECURITY_CODE,SECUCODE,LISTING_DATE,ISSUE_PRICE,SECURITY_NAME_ABBR',
    batch_size=45,
    workers=5
)
n_us_ipo = 0
for r in us_sec_rows:
    code = str(r.get('SECURITY_CODE') or '').strip()
    if MARKETS.get(code) != 'us':
        continue
    sc = str(r.get('SECUCODE') or '')
    if '.' in sc:
        suf = '.' + sc.split('.', 1)[1]
        if suf in ('.N', '.OQ', '.A'):
            US_SUFFIX[code] = suf
    ld = (r.get('LISTING_DATE') or '')[:10]
    px = r.get('ISSUE_PRICE')
    if ld and re.match(r'^\d{4}-\d{2}-\d{2}$', ld):
        if not any(e['t'] == 'IPO' for e in EV.get(code, {}).get('ev', [])):
            desc = '美股新股上市' + (f' · 发行价 {px} 美元' if px else '')
            add_ev(code, ld, 'IPO', 'IPO上市', desc, {'px': px} if px else None, no_cut=True, mkt='us')
            n_us_ipo += 1
print(f'US IPO supplemented: {n_us_ipo} stocks, usSuffix count: {len(US_SUFFIX)}', flush=True)

# 4B. US F10 Dividends (RPT_USF10_INFO_DIVIDEND, >= 2021-01-01)
us_div_rows = em_fetch_batched(
    'us_dividends_2021_2026',
    'RPT_USF10_INFO_DIVIDEND',
    us_codes,
    f'(EX_DIVIDEND_DATE>=\'{CUT5}\')',
    'SECURITY_CODE,NOTICE_DATE,EX_DIVIDEND_DATE,ASSIGN_TYPE,PLAN_EXPLAIN,ASSIGN_PERIOD',
    batch_size=40,
    workers=5
)
n_us_div = 0
for r in us_div_rows:
    code = str(r.get('SECURITY_CODE') or '').strip()
    if MARKETS.get(code) != 'us':
        continue
    ex = (r.get('EX_DIVIDEND_DATE') or '')[:10]
    nd = (r.get('NOTICE_DATE') or '')[:10]
    at = str(r.get('ASSIGN_TYPE') or '')
    plan = str(r.get('PLAN_EXPLAIN') or '').strip()
    per = str(r.get('ASSIGN_PERIOD') or '')
    if not ex or ex < CUT5 or not plan:
        continue
    is_special = ('special' in at.lower()) or ('特别' in plan) or ('特别' in per)
    if is_special:
        add_ev(code, ex, '派发特别股息', '特别股息除息', plan, {'notice': nd, 'tm': '盘前'}, mkt='us')
        if nd and nd >= CUT5 and nd <= ASOF:
            add_ev(code, nd, '宣布特别股息', '特别股息预案', plan, {'ex': ex}, mkt='us')
    else:
        add_ev(code, ex, '派息', '现金分红除息', plan, {'notice': nd, 'tm': '盘前'}, mkt='us')
        if nd and nd >= CUT5 and nd <= ASOF and nd != ex:
            add_ev(code, nd, '派息', '分红预案公告', plan, {'ex': ex}, mkt='us')
    n_us_div += 1
print(f'US dividends supplemented: {n_us_div} records', flush=True)

# 4C. US F10 Splits (RPT_USF10_SH_SPLIT, all history for splitAdjust, >= 2021-01-01 for EV)
us_sp_rows = em_fetch_batched(
    'us_splits_all',
    'RPT_USF10_SH_SPLIT',
    us_codes,
    '',
    'SECURITY_CODE,EX_DIVIDEND_DATE,SPLIT_TYPE,SPLIT_RATIO,EVENT_EXPLAIN,PLAN_PROCESS',
    batch_size=45,
    workers=5
)
n_us_sp = 0
for r in us_sp_rows:
    code = str(r.get('SECURITY_CODE') or '').strip()
    if MARKETS.get(code) != 'us':
        continue
    ex = (r.get('EX_DIVIDEND_DATE') or '')[:10]
    st_raw = str(r.get('SPLIT_TYPE') or '')
    ratio = str(r.get('SPLIT_RATIO') or '').strip()
    expl = str(r.get('EVENT_EXPLAIN') or '').strip()
    proc = str(r.get('PLAN_PROCESS') or '')
    if not ex or not re.match(r'^\d{4}-\d{2}-\d{2}$', ex) or not ratio or ':' not in ratio:
        continue
    if proc and '取消' in proc:
        continue
    try:
        a_s, b_s = ratio.split(':')[:2]
        fac = round(float(b_s) / float(a_s), 6)
    except Exception:
        continue
    if fac <= 0 or abs(fac - 1.0) < 1e-4:
        continue
    st = '拆股' if (fac > 1.0 or '拆' in st_raw) else '合股'
    SPLIT_ADJUST.setdefault(code, {})[ex] = {'f': fac, 'st': st, 'ratio': ratio, 'desc': expl[:80]}
    if ex >= CUT5 and ex <= ASOF:
        add_ev(code, ex, '合股拆股', st, expl or f'{st} {ratio}', {'ratio': ratio, 'tm': '盘前'}, mkt='us')
        n_us_sp += 1
print(f'US splits supplemented: {n_us_sp} records (2021+)', flush=True)

# 4D. Fix ALL existing US SEC earnings where d (filingDate) != et_date (from utc)!
n_sec_date_fixed = 0
for code, v in EV.items():
    if v.get('mkt') != 'us':
        continue
    for e in v['ev']:
        if e['t'] != '业绩':
            continue
        x = e.get('x') or {}
        utc_s = x.get('utc')
        if utc_s and len(utc_s) >= 19:
            try:
                et_d, et_hm, tm, bj = sec_timing(utc_s)
                if e['d'] != et_d:
                    e['d'] = et_d
                    n_sec_date_fixed += 1
                x['et'] = et_hm
                x['tm'] = tm
                x['bj'] = bj
            except Exception:
                pass
print(f'Fixed existing US SEC earnings filingDate != ET_date: {n_sec_date_fixed} records', flush=True)

# 4E. Live SEC EDGAR fetch for US universe (missing earnings, 6-K timing for ADRs, & 8-K 2.03 CB/Bond!)
sec_cache_path = os.path.join(CACHE_DIR, 'sec_edgar_enrich.json')
if os.path.exists(sec_cache_path):
    sec_enrich = json.load(open(sec_cache_path, encoding='utf-8'))
    print(f'[cache] sec_edgar_enrich: {len(sec_enrich)} tickers', flush=True)
else:
    sec_tick = http_json('https://www.sec.gov/files/company_tickers.json', UA_SEC, timeout=25)
    CIK = {}
    for v in sec_tick.values():
        tkr = v['ticker'].upper()
        CIK[tkr] = int(v['cik_str'])
        if '-' in tkr:
            CIK[tkr.replace('-', '.')] = int(v['cik_str'])
    # Manual CIK fallbacks
    for k, v in {'SQ': 1512673, 'XYZ': 1512673, 'BRK.B': 1067983, 'GOOGL': 1652044}.items():
        CIK.setdefault(k, v)
    # Target: all US stocks in UNIV_US + any US stock with < 12 earnings OR 0 CB/Bond
    sec_targets = []
    for c in us_codes:
        evs = (EV.get(c) or {}).get('ev', [])
        n_e = sum(1 for e in evs if e['t'] == '业绩')
        n_fin = sum(1 for e in evs if e['t'] in ('发行CB', '发行公开债'))
        if c in UNIV_US or n_e < 12 or n_fin == 0:
            if c.upper() in CIK or c.upper().replace('.', '-') in CIK:
                sec_targets.append(c)
    print(f'Fetching SEC EDGAR submissions for {len(sec_targets)} US tickers...', flush=True)
    sec_enrich = {}
    t0 = time.time()
    for idx_i, code in enumerate(sec_targets):
        cik = CIK.get(code.upper()) or CIK.get(code.upper().replace('.', '-'))
        if not cik:
            continue
        try:
            sub = http_json(f'https://data.sec.gov/submissions/CIK{cik:010d}.json', UA_SEC, timeout=20, retries=2, sleep_base=0.4)
        except Exception:
            time.sleep(0.2)
            continue
        rec = (sub.get('filings') or {}).get('recent') or {}
        forms = rec.get('form', [])
        items = rec.get('items', [])
        fdates = rec.get('filingDate', [])
        ads = rec.get('acceptanceDateTime', [])
        accs = rec.get('accessionNumber', [])
        descs = rec.get('primaryDocDescription', [])
        e_list = []
        f_list = []
        k6_list = []
        for form, item, fd, ad, acc, dsc in zip(forms, items, fdates, ads, accs, descs):
            if not fd or fd < CUT5 or fd > ASOF or not ad:
                continue
            item_s = str(item or '')
            dsc_s = str(dsc or '')
            try:
                et_d, et_hm, tm, bj = sec_timing(ad)
            except Exception:
                continue
            if form == '8-K' and '2.02' in item_s:
                e_list.append({'d': et_d, 'et': et_hm, 'tm': tm, 'bj': bj, 'utc': ad, 'acc': acc})
            if form == '8-K' and '2.03' in item_s:
                is_cb = bool(re.search(r'convertible', dsc_s, re.I))
                f_list.append({'d': et_d, 'et': et_hm, 'tm': tm, 'bj': bj, 'utc': ad, 'acc': acc,
                               'is_cb': is_cb, 'desc': dsc_s})
            if form == '6-K':
                k6_list.append({'d': et_d, 'et': et_hm, 'tm': tm, 'bj': bj, 'utc': ad, 'acc': acc, 'desc': dsc_s})
        sec_enrich[code] = {'e8k': e_list, 'f203': f_list, 'k6': k6_list}
        if (idx_i + 1) % 50 == 0 or (idx_i + 1) == len(sec_targets):
            print(f'  SEC {idx_i+1}/{len(sec_targets)} ({time.time()-t0:.1f}s)', flush=True)
        time.sleep(0.13)
    with open(sec_cache_path, 'w', encoding='utf-8') as f:
        json.dump(sec_enrich, f, ensure_ascii=False, separators=(',', ':'))

# Apply SEC enrichment:
# 1) Supplement missing US 8-K 2.02 earnings (only if stock has no event within +-15 days)
# 2) Fix 6-K ADR earnings timing (replace fake T16:00 '盘后' with actual SEC 6-K acceptanceDateTime!)
# 3) Supplement 8-K 2.03 debt / convertible bond financing (21-day cluster dedup)
n_sec_e_add = 0
n_sec_6k_fix = 0
n_sec_fin_add = 0
# Known heavy convertible bond issuers (for 8-K 2.03 classification when primaryDocDescription is generic '8-K')
CB_ISSUERS = {'MSTR', 'COIN', 'MARA', 'RIOT', 'SNAP', 'UBER', 'ABNB', 'LYFT', 'RIVN', 'LCID', 'NIO', 'XPEV', 'LI', 'ON', 'SMCI', 'PDD', 'BABA', 'JD', 'TCOM'}

for code, rec in sec_enrich.items():
    if MARKETS.get(code) != 'us':
        continue
    cur_evs = EV.get(code, {}).get('ev', [])
    cur_e = [e for e in cur_evs if e['t'] == '业绩']
    # (1) 8-K 2.02 earnings supplement (35-day cluster)
    e8k = sorted(rec.get('e8k') or [], key=lambda x: x['d'])
    e8k_dedup = []
    for r in e8k:
        if e8k_dedup and (parse_date(r['d']) - parse_date(e8k_dedup[-1]['d'])).days <= 35:
            e8k_dedup[-1] = r
            continue
        e8k_dedup.append(r)
    for r in e8k_dedup:
        d0 = parse_date(r['d'])
        # Check if already present within +-15 days
        matched = None
        for ce in cur_e:
            if abs((parse_date(ce['d']) - d0).days) <= 15:
                matched = ce
                break
        if matched:
            # Ensure exact SEC date + timing if matched lacks utc
            if not (matched.get('x') or {}).get('utc'):
                matched['d'] = r['d']
                matched['x'] = {'tm': r['tm'], 'bj': r['bj'], 'utc': r['utc'], 'et': r['et'], 'acc': r['acc']}
        else:
            mo = int(r['d'][5:7])
            if mo <= 3: sub, ym = '年报业绩', f'{int(r["d"][:4])-1}-12'
            elif mo <= 6: sub, ym = '一季报业绩', f'{r["d"][:4]}-03'
            elif mo <= 9: sub, ym = '中报业绩', f'{r["d"][:4]}-06'
            else: sub, ym = '三季报业绩', f'{r["d"][:4]}-09'
            add_ev(code, r['d'], '业绩', sub, f'{sub} {ym}',
                   {'tm': r['tm'], 'bj': r['bj'], 'utc': r['utc'], 'et': r['et'], 'acc': r['acc']}, mkt='us')
            n_sec_e_add += 1

    # (2) Foreign Private Issuer 6-K timing verification (fixes TCOM/BABA/JD/BIDU/HTHT/WPM/TEAM!)
    k6s = rec.get('k6') or []
    if k6s and cur_e:
        for ce in cur_e:
            x = ce.get('x') or {}
            if x.get('utc'):
                continue
            d_ce = parse_date(ce['d'])
            # Find closest 6-K within [-2, +1] days (Eastmoney NOTICE_DATE can be +1 day late)
            cands = []
            for k in k6s:
                diff = (parse_date(k['d']) - d_ce).days
                if -2 <= diff <= 1:
                    cands.append((abs(diff), k))
            if cands:
                cands.sort(key=lambda z: (z[0], z[1]['utc']))
                best_k = cands[0][1]
                ce['d'] = best_k['d']
                ce['x'] = {'tm': best_k['tm'], 'bj': best_k['bj'], 'utc': best_k['utc'], 'et': best_k['et'], 'acc': best_k['acc']}
                n_sec_6k_fix += 1

    # (3) 8-K 2.03 Debt / Convertible Bond financing (21-day cluster dedup)
    f203 = sorted(rec.get('f203') or [], key=lambda x: x['d'])
    cur_fin = [e for e in cur_evs if e['t'] in ('发行CB', '发行公开债')]
    last_f = None
    for r in f203:
        d0 = parse_date(r['d'])
        if last_f and (d0 - last_f).days <= 21:
            continue
        if any(abs((parse_date(cf['d']) - d0).days) <= 21 for cf in cur_fin):
            last_f = d0
            continue
        is_cb = r.get('is_cb') or (code in CB_ISSUERS)
        big = '发行CB' if is_cb else '发行公开债'
        sub = '可转换债券发行' if is_cb else '债券发行'
        desc = f"SEC 8-K 2.03 · {'可转换债券/债务协议' if is_cb else '发行债券/新增重大债务'}"
        add_ev(code, r['d'], big, sub, desc, {'src': 'sec_8k_203', 'tm': r['tm'], 'bj': r['bj'], 'acc': r['acc']}, mkt='us')
        last_f = d0
        n_sec_fin_add += 1

print(f'SEC enrichment applied: +{n_sec_e_add} 8-K earnings, {n_sec_6k_fix} 6-K timing fixed, +{n_sec_fin_add} 8-K 2.03 debt/CB', flush=True)

# Mirror XYZ events onto SQ alias if SQ has 0 events (so searching SQ still shows Block Inc)
if 'XYZ' in EV and len(EV['XYZ']['ev']) > 0 and ('SQ' not in EV or len(EV['SQ']['ev']) == 0):
    EV['SQ'] = {'n': 'Block Inc (已更名XYZ)', 'mkt': 'us', 'ev': [dict(e) for e in EV['XYZ']['ev']]}
    NAMES['SQ'] = 'Block Inc (已更名XYZ)'

# ================= 5. GLOBAL BENCHMARK DATE HYGIENE & CLEANUP =================
print('\n=== STEP 5: Global benchmark date hygiene & cleanup ===', flush=True)

# 5A. Build exact A-share Cninfo timestamp map from announcement/data/feed.jsonl.gz
#     If Cninfo has a real non-00:00 timestamp on (code, date), classify by 09:30 / 15:00;
#     if Cninfo only has 00:00 (statutory disclosure date), it is 盘前!
a_feed_tm = {}
if os.path.exists(FEED_GZ):
    by_cd = collections.defaultdict(set)
    with gzip.open(FEED_GZ, 'rt', encoding='utf-8') as f:
        for line in f:
            try:
                r = json.loads(line)
            except Exception:
                continue
            if r.get('mk') != 'A':
                continue
            c = r.get('c')
            dtf = str(r.get('dt') or '')
            if not c or len(dtf) < 16 or 'T' not in dtf:
                continue
            d = dtf[:10]
            try:
                mins = int(dtf[11:13]) * 60 + int(dtf[14:16])
                by_cd[(c, d)].add(mins)
            except Exception:
                pass
    for k, mset in by_cd.items():
        nonzero = [m for m in mset if m > 0]
        if not nonzero:
            a_feed_tm[k] = '盘前'  # 00:00 statutory disclosure date -> already public before open!
        else:
            m = max(nonzero)
            a_feed_tm[k] = '盘前' if m < 570 else ('盘中' if m < 900 else '盘后')
print(f'Loaded A-share feed timestamp map: {len(a_feed_tm)} (code,date) pairs', flush=True)

# 5B. Normalize tm across ALL events
MECH_TYPES = {'老股东解禁', 'IPO基石解禁', '入通', '合股拆股', '派发特别股息'}
MECH_SUBS = {'现金分红除息', '现金分红除权', '以股代息', '特别股息除息', '特别分红实施', '送转股', '拆股', '合股'}
INDEX_TYPES = {'指数-宣布纳入', '指数-真实纳入', '指数-宣布剔除', '指数-正式剔除'}

n_tm_fixed = 0
for code, v in EV.items():
    mkt = v.get('mkt') or MARKETS.get(code, '')
    v['mkt'] = mkt
    for e in v['ev']:
        t = e['t']
        st = e.get('st') or ''
        x = dict(e.get('x') or {})
        old_tm = x.get('tm')
        new_tm = old_tm
        if t == 'IPO':
            x.pop('tm', None)
            new_tm = None
        elif t in MECH_TYPES or st in MECH_SUBS or any(k in st for k in ('解禁', '除息', '除权', '入通')):
            new_tm = '盘前'
        elif t in INDEX_TYPES:
            # Official CSI Friday post-close announcements/effective dates have '公告日' in desc -> 盘后;
            # Sina Monday open effective dates do not -> 盘前. Both align to Friday close -> Monday reaction!
            new_tm = '盘后' if '公告日' in str(e.get('desc') or '') else '盘前'
        elif mkt == 'a':
            # A-share statutory Eastmoney NOTICE_DATE for 业绩/派息/业绩预告 is always 盘前
            # (do not let an unrelated same-day afternoon Cninfo filing override it)
            if t in ('业绩', '派息', '宣布特别股息'):
                new_tm = '盘前'
            elif t == '业绩预告/盈喜盈警' and x.get('src') != 'ann':
                new_tm = '盘前'
            else:
                ftm = a_feed_tm.get((code, e['d']))
                if ftm:
                    new_tm = ftm
                elif x.get('src') in ('em_holder', 'em_pred', 'cb_list'):
                    new_tm = '盘前'
                elif old_tm in (None, '盘后') and x.get('src') == 'ann':
                    new_tm = '盘前'
                elif not old_tm:
                    new_tm = '盘前'
        if new_tm:
            x['tm'] = new_tm
        if x:
            e['x'] = x
        elif 'x' in e:
            del e['x']
        if new_tm != old_tm:
            n_tm_fixed += 1
print(f'Normalized benchmark timing (tm) on {n_tm_fixed} events', flush=True)

# 5C. Fix CN_CONCEPT HK dual-listed earnings timezone (convert US UTC -> HKT!)
n_cn_sync = 0
for hk, (adr, nm) in CN_CONCEPT.items():
    if adr not in EV:
        continue
    adr_e = [e for e in EV[adr]['ev'] if e['t'] == '业绩']
    if not adr_e:
        continue
    hk_node = ensure_node(hk, 'hk')
    hk_e = [e for e in hk_node['ev'] if e['t'] == '业绩']
    # Build converted ADR earnings in HKT
    conv = []
    for e in adr_e:
        e2 = {'d': e['d'], 't': '业绩', 'st': e['st'], 'desc': e['desc']}
        x = dict(e.get('x') or {})
        utc_s = x.get('utc')
        if utc_s and len(utc_s) >= 19:
            try:
                dt_u = datetime.datetime.strptime(utc_s[:19], '%Y-%m-%dT%H:%M:%S')
                dt_hk = dt_u + datetime.timedelta(hours=8)
                e2['d'] = dt_hk.strftime('%Y-%m-%d')
                mins = dt_hk.hour * 60 + dt_hk.minute
                x['tm'] = '盘前' if mins < 570 else ('盘中' if mins < 960 else '盘后')
                x['bj'] = dt_hk.strftime('%Y-%m-%d %H:%M:%S')
            except Exception:
                pass
        elif x.get('tm') == '盘前':
            x['tm'] = '盘后'
        if x:
            e2['x'] = x
        conv.append(e2)
    # Only replace HK earnings if HK has fewer earnings or suspicious mismatched report dates (like 09961)
    bad_hk = any(('2025-12' in e.get('desc', '') and e['d'] >= '2026-07-01') for e in hk_e)
    if len(hk_e) < len(conv) - 2 or bad_hk:
        other = [e for e in hk_node['ev'] if e['t'] != '业绩']
        hk_node['ev'] = other + conv
        n_cn_sync += len(conv)
print(f'CN_CONCEPT HK earnings synced with HKT timezone: {n_cn_sync} records', flush=True)

# 5D. Clean recycled HK stock codes (remove pre-IPO non-IPO events for IPO >= 2021-01-01) & deduplicate all
n_preipo_dropped = 0
for code, v in EV.items():
    ipos = [e['d'] for e in v['ev'] if e['t'] == 'IPO']
    ipo_d = max(ipos) if ipos else None
    cleaned = []
    for e in v['ev']:
        if ipo_d and ipo_d >= CUT5 and e['t'] != 'IPO' and e['d'] < ipo_d:
            n_preipo_dropped += 1
            continue
        cleaned.append(e)
    # Deduplicate by (d, t, st) preferring entries with x.utc or x.tm or longer desc
    best = {}
    for e in cleaned:
        k = (e['d'], e['t'], e['st'])
        prev = best.get(k)
        if prev is None:
            best[k] = e
        else:
            p_score = (2 if (prev.get('x') or {}).get('utc') else 0) + (1 if (prev.get('x') or {}).get('tm') else 0)
            c_score = (2 if (e.get('x') or {}).get('utc') else 0) + (1 if (e.get('x') or {}).get('tm') else 0)
            if c_score > p_score or (c_score == p_score and len(e.get('desc', '')) > len(prev.get('desc', ''))):
                best[k] = e
    v['ev'] = sorted(best.values(), key=lambda x: (x['d'], x['t'], x['st']))
print(f'Dropped {n_preipo_dropped} pre-IPO recycled-code events; deduplicated all stocks', flush=True)

# ================= 6. KLINE FETCHER & 5-YEAR STRATIFIED CURVE ENGINE =================
print('\n=== STEP 6: Recompute all 5-year event study curves (stratified sampling + unified benchmark) ===', flush=True)

NEG_PATH = os.path.join(CACHE_DIR, 'kline_neg.json')
NEG = json.load(open(NEG_PATH, encoding='utf-8')) if os.path.exists(NEG_PATH) else {}

def tx_sym(code, mkt, suf=None):
    if mkt == 'a':
        if code[:3] == '920' or code[0] in '48':
            return 'bj' + code
        return ('sh' if code[0] in '69' else 'sz') + code
    if mkt == 'hk':
        return 'hk' + code.zfill(5)
    s = suf if suf is not None else (US_SUFFIX.get(code) or '')
    return 'us' + code + s

def fetch_sina_a(code):
    sym = tx_sym(code, 'a')
    url = (f'https://money.finance.sina.com.cn/quotes_service/api/json_v2.php/'
           f'CN_MarketData.getKLineData?symbol={sym}&scale=240&ma=no&datalen=1600&fq=qfq')
    for k in range(3):
        try:
            d = http_json(url, UA_SINA, timeout=12, retries=1)
            if isinstance(d, list) and d:
                return [[x['day'], float(x['close']), float(x.get('volume') or 0)]
                        for x in d if re.match(r'^\d{4}-\d{2}-\d{2}$', str(x.get('day', ''))) and float(x['close']) > 0]
        except Exception:
            time.sleep(0.4 * (k + 1))
    return []

def fetch_tx_seg(sym, path, b, e):
    for host in ('https://ifzq.gtimg.cn', 'https://proxy.finance.qq.com/ifzqgtimg'):
        url = f'{host}/appstock/app/{path}/get?param={sym},day,{b},{e},700,qfq'
        try:
            req = urllib.request.Request(url, headers=UA_TX)
            with urllib.request.urlopen(req, timeout=10) as r:
                txt = r.read().decode('utf-8', 'ignore')
            if '<' in txt[:20]:
                return 'WAF', []
            d = json.loads(txt)
            if d.get('code') != 0:
                continue
            o = (d.get('data') or {}).get(sym) or {}
            arr = o.get('qfqday') or o.get('day') or []
            rows = []
            for x in arr:
                if len(x) >= 6 and re.match(r'^\d{4}-\d{2}-\d{2}$', str(x[0])):
                    try:
                        c = float(x[2])
                        if c > 0:
                            rows.append([x[0], c, float(x[5])])
                    except Exception:
                        pass
            return 'ok', rows
        except Exception:
            continue
    return 'fail', []

def fetch_tx_full(sym, mkt):
    path = 'hkfqkline' if mkt == 'hk' else ('usfqkline' if mkt == 'us' else 'fqkline')
    segs = [('2020-06-01', '2022-06-30'), ('2022-07-01', '2024-06-30'), ('2024-07-01', ASOF)]
    merged = {}
    for b, e in segs:
        st, rows = fetch_tx_seg(sym, path, b, e)
        if st == 'WAF':
            return []
        for r in rows:
            merged[r[0]] = r
        time.sleep(0.08)
    return [merged[k] for k in sorted(merged)]

def fetch_sina_us(code):
    url = (f'https://stock.finance.sina.com.cn/usstock/api/jsonp_v2.php/var%20_k=/'
           f'US_MinKService.getDailyK?symbol={code}&___qn=3')
    try:
        req = urllib.request.Request(url, headers=UA_SINA)
        with urllib.request.urlopen(req, timeout=15) as r:
            txt = r.read().decode('utf-8', 'ignore')
        m = re.search(r'\((\[.*\])\)', txt, re.S)
        if not m:
            return []
        arr = json.loads(m.group(1))
        out = []
        for x in arr:
            d0 = x.get('d')
            if d0 and d0 >= '2020-01-01':
                try:
                    c0 = float(x.get('c'))
                    if c0 > 0:
                        out.append([d0, c0, float(x.get('v') or 0)])
                except Exception:
                    pass
        return out
    except Exception:
        return []

KLINE_MEM = {}
def fetch_kline(code, mkt):
    key = f'{mkt}:{code}'
    if key in KLINE_MEM:
        return KLINE_MEM[key]
    cf = os.path.join(KLINE_DIR, f'{mkt}_{code}.json')
    if os.path.exists(cf):
        try:
            r = json.load(open(cf, encoding='utf-8'))
            KLINE_MEM[key] = r
            return r
        except Exception:
            pass
    if NEG.get(key):
        KLINE_MEM[key] = []
        return []
    rows = []
    if mkt == 'a':
        rows = fetch_sina_a(code)
    elif mkt == 'hk':
        rows = fetch_tx_full(tx_sym(code, 'hk'), 'hk')
    else:
        sufs = [US_SUFFIX[code]] if US_SUFFIX.get(code) else ['.OQ', '.N', '.A']
        best = []
        for s in sufs:
            r = fetch_tx_full('us' + code + s, 'us')
            if len(r) > len(best):
                best = r
                if not US_SUFFIX.get(code):
                    US_SUFFIX[code] = s
            if len(best) >= 200:
                break
        rows = best
        if len(rows) < 10:
            rows = fetch_sina_us(code)
    if rows:
        with open(cf, 'w', encoding='utf-8') as f:
            json.dump(rows, f, separators=(',', ':'))
    else:
        NEG[key] = True
    KLINE_MEM[key] = rows
    return rows

# Build SPLIT_DATES from EV & SPLIT_ADJUST
SPLIT_DATES = {}
for c, mp in SPLIT_ADJUST.items():
    mk = MARKETS.get(c, '')
    for d, rec in mp.items():
        if rec and rec.get('f'):
            SPLIT_DATES.setdefault((c, mk), {})[d] = float(rec['f'])

def repair_split_gaps(dates, closes, days):
    n = 0
    for j in range(len(dates) - 1, 0, -1):
        d = dates[j]
        if d not in days:
            continue
        p0, p1 = closes[j - 1], closes[j]
        if p0 <= 0 or p1 <= 0:
            continue
        obs = p1 / p0
        if 0.88 <= obs <= 1.12:
            continue
        f = days[d]
        if f and f > 0:
            inv = 1.0 / f
            if abs(obs - inv) / inv > 0.20:
                continue
            scale = inv
        else:
            continue
        for k in range(j):
            closes[k] *= scale
        n += 1
    return n

def parse_div_amt(desc, mkt):
    s = str(desc or '')
    if mkt == 'a':
        s2 = re.sub(r'(\d)\s*(?:[送转]\s*[\d.]+\s*股?)+', r'\1', s)
        m = re.search(r'10\s*派\s*([\d.]+)', s2)
        return float(m.group(1)) / 10 if m else 0.0
    if mkt == 'hk':
        m = re.search(r'相当于港币\s*([\d.]+)', s)
        if m: return float(m.group(1))
        m = re.search(r'每股派(?:港币|现)\s*([\d.]+)\s*(?:元|HKD|港元)', s)
        if m: return float(m.group(1))
        return 0.0
    m = re.search(r'每\s*(\d+)\s*(?:份|股)\s*(?:ADR)?\s*派\s*([\d.]+)\s*美元', s)
    return (float(m.group(2)) / float(m.group(1))) if (m and float(m.group(1)) > 0) else 0.0

def div_total_for(code, mkt, dt):
    try:
        tgt = parse_date(dt)
    except Exception:
        return 0.0
    tot = 0.0
    for e in EV.get(code, {}).get('ev', []):
        if e['t'] not in ('派息', '派发特别股息'):
            continue
        st = str(e.get('st') or '')
        if '除息' not in st and '除权' not in st:
            continue
        try:
            d0 = parse_date(e['d'])
        except Exception:
            continue
        if abs((d0 - tgt).days) <= 3:
            tot += parse_div_amt(e.get('desc'), mkt)
    return tot

def repair_div_gaps(code, mkt, dates, closes, dt, is_ex=True):
    tot = div_total_for(code, mkt, dt)
    try:
        tgt = parse_date(dt)
    except Exception:
        return 0
    cand = [j for j in range(1, len(dates)) if abs((parse_date(dates[j]) - tgt).days) <= 3]
    if tot > 0:
        for j in cand:
            p0, p1 = closes[j - 1], closes[j]
            if p0 <= 0 or p1 <= 0 or tot / p0 < 0.025:
                continue
            drop = p0 - p1
            if drop > 0 and abs(drop - tot) <= max(0.35 * tot, 0.01 * p0):
                scale = (p0 - tot) / p0
                if scale <= 0.05:
                    continue
                for k in range(j):
                    closes[k] *= scale
                return 1
    elif is_ex:
        for j in cand:
            p0, p1 = closes[j - 1], closes[j]
            if p0 > 0 and p1 > 0 and p1 / p0 <= 0.60:
                r = p1 / p0
                for k in range(j):
                    closes[k] *= r
                return 1
    return 0

def max_abs_step(cur_curve):
    mx = 0.0
    for i in range(1, len(cur_curve)):
        if cur_curve[i] is not None and cur_curve[i - 1] is not None:
            d = abs(cur_curve[i] - cur_curve[i - 1])
            if d > mx:
                mx = d
    return mx

PRE, POST = 30, 60
MAX_SAMPLE = 30
ALL_SAMPLE = 60
CANDIDATE_CAP = 180

def stratified_order(pool, cap=CANDIDATE_CAP):
    if not pool:
        return []
    arr = sorted(pool, key=lambda p: (p[2], p[0]))
    if len(arr) > cap:
        step = len(arr) / float(cap)
        arr = [arr[int(i * step)] for i in range(cap)]
    n = len(arr)
    phi = 0.6180339887498949
    seen = set()
    out = []
    x = 0.5
    for _ in range(n * 3):
        idx = int(x * n) % n
        if idx not in seen:
            seen.add(idx)
            out.append(arr[idx])
            if len(out) == n:
                break
        x = (x + phi) % 1.0
    if len(out) < n:
        for i in range(n):
            if i not in seen:
                out.append(arr[i])
    return out

def compute_one(item, fix_split=True, drop_extreme=False, div_fix=False,
                ipo_first=False, max_step=60.0, ipo_px_base=False):
    code, mkt, dt, desc, st, px, tm = item
    rows = fetch_kline(code, mkt)
    if not rows:
        return None
    dates = [r[0] for r in rows]
    closes = [r[1] for r in rows]
    if fix_split and SPLIT_DATES.get((code, mkt)):
        repair_split_gaps(dates, closes, SPLIT_DATES[(code, mkt)])
    if dt < dates[0]:
        return None
    if dt in dates:
        ei = dates.index(dt)
        is_td = True
    else:
        ei = -1
        for i, dd in enumerate(dates):
            if dd > dt:
                ei = i
                break
        if ei < 0:
            return None
        if (parse_date(dates[ei]) - parse_date(dt)).days > 20:
            return None
        is_td = False
    if ipo_first and ei > 3:
        return None
    if div_fix:
        repair_div_gaps(code, mkt, dates, closes, dt, is_ex=('除息' in st or '除权' in st))
    if ipo_first:
        tcls = '上市首日'
        ri = ei
        base = float(px) if (ipo_px_base and px and px > 0) else closes[ei]
    else:
        if not is_td:
            tcls = '非交易日'
        elif tm in ('盘前', '盘中', '盘后'):
            tcls = tm
        else:
            tcls = '未知'
        if tcls in ('盘前', '盘中', '非交易日'):
            ri = ei
            base = closes[ri - 1] if ri >= 1 else None
            if base is None:
                base = closes[ri]
                tcls = '未知'
        else:
            ri = ei + 1
            if ri >= len(rows):
                return None
            base = closes[ri - 1]
    if not base or base <= 0:
        return None
    cur_curve = []
    for i in range(ri - PRE, ri + POST + 1):
        if 0 <= i < len(rows):
            cur_curve.append(round((closes[i] / base - 1.0) * 100.0, 2))
        else:
            cur_curve.append(None)
    if sum(1 for x in cur_curve[PRE:] if x is not None) < 20:
        return None
    vals_all = [x for x in cur_curve if x is not None]
    if vals_all and max(abs(min(vals_all)), abs(max(vals_all))) > 1000:
        return None
    if drop_extreme:
        hv = [x for x in cur_curve[:PRE + 1] if x is not None]
        tv = [x for x in cur_curve[PRE:] if x is not None]
        if hv and tv and (max(abs(min(hv)), abs(max(hv))) > 200 or max(abs(min(tv)), abs(max(tv))) > 300):
            return None
    if max_step is not None and max_abs_step(cur_curve) > max_step:
        return None
    if ipo_first:
        for k in range(PRE):
            cur_curve[k] = None
    mc = UNIV_MC.get(code)
    if not mc and SHARES.get(code):
        try:
            mc = round(SHARES[code] * closes[-1] / 10000.0, 2)
        except Exception:
            mc = None
    since = round((closes[-1] / base - 1.0) * 100.0, 2) if closes and closes[-1] > 0 else None
    return cur_curve, base, mc, since, tcls

def prefetch_klines(samples):
    todo = []
    seen = set()
    for it in samples:
        k = (it[0], it[1])
        if k in seen:
            continue
        seen.add(k)
        if f'{it[1]}:{it[0]}' not in KLINE_MEM and not os.path.exists(os.path.join(KLINE_DIR, f'{it[1]}_{it[0]}.json')):
            todo.append(k)
    if not todo:
        return
    # Gentle concurrency: 8 for A-share Sina, 4 for HK/US Tencent
    todo_a = [x for x in todo if x[1] == 'a']
    todo_hu = [x for x in todo if x[1] != 'a']
    if todo_a:
        with ThreadPoolExecutor(max_workers=8) as ex:
            list(ex.map(lambda x: fetch_kline(x[0], x[1]), todo_a))
    if todo_hu:
        with ThreadPoolExecutor(max_workers=4) as ex:
            list(ex.map(lambda x: fetch_kline(x[0], x[1]), todo_hu))

def compute_curve(events_sample, fix_split=True, drop_extreme=False, div_fix=False,
                  ipo_first=False, max_step=60.0, ipo_px_base=False, limit=None):
    curves = []
    sample_rows = []
    sample_curves = []
    SAMP = (30, 35, 40, 50, 60, 75, 90)
    for ci in range(0, len(events_sample), 35):
        chunk = events_sample[ci:ci + 35]
        prefetch_klines(chunk)
        for item in chunk:
            r = compute_one(item, fix_split=fix_split, drop_extreme=drop_extreme, div_fix=div_fix,
                            ipo_first=ipo_first, max_step=max_step, ipo_px_base=ipo_px_base)
            if r is None:
                continue
            cur_curve, base, mc, since, tcls = r
            code, mkt, dt, desc, st, px, tm = item
            curves.append(cur_curve)
            sample_rows.append([
                code, mkt, dt, st, desc, round(base, 4),
                *[cur_curve[k] if 0 <= k < len(cur_curve) else None for k in SAMP],
                mc, since, tcls
            ])
            sample_curves.append([mc, cur_curve])
            if limit and len(curves) >= limit:
                break
        if limit and len(curves) >= limit:
            break
    if not curves:
        return None, 0, [], []
    # Sort sample_rows & sample_curves together by event date descending for clean UI display
    paired = sorted(zip(sample_rows, sample_curves), key=lambda z: z[0][2], reverse=True)
    sample_rows = [z[0] for z in paired]
    sample_curves = [z[1] for z in paired]
    avg = []
    for i in range(PRE + POST + 1):
        vals = [c[i] for c in curves if c[i] is not None]
        avg.append(round(sum(vals) / len(vals), 2) if vals else None)
    return avg, len(curves), sample_rows, sample_curves

TYPE_SUBS = {
    'IPO': ['IPO上市', 'AH上市', '美股双重上市'],
    '入通': ['IPO新股入通', '老股-市值上涨纳入', 'AH上市入通', '美股双重上市入通', '纳入港股通', '剔除港股通', '市值下跌剔除'],
    '老股东解禁': ['首发前股东/控股股东解禁', '定增机构配售解禁', '股权激励限售解禁', '追加承诺股东解禁', '多类限售股东解禁', '其他限售股东解禁'],
    'IPO基石解禁': ['基石投资者配售解禁', 'IPO180天锁定期届满'],
    '配售股票': ['配售公告', '先旧后新配售', '宣布供股', '正式供股', '增发/配股落地', '增发/配股', '增发注册'],
    '大股东增持': ['增持'],
    '大股东减持': ['减持'],
    '被其他公司要约收购': ['强制性全面要约', '自愿/部分要约', '私有化/协议安排', '要约致控制权变更', '要约收购其他'],
    '业绩预告/盈喜盈警': ['正面预增', '负面预警', '业绩预告'],
    '控制权变更': ['筹划/拟变更', '变更进展', '变更完成', '控制权变更其他'],
    '指数-宣布纳入': ['沪深300', '中证500', '中证1000', '上证50', '上证180', '上证380', '科创50', '中证A50', '中证A100', '中证A500', '中证香港100'],
    '指数-真实纳入': ['沪深300', '中证500', '中证1000', '上证50', '上证180', '科创50', '中证A50', '中证A500'],
    '指数-宣布剔除': ['沪深300', '中证500', '中证1000', '上证50', '上证180', '上证380', '科创50', '中证A50', '中证A500'],
    '指数-正式剔除': ['沪深300', '中证500', '中证1000', '上证50', '上证180', '上证380', '科创50', '中证A50', '中证A500'],
    '定增/引入战投': ['定增预案/引入战投', '定增发行完成', '定增发行对象'],
    '宣布回购计划': ['回购方案'],
    '发行CB': ['可转债发行', '可转债募集说明书', '可转债发行完成', '可转换债券发行'],
    '发行公开债': ['债券发行', '债券发行完成', '债券定价'],
    '合股拆股': ['拆股', '合股', '送转股'],
    '宣布特别股息': ['特别股息预案', '特别股息公告', '特别分红预案'],
    '派发特别股息': ['特别股息除息', '特别分红实施'],
    '派息': ['现金分红除息', '现金分红除权', '以股代息', '分红预案公告'],
    '业绩': ['年报业绩', '中报业绩', '一季报业绩', '三季报业绩', '业绩公告'],
}
CUT_END = (TODAY - datetime.timedelta(days=100)).strftime('%Y-%m-%d')

def collect_samples(big, sub, mkt=None):
    pool = []
    seen = set()
    for code, v in EV.items():
        if mkt and v.get('mkt') != mkt:
            continue
        for e in v['ev']:
            if e['t'] == big and e.get('st') == sub:
                k = (code, v['mkt'], e['d'])
                if k in seen:
                    continue
                seen.add(k)
                x = e.get('x') or {}
                px = x.get('px')
                try:
                    px = float(px) if px else None
                except Exception:
                    px = None
                tm = x.get('tm')
                if tm not in ('盘前', '盘中', '盘后'):
                    tm = None
                pool.append((code, v['mkt'], e['d'], e.get('desc', ''), e.get('st', ''), px, tm))
    ok = [p for p in pool if p[2] <= CUT_END]
    if len(ok) >= 3:
        pool = ok
    r5 = [p for p in pool if p[2] >= CUT5]
    if len(r5) >= 3:
        pool = r5
    return stratified_order(pool, CANDIDATE_CAP)

def build_curves(big, subs, mkt=None):
    res = {'subs': {}, 'all': None}
    all_samples = []
    drop_ex = (big == '合股拆股')
    div_fix = big in ('派息', '派发特别股息', '宣布特别股息')
    ipo_first = (big == 'IPO')
    ipo_px_base = (big == 'IPO')
    for sub in subs:
        samples = collect_samples(big, sub, mkt)
        if not samples:
            continue
        curve, n, srows, sc = compute_curve(
            samples, fix_split=True, drop_extreme=drop_ex, div_fix=div_fix,
            ipo_first=ipo_first, max_step=60.0, ipo_px_base=ipo_px_base, limit=MAX_SAMPLE
        )
        if curve and n >= 3:
            res['subs'][sub] = {'n': n, 'curve': curve, 'samples': srows, 'sc': sc}
            all_samples.extend(samples)
    if all_samples:
        seen = set()
        uniq = []
        for s in all_samples:
            k = (s[0], s[1], s[2])
            if k not in seen:
                seen.add(k)
                uniq.append(s)
        # When mkt is None (ALL), balance candidates across available markets before interleaving
        if mkt is None:
            by_m = collections.defaultdict(list)
            for s in uniq:
                by_m[s[1]].append(s)
            active_mkts = [m for m in ('a', 'hk', 'us') if by_m[m]]
            if len(active_mkts) > 1:
                per_m = max(30, CANDIDATE_CAP // len(active_mkts))
                lists = [stratified_order(by_m[m], per_m) for m in active_mkts]
                balanced = []
                for idx_i in range(max(len(l) for l in lists)):
                    for l in lists:
                        if idx_i < len(l):
                            balanced.append(l[idx_i])
                all_ord = balanced[:CANDIDATE_CAP]
            else:
                all_ord = stratified_order(uniq, CANDIDATE_CAP)
        else:
            all_ord = stratified_order(uniq, CANDIDATE_CAP)
        curve, n, srows, sc = compute_curve(
            all_ord, fix_split=True, drop_extreme=drop_ex, div_fix=div_fix,
            ipo_first=ipo_first, max_step=60.0, ipo_px_base=ipo_px_base, limit=ALL_SAMPLE
        )
        if curve and n >= 3:
            res['all'] = {'n': n, 'curve': curve, 'samples': srows, 'sc': sc}
    return res

MKTS = ('a', 'hk', 'us')
CURVES = {}
CURVES_BY_MKT = {m: {} for m in MKTS}
EVENT_COUNTS = {}

# Rebuild eventCounts properly as {all, a, hk, us} for ALL types (including researchExclude types)
for t in D.get('types', []):
    cnt = {'all': 0, 'a': 0, 'hk': 0, 'us': 0}
    for code, v in EV.items():
        mk = v.get('mkt')
        for e in v['ev']:
            if e['t'] == t:
                cnt['all'] += 1
                if mk in cnt:
                    cnt[mk] += 1
    EVENT_COUNTS[t] = cnt

t_curve0 = time.time()
for big, subs in TYPE_SUBS.items():
    t1 = time.time()
    CURVES[big] = build_curves(big, subs, None)
    for m in MKTS:
        CURVES_BY_MKT[m][big] = build_curves(big, subs, m)
    a_node = CURVES[big]['all']
    dts = [r[2] for r in (a_node.get('samples') or [])] if a_node else []
    dr = f'{min(dts)}..{max(dts)}' if dts else '-'
    v30 = a_node['curve'][30] if a_node else None
    v90 = a_node['curve'][90] if a_node else None
    print(f'  曲线 {big:12s}: all n={a_node["n"] if a_node else 0:2d} ({dr}) t0={v30} t+60={v90} | cnt={EVENT_COUNTS.get(big)} ({time.time()-t1:.1f}s)', flush=True)

with open(NEG_PATH, 'w', encoding='utf-8') as f:
    json.dump(NEG, f)

# ================= 7. SAVE DATA.JS =================
print(f'\n=== STEP 7: Write updated events/data.js (curves took {time.time()-t_curve0:.1f}s) ===', flush=True)
D['asof'] = ASOF
D['names'] = NAMES
D['markets'] = MARKETS
D['usSuffix'] = US_SUFFIX
D['events'] = EV
D['splitAdjust'] = SPLIT_ADJUST
D['curves'] = CURVES
D['curvesByMkt'] = CURVES_BY_MKT
D['eventCounts'] = EVENT_COUNTS

# Keep analysis texts accurate regarding benchmark date & A-share/US/HK timing
if 'analysis' in D:
    D['analysis']['业绩'] = (
        '财报公布是股价重要催化：超预期（营收/净利/指引）通常上涨，不及预期下跌。年报（12月）、中报（6月）、季报（3/9月）重要性依次递减。'
        '本页严格统一事件基准日口径：A股法定公告日（前一日盘后披露、当日开盘前已公开）以公告前一日收盘为基准、公告当日为反应首日；'
        '港股依据港交所披露易精确时刻区分盘前/盘中/盘后；美股逐期从 SEC EDGAR 8-K 2.02 / 6-K 核实美东实际发布日与时刻并换算北京时间；'
        '周末/节假日公告统一顺延至下一交易日反应（绝不回退至周五）。'
    )

out_str = 'window.EVENT_DATA = ' + json.dumps(D, ensure_ascii=False, separators=(',', ':')) + ';\n'
with open(DATA_JS, 'w', encoding='utf-8') as f:
    f.write(out_str)
tot_evs = sum(len(v['ev']) for v in EV.values())
print(f'SUCCESS: Wrote {DATA_JS} ({os.path.getsize(DATA_JS):,} bytes), {len(EV)} stocks, {tot_evs:,} events, asof={ASOF}', flush=True)
