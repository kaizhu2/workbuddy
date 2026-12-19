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
import sys as _sys
if ART not in _sys.path: _sys.path.insert(0, ART)   # 使 us_popular 等辅助模块可导入(不依赖 cwd)
CACHE = ART + '/kline_cache_qfq'   # 新复权缓存
os.makedirs(CACHE, exist_ok=True)
CACHE_OLD = ART + '/kline_cache'
# 负缓存: 已确认取不到行情的 (mkt:code) -> 到期日(YYYY-MM-DD), 7天内不再重复请求。
# 港股 GEM/人民币柜台/已退市等代码本就没有行情, 每次重试都会拖慢构建。
NEG_CACHE = ART + '/kline_neg.json'
NEG = {}
if os.path.exists(NEG_CACHE):
    try: NEG = load(NEG_CACHE)
    except: NEG = {}

ASOF = (__import__('datetime').datetime.now(__import__('datetime').timezone(__import__('datetime').timedelta(hours=8)))).strftime('%Y-%m-%d')
# 所有行情抓取/样本截止均以此为准(避免历史硬编码导致研究曲线冻结在旧日期)
import datetime as _dt0
ASOF_D = _dt0.date(*map(int, ASOF.split('-')))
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

# 全量标的池(announcement/data/universe.json, asof 最新): 港股 3179 / 美股 263 / A股 1500,
# 带最新总市值 mc(亿, 本币)。此前事件页标的池仅来自 lockup/index.json(港股 260 只),
# 导致新上市/池外标的(如 06880 MOMENTA-W)既无 IPO 也无业绩事件、且搜索不到。
# 这里将全量标的并入索引, 并把市值作为后续"市值分类"的主数据源。
UNIV_MC = {}    # code -> 总市值(亿, 本币)
_n_univ = 0
try:
    _uni = load(REPO + '/announcement/data/universe.json')
    for _k, _mk in (('A', 'a'), ('HK', 'hk'), ('US', 'us')):
        for _r in _uni[_k]['all']:
            _c = _r['c']
            if _c not in NAMES:
                NAMES[_c] = {'n': _r.get('n') or _c, 'mkt': _mk}
                _n_univ += 1
            try:
                _mc = float(_r.get('mc') or 0)
                if _mc > 0: UNIV_MC[_c] = _mc
            except: pass
    print(f'补充全量标的池(universe) {_n_univ} 只, 市值 {len(UNIV_MC)} 只', flush=True)
except Exception as _e:
    print('universe 载入失败:', _e, flush=True)

# 市值补充来源(technical panel 港股 / nasdaq screener 美股), 仅补齐 universe 缺失项
try:
    _mc2 = load(ART + '/mc_map.json')
    _n2 = 0
    for _c, _v in _mc2.items():
        if _c in NAMES and _c not in UNIV_MC:
            UNIV_MC[_c] = _v; _n2 += 1
    print(f'市值补充 {_n2} 只, 合计 {len(UNIV_MC)} 只', flush=True)
except Exception as _e:
    print('mc_map 载入失败:', _e, flush=True)

# 股本(万股): 个别无市值来源的标的用 股本×最新收盘 估算总市值
SHARES = {}
for _f in ['a.json', 'hk.json', 'us.json']:
    try: _dd = load(BASE + _f)
    except: continue
    if isinstance(_dd.get('d'), dict): _dd = _dd['d']
    for _c, _v in _dd.items():
        if isinstance(_v, dict) and _v.get('ts'):
            try: SHARES[_c] = float(_v['ts'])
            except: pass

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
    end = ASOF_D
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
    end = ASOF_D; begin = end.replace(year=end.year - 2)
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
    if NEG.get(key, '') >= time.strftime('%Y-%m-%d'): return []   # 负缓存命中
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
        save_json(rows, cf)   # 仅缓存有效结果
    elif not WAF_BLOCKED:
        import datetime as _dt2
        NEG[key] = (_dt2.date.today() + _dt2.timedelta(days=7)).isoformat()   # 负缓存7天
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
    # —— IPO 细分统一: 旧数据/美股events_extra 的「新股上市」并入「IPO上市」 ——
    # 港股 IPO 再按 AH上市 / 美股双重上市 拆分, 三地普通IPO同用「IPO上市」口径。
    if t == 'IPO' and st == '新股上市': st = 'IPO上市'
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
# —— 港股 IPO 细分: IPO上市 / AH上市(A股同名公司, 且A股上市在先) / 美股双重上市(中概股ADR) ——
# 需求: 港股IPO里混着大量"A股公司来港二次上市"与"中概股回港双重上市", 打新收益特征差异大,
# 需拆开看。AH识别用名称归一化匹配A股(去 -W/-SW/-S/-B 等同股不同权/第二上市后缀),
# 并用 A股上市日 校验(必须A股先上市, 否则如建行2005年H股IPO时并非A+H);
# 美股双重上市用 CN_CONCEPT(17只中概股港股↔ADR) 直接命中。
_A_IPO_DATE = {}
try:
    for _c, _v in load(ART + '/a_ipo.json').items():
        if isinstance(_v, dict) and _v.get('d'): _A_IPO_DATE[_c] = _v['d']
except Exception as _e:
    print('a_ipo.json 载入失败:', _e, flush=True)

def _ipo_norm(s):
    s = str(s or '').strip()
    for _a, _b in (('（', '('), ('）', ')'), ('－', '-'), ('—', '-'), ('–', '-'), ('　', '')):
        s = s.replace(_a, _b)
    s = re.sub(r'\(.*?\)', '', s)
    s = re.sub(r'-(W|SW|S|B|R|Z|SB|WR|WS)$', '', s, flags=re.I)
    return s.replace(' ', '').replace('　', '').upper()

_A_BY_NAME = {}
for _c, _v in NAMES.items():
    if _v['mkt'] == 'a':
        _n = _ipo_norm(_v['n'])
        if _n: _A_BY_NAME.setdefault(_n, _c)

def hk_ipo_sub(code, dt):
    """港股IPO事件细分: 美股双重上市 > AH上市 > IPO上市"""
    if code in CN_CONCEPT: return '美股双重上市'
    _nm = (NAMES.get(code) or {}).get('n') or ''
    _ac = _A_BY_NAME.get(_ipo_norm(_nm))
    if _ac and _A_IPO_DATE.get(_ac, '9999') <= dt: return 'AH上市'
    return 'IPO上市'

n_hkpx = 0
for code, v in eq.get('d', {}).items():
    for e in v.get('e', []):
        if len(e) < 3: continue
        dt, cat, label = e[0], e[1], e[2]
        if cat == '新股上市':
            _px = None
            _mkt = (NAMES.get(code) or {}).get('mkt')
            if _mkt == 'hk':
                _rec = hk_ipo_px.get(code) or {}
                _px = _rec.get('px')
                # 发行价口径校验: 东财上市日与事件日差>30天时可能是换码/再次上市, 不采用
                if _px and _rec.get('d'):
                    try:
                        import datetime as _ddt
                        _gap = abs((_ddt.date.fromisoformat(dt) - _ddt.date.fromisoformat(_rec['d'])).days)
                        if _gap > 30: _px = None
                    except: pass
            _sub = hk_ipo_sub(code, dt) if _mkt == 'hk' else 'IPO上市'
            if _px:
                add_ev(code, dt, 'IPO', _sub,
                       str(label) + f' · 发行价 {_px} 港元', {'px': _px}, no_cut=True)
                n_hkpx += 1
            else:
                add_ev(code, dt, 'IPO', _sub, str(label) if isinstance(label, str) else '新股上市', no_cut=True)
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

