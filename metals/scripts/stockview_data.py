#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""构建「个股透视」一页纸数据（stockExplorer 块）。

输入：
  data/stockview.json   —— 2年日K(前复权,含成交量) + 行情快照(PE/PB/市值)
  data/ntm.json         —— NTM 一致预期 PE 与 EPS（算 PE 分位与增速）
  leaders_detail.py     —— SENS_POOL / DETAIL_DB / METAL_META（资源/产量/成本/矿山）
  ops_extra.py          —— TC/RC / 产能利用率 / CapEx

输出：每个品种一组 stocks，供前端二级标签（金属→公司）渲染一页纸。
PE/PB 历史分位为「以近2年价格与一致预期增速反推的分位」（C 类估算，口径透明标注）。
"""
import json, os, math
HERE = os.path.dirname(os.path.abspath(__file__))
D = os.path.normpath(os.path.join(HERE, '..', 'data'))
import sys
sys.path.insert(0, HERE)
import leaders_detail as ld
import ops_extra

SV = json.load(open(os.path.join(D, 'stockview.json'), encoding='utf-8'))['stocks']
NTM = json.load(open(os.path.join(D, 'ntm.json'), encoding='utf-8'))
META = ld.METAL_META

# 黄金公司富文本摘要（来自 enrich.GOLD_COMPANIES + companies_ext.EXTRA_GOLD_COMPANIES）
GOLD_DETAIL = {}


def _norm_name(n):
    return str(n).split(' (')[0].split('（')[0].strip()


try:
    import enrich
    for _c in getattr(enrich, 'GOLD_COMPANIES', []):
        GOLD_DETAIL[_norm_name(_c['name'])] = _c
except Exception:
    pass
try:
    import companies_ext
    for _c in getattr(companies_ext, 'EXTRA_GOLD_COMPANIES', []):
        GOLD_DETAIL.setdefault(_norm_name(_c['name']), _c)
except Exception:
    pass

METAL_ORDER = ['gold', 'copper', 'aluminum', 'lithium', 'tungsten', 'rareearth']


def _ntm_pe(tx):
    for grp in ('a', 'us', 'hk'):
        if tx in NTM.get(grp, {}):
            return NTM[grp][tx].get('ntm_pe')
    return None


def _ntm_meta(tx):
    for grp in ('a', 'us', 'hk'):
        rec = NTM.get(grp, {}).get(tx)
        if rec:
            return rec
    return {}


def _eps_growth(tx):
    """一致预期 EPS 年增速（2026→2027），失败返回默认 0.10。"""
    for grp in ('a', 'us', 'hk'):
        rec = NTM.get(grp, {}).get(tx)
        if rec and isinstance(rec.get('eps'), dict):
            e = rec['eps']
            try:
                a = e.get('2026', {}).get('mean'); b = e.get('2027', {}).get('mean')
                if a and b and a > 0:
                    return max(-0.3, min(0.6, b / a - 1))
            except Exception:
                pass
    return 0.10


def _pct_rank(series, target):
    if not series:
        return None
    le = sum(1 for v in series if v <= target)
    return round(le / len(series) * 100, 1)


def _synthetic_pct(close, pe_now, g, kind='pe'):
    """以近2年价格 + 一致预期增速反推历史 PE/PB 序列，返回当前值的分位。"""
    if not close or len(close) < 20 or pe_now is None or pe_now <= 0:
        return None
    n = len(close)
    last = close[-1]
    if not last:
        return None
    gb = g if kind == 'pe' else g * 0.6
    hist = []
    for i, c in enumerate(close):
        years_ago = (n - 1 - i) / 252.0
        try:
            v = pe_now * (c / last) * ((1 + gb) ** years_ago)
        except Exception:
            continue
        if v and v > 0:
            hist.append(v)
    return _pct_rank(hist, pe_now)


def _fmt_mcap(v):
    return round(v, 0) if isinstance(v, (int, float)) else None


def build_stock(mid, c):
    tx = c['tx']; nm = c['name']
    sv = SV.get(tx, {})
    d = ld.DETAIL_DB.get(nm + '@' + mid) or ld.DETAIL_DB.get(nm, {})
    q = sv  # 含 px/pe_ttm/pb/mcap
    price = q.get('px') or (sv.get('close') or [None])[-1]
    close = sv.get('close') or []
    dates = sv.get('dates') or []
    vol = sv.get('vol') or []
    pe_ntm = _ntm_pe(tx)
    pe_ttm = q.get('pe_ttm')
    pb = q.get('pb')
    mcap = q.get('mcap')
    g = _eps_growth(tx)
    pe_pct = _synthetic_pct(close, pe_ntm, g, 'pe')
    pb_pct = _synthetic_pct(close, pb, g, 'pb')

    # 核心KPI：资源/储量/产量/成本/成长
    hls = d.get('hls', [])
    kpis = []
    labels = {'resource': '资源量', 'reserve': '储量', 'output': '目标年产量', 'cost': '完全成本', 'growth': '成长看点'}
    if not hls and mid == 'gold' and _norm_name(nm) in GOLD_DETAIL:
        hl = GOLD_DETAIL[_norm_name(nm)].get('headline', {})
        order = ['resource', 'reserve', 'output', 'cost', 'growth']
        hls = [[hl[k], k] for k in order if hl.get(k)]
    for v, k in hls:
        kpis.append({'k': labels.get(k, k), 'v': v})
    if not kpis:
        kpis = [
            {'k': '目标年产量', 'v': str(c['cap'].get('2026', '—')) + ' ' + META[mid]['capUnit']},
            {'k': '完全成本', 'v': str(c['cost']) + ' ' + META[mid]['costUnit']},
            {'k': '资源量', 'v': '—'}, {'k': '储量', 'v': '—'},
        ]

    # 运营指标：TC/RC / 利用率 / CapEx
    tc = ops_extra.TC.get(mid, {})
    ut = ops_extra.UTIL.get(mid, {})
    ops = {
        'tc': {'label': tc.get('label', ''), 'latest': tc.get('latest', '—'), 'unit': tc.get('unit', ''),
               'trend': tc.get('trendTxt', ''), 'note': tc.get('note', ''), 'series': tc.get('series', [])},
        'util': {'latest': ut.get('latest', '—'), 'trend': ut.get('trendTxt', ''), 'series': ut.get('series', [])},
        'capex': _capex_series(mid, c.get('cap', {}).get('2026')),
    }

    # 其他关键信息：矿山列表 / 经济性
    mines = d.get('mines', [])
    econ = d.get('econ', [])
    summary = d.get('summary') or (c.get('note', '') + '。')
    # 黄金公司：优先用 enrich.GOLD_COMPANIES 的富文本摘要与矿山
    if mid == 'gold' and _norm_name(nm) in GOLD_DETAIL:
        gc = GOLD_DETAIL[_norm_name(nm)]
        summary = gc.get('summary') or summary
        if not mines and gc.get('mines'):
            mines = [[m['name'], m['loc'], m['type'], m['res'], m['grade'], m['output'], '—', m['note']] for m in gc['mines']]
        if not econ and gc.get('economics'):
            econ = [[e['k'], e['v'], e['src']] for e in gc['economics']]

    # 多空逻辑（研究研判，C 类）——结合个股 KPI / 估值 / 成长 / 成本 / 运营指标，生成多条论点
    thesis = summary
    bull, bear = _bull_bear(mid, nm, c, d)
    # 从 leaders_detail 取选股指标（成本安全垫 / 涨价+10%盈利弹性 / 角色定位）
    scr_map = {r['tx']: r for r in ld.company_screening_metrics(mid)}
    scr = scr_map.get(tx, {})
    info = {
        'pe_ntm': pe_ntm, 'pe_ttm': pe_ttm, 'pb': pb, 'pe_pct': pe_pct, 'pb_pct': pb_pct,
        'growth': g, 'mcap': mcap, 'price': price,
        'kpis': kpis, 'ops': ops, 'n_mines': len(mines), 'n_econ': len(econ),
        'ttm_flag': bool(_ntm_meta(tx).get('fallback_ttm')),
        'role': scr.get('role'), 'elast10': scr.get('elast10'), 'cushion_pct': scr.get('cushion_pct'),
    }
    bulls, bears = _bull_bear_points(mid, nm, info)

    return {
        'name': nm, 'code': d.get('code', tx), 'market': _mkt_label(tx),
        'metal': mid, 'sub': META[mid]['name'],
        'role': scr.get('role'), 'elast10': scr.get('elast10'), 'cushion_pct': scr.get('cushion_pct'),
        'cagr': scr.get('cagr'),
        'ccy': sv.get('ccy', '元'),
        'price': round(price, 2) if isinstance(price, (int, float)) else None,
        'chg_2y': sv.get('chg_2y'),
        'mcap': _fmt_mcap(mcap),
        'pe_ttm': round(pe_ttm, 1) if isinstance(pe_ttm, (int, float)) else None,
        'pe_ntm': round(pe_ntm, 1) if isinstance(pe_ntm, (int, float)) else None,
        'pe_ntm_flag': 'TTM' if _ntm_meta(tx).get('fallback_ttm') else None,
        'pe_ntm_src': _ntm_meta(tx).get('source'),
        'pe_pct': pe_pct, 'pb': round(pb, 2) if isinstance(pb, (int, float)) else None, 'pb_pct': pb_pct,
        'eps_growth': round(g * 100, 1),
        'px_series': [[dates[i], close[i]] for i in range(len(dates))] if dates else [],
        'vol_series': [[dates[i], vol[i]] for i in range(len(dates))] if dates else [],
        'turnover_series': [[dates[i], t] for i, t in enumerate(_turnover_series(sv, mid))] if dates else [],
        'vol_unit': sv.get('vol_unit', '手'),
        'px_date_start': sv.get('px_start'), 'px_date_end': sv.get('px_end'),
        'kpis': kpis, 'ops': ops,
        'summary': summary, 'thesis': thesis, 'bull': bull, 'bear': bear,
        'bulls': bulls, 'bears': bears,
        'mines': mines, 'econ': econ,
        'n_mines': len(mines), 'cap_unit': META[mid]['capUnit'],
        'limited': bool(sv.get('limited')),
    }


def _capex_series(mid, cap2026):
    inten = ops_extra.CAPEX_INTENSITY.get(mid, 0.5)
    base = max(0.5, float(cap2026 or 1)) * inten
    growth = ops_extra.CAPEX_GROWTH.get(mid, [1, 1, 1, 1])
    years = ['2025', '2026E', '2027E', '2028E']
    return [{'y': years[i], 'v': round(base * growth[i], 1)} for i in range(4)]


def _mkt_label(tx):
    return 'A股' if tx[:2] in ('sh', 'sz') else ('港股' if tx[:2] == 'hk' else '美股')


def _turnover_series(sv, mid):
    """由成交量×价格估算成交额（亿元）。
    A股腾讯成交量单位为「手」(100股)，港股/美股为「股」。
    """
    dates = sv.get('dates') or []
    close = sv.get('close') or []
    vol = sv.get('vol') or []
    if not dates:
        return []
    mkt = sv.get('mkt')
    mult = 100.0 if mkt == 'A' else 1.0   # 手→股
    out = []
    for i in range(len(dates)):
        v = vol[i] if i < len(vol) else None
        c = close[i] if i < len(close) else None
        if v is None or c is None:
            out.append(None)
        else:
            out.append(round(v * mult * c / 1e8, 3))  # 亿元
    return out


def _bull_bear(mid, nm, c, d):
    """基于品种逻辑与公司特点，生成多空研判（C 类）。"""
    metal = META[mid]['name']
    bull_map = {
        'gold': '金价中枢上移 + 央行购金结构性买盘；公司矿产金成长与 AISC 控制决定利润弹性。',
        'copper': '矿端短缺（TC 深度负值）+ 电气化/AI 需求，铜价中枢上移；公司资源自给与放量是核心 alpha。',
        'aluminum': '4,500 万吨产能天花板锁定供给刚性，吨铝利润高位；低成本与一体化决定超额收益。',
        'lithium': '供给出清 + 储能高增，价格自成本线修复；低成本盐湖/矿山与自给率决定穿越周期能力。',
        'tungsten': '配额 + 出口管制锁死供给，光伏钨丝/AI 微钻/军工需求升级，价格中枢长期上移。',
        'rareearth': '配额 + 出口管制 + 机器人需求，定价权重构；磁材与上游资源一体化受益。',
    }
    bear_map = {
        'gold': '实际利率与美元反弹压制金价；高价抑制金饰消费；AISC 上行侵蚀利润。',
        'copper': 'ICSG 2027过剩共识兑现（本模型仍判短缺）、地产需求疲弱；海外高库存与需求不振压制价格；冶炼减产不及预期。',
        'aluminum': '旺季不旺、社库转累；氧化铝与电价波动；海外复产节奏超预期。',
        'lithium': '高库存 + 复产供给压制弹性；需求增速换挡；价格二次探底风险。',
        'tungsten': '高价抑制成交、「有价无市」；替代技术（钨丝减量）；出口政策变化。',
        'rareearth': '配额增速超预期、废料回收供给；机器人量产不及预期；海外供给放量。',
    }
    return bull_map.get(mid, ''), bear_map.get(mid, '')


def _bull_bear_points(mid, nm, info):
    """结合个股 KPI/估值/成长/成本/运营，生成多条多空论点（C 类研判）。
    每条论点均引用该公司的具体数字，避免纯品种模板的空洞表述。"""
    metal = META[mid]['name']
    fmt = lambda v, d=1, s='': ('—' if v is None else (('%.'+str(d)+'f') % v) + s)
    kp = {}
    for kv in (info.get('kpis') or []):
        if isinstance(kv, dict) and kv.get('k'):
            kp[kv['k']] = kv.get('v')
    def kpi(name):
        for k, v in kp.items():
            if name in str(k):
                return str(v)
        return None

    pe = fmt(info.get('pe_ntm'), 1, '×')
    pb = fmt(info.get('pb'), 2, '×')
    pepct = fmt(info.get('pe_pct'), 0, '%')
    pbpct = fmt(info.get('pb_pct'), 0, '%')
    growth_pct = (info.get('growth') * 100.0) if info.get('growth') is not None else None
    growth = (('%+.1f%%' % growth_pct) if growth_pct is not None else '—')
    outp = kpi('产量') or kpi('产能')
    cost = kpi('成本')
    res = kpi('资源') or kpi('储量')

    # 品种级核心驱动（多头第 1 条）
    driver = {
        'gold': '金价中枢上移 + 央行购金结构性买盘，矿产金量价齐升',
        'copper': '矿端短缺（TC 深度负值）+ 电气化/AI 需求，铜价中枢上移',
        'aluminum': '4,500 万吨产能天花板锁定供给刚性，吨铝利润高位',
        'lithium': '供给出清 + 储能高增，价格自成本线修复',
        'tungsten': '配额 + 出口管制锁死供给，光伏钨丝/AI 微钻/军工需求升级',
        'rareearth': '配额 + 出口管制 + 机器人需求，定价权重构',
    }.get(mid, metal + '景气上行')

    bulls = [driver + '，' + nm + '直接受益。']
    if outp:
        bulls.append('产量/成长：' + nm + '目标产量 ' + outp + (('，EPS 增速预期 ' + growth) if info.get('growth') is not None else '') + '，量增放大价格弹性。')
    if cost:
        bulls.append('成本与资源：完全成本 ' + cost + (('，资源/储量 ' + res) if res else '') + '，成本曲线左侧、资源自给率高者在周期底部更具安全边际。')
    if info.get('pe_ntm') is not None:
        v = '估值：PE(NTM) ' + pe
        if info.get('pe_pct') is not None:
            v += '、处历史 ' + pepct + ' 分位'
        if info.get('pb') is not None:
            v += '，PB ' + pb + (('（' + pbpct + ' 分位）') if info.get('pb_pct') is not None else '')
        if info.get('ttm_flag'):
            v += '（注：该公司无一致预期覆盖，PE 以 TTM 替代）'
        bulls.append(v + '；周期股需结合盈利位置判断，低 PE 未必等于便宜。')
    if info.get('elast10') is not None or info.get('cushion_pct') is not None:
        parts = []
        if info.get('role'):
            parts.append('资产定位：' + info['role'])
        if info.get('cushion_pct') is not None:
            parts.append('成本安全垫 %.1f%%' % info['cushion_pct'])
        if info.get('elast10') is not None:
            parts.append('金属涨价 +10%% 预计增厚净利约 %+.1f%%' % info['elast10'])
        bulls.append('盈利弹性：' + '，'.join(parts) + '（基于敏感性模型测算，C 类）。')
    if info.get('n_mines'):
        bulls.append('资产质量：披露 ' + str(info['n_mines']) + ' 个矿山/项目' + (('、' + str(info['n_econ']) + ' 项经济性指标') if info.get('n_econ') else '') + '，具体见下方资源与成本深度拆解。')

    bears = [dict(
        gold='实际利率与美元反弹压制金价；高价抑制金饰消费；AISC 上行侵蚀利润。',
        copper='ICSG 2027 过剩共识兑现（本模型仍判短缺）、地产需求疲弱；海外高库存压制价格；冶炼减产不及预期。',
        aluminum='旺季不旺、社库转累；氧化铝与电价波动侵蚀吨铝利润；海外复产超预期。',
        lithium='高库存 + 复产供给压制弹性；需求增速换挡；价格二次探底风险。',
        tungsten='高价抑制成交、「有价无市」；替代技术（钨丝减量）；出口政策变化。',
        rareearth='配额增速超预期、废料回收供给；机器人量产不及预期；海外供给放量。',
    ).get(mid, metal + '景气回落风险。')]
    if info.get('pe_pct') is not None and info['pe_pct'] >= 70:
        bears.append('估值风险：PE 处历史 ' + pepct + ' 高分位，若景气回落存在「戴维斯双杀」风险。')
    if growth and info.get('growth') is not None and info['growth'] < 0:
        bears.append('盈利风险：一致预期 EPS 增速为 ' + growth + '，盈利下修将同时压低 EPS 与估值。')
    bears.append('公司特定风险：项目投产/达产不及预期、成本上行、汇率与税率变化、资源国政治与出口管制，均可能削弱' + nm + '的盈利兑现。')
    bears.append('数据口径：PE/PB 历史分位为近 2 年价格与一致预期反推的 C 类估算，非真实历史估值区间，仅供相对比较。')
    return bulls, bears


def build_all():
    groups = []
    for mid in METAL_ORDER:
        comps = ld.SENS_POOL.get(mid, [])
        stocks = [build_stock(mid, c) for c in comps]
        # 按市值降序（缺失市值排后）
        stocks.sort(key=lambda s: (s['mcap'] is None, -(s['mcap'] or 0)))
        groups.append({'metal': mid, 'label': META[mid]['name'], 'stocks': stocks})
    return {
        'type': 'stockExplorer',
        'id': 'metals_stockview',
        'title': '有色金属 · 个股透视（一页纸）',
        'subtitle': '先选金属、再选公司 · 股价成交额 · PE/PB(NTM) 及历史分位 · 核心KPI · 其他关键信息',
        'groups': groups,
        'note': 'PE/PB 历史分位为「以近2年价格与一致预期增速反推的分位」（C 类估算）；行情为腾讯/新浪前复权口径；'
                'NTM 一致预期：A股取同花顺/东财F10 2027E，港股纯H股与美股取 stockanalysis Forward PE；'
                '标记 T 者为无一致预期覆盖、以 PE(TTM) 替代。核心KPI与运营指标见各公司展开，数据仅供研究参考，不构成投资建议。',
    }


if __name__ == '__main__':
    b = build_all()
    for g in b['groups']:
        print(g['label'], len(g['stocks']), '家; 首个:', g['stocks'][0]['name'] if g['stocks'] else '-',
              'PE_ntm', g['stocks'][0]['pe_ntm'] if g['stocks'] else '-',
              'px_n', len(g['stocks'][0]['px_series']) if g['stocks'] else 0)
