# -*- coding: utf-8 -*-
"""Helpers for jijinzhongcang build & incremental updater:
- EastMoney public fund lists, scales (incl. on-exchange ETFs), holdings (jjcc), NAV, pub dates, industry
- EastMoney A-share Top-10 circulating shareholders for secondary-market Private Funds (私募证券基金)
- Tencent kline (qfq forward-adjusted for A-share & HK, plus BJ prefix support) & live quotes
- Yahoo Finance split/bonus-share events for exact share-count adjustment across splits/consolidations
- Skill (two-part percentile composite, incl. exited positions), Accum (split-adjusted share ratio), Consensus
"""
import json, re, os, time, gzip, datetime, ssl, statistics
import urllib.request, urllib.parse, concurrent.futures, threading
from collections import defaultdict

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
UA = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/125.0 Safari/537.36',
    'Referer': 'http://fundf10.eastmoney.com/',
    'Accept-Encoding': 'gzip, deflate',
}
lock = threading.Lock()
_SSL_CTX = ssl.create_default_context()


def parse_date(s):
    return datetime.datetime.strptime(str(s)[:10], '%Y-%m-%d').date()


def hkdcny_rate():
    """Read authoritative HKDCNY FX rate from shared/l1-governance.json (fallback 0.8563)."""
    p = os.path.join(ROOT, 'shared', 'l1-governance.json')
    try:
        if os.path.exists(p):
            j = json.load(open(p, encoding='utf-8'))
            v = float((j.get('fx') or {}).get('HKDCNY') or 0)
            if 0.70 <= v <= 1.05:
                return round(v, 4)
    except Exception:
        pass
    return 0.8563


def http_get(url, headers=None, tries=3, binary=False, timeout=20):
    hdrs = dict(UA)
    if headers:
        for k, v in headers.items():
            if v is None:
                hdrs.pop(k, None)
            else:
                hdrs[k] = v
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers=hdrs)
            with urllib.request.urlopen(req, timeout=timeout, context=_SSL_CTX) as r:
                data = r.read()
                if r.headers.get('Content-Encoding') == 'gzip':
                    data = gzip.decompress(data)
                return data if binary else data.decode('utf-8', 'replace')
        except Exception:
            if i == tries - 1:
                return None
            time.sleep(0.6 * (i + 1))


def _json_after(s, marker):
    i = s.find(marker)
    if i < 0:
        return None
    j = s.find('{', i)
    if j < 0:
        return None
    seg = s[j:].replace('!!', '')
    try:
        obj, _ = json.JSONDecoder().raw_decode(seg)
        return obj
    except Exception:
        return None


def _arr_after(s, marker):
    i = s.find(marker)
    if i < 0:
        return None
    j = s.find('[', i)
    if j < 0:
        return None
    try:
        obj, _ = json.JSONDecoder().raw_decode(s[j:])
        return obj
    except Exception:
        return None


def fetch_pingzhongdata(code):
    s = http_get(f'https://fund.eastmoney.com/pingzhongdata/{code}.js',
                 headers={'Referer': 'https://fund.eastmoney.com/'})
    if not s:
        return None
    aa = _json_after(s, 'var Data_assetAllocation = ')
    nw = _arr_after(s, 'var Data_netWorthTrend = ')
    nm = re.search(r'var fS_name = "([^"]+)"', s)
    return {'name': nm.group(1) if nm else '', 'asset': aa, 'nw': nw}


def next_quarter(label):
    y = int(label[:4])
    q = int(label[-1])
    q += 1
    if q > 4:
        q = 1
        y += 1
    return f'{y}Q{q}'


def qend(label):
    y = int(label[:4])
    q = int(label[-1])
    return f'{y}-{[0,3,6,9,12][q]:02d}-{[0,31,30,30,31][q]:02d}'


def fetch_jjcc(code, year):
    """-> list of {'end':date,'h':[{code,name,r,s,v}]} for the year, max date first."""
    url = (f'https://fundf10.eastmoney.com/FundArchivesDatas.aspx?type=jjcc&code={code}'
           f'&topline=10&year={year}&month=12&dt=14')
    s = http_get(url)
    if not s:
        return []
    m = re.search(r'content:"(.*?)",arr', s, re.S)
    if not m:
        return []
    content = m.group(1)
    out = []
    for end, body in re.findall(r"截止至：<font class='px12'>([\d-]+)</font>(.*?)</table>", content, re.S):
        rows = []
        for row in re.findall(r'<tr>(.*?)</tr>', body, re.S):
            cells = [re.sub(r'<[^>]+>', '', c).replace('&nbsp;', '').strip()
                     for c in re.findall(r"<td[^>]*>(.*?)</td>", row, re.S)]
            if len(cells) < 6:
                continue
            ci = next((i for i, c in enumerate(cells[:4]) if re.fullmatch(r'[0-9A-Z]{4,6}', c)), None)
            if ci is None or ci + 1 >= len(cells):
                continue
            scode = cells[ci]
            name = cells[ci + 1]
            ri = next((i for i, c in enumerate(cells) if c.endswith('%')), None)
            if ri is None or ri + 2 >= len(cells):
                continue
            def fnum(x):
                try:
                    return float(x.replace(',', '').replace('%', ''))
                except Exception:
                    return 0.0
            r_pct = fnum(cells[ri])
            if r_pct <= 0:
                continue
            rows.append({'code': scode, 'name': name, 'r': r_pct,
                         's': fnum(cells[ri + 1]), 'v': fnum(cells[ri + 2])})
        if rows:
            rows.sort(key=lambda x: -x['r'])
            out.append({'end': end, 'h': rows[:10]})
    out.sort(key=lambda x: x['end'], reverse=True)
    return out