# 3.2b 全量港股 IPO 补齐: 标的池扩到 announcement universe 后, 池外新上市标的
# (如 06880 MOMENTA-W, 2026-07-08 上市) 在 equity_actions.json 里没有"新股上市"记录,
# 用东财 F10 上市日/发行价补齐。IPO 与 A股同口径覆盖上市以来全历史(no_cut),
# 便于个股详情展示上市日; 曲线样本仍只取最近30个有效样本, 不受老股影响。
n_hk_ipo_add = 0
for code, rec in hk_ipo_px.items():
    if (NAMES.get(code) or {}).get('mkt') != 'hk': continue
    d0 = (rec or {}).get('d')
    if not d0: continue
    if any(x['t'] == 'IPO' for x in EV.get(code, {}).get('ev', [])): continue
    px = (rec or {}).get('px')
    desc = '港股新股上市' + (f' · 发行价 {px} 港元' if px else '')
    add_ev(code, d0, 'IPO', hk_ipo_sub(code, d0), desc, {'px': px} if px else None, no_cut=True)
    n_hk_ipo_add += 1
print(f'全量港股IPO补齐: {n_hk_ipo_add} 条', flush=True)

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
    # 入通属机械生效型事件(有确切生效日), 不受5年窗口限制: 历史入通对个股查询仍有价值。
    # 研究曲线另有 ASOF-100天 窗口独立约束, 故此处放宽不会污染近5年平均走势。
    add_ev(code, dt, '入通', st, f"港股通标的{tz}（生效日 {dt}）", no_cut=True)

# 3.3a 港股通开通首批名单: 补齐"长期在册、从未触发调整"的老牌标的入通事件。
# 深交所调整记录(szse_all.json)仅记录调入/调出, 老牌标的(如 00148 建滔集团)在
# 深港通开通(2016-12-05)时即纳入首批417只, 此后从未调整, 故不会出现在调整记录中,
# 导致个股查询缺失「入通」事件。这里用深交所官方《深港通下港股通股票名单》(2016-12-02
# 公告、2016-12-05 生效, 417只)补齐: 仅对"当前仍在册 + 无任何入通事件 + 在首批名单"
# 的标的补一条, 日期为官方生效日, Desc 明确标注来源, 不使用推定日期。
HK_INIT_2016_DT = '2016-12-05'
hk_init_2016 = []
_p_init = ART + '/hk_connect_initial_2016.json'
if not os.path.exists(_p_init):
    _p_init = REPO + '/events/hk_connect_initial_2016.json'  # 随项目持久化的副本
if os.path.exists(_p_init):
    try: hk_init_2016 = load(_p_init)
    except Exception: hk_init_2016 = []
_cur_list = []
_p_cur = ART + '/szse_current_list.json'
if not os.path.exists(_p_cur):
    _p_cur = REPO + '/events/szse_current_list.json'
if os.path.exists(_p_cur):
    try: _cur_list = [r.get('zqdm') for r in load(_p_cur)]
    except Exception: _cur_list = []
_cur_set = set(_cur_list)
_init_set = set(hk_init_2016)
_n_init_added = 0
for _code in sorted(_init_set & _cur_set):
    # 已在 EV 中有任何入通事件的跳过(深交所调整记录已覆盖)
    if any(e['t'] == '入通' for e in EV.get(_code, {}).get('ev', [])): continue
    if _code not in NAMES:
        _nm = next((r.get('zqjc') for r in _cur_list if r.get('zqdm') == _code), _code)
        NAMES[_code] = {'n': _nm, 'mkt': 'hk'}
    add_ev(_code, HK_INIT_2016_DT, '入通', '纳入港股通',
           f"深港通开通首批港股通标的（2016-12-05 生效）", no_cut=True)
    _n_init_added += 1
print(f'港股通首批名单补齐入通事件: {_n_init_added} 只(深港通2016-12-05)', flush=True)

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
               {'pre': pe.get('入通前30日涨幅%'), 'post': pe.get('入通后60日涨幅%')}, no_cut=True)

# 3.4 派息/特别股息: 东财A股分红全市场(分页拉取近5年, 大幅扩充样本)
def fetch_em_dividend_all(retries=2):
    """东财分红明细全市场分页(除息日>=CUT5), 返回 {code: [rows]}"""
    url_tpl = ('https://datacenter-web.eastmoney.com/api/data/v1/get?'
               'reportName=RPT_SHAREBONUS_DET&columns=ALL'
               '&filter=(EX_DIVIDEND_DATE%3E%3D%27' + CUT5 + '%27)'
               '&pageSize=500&pageNumber={p}&sortColumns=EX_DIVIDEND_DATE&sortTypes=-1')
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
            add_ev(code, notice, '宣布特别股息', '特别分红预案', f"分红预案: {plan}", {'tm': '盘前'})
            add_ev(code, ex, '派发特别股息', '特别分红实施', f"除权除息: {plan}", {'tm': '盘前'})
        else:
            add_ev(code, ex, '派息', '现金分红除权', f"除权除息: {plan}", {'tm': '盘前'})
        if notice and notice != ex:
            add_ev(code, notice, '派息', '分红预案公告', f"分红预案: {plan}", {'tm': '盘前'})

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
            # A股法定公告日(NOTICE_DATE)为前一日盘后提交、次日法定披露, 当日开盘即反应 -> 盘前口径
            add_ev(code, dt, '业绩', sub, desc, {'tm': '盘前'})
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

# 港交所披露易里「中期報告 / 年度報告 / 季度報告」是业绩公告之后另行刊发的完整报告文档
# (通常晚 1 个月左右), 不是新的业绩事件。若同一标的已有业绩公告(業績公告/業績公佈),
# 则剔除这些报告文档行, 避免同一报告期出现两次"业绩"、污染曲线与事件数;
# 少数只挂报告文档的标的(299 只)保留, 并按标题修正报告期类型。
def _hk_earn_clean(rows):
    def _is_doc(t):
        return bool(re.search(r'(中期報告|年度報告|季度報告|半年度報告)', t)) and ('業績' not in t)
    keep = [r for r in rows if not _is_doc(str(r.get('title') or ''))]
    if keep: return keep
    out = []
    for r in rows:
        t = str(r.get('title') or '')
        y = None
        m = re.search(r'(20\d{2})', t)
        if m: y = int(m.group(1))
        else:
            m = re.search(r'[二贰]零[二贰]([零一二三四五六七八九])', t)
            if m: y = 2020 + '零一二三四五六七八九'.index(m.group(1))
        r2 = dict(r)
        if y:
            if '中期報告' in t or '半年度' in t:
                r2['sub'] = '中报业绩'; r2['rd'] = f'{y}-06-30'
            elif '年度報告' in t:
                r2['sub'] = '年报业绩'; r2['rd'] = f'{y - 1}-12-31'
            elif '第三季度' in t or '三季度' in t:
                r2['sub'] = '三季报业绩'; r2['rd'] = f'{y}-09-30'
            elif '第一季度' in t or '一季度' in t:
                r2['sub'] = '一季报业绩'; r2['rd'] = f'{y}-03-31'
        out.append(r2)
    return out

hn_path = ART + '/earnings_hk_us.json'
if os.path.exists(hn_path):
    hn = None
    for _a in range(4):
        try: hn = load(hn_path); break
        except Exception: time.sleep(1)
    if hn is None:
        print('警告: earnings_hk_us.json 读取失败(可能正在写入), 跳过', flush=True); hn = {}
    for code, rows in (hn.get('hk') or {}).items():
        add_earn_rows(code, _hk_earn_clean(rows))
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
# 供股拆分: 公告驱动, 用标题把原「供股」细分为「宣布供股」(首次建议)与「正式供股」(结果/实施/章程)
# 过滤与供股实质无关的程序性噪声公告(代表委任表格/股东大会通告/借款/股份保证等)
_RIGHTS_NOISE = re.compile(r'代表委任|委任代表|股东周年大会|股东特别大会|股东大会|股东借款|提供股份保证|担保')
_DEF_sup = re.compile(r'(结果|章程|暂定配额|配发|接纳|未获认购|补缴|开始缴款|缴款|除权|除净|供股股份上市)')
def _rights_sub(desc):
    s = str(desc or '')
    if _RIGHTS_NOISE.search(s): return None          # 噪声, 不生成供股事件
    if _DEF_sup.search(s): return '正式供股'
    return '宣布供股'
