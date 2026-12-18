#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""有色金属研究终端 · 构建 window.SECTOR_DATA
输入: data/market.json (真实行情快照+日K), data/futures_hist.json (期货主力连续日线)
输出: data/sector_data.js
"""
import json, os, datetime, sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
try:
    import enrich
except Exception as _e:
    print('WARN enrich import failed:', _e)
    enrich = None
try:
    import companies_ext as cext
except Exception as _e:
    print('WARN companies_ext import failed:', _e)
    cext = None
try:
    import companies_v4 as cv4
except Exception as _e:
    print('WARN companies_v4 import failed:', _e)
    cv4 = None
try:
    import leaders_detail as ld
except Exception as _e:
    print('WARN leaders_detail import failed:', _e)
    ld = None
try:
    import sdbalance as sd
except Exception as _e:
    print('WARN sdbalance import failed:', _e)
    sd = None
try:
    import inventory as inv
except Exception as _e:
    print('WARN inventory import failed:', _e)
    inv = None
try:
    import stockview_data as svd
except Exception as _e:
    print('WARN stockview_data import failed:', _e)
    svd = None
try:
    import framework_extra as fx
except Exception as _e:
    print('WARN framework_extra import failed:', _e)
    fx = None
try:
    import signals_extra as sx
except Exception as _e:
    print('WARN signals_extra import failed:', _e)
    sx = None
try:
    import longcycle as lc
except Exception as _e:
    print('WARN longcycle import failed:', _e)
    lc = None
try:
    import p2_extra as p2
except Exception as _e:
    print('WARN p2_extra import failed:', _e)
    p2 = None
try:
    import decision_engine as de
except Exception as _e:
    print('WARN decision_engine import failed:', _e)
    de = None
try:
    import p012_blocks as p012
except Exception as _e:
    print('WARN p012_blocks import failed:', _e)
    p012 = None
D = os.path.normpath(os.path.join(HERE, '..', 'data'))
MARKET = json.load(open(os.path.join(D, 'market.json'), encoding='utf-8'))
try:
    FH = json.load(open(os.path.join(D, 'futures_hist.json'), encoding='utf-8'))
except Exception:
    FH = {'series': {}}

Q = MARKET['quotes']
FUT = MARKET['futures']
KL = MARKET['klines']
try:
    NTM = json.load(open(os.path.join(D, 'ntm.json'), encoding='utf-8'))
except Exception:
    NTM = {'a': {}, 'us': {}, 'hk': {}}
ASOF = '2026-12-12'

def num(v, d=2):
    return round(v, d) if isinstance(v, (int, float)) else v

def ntm_pe(tx):
    """返回该标的 NTM PE (真实一致预期口径)；无数据返回 None"""
    if tx in NTM.get('a', {}):
        return NTM['a'][tx].get('ntm_pe')
    if tx in NTM.get('us', {}):
        return NTM['us'][tx].get('ntm_pe')
    if tx in NTM.get('hk', {}):
        return NTM['hk'][tx].get('ntm_pe')
    return None

# ============ 波动率研究工具 (基于真实日线计算) ============
import math as _math

def _log_returns(closes):
    r = []
    for i in range(1, len(closes)):
        if closes[i-1] > 0 and closes[i] > 0:
            r.append(_math.log(closes[i] / closes[i-1]))
        else:
            r.append(0.0)
    return r

def _annual_vol(rets):
    """年化历史波动率 = 标准差 × sqrt(252)"""
    if len(rets) < 2:
        return None
    m = sum(rets) / len(rets)
    var = sum((x - m) ** 2 for x in rets) / (len(rets) - 1)
    return _math.sqrt(var * 252) * 100  # 百分比

def vol_stats(sym, windows=(20, 60, 120)):
    """从主力连续日线计算多窗口已实现波动率(RV)与百分位"""
    s = FH.get('series', {}).get(sym)
    if not s or not s.get('bars') or len(s['bars']) < 30:
        return None
    closes = [b['c'] for b in s['bars']]
    rets = _log_returns(closes)
    out = {'bars': len(closes), 'last': s['bars'][-1]['d'], 'rv': {}}
    # 各窗口年化波动率 + 历史分位
    for w in windows:
        cur = _annual_vol(rets[-w:]) if len(rets) >= w else None
        # 滚动序列算分位
        series = []
        for i in range(w, len(rets) + 1):
            v = _annual_vol(rets[i-w:i])
            if v is not None: series.append(v)
        pct = None
        if cur is not None and series:
            pct = round(sum(1 for x in series if x <= cur) / len(series) * 100, 1)
        out['rv']['rv%d' % w] = {'val': round(cur, 1) if cur else None,
                                 'pct': pct, 'min': round(min(series),1) if series else None,
                                 'max': round(max(series),1) if series else None,
                                 'median': round(sorted(series)[len(series)//2],1) if series else None}
    # Parkinson 高低波动率(20日) - 用日内高低价,效率更高
    highs = [b['h'] for b in s['bars']][-21:]
    lows = [b['l'] for b in s['bars']][-21:]
    if len(highs) == len(lows) and len(highs) > 2:
        ssum = sum((_math.log(h / l)) ** 2 for h, l in zip(highs, lows) if l > 0)
        park = _math.sqrt(ssum / (4 * _math.log(2) * len(highs)) * 252) * 100
        out['parkinson20'] = round(park, 1)
    # 近20/60日涨跌幅 + 该窗口收益的历史分位与区间
    for w, key in [(20, 'ret20'), (60, 'ret60')]:
        if len(closes) > w:
            out[key] = round((closes[-1] / closes[-1 - w] - 1) * 100, 1)
            ser = [round((closes[i] / closes[i - w] - 1) * 100, 2) for i in range(w, len(closes)) if closes[i - w]]
            if ser:
                cur = ser[-1]
                out[key + '_stat'] = {
                    'pct': round(sum(1 for x in ser if x <= cur) / len(ser) * 100, 1),
                    'min': round(min(ser), 1), 'max': round(max(ser), 1),
                    'median': round(sorted(ser)[len(ser) // 2], 1)}
    return out

def overview_vol_table():
    """总览: 四大品种已实现波动率横向对比(真实计算)"""
    mapping = {'AU0':'黄金','CU0':'铜','AL0':'铝','LC0':'碳酸锂'}
    rows = []
    for sym, name in mapping.items():
        vs = vol_stats(sym)
        if not vs: continue
        rv20 = vs['rv'].get('rv20', {})
        rv60 = vs['rv'].get('rv60', {})
        rows.append({'name':name,
                     'rv20':'%.1f%%'%rv20['val'] if rv20.get('val') else '—',
                     'p20':'%s%%'%rv20['pct'] if rv20.get('pct') is not None else '—',
                     'rv60':'%.1f%%'%rv60['val'] if rv60.get('val') else '—',
                     'park':'%.1f%%'%vs['parkinson20'] if vs.get('parkinson20') else '—',
                     'ret20':'%+.1f%%'%vs['ret20'] if vs.get('ret20') is not None else '—'})
    return {'type':'table','title':'四大商品波动率横向对比 · 已实现波动率(RV)',
            'subtitle':'基于主力连续日线本地计算｜RV20/RV60 年化｜分位为该品种自身历史位置｜截至 %s'%ASOF,
            'columns':[{'key':'name','label':'品种','align':'left'},{'key':'rv20','label':'RV20'},
                       {'key':'p20','label':'RV20分位'},{'key':'rv60','label':'RV60'},
                       {'key':'park','label':'Parkinson20'},{'key':'ret20','label':'近20日收益'}],
            'rows':rows,
            'note':'RV=对数收益标准差×√252年化；分位=当前RV20在自身历史滚动序列的百分位。碳酸锂波动率显著高于金/铜/铝，反映其供需再平衡期的高不确定性。波动率研究框架见「研究框架」页（C类观察）。'}

def volatility_table(mid, name, vs):
    """波动率统计表(真实计算): RV20/60/120 + 分位 + Parkinson + 区间收益"""
    rows = []
    for w, label in [(20,'RV20 短期'),(60,'RV60 中期'),(120,'RV120 长期')]:
        d = vs.get('rv', {}).get('rv%d' % w, {})
        if d.get('val') is None: continue
        pct = d.get('pct')
        lvl = '低位' if (pct is not None and pct < 30) else ('高位' if (pct is not None and pct > 70) else '中位')
        rows.append({'k':label,'v':'%.1f%%'%d['val'],
                     'pct':'%s%% 分位'%pct if pct is not None else '—',
                     'range':'%.1f–%.1f%% (中位%.1f)'%(d['min'],d['max'],d['median']) if d.get('min') is not None else '—',
                     'lvl':lvl})
    if vs.get('parkinson20'):
        rows.append({'k':'Parkinson高低波(20日)','v':'%.1f%%'%vs['parkinson20'],'pct':'日内高低价估计','range':'效率高于收盘价估计','lvl':'辅助'})
    for w, key, label in [(20, 'ret20', '近20日收益'), (60, 'ret60', '近60日收益')]:
        if vs.get(key) is None:
            continue
        st = vs.get(key + '_stat') or {}
        pct = st.get('pct')
        lvl = '低位' if (pct is not None and pct < 30) else ('高位' if (pct is not None and pct > 70) else '中位')
        rows.append({'k': label, 'v': '%+.1f%%' % vs[key],
                     'pct': '%s%% 分位' % pct if pct is not None else '—',
                     'range': '%+.1f–%+.1f%% (中位%+.1f)' % (st['min'], st['max'], st['median']) if st.get('min') is not None else '—',
                     'lvl': lvl})
    return {'type':'table','title':name+' · 已实现波动率(RV)与位置','subtitle':'基于主力连续日线本地计算｜数据截至 %s｜共%d根日K'%(vs.get('last','—'),vs.get('bars',0)),
            'columns':[{'key':'k','label':'指标','align':'left'},{'key':'v','label':'数值'},
                       {'key':'pct','label':'历史分位/口径'},{'key':'range','label':'区间(最小–最大/中位)','align':'left'},{'key':'lvl','label':'位置'}],
            'rows':rows,
            'note':'RV=对数收益率标准差×√252年化；分位=当前RV在该窗口历史滚动序列中的百分位(<30低波/>70高波)。Parkinson用日内高低价估计，对跳空更鲁棒。波动率放大常对应趋势加速或风险释放，需结合价格方向判断（C类观察）。'}

def vol_cone_chart(id, sym, name, days=180):
    """波动率锥图: RV20/RV60/RV120 三条滚动年化波动率曲线"""
    s = FH.get('series', {}).get(sym)
    if not s or not s.get('bars'):
        return None
    closes = [b['c'] for b in s['bars']]
    dates = [b['d'][5:] for b in s['bars']]
    rets = _log_returns(closes)
    wins = [20, 60, 120]
    series = []
    colors = ['#c8322b', '#b5651d', '#2b5f8a']
    x = None
    for w, color in zip(wins, colors):
        vals = [None] * (len(closes))
        for i in range(w, len(rets) + 1):
            v = _annual_vol(rets[i-w:i])
            vals[i] = round(v, 1) if v else None
        # 对齐: rets[i-1]对应closes[i], 所以vals索引即closes索引
        trimmed = vals[-days:]
        dtrim = dates[-days:]
        if x is None: x = dtrim
        series.append({'name':'RV%d'%w,'type':'line','data':trimmed,'color':color,'symbol':'none','width':1.8})
    # 叠加对应金属价格曲线（右轴），便于对比「价格波动 vs 已实现波动率」
    price_line = [round(b['c'], 2) for b in s['bars']][-days:]
    series.append({'name':name+'价格','type':'line','data':price_line,'color':'#7a6fa8',
                   'symbol':'none','width':1.4,'yAxisIndex':1,'smooth':False})
    csv = [['date']+[ss['name'] for ss in series]] + [[x[i]]+[ss['data'][i] for ss in series] for i in range(len(x))]
    return {'type':'chart','id':id,'title':name+' · 已实现波动率锥 + 价格',
            'subtitle':'近 %d 个交易日｜左轴年化RV%% (20/60/120日)｜右轴%s价格' % (len(x), name),
            'x':x,'series':series,'yName':'年化波动率%','height':280,
            'yAxes':[{'type':'value','scale':True,'name':'波动率%','nameTextStyle':{'color':'#9aa3ad','fontSize':10},
                      'axisLabel':{'formatter':'{value}%','color':'#6b7580','fontSize':10}},
                     {'type':'value','scale':True,'name':'价格','nameTextStyle':{'color':'#9aa3ad','fontSize':10},
                      'axisLabel':{'color':'#7a6fa8','fontSize':10},'splitLine':{'show':False}}],
            'gridLeft':54,'gridRight':58,
            'note':'数据源：新浪财经期货主力连续日线，本地计算。左轴=对数收益标准差×√252年化的已实现波动率 RV20/60/120，右轴=对应金属价格。可观察「价格趋势 vs 波动率」的背离：价格上行而 RV 回落通常意味趋势平稳，价格急跌伴随 RV 跳升则为风险释放。换月跳空可能造成跳变（C类观察）。',
            'csv':csv,'csvName':id+'.csv'}

def _vol_cone_cfg_from_bars(bars, label, days=180):
    """从任意日线 bars 生成波动率锥子配置(供 multichart 使用)，返回 dict 或 None"""
    if not bars or len(bars) < 130:
        return None
    closes = [b['c'] for b in bars]
    dates = [b['d'][5:] for b in bars]
    rets = _log_returns(closes)
    wins = [20, 60, 120]
    colors = ['#c8322b', '#b5651d', '#2b5f8a']
    series = []; x = None
    for w, color in zip(wins, colors):
        vals = [None] * len(closes)
        for i in range(w, len(rets) + 1):
            v = _annual_vol(rets[i-w:i])
            vals[i] = round(v, 1) if v else None
        trimmed = vals[-days:]; dtrim = dates[-days:]
        if x is None: x = dtrim
        series.append({'name':'RV%d'%w,'type':'line','data':trimmed,'color':color,'symbol':'none','width':1.8})
    # 叠加价格曲线（右轴）
    price_line = [round(b['c'], 2) for b in bars][-days:]
    series.append({'name':label+'价格','type':'line','data':price_line,'color':'#7a6fa8',
                   'symbol':'none','width':1.4,'yAxisIndex':1,'smooth':False})
    return {'x':x,'series':series,'yName':'年化波动率%','height':280,
            'yAxes':[{'type':'value','scale':True,'name':'波动率%','nameTextStyle':{'color':'#9aa3ad','fontSize':10},
                      'axisLabel':{'formatter':'{value}%','color':'#6b7580','fontSize':10}},
                     {'type':'value','scale':True,'name':'价格','nameTextStyle':{'color':'#9aa3ad','fontSize':10},
                      'axisLabel':{'color':'#7a6fa8','fontSize':10},'splitLine':{'show':False}}],
            'gridLeft':54,'gridRight':58,
            'note':label+' · 左轴 RV=对数收益标准差×√252年化(RV20/60/120)，右轴=价格。波动率锥判断当前波动相对自身历史高低，叠加价格观察趋势与波动的背离（C类观察）。近%dd窗口。'%len(x),
            'csv':[['date']+[s['name'] for s in series]] + [[x[i]]+[s['data'][i] for s in series] for i in range(len(x))]}

def all_metals_vol_cone_multichart():
    """研究框架页：六大金属价格波动率锥，点击标签切换（黄金/铜/铝/锂用期货连续，钨/稀土用代表龙头股价代理）"""
    sources = [
        ('gold','黄金','AU0','沪金主力连续'),
        ('copper','铜','CU0','沪铜主力连续'),
        ('aluminum','铝','AL0','沪铝主力连续'),
        ('lithium','锂','LC0','碳酸锂主力连续'),
        ('tungsten','钨',None,'翔鹭钨业(002842)股价代理'),
        ('rareearth','稀土',None,'北方稀土(600111)股价代理'),
    ]
    tabs = []; charts = {}
    KL_PROXY = {'tungsten':'sz002842','rareearth':'sh600111'}
    for key, name, sym, desc in sources:
        if sym:
            s = FH.get('series',{}).get(sym); bars = s.get('bars') if s else None
        else:
            bars = KL.get(KL_PROXY.get(key))
        cfg = _vol_cone_cfg_from_bars(bars, name)
        if not cfg: continue
        cfg['note'] = (name+' · 数据源：'+(('新浪财经期货主力连续(%s)'%sym) if sym else ('代表龙头股价(前复权,%s)'%KL_PROXY.get(key)))
                       +'，本地计算。RV=对数收益标准差×√252年化；RV20/60/120 三窗口。'+('换月跳空可能造成跳变；' if sym else '钨/稀土无标准化期货，以龙头股价作波动率代理(C类)；')
                       +'点击标签切换品种。')
        tabs.append({'key':key,'label':name}); charts[key] = cfg
    if not tabs: return None
    return {'type':'multichart','id':'fr_all_vol_cone','title':'六大金属 · 已实现波动率锥（点击标签切换）',
            'subtitle':'黄金/铜/铝/锂=期货主力连续；钨/稀土=代表龙头股价代理｜本地计算 RV20/60/120',
            'tabs':tabs,'charts':charts,'height':280,
            'note':'点击上方标签在六大金属间切换。波动率锥用于判断当前波动相对自身历史高低；钨/稀土无标准化期货合约，以行业龙头股价作高频波动代理（C类），不构成投资建议。'}

def stock_trend_multichart(mid, metal_name, sym_list, note_extra=''):
    """各金属页：点击标签切换显示该板块全部龙头股票走势（前复权日K）"""
    tabs = []; charts = {}
    for disp_name, sym in sym_list:
        bars = KL.get(sym)
        if not bars or len(bars) < 30: continue
        bars = bars[-120:]
        x = [b['d'][5:] for b in bars]
        closes = [b['c'] for b in bars]
        # 加 MA20 / MA60 均线
        series = [{'name':disp_name+'收盘','type':'line','data':closes,'color':'#c8322b','symbol':'none','width':2,'area':0.05}]
        for win, color in [(20,'#b5651d'),(60,'#2b5f8a')]:
            if len(closes) >= win:
                ma = [None]*(win-1) + [round(sum(closes[i-win+1:i+1])/win,2) for i in range(win-1,len(closes))]
                series.append({'name':'MA%d'%win,'type':'line','data':ma,'color':color,'symbol':'none','width':1.1})
        csv = [['date',disp_name+'_close']] + [[bars[i]['d'],closes[i]] for i in range(len(bars))]
        cfg = {'x':x,'series':series,'yName':'元','height':300,
               'yAxes':[{'type':'value','scale':True,'name':'元','nameTextStyle':{'color':'#9aa3ad','fontSize':10}}],
               'gridLeft':52,
               'note':disp_name+'（'+sym+'）· 近%d交易日｜腾讯证券前复权日K，叠加 MA20/MA60。'%len(bars)+note_extra,
               'csv':csv}
        tabs.append({'key':sym,'label':disp_name}); charts[sym] = cfg
    if not tabs: return None
    return {'type':'multichart','id':mid+'_leaders_trend','title':metal_name+' · 行业龙头股价走势（点击标签切换）',
            'subtitle':'本板块 %d 家龙头｜近120交易日前复权日K｜红涨绿跌'%len(tabs),
            'tabs':tabs,'charts':charts,'height':320,
            'note':'点击标签在全部龙头间切换；每图标注 MA20/MA60。数据为腾讯证券前复权日K（A股/港股），美股龙头因腾讯历史数据不足暂以估值表列示。'+note_extra}

# ============ 工具: 生成图表配置 ============
def _leaders_index(mid, dates):
    """板块龙头等权股价指数（对齐期货日期，区间首日=100）。
    每只股票在其首个有效交易日归一化，缺失日沿用前值；对所有有效个股取等权均值。
    用等权而非市值加权，规避 A/H/美股跨币种市值不可加总的问题。
    返回 (index_values, n_stocks)。
    """
    leaders = LEADER_STOCKS.get(mid, [])
    if not leaders:
        return None, 0
    aligned = []  # 每只股票在 dates 上的收盘价序列（含 None）
    for disp, tx in leaders:
        bars = KL.get(tx)
        if not bars or len(bars) < 30:
            continue
        mp = {b['d']: b['c'] for b in bars}
        skeys = sorted(mp.keys())
        seq, last = [], None
        for d in dates:
            v = mp.get(d)
            if v is None:
                # 二分找 <= d 的最近交易日
                lo, hi = 0, len(skeys) - 1
                while lo <= hi:
                    m = (lo + hi) // 2
                    if skeys[m] <= d:
                        last = mp[skeys[m]]; lo = m + 1
                    else:
                        hi = m - 1
                v = last
            seq.append(v)
        aligned.append(seq)
    if not aligned:
        return None, 0
    bases = [next((v for v in seq if v), None) for seq in aligned]
    out = []
    for i in range(len(dates)):
        norms = [seq[i] / b * 100 for seq, b in zip(aligned, bases) if seq[i] and b]
        out.append(round(sum(norms) / len(norms), 2) if norms else (out[-1] if out else 100))
    return out, len(aligned)


def hist_chart(id, sym, name, unit, days=120, ma=None, note='', mid=None):
    """从期货主力连续历史生成价格+均线走势图"""
    s = FH.get('series', {}).get(sym)
    if not s or not s.get('bars'):
        return None
    bars = s['bars'][-days:]
    x = [b['d'][5:] for b in bars]
    full_dates = [b['d'] for b in bars]
    closes = [b['c'] for b in bars]
    # 金属价格（左轴）
    series = [{'name': name, 'type': 'line', 'data': closes, 'color': '#2b5f8a',
               'symbol': 'none', 'width': 2, 'area': 0.06, 'yAxisIndex': 0}]
    # 金属价格均线（左轴）——名称带「金属」以与股价均线区分，各自可开关
    if ma:
        for win, color in ma:
            vals = []
            for i in range(len(closes)):
                if i + 1 < win:
                    vals.append(None)
                else:
                    vals.append(round(sum(closes[i-win+1:i+1]) / win, 2))
            series.append({'name': '金属MA%d' % win, 'type': 'line', 'data': vals,
                           'color': color, 'symbol': 'none', 'width': 1.3, 'yAxisIndex': 0, 'grp': 'metal'})
    # 板块龙头等权股价指数（右轴，首日=100）
    lidx, nst = _leaders_index(mid, full_dates) if mid else (None, 0)
    if lidx:
        series.append({'name': '龙头股价指数(%d家)' % nst, 'type': 'line', 'data': lidx,
                       'color': '#c8322b', 'symbol': 'none', 'width': 1.8, 'yAxisIndex': 1})
        for win, color in [(20, '#d98c3f'), (60, '#1f8a5f')]:
            vals = []
            for i in range(len(lidx)):
                if i + 1 < win:
                    vals.append(None)
                else:
                    vals.append(round(sum(lidx[i-win+1:i+1]) / win, 2))
            series.append({'name': '股价MA%d' % win, 'type': 'line', 'data': vals,
                           'color': color, 'symbol': 'none', 'width': 1.2, 'yAxisIndex': 1, 'grp': 'stock'})
    csv = [['date', name] + ([s['name'] for s in series[1:]] if len(series) > 1 else [])] + \
          [[bars[i]['d'], closes[i]] + [s['data'][i] for s in series[1:]] for i in range(len(bars))]
    yaxes = [{'type':'value','scale':True,'name':unit,'nameTextStyle':{'color':'#9aa3ad','fontSize':10},
              'axisLabel':{'color':'#2b5f8a','fontSize':10}}]
    if lidx:
        yaxes.append({'type':'value','scale':True,'name':'股价指数','nameTextStyle':{'color':'#9aa3ad','fontSize':10},
                      'axisLabel':{'color':'#c8322b','fontSize':10},'splitLine':{'show':False}})
    return {'type':'chart','id': id,
            'title': name + ' · 主力连续日线 vs 龙头股价',
            'subtitle': '近 %d 个交易日｜左轴%s｜右轴龙头等权股价指数(首日=100)' % (len(bars), unit),
            'x': x, 'series': series, 'yName': unit, 'height': 340,
            'yAxes': yaxes, 'gridLeft': 62, 'gridRight': 66,
            'maGroups': True if lidx else False,
            'note': (note or '数据源：新浪财经期货主力连续；换月存在跳空，用于趋势观察，不构成可交易连续合约。')
                    + ('　叠加板块 %d 家龙头等权股价指数（腾讯前复权日K，按日期对齐、区间首日=100），'
                       '以及金属价格与股价各自的 MA20/MA60；点击图例或用下方开关可分别显示/隐藏「金属均线」与「股价均线」。' % nst if lidx else ''),
            'csv': csv, 'csvName': id + '.csv'}

def kline_chart(id, sym, name, note=''):
    k = KL.get(sym)
    if not k:
        return None
    bars = k[-120:]
    x = [b['d'][5:] for b in bars]
    closes = [b['c'] for b in bars]
    csv = [['date', name]] + [[b['d'], b['c']] for b in bars]
    return {'type':'chart','id': id, 'title': name + ' · 股价走势', 'subtitle': '近 %d 个交易日｜前复权' % len(bars),
            'x': x, 'series': [{'name': name, 'type': 'line', 'data': closes, 'color': '#c8322b',
                                'symbol': 'none', 'width': 2, 'area': 0.06}],
            'yName': '元', 'height': 280,
            'yAxes': [{'type':'value','scale':True,'name':'元','nameTextStyle':{'color':'#9aa3ad','fontSize':10}}],
            'gridLeft': 54,
            'note': note or '数据源：东方财富日K（前复权）；A股口径。', 'csv': csv, 'csvName': id + '.csv'}

def multiline_chart(id, title, subtitle, x, series, yName, note, height=320):
    return {'type':'chart','id': id, 'title': title, 'subtitle': subtitle, 'x': x, 'series': series,
            'yName': yName, 'height': height, 'note': note,
            'csv': [['date'] + [s['name'] for s in series]] + [[x[i]] + [s['data'][i] for s in series] for i in range(len(x))],
            'csvName': id + '.csv'}

def normalized_chart(id, days=90):
    """四大商品主力连续归一化走势(起点=100)，跨品种可比"""
    mapping = {'AU0':('沪金','#a9812f'),'CU0':('沪铜','#b5651d'),
               'AL0':('沪铝','#5b7a99'),'LC0':('碳酸锂','#7a6fa8')}
    series, x, csv_head = [], None, ['date']
    valid = 0
    for sym,(nm,color) in mapping.items():
        s = FH.get('series',{}).get(sym)
        if not s or not s.get('bars'):
            continue
        bars = s['bars'][-days:]
        closes = [b['c'] for b in bars]
        if not closes or closes[0] <= 0:
            continue
        base = closes[0]
        norm = [round(c/base*100,1) for c in closes]
        if x is None:
            x = [b['d'][5:] for b in bars]
        # 对齐长度(取最短)
        series.append({'name':nm,'type':'line','data':norm,'color':color,'symbol':'none','width':2})
        csv_head.append(nm)
        valid += 1
    if valid < 2:
        return None
    L = min(len(sr['data']) for sr in series)
    x = x[-L:]
    for sr in series:
        sr['data'] = sr['data'][-L:]
    csv = [csv_head] + [[x[i]] + [sr['data'][i] for sr in series] for i in range(L)]
    return {'type':'chart','id':id,'title':'四大商品主力连续 · 归一化走势对比',
            'subtitle':'近 %d 个交易日｜起点=100｜跨品种可比' % L,
            'x':x,'series':series,'yName':'归一化指数','height':320,
            'yAxes':[{'type':'value','scale':True,'name':'指数','nameTextStyle':{'color':'#9aa3ad','fontSize':10}}],
            'gridLeft':54,
            'note':'数据源：新浪财经期货主力连续（沪金/沪铜/沪铝/碳酸锂），各品种以区间首日收盘为基准=100归一化。用于观察相对强弱，换月跳空与单位差异已通过归一化削弱，非可交易连续合约。',
            'csv':csv,'csvName':id+'.csv'}

def equity_breadth_chart(id):
    """核心标的当日涨跌分布(真实快照)，红涨绿跌"""
    rows = []
    seen = set()
    for name, mkt, code, tx in sum([POOLS[k] for k in POOLS], []):
        key = (mkt, code)
        if key in seen: continue
        seen.add(key)
        d = Q.get(tx,{})
        chg = d.get('chg')
        if chg is None: continue
        rows.append((name, mkt, chg))
    rows.sort(key=lambda r:r[2])
    x = [r[0] for r in rows]
    vals = [r[2] for r in rows]
    csv = [['公司','市场','涨跌%']] + [[r[0],r[1],r[2]] for r in rows]
    return {'type':'chart','id':id,'title':'核心标的当日涨跌分布',
            'subtitle':'%d 家 A股/港股/美股｜%s 收盘｜红涨绿跌' % (len(rows), ASOF),
            'x':x,'series':[{'name':'涨跌%','type':'bar','data':vals,'colorBySign':True}],
            'yName':'涨跌%','height':360,'boundaryGap':True,
            'yAxes':[{'type':'value','name':'%','nameTextStyle':{'color':'#9aa3ad','fontSize':10},
                      'axisLabel':{'formatter':'{value}%','color':'#6b7580','fontSize':10}}],
            'gridLeft':54,
            'note':'数据源：腾讯证券 qt.gtimg.cn %s 收盘快照。红=涨、绿=跌（A股习惯）。涨跌幅为当日行情，跨市场交易时段不同，仅作板块情绪横向观察。' % ASOF,
            'csv':csv,'csvName':id+'.csv'}

# ============ 真实快照数据组装 ============
def q(code):
    return Q.get(code, {})

def quote_table(rows, title, subtitle=''):
    """rows: list of (名称, 市场, 代码, tx)"""
    out = []
    for name, mkt, code, tx in rows:
        d = q(tx)
        if not d:
            continue
        mcap = d.get('floatcap')
        out.append({'co': name, 'mkt': mkt, 'code': code,
                    'px': d.get('px'), 'chg': d.get('chg'),
                    'pe': ntm_pe(tx), 'pb': d.get('pb') if d.get('pb') is not None else (d.get('mcap') if mkt == 'A' else None),
                    'mcap': num(mcap, 0) if mcap else None})
    return {'type': 'table', 'title': title, 'subtitle': subtitle,
            'columns': [
                {'key': 'co', 'label': '公司', 'align': 'left'},
                {'key': 'mkt', 'label': '市场'},
                {'key': 'code', 'label': '代码', 'align': 'left'},
                {'key': 'px', 'label': '现价', 'digits': 2},
                {'key': 'chg', 'label': '涨跌', 'type': 'pct', 'digits': 2},
                {'key': 'pe', 'label': 'PE(NTM)', 'digits': 1, 'unit': '×'},
                {'key': 'pb', 'label': 'PB', 'digits': 2, 'unit': '×'},
                {'key': 'mcap', 'label': '市值(本币)', 'digits': 0, 'unit': '亿'},
            ],
            'rows': out,
            'note': '行情来源：腾讯证券 qt.gtimg.cn（%s 收盘快照）；PE(NTM) 为分析师一致预期未来12个月预测市盈率——A股取同花顺F10 2027E一致预期EPS对应值，美股取stockanalysis.com Forward PE，港股A+H按A股一致预期EPS换算。无可靠一致预期则留空（不以TTM充当NTM）。市值单位：A股=人民币亿元、港股=港元亿元、美股=美元亿美元，不跨币种加总。周期股NTM PE低不等于便宜，需结合盈利位置与产量增长。' % ASOF}

# ============ 品种定义 ============
METALS = {
    'gold': {
        'name': '黄金', 'en': 'GOLD', 'color': '#a9812f',
        'spot': FUT.get('nf_AU2612', {}),
        'view': '实际利率定价回归 + 央行购金结构性买盘，短期受美元与实际利率上行压制，长期储备多元化逻辑未破。',
        'kpis': [
            {'label': 'COMEX黄金', 'raw': '%.2f <span class="u">美元/盎司</span>' % FUT.get('hf_GC', {}).get('px', 0), 'sub': '新浪外盘 · 12-12'},
            {'label': '沪金主力', 'raw': '%.2f <span class="u">元/克</span>' % FUT.get('nf_AU2612', {}).get('px', 0), 'sub': '新浪期货 · 12-12'},
            {'label': '央行购金(YTD)', 'raw': '675 <span class="u">吨</span>', 'sub': '世界黄金协会 · +6% YoY'},
            {'label': '中国黄金储备', 'raw': '2455 <span class="u">吨</span>', 'sub': '央行 · 连增25个月'},
        ],
    },
    'copper': {
        'name': '铜', 'en': 'COPPER', 'color': '#b5651d',
        'spot': FUT.get('nf_CU2612', {}),
        'view': '矿端零加工费+冶炼减产，显性库存低位；金融属性与AI/电网需求共振，价格对矿端扰动极度敏感。',
        'kpis': [
            {'label': 'LME铜', 'raw': '%s <span class="u">美元/吨</span>' % format(int(FUT.get('hf_CAD', {}).get('px', 0)), ','), 'sub': '新浪外盘 · 12-12'},
            {'label': '沪铜主力', 'raw': '%s <span class="u">元/吨</span>' % format(int(FUT.get('nf_CU2612', {}).get('px', 0)), ','), 'sub': '新浪期货 · 12-12'},
            {'label': '现货TC', 'raw': '-199.72 <span class="u">美元/干吨</span>', 'sub': 'SMM · 12月初 深度负值'},
            {'label': '2026长单TC', 'raw': '0 <span class="u">美元/吨</span>', 'sub': 'CSPT · 冶炼减产≥10%'},
        ],
    },
    'aluminum': {
        'name': '铝', 'en': 'ALUMINUM', 'color': '#5b7a99',
        'spot': FUT.get('nf_AL2612', {}),
        'view': '国内产能天花板锁定供给刚性，氧化铝过剩压低成本；强现实弱预期，关注库存拐点与海外复产节奏。',
        'kpis': [
            {'label': '沪铝主力', 'raw': '%s <span class="u">元/吨</span>' % format(int(FUT.get('nf_AL2612', {}).get('px', 0)), ','), 'sub': '新浪期货 · 12-12'},
            {'label': '长江A00', 'raw': '20,180 <span class="u">元/吨</span>', 'sub': '12-11 · 较12-01 -2,750'},
            {'label': '电解铝社库', 'raw': '44.5 <span class="u">万吨</span>', 'sub': 'SMM · 12-07'},
            {'label': '氧化铝(山西)', 'raw': '2,665 <span class="u">元/吨</span>', 'sub': 'SMM · 12-07'},
        ],
    },
    'lithium': {
        'name': '锂', 'en': 'LITHIUM', 'color': '#7a6fa8',
        'spot': FUT.get('nf_LC2701', {}),
        'view': '经历2025年<6万/吨底部与2026年5月>20万/吨急涨后回落，供需再平衡中；储能需求与盐湖/云母成本曲线是关键。',
        'kpis': [
            {'label': '碳酸锂主力', 'raw': '%s <span class="u">元/吨</span>' % format(int(FUT.get('nf_LC2701', {}).get('px', 0)), ','), 'sub': '新浪期货 · 12-11'},
            {'label': '电碳现货', 'raw': '93,180 <span class="u">元/吨</span>', 'sub': 'SMM · 11-17 基差+1,750'},
            {'label': '电池级氢氧化锂', 'raw': '77,750 <span class="u">元/吨</span>', 'sub': 'SMM · 12-08'},
            {'label': '碳酸锂仓单', 'raw': '19,498 <span class="u">手</span>', 'sub': '广期所 · 11-17'},
        ],
    },
    'tungsten': {
        'name': '钨', 'en': 'TUNGSTEN', 'color': '#8a6d3b',
        'spot': None,
        'view': '配额+出口管制双约束下的战略小金属，光伏钨丝与AI微钻打开需求空间；价格从Q1极端高位回落后进入僵持。',
        'kpis': [
            {'label': '黑钨精矿(55%)', 'raw': '35-38 <span class="u">万元/标吨</span>', 'sub': '中钨在线 · 12-10'},
            {'label': 'APT', 'raw': '54-58 <span class="u">万元/吨</span>', 'sub': '中钨在线 · 12-10'},
            {'label': '钨粉', 'raw': '82-85 <span class="u">万元/吨</span>', 'sub': '中钨在线 · 12-10'},
            {'label': 'CME APT期货', 'raw': '2,675 <span class="u">美元/吨度</span>', 'sub': '12-08 · 国内外价差百万'},
        ],
    },
    'rareearth': {
        'name': '稀土', 'en': 'RARE EARTH', 'color': '#3b7a72',
        'spot': None,
        'view': '从周期品到战略材料的定价重构：配额+出口管制+追溯体系把利润留在上游，机器人/新能源打开需求天花板。',
        'kpis': [
            {'label': '氧化镨钕', 'raw': '73.37 <span class="u">万元/吨</span>', 'sub': '包头稀交所 · 12-01'},
            {'label': '氧化镝', 'raw': '156.61 <span class="u">万元/吨</span>', 'sub': '包头稀交所 · 12-01'},
            {'label': '氧化铽', 'raw': '663.23 <span class="u">万元/吨</span>', 'sub': '包头稀交所 · 12-01'},
            {'label': '磁体出口(1-9月)', 'raw': '48,057 <span class="u">吨</span>', 'sub': '海关 · +20.7% YoY'},
        ],
    },
}

# ============ 各品种公司池（与 LEADER_STOCKS / SENS_POOL 完整对齐） ============
POOLS = {
    'gold': [('紫金矿业','A','601899','sh601899'),('山东黄金','A','600547','sh600547'),('中金黄金','A','600489','sh600489'),
             ('赤峰黄金','A','600988','sh600988'),('山金国际','A','000975','sz000975'),('湖南黄金','A','002155','sz002155'),
             ('紫金矿业','HK','02899','hk02899'),('山东黄金','HK','01787','hk01787'),('招金矿业','HK','01818','hk01818'),
             ('中国黄金国际','HK','02099','hk02099'),('紫金黄金国际','HK','02259','hk02259'),('万国黄金集团','HK','03939','hk03939'),
             ('灵宝黄金','HK','03330','hk03330'),('Newmont','US','NEM','usNEM'),('Barrick Mining','US','B','usB'),
             ('Agnico Eagle','US','AEM','usAEM'),('Franco-Nevada','US','FNV','usFNV')],
    'copper': [('洛阳钼业','A','603993','sh603993'),('紫金矿业','A','601899','sh601899'),('江西铜业','A','600362','sh600362'),
               ('铜陵有色','A','000630','sz000630'),('西部矿业','A','601168','sh601168'),('金诚信','A','603979','sh603979'),
               ('洛阳钼业','HK','03993','hk03993'),('江西铜业','HK','00358','hk00358'),('中国有色矿业','HK','01258','hk01258'),
               ('Freeport-McMoRan','US','FCX','usFCX'),('Southern Copper','US','SCCO','usSCCO'),('Ivanhoe Mines','US','IVPAF','usIVPAF')],
    'aluminum': [('中国铝业','A','601600','sh601600'),('云铝股份','A','000807','sz000807'),('神火股份','A','000933','sz000933'),
                 ('天山铝业','A','002532','sz002532'),('南山铝业','A','600219','sh600219'),
                 ('中国铝业','HK','02600','hk02600'),('中国宏桥','HK','01378','hk01378'),
                 ('Alcoa','US','AA','usAA'),('Rio Tinto','US','RIO','usRIO')],
    'lithium': [('赣锋锂业','A','002460','sz002460'),('天齐锂业','A','002466','sz002466'),('盐湖股份','A','000792','sz000792'),
                ('中矿资源','A','002738','sz002738'),('永兴材料','A','002756','sz002756'),('藏格矿业','A','000408','sz000408'),
                ('赣锋锂业','HK','01772','hk01772'),('天齐锂业','HK','09696','hk09696'),
                ('Albemarle','US','ALB','usALB'),('SQM','US','SQM','usSQM')],
    'tungsten': [('厦门钨业','A','600549','sh600549'),('中钨高新','A','000657','sz000657'),
                 ('章源钨业','A','002378','sz002378'),('翔鹭钨业','A','002842','sz002842'),
                 ('五矿资源','HK','01208','hk01208'),('广晟有色','A','600259','sh600259')],
    'rareearth': [('北方稀土','A','600111','sh600111'),('中国稀土','A','000831','sz000831'),('金力永磁','A','300748','sz300748'),
                  ('中科三环','A','000970','sz000970'),('宁波韵升','A','600366','sh600366'),('横店东磁','A','002056','sz002056'),
                  ('盛和资源','A','600392','sh600392'),('金力永磁','HK','06680','hk06680'),('MP Materials','US','MP','usMP')],
}

# ============ 高频数据表(来自真实快照，支持按品种过滤) ============
FUT_FILTER = {
    'gold': {'hf_GC', 'nf_AU2612', 'nf_AG2612'},
    'copper': {'hf_CAD', 'nf_CU2612'},
    'aluminum': {'hf_ALI', 'nf_AL2612'},
    'lithium': {'nf_LC2701'},
}

def spot_snapshot_table(title, mid=None):
    rows = []
    allow = FUT_FILTER.get(mid) if mid else None
    for k, v in FUT.items():
        if allow is not None and k not in allow:
            continue
        rows.append({'name': v['name'], 'px': v['px'], 'chg': v['chg'],
                     'hi': v.get('hi'), 'lo': v.get('lo'), 'date': v.get('date', ''),
                     'src': '外盘/内盘期货' if k.startswith('hf_') else '新浪期货'})
    if not rows:
        return None
    rows.sort(key=lambda r: abs(r['chg'] or 0), reverse=True)
    return {'type': 'heattable', 'title': title, 'subtitle': '%s 收盘快照｜按涨跌绝对值排序｜涨=红 跌=绿' % ASOF,
            'columns': [
                {'key': 'name', 'label': '品种', 'align': 'left'},
                {'key': 'px', 'label': '最新价', 'digits': 2},
                {'key': 'chg', 'label': '涨跌%', 'type': 'heat', 'digits': 2},
                {'key': 'hi', 'label': '最高', 'digits': 2},
                {'key': 'lo', 'label': '最低', 'digits': 2},
                {'key': 'date', 'label': '日期', 'align': 'left'},
                {'key': 'src', 'label': '来源', 'align': 'left'},
            ], 'rows': rows,
            'note': '来源：新浪财经 hq.sinajs.cn（外盘 COMEX/LME + 内盘沪金/沪铜/沪铝/碳酸锂/沪银）。涨=红、跌=绿（A股习惯）。外盘为 24 小时报价，日期与内盘可能错配。'}

# ============ 构建 Tabs ============
tabs = []

# ---- 总览 ----
overview_blocks = []
# 【置顶核心】数据驱动六大金属投资结论决策矩阵（由 decision_engine 实时归因计算）
if de:
    overview_blocks.append(de.overview_decision_matrix())

overview_blocks.append({'type': 'thesis', 'title': '板块核心观点 · 事实与研判分离',
    'subtitle': '截至 %s｜事实为 A/B 类，推演与测算为 C 类｜与上方量化决策矩阵完全联动｜不构成投资建议' % ASOF,
    'stance': '超配：铝/金/铜 · 标配偏多：稀土/钨 · 战术观察：锂', 'stanceTone': 'p-buy',
    'summary': '<p><b>一句话结论：</b>有色板块正从「纯周期品」转向「战略资源 + 供给刚性 + 金融属性」三元定价。当前呈现显著的<b>「商品回调、股票超跌深幅错位」</b>——铜/金近 60 日龙头股指分别跑输期货 −18.5pct / −9.8pct，电解铝中位 NTM PE 压缩至 5.1×，构成左侧高赔率配置窗口；稀土/钨供给刚性最强但估值/成交已部分定价；碳酸锂跌入 P75–P90 出清带但库存高企且股票提前抢跑，宜左侧精选低成本盐湖防御。</p>',
    'points': [
        {'k': '1 · 供给刚性定价', 'v': '铜 2026 长单 TC 归零、现货 TC 深度负值，CSPT 减产≥10%；国内电解铝锁死 4,500 万吨红线；钨/稀土受配额与出口管制双约束。供给端约束是本轮商品<b>价格中枢上移</b>的核心，而非单纯需求扩张。', 'src': 'SMM / CSPT / 商务部 · A/B'},
        {'k': '2 · 股商剪刀差错位', 'v': '近 60 交易日沪铜跌 −17.8% 而铜龙头等权股指跌 −36.3%（剪刀差 −18.5pct），沪金跌 −17.5% 而黄金股跌 −27.3%（−9.8pct），叠加板块 NTM PE 普遍回落至 5–12×，形成典型的「商品强、股票弱」高赔率窗口。', 'src': '新浪期货 / 腾讯前复权日K本地计算 · A'},
        {'k': '3 · 库存内外分化', 'v': '铜显性库存呈「外高内低」：中国 SMM 社库 5.4 万吨（近 8 年低位），但 LME 34.4 万吨 / COMEX 9.2 万吨偏高；电解铝 LME 21.1 万吨低位、社库 44.5 万吨临近去库拐点；碳酸锂社库 12.8 万吨仍处高位。', 'src': 'SMM / 交易所 / 广期所 · A/B'},
        {'k': '4 · 估值与盈利错位', 'v': '按 NTM（一致预期）口径：中国铝业 %.1f×、中国宏桥 %.1f×、紫金矿业 %.1f×、洛阳钼业 %.1f× 处于高盈利低估值；北方稀土 %.1f×、MP Materials %.1f× 隐含较高战略溢价——资源属性看成本曲线安全垫与产量 CAGR，加工属性警惕周期顶部陷阱。' % (ntm_pe('sh601600'), ntm_pe('hk01378'), ntm_pe('sh601899'), ntm_pe('sh603993'), ntm_pe('sh600111'), ntm_pe('usMP')), 'src': '同花顺F10/stockanalysis 一致预期 · B'},
        {'k': '5 · 跨市场折价映射', 'v': '同一资产港股显著折价：天齐 H %.1f× vs A %.1f×、中国铝业 H %.1f× vs A %.1f×、江西铜业 H %.1f× vs A %.1f×。跨市场折价提供相对价值线索，但需扣除流动性、20%% 港股红利税与汇率因素。' % (ntm_pe('hk09696'), ntm_pe('sz002466'), ntm_pe('hk02600'), ntm_pe('sh601600'), ntm_pe('hk00358'), ntm_pe('sh600362')), 'src': '同花顺F10 / 腾讯证券 · B'},
    ],
    'pillars': [
        {'name':'铝','stance':'超配','tone':'p-buy','view':'<b>高胜率·高赔率现金流资产。</b>4,500 万吨产能天花板锁死供给+氧化铝过剩压成本，吨铝利润 >4,000 元，核心标的 NTM PE 仅 4.6–5.9×。',
         'industry':'电解铝社库 44.5 万吨；LME 21.1 万吨低位；氧化铝 2,665 元/吨',
         'valuation':'NTM：中国铝业 %.1f× / 中国宏桥 %.1f× / 云铝 %.1f× / Alcoa %.1f×' % (ntm_pe('sh601600'), ntm_pe('hk01378'), ntm_pe('sz000807'), ntm_pe('usAA')),
         'price':'沪铝 19,900 元/吨；60日股商剪刀差 −1.4pct（基本同步）',
         'src':'SMM / 腾讯证券 · A/B'},
        {'name':'黄金','stance':'超配','tone':'p-buy','view':'<b>央行长底 + 股票超跌修复。</b>实际利率 2.9% 压制短期节奏，但央行 YTD 购金 675 吨托底；黄金股跑输金价 9.8pct，估值性价比凸显。',
         'industry':'COMEX 3,754 美元/盎司；央行 YTD 购金 675 吨（+6%）',
         'valuation':'NTM：紫金 %.1f× / 山东黄金 %.1f× / 山金 %.1f× / Newmont %.1f×' % (ntm_pe('sh601899'), ntm_pe('sh600547'), ntm_pe('sz000975'), ntm_pe('usNEM')),
         'price':'沪金主力 793.94 元/克；60日股商剪刀差 −9.8pct（股票超跌）',
         'src':'新浪 / WGC / 腾讯证券 · A/B'},
        {'name':'铜','stance':'超配','tone':'p-buy','view':'<b>矿端定价权最强 + 最大剪刀差。</b>长单 TC 归零+冶炼减产，国内社库 5.4 万吨低位（LME 偏高呈分化）；股票跑输铜价 18.5pct、PE 7.2×。',
         'industry':'LME 11,969 美元/吨；现货 TC −199.72；长单 TC 0',
         'valuation':'NTM：洛钼 %.1f× / 西部矿业 %.1f× / FCX %.1f× / SCCO %.1f×' % (ntm_pe('sh603993'), ntm_pe('sh601168'), ntm_pe('usFCX'), ntm_pe('usSCCO')),
         'price':'沪铜 94,220 元/吨；60日股商剪刀差 −18.5pct（全场最大错位）',
         'src':'SMM / CSPT / 新浪 · A/B'},
        {'name':'稀土','stance':'标配偏多','tone':'p-buy','view':'<b>战略重估强逻辑，但估值偏贵。</b>配额+管制+追溯将利润锁在上游，机器人/新能源高增；板块中位 PE 24.7× 压低赔率，优选高性价比龙头。',
         'industry':'氧化镨钕 73.37 万元/吨；磁体出口 +20.7%',
         'valuation':'NTM：北方稀土 %.1f× / 金力永磁 %.1f× / MP Materials %.1f×' % (ntm_pe('sh600111'), ntm_pe('sz300748'), ntm_pe('usMP')),
         'price':'氧化镝 156.61、氧化铽 663.23 万元/吨；龙头60日 −19.0%',
         'src':'包头稀交所 / 海关 / stockanalysis · A/B'},
        {'name':'钨','stance':'标配偏多','tone':'p-buy','view':'<b>政策稀缺溢价 + 高位僵持。</b>配额+出口管制锁死供给，光伏钨丝/AI微钻打开增量；现价 2.0× 物理成本、成交清淡，盯紧成交放量。',
         'industry':'APT 54–58 万元/吨；全球产量 8.2 万吨，中国占 85%',
         'valuation':'NTM：厦门钨业 %.1f× / 中钨高新 %.1f× / 章源钨业 %.1f×' % (ntm_pe('sh600549'), ntm_pe('sz000657'), ntm_pe('sz002378')),
         'price':'钨粉 82–85 万元/吨；CME APT 2,675 美元/吨度',
         'src':'中钨在线 / 商务部 · B'},
        {'name':'锂','stance':'战术观察','tone':'p-watch','view':'<b>成本线底部高赔率，但尚未右侧反转。</b>8.59 万已破 P90 成本带，但 26E 仍过剩 + 社库 12.8 万吨高企 + 股票抢跑 +17.4pct，严控追高。',
         'industry':'碳酸锂 85,940 元/吨；电氢 77,750 元/吨；社库 12.8 万吨',
         'valuation':'NTM：天齐H %.1f× vs A %.1f×；盐湖 %.1f×；ALB %.1f×' % (ntm_pe('hk09696'), ntm_pe('sz002466'), ntm_pe('sz000792'), ntm_pe('usALB')),
         'price':'碳酸锂主力 85,940 元/吨；60日股商剪刀差 +17.4pct（股票抢跑）',
         'src':'SMM / 广期所 / 东方财富 · A/B'},
    ],
    'note': '研判与顶部「六大金属投资结论决策矩阵」完全对齐（C 类），非公司披露、非投资建议。所有 PE 为 NTM（分析师一致预期未来12个月）口径，PB 为行情终端口径；周期股需结合盈利位置与成本安全垫解读。'
})
# 跨品种核心比价（金铜比/铜铝比/金银比）+ 商品 vs 股票 60/120日剪刀差体检
if de:
    overview_blocks.extend(de.cross_metal_ratios_and_spread_blocks())
# P0/P1 实时增量：期货期限结构(Back/Contango) + 实时沪伦比进口盈亏 + 扩展金属(锡/银/氧化铝) + CFTC官方持仓 + 港股通南向×做空
if p012:
    overview_blocks.extend(p012.term_structure_blocks())
    overview_blocks.extend(p012.cftc_overview_blocks())
    _hkf = p012.hk_flows_short_block()
    if _hkf:
        overview_blocks.append(_hkf)
overview_blocks.append(spot_snapshot_table('六品种高频价格快照'))
_nc = normalized_chart('ov_norm')
if _nc: overview_blocks.append(_nc)
overview_blocks.append(overview_vol_table())
overview_blocks.append(equity_breadth_chart('ov_breadth'))
# 周期定位仪
overview_blocks.append({'type': 'cyclegauge', 'asof': ASOF, 'score': 68, 'color': '#c8322b',
    'labels': ['底部','复苏','扩张','过热','见顶'], 'position': 3,
    'signals': [
        {'name':'铜现货TC','dir':'down','value':'-199.72 美元/干吨（深度负值）','src':'SMM · 12月初'},
        {'name':'铜长单TC','dir':'down','value':'0 美元/吨（历史首次归零）','src':'CSPT · 2026'},
        {'name':'铜显性库存','dir':'flat','value':'中国社库5.4万(低) vs LME 34.4万(高)','src':'SMM / 新浪 · 12-03'},
        {'name':'电解铝社库','dir':'down','value':'44.5 万吨（LME 21.1万低位）','src':'SMM · 12-07'},
        {'name':'COMEX黄金','dir':'down','value':'3754 美元/盎司（自高点回撤）','src':'新浪外盘 · 12-12'},
        {'name':'碳酸锂价','dir':'down','value':'85940 元/吨（破P90成本带）','src':'新浪期货 · 12-11'},
    ],
    'note': '周期温度 68/100 = 供给约束型景气偏热，但价格已自高点回撤、股市提前深调，形成「基本面强、情绪偏弱」错位窗口。温度高不等于追高，需结合证伪清单。'})
# 评分卡
overview_blocks.append({'type': 'scorecard', 'title': '周期持续性评分卡',
    'subtitle': '6 维度证据/反证/观察｜满分 24，越高越可持续',
    'total': 17, 'max': 4,
    'items': [
        {'name':'供给约束','score':4,'evidence':'铜长单TC归零+冶炼减产；钨/稀土配额与出口管制','counter':'高利润刺激边际复产','observe':'TC是否持续负值、配额是否放松'},
        {'name':'库存水位','score':3.5,'evidence':'LME铜34.4万吨、社库5.4万吨低位','counter':'铝棒累库、铜进口到货增加','observe':'周度社库与仓单变化'},
        {'name':'价格结构','score':3,'evidence':'铜/金价格中枢上移，矿端紧张传导','counter':'金/锂自高点显著回撤','observe':'TC、升贴水、月差结构'},
        {'name':'需求验证','score':2.5,'evidence':'电网/AI/储能/机器人多点需求','counter':'12月排产谨慎、地产链偏弱','observe':'新能源车/储能/电网招标'},
        {'name':'政策/金融','score':3,'evidence':'出口管制强化定价权；央行购金托底','counter':'实际利率升至2.9%压制金','observe':'美联储路径、出口管制执行'},
        {'name':'股市情绪','score':1,'evidence':'有色龙头NTM估值不高（紫金%.1f×/洛钼%.1f×）' % (ntm_pe('sh601899'),ntm_pe('sh603993')),'counter':'板块12月普跌、资金分歧','observe':'AH溢价、ETF资金流'},
    ],
    'note': '评分是研究设定（C 类），基于上述公开证据/反证。合计 17/24 = 供给驱动景气仍强，但需求与股市情绪偏弱，属于「商品强、股票弱」的错位窗口。'})
# 传导链
overview_blocks.append({'type': 'flowchain', 'title': '有色金属传导链 · 从宏观到利润池',
    'subtitle': '供给约束 × 需求结构 × 金融属性 → 环节价值量再分配',
    'nodes': [
        {'name':'宏观变量','desc':'实际利率、美元指数、中国信用脉冲','data':'美实际利率 2.9%；美联储降息路径','src':'中财网 / 美联储 · B'},
        {'name':'供给约束','desc':'矿端资本开支不足、配额与出口管制','data':'铜长单TC 0；钨/稀土配额+管制','src':'CSPT / 商务部 · A/B'},
        {'name':'价格形成','desc':'期货定价 + 现货升贴水 + 库存结构','data':'LME铜 11969；沪金 793.94','src':'新浪财经 · A'},
        {'name':'冶炼/加工','desc':'TC决定冶炼利润，副产品对冲','data':'现货TC -199.72 倒贴加工','src':'SMM · B'},
        {'name':'需求结构','desc':'电网/AI/新能源/机器人/军工','data':'磁体出口 +20.7%；储能高增','src':'海关 / 中金 · B'},
        {'name':'利润池再分配','desc':'资源端 > 冶炼端；政策壁垒 > 充分竞争','data':'矿端利润占比提升','src':'研究判断 · C'},
        {'name':'权益映射','desc':'资源自给率 × 产量增长 × 估值','data':'NTM：紫金 %.1f× / 洛钼 %.1f×' % (ntm_pe('sh601899'),ntm_pe('sh603993')),'src':'同花顺F10一致预期 · B'},
    ],
    'note': '框架推演（C 类）；引用的 TC/价格/出口数据为公开源（A/B）。环节价值量与利润池为研究判断。'})
# 催化剂时间轴
overview_blocks.append({'type': 'timeline', 'title': '近期催化与事件轴',
    'subtitle': '政策 / 数据 / 产业节点｜标注来源与可靠度',
    'events': [
        {'date':'2026-12-11','title':'美联储议息预期扰动，有色板块普跌','dir':'利空','tone':'p-sell','who':'A股有色','impact':'实际利率上行压制金融属性定价，金/铜回调','src':'新浪财经 · B'},
        {'date':'2026-12-10','title':'2026 铜精矿长单 TC 确认归零','dir':'利多','tone':'p-buy','who':'铜冶炼/矿山','impact':'长单无利可图，CSPT 减产≥10%，矿端定价权强化','src':'CSPT / 行业媒体 · B'},
        {'date':'2026-12-07','title':'中国央行连续 25 个月增持黄金','dir':'利多','tone':'p-buy','who':'黄金','impact':'11月末黄金储备7894万盎司（≈2455吨），长期配置逻辑未变','src':'央行/外汇局 · A'},
        {'date':'2026-12-03','title':'全球央行 Q3 购金 321 吨，同比 +42%','dir':'利多','tone':'p-buy','who':'黄金','impact':'储备多元化与风险管理驱动，YTD 675 吨','src':'世界黄金协会 · A'},
        {'date':'2026-11-26','title':'氧化镨钕较管制启动时涨 62%','dir':'利多','tone':'p-buy','who':'稀土','impact':'配额与追溯把利润留在上游，磁体出口量价齐升','src':'路透社 · B'},
        {'date':'2026-10-14','title':'ICSG 共识：2027 精炼铜过剩 36.8 万吨（本模型仍判短缺，存分歧）','dir':'利空','tone':'p-sell','who':'铜','impact':'机构共识 vs 自建模型的分歧点；过剩兑现则为中期证伪','src':'ICSG / 钛媒体 · B'},
    ],
    'note': '事件来自公开信息，影响为研究判断（C 类）。'})
# 证伪清单
overview_blocks.append({'type': 'falsify', 'title': '交易触发器 · 证伪清单',
    'subtitle': '当前值 → 阈值 → 状态 → 触发后动作（非预测，是预案）',
    'items': [
        {'sig':'铜现货TC持续深度负值','now':'-199.72 美元/干吨','threshold':'回升至 >0 且冶炼增产','status':'未触发','src':'SMM · B'},
        {'sig':'黄金实际利率上行','now':'2.9%','threshold':'实际利率 >3.5% 且 ETF 持续流出','status':'关注','src':'中财网 · B'},
        {'sig':'铜库存大幅累库','now':'LME 34.4万吨 / 社库 5.4万吨','threshold':'LME >50万吨且社库连续4周累库','status':'未触发','src':'新浪研报 · B'},
        {'sig':'碳酸锂供给超预期','now':'85940 元/吨','threshold':'价格 <7万/吨且仓单 >3万手','status':'关注','src':'广期所 · B'},
        {'sig':'出口管制放松','now':'钨/稀土配额+管制执行','threshold':'配额明显放宽或管制放松','status':'未触发','src':'商务部 · A'},
        {'sig':'美降息路径转鹰','now':'降息节奏放缓预期','threshold':'重新加息或点阵图显著上移','status':'未触发','src':'美联储 · B'},
    ],
    'note': '当前值/阈值来自公开源（A/B），触发后动作（减仓/对冲/重做模型）为研究设定（C 类），需结合仓位管理，非投资建议。'})
# 来源分级
overview_blocks.append({'type': 'gradebox', 'title': '数据可靠度分级与标记体系',
    'subtitle': '每个关键数字都标注来源 + 日期 + 口径 + 可靠度',
    'grades': [
        {'level':'A','name':'一手数据','desc':'央行/交易所/公司 IR/官方统计原始披露','ex':'央行黄金储备、广期所仓单、腾讯行情快照'},
        {'level':'B','name':'二手转述','desc':'权威机构经媒体/行业协会转述的统计数据','ex':'SMM 价格/库存、WGC 购金、ICSG 平衡'},
        {'level':'C','name':'推演/线索','desc':'框架推演、机构预测、研究判断','ex':'周期温度评分、热度表、利润池再分配'},
    ],
    'marks': [
        {'k':'p','t':'预测','d':'机构预测值，非已实现事实'},
        {'k':'j','t':'判断','d':'研究逻辑推演，非统计数据'},
        {'k':'u','t':'待核实','d':'单一二手源，尚未交叉验证'},
    ],
    'note': '事实（A/B）与推演（C）分层展示；预测与判断不得当作已实现数据使用。'})
# P1 增量模块：策略回测 / 资金流持仓（跨品种比价已由 decision_engine 升级前移）
if sx:
    _sig = sx.build_all(include_relvalue=(de is None))
    overview_blocks.extend(_sig)
    print('  signals_extra: +%d blocks' % len(_sig))
# 来源条
overview_blocks.append({'type': 'sourcebar', 'title': '数据来源与口径',
    'items': [
        {'label':'行情快照','src':'腾讯证券 qt.gtimg.cn','level':'free','date':'2026-12-11 收盘'},
        {'label':'期货价格/历史','src':'新浪财经 hq.sinajs.cn / 期货主力连续','level':'free','date':'2026-12-12'},
        {'label':'A股日K','src':'东方财富 push2his','level':'free','date':'2026-12-11'},
        {'label':'黄金供需','src':'世界黄金协会 / 央行/外汇局','level':'free','date':'2026-11 / 12'},
        {'label':'铜TC/库存','src':'SMM / CSPT / 新浪研报','level':'proxy','date':'2026-12'},
        {'label':'铝库存/氧化铝','src':'SMM / 商务部价格网','level':'proxy','date':'2026-12'},
        {'label':'锂盐价格','src':'SMM / 广期所','level':'proxy','date':'2026-11/12'},
        {'label':'钨/稀土价格','src':'中钨在线 / 包头稀交所 / 海关','level':'proxy','date':'2026-12'},
        {'label':'景气/估值研判','src':'研究框架推演（C 类）','level':'judge','date':'2026-12-12'},
    ]})
tabs.append({'id':'overview','label':'总览','hero':{
    'eyebrow':'METALS & MINING · SECTOR RESEARCH',
    'title':'有色金属 <em>六大品种研究框架</em>',
    'lead':'金/铜/铝/锂/钨/稀土 · A股/港股/美股跨市场映射 · 高频价格与中频供需交叉验证。事实数据与研究研判分离，所有关键数字标注来源与可靠度。',
    'kpis': METALS['gold']['kpis'][:2] + METALS['copper']['kpis'][:2]
},'blocks': overview_blocks})

# ---- 各品种页 ----
HF_NOTES = {
    'gold':'沪金主力连续日线，叠加 MA20/MA60。2026 年金价自高点回撤后在实际利率与央行购金之间震荡。',
    'copper':'沪铜主力连续日线，叠加 MA20/MA60。铜价与矿端 TC、库存高度联动，注意换月跳空。',
    'aluminum':'沪铝主力连续日线，叠加 MA20/MA60。产能天花板下价格弹性有限，关注库存拐点。',
    'lithium':'碳酸锂主力连续日线，叠加 MA20/MA60。2026 年 5 月冲高 >20 万后回落，波动极大。',
}

SYM_MAP = {'gold':'AU0','copper':'CU0','aluminum':'AL0','lithium':'LC0'}

# 各板块全部龙头股票（用于「行业龙头股价走势」标签切换图；均有腾讯前复权日K）
LEADER_STOCKS = {
 'gold':[('紫金矿业','sh601899'),('山东黄金','sh600547'),('中金黄金','sh600489'),('赤峰黄金','sh600988'),
         ('山金国际','sz000975'),('湖南黄金','sz002155'),('招金矿业','hk01818'),('中国黄金国际','hk02099'),
         ('紫金黄金国际','hk02259'),('万国黄金','hk03939'),('灵宝黄金','hk03330'),('紫金矿业(H)','hk02899'),('山东黄金(H)','hk01787')],
 'copper':[('洛阳钼业','sh603993'),('紫金矿业','sh601899'),('江西铜业','sh600362'),('西部矿业','sh601168'),
           ('铜陵有色','sz000630'),('金诚信','sh603979'),('洛阳钼业(H)','hk03993'),('江西铜业(H)','hk00358'),('中国有色矿业','hk01258')],
 'aluminum':[('中国铝业','sh601600'),('中国宏桥','hk01378'),('云铝股份','sz000807'),('天山铝业','sz002532'),
             ('神火股份','sz000933'),('南山铝业','sh600219'),('中国铝业(H)','hk02600')],
 'lithium':[('赣锋锂业','sz002460'),('天齐锂业','sz002466'),('盐湖股份','sz000792'),('中矿资源','sz002738'),
            ('永兴材料','sz002756'),('藏格矿业','sz000408'),('赣锋锂业(H)','hk01772'),('天齐锂业(H)','hk09696')],
 'tungsten':[('厦门钨业','sh600549'),('中钨高新','sz000657'),('章源钨业','sz002378'),('翔鹭钨业','sz002842'),
             ('洛阳钼业','sh603993'),('湖南黄金','sz002155'),('五矿资源','hk01208'),('广晟有色','sh600259')],
 'rareearth':[('北方稀土','sh600111'),('中国稀土','sz000831'),('金力永磁','sz300748'),('中科三环','sz000970'),
              ('宁波韵升','sh600366'),('横店东磁','sz002056'),('盛和资源','sh600392'),('金力永磁(H)','hk06680')],
}

for mid, m in METALS.items():
    blocks = []
    # ===== Step 1 · 投资结论置顶：五维归因 + 成本曲线安全垫 + 股商剪刀差 + 选股策略 =====
    if de:
        blocks.append(de.metal_verdict_block(mid))
    # ===== Step 2 · 供给与需求验证：十年供需平衡表 + 三大交易所/社库 + 中频供需指标 =====
    if sd:
        blocks.append(sd.build(mid))
    if inv:
        _invb = inv.build(mid, m['name'])
        blocks.append(_invb)
    # 中频供需表（前移至供需与库存模块，形成完整基本面验证闭环）
    MIDTABLES = {
        'gold': {'title':'黄金 · 中频供需与持仓（季度/月度）',
            'columns':[{'key':'k','label':'指标','align':'left'},{'key':'v','label':'数值','align':'left'},{'key':'p','label':'变化/口径','align':'left'},{'key':'src','label':'来源','align':'left'}],
            'rows':[
                {'k':'Q3 全球央行净购金','v':'321 吨','p':'+42% YoY，2024Q4 以来单季新高','src':'世界黄金协会 · A'},
                {'k':'2026 YTD 央行购金','v':'675 吨','p':'+6% YoY','src':'世界黄金协会 · A'},
                {'k':'Q3 全球黄金总需求','v':'1369 吨','p':'央行 + ETF 双驱动','src':'世界黄金协会 · A'},
                {'k':'中国黄金储备(11月末)','v':'7894 万盎司 ≈ 2455 吨','p':'当月 +19.91 吨，连增 25 个月','src':'央行/外汇局 · A'},
                {'k':'Q2 金饰需求','v':'同比 -17%','p':'高金价抑制消费','src':'世界黄金协会 · B'},
                {'k':'美国实际利率','v':'2.9%','p':'金价自年内高点约 4200 回落至 3754 美元的主因','src':'中财网 · B'},
            ]},
        'copper': {'title':'铜 · 中频供需与库存（周/月/季）',
            'columns':[{'key':'k','label':'指标','align':'left'},{'key':'v','label':'数值','align':'left'},{'key':'p','label':'变化/口径','align':'left'},{'key':'src','label':'来源','align':'left'}],
            'rows':[
                {'k':'现货 TC','v':'-199.72 美元/干吨','p':'12 月初，深度负值','src':'SMM · B'},
                {'k':'2026 长单 TC','v':'0 美元/吨','p':'历史首次归零；CSPT 减产≥10%','src':'CSPT · B'},
                {'k':'LME 铜库存','v':'34.4 万吨','p':'-0.7% WoW（12-03），处于近3年高位','src':'新浪研报 · B'},
                {'k':'SMM 国内社库','v':'5.4 万吨','p':'环比 -15.1%，深度去库','src':'新浪研报 · B'},
                {'k':'港口铜精矿库存','v':'70.3 万吨','p':'-4.7% WoW（12-04）','src':'新浪研报 · B'},
                {'k':'2026H1 全球精炼铜产量','v':'1440.1 万吨','p':'+2.4% YoY，表观过剩 13.1 万吨','src':'ICSG/百科 · B'},
                {'k':'2027E 精炼铜平衡（ICSG共识）','v':'过剩 36.8 万吨','p':'机构共识；本表自建模型仍判小幅短缺，存分歧','src':'ICSG/钛媒体 · B/E'},
                {'k':'11 月铜材进口','v':'50.3 万吨','p':'环比 +11%','src':'海关/媒体 · B'},
            ]},
        'aluminum': {'title':'铝 · 中频供需与成本（周/月/年）',
            'columns':[{'key':'k','label':'指标','align':'left'},{'key':'v','label':'数值','align':'left'},{'key':'p','label':'变化/口径','align':'left'},{'key':'src','label':'来源','align':'left'}],
            'rows':[
                {'k':'电解铝社库','v':'44.5 万吨','p':'12-07，较上期 +1.0 万吨','src':'SMM · B'},
                {'k':'LME 铝库存','v':'约 21.1 万吨','p':'12-07，多年低位','src':'SMM/新浪 · B'},
                {'k':'铝棒库存','v':'11.5 万吨','p':'+0.75 万吨，累库压制需求','src':'北方有色 · B'},
                {'k':'周度产量','v':'87.5 万吨','p':'环比上行，临近产能天花板','src':'北方有色 · B'},
                {'k':'2026 国内产量E','v':'4544 万吨','p':'+1.5% YoY','src':'商务部价格网 · B/E'},
                {'k':'氧化铝(山西/山东)','v':'2665 / 2635 元/吨','p':'12-07，供应宽松压低成本','src':'SMM · B'},
                {'k':'2026 冶金级氧化铝平衡E','v':'过剩约 345 万吨','p':'国内，海外同样过剩','src':'行业研究 · C/E'},
                {'k':'2026E 全球供需','v':'缺口约 80 万吨','p':'Hindalco 预计（C 类）','src':'Hindalco · B/E'},
                {'k':'铝土矿进口(1-9月)','v':'1.74 亿吨','p':'+10% YoY，几内亚 1.39 亿吨','src':'中研普华 · B'},
            ]},
        'lithium': {'title':'锂 · 中频供需与库存（周/月）',
            'columns':[{'key':'k','label':'指标','align':'left'},{'key':'v','label':'数值','align':'left'},{'key':'p','label':'变化/口径','align':'left'},{'key':'src','label':'来源','align':'left'}],
            'rows':[
                {'k':'碳酸锂主力','v':'85940 元/吨','p':'12-11；5 月曾 >20 万，现已破P90成本带','src':'新浪期货 · A'},
                {'k':'电碳现货(SMM)','v':'93180 元/吨','p':'11-17，基差 +1750','src':'SMM · B'},
                {'k':'电池级氢氧化锂','v':'77750 元/吨','p':'12-08，+500','src':'SMM · B'},
                {'k':'工业级氢氧化锂','v':'67000 元/吨','p':'12-08，+500','src':'SMM · B'},
                {'k':'碳酸锂仓单','v':'19498 手','p':'11-17，-152 手（较年中5.6万手大幅注销）','src':'广期所 · A'},
                {'k':'2025 年价格底部','v':'<6 万元/吨','p':'2025 年中历史低位','src':'百科/媒体 · B'},
                {'k':'供给扰动','v':'雅保智利 Salar 罢工','p':'尚未转化为实际供应损失','src':'中信期货 · B'},
                {'k':'12 月排产','v':'预期分歧','p':'需求端拖累重新显现','src':'中信期货 · B'},
            ]},
        'tungsten': {'title':'钨 · 中频供需与价格（周/月/年）',
            'columns':[{'key':'k','label':'指标','align':'left'},{'key':'v','label':'数值','align':'left'},{'key':'p','label':'变化/口径','align':'left'},{'key':'src','label':'来源','align':'left'}],
            'rows':[
                {'k':'黑钨精矿(55%)','v':'35-38 万元/标吨','p':'12-10，僵持','src':'中钨在线 · B'},
                {'k':'APT(88.5%)','v':'54-58 万元/吨','p':'12-10，年底冲 60 万','src':'中钨在线 · B'},
                {'k':'钨粉','v':'82-85 万元/吨','p':'心理价位 90 万，缺乏成交','src':'中钨在线 · B'},
                {'k':'碳化钨粉','v':'79-82 万元/吨','p':'暂稳','src':'中钨在线 · B'},
                {'k':'CME APT 期货','v':'2675 美元/吨度','p':'12-08，折合 ≈158 万元/吨','src':'CME/中钨在线 · B'},
                {'k':'黑钨精矿(65%) 1月','v':'56.5 万元/吨','p':'+291% YoY；3 月破 100 万峰值','src':'商务部价格网 · B'},
                {'k':'全球钨矿产量E','v':'约 8.2 万吨','p':'中国占 85%，缺口 0.8 万吨','src':'行业研究 · C/E'},
                {'k':'需求结构','v':'硬质合金 65%/光伏钨丝 22%/军工 13%','p':'出口管制+配额双约束','src':'行业研究 · C'},
            ]},
        'rareearth': {'title':'稀土 · 中频供需与价格（日/月/年）',
            'columns':[{'key':'k','label':'指标','align':'left'},{'key':'v','label':'数值','align':'left'},{'key':'p','label':'变化/口径','align':'left'},{'key':'src','label':'来源','align':'left'}],
            'rows':[
                {'k':'氧化镨钕','v':'73.37 万元/吨','p':'12-01，+0.13 万；较管制时 +62%','src':'包头稀交所 · B'},
                {'k':'金属镨钕','v':'88.81 万元/吨','p':'12-01，持平','src':'包头稀交所 · B'},
                {'k':'氧化镝','v':'156.61 万元/吨','p':'12-01，+0.14 万','src':'包头稀交所 · B'},
                {'k':'氧化铽','v':'663.23 万元/吨','p':'12-01，-7.84 万','src':'包头稀交所 · B'},
                {'k':'磁体出口(1-9月)','v':'48057 吨','p':'+20.7% YoY','src':'海关/路透 · B'},
                {'k':'欧洲氧化镝报价','v':'约为国内 20 倍','p':'管制价差尚未合拢','src':'媒体 · B'},
                {'k':'出口管制','v':'7 类中重稀土 + 域外管制','p':'2025-04 起，10-09 扩展','src':'商务部 · A'},
                {'k':'人形机器人产量E','v':'2026 全年 >10 万台','p':'单台用钕铁硼为新能源车数倍','src':'工信部/中研 · C/E'},
            ]},
    }
    mt = MIDTABLES[mid]
    mt['type'] = 'table'
    mt['subtitle'] = '中频指标：周/月/季口径，用于验证高频价格信号与供需平衡表的可持续性'
    mt['note'] = '数据来源见每行；带 E 为预测值/机构预计（C 类），非已实现事实。不同口径不可机械相加。'
    blocks.append(mt)
    # ===== Step 3 · 成本曲线安全垫 + P0/P1/P2 专属信号 + 深度前瞻框架 + 长周期复盘 =====
    if de:
        blocks.append(de.metal_cost_curve_block(mid))
    if p012:
        if mid == 'gold':
            _gt = p012.gold_macro_chart()
            if _gt: blocks.append(_gt)
            _gc = p012.cftc_single_chart('gold')
            if _gc: blocks.append(_gc)
        elif mid == 'copper':
            _cc = p012.cftc_single_chart('copper')
            if _cc: blocks.append(_cc)
            blocks.extend(p012.copper_supply_disruption_blocks())
        elif mid == 'aluminum':
            blocks.extend(p012.aluminum_margin_blocks())
        elif mid == 'lithium':
            blocks.append(p012.lithium_supply_demand_p2_block())
        elif mid in ('tungsten', 'rareearth'):
            blocks.append(p012.policy_quota_p2_block(mid))
    if enrich:
        blocks.append(enrich.outlook_block(mid, m['name'], m['en']))
    if lc and mid in ('gold', 'copper'):
        blocks.extend(lc.metal_blocks(mid))
    # ===== Step 4 · 高频价格、股商剪刀差与波动率 =====
    if mid in SYM_MAP:
        ch = hist_chart(mid+'_price', SYM_MAP[mid], m['name']+'主力', '元/吨（沪金=元/克）', 120,
                        ma=[(20,'#5b8fc7'),(60,'#8fa9c4')], note=HF_NOTES.get(mid,''), mid=mid)
        if ch:
            blocks.append(ch)
        vc = vol_cone_chart(mid+'_vol', SYM_MAP[mid], m['name'])
        if vc:
            blocks.append(vc)
        vs = vol_stats(SYM_MAP[mid])
        if vs:
            blocks.append(volatility_table(mid, m['name'], vs))
        _snap = spot_snapshot_table(m['name']+' · 专属期货高频快照', mid=mid)
        if _snap:
            blocks.append(_snap)
    else:
        pool = POOLS[mid]
        ksym = next((p[3] for p in pool if p[3] in KL), None)
        if ksym:
            nm = next(p[0] for p in pool if p[3]==ksym)
            note = '注：钨/稀土无标准化期货连续合约，以代表性 A 股股价走势作为板块高频情绪代理（C 类）。'
            if mid == 'tungsten':
                note = '注：钨无标准化期货连续合约；厦门钨业/翔鹭钨业为代表标的。下方「行业龙头股价走势」可点击标签切换全部龙头（C 类）。'
            blocks.append(kline_chart(mid+'_proxy', ksym, nm+'（'+m['name']+'代表标的）', note))
    # 全部龙头股价走势切换图
    st = stock_trend_multichart(mid, m['name'], LEADER_STOCKS.get(mid, []),
                                ('钨/稀土无标准化期货连续，以龙头股价走势刻画板块高频情绪（C类）。' if mid in ('tungsten','rareearth') else ''))
    if st:
        blocks.append(st)
    # ===== Step 5 · 选股策略、估值映射、矿山级 KPI 与 5×5 PE 敏感性 =====
    if de:
        blocks.append(de.metal_stock_screener_block(mid))
    blocks.append(quote_table(POOLS[mid], m['name']+' · 核心公司行情与估值（A/HK/US）',
                              '腾讯证券 %s 收盘快照｜覆盖 %d 家龙头｜PE(NTM) 一致预期口径' % (ASOF, len(POOLS[mid]))))
    if mid == 'gold' and cext:
        blocks.append(cext.company_cards_block(cext.EXTRA_GOLD_COMPANIES))
    elif ld:
        blocks.append(ld.build_detail_kpi(mid, m['name']))
    elif cv4:
        blocks.append(cv4.build_multi_kpi(mid, m['name']))
    elif cext:
        blocks.append(cext.metal_company_block(mid, m['name']))
    elif mid == 'gold' and enrich:
        blocks.append(enrich.gold_company_block())
    if ld:
        blocks.append(ld.build_sensitivity(mid))
    elif cv4:
        blocks.append(cv4.build_sensitivity(mid))
    elif cext:
        blocks.append(cext.sensitivity_block(mid))
    tabs.append({'id':mid,'label':m['name'],'hero':{
        'eyebrow':m['en']+' · INVESTMENT VERDICT & DEEP DIVE',
        'title':m['name']+' <em>投资结论与深度研究</em>',
        'lead':m['view']+'按「投资结论 → 供需库存 → 成本曲线 → 股商剪刀差与波动率 → 选股排序与PE敏感性」五步闭环呈现。',
        'kpis': m['kpis']
    },'blocks':blocks})

# ---- 跨市场标的页 ----
eq_blocks = []
if de:
    eq_blocks.append(de.all_equities_alpha_table())
if p012:
    _qb = p012.company_quality_block()
    if _qb:
        eq_blocks.append(_qb)
    _hkf_eq = p012.hk_flows_short_block('P1 · 港股通南向持股 × SFC 做空拥挤度全景（A类）')
    if _hkf_eq:
        eq_blocks.append(_hkf_eq)
all_rows = []
_seen_eq = set()
for m_key, plist in POOLS.items():
    for name, mkt, code, tx in plist:
        if (mkt, code) in _seen_eq:
            continue
        _seen_eq.add((mkt, code))
        d = q(tx)
        if not d: continue
        all_rows.append({'co':name,'metal':METALS[m_key]['name'],
                         'mkt':mkt,'code':code,'px':d.get('px'),'chg':d.get('chg'),
                         'pe':ntm_pe(tx),'pb':d.get('pb') if d.get('pb') is not None else (d.get('mcap') if mkt=='A' else None),
                         'mcap':num(d.get('floatcap'),0) if d.get('floatcap') else None})
all_rows.sort(key=lambda r: (r['mkt'], -(r['mcap'] or 0)))
eq_blocks.append({'type':'table','title':'全样本核心公司行情与估值',
    'subtitle':'%d 家｜A股/港股/美股｜腾讯证券 %s 收盘快照' % (len(all_rows), ASOF),
    'columns':[
        {'key':'co','label':'公司','align':'left'},
        {'key':'metal','label':'品种','align':'left'},
        {'key':'mkt','label':'市场'},
        {'key':'code','label':'代码','align':'left'},
        {'key':'px','label':'现价','digits':2},
        {'key':'chg','label':'涨跌','type':'pct','digits':2},
        {'key':'pe','label':'PE(NTM)','digits':1,'unit':'×'},
        {'key':'pb','label':'PB(MRQ)','digits':2,'unit':'×'},
        {'key':'mcap','label':'市值(本币)','digits':0,'unit':'亿'},
    ],'rows':all_rows,
    'note':'PE(NTM) 为分析师一致预期未来12个月预测市盈率（A股同花顺F10 2027E / 美股 stockanalysis Forward PE / 港股 A+H 换算），无可靠预期则留空。市值单位：A股=人民币亿元、港股=港元亿元、美股=美元亿美元，不跨币种加总。PB 为最新报告期市净率(MRQ)，各市场统一口径。周期股 NTM PE 需结合盈利位置：资源股顶部低 PE、底部高 PE 属常态，应改用 EV/储量、正常化 PE 或 PB-ROE。'})
# AH 折价表 (基于 NTM PE 动态计算)
AH_PAIRS = [
    ('天齐锂业','002466.SZ','sz002466','09696.HK','hk09696'),
    ('赣锋锂业','002460.SZ','sz002460','01772.HK','hk01772'),
    ('紫金矿业','601899.SH','sh601899','02899.HK','hk02899'),
    ('洛阳钼业','603993.SH','sh603993','03993.HK','hk03993'),
    ('山东黄金','600547.SH','sh600547','01787.HK','hk01787'),
    ('中国铝业','601600.SH','sh601600','02600.HK','hk02600'),
    ('金力永磁','300748.SZ','sz300748','06680.HK','hk06680'),
    ('江西铜业','600362.SH','sh600362','00358.HK','hk00358'),
]
ah_rows = []
for co, acode, atx, hcode, htx in AH_PAIRS:
    ape = ntm_pe(atx)
    hpe = ntm_pe(htx)
    disc = round((ape - hpe) / ape * 100, 1) if (ape and hpe and ape > 0) else None
    note = ('H 股相对 A 股折价 %.1f%%（NTM 口径）' % disc) if disc is not None else 'NTM 数据不完整'
    if disc is not None and disc < 0: note = 'H 股溢价 %.1f%%，国际资金定价' % abs(disc)
    ah_rows.append({'co':co,'a':acode,'ape':ape,'hpe':hpe,'disc':disc,'note':note})
eq_blocks.append({'type':'table','title':'A/H 两地上市公司估值对照（NTM）',
    'subtitle':'同一家公司 H 股相对 A 股的估值折价｜PE(NTM) 一致预期口径（2026-12-13）',
    'columns':[
        {'key':'co','label':'公司','align':'left'},
        {'key':'a','label':'A股代码','align':'left'},
        {'key':'ape','label':'A股PE(NTM)','digits':1,'unit':'×'},
        {'key':'hpe','label':'H股PE(NTM)','digits':1,'unit':'×'},
        {'key':'disc','label':'H股折价','digits':1,'unit':'%'},
        {'key':'note','label':'解读','align':'left'},
    ],
    'rows':ah_rows,
    'note':'PE(NTM) 均为分析师一致预期未来12个月口径：A股取同花顺F10 2027E EPS，港股 A+H 按同一公司 A股一致预期EPS×0.92(港元兑人民币)换算。折价 = (A股PE − H股PE)/A股PE；负值代表 H 股溢价。跨市场估值差异受流动性、投资者结构、汇率与税率影响，非无风险套利。'})
eq_blocks.append({'type':'prose','title':'跨市场配置方法论',
    'html':'<p><b>1 · 统一口径：</b>A股人民币、港股港元、美股美元，市值不跨币种加总。PE 统一采用 <b>NTM（分析师一致预期未来12个月）</b>口径，PB 用终端口径；周期股仍需切换到 <b>EV/储量、正常化 PE、PB-ROE</b>。</p>'
           '<p><b>2 · 资源 vs 加工：</b>资源端（矿山）利润 = 价格 × 产量 − 成本，弹性来自价格与产量；加工端（冶炼/磁材）利润 = 加工费/价差 + 副产品，TC 与价差是核心。前者看储量与资本开支周期，后者看开工率与成本曲线。</p>'
           '<p><b>3 · AH 折价：</b>同一资产 H 股折价提供相对价值线索，但需扣除流动性折价、股息税率（H 股 20% 红利税）、汇率与指数纳入差异。折价收敛通常需要南下资金/指数纳入等催化。</p>'
           '<p><b>4 · 情绪与拥挤：</b>板块 12 月普跌、资金分歧，NTM PE 多少钱取决于一致预期是否兑现。用证伪清单而非单点数据决策：TC、库存、实际利率、出口管制执行是四个关键观察变量。</p>'})
tabs.append({'id':'equities','label':'核心标的','hero':{
    'eyebrow':'A-SHARE × HONG KONG × US',
    'title':'核心标的 <em>映射与估值</em>',
    'lead':'以全样本核心公司为统一基准，覆盖 A股/港股/美股的资源、冶炼、加工与材料环节，用统一口径对照价格、估值与市值。',
    'kpis':[
        {'label':'覆盖标的','raw':'%d <span class="u">家</span>'%len(all_rows),'sub':'A股/港股/美股'},
        {'label':'紫金矿业市值','raw':'%.0f <span class="u">亿元</span>'%(q('sh601899').get('floatcap',0)),'sub':'A股 · 人民币'},
        {'label':'天齐H股折价(NTM)','raw':'%.1f<span class="u">%%</span>' % ((ntm_pe('sz002466')-ntm_pe('hk09696'))/ntm_pe('sz002466')*100),'sub':'相对A股NTM PE'},
        {'label':'板块状态','raw':'商品强 · 股票弱','sub':'估值与盈利错位'},
    ]},'blocks':eq_blocks})

# ---- 框架与方法页 ----
fr_blocks = []
fr_blocks.append({'type':'prose','title':'研究框架总纲 · 从商品数据到投资结论的五步闭环',
    'html':'<p>有色金属股票研究的核心不是孤立地预测金属涨跌，而是<b>回答三个闭环问题：①商品基本面处于什么位置（供需/库存/成本曲线）？②股票是否已经 Price-in（股商剪刀差/NTM估值）？③买哪类公司赔率最高（自给率/产量CAGR/价格弹性）？</b></p>'
           '<p><b>五维量化决策模型（总览页 & 各金属页置顶结论卡）：</b>将站内真实数据整合为五大维度（各 0–20 分，总分 0–100）：'
           '① <b>供需缺口与刚性（20分）</b>：平衡表 26E/27E 缺口率 + 矿端 TC/产能天花板/配额刚性；'
           '② <b>库存周期水位（20分）</b>：三大交易所+社会库存近 8 年分位与 6 月去库斜率（铜单独刻画内外分化）；'
           '③ <b>成本曲线与 P90 安全垫（20分）</b>：现价相对行业 P50/P90 边际成本与新建绿地激励价的位置；'
           '④ <b>动量与波动率（20分）</b>：MA20/60 趋势、60 日动量与 RV20 历史分位；'
           '⑤ <b>股商剪刀差与估值性价比（20分）</b>：60 日「龙头股指 − 商品期货」剪刀差 + 板块中位 NTM PE + 26–28 产量 CAGR。</p>'
           '<p><b>五层传导底座：</b>宏观（实际利率/美元）→ 供给（矿端 CapEx/TC/配额/产能红线）→ 需求（电网/AI/新能源/储能/机器人）→ 价格与库存（期现结构/显性库存）→ 权益映射（统一人民币口径敏感性模型与个股成本安全垫）。</p>'})
# ===== 五部分完整研究框架（宏观定价 / 供需库存 / 公司资源 / 周期估值 / 赛道差异）=====
if fx:
    fr_blocks.extend(fx.build_all()['framework'])
# ===== P0/P1/P2 真实宏观看板 + 资源国汇率/能源成本 + 下游高频需求 =====
if p012:
    _rm = p012.real_macro_multichart()
    if _rm:
        fr_blocks.append(_rm)
    _fxe = p012.fx_energy_block()
    if _fxe:
        fr_blocks.append(_fxe)
    fr_blocks.append(p012.downstream_demand_dashboard())
fr_blocks.append({'type':'prose','title':'第六维度 · 波动率研究框架',
    'html':'<p>波动率是连接「价格趋势」与「风险预算」的桥梁，本终端将<b>波动率作为与供需、库存并列的独立研究维度</b>。所有波动率均由主力连续日线在本地计算，可复算、可追溯。</p>'
           '<p><b>1 · 已实现波动率(RV)：</b>RV = 对数收益标准差 × √252 年化。采用 20/60/120 日三窗口：RV20 捕捉短期扰动，RV60 反映中期中枢，RV120 刻画长期波动水平。三者构成「波动率锥」，可观察波动的收敛与放大。</p>'
           '<p><b>2 · 历史分位：</b>将当前 RV 置于该品种自身过去数年的滚动 RV 分布中，&lt;30% 为低波、&gt;70% 为高波。<b>低波→高波</b>的切换往往领先或伴随趋势加速与风险释放，是仓位与对冲调整的关键信号。</p>'
           '<p><b>3 · Parkinson 估计：</b>用日内高低价 sqrt(Σ(ln(H/L)²)/(4ln2·N)) 估计波动率，比收盘价估计效率更高、对跳空更鲁棒，作为 RV 的交叉验证。</p>'
           '<p><b>4 · 品种差异：</b>波动率本身是品种属性——锂/稀土因供需再平衡与政策扰动波动率显著高于金/铜/铝。跨品种比较需先做波动率归一化，避免用绝对值误导仓位。隐含波动率(IV)与 RV 的差(波动率风险溢价)在有期权数据品种上可进一步跟踪（本终端暂以 RV 为主）。</p>'
           '<p><b>5 · 应用：</b>波动率用于①仓位管理(高波降杠杆)、②期权定价与套保成本判断、③趋势确认(价涨波升更健康)、④止损宽度设定。研判与阈值为研究设定（C 类），不构成投资建议。</p>'
           '<p><b>6 · 六大金属波动率锥：</b>下方图表点击标签可在黄金/铜/铝/锂/钨/稀土间切换，逐品种观察 RV20/60/120 的收敛与放大。黄金/铜/铝/锂基于期货主力连续日线；钨/稀土无标准化期货，以行业龙头股价作高频波动代理（C 类）。</p>'})
_vc_all = all_metals_vol_cone_multichart()
if _vc_all:
    fr_blocks.append(_vc_all)
elif False:
    _vc_ov = vol_cone_chart('fr_vol_cone', 'CU0', '铜')
    if _vc_ov:
        fr_blocks.append(_vc_ov)
fr_blocks.append({'type':'table','title':'高频 vs 中频指标体系',
    'subtitle':'数据频率决定用法：高频看拐点，中频看趋势',
    'columns':[
        {'key':'f','label':'频率','align':'left'},
        {'key':'cat','label':'类别','align':'left'},
        {'key':'idx','label':'核心指标','align':'left'},
        {'key':'use','label':'用途','align':'left'},
        {'key':'src','label':'数据源','align':'left'},
    ],
    'rows':[
        {'f':'高频(日)','cat':'价格','idx':'期货主力、现货升贴水、COMEX/LME','use':'拐点与情绪','src':'新浪/腾讯'},
        {'f':'高频(日)','cat':'持仓','idx':'仓单、ETF持仓、CFTC持仓(海外)','use':'拥挤度','src':'交易所/WGC'},
        {'f':'高频(周)','cat':'库存','idx':'LME/社库/港口库存/氧化铝库存','use':'供需边际','src':'SMM/新浪'},
        {'f':'高频(周)','cat':'加工费','idx':'铜TC/RC、氧化铝价差、锂盐基差','use':'产业链议价权','src':'SMM/Mysteel'},
        {'f':'中频(月)','cat':'产量','idx':'电解铜/铝/碳酸锂/稀土产量','use':'供给趋势','src':'SMM/统计局'},
        {'f':'中频(月)','cat':'进出口','idx':'铜材/铝土矿/磁体进出口','use':'内外需验证','src':'海关'},
        {'f':'中频(季)','cat':'财务','idx':'营收/毛利/净利/资本开支','use':'盈利与周期位置','src':'公司财报/腾讯'},
        {'f':'中频(年)','cat':'平衡表','idx':'ICSG/World Metal Statistics 供需平衡','use':'中长期方向','src':'ICSG/机构'},
    ],
    'note':'高频数据噪声大、需平滑；中频数据滞后、需交叉验证。两者结合才能区分「趋势」与「噪音」。'})
fr_blocks.append({'type':'corrmatrix','title':'品种间逻辑相关矩阵（研判）',
    'subtitle':'基于共同驱动因子（宏观/供给/需求）的研究设定，非历史价格统计',
    'labels':['黄金','铜','铝','锂','钨','稀土'],
    'matrix':[
        [1.00,0.45,0.35,0.15,0.20,0.25],
        [0.45,1.00,0.65,0.30,0.35,0.40],
        [0.35,0.65,1.00,0.25,0.30,0.35],
        [0.15,0.30,0.25,1.00,0.20,0.45],
        [0.20,0.35,0.30,0.20,1.00,0.55],
        [0.25,0.40,0.35,0.45,0.55,1.00],
    ],
    'note':'相关矩阵为研究设定（C 类），反映共同宏观/政策/需求因子的逻辑关联强度，不是历史价格相关系数，不可用于精确对冲比率计算。'})
fr_blocks.append({'type':'hedgecalc','title':'Beta 中性对冲比率计算器',
    'subtitle':'示意工具：按多空 Beta 估算对冲比率（默认参数仅供演示）',
    'note':'公式：空头市值 = 多头市值 ×(多头Beta − 目标Beta) ÷ 对冲工具Beta。有色板块 Beta 因品种而异（黄金低、锂/稀土高），请输入实际 Beta；本工具不构成对冲建议。'})
# P2 增量模块：成本曲线 / 机构分歧 / 情景敏感性 / 资源国风险热力图
if p2:
    _p2 = p2.build_all()
    fr_blocks.extend(_p2)
    print('  p2_extra: +%d blocks' % len(_p2))
# ===== 第七维度：长周期价格复盘方法论（金/铜，公开数据可复现）=====
if lc:
    fr_blocks.extend(lc.framework_blocks())
fr_blocks.append({'type':'sourcebar','title':'完整数据来源与口径',
    'items':[
        {'label':'行情快照','src':'腾讯证券 qt.gtimg.cn','note':'A股/港股/美股实时快照, %s'%ASOF,'url':'https://gu.qq.com/'},
        {'label':'期货行情','src':'新浪财经 hq.sinajs.cn','note':'COMEX/LME/沪金沪铜沪铝碳酸锂'},
        {'label':'期货历史','src':'新浪财经 主力连续日线','note':'沪铜/沪铝/碳酸锂/沪金'},
        {'label':'A股日K','src':'东方财富 push2his','note':'前复权日线'},
        {'label':'SMM价格库存','src':'上海有色网','note':'TC/现货/库存（二手转述）'},
        {'label':'世界黄金协会','src':'WGC','note':'央行购金/ETF/需求','url':'https://www.gold.org/'},
        {'label':'ICSG','src':'国际铜研究组织','note':'精炼铜供需平衡','url':'https://icsg.org/'},
        {'label':'央行/外汇局','src':'中国人民银行','note':'黄金储备','url':'http://www.pbc.gov.cn/'},
        {'label':'包头稀交所','src':'包头稀土产品交易所','note':'稀土氧化物价格'},
        {'label':'中钨在线','src':'中钨在线','note':'钨产业链价格','url':'https://news.chinatungsten.com/'},
        {'label':'商务部价格网','src':'商务部','note':'氧化铝/钨价格与供需','url':'https://price.mofcom.gov.cn/'},
        {'label':'腾讯/东财','src':'东方财富/腾讯证券','note':'估值与市值口径'},
        {'label':'NTM一致预期(A股)','src':'同花顺F10 worth.html','note':'2026/27/28E分析师一致预期EPS，NTM取2027E'},
        {'label':'NTM一致预期(美股)','src':'stockanalysis.com','note':'Forward PE 未来12个月预测市盈率'},
        {'label':'波动率数据','src':'本地计算(基于新浪期货日线)','note':'RV20/60/120 + Parkinson，脚本可复算'},
        {'label':'黄金公司资源','src':'公司年报/官网/行业协会','note':'资源量/储量/产量/AISC，估算值标注C类'},
        {'label':'长周期价格','src':'世界银行 Pink Sheet','note':'金铜月均价1960–2024，公开下载，锚点已复现','url':'https://data.worldbank.org/commodity-prices'},
        {'label':'超长历史价格','src':'NBER / MeasuringWorth / LBMA','note':'金1791起/铜1860起，公开学术数据集'},
        {'label':'CFTC官方周度持仓','src':'美国 CFTC Socrata API (088691/085692/084691)','note':'COMEX 金/铜/银近3年管理基金与商业头寸(A类)','url':'https://publicreporting.cftc.gov/'},
        {'label':'美债实际利率与宏观','src':'US Treasury + FRED (macro/data.json)','note':'10Y TIPS实际利率/通胀预期/美联储净流动性/中国M1M2(A类)','url':'https://home.treasury.gov/'},
        {'label':'港股通与SFC做空','src':'主站 l3-snapshot.json / short/data/hk.json','note':'16家港股有色龙头南向20日净流与做空占比(A类)'},
        {'label':'长周期方法论','src':'长周期复盘研究（国金）','note':'主周期zigzag切分/价格位置坐标，方法吸收，专有数值不引用'},
    ]})
# ---- 个股透视页（二级标签：先选金属，再选公司，一页纸） ----
if svd:
    _sv_block = svd.build_all()
    _nco = sum(len(g['stocks']) for g in _sv_block['groups'])
    tabs.append({'id':'stockview','label':'个股透视','hero':{
        'eyebrow':'SINGLE-STOCK TEAR SHEET · ONE-PAGER',
        'title':'个股透视 <em>一页纸</em>',
        'lead':'先选金属、再选公司，展开对应一页纸：股价+成交额、PE/PB(NTM)及历史分位、资源/产量/成本核心KPI、TC/RC 与产能利用率与 2025–2028 资本开支、多空论点与矿山明细。',
        'kpis':[
            {'label':'覆盖个股','raw':'%d <span class="u">家</span>'%_nco,'sub':'A股/港股/美股龙头'},
            {'label':'品种','raw':'6 <span class="u">个</span>','sub':'金/铜/铝/锂/钨/稀土'},
            {'label':'历史窗口','raw':'2 <span class="u">年</span>','sub':'前复权日K + 成交额'},
            {'label':'估值口径','raw':'NTM','sub':'一致预期PE + 历史分位'},
        ]},'blocks':[_sv_block]})

tabs.append({'id':'framework','label':'研究框架','hero':{
    'eyebrow':'RESEARCH FRAMEWORK · METHODOLOGY',
    'title':'研究框架 <em>与方法论</em>',
    'lead':'把商品价格拆解为可跟踪的驱动因子，区分高频与中频数据，引入波动率维度，用证据与反证交叉验证，最后映射到公司盈利与估值。',
    'kpis':[
        {'label':'传导层级','raw':'5 <span class="u">层</span>','sub':'宏观→供给→价格→利润→权益'},
        {'label':'数据频率','raw':'2 <span class="u">档</span>','sub':'高频(日/周) + 中频(月/季)'},
        {'label':'波动率窗口','raw':'3 <span class="u">档</span>','sub':'RV20/60/120 + Parkinson'},
        {'label':'可靠度分级','raw':'A/B/C <span class="u">3级</span>','sub':'一手/二手/推演'},
    ]},'blocks':fr_blocks})

# ============ 组装 SECTOR_DATA ============
data = {
    'meta': {
        'name':'有色金属板块研究',
        'en':'Metals & Mining Sector Research',
        'desc':'A股/港股/美股有色金属研究终端：金/铜/铝/锂/钨/稀土六大品种，高频价格/库存/TC + 中频供需平衡/成本 + 波动率研究，前瞻指标传导与多时间维度研判，NTM一致预期估值，事实与研判分离，标注来源与可靠度。',
        'asof':ASOF,
        'updated':'2026-12-18',
        'footerIntro':'有色金属板块研究子终端，覆盖金/铜/铝/锂/钨/稀土六大品种与 A股/港股/美股核心标的。以高频（日/周）价格、库存、加工费与中频（月/季）供需平衡、成本曲线、财务估值为框架，所有关键数字标注来源、日期、口径与可靠度（A 一手 / B 二手 / C 推演）。',
        'sources':[
            {'name':'腾讯证券','note':'A股/港股/美股行情与估值','url':'https://gu.qq.com/'},
            {'name':'新浪财经','note':'期货行情与主力连续历史','url':'https://finance.sina.com.cn/'},
            {'name':'东方财富','note':'A股日K与估值','url':'https://www.eastmoney.com/'},
            {'name':'世界黄金协会','note':'央行购金/ETF/需求','url':'https://www.gold.org/'},
            {'name':'ICSG','note':'精炼铜供需平衡','url':'https://icsg.org/'},
            {'name':'上海有色网 SMM','note':'TC/现货/库存'},
            {'name':'商务部价格网','note':'氧化铝/钨价格与供需','url':'https://price.mofcom.gov.cn/'},
            {'name':'包头稀土产品交易所','note':'稀土氧化物价格'},
            {'name':'中钨在线','note':'钨产业链价格','url':'https://news.chinatungsten.com/'},
            {'name':'世界银行 Pink Sheet','note':'长周期金铜月均价（公开）','url':'https://data.worldbank.org/commodity-prices'},
        ],
        'updateNote':'行情快照由 scripts/fetch_data.py 抓取（腾讯/新浪/东方财富），期货历史由 scripts/fetch_futures.py 抓取；基本面数据来自公开来源整理，带 E 为预测值。生产环境建议接入实时数据源与增量更新脚本。',
        'quoteNote':'行情快照 %s；市值单位 A股=人民币亿元、港股=港元亿元、美股=美元亿美元，不跨币种加总。' % ASOF,
        'disclaimer':'数据仅供研究框架演示，不构成投资建议。研判为研究判断（C 类），非公司披露。',
    },
    'tabs': tabs,
}

out = os.path.join(D, 'sector_data.js')
with open(out, 'w', encoding='utf-8') as f:
    f.write('/* 有色金属板块研究 · 数据文件\n * 生成: scripts/build_data.py | 行情 %s\n * 可靠度: A一手 / B二手 / C推演 | 涨=红 跌=绿\n */\n' % ASOF)
    f.write('window.SECTOR_DATA = ')
    json.dump(data, f, ensure_ascii=False, separators=(',', ':'))
    f.write(';\n')
print('写入', out, os.path.getsize(out), 'bytes, tabs:', len(tabs))
for t in tabs:
    print(' -', t['id'], t['label'], len(t['blocks']), 'blocks')