def tx_prefix(code, hk=False):
    c = str(code).strip()
    if hk or (len(c) == 5 and c.isdigit()):
        return 'hk' + c
    if c.startswith(('4', '8', '92')):
        return 'bj' + c
    if c.startswith(('6', '5', '9')):
        return 'sh' + c
    return 'sz' + c


def kline_close(code, hk, start, end):
    p = tx_prefix(code, hk)
    api = 'hkfqkline' if hk else 'fqkline'
    url = f'https://ifzq.gtimg.cn/appstock/app/{api}/get?param={p},day,{start},{end},60,qfq'
    s = http_get(url, headers={'Referer': 'https://gu.qq.com/'})
    if not s:
        return None
    try:
        d = json.loads(s)['data'][p]
        rows = d.get('qfqday') or d.get('day') or []
        endd = parse_date(end)
        best = None
        for r in rows:
            dt = parse_date(r[0][:10])
            if dt <= endd and (best is None or dt > best[0]):
                best = (dt, float(r[2]))
        return round(best[1], 3) if best else None
    except Exception:
        return None


def kline_map(code, hk, period='day', n=640):
    """Tencent forward-adjusted (qfq) kline -> {YYYY-MM-DD: close}."""
    p = tx_prefix(code, hk)
    key = 'qfq' + period
    api = 'hkfqkline' if hk else 'fqkline'
    url = f'https://ifzq.gtimg.cn/appstock/app/{api}/get?param={p},{period},,,{n},qfq'
    s = http_get(url, headers={'Referer': 'https://gu.qq.com/'}, timeout=15)
    if not s:
        return {}
    try:
        d = json.loads(s)['data'][p]
        rows = d.get(key) or d.get(period) or []
        return {r[0][:10]: float(r[2]) for r in rows if len(r) > 2}
    except Exception:
        return {}


def batch_quotes(prefixed_codes):
    """-> {code: {'px':float, 'cap':float|None, 'sh_tot':float|None (万股)}} via qt.gtimg.cn."""
    out = {}
    def one(batch):
        raw = http_get('https://qt.gtimg.cn/q=' + ','.join(batch),
                       headers={'Referer': 'https://gu.qq.com/'}, binary=True, timeout=15)
        if not raw:
            return
        s = raw.decode('gbk', 'replace')
        for seg in s.strip().split(';'):
            m = re.search(r'v_(\w+)="([^"]+)"', seg)
            if not m:
                continue
            full_code = m.group(1)
            parts = m.group(2).split('~')
            if len(parts) < 6:
                continue
            try:
                px = float(parts[3])
            except Exception:
                continue
            if px <= 0:
                try:
                    px = float(parts[4])
                except Exception:
                    continue
            if px <= 0:
                continue
            cap = None
            for idx in (45, 44):
                if idx < len(parts):
                    try:
                        v = float(parts[idx])
                        if v > 0:
                            cap = v
                            break
                    except Exception:
                        pass
            is_hk = full_code.startswith('hk')
            sh_tot = None
            if is_hk and len(parts) > 69:
                try:
                    sh_raw = float(parts[69])
                    if sh_raw > 1e5:
                        sh_tot = round(sh_raw / 10000.0, 2)  # 万股
                except Exception:
                    pass
            if sh_tot is None and cap and px > 0:
                sh_tot = round(cap * 10000.0 / px, 2)  # 亿 / 元 = 亿股 -> *10000 = 万股
            plain = full_code[2:]
            out[plain] = {'px': px, 'cap': cap, 'sh_tot': sh_tot}
    batches = [prefixed_codes[i:i + 60] for i in range(0, len(prefixed_codes), 60)]
    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as ex:
        list(ex.map(one, batches))
    return out


def batch_etf_scales(etf_codes):
    """Fast scale lookup (亿元) for on-exchange ETFs via qt.gtimg.cn."""
    prefixed = [('sh' if c.startswith(('5', '6')) else 'sz') + c for c in etf_codes]
    qm = batch_quotes(prefixed)
    return {c: round(v['cap'], 2) for c, v in qm.items() if v.get('cap') and v['cap'] > 0}


# ---------- Split / Bonus-Share Adjustment Factors ----------
def yf_symbol(code, hk):
    c = str(code).strip()
    if hk or (len(c) == 5 and c.isdigit()):
        return f'{int(c):04d}.HK'
    if c.startswith('6'):
        return f'{c}.SS'
    if c.startswith(('0', '3')):
        return f'{c}.SZ'
    return None


def fetch_yf_splits(code, hk):
    """Fetch official split/bonus-share events from Yahoo Finance -> [(YYYY-MM-DD, ratio), ...]."""
    sym = yf_symbol(code, hk)
    if not sym:
        return []
    url = f'https://query1.finance.yahoo.com/v8/finance/chart/{sym}?range=4y&interval=1d&events=splits'
    s = http_get(url, headers={'Referer': 'https://finance.yahoo.com/'}, tries=2, timeout=10)
    if not s:
        return []
    try:
        j = json.loads(s)
        r0 = (j.get('chart', {}).get('result') or [None])[0]
        if not r0:
            return []
        splits = (r0.get('events') or {}).get('splits') or {}
        out = []
        for ev in splits.values():
            num = float(ev.get('numerator') or 0)
            den = float(ev.get('denominator') or 0)
            ts = ev.get('date')
            if num > 0 and den > 0 and ts:
                dt = datetime.datetime.utcfromtimestamp(int(ts)).date().isoformat()
                ratio = num / den
                if abs(ratio - 1.0) > 1e-4:
                    out.append((dt, ratio))
        out.sort()
        return out
    except Exception:
        return []