if os.path.exists(fin_path):
    fin = load(fin_path)
    n_fin = 0
    for code, rows in fin.items():
        for e in rows:
            t = e.get('t',''); st = e.get('st',''); desc = e.get('desc','')
            if t == '配售股票' and st == '配售完成': continue   # 需求: 删除「配售完成」
            if t == '配售股票' and st == '供股':
                st = _rights_sub(desc)
                if not st: continue                              # 供股噪声公告, 跳过
            add_ev(code, e['d'], t, st, desc, e.get('x'))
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
        add_ev(code, d0, 'IPO', 'IPO上市', desc, {'px': px} if px else None, no_cut=True)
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
    # 1) 收集ADR业绩事件, 若有 UTC 精确发布时间则按 HKT(UTC+8) 换算港股交易日与时段
    #    例: 中概股多在美东盘前 06:30 ET (= 北京/香港 18:30 HKT, 港股盘后) 发布, 港股应于次日反应
    adr_earn = []
    if adr in EV:
        for e in EV[adr]['ev']:
            if e['t'] != '业绩': continue
            e2 = dict(e)
            x2 = dict(e.get('x') or {})
            utc_s = x2.get('utc')
            if utc_s and len(utc_s) >= 19:
                try:
                    dt_u = _dt0.datetime.strptime(utc_s[:19], '%Y-%m-%dT%H:%M:%S')
                    dt_hk = dt_u + _dt0.timedelta(hours=8)
                    e2['d'] = dt_hk.strftime('%Y-%m-%d')
                    mins_hk = dt_hk.hour * 60 + dt_hk.minute
                    x2['tm'] = '盘前' if mins_hk < 570 else ('盘中' if mins_hk < 960 else '盘后')
                    e2['x'] = x2
                except Exception:
                    pass
            elif x2.get('tm') == '盘前':
                # 无精确 UTC 但美股标注盘前 -> 对港股而言通常是当日傍晚盘后
                x2['tm'] = '盘后'
                e2['x'] = x2
            adr_earn.append(e2)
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

# ================= 3.6 大股东增持/减持事件 (A股东财 / 港股HKEX DI / 美股SEC Form4) ================
# 拆为「大股东增持」「大股东减持」两个独立大类(原「大股东增减持」按 st 归一)。
# 港股: HKEX DI 全量抓取(近5年, 覆盖全部港股), 系统性修复原 feed 近1年覆盖不足问题(如 01888)。
# 事件 x.tm 来自公告时段(美股Form4为盘后申报, 盘后口径 -> 次一交易日反应)。
def _holder_big(e):
    t = e.get('t',''); st = e.get('st','')
    if t in ('大股东增持','大股东减持'): return t
    if st == '增持': return '大股东增持'
    if st == '减持': return '大股东减持'
    if '增持' in t: return '大股东增持'
    if '减持' in t: return '大股东减持'
    return '大股东增持'
n_holder = 0
for _hf in ('holder_change_a.json', 'holder_change_hk.json', 'holder_change_hk_di.json', 'holder_change_us.json'):
    _hp = ART + '/' + _hf
    if not os.path.exists(_hp): continue
    try: _hd = load(_hp)
    except Exception as _e:
        print(f'{_hf} 读取失败: {_e}', flush=True); continue
    for code, rows in _hd.items():
        for e in rows:
            add_ev(code, e['d'], _holder_big(e), e.get('st',''), e.get('desc',''), e.get('x'))
            n_holder += 1
print(f'大股东增持/减持事件: {n_holder} 条', flush=True)

# 港股 HKEX DI 与 feed 增减持重复: 同一 (code,date,方向) 去重, 优先保留 DI(带精确来源)
# 去重在下方统一去重步骤按 (d,t,st) 生效。

# ================= 3.6b 宣布回购计划事件 (announcement feed) =================
_bb_path = ART + '/buyback_plan.json'
n_bb = 0
if os.path.exists(_bb_path):
    try: _bb = load(_bb_path)
    except Exception: _bb = {}
    for code, rows in (_bb or {}).items():
        for e in rows:
            add_ev(code, e['d'], e.get('t','宣布回购计划'), e.get('st',''), e.get('desc',''), e.get('x'))
            n_bb += 1
print(f'宣布回购计划事件: {n_bb} 条', flush=True)

# ================= 3.6c 回购事件 (实际回购执行: A股进展/首次/完成/注销, 港股翌日披露报表购回, 美股SEC回购8-K) ================
# 与「宣布回购计划」(方案/预案首次宣布)区分: 本类为实际回购执行动作。
# 只进个股事件列表, 不进近5年平均走势研究(不在 TYPE_SUBS 中登记 -> 不生成曲线)。
_rb_path = ART + '/buyback_exec.json'
n_rb = 0
if os.path.exists(_rb_path):
    try: _rb = load(_rb_path)
    except Exception: _rb = {}
    for code, rows in (_rb or {}).items():
        for e in rows:
            add_ev(code, e['d'], '回购', e.get('st',''), e.get('desc',''), e.get('x'))
            n_rb += 1
print(f'回购执行事件: {n_rb} 条', flush=True)

# ================= 3.6d 减持其他公司事件 (出售所持其他公司股票/参股股权) =================
# 与「大股东减持」(大股东卖本公司股份)区分: 本类主体是上市公司自身/子公司,
# 客体是其持有的其他公司股份/股票资产/参股股权(财务投资减持), 信号含义不同。
# 只进个股事件列表: 不登记 TYPE_SUBS(不生成曲线) + 列入 researchExclude(研究区不显示)。
_ro_path = ART + '/reduce_other_company.json'
if not os.path.exists(_ro_path):
    _ro_path = REPO + '/events/reduce_other_company.json'  # 随项目持久化的副本
n_ro = 0
if os.path.exists(_ro_path):
    try: _ro = load(_ro_path)
    except Exception: _ro = {}
    for code, rows in (_ro or {}).items():
        for e in rows:
            # no_cut=True: 该类为近1年公告流抽取, 不受5年窗口过滤, 全保留供个股查询
            add_ev(code, e['d'], '减持其他公司', e.get('st',''), e.get('desc',''), e.get('x'), no_cut=True)
            n_ro += 1
print(f'减持其他公司事件: {n_ro} 条', flush=True)

# ================= 3.6e 增持其他公司事件 (增持/收购/增资其他公司股权) =================
# 与「大股东增持」(大股东买本公司股份)区分: 本类主体是上市公司自身/子公司,
# 客体是其他公司股份/股权/股票资产(增资、收购控股权、受让参股股权等), 信号含义不同。
# 规则与「减持其他公司」对称; 只进个股事件列表: 不登记 TYPE_SUBS + 列入 researchExclude。
_io_path = ART + '/increase_other_company.json'
if not os.path.exists(_io_path):
    _io_path = REPO + '/events/increase_other_company.json'  # 随项目持久化的副本
n_io = 0
if os.path.exists(_io_path):
    try: _io = load(_io_path)
    except Exception: _io = {}
    for code, rows in (_io or {}).items():
        for e in rows:
            # no_cut=True: 该类为近1年公告流抽取, 不受5年窗口过滤, 全保留供个股查询
            add_ev(code, e['d'], '增持其他公司', e.get('st',''), e.get('desc',''), e.get('x'), no_cut=True)
            n_io += 1
print(f'增持其他公司事件: {n_io} 条', flush=True)

# ================= 3.6f 收购要约其他公司 (本公司/子公司向其他公司发起要约收购) ==========
# 只进个股事件列表: 不登记 TYPE_SUBS + 列入 researchExclude。
_fa_path = ART + '/offer_acquire_other.json'
if not os.path.exists(_fa_path):
    _fa_path = REPO + '/events/offer_acquire_other.json'
