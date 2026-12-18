#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""基金季报重仓 · 构建/更新（单一入口）
覆盖三类机构（去重、消除 A/C 份额重复与 ETF 联接重复）：
  1) A股规模 TOP 300 境内权益/混合/股票ETF 公募基金（含场内大 ETF，按合并规模排名取主份额）
  2) 港股重仓 ≥20% 公募基金（跨份额严格去重，消除重复统计）
  3) A股二级市场私募证券基金 Top 180（源自上市公司前十大流通股东披露，含高毅/睿郡/宁泉/重阳/淡水泉/玄元/阿巴马/迎水/聚鸣/通怡/思勰/高瓴瓴仁/鸿鹄等）
价格与复权：
  - 每次全量重抓 12 季度前复权(qfq)季末价 + 最新现价/总市值/总股本（含北交所 bj 前缀）
  - 抓取 Yahoo Finance 官方送转/拆合股事件，生成每季复权因子 sf，消除送转拆合股导致的假加减仓
"""
import argparse, datetime, json, os, re, sys, time, statistics
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor, as_completed

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import lib_jj as JJ

TOOL = os.path.abspath(HERE + '/..')
DATA = TOOL + '/data.js'
REPORT = TOOL + '/update_report.json'
CACHE = os.path.join(HERE, 'cache')

DOMESTIC_TYPES = ('股票型', '混合型-偏股', '混合型-灵活', '混合型-平衡', '指数型-股票')
# 仅排除纯海外非中港股票基金（保留沪港深/港股通主动权益，避免误杀大型内地基金）
PURE_OVERSEAS_KW = (
    '纳斯达克', '标普', '道琼斯', '美国', '日本', '日经', '欧洲', '德国', '法国', '英国',
    '亚太', '新兴市场', '全球', '东南亚', '印度', '越南', '沙特', '瑞士', '油气', '黄金',
    '商品', '原油', 'REIT', '海外科技', '海外互联网', '中概', 'QDII', '港股', '恒生', 'H股', '香港',
)
HK_PROBE_KW = (
    '港股', '恒生', 'H股', '香港', '沪港深', '深港', '港股通', '海外', 'QDII', '中概',
    '大中华', '中国互联网', '中国科技', '中国消费', '中国医药',
)
HK_MIN_RATIO = 20.0
WORKERS = 12
MOB = 'https://fundmobapi.eastmoney.com/FundMNewApi/'


def log(*a):
    print(*a, flush=True)


def load(name, default):
    p = os.path.join(CACHE, name)
    if os.path.exists(p):
        try:
            return json.load(open(p, encoding='utf-8'))
        except Exception:
            return default
    return default


def save(name, obj):
    os.makedirs(CACHE, exist_ok=True)
    p = os.path.join(CACHE, name)
    tmp = p + '.tmp'
    json.dump(obj, open(tmp, 'w', encoding='utf-8'), ensure_ascii=False)
    os.replace(tmp, p)


def quarter_window(n=12, today=None):
    today = today or datetime.date.today()
    labels = []
    for y in range(today.year - 6, today.year + 1):
        for q in (1, 2, 3, 4):
            end = JJ.parse_date(JJ.qend(f'{y}Q{q}'))
            if end + datetime.timedelta(days=20) <= today:
                labels.append(f'{y}Q{q}')
    return labels[-n:]


def read_local():
    if not os.path.exists(DATA):
        return None
    try:
        s = open(DATA, encoding='utf-8').read()
        return json.loads(s[len('window.JJ_DATA='):-1])
    except Exception:
        return None


def seed_cache(d, quarters):
    hc = load('holdings.json', {})
    pc = load('pub.json', {})
    ic = load('ind.json', {})
    n_h = n_p = n_i = 0
    for f in d.get('funds', []):
        if f.get('tag') == 'pm':
            continue
        c = f['code']
        if c not in hc and f.get('quarters'):
            hc[c] = {q: {'end': b['end'], 'h': b['h']} for q, b in f['quarters'].items() if q in quarters}
            n_h += 1
        if c not in pc and f.get('pub'):
            pc[c] = {'pub': f['pub'], 'title': f.get('pubtitle', '')}
            n_p += 1
    for c, s in (d.get('stocks') or {}).items():
        if c not in ic and s.get('em'):
            ic[c] = s['em']
            n_i += 1
    save('holdings.json', hc)
    save('pub.json', pc)
    save('ind.json', ic)
    log(f'[0] 存量导入：持仓 {n_h} 只 · 公布日 {n_p} 只 · 行业 {n_i} 只')


def step_funds():
    funds = JJ.fund_list()
    log(f'[1] 基金清单 {len(funds)} 只（线上）')
    return funds


def step_scale_bulk(funds, refresh=False):
    """全市场公募规模（场外 FundMNRank + 场内股票 ETF 腾讯市值），消除场内大 ETF 缺失。"""
    today = datetime.date.today().isoformat()
    if not refresh:
        c = load('scale.json', {})
        if c.get('date') == today and c.get('data') and c.get('has_etf'):
            log(f'[2] 规模排名 {len(c["data"])} 只（本地当日缓存，含场内ETF）')
            return c['data']

    mob_hdrs = {'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X)', 'Referer': None}
    def page(i):
        url = (MOB + 'FundMNRank?FundType=0&SortColumn=ENDNAV&SortType=desc'
               f'&pageIndex={i}&pageSize=30&plat=Iphone&product=EFund&version=6.3.8&deviceid=1')
        s = JJ.http_get(url, headers=mob_hdrs, tries=3)
        if not s:
            return i, []
        try:
            return i, json.loads(s).get('Datas') or []
        except Exception:
            return i, []

    s = JJ.http_get(MOB + 'FundMNRank?FundType=0&SortColumn=ENDNAV&SortType=desc'
                    '&pageIndex=1&pageSize=30&plat=Iphone&product=EFund&version=6.3.8&deviceid=1',
                    headers=mob_hdrs)
    try:
        total = int(json.loads(s).get('TotalCount') or 0)
    except Exception:
        total = 0
    pages = min(max(1, (total + 29) // 30), 260)
    out = {}
    with ThreadPoolExecutor(max_workers=10) as ex:
        futs = [ex.submit(page, i) for i in range(1, pages + 1)]
        for i, fu in enumerate(as_completed(futs), 1):
            _, rows = fu.result()
            for x in rows:
                try:
                    v = float(x.get('ENDNAV') or 0) / 1e8
                except Exception:
                    v = 0.0
                if v > 0:
                    out[x['FCODE']] = round(v, 2)
            if i % 60 == 0:
                log(f'    scale 第 {i}/{pages} 页 · {len(out)} 只')
    n_otc = len(out)
    # 补充场内股票 ETF 规模（51xxxx / 56xxxx / 58xxxx / 159xxx）
    etf_codes = [
        f['code'] for f in funds
        if 'ETF' in f['name'] and '联接' not in f['name']
        and f['code'].startswith(('51', '56', '58', '159'))
        and any(t in f['type'] for t in ('指数型-股票', '股票型', 'QDII'))
    ]
    etf_sc = JJ.batch_etf_scales(etf_codes)
    for c, v in etf_sc.items():
        if v > out.get(c, 0):
            out[c] = v
    log(f'[2] 规模排名 {len(out)} 只（场外 {n_otc} 只 + 场内ETF {len(etf_sc)} 只）')
    if n_otc > 1000:
        save('scale.json', {'date': today, 'has_etf': True, 'data': out})
    return out


def base_name(name):
    """归并同一基金的不同份额（A/C/E/I/H/Y、人民币/美元、(LOF)A 等），消除重复计入。"""
    n = str(name or '').strip()
    n = re.sub(r'(人民币|美元现汇|美元现钞|美元|港元|港币|现汇|现钞)$', '', n)
    n = re.sub(r'[（(][A-Za-z0-9]{1,2}[）)]$', '', n)
    n = re.sub(r'[（(](QDII|LOF|FOF|MOM)[）)]', '', n, flags=re.I)
    n = re.sub(r'[-_]?[ABCDEFHIY]$', '', n)
    n = re.sub(r'(发起式|一年持有|两年持有|三年持有|六个月持有|定开|定期开放)$', '', n)
    return n.strip()


def share_class_priority(f, scale):
    """优先保留：A 类 / 无后缀主份额 / 场内 ETF，其次按单份额规模降序。"""
    nm = f['name']
    sc = scale.get(f['code'], 0.0)
    is_etf = ('ETF' in nm and '联接' not in nm)
    is_c_like = bool(re.search(r'[CEHIY]$|[（(][CEHIY][）)]$', nm))
    is_usd = ('美元' in nm or '现汇' in nm or '现钞' in nm)
    return (0 if is_usd else 1, 1 if is_etf else 0, 0 if is_c_like else 1, sc)


def dedup_by_base_name(fund_list, scale):
    """按 base_name 归并同一基金的不同份额，返回 (主份额列表, 合并规模dict)。"""
    groups = defaultdict(list)
    for f in fund_list:
        groups[base_name(f['name'])].append(f)
    uniq = []
    merged_scale = {}
    for b, items in groups.items():
        tot_sc = round(sum(scale.get(x['code'], 0.0) for x in items), 2)
        best = max(items, key=lambda x: share_class_priority(x, scale))
        merged_scale[best['code']] = max(tot_sc, scale.get(best['code'], 0.0))
        uniq.append(best)
    return uniq, merged_scale


def pick_a_share(funds, scale, top_n):
    cand = []
    for f in funds:
        if not any(t in f['type'] for t in DOMESTIC_TYPES):
            continue
        # 剔除 ETF 联接基金（仅持有底层 ETF，避免与场内 ETF 重复且前十大重仓为空/失真）
        if '联接' in f['name']:
            continue
        if any(k in f['name'] + f['type'] for k in PURE_OVERSEAS_KW):
            continue
        if scale.get(f['code'], 0) <= 0:
            continue
        cand.append(f)
    uniq, merged_sc = dedup_by_base_name(cand, scale)
    uniq.sort(key=lambda f: -merged_sc.get(f['code'], 0))
    return uniq[:top_n], merged_sc


def fetch_years(code, years, quarters):
    out = {}
    for y in years:
        for b in JJ.fetch_jjcc(code, y):
            lab = f"{b['end'][:4]}Q{(int(b['end'][5:7]) - 1) // 3 + 1}"
            if lab in quarters and lab not in out:
                out[lab] = {'end': b['end'], 'h': b['h']}
    return out


def step_holdings(codes, quarters, refresh=False):
    cache = {} if refresh else load('holdings.json', {})
    todo = []
    for c in codes:
        have = cache.get(c) or {}
        miss = [q for q in quarters if q not in have]
        if miss:
            todo.append((c, sorted({int(q[:4]) for q in miss})))
    log(f'[3] 持仓增量抓取 {len(todo)} 只（本地已覆盖 {len(codes) - len(todo)} 只）')
    if todo:
        def one(item):
            c, years = item
            return c, fetch_years(c, years, quarters)
        with ThreadPoolExecutor(max_workers=WORKERS) as ex:
            futs = {ex.submit(one, it): it[0] for it in todo}
            for i, fu in enumerate(as_completed(futs), 1):
                c = futs[fu]
                try:
                    got = fu.result()[1]
                except Exception:
                    got = {}
                if got:
                    cache.setdefault(c, {}).update(got)
                if i % 100 == 0:
                    log(f'    holdings {i}/{len(todo)}')
                    save('holdings.json', cache)
        save('holdings.json', cache)
    return cache


def hk_ratio(h):
    return sum(x['r'] for x in h if len(x['code']) == 5 and x['code'].isdigit())


def probe_hk_ratio(code):
    url = MOB + f'FundMNInverstPosition?FCODE={code}&deviceid=1&plat=Iphone&product=EFund&version=6.3.8'
    s = JJ.http_get(url, headers={'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X)', 'Referer': None}, tries=2)
    if not s:
        return None
    try:
        fs = ((json.loads(s).get('Datas') or {}).get('fundStocks')) or []
    except Exception:
        return None
    if not fs:
        return None
    tot = 0.0
    for x in fs:
        c = x.get('GPDM') or ''
        if len(c) == 5 and c.isdigit():
            try:
                tot += float(x.get('JZBL') or 0)
            except Exception:
                pass
    return tot


def step_nav(codes):
    def one(c):
        return c, JJ.fund_nav(c)
    out = {}
    with ThreadPoolExecutor(max_workers=16) as ex:
        futs = {ex.submit(one, c): c for c in codes}
        for i, fu in enumerate(as_completed(futs), 1):
            c = futs[fu]
            try:
                out[c] = fu.result()[1]
            except Exception:
                out[c] = []
            if i % 200 == 0:
                log(f'    nav {i}/{len(codes)}')
    log(f'[4] 净值 {len([v for v in out.values() if v])}/{len(codes)} 只（线上）')
    return out


def step_pub(codes, refresh=False):
    cache = {} if refresh else load('pub.json', {})
    todo = [c for c in codes if not (cache.get(c) or {}).get('pub')]
    log(f'[5] 公布日增量抓取 {len(todo)} 只（本地已有 {len(codes) - len(todo)} 只）')
    if todo:
        def one(c):
            return c, (JJ.report_pubinfo(c) or {})
        with ThreadPoolExecutor(max_workers=10) as ex:
            futs = {ex.submit(one, c): c for c in todo}
            for i, fu in enumerate(as_completed(futs), 1):
                c = futs[fu]
                try:
                    cache[c] = fu.result()[1]
                except Exception:
                    cache[c] = {}
                if i % 100 == 0:
                    log(f'    pub {i}/{len(todo)}')
                    save('pub.json', cache)
        save('pub.json', cache)
    return cache


def step_industry(codes_hk, refresh=False):
    cache = {} if refresh else load('ind.json', {})
    a_need = [c for c, hk in codes_hk if not hk and not cache.get(c)]
    h_need = [c for c, hk in codes_hk if hk and not cache.get(c)]
    if a_need:
        cache.update({k: v for k, v in JJ.em_industry_a(a_need).items() if v})
    if h_need:
        cache.update({k: v for k, v in JJ.em_industry_hk(h_need).items() if v})
    for c, _ in codes_hk:
        cache.setdefault(c, '')
    save('ind.json', cache)
    log(f'[6] 行业：新增 A股 {len(a_need)} / 港股 {len(h_need)} 只（线上）')
    return cache


def step_prices(codes_hk, quarters):
    def one(item):
        c, hk = item
        day = JJ.kline_map(c, hk, 'day', 640)
        week = JJ.kline_map(c, hk, 'week', 220)
        merged = dict(week)
        merged.update(day)
        return c, merged
    raw = {}
    with ThreadPoolExecutor(max_workers=20) as ex:
        futs = {ex.submit(one, it): it[0] for it in codes_hk}
        for i, fu in enumerate(as_completed(futs), 1):
            c = futs[fu]
            try:
                raw[c] = fu.result()[1]
            except Exception:
                raw[c] = {}
            if i % 300 == 0:
                log(f'    kline {i}/{len(codes_hk)}')
    out = {}
    for c, series in raw.items():
        if not series:
            continue
        dates = sorted(series)
        p = {}
        for q in quarters:
            end = JJ.qend(q)
            cand = [d for d in dates if d <= end]
            if cand:
                p[q] = round(series[cand[-1]], 3)
        if p:
            out[c] = p
    log(f'[6] 季末价覆盖 {len(out)}/{len(codes_hk)} 只（线上全量前复权）')
    return out


def step_quotes(codes_hk):
    q = JJ.batch_quotes([JJ.tx_prefix(c, hk) for c, hk in codes_hk])
    log(f'[6] 现价/总市值/总股本 {len(q)}/{len(codes_hk)} 只（线上）')
    return q


def main():
    global WORKERS, DATA, CACHE
    ap = argparse.ArgumentParser()
    ap.add_argument('--a-top', type=int, default=300)
    ap.add_argument('--pm-top', type=int, default=180)
    ap.add_argument('--refresh', action='store_true')
    ap.add_argument('--workers', type=int, default=12)
    ap.add_argument('--out', default=DATA)
    ap.add_argument('--cache', default=CACHE)
    args = ap.parse_args()
    WORKERS = args.workers
    DATA = args.out
    CACHE = args.cache
    os.makedirs(CACHE, exist_ok=True)
    t0 = time.time()

    quarters = quarter_window(12)
    L, P = quarters[-1], quarters[-2]
    NOWQ = JJ.next_quarter(L)
    log(f'季度窗口 {quarters[0]} .. {L}（{len(quarters)} 季，现季 {NOWQ}）')

    local = None if args.refresh else read_local()
    if local:
        seed_cache(local, quarters)
        log(f'[0] 本地存量：{len(local["funds"])} 只基金 · {len(local["stocks"])} 只股票')

    funds = step_funds()
    fundmap = {f['code']: f for f in funds}

    scale = step_scale_bulk(funds, args.refresh)
    a_pick, a_merged_sc = pick_a_share(funds, scale, args.a_top)
    a_codes = [f['code'] for f in a_pick]
    a_bases = {base_name(f['name']) for f in a_pick}
    log(f'[2] A 股规模 TOP {len(a_codes)}（门槛 {a_merged_sc.get(a_codes[-1], 0):.1f} 亿 · 榜首 {a_merged_sc.get(a_codes[0], 0):.1f} 亿）')

    # 港股高配候选：先排除 ETF 联接 & 跨份额去重（彻底消除 219 只重复 A/C 份额！）
    holdings = load('holdings.json', {})
    hk_raw_cand = [
        f for f in funds
        if '联接' not in f['name']
        and any(k in f['name'] for k in HK_PROBE_KW)
        and base_name(f['name']) not in a_bases
        and any(t in f['type'] for t in ('股票', '混合', '指数', 'QDII'))
    ]
    hk_uniq_cand, hk_merged_sc = dedup_by_base_name(hk_raw_cand, scale)
    hk_cand_codes = [f['code'] for f in hk_uniq_cand]
    need_probe = [c for c in hk_cand_codes if not (holdings.get(c) or {}).get(L)]
    log(f'[3] 港股去重后候选 {len(hk_cand_codes)} 只，其中需线上快查 {len(need_probe)} 只')

    pcz = load('probe.json', {})
    ratios = pcz.get('data', {}) if pcz.get('q') == L else {}
    need_probe = [c for c in need_probe if c not in ratios]
    if need_probe:
        with ThreadPoolExecutor(max_workers=16) as ex:
            futs = {ex.submit(probe_hk_ratio, c): c for c in need_probe}
            for i, fu in enumerate(as_completed(futs), 1):
                c = futs[fu]
                try:
                    ratios[c] = fu.result() or 0.0
                except Exception:
                    ratios[c] = 0.0
                if i % 200 == 0:
                    log(f'    probe {i}/{len(need_probe)}')
        save('probe.json', {'q': L, 'data': ratios})

    hk_extra = []
    for c in hk_cand_codes:
        h = (holdings.get(c) or {}).get(L, {}).get('h')
        r = hk_ratio(h) if h else ratios.get(c, 0.0)
        if r >= HK_MIN_RATIO:
            hk_extra.append(c)
    log(f'[3] 港股高配（≥{HK_MIN_RATIO:.0f}%，严格去重）{len(hk_extra)} 只')

    selected = list(dict.fromkeys(a_codes + hk_extra))
    holdings = step_holdings(selected, quarters, args.refresh)
    # 剔除无最新两季任何持仓的僵尸基金
    selected = [c for c in selected if holdings.get(c) and ((holdings[c].get(L) or holdings[c].get(P)))]
    log(f'[3] 有效公募基金 {len(selected)} 只')

    # 并行抓私募 12 季度数据 + 公募净值 + 公布日
    log('[3b] 抓取 A 股二级市场私募证券基金持仓（12 季度，前十大流通股东）...')
    pm_funds = JJ.fetch_private_holdings(quarters, max_managers=args.pm_top)
    log(f'[3b] 入选二级市场私募管理人 {len(pm_funds)} 家')

    navs = step_nav(selected)
    pubs = step_pub(selected, args.refresh)

    # 汇总公募 + 私募全部股票代码
    stock_names = {}
    imp_vals = defaultdict(lambda: defaultdict(list))
    for c in selected:
        for q, box in (holdings.get(c) or {}).items():
            if q in quarters:
                for h in box['h']:
                    _clean_nm = re.sub(r'-一千$', '', str(h['name'] or '')).strip()
                    if _clean_nm == '金斯瑞生物':
                        _clean_nm = '金斯瑞生物科技'
                    stock_names.setdefault(h['code'], _clean_nm or h['name'])
                    if h['s'] > 0 and h['v'] > 0:
                        imp_vals[h['code']][q].append(h['v'] / h['s'])
    for pf in pm_funds:
        for q, box in pf['quarters'].items():
            for h in box['h']:
                stock_names.setdefault(h['code'], h['name'])
                if h['s'] > 0 and h['v'] > 0:
                    imp_vals[h['code']][q].append(h['v'] / h['s'])

    imp_med = {c: {q: statistics.median(vs) for q, vs in qm.items()} for c, qm in imp_vals.items()}
    codes_hk = [(c, len(c) == 5 and c.isdigit()) for c in sorted(stock_names)]
    log(f'[6] 股票全集 {len(codes_hk)} 只（含私募覆盖标的）')

    ind = step_industry(codes_hk, args.refresh)
    prices = step_prices(codes_hk, quarters)
    quotes = step_quotes(codes_hk)
    log('[6b] 检测并抓取送转/拆合股官方复权因子...')
    sf_map = JJ.compute_split_factors(codes_hk, quarters, imp_by_code=imp_med, prices=prices)
    log(f'[6b] 检测到送转/拆合股标的 {len(sf_map)} 只')

    stocks = {}
    for c, hk in codes_hk:
        em = ind.get(c, '')
        p = prices.get(c, {})
        q = quotes.get(c) or {}
        if q.get('px'):
            p[NOWQ] = q['px']
        st_obj = {
            'name': stock_names[c], 'hk': hk, 'em': em, 'gics': JJ.em_to_gics(em),
            'p': p, 'now': q.get('px'), 'cap': q.get('cap'),
        }
        if q.get('sh_tot'):
            st_obj['sh_tot'] = q['sh_tot']
        if c in sf_map:
            st_obj['sf'] = sf_map[c]
        stocks[c] = st_obj
    log(f'[6] 行业未归类 {sum(1 for s in stocks.values() if s["gics"] == "其他")} 只')

    out_funds = []
    a_set = set(a_codes)
    for c in selected:
        f = fundmap[c]
        hd = {q: v for q, v in (holdings.get(c) or {}).items() if q in quarters}
        if not hd:
            continue
        latest_q = L if L in hd else sorted(hd.keys())[-1]
        latest_h = (hd.get(latest_q) or {}).get('h') or []
        navq, navseries = {}, []
        arr = navs.get(c) or []
        if arr:
            idx = {}
            for d_str, n_val in arr:
                k = f"{int(d_str[:4])}Q{(int(d_str[5:7]) - 1) // 3 + 1}"
                if k in quarters and (k not in idx or d_str > idx[k][0]):
                    idx[k] = (d_str, n_val)
            navq = {k: v[1] for k, v in idx.items()}
            cut = JJ.qend(quarters[0])
            series = [[d_str, n_val] for d_str, n_val in arr if d_str >= cut]
            step = max(1, len(series) // 140)
            navseries = series[::step][-140:]
            if series and navseries and navseries[-1][0] != series[-1][0]:
                navseries.append(series[-1])
        pub = pubs.get(c) or {}
        sc_val = a_merged_sc.get(c) if c in a_set else hk_merged_sc.get(c, scale.get(c, 0))
        out_funds.append({
            'code': c, 'name': f['name'], 'type': f['type'],
            'scale': round(sc_val or 0, 1),
            'tag': 'a' if c in a_set else 'hk',
            'hk': round(hk_ratio(latest_h), 2),
            'updated': (hd.get(latest_q) or {}).get('end', ''),
            'pub': pub.get('pub', ''), 'pubtitle': pub.get('title', ''),
            'quarters': hd, 'navq': navq, 'navs': navseries,
        })
    out_funds.extend(pm_funds)
    out_funds.sort(key=lambda f: (-f['scale'], f['code']))

    now_str = datetime.datetime.now().strftime('%Y-%m-%d %H:%M')
    hkdcny = JJ.hkdcny_rate()
    d = {
        'meta': {
            'generated_at': now_str,
            'latest': L, 'prev': P, 'quarters': quarters,
            'n_funds': len(out_funds), 'n_stocks': len(stocks),
            'fx': {'HKDCNY': hkdcny},
            'universe': {
                'a_top': args.a_top, 'hk_min': HK_MIN_RATIO,
                'n_a': sum(1 for f in out_funds if f['tag'] == 'a'),
                'n_hk': sum(1 for f in out_funds if f['tag'] == 'hk'),
                'n_pm': sum(1 for f in out_funds if f['tag'] == 'pm'),
            },
        },
        'funds': out_funds,
        'stocks': stocks,
    }

    skill, total, nowq = JJ.compute_skill(d, include_tags=('a', 'hk'))
    d['meta']['skill'] = skill
    d['meta']['skill_note'] = {
        'method': '双维度百分位综合：持仓表现 = 季度末披露持仓(按占净值比加权)在验证期的平均涨跌；'
                  '调仓收益 = Δ占净值比(pp)为权重乘验证区间涨跌(含退出清仓，减持反向计收益)；'
                  '综合得分 = 50% 持仓表现分位 + 50% 调仓收益分位，近期季度指数衰减加权(半衰期4季)，纳入最新季度至今表现',
        'min_q': JJ.MIN_Q, 'total_funds': total, 'half_life': JJ.HALF,
        'hold_w': JJ.HOLD_W, 'trade_w': JJ.TRADE_W, 'latest': L,
        'now_ret_label': L + '调仓至今', 'cov_min_pp': JJ.MIN_COV,
    }
    acc = JJ.compute_accum(d)
    d['meta']['accum'] = acc
    d['meta']['accum_note'] = acc['note']
    d['meta']['consensus'] = JJ.compute_consensus(d)

    js = 'window.JJ_DATA=' + json.dumps(d, ensure_ascii=False, separators=(',', ':')) + ';'
    open(DATA, 'w', encoding='utf-8').write(js)
    json.dump({
        'tool': 'jijin', 'generated_at': now_str, 'nowQ': NOWQ,
        'updated': [], 'window': quarters,
    }, open(REPORT, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    log(f'[OK] {DATA} {len(js) / 1024 / 1024:.2f} MB · 基金 {len(out_funds)} (A={d["meta"]["universe"]["n_a"]}, HK={d["meta"]["universe"]["n_hk"]}, PM={d["meta"]["universe"]["n_pm"]}) · 股票 {len(stocks)} · 参评 {total} · 耗时 {(time.time() - t0) / 60:.1f} 分钟')


if __name__ == '__main__':
    main()