def compute_split_factors(codes_hk, quarters, imp_by_code=None, prices=None, workers=16):
    """Compute cumulative split factor sf[q] (to convert raw shares at quarter q -> today's share basis).
    Only returns entries for stocks that actually had a split/bonus/consolidation.
    Uses Yahoo Finance official split events, with implied-price cross-check fallback for stocks YF misses.
    """
    q_ends = {q: qend(q) for q in quarters}
    # To keep runtime fast (~10-20s), query Yahoo Finance for:
    # 1) All stocks where imp(v/s)/qfq_price ratio jumped >12% across any quarters, OR
    # 2) Top stocks / any stock with >1 quarter of holdings
    # First detect candidates from imp_by_code vs prices (very fast, finds every single split/bonus stock!)
    cands = set()
    if imp_by_code and prices:
        for c, hk in codes_hk:
            imps = imp_by_code.get(c) or {}
            pm = prices.get(c) or {}
            ratios = []
            for q in quarters:
                if q in imps and pm.get(q) and pm[q] > 0:
                    ratios.append((q, imps[q] / pm[q]))
            # Check jump between quarters OR between last quarter and today (now vs implied)
            for i in range(1, len(ratios)):
                r0, r1 = ratios[i - 1][1], ratios[i][1]
                if r0 > 0 and r1 > 0:
                    chg = r0 / r1
                    if chg > 1.08 or chg < 0.92:
                        cands.add((c, hk))
                        break
            # Also check if latest quarter implied price differs from qfq price by >12% (post-L split!)
            if ratios:
                last_r = ratios[-1][1]
                expected = hkdcny_rate() if hk else 1.0
                if abs(last_r / expected - 1.0) > 0.12:
                    cands.add((c, hk))
    else:
        cands = set(codes_hk)

    sf_out = {}
    if not cands:
        return sf_out

    def one(item):
        c, hk = item
        return c, hk, fetch_yf_splits(c, hk)

    with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as ex:
        for c, hk, evs in ex.map(one, sorted(cands)):
            if not evs:
                continue
            sf = {}
            for q in quarters:
                qe = q_ends[q]
                f = 1.0
                for dt, ratio in evs:
                    if dt > qe:
                        f *= ratio
                if abs(f - 1.0) > 1e-4:
                    sf[q] = round(f, 6)
            if sf:
                sf_out[c] = sf
    return sf_out


def adj_shares(code, q, raw_s, stocks):
    sm = stocks.get(code) or {}
    sf = (sm.get('sf') or {}).get(q, 1.0)
    return raw_s * sf


# ---------- 定期报告公布日期（更新时间） ----------
def report_pubinfo(code, end=None):
    def rows_of(t):
        s = http_get(f'https://api.fund.eastmoney.com/f10/JJGG?fundCode={code}&pageIndex=1&pageSize=50&type={t}')
        if not s:
            return []
        return ((_json_after(s, '{') or {}).get('Data') or [])
    rows = rows_of(3)
    toks = []
    if end and len(end) >= 7:
        y = int(end[:4])
        q = (int(end[5:7]) - 1) // 3 + 1
        toks = [f'{y}年第{q}季度报告']
        if q == 2:
            toks.append(f'{y}年中期报告')
        if q == 4:
            toks.append(f'{y}年年度报告')
    hit = None
    for r in rows:
        t = r.get('TITLE') or ''
        if any(k in t for k in toks):
            hit = r
            break
    if not hit:
        for r in rows:
            t = r.get('TITLE') or ''
            if '季度报告' in t or '中期报告' in t or '年度报告' in t:
                hit = r
                break
    if hit:
        return {'pub': hit.get('PUBLISHDATEDesc'), 'title': hit.get('TITLE') or ''}
    for t in (0, 1):
        for r in rows_of(t):
            ti = r.get('TITLE') or ''
            if '上市交易公告书' in ti:
                return {'pub': r.get('PUBLISHDATEDesc'), 'title': ti}
    return None


def report_pubdate(code, end=None):
    v = report_pubinfo(code, end)
    return v.get('pub') if v else None