n_fa = 0
if os.path.exists(_fa_path):
    try: _fa = load(_fa_path)
    except Exception: _fa = {}
    for code, rows in (_fa or {}).items():
        for e in rows:
            add_ev(code, e['d'], '收购要约其他公司', e.get('st',''), e.get('desc',''), e.get('x'), no_cut=True)
            n_fa += 1
print(f'收购要约其他公司事件: {n_fa} 条', flush=True)

# ================= 3.6g 被其他公司要约收购 (本公司作为标的被要约方收购) ==========
# 【进研究区】: 登记 TYPE_SUBS(生成平均走势曲线) + 不列入 researchExclude。
_fb_path = ART + '/offer_be_acquired.json'
if not os.path.exists(_fb_path):
    _fb_path = REPO + '/events/offer_be_acquired.json'
n_fb = 0
if os.path.exists(_fb_path):
    try: _fb = load(_fb_path)
    except Exception: _fb = {}
    for code, rows in (_fb or {}).items():
        for e in rows:
            add_ev(code, e['d'], '被其他公司要约收购', e.get('st',''), e.get('desc',''), e.get('x'), no_cut=True)
            n_fb += 1
print(f'被其他公司要约收购事件: {n_fb} 条', flush=True)

# ================= 3.6h 股权激励/员工持股 (仅个股查询, 不进研究) ==========
_ei_path = ART + '/equity_incentive.json'
if not os.path.exists(_ei_path):
    _ei_path = REPO + '/events/equity_incentive.json'
n_ei = 0
if os.path.exists(_ei_path):
    try: _ei = load(_ei_path)
    except Exception: _ei = {}
    for code, rows in (_ei or {}).items():
        for e in rows:
            add_ev(code, e['d'], '股权激励/员工持股', e.get('st',''), e.get('desc',''), e.get('x'), no_cut=True)
            n_ei += 1
print(f'股权激励/员工持股事件: {n_ei} 条', flush=True)

# ================= 3.6i 业绩预告/盈喜盈警 (进研究区) ==========
_ep_path = ART + '/earnings_preannounce.json'
if not os.path.exists(_ep_path):
    _ep_path = REPO + '/events/earnings_preannounce.json'
n_ep = 0
if os.path.exists(_ep_path):
    try: _ep = load(_ep_path)
    except Exception: _ep = {}
    for code, rows in (_ep or {}).items():
        for e in rows:
            add_ev(code, e['d'], '业绩预告/盈喜盈警', e.get('st',''), e.get('desc',''), e.get('x'), no_cut=True)
            n_ep += 1
print(f'业绩预告/盈喜盈警事件: {n_ep} 条', flush=True)

# ================= 3.6j 控制权变更 (进研究区) ==========
_cc_path = ART + '/control_change.json'
if not os.path.exists(_cc_path):
    _cc_path = REPO + '/events/control_change.json'
n_cc = 0
if os.path.exists(_cc_path):
    try: _cc = load(_cc_path)
    except Exception: _cc = {}
    for code, rows in (_cc or {}).items():
        for e in rows:
            add_ev(code, e['d'], '控制权变更', e.get('st',''), e.get('desc',''), e.get('x'), no_cut=True)
            n_cc += 1
print(f'控制权变更事件: {n_cc} 条', flush=True)

# ================= 3.6k 指数纳入/剔除 (进研究区, 指数公司官方调样数据) ==========
# 数据来自中证指数公司/上交所官方定期调样公告附件PDF(完整调入调出名单+公告日+生效日)
# 及新浪指数成分纳入日期。四类: 指数-宣布纳入/指数-真实纳入/指数-宣布剔除/指数-正式剔除
INDEX_TS = ['指数-宣布纳入','指数-真实纳入','指数-宣布剔除','指数-正式剔除']
_idx_path = ART + '/index_events.json'
if not os.path.exists(_idx_path):
    _idx_path = REPO + '/events/index_events.json'
n_idx = 0
if os.path.exists(_idx_path):
    try: _idx = load(_idx_path)
    except Exception: _idx = {}
    for code, rows in (_idx or {}).items():
        for e in rows:
            t = e.get('t')
            if t not in INDEX_TS: continue
            add_ev(code, e['d'], t, e.get('st',''), e.get('desc',''), e.get('x'), no_cut=True)
            n_idx += 1
print(f'指数纳入/剔除事件: {n_idx} 条', flush=True)

# ================= 3.6l 定增/引入战投 (进研究区) ==========
_pl_path = ART + '/placement_strategic.json'
if not os.path.exists(_pl_path):
    _pl_path = REPO + '/events/placement_strategic.json'
n_pl = 0
if os.path.exists(_pl_path):
    try: _pl = load(_pl_path)
    except Exception: _pl = {}
    for code, rows in (_pl or {}).items():
        for e in rows:
            add_ev(code, e['d'], '定增/引入战投', e.get('st',''), e.get('desc',''), e.get('x'), no_cut=True)
            n_pl += 1
print(f'定增/引入战投事件: {n_pl} 条', flush=True)

# ================= 3.7 时段补全 =================
# 给未标注时段的事件补 x.tm, 消除研究样本「时段未知」。
# 规则:
#   (a) 机械生效型事件(解禁/入通/合股拆股/除息除权等)按盘前口径(前收为基准, 当日反应), 无需公告时刻;
#   (b) 公告驱动事件按 (mkt,code,date) 查 feed 公告时段 map;
# 只有补到的时段才写入 x.tm; 查不到的保持原样(compute_one 按盘后保守口径)。
MECH_T = {'老股东解禁', 'IPO基石解禁', '入通', '合股拆股'}
MECH_ST_EXACT = {'现金分红除息','现金分红除权','以股代息','以股代息','特别股息除息','特别分红实施',
                 '送转股','拆股','合股'}
MECH_ST_KEYS = ('解禁','除息','除权','入通')
_tm_path = ART + '/announce_time_map.json'
ANN_TM = {}
if os.path.exists(_tm_path):
    try: ANN_TM = load(_tm_path)
    except Exception: ANN_TM = {}
n_tm = 0
for code, v in EV.items():
    mkt = v.get('mkt','')
    for e in v['ev']:
        x = e.get('x') or {}
        if x.get('tm') in ('盘前','盘中','盘后'): continue   # 已有精确时段
        t, st = e.get('t',''), e.get('st','')
        tm = None
        # (a) 机械生效型 & 指数调样口径校正
        if t in MECH_T or st in MECH_ST_EXACT or any(k in st for k in MECH_ST_KEYS):
            tm = '盘前'
        elif t in ('指数-宣布纳入', '指数-真实纳入', '指数-宣布剔除', '指数-正式剔除'):
            # 含"公告日"的为中证官方周五收市后公告/生效记录(盘后); 其余为新浪生效交易日开盘口径(盘前)
            tm = '盘后' if '公告日' in str(e.get('desc') or '') else '盘前'
        else:
            # (b) 公告时段 map
            tm = ANN_TM.get(f'{mkt}:{code}:{e["d"]}')
            if not tm and mkt == 'a':
                # A股法定公告日(无真实晚间时间戳时)为盘前已公开口径
                tm = '盘前'
        if tm in ('盘前','盘中','盘后'):
            e['x'] = dict(x); e['x']['tm'] = tm
            n_tm += 1
print(f'时段补全: {n_tm} 条事件补上时段', flush=True)

