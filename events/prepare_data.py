#!/usr/bin/env python3.11
# -*- coding: utf-8 -*-
"""事件分析 - 数据准备脚本 v2
修复: 1) 全部行情用前复权(qfq) 2) 美股后缀探测 3) 深交所入通全量+改名去重
4) 业绩东财全市场 5) IPO不限5年 6) 事件日期准确性
"""
import json, os, time, collections, re, urllib.request, urllib.parse
from concurrent.futures import ThreadPoolExecutor, as_completed

REPO = '/root/.codebuddy/artifact/2f8a7d30-9c21-4f0b-1d91-1370492e5000/repo'
REF = '/root/.codebuddy/artifact/2f8a7d30-9c21-4f0b-1d91-1370492e5000/ref'
ART = '/root/.codebuddy/artifact/2f8a7d30-9c21-4f0b-1d91-1370492e5000'
BASE = REPO + '/lockup/data/stock/'
CACHE = ART + '/kline_cache_qfq'   # 新复权缓存
os.makedirs(CACHE, exist_ok=True)
CACHE_OLD = ART + '/kline_cache'

ASOF = '2026-12-09'
CUT5 = '2021-01-01'
UA = {'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'}

def load(f):
    with open(f, encoding='utf-8') as fh: return json.load(fh)
def save_json(obj, f):
    with open(f, 'w', encoding='utf-8') as fh: json.dump(obj, fh, ensure_ascii=False, separators=(',', ':'))

# ================= 1. 股票索引 =================
idx = load(BASE + 'index.json')
NAMES = {}   # code -> {n, mkt}
for mkt in ['a', 'hk', 'us']:
    for row in idx[mkt]:
        if not isinstance(row, list) or len(row) < 2: continue
        NAMES[row[0]] = {'n': row[1], 'mkt': mkt}
for f in ['a.json','hk.json','us.json','equity_actions.json','extra.json']:
    d = load(BASE + f)
    dd = d['d'] if ('d' in d and isinstance(d.get('d'), dict)) else d
    for code, v in dd.items():
        if not isinstance(v, dict): continue
        if code not in NAMES:
            mkt = 'a' if re.match(r'^\d{6}$', code) else ('hk' if re.match(r'^\d{5}$', code) else 'us')
            NAMES[code] = {'n': v.get('n', code), 'mkt': mkt}
# 补充热门美股(原标的池仅118只冷门股, 缺 AAPL/TSLA 等)
try:
    from us_popular import POPULAR_US
    n_add = 0
    for code, nm in POPULAR_US.items():
        code = code.replace('-', '.')
        if code not in NAMES:
            NAMES[code] = {'n': nm, 'mkt': 'us'}
            n_add += 1
    print(f'补充热门美股 {n_add} 只', flush=True)
except Exception as e:
    print('热门美股补充失败:', e, flush=True)