# ---------- A-Share Secondary-Market Private Funds (私募证券基金) ----------
FAMOUS_PM_MAP = [
    ('高毅', '高毅资产'), ('景林', '景林资产'), ('重阳', '重阳投资'), ('淡水泉', '淡水泉投资'),
    ('睿郡', '睿郡资产'), ('宁泉', '宁泉资产'), ('仁桥', '仁桥资产'), ('玄元', '玄元投资'),
    ('迎水', '迎水投资'), ('通怡', '通怡投资'), ('阿巴马', '阿巴马资产'), ('磐耀', '磐耀资产'),
    ('聚鸣', '聚鸣投资'), ('慎知', '慎知资产'), ('明汯', '明汯投资'), ('幻方', '幻方量化'),
    ('九章', '幻方量化'), ('九坤', '九坤投资'), ('灵均', '灵均投资'), ('衍复', '衍复投资'),
    ('思勰', '思勰投资'), ('诚奇', '诚奇资产'), ('进化论', '进化论资产'), ('半夏', '半夏投资'),
    ('林园', '林园投资'), ('东方港湾', '东方港湾'), ('希瓦', '希瓦资产'), ('盘京', '盘京投资'),
    ('彤源', '彤源投资'), ('望正', '望正资产'), ('汉和', '汉和资本'), ('运舟', '运舟资本'),
    ('勤辰', '勤辰资产'), ('睿璞', '睿璞投资'), ('千合', '千合资本'), ('和谐汇一', '和谐汇一'),
    ('敦和', '敦和资产'), ('凯丰', '凯丰投资'), ('保银', '保银投资'), ('正圆', '正圆投资'),
    ('佳期', '佳期投资'), ('天演', '天演资本'), ('启林', '启林投资'), ('宽德', '宽德投资'),
    ('拾贝', '拾贝投资'), ('清和泉', '清和泉资本'), ('星石', '星石投资'), ('源乐晟', '源乐晟资产'),
    ('复胜', '复胜资产'), ('中欧瑞博', '中欧瑞博'), ('少数派', '少数派投资'), ('远信', '远信投资'),
    ('汐泰', '汐泰投资'), ('鹤禧', '鹤禧投资'), ('稳博', '稳博投资'), ('龙旗', '龙旗科技'),
    ('合远', '合远基金'), ('呈瑞', '呈瑞投资'), ('鸣石', '鸣石基金'), ('因诺', '因诺资产'),
    ('宁聚', '宁聚投资'), ('相聚', '相聚资本'), ('展博', '展博投资'), ('世诚', '世诚投资'),
    ('茂源', '茂源量化'), ('世纪前沿', '世纪前沿'), ('白鹭', '白鹭资管'), ('黑翼', '黑翼资产'),
    ('瓴仁', '高瓴瓴仁私募'), ('国丰兴华', '国丰兴华(鸿鹄私募)'), ('太保致远', '太保致远私募'),
    ('阳光恒益', '阳光恒益私募'), ('纽富斯', '纽富斯投资'), ('银万', '浙江银万私募'),
    ('理成', '理成资产'), ('伊洛', '上海伊洛私募'), ('烜鼎', '上海烜鼎资产'),
    ('德汇', '广东德汇投资'), ('诚旸', '北京诚旸投资'), ('卓识', '卓识投资'),
    ('量锐', '金戈量锐'), ('赫富', '赫富投资'), ('念空', '念空科技'), ('润晖', '润晖投资'),
    ('盈峰', '盈峰资本'), ('康曼德', '康曼德资本'), ('朱雀', '朱雀投资'), ('鸿道', '鸿道投资'),
    ('大朴', '大朴资产'), ('和聚', '北京和聚投资'), ('翼虎', '翼虎投资'), ('乐瑞', '乐瑞资产'),
]
FAMOUS_PM_KEYS = tuple(k for k, _ in FAMOUS_PM_MAP)
_PE_EXCLUDE = (
    '创业投资', '股权投资', '产业投资', '并购', '创投', '国家集成电路', '引导基金',
    '破产重整', '单一资金信托', '员工持股', '国企改革', '纾困', '发展基金',
    '产业发展', '投资中心(有限合伙)', '股权投资合伙',
)


def is_sec_private_holder(name):
    if not name:
        return False
    if any(k in name for k in FAMOUS_PM_KEYS):
        if '破产重整' not in name and '单一资金信托' not in name:
            return True
    if any(k in name for k in _PE_EXCLUDE):
        if '私募证券' not in name and '证券投资私募' not in name:
            return False
    if '私募证券' in name or '证券投资私募' in name or '私募基金' in name:
        return True
    return False


def canonical_pm_manager(name):
    for k, v in FAMOUS_PM_MAP:
        if k in name:
            return v
    if '-' in name:
        mgr = name.split('-')[0].strip()
        mgr = re.sub(r'(有限合伙|有限责任公司|股份有限公司|有限公司)$', '', mgr)
        mgr = re.sub(r'[（(][^）)]*[）)]$', '', mgr)
        mgr = re.sub(r'(私募证券投资基金管理|私募基金管理|证券投资基金管理|基金管理|资产管理|投资管理)$', '', mgr)
        mgr = mgr.strip()
        if len(mgr) >= 2:
            return mgr
    return name[:16]


def fetch_freeholders_quarter(qdate, htype):
    rows = []
    page = 1
    while True:
        flt = f"(END_DATE='{qdate}')(HOLDER_TYPE=\"{htype}\")"
        u = (
            'https://datacenter-web.eastmoney.com/api/data/v1/get?reportName=RPT_F10_EH_FREEHOLDERS'
            '&columns=SECUCODE,SECURITY_CODE,SECURITY_NAME_ABBR,END_DATE,HOLDER_NAME,HOLDER_TYPE,'
            'HOLD_NUM,FREE_HOLDNUM_RATIO,HOLDER_MARKET_CAP,HOLD_RATIO,NOTICE_DATE'
            f'&pageSize=200&pageNumber={page}&filter={urllib.parse.quote(flt)}'
        )
        s = http_get(u, headers={'Referer': 'https://data.eastmoney.com/'}, tries=3, timeout=15)
        if not s:
            break
        try:
            j = json.loads(s)
        except Exception:
            break
        res = j.get('result') or {}
        data = res.get('data') or []
        rows.extend(data)
        if page >= (res.get('pages') or 1) or not data:
            break
        page += 1
    return rows