# 去重(骨架), 供股息修复判断是否除息日事件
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
    """消除未复权现金分红的除息缺口。
    注: 东财 fqt=1 与腾讯 qfq 对常规现金分红通常已前复权; 仅当观测跌幅真实匹配未复权股息
    (且股息率 >= 2.5%) 时才修复, 绝不对已前复权行情无条件二次扣减。"""
    tot = div_total_for(code, mkt, dt)
    try: tgt = time.mktime(time.strptime(dt, '%Y-%m-%d'))
    except: return 0
    cand = []
    for j in range(1, len(dates)):
        try: dj = time.mktime(time.strptime(dates[j], '%Y-%m-%d'))
        except: continue
        if abs(dj - tgt) <= 3 * 86400: cand.append(j)
    if tot > 0:
        for j in cand:
            p0, p1 = closes[j - 1], closes[j]
            if p0 <= 0 or p1 <= 0: continue
            if tot / p0 < 0.025: continue
            drop = p0 - p1
            if drop > 0 and abs(drop - tot) <= max(0.35 * tot, 0.01 * p0):
                scale = (p0 - tot) / p0
                if scale <= 0.05: continue
                for k in range(j): closes[k] *= scale
                return 1
        return 0
    elif is_ex:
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

def compute_one(item, fix_split=True, drop_extreme=False, div_fix=False,
                ipo_first=False, max_step=None, ipo_px_base=False):
    """单个样本的曲线计算与全部过滤。返回 (cur_curve, base, mc, since, tcls) 或 None(剔除)。
    tcls 为事件发生时段口径, 决定基准日与事件日(反应首日):
      盘前/盘中 —— 当日开盘前/盘中发布: 基准=前一交易日收盘, 事件日=当日(当日涨跌即反应)
      盘后     —— 当日收盘后发布:     基准=事件当日收盘,   事件日=次一交易日(反应首日)
      非交易日 —— 周末/节假日公告:     基准=事件前最后交易日收盘, 事件日=下一交易日
      未知     —— 无法核实时段:       按盘后口径保守处理(事件日收盘为基准, 次一交易日反应)
      上市首日 —— IPO: 基准=发行价(缺失时首日收盘), 事件日=上市首日
    曲线横轴 0 点统一为事件反应首日, 其数值即事件日股价表现。"""
    code, mkt, dt = item[0], item[1], item[2]
    _st = item[4] if len(item) > 4 else ''
    _px = item[5] if len(item) > 5 else None
    _tm = item[6] if len(item) > 6 else None
    rows = fetch_kline(code, mkt)
    if not rows: return None
    dates = [r[0] for r in rows]
    closes = [r[1] for r in rows]
    if fix_split and SPLIT_DATES.get((code, mkt)):
        repair_split_gaps(dates, closes, SPLIT_DATES[(code, mkt)])
    # 事件日早于行情起点(新股上市前的财务数据/公告等伪事件): 无可用基准价, 直接剔除
    if dt < dates[0]: return None
    if dt in dates:
        ei = dates.index(dt)
        is_td = True
    else:
        # 非交易日(周末/节假日): 事件发生在休市期间, 顺延到下一交易日作为反应首日
        ei = -1
        for i, dd in enumerate(dates):
            if dd > dt: ei = i; break
        if ei < 0: return None
        try:
            gap = (time.mktime(time.strptime(dates[ei], '%Y-%m-%d')) -
                   time.mktime(time.strptime(dt, '%Y-%m-%d'))) / 86400.0
        except Exception:
            return None
        if gap > 20: return None
        is_td = False
    # —— IPO 真实性校验 ——
    # 真实 IPO 就是标的上市首日, 行情首日应≈事件日(±3交易日)。若事件日之前已有
    # 长期交易(ei 很大), 说明该"IPO"实为增发/二次上市/换码/SPAC合并/被借壳,
    # 这类事件违反"IPO事件日之前不存在"的语义, 直接剔除。
    if ipo_first and ei > 3: return None
    if div_fix:
        repair_div_gaps(code, mkt, dates, closes, dt,
                        is_ex=('除息' in _st or '除权' in _st))
    # —— 时段口径 -> 基准日 / 反应首日 ri ——
    if ipo_first:
        tcls = '上市首日'
        ri = ei
        base = float(_px) if (ipo_px_base and _px and _px > 0) else closes[ei]
    else:
        if not is_td: tcls = '非交易日'
        elif _tm in ('盘前', '盘中', '盘后'): tcls = _tm
        else: tcls = '未知'
        if tcls in ('盘前', '盘中', '非交易日'):
            ri = ei
            base = closes[ri - 1] if ri >= 1 else None
            if base is None:   # 行情首日即事件日(无前收可用): 退化按事件日收盘
                base = closes[ri]; tcls = '未知'
        else:                  # 盘后 / 未知: 事件日收盘为基准, 次一交易日反应
            ri = ei + 1
            if ri >= len(rows): return None
            base = closes[ri - 1]
    if not base or base <= 0: return None
    cur_curve = []
    for i in range(ri - PRE, ri + POST + 1):
        if 0 <= i < len(rows): cur_curve.append(round((closes[i] / base - 1) * 100, 2))
        else: cur_curve.append(None)
    valid = sum(1 for x in cur_curve[PRE:] if x is not None)
    if valid < 20: return None
    # 异常样本过滤: 仙股反复合股/数据错误造成的极端跳变(>10倍)会严重扭曲等权平均
    _all = [x for x in cur_curve if x is not None]
    if _all and max(abs(min(_all)), abs(max(_all))) > 1000:
        return None
    if drop_extreme:
        hv = [x for x in cur_curve[:PRE + 1] if x is not None]
        tv = [x for x in cur_curve[PRE:] if x is not None]
        if hv and tv:
            if max(abs(min(hv)), abs(max(hv))) > 200 or max(abs(min(tv)), abs(max(tv))) > 300:
                return None
    # —— 通用抗操纵过滤 ——
    if max_step is not None:
        if max_abs_step(cur_curve, 0, len(cur_curve) - 1) > max_step:
            return None
    if ipo_first:
        # IPO 事件日之前本公司尚未上市交易: 强制把事件日(idx=PRE)之前全部置 None。
        for k in range(PRE):
            cur_curve[k] = None
    # 样本市值(亿, 本币): 主用 universe 最新总市值; 缺失时用 股本(万股)×最新收盘 估算
    _mc = UNIV_MC.get(code)
    if not _mc:
        _ts = SHARES.get(code)
        if _ts:
            try: _mc = round(_ts * closes[-1] / 10000.0, 2)
            except: _mc = None
    # 至今: 相对基准的累计涨跌幅(行情最新收盘)
    _since = None
    try:
        if closes and closes[-1] and closes[-1] > 0:
            _since = round((closes[-1] / base - 1) * 100, 2)
    except Exception:
        _since = None
    return cur_curve, base, _mc, _since, tcls


def compute_curve(events_sample, fix_split=True, drop_extreme=False, div_fix=False,
                  ipo_first=False, max_step=None, ipo_px_base=False, limit=None):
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
    sample_rows = []   # 与实际参与平均的样本一一对应: [code, mkt, dt, st, desc, base, s0..s60, mc, 至今, 时段]
    sample_curves = [] # 与 sample_rows 一一对应: [市值(亿,本币), 完整曲线(91点)]
    # 关键时点在曲线中的索引(PRE=30为事件日), 供前端表格与迷你走势图使用
    _SAMP = (30, 35, 40, 50, 60, 75, 90)   # 事件日,+5,+10,+20,+30,+45,+60
    for _ci in range(0, len(events_sample), 40):
        _chunk = events_sample[_ci:_ci + 40]
        prefetch_klines(_chunk)      # 分块并行预热, 凑够有效样本即止, 避免无谓拉取
        for item in _chunk:
            r = compute_one(item, fix_split=fix_split, drop_extreme=drop_extreme, div_fix=div_fix,
                            ipo_first=ipo_first, max_step=max_step, ipo_px_base=ipo_px_base)
            if r is None: continue
            cur_curve, base, _mc, _since, _tcls = r
            code, mkt, dt = item[0], item[1], item[2]
            _st = item[4] if len(item) > 4 else ''
            _desc = item[3] if len(item) > 3 else ''
            curves.append(cur_curve)
            # 记录该样本明细(仅当通过上面全部过滤, 保证与曲线严格一一对应)
            # r[0..5]=code/mkt/dt/st/desc/base, r[6..12]=7个关键点, r[13]=市值(亿,本币)
            sample_rows.append([code, mkt, dt, _st, _desc,
                                round(base, 4),
                                *[cur_curve[k] if 0 <= k < len(cur_curve) else None for k in _SAMP],
                                _mc, _since, _tcls])
            # 逐样本完整曲线(供前端按自定义市值门槛重算分档曲线): [市值, 91点]
            sample_curves.append([_mc, cur_curve])
            # 「最近 N 个有效样本」: 达到上限即停止(样本按事件日倒序传入)
            if limit and len(curves) >= limit: break
        if limit and len(curves) >= limit: break
    if not curves: return None, 0, [], []
    n = len(curves); avg = []
    for i in range(PRE + POST + 1):
        vals = [c[i] for c in curves if c[i] is not None]
        avg.append(round(sum(vals) / len(vals), 2) if vals else None)
    return avg, n, sample_rows, sample_curves

