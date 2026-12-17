#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""P1 增量模块：策略回测 / 资金流与持仓代理 / 跨品种相对价值信号。
所有可计算部分均基于真实本地数据（futures_hist.json 期货主力连续、market.json 行情/AH估值），
需外部付费源的部分（ETF 持仓、CFTC 持仓）给出框架与口径说明，不编造数字。
输出 block 列表，由 build_data.py import 后加入总览页。
"""
import json, os, math

D = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'data'))
FH = json.load(open(os.path.join(D, 'futures_hist.json'), encoding='utf-8'))
MK = json.load(open(os.path.join(D, 'market.json'), encoding='utf-8'))
NTM = json.load(open(os.path.join(D, 'ntm.json'), encoding='utf-8'))
SER = FH.get('series', {})
Q = MK.get('quotes', {})


def _bars(sym):
    s = SER.get(sym)
    return s.get('bars', []) if s else []


def _ma(vals, win):
    out = []
    for i in range(len(vals)):
        out.append(None if i + 1 < win else sum(vals[i-win+1:i+1]) / win)
    return out


def _maxdd(nav):
    peak = nav[0]; mdd = 0
    for v in nav:
        peak = max(peak, v)
        if peak > 0:
            mdd = min(mdd, v / peak - 1)
    return mdd * 100


# ============ 模块1：MA20/60 双均线择时策略回测 ============
def strategy_backtest_block():
    cfg = [
        ('AU0', '沪金'), ('CU0', '沪铜'), ('AL0', '沪铝'), ('LC0', '碳酸锂'),
    ]
    rows = []
    nav_charts = {}
    for sym, name in cfg:
        bars = _bars(sym)
        if len(bars) < 80:
            continue
        dates = [b['d'] for b in bars]
        close = [b['c'] for b in bars]
        ma20, ma60 = _ma(close, 20), _ma(close, 60)
        # 只做多：MA20>MA60 持有，否则空仓；换月跳空当作真实价格处理（趋势观察口径）
        pos = [0] * len(close)
        for i in range(1, len(close)):
            if ma20[i] and ma60[i]:
                pos[i] = 1 if ma20[i] > ma60[i] else 0
            else:
                pos[i] = 0
        cost = 0.0005  # 单边 5bp
        nav, bh = [1.0], [1.0]
        trades, win = [], None
        for i in range(1, len(close)):
            r = close[i] / close[i-1] - 1
            turn = abs(pos[i] - pos[i-1])
            strat_r = pos[i-1] * r - turn * cost
            nav.append(nav[-1] * (1 + strat_r))
            bh.append(bh[-1] * (1 + r))
            # 记录每次平仓交易盈亏
            if pos[i-1] == 1 and pos[i] == 0 and win is not None:
                trades.append(close[i] / win - 1)
                win = None
            elif pos[i-1] == 0 and pos[i] == 1:
                win = close[i]
        if win is not None and pos[-1] == 1:
            trades.append(close[-1] / win - 1)
        n = len(nav)
        years = n / 252.0
        ann = (nav[-1] ** (1/years) - 1) * 100 if years > 0 else 0
        bh_ann = (bh[-1] ** (1/years) - 1) * 100 if years > 0 else 0
        rets = [nav[i]/nav[i-1]-1 for i in range(1, n)]
        sd = (sum((x - sum(rets)/len(rets))**2 for x in rets) / len(rets)) ** 0.5 if rets else 0
        sharpe = (sum(rets)/len(rets)) / sd * math.sqrt(252) if sd else 0
        wr = sum(1 for t in trades if t > 0) / len(trades) * 100 if trades else None
        rows.append({
            'name': name, 'ann': round(ann, 1), 'bh_ann': round(bh_ann, 1),
            'mdd': round(_maxdd(nav), 1), 'sharpe': round(sharpe, 2),
            'win': round(wr, 0) if wr is not None else None, 'ntrade': len(trades),
            'pos': int(pos[-1]),
        })
        # 净值曲线（近180点，采样日期标签）
        nav_charts[sym] = {
            'x': [dates[i][5:] for i in range(n)][-180:],
            'series': [
                {'name': name+'策略净值', 'type': 'line', 'data': [round(v, 3) for v in nav][-180:], 'color': '#c8322b', 'symbol': 'none', 'width': 2},
                {'name': '买入持有', 'type': 'line', 'data': [round(v, 3) for v in bh][-180:], 'color': '#9aa3ad', 'symbol': 'none', 'width': 1.3},
            ],
            'note': name + '：MA20上穿MA60做多/下穿平仓，单边成本5bp。近180交易日净值，起点=1。',
        }
    if not rows:
        return []
    cols = [
        {'key': 'name', 'label': '品种', 'align': 'left'},
        {'key': 'ann', 'label': '策略年化%', 'type': 'heat', 'digits': 1},
        {'key': 'bh_ann', 'label': '买入持有年化%', 'type': 'heat', 'digits': 1},
        {'key': 'mdd', 'label': '最大回撤%', 'digits': 1},
        {'key': 'sharpe', 'label': '夏普', 'digits': 2},
        {'key': 'win', 'label': '胜率%', 'digits': 0},
        {'key': 'ntrade', 'label': '交易次数', 'digits': 0},
        {'key': 'pos', 'label': '当前仓位', 'digits': 0},
    ]
    table = {'type': 'table', 'id': 'p1_backtest_table',
             'title': '趋势择时策略回测 · MA20/60（绩效汇总）',
             'subtitle': '真实期货主力连续｜只做多｜单边5bp｜近300交易日｜仓位1=持有',
             'columns': cols, 'rows': rows,
             'note': '回测为研究演示（C 类）：MA20 上穿 MA60 做多、下穿平仓，单边 5bp 成本，不含滑点/保证金/换月移仓成本；主力连续换月跳空按真实价格处理。胜率为平仓交易盈利占比。历史表现不代表未来，不构成投资建议。'}
    # 净值曲线 multichart（按品种切换）
    mcharts = {}
    tabs = []
    for sym, nm in cfg:
        if sym not in nav_charts: continue
        tabs.append({'key': sym, 'label': nm})
        mcharts[sym] = {
            'x': nav_charts[sym]['x'],
            'series': nav_charts[sym]['series'],
            'yAxes': [{'name': '净值'}],
            'height': 260,
            'note': nav_charts[sym]['note'],
            'csv': [['date']+[s['name'] for s in nav_charts[sym]['series']]] +
                   [[nav_charts[sym]['x'][i]]+[s['data'][i] for s in nav_charts[sym]['series']] for i in range(len(nav_charts[sym]['x']))],
        }
    chart = {'type': 'multichart', 'id': 'p1_backtest_nav',
             'title': '趋势择时策略 · 净值曲线（点击品种切换）',
             'subtitle': '策略净值 vs 买入持有｜起点=1｜近180交易日',
             'tabs': tabs, 'charts': mcharts, 'height': 260,
             'note': '点击标签切换品种。净值已扣除单边5bp成本；策略在震荡市易反复止损、单边趋势市表现更好，需结合品种趋势性判断。'}
    return [table, chart]


# ============ 模块2：资金流与持仓（代理指标 + 框架说明） ============
def flow_holdings_block():
    rows = []
    # 成交额代理：用真实日K近20日成交额 vs 前20日（成交量×收盘价估算，亿元）
    for sym, name, mid in [('AU0','沪金','gold'), ('CU0','沪铜','copper'), ('AL0','沪铝','aluminum'), ('LC0','碳酸锂','lithium')]:
        bars = _bars(sym)
        if len(bars) < 60:
            continue
        cl = [b['c'] for b in bars]
        # 用价格变化率与成交活跃度方向作资金关注代理（futures_hist无成交量字段，用绝对波动代理）
        r20 = (cl[-1]/cl[-21]-1)*100 if len(cl) > 21 else 0
        r60 = (cl[-1]/cl[-61]-1)*100 if len(cl) > 61 else 0
        rows.append({'name': name, 'r20': round(r20,1), 'r60': round(r60,1),
                     'proxy': '价量代理', 'src': '新浪期货主力连续 · A'})
    # 板块个股成交额（真实）：近20日板块个股平均成交额方向
    cols = [
        {'key':'name','label':'品种','align':'left'},
        {'key':'r20','label':'近20日涨跌%','type':'heat','digits':1},
        {'key':'r60','label':'近60日涨跌%','type':'heat','digits':1},
        {'key':'proxy','label':'资金代理口径','align':'left'},
        {'key':'src','label':'来源','align':'left'},
    ]
    table = {'type':'table','id':'p1_flow_table',
             'title':'资金流与持仓 · 可计算代理指标',
             'subtitle':'真实期货主力连续的价格动量代理｜个股成交额见「核心标的/个股透视」',
             'columns':cols,'rows':rows,
             'note':'价格动量是资金关注度的间接代理，非真实资金流。数值仅供研究，不构成投资建议。'}
    html = ('<p>资金流与持仓是验证「金融属性定价」的关键维度。本模块区分<b>已接入的真实代理</b>与<b>需外部数据源</b>两部分，'
            '避免用拟合值冒充真实持仓。</p>'
            '<p><b>✅ 已接入 · 价格动量代理：</b>上表用真实期货主力连续计算近 20/60 日涨跌；个股成交额方向可在「核心标的 / 个股透视」按标的查看'
            '（腾讯前复权日K，成交量×价格估算成交额）。</p>'
            '<p><b>⚠ 需接入 · ETF 持仓：</b>黄金 ETF（SPDR GLD / 国内黄金 ETF）与工业金属 ETF 的份额与持仓，是判断配置资金进出的一手高频指标；'
            '当前无免费稳定源，建议接入 Wind / Bloomberg / ETF 官网。框架：份额↑+价格↑=增量配置；份额↑+价格↓=逢低布局；份额↓+价格↑=获利了结。</p>'
            '<p><b>⚠ 需接入 · CFTC 非商业净多头：</b>COMEX 铜/金的 CFTC 非商业净多头占比（周度，CFTC 官网免费）是金融属性定价的核心验证；'
            '建议后续抓取 CFTC 周报，展示净多头历史分位与 4 周变化。本页暂不展示具体数值，避免过期数据误导。</p>'
            '<p><b>⚠ 需接入 · 南北向持股：</b>南向（港股通）对紫金矿业 H / 洛阳钼业 H 等有色标的的持股变化，是跨市场资金流的关键信号；'
            '主页「港股通持股」子终端已覆盖，建议交叉引用。</p>')
    prose = {'type':'prose','title':'资金流与持仓 · 数据接入框架（透明标注）','html':html}
    return [table, prose]


# ============ 模块3：跨品种相对价值信号 ============
def relative_value_block():
    import re
    # 金铜比 / 金银比：用 AU0 与 CU0（沪金元/克 vs 沪铜元/吨，比值需缩放）
    au = _bars('AU0'); cu = _bars('CU0')
    ratio_series = {}
    if au and cu:
        aud = {b['d']: b['c'] for b in au}
        cud = {b['d']: b['c'] for b in cu}
        common = sorted(set(aud) & set(cud))
        # 金铜比 = 沪金(元/克)*1000 / 沪铜(元/吨)  →  理论上 1吨铜值多少克金的比例
        vals = [aud[d]*1000/cud[d] for d in common]
        ratio_series['金铜比'] = {'dates': common, 'vals': vals, 'desc': '沪金×1000/沪铜，衡量金铜相对强弱'}
    def pct_rank(vals, v):
        if not vals: return None
        return sum(1 for x in vals if x <= v) / len(vals) * 100
    rows = []
    charts = {}
    for name, obj in ratio_series.items():
        dates, vals = obj['dates'], obj['vals']
        cur = vals[-1]
        rows.append({'name': name, 'cur': round(cur, 2), 'pct': round(pct_rank(vals, cur), 0),
                     'lo': round(min(vals),2), 'hi': round(max(vals),2), 'dir': '偏高' if pct_rank(vals,cur)>70 else ('偏低' if pct_rank(vals,cur)<30 else '中性'),
                     'src': '真实期货主力连续计算'})
        charts[name] = {
            'x': [d[5:] for d in dates][-180:], 'data': [round(v,2) for v in vals][-180:],
            'note': name + ' 近180交易日走势，当前处历史（近300日）分位。' + obj['desc'],
        }
    # 内外价差：LME铜(美元/吨) vs 沪铜(元/吨) —— 用当前快照，换算需汇率，这里给方向
    lme = MK.get('futures',{}).get('hf_CAD',{}).get('px')
    shfe = MK.get('futures',{}).get('nf_CU2612',{}).get('px')
    # A/H 折价（真实）
    ah_rows = []
    eq_sector = NTM.get('a',{}); eq_hk = NTM.get('hk',{})
    ah_pairs = [('sh601899','hk02899','紫金矿业'),('sh600547','hk01787','山东黄金'),('sz002466','hk09696','天齐锂业'),('sz002460','hk01772','赣锋锂业')]
    for atx, htx, nm in ah_pairs:
        ape = eq_sector.get(atx,{}).get('ntm_pe'); hpe = eq_hk.get(htx,{}).get('ntm_pe')
        if ape and hpe:
            disc = (ape-hpe)/ape*100
            ah_rows.append({'name': nm, 'ape': round(ape,1), 'hpe': round(hpe,1), 'disc': round(disc,1)})
    out = []
    # 比值信号汇总表
    rcols = [
        {'key':'name','label':'比价','align':'left'},
        {'key':'cur','label':'当前值','digits':2},
        {'key':'pct','label':'历史分位%','digits':0},
        {'key':'lo','label':'区间低','digits':2},
        {'key':'hi','label':'区间高','digits':2},
        {'key':'dir','label':'位置','align':'left'},
        {'key':'src','label':'来源','align':'left'},
    ]
    if rows:
        out.append({'type':'table','id':'p1_relvalue_table',
                    'title':'跨品种相对价值 · 比价历史分位',
                    'subtitle':'真实期货主力连续计算｜近300交易日分位｜偏高/偏低为均值回归线索',
                    'columns':rcols,'rows':rows,
                    'note':'金铜比用沪金(元/克)×1000÷沪铜(元/吨)衡量相对强弱；分位>70偏高、<30偏低（C类观察，非交易信号）。均值回归假设在结构性行情中可能失效，不构成投资建议。'})
    # 比值走势图（multichart）
    if charts:
        mc = {k:{'x':v['x'],'series':[{'name':k,'type':'line','data':v['data'],'color':'#2b5f8a','symbol':'none','width':1.8}],
                 'yAxes':[{'name':'比价'}],'height':240,'note':v['note'],
                 'csv':[['date',k]]+[[v['x'][i],v['data'][i]] for i in range(len(v['x']))]} for k,v in charts.items()}
        out.append({'type':'multichart','id':'p1_relvalue_chart',
                    'title':'跨品种比价走势（点击切换）',
                    'subtitle':'近180交易日｜价格比值与历史分位对照',
                    'tabs':[{'key':k,'label':k} for k in charts],'charts':mc,'height':240,
                    'note':'点击标签切换比价。持续偏离历史区间可能反映结构性变化而非简单均值回归，需结合基本面判断。'})
    # A/H 折价表
    if ah_rows:
        acols = [
            {'key':'name','label':'公司','align':'left'},
            {'key':'ape','label':'A股 PE(NTM)','digits':1},
            {'key':'hpe','label':'H股 PE(NTM)','digits':1},
            {'key':'disc','label':'H股折价%','digits':1},
        ]
        out.append({'type':'table','id':'p1_ah_table',
                    'title':'A/H 跨市场折价 · 相对价值',
                    'subtitle':'一致预期 NTM PE 口径｜折价=(A−H)/A｜负值=H股溢价',
                    'columns':acols,'rows':ah_rows,
                    'note':'A/H 折价取一致预期 NTM PE（A股同花顺F10 2027E，H股按A股EPS换算）；跨市场折价受流动性、投资者结构、汇率与税率影响，非无风险套利。'})
    # 内外价差说明
    ext = ('<p><b>内外价差（需汇率换算）：</b>当前 LME 铜 <b>%s 美元/吨</b>、沪铜主力 <b>%s 元/吨</b>。'
           '内外价差 = 沪铜 − LME铜×汇率×(1+关税/增值税调整)，正值为进口窗口打开。'
           '由于本页无实时汇率与税率参数，此处仅列示最新报价、不做换算，避免误导。</p>'
           '<p><b>跨市场配对线索：</b>金铜比偏高通常对应避险情绪浓、工业需求弱；偏低对应风险偏好强、工业景气高。'
           'A/H 折价扩大提供相对价值线索，但需考虑流动性与税率差异。</p>') % (
               ('%.0f' % lme) if lme else '—', ('%.0f' % shfe) if shfe else '—')
    out.append({'type':'prose','title':'内外价差 · 跨市场配对框架','html':ext})
    return out


def build_all(include_relvalue=True):
    fns = (strategy_backtest_block, flow_holdings_block, relative_value_block) if include_relvalue else (strategy_backtest_block, flow_holdings_block)
    out = []
    for fn in fns:
        try:
            b = fn()
            if b:
                out.extend(b if isinstance(b, list) else [b])
        except Exception as e:
            print('signals %s ERR %s' % (fn.__name__, str(e)[:80]))
    return out


if __name__ == '__main__':
    for b in build_all():
        print(b.get('id', b.get('title', '?')[:20]), b['type'])