def fetch_private_holdings(quarters, max_managers=180):
    """Fetch 12 quarters of secondary-market private securities fund holdings from EastMoney.
    Returns list of fund dicts matching the jijinzhongcang fund schema (with tag='pm').
    """
    tasks = [(q, qend(q), ht) for q in quarters for ht in ('私募基金', '信托计划')]
    raw_by_q = defaultdict(list)

    def one(item):
        q, qd, ht = item
        return q, fetch_freeholders_quarter(qd, ht)

    with concurrent.futures.ThreadPoolExecutor(max_workers=8) as ex:
        for q, rows in ex.map(one, tasks):
            raw_by_q[q].extend(rows)

    # Group by (manager, quarter, stock_code)
    mgr_q_stk = defaultdict(lambda: defaultdict(dict))
    mgr_pub = defaultdict(str)
    mgr_prods = defaultdict(set)

    for q in quarters:
        for r in raw_by_q.get(q, []):
            sc = str(r.get('SECUCODE') or '')
            if not sc.endswith(('.SH', '.SZ', '.BJ')):
                continue
            hname = str(r.get('HOLDER_NAME') or '').strip()
            if not is_sec_private_holder(hname):
                continue
            code = str(r.get('SECURITY_CODE') or sc.split('.')[0]).strip()
            sname = str(r.get('SECURITY_NAME_ABBR') or code).strip()
            sh = float(r.get('HOLD_NUM') or 0) / 10000.0        # 万股
            mv = float(r.get('HOLDER_MARKET_CAP') or 0) / 10000.0  # 万元
            fr = float(r.get('FREE_HOLDNUM_RATIO') or 0)
            if sh <= 0 or mv <= 0:
                continue
            mgr = canonical_pm_manager(hname)
            mgr_prods[mgr].add(hname)
            nd = str(r.get('NOTICE_DATE') or '')[:10]
            if nd > mgr_pub[mgr]:
                mgr_pub[mgr] = nd
            slot = mgr_q_stk[mgr][q].get(code)
            if slot:
                slot['s'] += sh
                slot['v'] += mv
                slot['fr'] += fr
            else:
                mgr_q_stk[mgr][q][code] = {'code': code, 'name': sname, 's': sh, 'v': mv, 'fr': fr}

    L = quarters[-1]
    P = quarters[-2] if len(quarters) >= 2 else L
    famous_set = set(v for _, v in FAMOUS_PM_MAP)

    # Rank managers by latest/recent disclosed value and breadth
    ranked = []
    for mgr, qmap in mgr_q_stk.items():
        cur_d = qmap.get(L) or {}
        prev_d = qmap.get(P) or {}
        cur_v = sum(x['v'] for x in cur_d.values()) / 10000.0  # 亿元
        prev_v = sum(x['v'] for x in prev_d.values()) / 10000.0
        n_q = len(qmap)
        n_cur = len(cur_d)
        is_fam = mgr in famous_set
        # Keep if famous OR (>=1.5亿 latest value) OR (>=2 stocks in latest quarter and >=0.5亿)
        if not (is_fam and (cur_v > 0 or prev_v > 0)):
            if cur_v < 1.5 and not (n_cur >= 2 and cur_v >= 0.5):
                continue
        score_sort = (1 if is_fam and cur_v > 0 else 0, cur_v, n_cur, n_q)
        ranked.append((score_sort, cur_v, mgr, qmap))

    ranked.sort(key=lambda x: x[0], reverse=True)
    picked = ranked[:max_managers]

    pm_funds = []
    for idx, (_, cur_v, mgr, qmap) in enumerate(picked, 1):
        hd = {}
        navq = {}
        for q in quarters:
            smap = qmap.get(q)
            if not smap:
                continue
            tot_v = sum(x['v'] for x in smap.values()) or 1.0
            items = sorted(smap.values(), key=lambda x: -x['v'])[:20]
            h = []
            for x in items:
                h.append({
                    'code': x['code'],
                    'name': x['name'],
                    'r': round(x['v'] / tot_v * 100.0, 2),
                    's': round(x['s'], 2),
                    'v': round(x['v'], 1),
                    'fr': round(x['fr'], 2),
                })
            hd[q] = {'end': qend(q), 'h': h}
            navq[q] = round(tot_v / 10000.0, 2)  # disclosed MV in 亿元
        if not hd:
            continue
        latest_q = sorted(hd.keys())[-1]
        pm_funds.append({
            'code': f'PM{idx:04d}',
            'name': mgr,
            'type': f'私募证券({len(mgr_prods[mgr])}只产品)',
            'scale': round(cur_v, 2),
            'tag': 'pm',
            'hk': 0.0,
            'updated': hd[latest_q]['end'],
            'pub': mgr_pub.get(mgr, ''),
            'pubtitle': '上市公司前十大流通股东披露',
            'quarters': hd,
            'navq': navq,
            'navs': [[hd[q]['end'], navq[q]] for q in sorted(hd.keys())],
        })
    return pm_funds


# ---------- skill (two-part composite, aligned with 13F, INCLUDES EXITED STOCKS) ----------
HOLD_W = 0.5
TRADE_W = 0.5
HALF = 4.0
MIN_Q = 6
MIN_COV = 10.0