TYPE_SUBS = {
    'IPO': ['IPO上市','AH上市','美股双重上市'],
    '入通': ['IPO新股入通','老股-市值上涨纳入','AH上市入通','美股双重上市入通','纳入港股通','剔除港股通','市值下跌剔除'],
    '老股东解禁': ['首发前股东/控股股东解禁','定增机构配售解禁','股权激励限售解禁','追加承诺股东解禁','多类限售股东解禁','其他限售股东解禁'],
    'IPO基石解禁': ['基石投资者配售解禁','IPO180天锁定期届满'],
    '配售股票': ['配售公告','先旧后新配售','宣布供股','正式供股','增发/配股落地','增发/配股','增发注册'],
    '大股东增持': ['增持'],
    '大股东减持': ['减持'],
    '被其他公司要约收购': ['强制性全面要约','自愿/部分要约','私有化/协议安排','要约致控制权变更','要约收购其他'],
    '业绩预告/盈喜盈警': ['正面预增','负面预警','业绩预告'],
    '控制权变更': ['筹划/拟变更','变更进展','变更完成','控制权变更其他'],
    '指数-宣布纳入': ['沪深300','中证500','中证1000','上证50','上证180','上证380','科创50','中证A50','中证A100','中证A500','中证香港100'],
    '指数-真实纳入': ['沪深300','中证500','中证1000','上证50','上证180','科创50','中证A50','中证A500'],
    '指数-宣布剔除': ['沪深300','中证500','中证1000','上证50','上证180','上证380','科创50','中证A50','中证A500'],
    '指数-正式剔除': ['沪深300','中证500','中证1000','上证50','上证180','上证380','科创50','中证A50','中证A500'],
    '定增/引入战投': ['定增预案/引入战投','定增发行完成','定增发行对象'],
    '宣布回购计划': ['回购方案'],
    '发行CB': ['可转债发行','可转债募集说明书','可转债发行完成','可转换债券发行'],
    '发行公开债': ['债券发行','债券发行完成','债券定价'],
    '合股拆股': ['拆股','合股','送转股'],
    '宣布特别股息': ['特别股息预案','特别股息公告','特别分红预案'],
    '派发特别股息': ['特别股息除息','特别分红实施'],
    '派息': ['现金分红除息','现金分红除权','以股代息','分红预案公告'],
    '业绩': ['年报业绩','中报业绩','一季报业绩','三季报业绩','业绩公告'],
}
MAX_SAMPLE = 30     # 单细分样本上限: 取「最近发生的30个」事件(按事件日倒序, 取满30个有效样本)
ALL_SAMPLE = 60     # 「全部」合并曲线样本上限: 取最近60个
CANDIDATE_CAP = 200 # 单细分候选事件上限(倒序), 用于跳过无行情/窗口不完整的样本
MKTS = ('a', 'hk', 'us')
def stratified_order(pool, cap=CANDIDATE_CAP):
    """按日期升序后做黄金比例均匀交错排序: 任意前 N 个有效样本都均匀覆盖近5年全部年份,
    既支持提前凑满即停, 又彻底消除样本扎堆在单一月份/单一年份的大盘偏差。"""
    if not pool:
        return []
    arr = sorted(pool, key=lambda p: (p[2], p[0]))
    if len(arr) > cap:
        step = len(arr) / float(cap)
        arr = [arr[int(i * step)] for i in range(cap)]
    n = len(arr)
    # 黄金比例低差异序列交错抽取, 保证前 K 个始终均匀覆盖 [0, n-1]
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

def collect_samples(big, sub, mkt=None):
    """收集样本 (code, mkt, dt, desc, st, px)。mkt 指定则只取该市场。
    px: 发行价(仅IPO类有值), 用于 IPO 曲线以发行价为基准。
    口径: 取「最近发生的 MAX_SAMPLE 个」事件(按事件日倒序), 不足则有多少用多少。
    此前为在全区间均匀抽样(step), 样本跨越多年, 与"当前市场环境下的平均反应"脱节,
    且旧事件行情源覆盖不全(新浪A股仅1500根K线≈6年)。改为最近30个后曲线更贴近当下,
    同时样本量减半、页面更轻。"""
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
                _tm = (e.get('x') or {}).get('tm')
                if _tm not in ('盘前', '盘中', '盘后'): _tm = None
                pool.append((code, v['mkt'], e['d'], e.get('desc', ''), e.get('st', ''), _px, _tm))
    # 去重(键: 代码+市场+日期+desc), 保留 st 供股息修复判断是否除息日事件
    _dedup, _seen2 = [], set()
    for c, m, d, ds, st, px, tm in pool:
        _k = (c, m, d, ds or '')
        if _k in _seen2: continue
        _seen2.add(_k)
        _dedup.append((c, m, d, ds or '', st or '', px, tm))
    pool = _dedup
    # 排除观察窗口不完整的事件(发生不足100天, 后60交易日缺失);
    # 若因此不足3个样本(极稀疏细分, 如"市值下跌剔除"仅3个事件), 保留原样本(compute_curve
    # 会按有效点数>=20截断, 曲线后段样本数较少但仍有意义), 避免整个细分消失。
    import datetime as _dt
    # 样本截止日随数据日期前进(不再硬编码)。研究曲线需完整 +60 交易日窗口,
    # 故留约100个自然日(约60交易日+节假日缓冲), 保证入选事件的后段曲线有效;
    # 截止日锚定 ASOF, 每次全量重建都会自动前移, 不会冻结在旧日期。
    _cut = (ASOF_D - _dt.timedelta(days=100)).isoformat()
    _ok = [p for p in pool if p[2] <= _cut]
    if len(_ok) >= 3:
        pool = _ok
    # 按近5年时间跨度均匀分层交错抽样(避免只取最近1周或早年扎堆)
    _r5 = [p for p in pool if p[2] >= CUT5]
    if len(_r5) >= 3:
        pool = _r5
    return stratified_order(pool, CANDIDATE_CAP)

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
    for sub in subs:
        samples = collect_samples(big, sub, mkt)
        if not samples: continue
        curve, n, srows, sc = compute_curve(samples, fix_split=fix, drop_extreme=drop_ex,
                                        div_fix=div_fix, ipo_first=ipo_first, max_step=max_step,
                                        ipo_px_base=ipo_px_base, limit=MAX_SAMPLE)
        if curve and n >= 3:
            res['subs'][sub] = {'n': n, 'curve': curve, 'samples': srows, 'sc': sc}
            all_samples.extend(samples)
    if all_samples:
        _seen = set(); _uniq = []
        for s in all_samples:
            k = (s[0], s[1], s[2])
            if k in _seen: continue
            _seen.add(k); _uniq.append(s)
        all_samples = _uniq
        # 全部曲线: 同样按5年时间跨度均匀交错抽样, 避免单一时间段大盘涨跌主导平均曲线
        all_samples = stratified_order(all_samples, CANDIDATE_CAP)
        curve, n, srows, sc = compute_curve(all_samples, fix_split=fix, drop_extreme=drop_ex,
                                        div_fix=div_fix, ipo_first=ipo_first, max_step=max_step,
                                        ipo_px_base=ipo_px_base, limit=ALL_SAMPLE)
        if curve and n >= 3: res['all'] = {'n': n, 'curve': curve, 'samples': srows, 'sc': sc}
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

