#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""基金季报重仓 · 构建/更新（单一入口）

口径
----
* 存量：仓库内的 ../data.js 就是本地数据库，构建时先读进缓存，不重复抓。
* 增量：所有新增内容一律实时走线上公开接口，抓完写回 ../data.js。
  基金清单      fund.eastmoney.com/js/fundcode_search.js
  规模排名      fundmobapi FundMNRank（按期末净资产排序，分页）
  季报重仓      fundf10 FundArchivesDatas.aspx?type=jjcc（按年取，年报全量→取前十大）
  单位净值      fund.eastmoney.com/pingzhongdata/{code}.js
  季报公布日    api.fund.eastmoney.com/f10/JJGG（定期报告，次新基金回退上市交易公告书）
  个股行业      datacenter-web F10（A股 EM2016 / 港股 BELONG_INDUSTRY）
  季末收盘价    腾讯行情 K线（日线 640 根 + 周线 220 根，前复权；每次全量重取保证同一复权基准）
  现价/总市值   腾讯行情 qt.gtimg.cn
* 样本：A 股境内权益基金按规模取 TOP N（默认 300）+ 港股重仓占比 ≥20% 的基金，
  按基金代码去重（两者都满足者计为 A 股 TOP）。
* 季度窗口按"今天"动态推导（季末 + 20 天视为已披露），不写死年份。

用法
----
    python3 build.py                 # 增量更新（存量复用，增量线上抓）
    python3 build.py --refresh       # 忽略本地缓存，全部重抓
    python3 build.py --a-top 300     # A 股规模取前 300
    python3 build.py --out /tmp/x.js # 输出到别处（调试）