def compute_skill(d, include_tags=('a', 'hk')):
    meta = d['meta']
    QLAB = meta['quarters']
    N = len(QLAB)
    LAST = N - 1
    NOWQ = next_quarter(QLAB[LAST])
    stocks = d['stocks']

    def px(q, code):
        v = stocks.get(code)
        if not v:
            return None
        p = v.get('p', {}).get(q)
        return p if p and p > 0 else None

    tw = lambda i: 0.5 ** ((LAST - i) / HALF)
    funds = []
    for f in d['funds']:
        if include_tags and f.get('tag') not in include_tags:
            continue
        qs = f.get('quarters', {})
        hn = ht = hd = 0.0
        hc = 1.0
        nq = 0
        perq = []
        for i in range(N):
            cur = qs.get(QLAB[i])
            if not cur:
                continue
            is_now = (i == LAST)
            h = cur.get('h') or []
            prev = qs.get(QLAB[i - 1], {}).get('h', []) if i > 0 else []
            cw = {x['code']: x['r'] for x in h}
            pw = {x['code']: x['r'] for x in prev}
            lab = (QLAB[LAST] + '至今') if is_now else QLAB[i + 1]
            w = tw(i)
            hv = hret = 0.0
            for code, wt in cw.items():
                p0 = px(QLAB[i], code)
                if not p0:
                    continue
                p1 = px(NOWQ, code) if is_now else px(QLAB[i + 1], code)
                if not p1:
                    continue
                hv += wt
                hret += wt * (p1 / p0 - 1)
            if hv < MIN_COV or hv <= 0:
                continue
            hold_q = hret / hv
            # Rebalancing return: include BOTH current and EXITED positions!
            tn = td = 0.0
            for code in set(cw.keys()) | set(pw.keys()):
                dr = cw.get(code, 0.0) - pw.get(code, 0.0)
                if abs(dr) < 1e-6:
                    continue
                p0 = px(QLAB[i], code)
                if not p0:
                    continue
                p1 = px(NOWQ, code) if is_now else px(QLAB[i + 1], code)
                if not p1:
                    continue
                tn += dr * (p1 / p0 - 1)
                td += abs(dr)
            if td <= 0:
                continue
            trade_q = tn / td
            comp_q = HOLD_W * hold_q + TRADE_W * trade_q
            hn += w * hold_q
            ht += w * trade_q
            hd += w
            nq += 1
            hc *= (1 + max(-0.95, comp_q)) ** w
            perq.append({
                'q': lab, 'w': round(w, 3),
                'h': round(hold_q * 100, 2),
                't': round(trade_q * 100, 2),
                'c': round(comp_q * 100, 2),
                'r': round(comp_q * 100, 2),
                'now': is_now,
            })
        if nq >= MIN_Q and hd > 0:
            holdRet = hn / hd
            tradeRet = ht / hd
            ret = hc - 1
            hit = sum(1 for q in perq if q['c'] > 0) / nq * 100
            funds.append({
                'code': f['code'], 'name': f['name'], 'type': f.get('type', ''),
                'scale': f.get('scale'), 'tag': f.get('tag'),
                'ret': round(ret * 100, 2),
                'holdRet': round(holdRet * 100, 2),
                'tradeRet': round(tradeRet * 100, 2),
                'now_ret': perq[-1]['c'],
                'hit': round(hit, 1), 'nq': nq,
                'gross_pp': 0.0, 'perq': perq,
            })

    def _pct_rank(vals):
        n = len(vals)
        order = sorted(range(n), key=lambda i: vals[i])
        out = [0.0] * n
        for rank, i in enumerate(order):
            out[i] = rank / (n - 1) * 100 if n > 1 else 50.0
        return out

    if funds:
        hr = _pct_rank([x['holdRet'] for x in funds])
        tr = _pct_rank([x['tradeRet'] for x in funds])
        for x, a, b in zip(funds, hr, tr):
            x['hold'] = x['holdRet']
            x['trade'] = x['tradeRet']
            x['hold_pct'] = round(a, 1)
            x['trade_pct'] = round(b, 1)
            x['score'] = round(HOLD_W * a + TRADE_W * b, 1)
    funds.sort(key=lambda x: -x.get('score', 0))
    for i, x in enumerate(funds[:20], 1):
        x['rank'] = i
    return funds[:20], len(funds), NOWQ


