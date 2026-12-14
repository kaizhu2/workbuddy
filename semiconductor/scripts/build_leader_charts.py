#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""把 leader_prices.json 构建成四支柱页的「行业龙头股价走势」multichart，
插入到 sector_data.js 各支柱「核心公司表」之前。

默认标签=板块加权：市值加权股价指数(首日=100) + 合计成交额(亿美元)；
公司标签：该公司归一化股价指数(首日=100) + 成交额(亿美元)。
所有成交额按 FX 统一折算为亿美元。
"""
import json, os, re

HERE = os.path.dirname(os.path.abspath(__file__))
LP = os.path.normpath(os.path.join(HERE, '..', 'data', 'leader_prices.json'))
DATA = os.path.normpath(os.path.join(HERE, '..', 'data', 'sector_data.js'))

PILLARS = {'compute':'算力','storage':'存储','network':'网络','energy':'能源'}
# 各支柱龙头（与 fetch_leader_prices.LEADERS 一致），用于映射权重 mcap
def load():
    L = json.load(open(LP, encoding='utf-8'))
    raw = open(DATA, encoding='utf-8').read()
    prefix = raw[:raw.find('window.SECTOR_DATA')]
    D = json.loads(re.search(r'window\.SECTOR_DATA\s*=\s*(\{.*\})\s*;?\s*$', raw, re.S).group(1))
    return L, D, prefix


def mcap_map(D, pid):
    tabs = {t['id']: t for t in D['tabs']}
    b = [x for x in tabs[pid]['blocks'] if x.get('type')=='table' and '核心公司' in x.get('title','')][0]
    mp = {}
    for r in b['rows']:
        mp[(r['mkt'], r['code'])] = r.get('mcap') or 100
    return mp


def find_sym(stocks, mkt, code):
    cands = [s for s,v in stocks.items() if v['mkt']==mkt and v['code']==code]
    if cands:
        # 优先代码精确
        for s in cands:
            if s.endswith(code) or s==code: return s
        return cands[0]
    return None


def normalize(close):
    base = next((v for v in close if v), None)
    if not base: return [None]*len(close)
    return [round(v/base*100,2) if v else None for v in close]


def build():
    L, D, prefix = load()
    dates = L['dates']; fx = L['fx']; stocks = L['stocks']
    N = len(dates)

    for pid, pname in PILLARS.items():
        tabs = {t['id']: t for t in D['tabs']}
        blocks = tabs[pid]['blocks']
        mp = mcap_map(D, pid)
        # 该支柱公司清单：从核心公司表拿顺序
        core = [x for x in blocks if x.get('type')=='table' and '核心公司' in x.get('title','')][0]['rows']

        members = []  # (sym, name, mkt, code, ccy, weight)
        for r in core:
            sym = find_sym(stocks, r['mkt'], r['code'])
            if not sym: continue
            v = stocks[sym]
            if not any(c is not None for c in v['close']): continue
            members.append((sym, v['name'], r['mkt'], r['code'], v['ccy'], mp.get((r['mkt'],r['code']),100)))

        if not members: continue

        # 板块加权指数 + 合计成交额
        idx_series = [None]*N; tot_series = [0.0]*N
        norm_cache = {}
        for sym,name,mkt,code,ccy,w in members:
            v = stocks[sym]
            norm = normalize(v['close']); norm_cache[sym]=norm
            rate = fx.get(ccy,1.0)
            for i in range(N):
                # 指数：市值加权
                if norm[i] is not None:
                    if idx_series[i] is None: idx_series[i] = 0.0
                    idx_series[i] += norm[i]*w
                # 成交额：统一折算亿美元
                a = v['amt'][i]
                if a is not None:
                    tot_series[i] += a/rate
        # 加权需除以当日有效权重
        for i in range(N):
            wsum = sum(w for sym,n,m,c,ccy,w in members if norm_cache[sym][i] is not None)
            idx_series[i] = round(idx_series[i]/wsum,2) if wsum and idx_series[i] is not None else None
            tot_series[i] = round(tot_series[i],2)

        x = [d[5:] for d in dates]
        base_chart = {
            'x': x, 'height': 330,
            'series': [
                {'name':'板块加权股价指数(首日=100)','type':'line','data':idx_series,'color':'#c8322b','width':2,'symbol':'none','connectNulls':True,'yAxisIndex':0,'area':0.05},
                {'name':'合计成交额(亿美元)','type':'bar','data':tot_series,'color':'rgba(43,95,138,.30)','barWidth':'60%','yAxisIndex':1},
            ],
            'yAxes':[
                {'type':'value','name':'指数','scale':True,'axisLabel':{'color':'#c8322b','fontSize':10}},
                {'type':'value','name':'成交额(亿美元)','axisLabel':{'color':'#2b5f8a','fontSize':10},'splitLine':{'show':False}},
            ],
            'gridLeft':54,'gridRight':66,
            'csv':[['日期','板块加权指数','合计成交额(亿美元)']]+[[dates[i],idx_series[i],tot_series[i]] for i in range(N)],
        }

        tab_list = [{'key':'sector','label':'板块加权·合计'}]
        charts = {'sector': dict(base_chart, note=(
            '默认视图：板块内 <b>%d 家龙头</b>按市值加权的股价指数（各股首日=100，缺失日沿用前值）+ 合计成交额（按 FX 统一折算为<b>亿美元</b>）。'
            '加权规避跨币种股价直接相加；成交额统一货币口径便于横向比较。' % len(members)))}

        for sym,name,mkt,code,ccy,w in members:
            v = stocks[sym]
            norm = norm_cache[sym]
            rate = fx.get(ccy,1.0)
            amt_usd = [round(a/rate,2) if a is not None else None for a in v['amt']]
            last = next((v['close'][i] for i in range(N-1,-1,-1) if v['close'][i]), None)
            cfg = {
                'x': x, 'height':330,
                'series':[
                    {'name':name+'股价指数(首日=100)','type':'line','data':norm,'color':'#c8322b','width':2,'symbol':'none','connectNulls':True,'yAxisIndex':0,'area':0.05},
                    {'name':'成交额(亿美元)','type':'bar','data':amt_usd,'color':'rgba(43,95,138,.30)','barWidth':'60%','yAxisIndex':1},
                ],
                'yAxes':[
                    {'type':'value','name':'指数','scale':True,'axisLabel':{'color':'#c8322b','fontSize':10}},
                    {'type':'value','name':'成交额(亿美元)','axisLabel':{'color':'#2b5f8a','fontSize':10},'splitLine':{'show':False}},
                ],
                'gridLeft':54,'gridRight':66,
                'csv':[['日期','股价指数','成交额(亿美元)']]+[[dates[i],norm[i],amt_usd[i]] for i in range(N)],
                'note':('%s（%s %s）· 近 %d 交易日。左轴=归一化股价指数（首日=100，指数口径已跨币种可比）；'
                        '右轴=成交额（%s，<b>亿美元</b>）。最新本币价约 %s %s。'
                        % (name, mkt, code, N, ('本就以美元计价' if ccy=='USD' else '按 FX(1美元=%.2f %s)折算'%(rate,ccy)), last, ccy)),
            }
            charts[sym]=cfg
            tab_list.append({'key':sym,'label':name})

        block = {
            'type':'multichart','id':pid+'_leaders_trend',
            'title':pname+'支柱 · 行业龙头股价走势（板块加权 + 成交额）',
            'subtitle':'默认=板块 %d 家龙头市值加权股价指数(首日=100)+合计成交额(亿美元)｜点击标签看单公司' % len(members),
            'tabs':tab_list,'charts':charts,'first':'sector','height':360,
            'note':'点击标签切换。指数以各股区间首日=100 归一化后按市值加权；成交额按 FX 统一折算为亿美元。数据源：新浪美股/TWSE、腾讯A港前复权日K、Naver韩股；仅供趋势观察。',
        }

        # 插入到核心公司表之前
        idx = [i for i,b in enumerate(blocks) if b.get('type')=='table' and '核心公司' in b.get('title','')][0]
        # 若已存在则替换
        exist = [i for i,b in enumerate(blocks) if b.get('id')==pid+'_leaders_trend']
        if exist:
            blocks[exist[0]] = block
        else:
            blocks.insert(idx, block)
        print(pid, 'inserted at', idx, 'tabs', len(tab_list), 'asof', dates[-1])

    open(DATA,'w',encoding='utf-8').write(prefix+'window.SECTOR_DATA = '+json.dumps(D,ensure_ascii=False,separators=(',',':'))+';\n')
    print('written', DATA)


if __name__=='__main__':
    build()