"""
import argparse, datetime, json, os, re, sys, time
from concurrent.futures import ThreadPoolExecutor, as_completed

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import lib_jj as JJ

TOOL = os.path.abspath(HERE + '/..')
DATA = TOOL + '/data.js'
CACHE = os.path.join(HERE, 'cache')

DOMESTIC_TYPES = ('股票型', '混合型-偏股', '混合型-灵活', '混合型-平衡', '指数型-股票')
OFFSHORE_KW = ('QDII', '海外', '港股', '恒生', 'H股', '香港', '沪港深', '深港', '港股通', '纳斯达克',
               '标普', '道琼斯', '美国', '日本', '欧洲', '德国', '法国', '英国', '亚太', '新兴市场',
               '全球', '中概', '东南亚', '印度', '越南', '沙特', '瑞士', '国际', '中资')
HK_PROBE_KW = ('港股', '恒生', 'H股', '香港', '沪港深', '深港', '港股通', '海外', 'QDII', '中概',
               '纳斯达克', '标普', '全球', '亚太', '新兴', '美国', '日本', '欧洲', '印度', '越南')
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


# ------------------------------------------------------------ 季度窗口
def quarter_window(n=12, today=None):
    today = today or datetime.date.today()
    labels = []
    for y in range(today.year - 6, today.year + 1):
        for q in (1, 2, 3, 4):
            end = datetime.date.fromisoformat(JJ.qend(f'{y}Q{q}'))
            if end + datetime.timedelta(days=20) <= today:
                labels.append(f'{y}Q{q}')
    return labels[-n:]


# ------------------------------------------------------------ 存量导入
def read_local():
    if not os.path.exists(DATA):
        return None
    try:
        s = open(DATA, encoding='utf-8').read()
        return json.loads(s[len('window.JJ_DATA='):-1])
    except Exception:
        return None


def seed_cache(d, quarters):
    """把本地 data.js 的存量导入缓存，避免重复抓取。"""
    hc = load('holdings.json', {})
    pc = load('pub.json', {})
    ic = load('ind.json', {})
    n_h = n_p = n_i = 0
    for f in d.get('funds', []):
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


# ------------------------------------------------------------ 1. 基金清单
def step_funds():
    funds = JJ.fund_list()
    log(f'[1] 基金清单 {len(funds)} 只（线上）')
    return funds


# ------------------------------------------------------------ 2. 规模（线上全量排名）
def step_scale_bulk(refresh=False):
    """全市场期末净资产排序（30 条/页，页间并发）；当天有效缓存，规模按季变化。"""
    today = datetime.date.today().isoformat()
    if not refresh:
        c = load('scale.json', {})
        if c.get('date') == today and c.get('data'):
            log(f'[2] 规模排名 {len(c["data"])} 只（本地当日缓存）')
            return c['data']
    def page(i):
        url = (MOB + 'FundMNRank?FundType=0&SortColumn=ENDNAV&SortType=desc'
               f'&pageIndex={i}&pageSize=30&plat=Iphone&product=EFund&version=6.3.8&deviceid=1')
        s = JJ.http_get(url, headers={'User-Agent': JJ.UA['User-Agent']}, tries=3)
        if not s:
            return i, []
        try:
            return i, json.loads(s).get('Datas') or []
        except Exception:
            return i, []
    _, first = page(1)
    total = 0
    s = JJ.http_get(MOB + 'FundMNRank?FundType=0&SortColumn=ENDNAV&SortType=desc'
                    '&pageIndex=1&pageSize=30&plat=Iphone&product=EFund&version=6.3.8&deviceid=1',
                    headers={'User-Agent': JJ.UA['User-Agent']})
    try:
        total = int(json.loads(s).get('TotalCount') or 0)
    except Exception:
        total = 0
    pages = min(max(1, (total + 29) // 30), 260)   # 有净资产的基金集中在前段，尾部为空值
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
    log(f'[2] 规模排名 {len(out)} 只（线上，期末净资产，共 {pages} 页）')
    save('scale.json', {'date': today, 'data': out})
    return out


def base_name(name):
    n = re.sub(r'[（(][A-Za-z]?[）)]$', '', name)
    n = re.sub(r'[ABCDEFHIY]$', '', n)
    return n.strip()


def pick_a_share(funds, scale, top_n):
    cand = []
    for f in funds:
        if not any(t in f['type'] for t in DOMESTIC_TYPES):
            continue
        if any(k in f['name'] + f['type'] for k in OFFSHORE_KW):
            continue
        if scale.get(f['code'], 0) <= 0:
            continue
        cand.append(f)
    seen, uniq = set(), []
    for f in sorted(cand, key=lambda x: x['code']):
        b = base_name(f['name'])
        if b in seen:
            continue
        seen.add(b)
        uniq.append(f)
    uniq.sort(key=lambda f: -scale.get(f['code'], 0))
    return uniq[:top_n]


# ------------------------------------------------------------ 3. 持仓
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
    """移动端持仓接口（最新季），快速判断港股占比，命中即省掉一次季报页抓取。"""
    url = MOB + f'FundMNInverstPosition?FCODE={code}&deviceid=1&plat=Iphone&product=EFund&version=6.3.8'
    s = JJ.http_get(url, headers={'User-Agent': JJ.UA['User-Agent']}, tries=2)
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


# ------------------------------------------------------------ 4. 净值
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


# ------------------------------------------------------------ 5. 公布日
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


# ------------------------------------------------------------ 6. 行情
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
    """季末收盘价：日线 640 根（近 2.5 年，精确到交易日）+ 周线 220 根（更早季度兜底）。
    每次全量重取，保证同一时点的复权基准一致，避免本地缓存与线上复权漂移。"""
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
                p[q] = series[cand[-1]]
        if p:
            out[c] = p
    log(f'[6] 季末价覆盖 {len(out)}/{len(codes_hk)} 只（线上）')
    return out


def step_quotes(codes_hk):
    q = JJ.batch_quotes([JJ.tx_prefix(c, hk) for c, hk in codes_hk])
    log(f'[6] 现价/总市值 {len(q)}/{len(codes_hk)} 只（线上）')
    return q


# ------------------------------------------------------------ 7. 组装
def main():
    global WORKERS, DATA, CACHE
    ap = argparse.ArgumentParser()
    ap.add_argument('--a-top', type=int, default=300)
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

    scale = step_scale_bulk(args.refresh)
    a_pick = pick_a_share(funds, scale, args.a_top)
    a_codes = [f['code'] for f in a_pick]
    log(f'[2] A 股规模 TOP {len(a_codes)}（门槛 {scale.get(a_codes[-1], 0):.1f} 亿 · 榜首 {scale.get(a_codes[0], 0):.1f} 亿）')

    holdings = load('holdings.json', {})
    hk_cand = list(dict.fromkeys([f['code'] for f in funds if any(k in f['name'] for k in HK_PROBE_KW)] + a_codes))
    need_probe = [c for c in hk_cand if c not in a_codes and not (holdings.get(c) or {}).get(L)]
    log(f'[3] 港股候选 {len(hk_cand)} 只，其中需线上快查 {len(need_probe)} 只')

    pcz = load('probe.json', {})
    ratios = pcz.get('data', {}) if pcz.get('q') == L else {}
    need_probe = [c for c in need_probe if c not in ratios]
    log(f'[3] 港股快查缓存命中 {len(pcz.get("data", {})) if pcz.get("q") == L else 0} 只，仍需线上 {len(need_probe)} 只')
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
    for c in hk_cand:
        if c in a_codes:
            continue
        h = (holdings.get(c) or {}).get(L, {}).get('h')
        r = hk_ratio(h) if h else ratios.get(c, 0.0)
        if r >= HK_MIN_RATIO:
            hk_extra.append(c)
    log(f'[3] 港股高配（≥{HK_MIN_RATIO:.0f}%）{len(hk_extra)} 只（与 A 股 TOP 去重后新增）')

    selected = list(dict.fromkeys(a_codes + hk_extra))
    log(f'[3] 入选 {len(selected)} 只（A股TOP {len(a_codes)} / 港股高配 {len(hk_extra)}）')

    holdings = step_holdings(selected, quarters, args.refresh)
    selected = [c for c in selected if holdings.get(c)]
    log(f'[3] 有持仓数据 {len(selected)} 只')

    navs = step_nav(selected)
    pubs = step_pub(selected, args.refresh)

    stock_names = {}
    for c in selected:
        for q, box in (holdings.get(c) or {}).items():
            if q in quarters:
                for h in box['h']:
                    _clean_nm = re.sub(r'-一千$', '', str(h['name'] or '')).strip()
                    if _clean_nm == '金斯瑞生物': _clean_nm = '金斯瑞生物科技'
                    stock_names.setdefault(h['code'], _clean_nm or h['name'])
    codes_hk = [(c, len(c) == 5 and c.isdigit()) for c in sorted(stock_names)]
    log(f'[6] 股票全集 {len(codes_hk)} 只')

    ind = step_industry(codes_hk, args.refresh)
    prices = step_prices(codes_hk, quarters)
    quotes = step_quotes(codes_hk)

    stocks = {}
    for c, hk in codes_hk:
        em = ind.get(c, '')
        p = prices.get(c, {})
        q = quotes.get(c) or {}
        if q.get('px'):
            p[NOWQ] = q['px']
        stocks[c] = {'name': stock_names[c], 'hk': hk, 'em': em, 'gics': JJ.em_to_gics(em),
                     'p': p, 'now': q.get('px'), 'cap': q.get('cap')}
    log(f'[6] 行业未归类 {sum(1 for s in stocks.values() if s["gics"] == "其他")} 只')

    out_funds = []
    for c in selected:
        f = fundmap[c]
        hd = {q: v for q, v in (holdings.get(c) or {}).items() if q in quarters}
        if not hd:
            continue
        latest_h = (hd.get(L) or {}).get('h') or []
        navq, navseries = {}, []
        arr = navs.get(c) or []
        if arr:
            idx = {}
            for d, n in arr:
                k = f"{int(d[:4])}Q{(int(d[5:7]) - 1) // 3 + 1}"
                if k in quarters and (k not in idx or d > idx[k][0]):
                    idx[k] = (d, n)
            navq = {k: v[1] for k, v in idx.items()}
            cut = JJ.qend(quarters[0])
            series = [[d, n] for d, n in arr if d >= cut]
            step = max(1, len(series) // 160)
            navseries = series[::step][-160:]
            if series and navseries and navseries[-1][0] != series[-1][0]:
                navseries.append(series[-1])
        pub = pubs.get(c) or {}
        out_funds.append({
            'code': c, 'name': f['name'], 'type': f['type'],
            'scale': round(scale.get(c, 0), 1),
            'tag': 'a' if c in a_codes else 'hk',
            'hk': round(hk_ratio(latest_h), 2),
            'updated': (hd.get(L) or {}).get('end', ''),
            'pub': pub.get('pub', ''), 'pubtitle': pub.get('title', ''),
            'quarters': hd, 'navq': navq, 'navs': navseries,
        })
    out_funds.sort(key=lambda f: (-f['scale'], f['code']))

    d = {'meta': {'generated_at': datetime.datetime.now().strftime('%Y-%m-%d %H:%M'),
                  'latest': L, 'prev': P, 'quarters': quarters,
                  'n_funds': len(out_funds), 'n_stocks': len(stocks),
                  'universe': {'a_top': args.a_top, 'hk_min': HK_MIN_RATIO,
                               'n_a': sum(1 for f in out_funds if f['tag'] == 'a'),
                               'n_hk': sum(1 for f in out_funds if f['tag'] == 'hk')}},
         'funds': out_funds, 'stocks': stocks}

    skill, total, nowq = JJ.compute_skill(d)
    d['meta']['skill'] = skill
    d['meta']['skill_note'] = {
        'method': '双维度综合：持仓表现 = 季度末披露持仓(按占净值比加权)在验证期的平均涨跌；'
                  '调仓收益 = Δ占净值比(pp)为权重乘验证区间涨跌(减持反向)；'
                  '综合 = 50%持仓表现 + 50%调仓收益，近期季度指数衰减加权(半衰期4季)，纳入最新季度至今表现',
        'min_q': JJ.MIN_Q, 'total_funds': total, 'half_life': JJ.HALF,
        'hold_w': JJ.HOLD_W, 'trade_w': JJ.TRADE_W, 'latest': L,
        'now_ret_label': L + '调仓至今', 'cov_min_pp': JJ.MIN_COV}
    acc = JJ.compute_accum(d)
    d['meta']['accum'] = acc
    d['meta']['accum_note'] = acc['note']

    js = 'window.JJ_DATA=' + json.dumps(d, ensure_ascii=False, separators=(',', ':')) + ';'
    open(DATA, 'w', encoding='utf-8').write(js)
    log(f'[OK] {DATA} {len(js) / 1024 / 1024:.2f} MB · 基金 {len(out_funds)} · 股票 {len(stocks)} · '
        f'参评 {total} · 耗时 {(time.time() - t0) / 60:.1f} 分钟')


if __name__ == '__main__':
    main()