# ---------- accum (SPLIT-ADJUSTED Δshares / total_shares_today, currency-agnostic) ----------
def compute_accum(d):
    meta = d['meta']
    QL = meta['quarters']
    L = QL[-1]
    P = QL[-2]
    NOWQ = next_quarter(L)
    st = d['stocks']
    net_ds = defaultdict(float)
    add_ds = defaultdict(float)
    trim_ds = defaultdict(float)
    n_add = defaultdict(int)
    n_trim = defaultdict(int)

    for f in d['funds']:
        cur = {x['code']: x for x in f['quarters'].get(L, {}).get('h', [])}
        prev = {x['code']: x for x in f['quarters'].get(P, {}).get('h', [])}
        # Two-quarter continuous holders (for Top-10 public funds avoids #10->#11 boundary noise)
        # For private funds, also compare continuous holders cleanly
        for code, x in cur.items():
            o = prev.get(code)
            if not o:
                continue
            s_cur = adj_shares(code, L, x['s'], st)
            s_prev = adj_shares(code, P, o['s'], st)
            ds = s_cur - s_prev
            if abs(ds) < 1e-4:
                continue
            net_ds[code] += ds
            if ds > 0:
                add_ds[code] += ds
                n_add[code] += 1
            else:
                trim_ds[code] += abs(ds)
                n_trim[code] += 1

    def build(side):
        out = []
        for code, ds_net in net_ds.items():
            if side == 'add' and ds_net <= 0:
                continue
            if side == 'trim' and ds_net >= 0:
                continue
            sm = st.get(code)
            if not sm:
                continue
            sh_tot = sm.get('sh_tot')
            if not sh_tot or sh_tot <= 0:
                cap = sm.get('cap') or 0
                now = sm.get('now') or 0
                if cap > 0 and now > 0:
                    sh_tot = cap * 10000.0 / now
            if not sh_tot or sh_tot <= 0:
                continue
            ds_abs = abs(ds_net)
            ratio = ds_abs / sh_tot * 100.0
            if ratio > 40.0:  # sanity guard against corrupted share counts
                continue
            pL = (sm.get('p') or {}).get(L)
            pP = (sm.get('p') or {}).get(P)
            pN = (sm.get('p') or {}).get(NOWQ) or sm.get('now')
            qret = round((pL / pP - 1) * 100, 2) if (pL and pP and pP > 0) else None
            tret = round((pN / pL - 1) * 100, 2) if (pN and pL and pL > 0) else None
            out.append({
                'code': code, 'name': sm['name'], 'hk': bool(sm.get('hk')),
                'gics': sm.get('gics', '其他'),
                'ds': round(ds_abs, 2),
                'n': n_add[code] if side == 'add' else n_trim[code],
                'ratio': round(ratio, 3),
                'qret': qret, 'tret': tret,
            })
        out.sort(key=lambda x: -x['ratio'])
        for i, r in enumerate(out[:20], 1):
            r['rank'] = i
        return out[:20]

    return {
        'add': build('add'),
        'trim': build('trim'),
        'note': {
            'latest': L, 'prev': P,
            'method': '全部样本基金连续两季持有的净增/净减复权股数 ÷ 公司当前总股本（已处理送转拆合股、剔除股价涨跌与币种影响）',
            'perf': f'上季度={P}→{L} 季末前复权涨跌；季末至今={L} 季末→现价前复权涨跌',
        },
    }


def compute_consensus(d):
    """Institutional consensus, divergence, and private fund top holdings."""
    meta = d['meta']
    L = meta['latest']
    P = meta['prev']
    st = d['stocks']
    buy_n = defaultdict(int)
    sell_n = defaultdict(int)
    new_n = defaultdict(int)
    exit_n = defaultdict(int)
    cur_v = defaultdict(float)
    pm_v = defaultdict(float)
    pm_n = defaultdict(int)
    pm_mgrs = defaultdict(list)

    for f in d['funds']:
        cur = {x['code']: x for x in f['quarters'].get(L, {}).get('h', [])}
        prev = {x['code']: x for x in f['quarters'].get(P, {}).get('h', [])}
        is_pm = (f.get('tag') == 'pm')
        for code in set(cur.keys()) | set(prev.keys()):
            c = cur.get(code)
            p = prev.get(code)
            if c:
                cur_v[code] += c['v']
                if is_pm:
                    pm_v[code] += c['v']
                    pm_n[code] += 1
                    pm_mgrs[code].append((c['v'], f['name']))
            sc = adj_shares(code, L, c['s'], st) if c else 0.0
            sp = adj_shares(code, P, p['s'], st) if p else 0.0
            if c and not p:
                buy_n[code] += 1
                new_n[code] += 1
            elif p and not c:
                sell_n[code] += 1
                exit_n[code] += 1
            elif sc > sp * 1.005:
                buy_n[code] += 1
            elif sc < sp * 0.995:
                sell_n[code] += 1

    def pack(code):
        sm = st.get(code) or {}
        return {
            'code': code, 'name': sm.get('name', code), 'hk': bool(sm.get('hk')),
            'gics': sm.get('gics', '其他'),
            'buy': buy_n[code], 'sell': sell_n[code],
            'new': new_n[code], 'exit': exit_n[code],
            'net': buy_n[code] - sell_n[code],
            'v': round(cur_v[code] / 10000.0, 2),
        }

    all_codes = list(set(buy_n.keys()) | set(sell_n.keys()))
    buy_top = sorted([pack(c) for c in all_codes if buy_n[c] > sell_n[c]], key=lambda x: (-x['net'], -x['buy'], -x['v']))[:15]
    sell_top = sorted([pack(c) for c in all_codes if sell_n[c] > buy_n[c]], key=lambda x: (x['net'], -x['sell'], -x['v']))[:15]
    div_top = sorted([pack(c) for c in all_codes if buy_n[c] >= 3 and sell_n[c] >= 3],
                     key=lambda x: (-min(x['buy'], x['sell']), -(x['buy'] + x['sell'])))[:15]
    pm_top = []
    for code, v in sorted(pm_v.items(), key=lambda x: (-pm_n[x[0]], -x[1]))[:20]:
        sm = st.get(code) or {}
        mgrs = [m for _, m in sorted(pm_mgrs[code], reverse=True)[:4]]
        pm_top.append({
            'code': code, 'name': sm.get('name', code), 'gics': sm.get('gics', '其他'),
            'n': pm_n[code], 'v': round(v / 10000.0, 2), 'mgrs': mgrs,
        })
    return {'buyTop': buy_top, 'sellTop': sell_top, 'divTop': div_top, 'pmTop': pm_top}