# 补充中概股港股二次/双重上市代码 (如 09961 携程集团-S)。
# 这些标的美股ADR已在池且业绩数据经 SEC/F10 校验, 但港股代码从未进入任何索引,
# 导致前端输入 9961 查不到、业绩事件为空。按"中概股与美股一致"口径,
# 将港股代码纳入索引, 并在业绩构建阶段用其ADR业绩补齐(见 3.5h)。
CN_CONCEPT = {
    # 港股代码: (美股ADR, 中文名)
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
cn_added = 0
for hk, (adr, nm) in CN_CONCEPT.items():
    if hk not in NAMES:
        NAMES[hk] = {'n': nm, 'mkt': 'hk'}
        cn_added += 1
print(f'补充中概股港股 {cn_added} 只', flush=True)
print(f'股票索引: {len(NAMES)} 只', flush=True)

# ================= 2. 行情抓取(前复权) =================
US_SUFFIX = {}  # code -> '.OQ'/'.N'/'.A'

def tx_sym(code, mkt, suffix=None):
    if mkt == 'a':
        if code[:3] == '920' or code[0] in '48':
            return 'bj' + code          # 北交所
        return ('sh' if code[0] in '69' else 'sz') + code
    if mkt == 'hk':
        return 'hk' + code.zfill(5)
    # 美股
    if suffix: return 'us' + code + suffix
    if code in US_SUFFIX and US_SUFFIX[code]: return 'us' + code + US_SUFFIX[code]
    return 'us' + code

def fetch_tx(sym, retries=2, years=12):
    """前复权行情. A股用新浪 fq=qfq(单次1500条), 港股/美股用腾讯(可能被WAF拦截则跳过).
    返回 [[date, close, vol], ...]"""
    # A股: 新浪 fq=qfq (缓存优先在 fetch_kline 处理; 这里单次快速请求)
    if sym.startswith('sh') or sym.startswith('sz') or sym.startswith('bj'):
        for _attempt in range(3):
            time.sleep(0.15)   # 新浪限频保护
            try:
                url = ('https://money.finance.sina.com.cn/quotes_service/api/json_v2.php/'
                       f'CN_MarketData.getKLineData?symbol={sym}&scale=240&ma=no&datalen=1500&fq=qfq')
                req = urllib.request.Request(url, headers=UA)
                with urllib.request.urlopen(req, timeout=8) as r:
                    d = json.loads(r.read().decode())
                if isinstance(d, list) and d:
                    return [[x['day'], float(x['close']), float(x.get('volume') or 0)] for x in d
                            if re.match(r'^\d{4}-\d{2}-\d{2}$', str(x.get('day', '')))]
            except Exception:
                time.sleep(0.8 * (_attempt + 1))
        return []
    # 港股/美股: 腾讯分段(若WAF拦截则快速返回空)
    global WAF_BLOCKED
    import datetime as _dt
    end = _dt.date(2026, 12, 9)
    segs = []
    for back in range(0, years, 2):
        try:
            s = end.replace(year=end.year - (back + 2)); e = end.replace(year=end.year - back)
        except ValueError: continue
        segs.append((s.isoformat(), e.isoformat()))
    hosts = ['https://ifzq.gtimg.cn', 'https://proxy.finance.qq.com/ifzqgtimg', 'https://web.ifzq.gtimg.cn']
    map_rows = {}
    consec_fail = 0
    for begin, eend in segs:
        got = False
        if not WAF_BLOCKED:
            for host in hosts:
                url = f'{host}/appstock/app/fqkline/get?param={sym},day,{begin},{eend},700,qfq'
                try:
                    req = urllib.request.Request(url, headers=UA)
                    with urllib.request.urlopen(req, timeout=6) as r:
                        txt = r.read().decode()
                    if '<' in txt[:20]:
                        WAF_BLOCKED = True; break
                    d = json.loads(txt)
                    if d.get('code') != 0: continue
                    o = (d.get('data') or {}).get(sym) or {}
                    arr = o.get('qfqday') or o.get('day') or []
                    for x in arr:
                        if len(x) >= 6 and re.match(r'^\d{4}-\d{2}-\d{2}$', str(x[0])):
                            try: map_rows[x[0]] = [x[0], float(x[2]), float(x[5])]
                            except: pass
                    got = True; break
                except Exception: continue
        if not got:
            consec_fail += 1
            if consec_fail >= 2 or WAF_BLOCKED: break
        else: consec_fail = 0
    return [map_rows[k] for k in sorted(map_rows)]

WAF_BLOCKED = False

def resolve_us_suffix(code):
    """探测美股后缀, 取数据最多的(用最近2年单段快速探测). WAF拦截时返回None由前端动态探测"""
    global WAF_BLOCKED
    if WAF_BLOCKED: return None
    import datetime as _dt
    end = _dt.date(2026, 12, 9); begin = end.replace(year=end.year - 2)
    url_tpl = '{host}/appstock/app/fqkline/get?param=us{code}{suf},day,{b},{e},700,qfq'
    hosts = ['https://ifzq.gtimg.cn', 'https://proxy.finance.qq.com/ifzqgtimg']
    best, bestn = None, 0
    for suf in ['.OQ', '.N', '.A']:
        for host in hosts:
            url = url_tpl.format(host=host, code=code, suf=suf, b=begin.isoformat(), e=end.isoformat())
            try:
                req = urllib.request.Request(url, headers=UA)
                with urllib.request.urlopen(req, timeout=6) as r:
                    txt = r.read().decode()
                if '<' in txt[:20]:
                    WAF_BLOCKED = True; return None
                d = json.loads(txt)
                if d.get('code') != 0: continue
                o = (d.get('data') or {}).get('us' + code + suf) or {}
                arr = o.get('qfqday') or o.get('day') or []
                if len(arr) > bestn: best, bestn = suf, len(arr)
                break
            except Exception: continue
    return best if bestn >= 5 else None

def fetch_sina_us(code):
    """新浪美股日K(全历史), 腾讯被WAF拦截时兜底"""
    sym = code.replace('.', '.')
    url = ('https://stock.finance.sina.com.cn/usstock/api/jsonp_v2.php/var%20_k=/'
           f'US_MinKService.getDailyK?symbol={sym}&___qn=3')
    for k in range(2):
        try:
            req = urllib.request.Request(url, headers=UA)
            with urllib.request.urlopen(req, timeout=25) as r:
                txt = r.read().decode('utf-8', 'ignore')
            m = re.search(r'\((\[.*\])\)', txt, re.S)
            if not m: return []
            arr = json.loads(m.group(1))
            out = []
            for x in arr:
                d0 = x.get('d')
                try: c0 = float(x.get('c'))
                except: continue
                if d0 and c0 > 0: out.append([d0, c0, float(x.get('v') or 0)])
            return out
        except Exception:
            time.sleep(0.8 * (k + 1))
    return []

def fetch_kline(code, mkt):
    key = mkt + ':' + code
    cf = os.path.join(CACHE, key.replace(':', '_') + '.json')
    if os.path.exists(cf):
        try:
            r = load(cf)
            return r if r else []   # [] 表示已确认无数据, 不再重试
        except: pass
    rows = []
    if mkt == 'us':
        if WAF_BLOCKED:
            save_json([], cf); return []
        sufs = [US_SUFFIX[code]] if code in US_SUFFIX and US_SUFFIX[code] else ['.OQ', '.N', '.A', '']
        best, bestn = None, []
        for s in sufs:
            r = fetch_tx('us' + code + s)
            if len(r) > len(bestn): best, bestn = s, r
            if WAF_BLOCKED: break
        if best: US_SUFFIX[code] = best
        rows = bestn
    else:
        rows = fetch_tx(tx_sym(code, mkt))
    if mkt == 'us' and len(rows) < 5:
        rows = fetch_sina_us(code)          # 腾讯WAF时用新浪美股全历史
    if mkt == 'a' and len(rows) < 5 and not WAF_BLOCKED:
        alt = ('sz' if code[0] in '69' else 'sh') + code
        rows = fetch_tx(alt)
    if rows:
        save_json(rows, cf)   # 仅缓存有效结果; 空结果不落盘, 下次运行可重试
    return rows

# 预热: 为有事件的美股标的解析后缀(并发)
us_codes = [c for c, v in NAMES.items() if v['mkt'] == 'us']
# 加载已缓存后缀
if os.path.exists(ART + '/us_suffix.json'):
    try: US_SUFFIX.update(load(ART + '/us_suffix.json'))
    except: pass
# 加载热门美股后缀(腾讯格式 .OQ/.N/.A), 覆盖 AAPL/TSLA 等
if os.path.exists(ART + '/us_popular_earn.json'):
    try:
        up = load(ART + '/us_popular_earn.json')
        n_suf = 0
        for c, v in up.items():
            ts = v.get('txsuf')
            if ts:
                US_SUFFIX[c] = ts
                n_suf += 1
        print(f'加载热门美股后缀 {n_suf} 只', flush=True)
    except Exception as e:
        print('加载热门美股后缀失败:', e, flush=True)
todo = [c for c in us_codes if c not in US_SUFFIX]
print(f'解析美股后缀: 共{len(us_codes)}只, 待解析{len(todo)}只', flush=True)
done = 0
with ThreadPoolExecutor(max_workers=8) as ex:
    fut = {ex.submit(resolve_us_suffix, c): c for c in todo}
    for f in as_completed(fut):
        c = fut[f]
        try: US_SUFFIX[c] = f.result()
        except: US_SUFFIX[c] = None
        done += 1
        if done % 20 == 0: print(f'  {done}/{len(todo)}', flush=True)

# ================= 3. 事件库 =================
EV = {}
def strip_bonus_from_payplan(text):
    """从派息(现金分红)方案描述里剥离送股/转增字样, 确保「派息」大类的 desc 只描述现金分红。
    股数跳变(送转股/拆股/合股)统一归入「合股拆股」大类, 其送转部分已有独立事件承载,
    派息事件的备注不应再出现 10转8 / 10送2 等股本拆分表述。
    例: '10转8.00派25.20元(含税)' -> '10派25.20元(含税)'
        '10送1.00转2.00派10.30元(含税)' -> '10派10.30元(含税)'
        '10送2.00派7.00元(含税)' -> '10派7.00元(含税)'"""
    s = str(text)
    # 去掉数字后紧跟的整段送/转组合(可连续多个, 如 送1.00转2.00), 保留现金派息段
    s = re.sub(r'(\d)((?:[送转]\s*[\d.]+\s*股?)+)', r'\1', s)
    # 回退: 若残留独立的"送X股/转X股"片段(无前置数字), 一并去掉
    s = re.sub(r'\s*[送转]\s*[\d.]+\s*股', '', s)
    return s

def add_ev(code, d, t, st, desc='', extra=None, no_cut=False):
    if not d or len(d) < 8: return
    if not no_cut and d < CUT5: return     # IPO 可跳过5年限制
    info = NAMES.get(code)
    if not info:                           # 兜底推断市场, 避免出现空市场导致统计漏计
        mkt = 'a' if re.match(r'^\d{6}$', code) else ('hk' if re.match(r'^\d{5}$', code) else 'us')
        info = {'n': code, 'mkt': mkt}
        NAMES[code] = info
    # —— 全市场统一口径: 送转股归入「合股拆股」大类 ——
    # 送红股/资本公积转增本质是股本拆分(如10转4=1拆1.4), 不产生现金流出,
    # 与拆股/合股同口径。任何数据源若把送转股标为「派息」, 在此统一改判,
    # 覆盖 A股/港股/美股三地及未来新增数据源, 防止口径回归。
    t = str(t or ''); st = str(st or ''); desc = str(desc or '')
    _sst = str(st or '')
    _desc = str(desc or '')
    # —— 特别股息大类统一改名: 「特殊股息」→「特别股息」(兼容历史数据文件与更新脚本) ——
    if t == '宣布特殊股息': t = '宣布特别股息'
    elif t == '派发特殊股息': t = '派发特别股息'
    # —— 纯送转型「特别股息」事件改判: 港股 F10 会把「每10股转4股」「每1股派送2股」
    # 等纯股本拆分(无现金)标注为特别股息, 与其他送转股口径统一改判并入合股拆股;
    # 若同日已有合股拆股事件(F10 红股发行)则跳过, 避免重复计数。
    if t in ('宣布特别股息', '派发特别股息', '派发特殊股息') and not re.search(
            r'派\s*[\d.]+\s*元|美元|HKD|港元|港币', _desc):
        _mb = re.search(r'每\s*(\d+(?:,\d+)*)\s*股\s*(?:派送|转|送)\s*(\d+)\s*股', _desc)
        if _mb:
            _base = float(_mb.group(1).replace(',', ''))
            _f = 1.0 + float(_mb.group(2)) / _base if _base > 0 else None
            _has_split = any(x['t'] == '合股拆股' and x['d'] == d
                             for x in EV.get(code, {}).get('ev', []))
            if not _has_split and _f:
                extra = dict(extra or {}); extra['ratio'] = _f
                t, st = '合股拆股', '送转股'
            elif _has_split:
                return            # 同日已有合股拆股事件, 纯送转重复记录直接丢弃
    if t == '派息' and (
        _sst in ('送转股', '送红股/转增', '红股发行(转增)', '送股', '转增股本')
        or re.search(r'(送红股|送股|资本公积.{0,4}转增|10\s*[转送]\s*[\d.]+股|红股发行)', _desc)
    ):
        t, st = '合股拆股', '送转股'
    # 保留在「派息」大类的现金分红事件: desc 只描述现金分红, 剥离送转字样。
    # 混合方案的送转部分已由上面的改判/独立事件承载, 派息备注不再重复展示股本拆分。
    if t == '派息':
        desc = strip_bonus_from_payplan(desc)
    # —— 特别股息细分归一: 兼容各数据源/历史注入的旧子类型名 ——
    if t == '宣布特别股息':
        st = {'考虑派发特别股息': '特别股息预案', '高额/特别分红预案': '特别分红预案',
              '宣布特殊股息预案': '特别股息预案'}.get(_sst, _sst)
    elif t == '派发特别股息':
        st = {'高额/特别分红除权': '特别分红实施', '派发特殊股息除息': '特别股息除息'}.get(_sst, _sst)
    if code not in EV:
        EV[code] = {'n': info.get('n', code), 'mkt': info.get('mkt', ''), 'ev': []}
    e = {'d': d, 't': t, 'st': st, 'desc': desc}
    if extra: e['x'] = extra
    EV[code]['ev'].append(e)

# 3.1 解禁事件
LOCK_SUB = {
    'ipo_corner': ('IPO基石解禁', '基石投资者配售解禁'),
    'ipo_holder': ('老股东解禁', '首发前股东/控股股东解禁'),
    'pe_place':   ('老股东解禁', '定增机构配售解禁'),
    'incentive':  ('老股东解禁', '股权激励限售解禁'),
    'extend':     ('老股东解禁', '追加承诺股东解禁'),
    'mixed':      ('老股东解禁', '多类限售股东解禁'),
    'other':      ('老股东解禁', '其他限售股东解禁'),
}
for f in ['a.json','hk.json','us.json']:
    d = load(BASE + f)
    for code, v in d.items():
        for e in v.get('e', []):
            if len(e) < 3: continue
            dt, label, cat = e[0], e[1], e[2]
            if cat not in LOCK_SUB: continue
            big, sub = LOCK_SUB[cat]
            if cat == 'ipo_corner': big = 'IPO基石解禁'
            extra = None
            if len(e) > 6 and e[3] is not None:
                extra = {'sh': e[3], 'mc': e[5] if len(e) > 5 else None, 'px': e[6] if len(e) > 6 else None}
            add_ev(code, dt, big, sub, str(label), extra)

# 3.2 公司行动: IPO(不限5年) / 合股拆股 / 派息
eq = load(BASE + 'equity_actions.json')
# 港股IPO发行价: 东财 F10 RPT_HKF10_INFO_SECURITYINFO (fetch_hk_ipo.py 拉取)
# 与美股 usListing(RPT_USF10_INFO_SECURITYINFO)/A股 a_ipo.json 同口径, 用于IPO曲线发行价基准
hk_ipo_px = {}
_hkip_path = ART + '/hk_ipo.json'
if os.path.exists(_hkip_path):
    try: hk_ipo_px = load(_hkip_path)
    except: hk_ipo_px = {}
n_hkpx = 0
for code, v in eq.get('d', {}).items():
    for e in v.get('e', []):
        if len(e) < 3: continue
        dt, cat, label = e[0], e[1], e[2]
        if cat == '新股上市':
            _px = None
            if (NAMES.get(code) or {}).get('mkt') == 'hk':
                _rec = hk_ipo_px.get(code) or {}
                _px = _rec.get('px')
                # 发行价口径校验: 东财上市日与事件日差>30天时可能是换码/再次上市, 不采用
                if _px and _rec.get('d'):
                    try:
                        import datetime as _ddt
                        _gap = abs((_ddt.date.fromisoformat(dt) - _ddt.date.fromisoformat(_rec['d'])).days)
                        if _gap > 30: _px = None
                    except: pass
            if _px:
                add_ev(code, dt, 'IPO', '新股上市',
                       str(label) + f' · 发行价 {_px} 港元', {'px': _px}, no_cut=True)
                n_hkpx += 1
            else:
                add_ev(code, dt, 'IPO', '新股上市', str(label) if isinstance(label, str) else '新股上市', no_cut=True)
        elif cat in ('split', 'consolidate'):
            ratio = e[4] if len(e) > 4 else None
            sub = '拆股' if cat == 'split' else '合股'
            add_ev(code, dt, '合股拆股', sub, str(label) if isinstance(label, str) else cat,
                   {'ratio': ratio} if ratio else None)
        elif cat == '红股发行(转增)':
            ratio = e[4] if len(e) > 4 else None
            add_ev(code, dt, '合股拆股', '送转股', str(label) if isinstance(label, str) else cat,
                   {'ratio': ratio} if ratio else None)
        elif cat == '以股代息':
            add_ev(code, dt, '派息', '以股代息', str(label) if isinstance(label, str) else cat)
print(f'港股IPO事件(含发行价): {n_hkpx} 条带发行价', flush=True)

extra_d = load(BASE + 'extra.json')
for code, v in extra_d.get('d', {}).items():
    for b in v.get('b', []):
        if isinstance(b, (list, tuple)) and len(b) >= 2:
            add_ev(code, b[0], '合股拆股', '送转股', str(b[1]) if isinstance(b[1], str) else '送转股')

# 3.3 入通事件: 深交所全量(调入/调出) + 改名/合股反复进出剔除
szse = load(ART + '/szse_all.json') if os.path.exists(ART + '/szse_all.json') else []
# 复制深交所数据到artifact(若脚本首次运行)
print(f'深交所入通记录: {len(szse)}', flush=True)

# 改名/合股检测: 名称含(新)/(旧), 或同代码短期内反复调入调出
# 规则: (新)调入 与 (旧)调出 视为同一公司换码 -> 保留新代码的调入, 跳过旧代码的调出
rename_new = {}   # base name -> (code, date) 新代码调入
rename_old = {}   # base name -> (code, date) 旧代码调出
def normname(s):
    return re.sub(r'[（(](新|旧)[）)]', '', str(s)).strip()
for r in szse:
    nm = r.get('zqjc', '')
    base = normname(nm)
    if '（新）' in nm or '(新)' in nm:
        rename_new[base] = (r['zqdm'], r['sxrq'])
    if '（旧）' in nm or '(旧)' in nm:
        rename_old[base] = (r['zqdm'], r['sxrq'])

skip_keys = set()  # (code, date, tznr) 需跳过的"伪调出/调入"
for base, (oldc, oldd) in rename_old.items():
    if base in rename_new:
        newc, newd = rename_new[base]
        # 旧代码调出、新代码调入 都视为换码, 不作为真实入通/退通事件
        skip_keys.add((oldc, oldd, '调出'))
        skip_keys.add((newc, newd, '调入'))

# 同代码反复进出: 30天内 调入->调出->调入 视为噪声, 保留首次调入与末次状态
bycode = collections.defaultdict(list)
for r in szse:
    bycode[r['zqdm']].append((r['sxrq'], r['tznr']))
for c, lst in bycode.items():
    lst.sort()

for r in szse:
    code = r.get('zqdm'); dt = r.get('sxrq'); tz = r.get('tznr')
    if not code or not dt or (code, dt, tz) in skip_keys: continue
    if code not in NAMES:
        NAMES[code] = {'n': r.get('zqjc', code), 'mkt': 'hk'}
    st = '纳入港股通' if tz == '调入' else '剔除港股通'
    add_ev(code, dt, '入通', st, f"港股通标的{tz}（生效日 {dt}）")

# 3.3b 参考站细分曲线所用的入通事件(带细分标签) - 补齐细分样本
with open(REF + '/data.js', encoding='utf-8') as fh:
    s = fh.read()
rt = json.loads(re.search(r'window\.RT_DATA\s*=\s*(\{.*\})\s*;?\s*$', s, re.S).group(1))
for pe in rt.get('priceEvents', []):
    code = pe.get('代码'); dt = pe.get('事件日'); st = pe.get('子类')
    if not code or not dt or not st: continue
    if code not in NAMES: NAMES[code] = {'n': pe.get('名称', code), 'mkt': 'hk'}
    # 避免与深交所重复(同日)
    exists = any(x['d'] == dt and x['t'] == '入通' for x in EV.get(code, {}).get('ev', []))
    if not exists:
        add_ev(code, dt, '入通', st, f"纳入港股通 · {st}",
               {'pre': pe.get('入通前30日涨幅%'), 'post': pe.get('入通后60日涨幅%')})

# 3.4 派息/特别股息: 东财A股分红全市场(分页拉取近5年, 大幅扩充样本)
def fetch_em_dividend_all(retries=2):
    """东财分红明细全市场分页(除息日>=CUT5), 返回 {code: [rows]}"""
    url_tpl = ('https://datacenter-web.eastmoney.com/api/data/v1/get?'
               'reportName=RPT_SHAREBONUS_DET&columns=ALL'
               '&filter=(EX_DIVIDEND_DATE%3E%3D%27' + CUT5 + '%27)'
               '&pageSize=200&pageNumber={p}&sortColumns=EX_DIVIDEND_DATE&sortTypes=-1')
    out = {}
    p, pages = 1, 1
    while p <= pages and p <= 300:
        rows = None; total_pages = 0
        for _ in range(retries):
            try:
                req = urllib.request.Request(url_tpl.format(p=p), headers=UA)
                with urllib.request.urlopen(req, timeout=15) as r:
                    d = json.loads(r.read().decode('utf-8'))
                res = d.get('result') or {}
                rows = res.get('data') or []
                total_pages = res.get('pages') or 0
                break
            except Exception:
                time.sleep(1)
        if rows is None: break
        if not rows: break
        for row in rows:
            code = str(row.get('SECURITY_CODE') or '')
            ex = (row.get('EX_DIVIDEND_DATE') or '')[:10]
            notice = (row.get('PLAN_NOTICE_DATE') or '')[:10]
            cash = row.get('PRETAX_BONUS_RMB')
            plan = row.get('IMPL_PLAN_PROFILE') or ''
            if not code or not (ex >= CUT5 or (notice and notice >= CUT5)): continue
            out.setdefault(code, []).append({'ex': ex, 'notice': notice, 'cash': cash, 'plan': plan})
        if total_pages: pages = min(total_pages, 300)
        p += 1
        time.sleep(0.15)
    return out

DIV_CACHE = ART + '/dividend_cache.json'          # 旧缓存(51只样本, 兼容保留)
DIV_CACHE_ALL = ART + '/dividend_cache_all.json'  # 全市场缓存
if os.path.exists(DIV_CACHE_ALL):
    div_events = load(DIV_CACHE_ALL)
else:
    div_events = {}
    if os.path.exists(DIV_CACHE):
        try: div_events.update(load(DIV_CACHE))
        except Exception: pass
    all_rows = fetch_em_dividend_all()
    print(f'A股分红全市场拉取: {len(all_rows)} 只', flush=True)
    for code, rows in all_rows.items():
        merged = {(r['ex'], r['notice'] or '', r['plan'] or ''): r for r in div_events.get(code, [])}
        for r in rows: merged[(r['ex'], r['notice'] or '', r['plan'] or '')] = r
        div_events[code] = sorted(merged.values(), key=lambda r: r['ex'])
    if div_events: save_json(div_events, DIV_CACHE_ALL)
print(f'A股分红样本: {len(div_events)} 只', flush=True)
for code, rows in div_events.items():
    for rr in rows:
        ex, notice = rr['ex'], rr['notice']
        cash = rr.get('cash') or 0
        plan = rr.get('plan') or ''
        special = ('特别' in plan) or (isinstance(cash, (int, float)) and cash >= 50)
        if special:
            add_ev(code, notice, '宣布特别股息', '特别分红预案', f"分红预案: {plan}")
            add_ev(code, ex, '派发特别股息', '特别分红实施', f"除权除息: {plan}")
        else:
            add_ev(code, ex, '派息', '现金分红除权', f"除权除息: {plan}")
        if notice and notice != ex:
            add_ev(code, notice, '派息', '分红预案公告', f"分红预案: {plan}")

# 3.5 业绩: 读取东财批量缓存
EARN = ART + '/earnings_cache.json'
if os.path.exists(EARN):
    earn = load(EARN)
    print(f'业绩缓存: {len(earn)} 只股票', flush=True)
    for code, rows in earn.items():
        for rr in rows:
            dt, rd = rr['d'], rr['rd']
            if rd.endswith('12-31'): sub = '年报业绩'
            elif rd.endswith('06-30'): sub = '中报业绩'
            elif rd.endswith('03-31'): sub = '一季报业绩'
            elif rd.endswith('09-30'): sub = '三季报业绩'
            else: sub = '业绩公告'
            desc = f"{sub} {rd[:7]}"
            if rr.get('yoy') is not None:
                desc += f" 净利同比{'+' if rr['yoy'] >= 0 else ''}{rr['yoy']:.1f}%"
            add_ev(code, dt, '业绩', sub, desc)
else:
    print('警告: 业绩缓存不存在', flush=True)

# 3.5b 港股/美股业绩: 港交所披露易 + 东财F10公告日期 (补齐 1211/1810/AAPL/TSLA 等)
def add_earn_rows(code, rows):
    """rows: [{d, rd, sub, yoy, tm}]"""
    for rr in rows:
        dt = rr.get('d')
        rd = rr.get('rd') or ''
        sub = rr.get('sub') or '业绩公告'
        desc = f"{sub} {rd[:7]}" if rd else sub
        if rr.get('yoy') is not None:
            desc += f" 净利同比{'+' if rr['yoy'] >= 0 else ''}{rr['yoy']:.1f}%"
        tm = rr.get('tm')
        extra = {'tm': tm} if tm and tm in ('盘前', '盘后', '盘中') else None
        add_ev(code, dt, '业绩', sub, desc, extra)

hn_path = ART + '/earnings_hk_us.json'
if os.path.exists(hn_path):
    hn = load(hn_path)
    for code, rows in (hn.get('hk') or {}).items():
        add_earn_rows(code, rows)
    for code, rows in (hn.get('us') or {}).items():
        add_earn_rows(code, rows)
    print(f'港股/美股业绩事件: HK {len(hn.get("hk") or {})} 只, US {len(hn.get("us") or {})} 只', flush=True)
# 热门美股业绩(覆盖 AAPL/TSLA/MSFT/NVDA 等)
up_path = ART + '/us_popular_earn.json'
if os.path.exists(up_path):
    up = load(up_path)
    for code, v in up.items():
        add_earn_rows(code, v.get('ev') or [])
    print(f'热门美股业绩事件: {len(up)} 只', flush=True)

# 3.5b-2 美股业绩: 用 SEC EDGAR 8-K item 2.02 的真实发布时间校正
# 东财 NOTICE_DATE 常有 +1 天偏差, 且无盘前/盘后; SEC 的 filingDate + acceptanceDateTime(UTC)
# 提供真实公告日与精确时刻. 统一换算北京时间, 并按美东时段判断盘前/盘后/盘中。
# 有 SEC 数据的标的: 完全用 SEC 事件替换美股业绩(真实日期+时段+北京时间), 保留 yoy/细分口径。
sec_path = ART + '/us_earnings_sec.json'
if os.path.exists(sec_path):
    SEC_E = load(sec_path)
    n_sec = 0
    for code, rows in SEC_E.items():
        if (NAMES.get(code) or {}).get('mkt') != 'us': continue
        # 收集原业绩(按 年-月 报告期 -> yoy/sub 描述) 用于继承
        old = [e for e in EV.get(code, {}).get('ev', []) if e['t'] == '业绩']
        yoy_by_ym = {}
        sub_by_ym = {}
        for e in old:
            mm = re.search(r'(\d{4}-\d{2})', e.get('desc', ''))
            if mm:
                yoy_by_ym.setdefault(mm.group(1), e)
                sub_by_ym.setdefault(mm.group(1), e['st'])
        # 移除原美股业绩, 用 SEC 重建
        if code in EV:
            EV[code]['ev'] = [e for e in EV[code]['ev'] if e['t'] != '业绩']
        for r in rows:
            d0 = r['d']
            if not d0 or d0 < CUT5: continue
            tm = r.get('tm')
            extra = {'tm': tm, 'bj': r.get('bj'), 'utc': r.get('utc'),
                     'et': r.get('et'), 'acc': r.get('acc')}
            # 细分: 沿用脚本推断的 sub(按公告月); yoy/sub 描述从原数据按最接近报告期继承
            sub = r.get('sub') or '业绩公告'
            ym = (r.get('rd') or '')[:7]
            src = yoy_by_ym.get(ym)
            desc = f"{sub} {ym}" if ym else sub
            if src:
                ym2 = re.search(r'(净利同比[+-]?[\d.]+%)', src.get('desc', ''))
                if ym2: desc += ' ' + ym2.group(1)
            add_ev(code, d0, '业绩', sub, desc, extra)
            n_sec += 1
    print(f'美股业绩(SEC真实时间): {n_sec} 条, 覆盖 {len(SEC_E)} 只', flush=True)

# 3.5c 港股派息 + 美股非业绩事件 (IPO/180天解禁/派息/合股拆股/特别股息)
# 数据源: 东财 RPT_HKF10_INFO_DIVIDEND / RPT_USF10_INFO_SECURITYINFO /
#         RPT_USF10_INFO_DIVIDEND / RPT_USF10_SH_SPLIT
ex_path = ART + '/events_extra.json'
# IPO基石解禁 与 IPO180天解禁 合并为同一大类; 老的缓存数据做兼容映射
MERGE_TYPE = {'IPO180天解禁': ('IPO基石解禁', 'IPO180天锁定期届满')}
if os.path.exists(ex_path):
    ex = load(ex_path)
    def add_extra_rows(code, rows):
        for e in rows:
            t, st = e['t'], e.get('st', '')
            if t in MERGE_TYPE:
                t, st = MERGE_TYPE[t]
            add_ev(code, e['d'], t, st, e.get('desc', ''),
                   e.get('x'), no_cut=bool(e.get('noCut')))
    for code, rows in (ex.get('hk') or {}).items():
        add_extra_rows(code, rows)
    for code, rows in (ex.get('us') or {}).items():
        add_extra_rows(code, rows)
    print(f'港股派息事件: {len(ex.get("hk") or {})} 只, 美股非业绩事件: {len(ex.get("us") or {})} 只', flush=True)

# 3.5d 系统性特别股息事件: 公告流驱动的"宣布/考虑特别股息"(01768 董事会会议考虑派发等)
# 数据源: 仓库 announcement 终端的全量公告流 feed.jsonl.gz + 正文PDF解析
sp_path = ART + '/special_div.json'
if os.path.exists(sp_path):
    sp = load(sp_path)
    n_sp = 0
    for mkt in ('hk', 'a'):
        for code, rows in (sp.get(mkt) or {}).items():
            for e in rows:
                add_ev(code, e['d'], e['t'], e.get('st', ''), e.get('desc', ''), e.get('x'))
                n_sp += 1
    print(f'公告驱动特别股息事件: {n_sp} 条', flush=True)

# 3.5e 融资事件: 配售股票 / 发行CB / 发行公开债 (三地)
# 数据源: 公告流精准分类 + 东财 RPT_BOND_CB_LIST(A股可转债发行日)
fin_path = ART + '/financing_events.json'
if os.path.exists(fin_path):
    fin = load(fin_path)
    n_fin = 0
    for code, rows in fin.items():
        for e in rows:
            add_ev(code, e['d'], e['t'], e.get('st', ''), e.get('desc', ''), e.get('x'))
            n_fin += 1
    print(f'融资事件(配售/CB/公开债): {n_fin} 条', flush=True)

# 3.5f 美股 CB/公开债: SEC EDGAR (8-K item 2.03 + 全文检索)
usf_path = ART + '/us_financing.json'
if os.path.exists(usf_path):
    usf = load(usf_path)
    n_usf = 0
    for code, rows in usf.items():
        for e in rows:
            add_ev(code, e['d'], e['t'], e.get('st', ''), e.get('desc', ''), e.get('x'))
            n_usf += 1
    print(f'美股融资事件(SEC): {n_usf} 条, 覆盖 {sum(1 for v in usf.values() if v)} 只', flush=True)

# 3.5g A股 IPO: 东财 F10 上市日期 + 发行价
ipo_path = ART + '/a_ipo.json'
if os.path.exists(ipo_path):
    aipo = load(ipo_path)
    n_aipo = 0
    for code, v in aipo.items():
        d0 = v.get('d')
        if not d0: continue
        if (NAMES.get(code) or {}).get('mkt') != 'a': continue   # 仅限本站 A股 标的池
        px = v.get('px')
        desc = 'A股新股上市' + (f' · 发行价 {px} 元' if px else '')
        add_ev(code, d0, 'IPO', '新股上市', desc, {'px': px} if px else None, no_cut=True)
        n_aipo += 1
    print(f'A股IPO事件: {n_aipo} 条', flush=True)

# 业绩事件按报告期去重: 同一报告期多次公告(如盘前/盘后变体)保留最早公告日
import re as _re
for code, v in EV.items():
    earn = [e for e in v['ev'] if e['t'] == '业绩']
    other = [e for e in v['ev'] if e['t'] != '业绩']
    best = {}
    no_rd = []
    for e in earn:
        m = _re.search(r'(\d{4}-\d{2})', e.get('desc', ''))
        key = m.group(1) if m else None
        if not key:
            no_rd.append(e); continue
        if key not in best or e['d'] < best[key]['d']:
            best[key] = e
    v['ev'] = other + list(best.values()) + no_rd

# 3.5h 中概股港股业绩: 与其美股ADR保持一致。
# 携程(09961/TCOM)、京东(09618/JD)、蔚来(09866/NIO)、新东方(09901/EDU)等
# 双重/二次上市标的, 港股代码此前从未进入任何数据源, 业绩事件为空。
# 同一公司的财报在两地对同一报告期披露, 真实公告日一致; 故直接用ADR业绩
# (SEC校验过的日期+时段, 或东财F10)补齐港股, 保证"中概股数据与美股一致"。
# 池内ADR: 从 EV 取(经SEC校验); 池外ADR(WB/HTHT/BZUN/GDS): 从 F10 抓取文件取。
_cn_f10 = {}
_cnf_path = ART + '/cn_concept_earn.json'
if os.path.exists(_cnf_path):
    try: _cn_f10 = load(_cnf_path)
    except Exception: _cn_f10 = {}
cn_earn_filled = 0
for hk, (adr, nm) in CN_CONCEPT.items():
    # 1) 收集ADR业绩事件(标准化为 {d,t,st,desc,x?})
    adr_earn = []
    if adr in EV:
        adr_earn = [dict(e) for e in EV[adr]['ev'] if e['t'] == '业绩']
    elif adr in _cn_f10:
        for r in _cn_f10[adr]:
            d0 = r.get('d'); rd = r.get('rd') or ''; sub = r.get('sub') or '业绩公告'
            desc = f"{sub} {rd[:7]}" if rd else sub
            if r.get('yoy') is not None:
                desc += f" 净利同比{'+' if r['yoy'] >= 0 else ''}{r['yoy']:.1f}%"
            adr_earn.append({'d': d0, 't': '业绩', 'st': sub, 'desc': desc})
    if not adr_earn:
        continue
    # 按 (年-月) 报告期去重(取最早公告日), 与全局业绩口径一致
    _best = {}
    for e in adr_earn:
        mm = re.search(r'(\d{4}-\d{2})', e.get('desc', ''))
        key = mm.group(1) if mm else e['d']
        if key not in _best or e['d'] < _best[key]['d']:
            _best[key] = e
    adr_earn = list(_best.values())
    # 2) 港股已有业绩: 若已足够(>=ADR数-2), 保留本地披露易数据(时段更准)
    cur = EV.get(hk, {}).get('ev', [])
    hk_earn = [e for e in cur if e['t'] == '业绩']
    if len(hk_earn) >= len(adr_earn) - 2:
        continue
    # 3) 用ADR业绩覆盖港股业绩(其余事件保留), 保证一致
    other = [e for e in cur if e['t'] != '业绩']
    info = NAMES.get(hk, {'n': nm, 'mkt': 'hk'})
    EV[hk] = {'n': info.get('n', nm), 'mkt': 'hk',
              'ev': sorted(other + adr_earn, key=lambda x: x['d'])}
    cn_earn_filled += len(adr_earn)
print(f'中概股港股业绩补齐: {cn_earn_filled} 条', flush=True)

# 去重
for code, v in EV.items():
    seen = set(); uniq = []
    for e in v['ev']:
        key = (e['d'], e['t'], e['st'])
        if key not in seen:
            seen.add(key); uniq.append(e)
    v['ev'] = sorted(uniq, key=lambda x: x['d'])

cnt = collections.Counter()
for v in EV.values():
    for e in v['ev']: cnt[e['t']] += 1
print('事件统计:', dict(cnt), flush=True)
print('有事件股票数:', len(EV), flush=True)

# ================= 4. 计算平均走势曲线(前复权) =================
PRE, POST = 30, 60

def split_factor_of(e):
    """从事件还原股本变动比例 factor(新股数/旧股数): 1.4=10转4, 0.5=2合1, 2=1拆2"""
    st = e.get('st') or ''
    x = e.get('x') or {}
    desc = str(e.get('desc') or '')
    r = x.get('ratio')
    if st in ('送转股', '送红股/转增'):
        if isinstance(r, (int, float)) and r > 0: return float(r)
        # 汇总"每10股"的送股+转增股数(如 10送8股转12股派39.74元 -> 8+12=20 -> 1拆3)
        # 先抓"10"后紧跟的整段送转组合(10送8股转12股), 再回退抓单个
        sendturn = 0.0
        mseg = re.search(r'10\s*((?:\s*[转送]\s*[\d.]+\s*股)+)', desc)
        seg = mseg.group(1) if mseg else desc
        for s in re.findall(r'[转送]\s*([\d.]+)\s*股', seg):
            try: sendturn += float(s)
            except: pass
        if sendturn > 0: return 1 + sendturn / 10
        m = re.search(r'10\s*[转送]\s*([\d.]+)', desc)
        if m:
            try: return 1 + float(m.group(1)) / 10
            except: return None
        return None
    if st in ('拆股', '合股'):
        if isinstance(r, str) and ':' in r:
            a, b = r.split(':')[:2]
            try: return float(b) / float(a)
            except: return None
        if isinstance(r, (int, float)) and r > 0:
            # ratio 统一为"新股数/旧股数": 拆股1拆2=2; 合股10合1=0.1。
            # 美股字符串 '10:1' -> 1/10=0.1; 港股F10数值 0.1 已是 new/old, 不可再取倒数,
            # 否则 f=10 -> inv=0.1 与实际 ×10 跳变不符, 合股缺口永远修不掉。
            return float(r)
    return None

# 每个标的的全部股本变动日(拆股/合股/送转股) -> {date: factor}
# 用于统一消除数据源未复权造成的机械跳空(影响所有事件类型的曲线, 不止合股拆股)
SPLIT_DATES = {}
for _code, _v in EV.items():
    for _e in _v['ev']:
        if _e['t'] == '合股拆股':
            SPLIT_DATES.setdefault((_code, _v['mkt']), {})[_e['d']] = split_factor_of(_e)

def repair_split_gaps(dates, closes, days):
    """从新到旧消除机械跳空: 若事件日观测跳变 ≈ 1/factor(说明数据源未复权),
    则把该日之前的全部价格乘以 1/factor, 重建连续前复权序列。返回修复次数。"""
    n = 0
    for j in range(len(dates) - 1, 0, -1):
        d = dates[j]
        if d not in days: continue
        p0, p1 = closes[j - 1], closes[j]
        if p0 <= 0 or p1 <= 0: continue
        obs = p1 / p0
        if 0.88 <= obs <= 1.12: continue          # 已复权 / 当日波动很小
        f = days[d]
        if f:
            inv = 1.0 / f
            # 容差 20%: 合股价格边界取整/除净日混入等会造成比例偏差
            # (如 LCID 1合10 obs=8.92 vs 10.0, 偏差10.8%, 过紧会漏修复)
            if abs(obs - inv) / inv > 0.20: continue   # 与股本变动比例不符, 视为真实波动
            scale = inv
        else:
            if not (obs > 1.15 or obs < 0.87): continue
            scale = obs
        for k in range(j):
            closes[k] = closes[k] * scale
        n += 1
    return n

def max_abs_step(cur_curve, lo, hi):
    """曲线在 [lo, hi] 区间内相邻两点的最大绝对跳变(百分点)。用于通用离群样本剔除。"""
    mx = 0.0
    for i in range(max(1, lo), hi + 1):
        if i < len(cur_curve) and cur_curve[i] is not None and cur_curve[i - 1] is not None:
            d = abs(cur_curve[i] - cur_curve[i - 1])
            if d > mx: mx = d
    return mx

# —— 现金分红缺口修复 ——
# 港美股行情源(腾讯 hkfqkline/usfqkline 前复权)只复权股本拆分、不复权现金分红:
# 除息日股价机械下调股息金额, 在派息/特别股息事件曲线上表现为假跳变。
# A股(东财/腾讯 qfq)已正确复权现金分红, 修复逻辑对 A股自然不触发。
def parse_div_amt(desc, mkt):
    """从派息事件 desc 解析每股现金分红金额(该市场报价货币), 无金额返回 0。"""
    s = str(desc or '')
    if mkt == 'a':
        s2 = re.sub(r'(\d)\s*(?:[送转]\s*[\d.]+\s*股?)+', r'\1', s)   # 剥离送转段, 兼容 10转4派X
        m = re.search(r'10\s*派\s*([\d.]+)', s2)
        return float(m.group(1)) / 10 if m else 0.0
    if mkt == 'hk':
        m = re.search(r'相当于港币\s*([\d.]+)', s)          # 人民币/美元折港币(计算值)
        if m: return float(m.group(1))
        m = re.search(r'每股派(?:港币|现)\s*([\d.]+)\s*(?:元|HKD|港元)', s)
        if m: return float(m.group(1))
        return 0.0
    # 美股: 每1份ADR派X美元股息 / 每1股派X美元股息 / 每1份派X美元股息
    m = re.search(r'每\s*(\d+)\s*(?:份|股)\s*(?:ADR)?\s*派\s*([\d.]+)\s*美元', s)
    if m and float(m.group(1)) > 0:
        return float(m.group(2)) / float(m.group(1))
    return 0.0

def div_total_for(code, mkt, dt):
    """该标的在事件日±3天内全部除息类现金分红合计(处理末期+特别股息同日除净)。"""
    import datetime as _dd
    try: tgt = _dd.date.fromisoformat(dt)
    except: return 0.0
    tot = 0.0
    for e in EV.get(code, {}).get('ev', []):
        if e['t'] not in ('派息', '派发特别股息'): continue
        _st = str(e.get('st') or '')
        if '除息' not in _st and '除权' not in _st: continue
        try: d0 = _dd.date.fromisoformat(e['d'])
        except: continue
        if abs((d0 - tgt).days) <= 3:
            tot += parse_div_amt(e.get('desc'), mkt)
    return tot

def repair_div_gaps(code, mkt, dates, closes, dt, is_ex=True):
    """消除除息日机械缺口, 与标准前复权口径一致(缺口前价格 × (p0-股息)/p0)。
    港美股行情源(腾讯 hkfqkline/usfqkline)确认不复权现金分红(东岳 -21.3%≈股息率、
    DOYU/HUYA 除息日缺口=股息额): 对确为除息日的事件(is_ex)在 ±3 天窗口内找
    最大跌幅日, 无条件按已解析股息回补——源数据偶有漏记部分分红(如东岳特别股息
    0.8缺失), 纯金额匹配会漏修; 少量误差远小于放任 -20% 假跳变污染平均曲线。
    非除息日事件(预案/公告/实施)与A股(源已复权)仅当观测下跌 ≈ 股息才修复。
    金额无法解析时兜底处理 >40% 极端单日缺口(实物分派/未入库股本事件, 如 01691)。"""
    tot = div_total_for(code, mkt, dt)
    try: tgt = time.mktime(time.strptime(dt, '%Y-%m-%d'))
    except: return 0
    cand = []
    for j in range(1, len(dates)):
        try: dj = time.mktime(time.strptime(dates[j], '%Y-%m-%d'))
        except: continue
        if abs(dj - tgt) <= 3 * 86400: cand.append(j)
    if tot > 0:
        # A股源已复权 / 非除息日事件(预案公告距除息尚有数日): 金额匹配才修
        if mkt == 'a' or not is_ex:
            for j in cand:
                p0, p1 = closes[j - 1], closes[j]
                if p0 <= 0 or p1 <= 0: continue
                drop = p0 - p1
                if drop > 0 and abs(drop - tot) <= max(0.35 * tot, 0.01 * p0):
                    scale = (p0 - tot) / p0
                    if scale <= 0.05: continue
                    for k in range(j): closes[k] *= scale
                    return 1
            return 0
        # 港美股除息日: 窗口内最大跌幅日 = 除息缺口日, 无条件按股息回补
        best = None
        for j in cand:
            p0, p1 = closes[j - 1], closes[j]
            if p0 <= 0 or p1 <= 0: continue
            drop = p0 - p1
            if drop > 0.01 * p0 and (best is None or drop > best[0]):
                best = (drop, j, p0)
        if best and tot < 0.75 * best[2]:
            drop, j, p0 = best
            scale = (p0 - tot) / p0
            if scale > 0.05:
                for k in range(j): closes[k] *= scale
                return 1
    else:
        for j in cand:
            p0, p1 = closes[j - 1], closes[j]
            if p0 <= 0 or p1 <= 0: continue
            if p1 / p0 <= 0.60:                    # 无金额: 仅修 >40% 极端缺口
                r = p1 / p0
                for k in range(j): closes[k] *= r
                return 1
    return 0

def prefetch_klines(samples):
    """并行预热样本行情(仅缺失的), 大幅缩短曲线构建时间"""
    todo = []
    seen = set()
    for it in samples:
        code, mkt = it[0], it[1]
        if (code, mkt) in seen: continue
        seen.add((code, mkt))
        cf = os.path.join(CACHE, (mkt + '_' + code) + '.json')
        if not os.path.exists(cf): todo.append((code, mkt))
    if not todo: return
    with ThreadPoolExecutor(max_workers=16) as ex:
        list(ex.map(lambda x: fetch_kline(x[0], x[1]), todo))
    print(f'    预热行情 {len(todo)} 只', flush=True)

def compute_curve(events_sample, fix_split=True, drop_extreme=False, div_fix=False,
                  ipo_first=False, max_step=None, ipo_px_base=False):
    """events_sample: [(code, mkt, dt, desc, st, px), ...]
    fix_split: 还原前复权数据残留的机械跳变(拆股/合股/送转股), 使序列连续。
    div_fix: 还原现金分红除息缺口(港美股行情源不复权现金分红)。
    drop_extreme: 仅合股拆股类使用, 剔除修复后仍极端的仙股样本。
    ipo_first: IPO类专用——真实IPO=标的上市首日, 事件日之前不该有任何交易。
        剔除"事件日距行情首日>3个交易日"的伪IPO(增发/二次上市/换码/SPAC合并),
        并把事件日之前的曲线点强制置 None(与港股口径一致)。
    max_step: 通用抗操纵过滤——曲线任一段相邻单日跳变超过该阈值(百分点)即剔除该样本,
        防止个别仙股/被操纵标的(如 TWG 解禁日 +233%/-96%)污染等权平均曲线。
    ipo_px_base: IPO类专用——以发行价(打新成本)而非上市首日收盘价为基准。
        首日收盘常为爆炒高点(A股首日溢价中位数约80%), 以其为基准会让后续60日
        "必然回落"而误导。改为发行价为基准后, 事件日(首日)显示首日涨幅,
        曲线反映"打新并持有"的真实收益。无发行价的样本(港股)退回首日收盘基准。
    """
    curves = []
    sample_rows = []   # 与实际参与平均的样本一一对应: [code, mkt, dt, st, desc, base, s0,s5,s10,s20,s30,s45,s60]
    # 关键时点在曲线中的索引(PRE=30为事件日), 供前端表格与迷你走势图使用
    _SAMP = (30, 35, 40, 50, 60, 75, 90)   # 事件日,+5,+10,+20,+30,+45,+60
    for item in events_sample:
        code, mkt, dt = item[0], item[1], item[2]
        _st = item[4] if len(item) > 4 else ''
        _px = item[5] if len(item) > 5 else None
        _desc = item[3] if len(item) > 3 else ''
        rows = fetch_kline(code, mkt)
        if not rows: continue
        dates = [r[0] for r in rows]
        closes = [r[1] for r in rows]
        if fix_split and SPLIT_DATES.get((code, mkt)):
            repair_split_gaps(dates, closes, SPLIT_DATES[(code, mkt)])
        if dt in dates:
            ei = dates.index(dt)
        else:
            tgt = time.mktime(time.strptime(dt, '%Y-%m-%d'))
            best, bd = 0, 1e18
            for i, dd in enumerate(dates):
                diff = abs(time.mktime(time.strptime(dd, '%Y-%m-%d')) - tgt)
                if diff < bd: bd, best = diff, i
            ei = best
            if bd > 20 * 86400: continue
        # —— IPO 真实性校验 ——
        # 真实 IPO 就是标的上市首日, 行情首日应≈事件日(±3交易日)。若事件日之前已有
        # 长期交易(ei 很大), 说明该"IPO"实为增发/二次上市/换码/SPAC合并/被借壳,
        # 这类事件违反"IPO事件日之前不存在"的语义, 直接剔除。
        if ipo_first and ei > 3: continue
        if div_fix:
            repair_div_gaps(code, mkt, dates, closes, dt,
                            is_ex=('除息' in _st or '除权' in _st))
        # —— IPO 基准价: 发行价(打新成本)优先, 否则首日收盘 ——
        # 首日收盘常为情绪爆炒高点(A股首日溢价中位数约80%), 以它为基准会让后续
        # "必然回落", 不能反映打新真实收益。发行价是打新者的实际成本, 更公允。
        base = None
        if ipo_px_base and _px and _px > 0:
            # 发行价为原始价, qfq首日价已验证>=发行价(无复权污染), 口径可比
            base = float(_px)
        if base is None:
            base = closes[ei]
        if base <= 0: continue
        cur_curve = []
        for i in range(ei - PRE, ei + POST + 1):
            if 0 <= i < len(rows): cur_curve.append(round((closes[i] / base - 1) * 100, 2))
            else: cur_curve.append(None)
        valid = sum(1 for x in cur_curve[PRE:] if x is not None)
        if valid < 20: continue
        # 合股拆股: 剔除机械跳变修复后仍异常的样本(仙股合股前真实崩盘/数据质量差),
        # 避免极端值(+7000%)扭曲平均曲线
        # 异常样本过滤: 仙股反复合股/数据错误造成的极端跳变(>10倍)会严重扭曲等权平均
        _all = [x for x in cur_curve if x is not None]
        if _all and max(abs(min(_all)), abs(max(_all))) > 1000:
            continue
        if drop_extreme:
            hv = [x for x in cur_curve[:PRE + 1] if x is not None]
            tv = [x for x in cur_curve[PRE:] if x is not None]
            if hv and tv:
                if max(abs(min(hv)), abs(max(hv))) > 200 or max(abs(min(tv)), abs(max(tv))) > 300:
                    continue
        # —— 通用抗操纵过滤 ——
        # 逐样本检查曲线相邻单日跳变: 被操纵/流动性极差的仙股(如 TWG 富原集团解禁日
        # 附近 +233%/-96%)会产生数十个百分点的单点跳变, 1个这样的样本即可让30只等权
        # 平均曲线出现 -12% 的假跳变。超过阈值的样本整体剔除(合股拆股类已有专门处理,
        # 这里对非合股拆股类生效, 阈值给得宽松以保留正常波动)。
        if max_step is not None:
            if max_abs_step(cur_curve, 0, len(cur_curve) - 1) > max_step:
                continue
        if ipo_first:
            # IPO 事件日之前本公司尚未上市交易: 强制把事件日(idx=PRE)之前全部置 None。
            # (真实IPO ei<=3, 通常前段本就无数据; 此处兜底防止个别源含上市前数据。)
            for k in range(PRE):
                cur_curve[k] = None
        curves.append(cur_curve)
        # 记录该样本明细(仅当通过上面全部过滤, 保证与曲线严格一一对应)
        sample_rows.append([code, mkt, dt, _st, _desc,
                            round(base, 4),
                            *[cur_curve[k] if 0 <= k < len(cur_curve) else None for k in _SAMP]])
    if not curves: return None, 0, []
    n = len(curves); avg = []
    for i in range(PRE + POST + 1):
        vals = [c[i] for c in curves if c[i] is not None]
        avg.append(round(sum(vals) / len(vals), 2) if vals else None)
    return avg, n, sample_rows

TYPE_SUBS = {
    'IPO': ['新股上市'],
    '入通': ['IPO新股入通','老股-市值上涨纳入','AH上市入通','美股双重上市入通','纳入港股通','剔除港股通','市值下跌剔除'],
    '老股东解禁': ['首发前股东/控股股东解禁','定增机构配售解禁','股权激励限售解禁','追加承诺股东解禁','多类限售股东解禁','其他限售股东解禁'],
    'IPO基石解禁': ['基石投资者配售解禁','IPO180天锁定期届满'],
    '配售股票': ['配售公告','配售完成','先旧后新配售','供股','增发/配股落地','增发/配股','增发注册'],
    '发行CB': ['可转债发行','可转债募集说明书','可转债发行完成','可转换债券发行'],
    '发行公开债': ['债券发行','债券发行完成','债券定价'],
    '合股拆股': ['拆股','合股','送转股'],
    '宣布特别股息': ['特别股息预案','特别股息公告','特别分红预案'],
    '派发特别股息': ['特别股息除息','特别分红实施'],
    '派息': ['现金分红除息','现金分红除权','以股代息','分红预案公告'],
    '业绩': ['年报业绩','中报业绩','一季报业绩','三季报业绩','业绩公告'],
}
MAX_SAMPLE = 60     # 单细分样本上限(原30): 行情缓存已覆盖全市场, 扩样降低单一异常样本权重
RECENT_POOL = 90
MKTS = ('a', 'hk', 'us')
def collect_samples(big, sub, mkt=None):
    """收集样本 (code, mkt, dt, desc, st, px)。mkt 指定则只取该市场。
    px: 发行价(仅IPO类有值), 用于 IPO 曲线以发行价为基准。"""
    pool = []
    seen = set()
    for code, v in EV.items():
        if mkt and v['mkt'] != mkt: continue
        for e in v['ev']:
            if e['t'] == big and e['st'] == sub:
                k = (code, v['mkt'], e['d'])
                if k in seen: continue
                seen.add(k)
                _px = (e.get('x') or {}).get('px')
                try: _px = float(_px) if _px else None
                except: _px = None
                pool.append((code, v['mkt'], e['d'], e.get('desc', ''), e.get('st', ''), _px))
    # 去重(键: 代码+市场+日期+desc), 保留 st 供股息修复判断是否除息日事件
    _dedup, _seen2 = [], set()
    for c, m, d, ds, st, px in pool:
        _k = (c, m, d, ds or '')
        if _k in _seen2: continue
        _seen2.add(_k)
        _dedup.append((c, m, d, ds or '', st or '', px))
    pool = _dedup
    # 排除观察窗口不完整的事件(发生不足100天, 后60交易日缺失)
    import datetime as _dt
    _cut = (_dt.date(2026, 12, 9) - _dt.timedelta(days=100)).isoformat()
    _ok = [p for p in pool if p[2] <= _cut]
    if len(_ok) >= MAX_SAMPLE:
        pool = _ok
    # 近5年口径: IPO 事件不限年份, 但抽样仅取 CUT5 之后(行情源覆盖得到)
    _recent5 = [p for p in pool if p[2] >= CUT5]
    if len(_recent5) >= MAX_SAMPLE:
        pool = _recent5
    # 按日期排序后在全区间均匀抽样, 避免只抽到最近几个月(样本代表性)
    # 注: 不再按行情缓存过滤——样本先定后由 prefetch_klines 拉取行情, 拉取失败的在 compute_curve 中自然剔除
    pool.sort(key=lambda p: p[2])
    if len(pool) > MAX_SAMPLE:
        step = len(pool) / MAX_SAMPLE
        pool = [pool[int(i * step)] for i in range(MAX_SAMPLE)]
    return pool

def build_curves(big, subs, mkt=None):
    """为某市场(或全市场)构建该大类的曲线字典 {'subs':{}, 'all':None}。"""
    res = {'subs': {}, 'all': None}
    all_samples = []
    fix = True
    drop_ex = (big == '合股拆股')
    div_fix = big in ('派息', '派发特别股息', '宣布特别股息')
    ipo_first = (big == 'IPO')
    ipo_px_base = (big == 'IPO')   # IPO 以发行价(打新成本)为基准, 反映打新真实收益
    # 通用抗操纵阈值: 相邻单日跳变 >60个百分点视为被操纵/数据错误样本剔除。
    # 合股拆股类经 repair_split_gaps 修复后机械跳变应已消失; 若仍残留 >60pp 跳变,
    # 说明比例不可核实的脏数据(如 港股 00136 F10标8.75合1但实际跳12.5倍), 同样剔除。
    max_step = 60.0
    # 先并行预热该大类全部样本的行情, 再逐条计算
    _all = []
    for sub in subs:
        _all.extend(collect_samples(big, sub, mkt))
    prefetch_klines(_all)
    for sub in subs:
        samples = collect_samples(big, sub, mkt)
        if not samples: continue
        curve, n, srows = compute_curve(samples, fix_split=fix, drop_extreme=drop_ex,
                                        div_fix=div_fix, ipo_first=ipo_first, max_step=max_step,
                                        ipo_px_base=ipo_px_base)
        if curve and n >= 3:
            res['subs'][sub] = {'n': n, 'curve': curve, 'samples': srows}
            all_samples.extend(samples)
    if all_samples:
        _seen = set(); _uniq = []
        for s in all_samples:
            k = (s[0], s[1], s[2])
            if k in _seen: continue
            _seen.add(k); _uniq.append(s)
        all_samples = _uniq
        if len(all_samples) > MAX_SAMPLE * 2:
            step = len(all_samples) / (MAX_SAMPLE * 2)
            all_samples = [all_samples[int(i * step)] for i in range(MAX_SAMPLE * 2)]
        curve, n, srows = compute_curve(all_samples, fix_split=fix, drop_extreme=drop_ex,
                                        div_fix=div_fix, ipo_first=ipo_first, max_step=max_step,
                                        ipo_px_base=ipo_px_base)
        if curve and n >= 3: res['all'] = {'n': n, 'curve': curve, 'samples': srows}
    return res

# 各类事件在每个市场的时间总数(用于标签显示), 以及全市场
EVENT_COUNTS = {}   # {big: {'all':n, 'a':n, 'hk':n, 'us':n}}
CURVES = {}         # 全市场(兼容旧前端)
CURVES_BY_MKT = {m: {} for m in MKTS}   # 分市场曲线
for big, subs in TYPE_SUBS.items():
    # 时间总数(不去重, 按事件条数)
    cnt = {'all': 0, 'a': 0, 'hk': 0, 'us': 0}
    for code, v in EV.items():
        for e in v['ev']:
            if e['t'] == big:
                cnt['all'] += 1
                if v['mkt'] in cnt: cnt[v['mkt']] += 1
    EVENT_COUNTS[big] = cnt
    CURVES[big] = build_curves(big, subs)
    for m in MKTS:
        CURVES_BY_MKT[m][big] = build_curves(big, subs, m)
    a = CURVES[big]['all']
    print(f'曲线 {big}: 细分={list(CURVES[big]["subs"].keys())}, all n={a["n"] if a else 0} | 事件数={cnt}', flush=True)

# 6. 入通复用参考站细分曲线(样本全) —— 入通仅港股, 同步到 hk 分市场数据
rt_curve = rt.get('curve', {})
if rt_curve.get('series'):
    subs_map = {'ipo':'IPO新股入通','old':'老股-市值上涨纳入','ah':'AH上市入通','usdual':'美股双重上市入通','exit':'剔除港股通'}
    for key, sub in subs_map.items():
        sv = rt_curve['series'].get(key)
        if sv:
            CURVES['入通']['subs'][sub] = {'n': sv['n'], 'curve': sv['curve']}
            CURVES_BY_MKT['hk']['入通']['subs'][sub] = {'n': sv['n'], 'curve': sv['curve']}
    allin = rt_curve['series'].get('allin')
    if allin:
        CURVES['入通']['all'] = {'n': allin['n'], 'curve': allin['curve']}
        CURVES_BY_MKT['hk']['入通']['all'] = {'n': allin['n'], 'curve': allin['curve']}

# ================= 6.5 股本变动真实比例表(不受5年限制, 供前端校正前复权跳空) ================
# 行情源(尤其腾讯兜底对美股返回不复权day)在拆股/合股日存在机械跳空。
# 这里汇总所有历史股本变动的真实比例(来自公司行动/F10拆股记录), 不猜测、按真实数据校正。
SPLIT_ADJUST = {}   # code -> {date: {'f':factor, 'st':sub, 'ratio':原始比例, 'desc':描述}}
def _add_split_adj(code, d, st, ratio, desc):
    if not code or not d or len(d) < 8: return
    e = {'st': st, 'desc': str(desc or ''), 'x': {'ratio': ratio} if ratio not in (None, '') else {}}
    f = split_factor_of(e)
    if not f or f <= 0: return
    SPLIT_ADJUST.setdefault(code, {})[d] = {'f': round(f, 6), 'st': st,
        'ratio': str(ratio) if ratio not in (None, '') else '', 'desc': str(desc or '')[:80]}

# 美股拆股: events_extra.json(全历史, 含 AAPL 2020-08-31 1:4 等)
for code, rows in ((globals().get('ex') or {}).get('us') or {}).items():
    for e in rows:
        if e.get('t') == '合股拆股':
            _add_split_adj(code, e['d'], e.get('st', ''), (e.get('x') or {}).get('ratio'), e.get('desc'))
# 港股/A股公司行动: equity_actions.json
_eq = load(BASE + 'equity_actions.json') if 'BASE' in dir() else None
if _eq:
    for code, v in _eq.get('d', {}).items():
        for e in v.get('e', []):
            if len(e) < 3: continue
            dt, cat, label = e[0], e[1], e[2]
            ratio = e[4] if len(e) > 4 else None
            if cat == 'split': _add_split_adj(code, dt, '拆股', ratio, label)
            elif cat == 'consolidate': _add_split_adj(code, dt, '合股', ratio, label)
            elif cat == '红股发行(转增)': _add_split_adj(code, dt, '送转股', ratio, label)
# 额外送转数据 extra.json
if 'extra_d' in dir():
    for code, v in extra_d.get('d', {}).items():
        for b in v.get('b', []):
            if isinstance(b, (list, tuple)) and len(b) >= 2:
                _add_split_adj(code, b[0], '送转股', None, b[1])
# 已注入 EV 的合股拆股(确保近5年的也纳入)
for code, v in EV.items():
    for e in v['ev']:
        if e['t'] == '合股拆股':
            _add_split_adj(code, e['d'], e['st'], (e.get('x') or {}).get('ratio'), e.get('desc'))
print(f'股本变动真实比例表: {len(SPLIT_ADJUST)} 只, {sum(len(v) for v in SPLIT_ADJUST.values())} 条', flush=True)

# ================= 7. 生成 data.js =================
OUT = {
    'asof': ASOF,
    'names': {c: v['n'] for c, v in NAMES.items()},
    'markets': {c: v['mkt'] for c, v in NAMES.items()},
    'usSuffix': US_SUFFIX,
    'events': EV,
    'splitAdjust': SPLIT_ADJUST,
    'curves': CURVES,
    'curvesByMkt': CURVES_BY_MKT,
    'eventCounts': EVENT_COUNTS,
    'markets3': list(MKTS),
    'curveX': list(range(-PRE, POST + 1)),
    'types': ['IPO','入通','老股东解禁','IPO基石解禁','配售股票','发行CB','发行公开债','合股拆股','宣布特别股息','派发特别股息','派息','业绩','指定日期'],
    'typeOrder': ['IPO','入通','老股东解禁','IPO基石解禁','配售股票','发行CB','发行公开债','合股拆股','宣布特别股息','派发特别股息','派息','业绩','指定日期'],
}
OUT['analysis'] = {
 'IPO': '新股上市首日波动剧烈：A股受涨跌幅限制与打新情绪驱动，常见连续涨停或高开回落（注册制前5日无涨跌停）；港股/美股首日定价更依赖基本面与市场情绪。本图以发行价（打新成本）为基准（A股/美股/港股发行价来自东财 F10 发行资料，覆盖率约90%+；个别无发行价样本退以上市首日收盘为基准），事件日（上市首日）显示首日涨幅，反映"打新并持有"的真实收益。发行价基准下A股首日平均涨幅明显，随后30—60日多回归基本面，港股/美股破发与炒作并存，需关注募资用途与限售安排。',
 '入通': '纳入港股通（深港通/沪港通）后南向资金可直接买入，带来增量流动性与估值重塑。IPO新股入通前30日平均大涨（炒预期），入通后60日多回落（利好兑现）；老股市值上涨纳入相对平稳；A+H与美股双重上市受跨市场联动影响。剔除时点常见被动资金撤离压力。已剔除因公司改名、合股换码等造成的技术性反复进出。',
 '老股东解禁': '限售股解禁增加供给形成潜在抛压，实际影响取决于股东结构、解禁比例、股价与成本价差及减持意愿。首发前股东、定增机构、股权激励对象动机不同：财务投资者解禁后减持概率更高，控股股东通常更稳定。解禁≠减持，需结合大宗交易与减持公告跟踪。',
 'IPO基石解禁': 'IPO 基石/锁定期股东解禁：港股基石投资者通常有6个月禁售期，美股 IPO 后常有180天锁定期（lock-up），期满后配售股份、早期股东与员工可自由卖出。解禁前后常见获利了结与供给冲击，股价远高于发行价时抛压更明显；但港股基石多为机构长线资金，解禁后未必立即抛售，实际需求取决于股东结构与市场情绪，解禁≠立即减持。美股事件日按上市日+180天推算。',
 '配售股票': '配售/增发（含港股配售新股、先旧后新、供股，A股向特定对象发行/配股，美股增发注册S-3）通过新增股份融资，会稀释每股收益与股权。折价幅度、配售规模与认购方质量是关键：大幅折价或大股东减持式配售常压制短期股价，引入战略投资者则可能被解读为正面。事件日取配售公告/完成公告披露日， subdivided 标签区分公告、完成、先旧后新、供股与增发落地等阶段。',
 '发行CB': '可转换债券（A股可转债、港股/美股可换股债券）是附带转股权的债务融资，票息低、稀释渐进。发行公告日常传递再融资与项目扩张信号，市场反应取决于募资用途、转股价溢价与正股估值；转股压力在未来形成潜在供给。事件日取发行日/发行结果或募集说明书披露日（A股发行日来自东财CB发行数据，与公告交叉校验）。',
 '发行公开债': '发行公司债/企业债/中期票据等公开债务融资补充流动性、优化债务结构，本身不稀释股权。事件反应多为中性偏正面（融资落地、利率下行），但需关注发行规模、票面利率、期限与资产负债率变化；金融与地产股发债较为频繁。事件日取发行/定价/完成公告披露日，已剔除付息、兑付、跟踪评级、转股进展等噪声公告。',
 '合股拆股': '拆股（如1拆5）降低每股价格、提升流动性，合股（如5合1）提高每股价格，均不改变公司市值与基本面。A股/港股/美股三地送转股统一口径：送红股、资本公积转增、以及「10送8股转12股派39.74元」等混合方案中的送转部分，本质同为股本拆分（如10转4=1拆1.4），一律从「派息」改判并入本类，细分标签为「送转股」，与拆股/合股同口径；美股本就无独立股票送股类型，其股本拆分即拆股/合股。事件日本身对基本面无影响，但市场常解读为管理层信号。注意：行情源的前复权对部分送转/资本重组式拆合股未做还原，本页已按事件比例（含混合送转合计）逐日校正机械跳空，曲线连续可比。',
 '宣布特别股息': '特别股息（非常规高额分红）传递现金流充裕、盈利稳健或股东回报意愿强的信号，公告日常有正面反应。需关注股息来源（经营现金流 vs 一次性资产处置）、可持续性及税务影响。',
 '派发特别股息': '除权除息日股价按派息金额机械下调，并非真实下跌。特别股息派发后关注填权行情。本页股价为前复权，已还原除权缺口。',
 '派息': '现金分红除权日股价按每股股息下调属正常技术调整；稳定分红反映盈利质量。常规分红看股息率与派息比率（30%—70%稳健）。送红股/转增及混合方案中的送转部分等股本拆分不产生现金流出，三地统一归入「合股拆股」大类（细分：送转股），不在此处重复统计。本页股价已前复权，除息跳空已还原。',
 '业绩': '财报公布是股价重要催化：超预期（营收/净利/指引）通常上涨，不及预期下跌。年报（12月）、中报（6月）、季报（3/9月）重要性依次递减，市场更关注同比增速、环比趋势、毛利率与未来指引。美股财报逐期从 SEC EDGAR 8-K 2.02 核实真实发布日与时刻，统一换算北京时间并据此判定盘前/盘后（盘后以事件当日收盘为0、次日反应；盘前/盘中以前一日收盘为0、当日反应）；港股公告时间来自港交所披露易；无法核实的历史时段不猜测、标注未知。',
 '指定日期': '自定义日期：以任意指定日为事件点，观察前后股价（前复权）与成交量走势，可复盘重大新闻、政策或自建事件研究。',
}
os.makedirs('/workspace/events', exist_ok=True)
with open('/workspace/events/data.js', 'w', encoding='utf-8') as fh:
    fh.write('window.EVENT_DATA = ')
    json.dump(OUT, fh, ensure_ascii=False, separators=(',', ':'))
    fh.write(';\n')
save_json(US_SUFFIX, ART + '/us_suffix.json')
print('数据已生成:', os.path.getsize('/workspace/events/data.js'), 'bytes', flush=True)