# 6. 入通曲线统一由 compute_curve 计算(基准日=-1=0%, 反应首日=0, 带完整 samples 与 sc 以支持市值分档),
#    不再用旧参考站 rt_curve(以事件日收盘=0且无逐样本数据)覆盖。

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
try: save_json(NEG, NEG_CACHE)   # 保存行情负缓存
except Exception: pass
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
    'types': ['IPO','入通','指数-宣布纳入','指数-真实纳入','指数-宣布剔除','指数-正式剔除','老股东解禁','IPO基石解禁','大股东增持','大股东减持','增持其他公司','减持其他公司','收购要约其他公司','被其他公司要约收购','定增/引入战投','股权激励/员工持股','业绩预告/盈喜盈警','控制权变更','宣布回购计划','回购','配售股票','发行CB','发行公开债','合股拆股','宣布特别股息','派发特别股息','派息','业绩'],
    'typeOrder': ['IPO','入通','指数-宣布纳入','指数-真实纳入','指数-宣布剔除','指数-正式剔除','老股东解禁','IPO基石解禁','大股东增持','大股东减持','增持其他公司','减持其他公司','收购要约其他公司','被其他公司要约收购','定增/引入战投','股权激励/员工持股','业绩预告/盈喜盈警','控制权变更','宣布回购计划','回购','配售股票','发行CB','发行公开债','合股拆股','宣布特别股息','派发特别股息','派息','业绩'],
    # 回购/增持其他公司/减持其他公司/收购要约其他公司/股权激励只进个股事件列表, 不进近5年平均走势研究
    # 注意: 被其他公司要约收购/业绩预告/控制权变更/指数四类/定增战投登记在 TYPE_SUBS 中, 会生成曲线, 不在此排除
    'researchExclude': ['回购', '增持其他公司', '减持其他公司', '收购要约其他公司', '股权激励/员工持股'],
}
OUT['analysis'] = {
 'IPO': '新股上市首日波动剧烈：A股受涨跌幅限制与打新情绪驱动，常见连续涨停或高开回落（注册制前5日无涨跌停）；港股/美股首日定价更依赖基本面与市场情绪。本图以发行价（打新成本）为基准（A股/美股/港股发行价来自东财 F10 发行资料，覆盖率约90%+；个别无发行价样本退以上市首日收盘为基准），事件日（上市首日）显示首日涨幅，反映"打新并持有"的真实收益。发行价基准下A股首日平均涨幅明显，随后30—60日多回归基本面，港股/美股破发与炒作并存，需关注募资用途与限售安排。港股IPO已按上市性质拆为三类：「IPO上市」（本地/一般新股）、「AH上市」（A股已上市公司来港上市，按名称匹配A股且A股上市在先识别）、「美股双重上市」（中概股回港双重上市，如阿里/京东/网易/百度等）。三类定价与流动性结构不同：AH 上市的 H 股相对 A 股常有折价、打新收益受 A/H 价差与南向资金影响；美股双重上市的港股定价紧贴 ADR，首日波动通常更小。',
 '入通': '纳入港股通（深港通/沪港通）后南向资金可直接买入，带来增量流动性与估值重塑。IPO新股入通前30日平均大涨（炒预期），入通后60日多回落（利好兑现）；老股市值上涨纳入相对平稳；A+H与美股双重上市受跨市场联动影响。剔除时点常见被动资金撤离压力。已剔除因公司改名、合股换码等造成的技术性反复进出。',
 '老股东解禁': '限售股解禁增加供给形成潜在抛压，实际影响取决于股东结构、解禁比例、股价与成本价差及减持意愿。首发前股东、定增机构、股权激励对象动机不同：财务投资者解禁后减持概率更高，控股股东通常更稳定。解禁≠减持，需结合大宗交易与减持公告跟踪。',
 'IPO基石解禁': 'IPO 基石/锁定期股东解禁：港股基石投资者通常有6个月禁售期，美股 IPO 后常有180天锁定期（lock-up），期满后配售股份、早期股东与员工可自由卖出。解禁前后常见获利了结与供给冲击，股价远高于发行价时抛压更明显；但港股基石多为机构长线资金，解禁后未必立即抛售，实际需求取决于股东结构与市场情绪，解禁≠立即减持。美股事件日按上市日+180天推算。',
 '配售股票': '配售/增发（含港股配售新股、先旧后新、供股，A股向特定对象发行/配股，美股增发注册S-3）通过新增股份融资，会稀释每股收益与股权。折价幅度、配售规模与认购方质量是关键：大幅折价常压制短期股价，引入战略投资者则可能被解读为正面。事件日取公告披露日，细分标签区分配售公告、先旧后新、宣布供股、正式供股与增发落地等阶段。供股按公告标题拆为「宣布供股」（董事会建议/首次公告）与「正式供股」（供股结果/章程/配发实施），两者市场反应差异明显。',
 '发行CB': '可转换债券（A股可转债、港股/美股可换股债券）是附带转股权的债务融资，票息低、稀释渐进。发行公告日常传递再融资与项目扩张信号，市场反应取决于募资用途、转股价溢价与正股估值；转股压力在未来形成潜在供给。事件日取发行日/发行结果或募集说明书披露日（A股发行日来自东财CB发行数据，与公告交叉校验）。',
 '发行公开债': '发行公司债/企业债/中期票据等公开债务融资补充流动性、优化债务结构，本身不稀释股权。事件反应多为中性偏正面（融资落地、利率下行），但需关注发行规模、票面利率、期限与资产负债率变化；金融与地产股发债较为频繁。事件日取发行/定价/完成公告披露日，已剔除付息、兑付、跟踪评级、转股进展等噪声公告。',
 '合股拆股': '拆股（如1拆5）降低每股价格、提升流动性，合股（如5合1）提高每股价格，均不改变公司市值与基本面。A股/港股/美股三地送转股统一口径：送红股、资本公积转增、以及「10送8股转12股派39.74元」等混合方案中的送转部分，本质同为股本拆分（如10转4=1拆1.4），一律从「派息」改判并入本类，细分标签为「送转股」，与拆股/合股同口径；美股本就无独立股票送股类型，其股本拆分即拆股/合股。事件日本身对基本面无影响，但市场常解读为管理层信号。注意：行情源的前复权对部分送转/资本重组式拆合股未做还原，本页已按事件比例（含混合送转合计）逐日校正机械跳空，曲线连续可比。',
 '宣布特别股息': '特别股息（非常规高额分红）传递现金流充裕、盈利稳健或股东回报意愿强的信号，公告日常有正面反应。需关注股息来源（经营现金流 vs 一次性资产处置）、可持续性及税务影响。',
 '派发特别股息': '除权除息日股价按派息金额机械下调，并非真实下跌。特别股息派发后关注填权行情。本页股价为前复权，已还原除权缺口。',
 '派息': '现金分红除权日股价按每股股息下调属正常技术调整；稳定分红反映盈利质量。常规分红看股息率与派息比率（30%—70%稳健）。送红股/转增及混合方案中的送转部分等股本拆分不产生现金流出，三地统一归入「合股拆股」大类（细分：送转股），不在此处重复统计。本页股价已前复权，除息跳空已还原。',
 '业绩': '财报公布是股价重要催化：超预期（营收/净利/指引）通常上涨，不及预期下跌。年报（12月）、中报（6月）、季报（3/9月）重要性依次递减，市场更关注同比增速、环比趋势、毛利率与未来指引。美股财报逐期从 SEC EDGAR 8-K 2.02 核实真实发布日与时刻，统一换算北京时间并据此判定盘前/盘后（盘后以事件当日收盘为0、次日反应；盘前/盘中以前一日收盘为0、当日反应）；港股公告时间来自港交所披露易；无法核实的历史时段不猜测、标注未知。',
 '大股东增持': '大股东/董监高/内部人增持通常传递对估值与前景的信心，是偏正面的信号事件，尤以控股股东、管理层在低位真金白银买入更具参考意义。A股来自东方财富数据中心股东增持统计；港股来自<strong>港交所披露易权益披露（HKEX DI）</strong>好仓买入及股权变动公告，覆盖全部港股（如建滔积层板 01888 等，逐股抓取近5年全部申报）；美股来自 SEC Form 4 内部人公开市场买入（P，已剔除期权行权 M、授予 A 等机械变动）。事件日取公告/申报披露日，盘后披露按次一交易日反应。',
 '大股东减持': '大股东/董监高/内部人减持常带来供给压力与负面信号，尤其控股股东清仓式减持或高位减持需警惕。A股来自东方财富数据中心股东减持统计；港股来自<strong>港交所披露易权益披露（HKEX DI）</strong>好仓卖出及股权变动公告，覆盖全部港股；美股来自 SEC Form 4 内部人公开市场卖出（S，已剔除期权行权等机械变动）。注意减持未必立即反映在股价，需结合大宗交易与接盘方质量判断。事件日取公告/申报披露日，盘后披露按次一交易日反应。',
 '减持其他公司': '上市公司（或其子公司）减持所持其他公司的股份/股票资产/参股股权，多属财务投资兑现或资产处置：收益入表可增厚当期利润，也反映管理层对相关投资的判断，市场反应取决于减持规模、兑现收益占比与后续资金用途。与「大股东减持」（大股东卖出本公司股份）信号含义不同——后者多为内部人套现的负面信号。本类来自公告流精准分类（出售参股公司股权、减持/出售所持股票或金融资产等），已剔除「承诺不减持」「放弃优先购买权」「员工持股计划」等噪声，仅用于个股事件走势查询，不纳入近5年平均走势研究。',
 '增持其他公司': '上市公司（或其子公司）增持/收购/增资其他公司的股权或股票资产，多属产业布局或财务投资：取得控制权、加深参股或买入金融资产，反映管理层对该标的的看好与资金实力。与「大股东增持」（大股东买入本公司股份）信号含义不同——后者是内部人对自身估值的信心。本类来自公告流精准分类，已剔除大股东/董监高增持本公司、认购新股、发行股份购买资产、放弃优先权等噪声，仅用于个股事件走势查询，不纳入近5年平均走势研究。',
 '股权激励/员工持股': '公司推出限制性股票、股票期权激励或员工持股计划，将管理层/核心员工利益与股价绑定，通常被视为中长期正面信号：草案公布日反映市场对其激励力度与业绩考核目标的预期，授予/过户完成则标志落地。需关注激励范围、行权价/授予价折扣、业绩考核门槛与公司业绩匹配度。本类覆盖草案、首次授予、非交易过户完成等关键节点（已剔除考核办法、核查意见、名单公示、价格调整等流程公告），仅用于个股事件走势查询，不纳入近5年平均走势研究。',
 '业绩预告/盈喜盈警': '业绩预告/盈喜盈警是正式财报前的提前业绩指引，A股有业绩预告/预增/预减，港股有盈喜（正面盈利预告）与盈警（盈利警告），通常比正式财报早1—2周，事件日反应往往更剧烈：预增/盈喜多为正面、盈警/预减多为负面，幅度大小与是否超预期是关键。本类按正面预增/负面预警/业绩预告三分，已剔除业绩快报（接近正式财报）、补充/修正公告，纳入近5年平均走势研究。',
 '控制权变更': '控股股东/实际控制人变更（含协议转让易主、国有股权无偿划转、筹划控股权变更等）是重大公司治理事件：新实控人入主常带来战略重估、资产注入预期与治理改善，筹划期停牌复牌与获批、过户完成各节点均有显著反应；但需警惕仅为名称/住所变更等非实质变动（本类已剔除）。纳入近5年平均走势研究。',
 '指数-宣布纳入': '指数公司（中证指数/上交所）公告将某股调入重要指数（沪深300、中证500/1000、上证50/180/380、科创50、中证A系列等）的宣布日。数据来自指数公司官方定期调样公告的完整调入名单，非上市公司公告。宣布日传递被动资金即将配置预期，常有抢跑行情；细分按指数名区分，宽基纳入信号更强。纳入近5年平均走势研究。',
 '指数-真实纳入': '指数调样正式生效日（收盘后生效，成分股实际进入指数、被动资金集中调仓配置）。数据来自指数公司官方公告附件的生效日。生效日附近常见被动资金集中买入的量价冲击，之后往往回落（利好兑现）。细分按指数名区分。纳入近5年平均走势研究。',
 '指数-宣布剔除': '指数公司公告将某股调出重要指数的宣布日。数据来自指数公司官方定期调样公告的完整调出名单。剔除公告传递被动资金撤离预期，股价常承压；细分按指数名区分。纳入近5年平均走势研究。',
 '指数-正式剔除': '指数调样正式生效日（收盘后生效，成分股实际移出指数、被动资金集中减仓）。数据来自指数公司官方公告附件的生效日。生效日附近常见被动资金集中卖出的量价压力，细分按指数名区分。纳入近5年平均走势研究。',
 '定增/引入战投': '向特定对象发行股票（定增）与引入战略投资者：定增预案/引入战投公布时，折价发行与战投背书常被视为融资扩张与资源赋能信号；发行完成标志落地；发行对象/获配结果反映认购方质量。数据来自公告流关键节点，已剔除摊薄回报、保荐书、问询回复、补充流动资金等流程稿。纳入近5年平均走势研究。',
 '收购要约其他公司': '上市公司（或其子公司）主动向其他公司发起要约收购（自愿/强制、部分/全面），属主动产业扩张或战略投资：需付出真金白银、整合存在不确定性，但传递管理层扩张意图与资金实力。与「被其他公司要约收购」互为镜像——后者本公司是被收购标的。本类来自公告流方向识别（仅保留本公司为要约方的公告），样本较少，仅用于个股事件走势查询，不纳入近5年平均走势研究。',
 '被其他公司要约收购': '本公司作为标的被外部要约方收购（强制性全面要约、自愿/部分要约、私有化协议安排、致控制权变更等），是重大事件：要约价通常较市价有溢价，公告后股价向要约价靠拢；私有化/全面要约后可能撤销上市；控制权变更常伴随战投入主与战略重估。A股来自要约收购报告书/提示性公告，港股来自港交所联合公告与要约文件。本类来自公告流方向识别（本公司为被收购标的），纳入近5年平均走势研究。',
 '宣布回购计划': '公司公告股份回购方案/预案通常被视为管理层认为股价低估、现金流充裕的积极信号，公告日常有正面反应；但实际执行力度、回购金额上限与期限才是关键，需跟踪后续回购进展（本类只统计首次方案公布，进展/注销/股权激励回购已剔除）。A股来自公告「回购股份方案/报告书」，港股来自港交所「回购股份方案/H股回购计划」自愿公告。',
}
os.makedirs('/workspace/events', exist_ok=True)
with open('/workspace/events/data.js', 'w', encoding='utf-8') as fh:
    fh.write('window.EVENT_DATA = ')
    json.dump(OUT, fh, ensure_ascii=False, separators=(',', ':'))
    fh.write(';\n')
save_json(US_SUFFIX, ART + '/us_suffix.json')
print('数据已生成:', os.path.getsize('/workspace/events/data.js'), 'bytes', flush=True)