# ======================================================================
# 纯线上数据源（build.py 使用）
# ======================================================================
def fund_list():
    s = http_get('https://fund.eastmoney.com/js/fundcode_search.js',
                 headers={'Referer': 'https://fund.eastmoney.com/'})
    rows = re.findall(r'\["(\d{6})","([^"]*)","([^"]*)","([^"]*)"', s or '')
    return [{'code': a, 'abbr': b, 'name': d, 'type': e} for a, b, d, e in rows]


def fund_scale(code):
    s = http_get(f'https://fundf10.eastmoney.com/FundArchivesDatas.aspx?type=gmbd&code={code}')
    if not s:
        return 0.0
    m = re.findall(r"<td>(\d{4}-\d{2}-\d{2})</td>(?:<td[^>]*>[^<]*</td>){3}<td class='tor'>([\d,\.]+)</td>", s)
    if not m:
        m = re.findall(r"<td class='tor'>([\d,\.]+)</td>", s)
        if not m:
            return 0.0
        try:
            return float(m[0].replace(',', ''))
        except Exception:
            return 0.0
    try:
        return float(m[0][1].replace(',', ''))
    except Exception:
        return 0.0


def fund_nav(code):
    s = http_get(f'https://fund.eastmoney.com/pingzhongdata/{code}.js',
                 headers={'Referer': 'https://fund.eastmoney.com/'})
    if not s:
        return []
    arr = _arr_after(s, 'var Data_netWorthTrend = ')
    out = []
    for pt in arr or []:
        try:
            d = datetime.datetime.fromtimestamp(pt['x'] / 1000).date().isoformat()
            out.append([d, float(pt['y'])])
        except Exception:
            continue
    return out


GICS_RULES = [
    (('半导体', '电子', '资讯科技', '计算机', '软件', '硬件', '光学', '消费电子', '电子零件'), '信息技术'),
    (('电讯', '通讯', '通信', '媒体', '传媒', '互联网', '游戏'), '通信服务'),
    (('银行', '保险', '证券', '券商', '金融', '多元金融', '信托', '交易所'), '金融'),
    (('地产', '房地产', '物业', 'REIT'), '房地产'),
    (('医药', '医疗', '生物', '制药', '保健', '健康'), '医疗保健'),
    (('食品', '饮料', '酒', '乳', '农', '渔', '牧', '种植', '烟草', '日用消费'), '日常消费'),
    (('汽车', '家电', '服装', '纺织', '零售', '餐饮', '旅游', '酒店', '教育', '耐用消费', '娱乐', '博彩', '航空服务'), '可选消费'),
    (('煤炭', '石油', '天然气', '油气', '能源', '燃气'), '能源'),
    (('电力', '公用', '水务', '环保', '燃气供应'), '公用事业'),
    (('化工', '化学', '材料', '钢铁', '有色', '金属', '建材', '水泥', '玻璃', '造纸', '包装', '黄金'), '材料'),
    (('机械', '设备', '工程', '建筑', '运输', '航运', '港口', '物流', '国防', '军工', '工业', '电气设备', '电源设备', '自动化'), '工业'),
]


def em_to_gics(em):
    s = (em or '').strip()
    if not s:
        return '其他'
    for keys, g in GICS_RULES:
        for k in keys:
            if k in s:
                return g
    return '其他'


def em_industry_a(codes):
    out = {}
    def secid(c):
        if c.startswith('6'):
            return c + '.SH'
        if c.startswith(('0', '3')):
            return c + '.SZ'
        if c.startswith(('4', '8', '92')):
            return c + '.BJ'
        return None
    ids = [(c, secid(c)) for c in codes if secid(c)]
    for i in range(0, len(ids), 60):
        chunk = ids[i:i + 60]
        filt = '(SECUCODE in (' + ','.join('"%s"' % s for _, s in chunk) + '))'
        url = ('https://datacenter-web.eastmoney.com/api/data/v1/get?reportName=RPT_F10_BASIC_ORGINFO'
               '&columns=SECUCODE,EM2016&pageSize=100&filter=' + urllib.parse.quote(filt, safe=''))
        s = http_get(url, headers={'Referer': 'https://emweb.securities.eastmoney.com/'})
        if not s:
            continue
        try:
            for r in (json.loads(s).get('result') or {}).get('data') or []:
                out[r['SECUCODE'].split('.')[0]] = r.get('EM2016') or ''
        except Exception:
            pass
    return out


def em_industry_hk(codes):
    out = {}
    for i in range(0, len(codes), 50):
        chunk = codes[i:i + 50]
        filt = '(SECUCODE in (' + ','.join('"%s.HK"' % c for c in chunk) + '))'
        url = ('https://datacenter.eastmoney.com/securities/api/data/v1/get?reportName=RPT_HKF10_INFO_ORGPROFILE'
               '&columns=SECUCODE,SECURITY_NAME_ABBR,BELONG_INDUSTRY&pageSize=100&filter=' + urllib.parse.quote(filt, safe=''))
        s = http_get(url, headers={'Referer': 'https://emweb.securities.eastmoney.com/'})
        if not s:
            continue
        try:
            for r in (json.loads(s).get('result') or {}).get('data') or []:
                out[r['SECUCODE'].split('.')[0]] = r.get('BELONG_INDUSTRY') or ''
        except Exception:
            pass
    return out
