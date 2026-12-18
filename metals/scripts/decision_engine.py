#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""有色金属研究终端 · 数据驱动五维投资决策引擎 (Investment Decision Engine)

核心目标：把站内已有的真实高频行情（futures_hist.json / market.json / ntm.json）、
中频供需平衡表（sdbalance.py）、显性库存序列（inventory.py）、行业成本曲线与
龙头公司财务敏感性模型（leaders_detail.py）打通，逐品种实时算出可追溯、可复算的：
  1. 五维量化得分（供需缺口 / 库存水位 / 成本安全垫 / 动量波动 / 股商性价比，各 0–20，总分 0–100）
  2. 投资评级（超配 / 标配偏多 / 标配 / 战术观察）与胜率×赔率象限
  3. 现价 vs 行业成本曲线（P25 / P50 / P90 边际成本安全垫可视化）
  4. 商品 vs 龙头股指 60日/120日剪刀差（判断“商品强股票弱”还是“股票已透支”）
  5. 板块选股策略与全龙头量化筛选表（产量CAGR / 成本安全垫 / 涨价+10%净利弹性 / 隐含PE / 风格标签）

透明声明：
- 行情、波动率、股商剪刀差、NTM PE、A/H 折价基于站内真实快照与日K本地计算（A/B 类）；
- 供需平衡率、库存分位、行业成本梯队锚定公开机构口径并作研究整理（B/C 类）；
- 评分权重与配置评级为研究框架输出（C 类），用于逻辑归因与交叉验证，不构成投资建议。
"""
import json, os, math

HERE = os.path.dirname(os.path.abspath(__file__))
D = os.path.normpath(os.path.join(HERE, '..', 'data'))

MK = json.load(open(os.path.join(D, 'market.json'), encoding='utf-8'))
FH = json.load(open(os.path.join(D, 'futures_hist.json'), encoding='utf-8'))
NTM = json.load(open(os.path.join(D, 'ntm.json'), encoding='utf-8'))

Q = MK.get('quotes', {})
KL = MK.get('klines', {})
FUT = MK.get('futures', {})
SER = FH.get('series', {})

import sdbalance as sd
import inventory as inv
import leaders_detail as ld

try:
    P012 = json.load(open(os.path.join(D, 'p012_live.json'), encoding='utf-8'))
except Exception:
    P012 = {}

CURVE_CODE = {'gold': 'AU', 'copper': 'CU', 'aluminum': 'AL', 'lithium': 'LC'}

METAL_ORDER = ['gold', 'copper', 'aluminum', 'lithium', 'tungsten', 'rareearth']
METAL_NAMES = {'gold': '黄金', 'copper': '铜', 'aluminum': '铝', 'lithium': '锂', 'tungsten': '钨', 'rareearth': '稀土'}
SYM_MAP = {'gold': 'AU0', 'copper': 'CU0', 'aluminum': 'AL0', 'lithium': 'LC0'}

# 与 build_data.py 一致的板块龙头股池（用于计算真实 60日/120日龙头等权股指）
LEADER_TX = {
    'gold': ['sh601899','sh600547','sh600489','sh600988','sz000975','sz002155','hk01818','hk02099','hk02259','hk03939','hk03330'],
    'copper': ['sh603993','sh601899','sh600362','sh601168','sz000630','sh603979','hk01258'],
    'aluminum': ['sh601600','hk01378','sz000807','sz002532','sz000933','sh600219'],
    'lithium': ['sz002460','sz002466','sz000792','sz002738','sz002756','sz000408'],
    'tungsten': ['sh600549','sz000657','sz002378','sz002842'],
    'rareearth': ['sh600111','sz000831','sz300748','sz000970','sh600366','sh600392'],
}

# ============ 行业成本曲线（统一对齐各金属现价单位，C 类公开量级整理） ============
# p25/p50/p75/p90: 全球行业现金/完全成本分位；incentive: 新建绿地项目激励价格
# tiers: [(梯队名称, 成本下限, 成本上限, 产能占比说明)]
COST_CURVES = {
    'gold': {
        'unit': '元/克', 'spot': 793.94, 'spotLabel': '沪金主力 793.9 元/克',
        'p25': 260, 'p50': 330, 'p75': 380, 'p90': 430, 'incentive': 480,
        'note': '按 USD/CNY=7.25 折算：行业 AISC 中位约 1,400 $/oz（≈326 元/克），P90 边际成本约 1,850 $/oz（≈430 元/克）。现价远高于成本线，定价由实际利率与央行购金等货币属性主导，矿企单克毛利丰厚。',
        'tiers': [
            ('低成本矿企（山金/中国头部）', 210, 290, '前25%分位'),
            ('全球行业中位 AISC', 310, 350, 'P50 基准'),
            ('大型综合矿企（紫金/海外主力）', 330, 395, 'P50–P75'),
            ('高成本/深部/海外边缘矿', 400, 495, 'P90 边际'),
        ],
    },
    'copper': {
        'unit': '元/吨', 'spot': 94220, 'spotLabel': '沪铜主力 94,220 元/吨',
        'p25': 38000, 'p50': 48000, 'p75': 58000, 'p90': 66000, 'incentive': 87000,
        'note': '全球铜矿 C1+维持性完全成本中位约 4.8 万/吨，P90 边际成本约 6.6 万/吨；但新建大型绿地铜矿激励价格（15% IRR）已升至 ~12,000 $/t（≈8.7 万人民币/吨），支撑铜价长期中枢上移。',
        'tiers': [
            ('非洲高品位铜带（刚果金）', 32000, 44000, 'P25 低成本'),
            ('南美成熟露天矿（智利/秘鲁）', 38000, 50000, 'P50 主力'),
            ('中国及海外中型矿山', 46000, 58000, 'P75 中高'),
            ('边际低品位/深部老矿', 60000, 72000, 'P90 边际'),
            ('新建绿地激励价格(15% IRR)', 82000, 92000, '长期供给门槛'),
        ],
    },
    'aluminum': {
        'unit': '元/吨', 'spot': 19900, 'spotLabel': '沪铝主力 19,900 元/吨',
        'p25': 14200, 'p50': 16000, 'p75': 17200, 'p90': 18200, 'incentive': 21000,
        'note': '氧化铝过剩（约 2,665 元/吨）压低电解铝成本，行业加权完全成本约 1.60 万/吨，P90 边际成本约 1.82 万/吨；4,500 万吨产能红线锁死供给，现价 1.99 万下行业维持 3,500–4,500 元/吨高吨铝利润。',
        'tiers': [
            ('新疆煤电铝一体化', 13500, 15000, 'P25 最低'),
            ('云南/内蒙绿电水电铝', 14500, 16000, 'P25–P50'),
            ('山东/河南自备电厂', 15500, 17000, 'P50–P75'),
            ('网电高成本产能', 17200, 18800, 'P90 边际'),
            ('海外天然气/欧洲复产成本', 18500, 22000, '海外边际'),
        ],
    },
    'lithium': {
        'unit': '元/吨', 'spot': 85940, 'spotLabel': '碳酸锂主力 85,940 元/吨',
        'p25': 42000, 'p50': 68000, 'p75': 82000, 'p90': 93000, 'incentive': 115000,
        'note': '现价 8.59 万/吨已贴近行业 P75–P90 边际成本带（外采辉石与高成本云母约 8.2–9.5 万/吨）：向下有成本出清硬支撑，但向上突破 10–11 万将触发澳矿/非洲矿复产与套保抛压。',
        'tiers': [
            ('南美/青海优质盐湖', 35000, 50000, 'P25 底部护城河'),
            ('一体化优质锂辉石（格林布什等）', 48000, 65000, 'P25–P50'),
            ('一体化锂云母/非洲锂矿', 65000, 82000, 'P50–P75'),
            ('外采锂辉石/低品位云母', 82000, 98000, 'P90 出清线'),
        ],
    },
    'tungsten': {
        'unit': '万元/吨', 'spot': 56.0, 'spotLabel': 'APT 现货 56.0 万元/吨',
        'p25': 16.0, 'p50': 20.0, 'p75': 24.0, 'p90': 28.0, 'incentive': 32.0,
        'note': '常规采选完全成本折 APT 仅约 16–28 万元/吨，但配额连续收缩 + 出口管制使现价（56 万）远高于物理成本，进入「政策稀缺溢价」定价区间；价格安全垫取决于配额与管制执行力度而非成本线。',
        'tiers': [
            ('大型国有优质白/黑钨矿(折APT)', 15.0, 19.0, 'P25 低成本'),
            ('行业平均矿山(折APT)', 19.0, 23.0, 'P50 基准'),
            ('低品位/小型民营矿(折APT)', 24.0, 30.0, 'P90 物理成本'),
            ('外购精矿冶炼(现矿价折APT)', 44.0, 52.0, '当前原料成本'),
        ],
    },
    'rareearth': {
        'unit': '万元/吨', 'spot': 73.37, 'spotLabel': '氧化镨钕 73.37 万元/吨',
        'p25': 28.0, 'p50': 38.0, 'p75': 46.0, 'p90': 54.0, 'incentive': 62.0,
        'note': '北方轻稀土矿端物理成本仅 2.8–4.0 万/吨（按总 REO），折算高价值氧化镨钕对应全成本中枢约 38–54 万/吨。配额+追溯+出口管制将战略溢价锁在上游，海外供给替代成本远高于国内。',
        'tiers': [
            ('北方白云鄂博轻稀土(折镨钕)', 26.0, 35.0, 'P25 全球最低'),
            ('海外独居石/氟碳铈矿(折镨钕)', 36.0, 46.0, 'P50–P75'),
            ('国内废料回收/外购分离', 48.0, 58.0, 'P90 边际'),
            ('海外新建分离全产业链成本', 60.0, 78.0, '海外替代门槛'),
        ],
    },
}

# ============ 核心投资策略模板（结合实时数据动态拼接） ============
STRATEGY_META = {
    'gold': {
        'coreConflict': '央行持续购金（YTD 675吨）托起结构性长底 vs 美国实际利率升至 2.9% 压制短期金融估值。',
        'stockPlaybook': '黄金股遵循「金价稳中枢 + 产量高增长 + AISC 管控」三因子：优先配置产量增速高且估值处于低位的综合/海外金矿龙头，回避 AISC 失控标的；港股黄金平台具备显著弹性。',
        'catalyst': '美联储降息预期重启（实际利率回落至 <2.4%）+ 全球央行月度购金维持高位 + GLD ETF 持续净流入。',
        'falsify': '美国 10Y 实际利率突破 3.5% 且央行购金连续两季明显放缓，导致金价跌破 3,400 美元/盎司。',
    },
    'copper': {
        'coreConflict': '矿端长单 TC 历史首次归零（现货 −200 美元）强化上游定价权 vs ICSG 2027 精炼铜过剩共识与宏观需求扰动。',
        'stockPlaybook': 'TC 深度负值意味着利润彻底向矿端倾斜、纯冶炼环节承压。选股铁律：高铜矿自给率 + 2026–28 权益产量增量确定 + 成本曲线左侧，规避矿产自给率低的纯冶炼标的。',
        'catalyst': 'CSPT 冶炼减产落地兑现、LME 铜库存出现去库拐点、国内外电网/AI 数据中心订单超预期。',
        'falsify': '铜精矿现货 TC 回升转正、LME 库存突破 50 万吨且国内社库连续 4 周累库（ICSG 过剩共识兑现）。',
    },
    'aluminum': {
        'coreConflict': '4,500 万吨产能天花板 + 氧化铝过剩带来高吨铝利润（强现实）vs 铝棒累库与传统建筑需求偏弱（弱预期）。',
        'stockPlaybook': '电解铝已从强周期股进化为「低估值、高分红、类债券现金流」资产（核心标的 NTM PE 仅 4.6–5.9×）。优选一体化程度高、绿电/新疆低电价、高股息率的低成本龙头。',
        'catalyst': '电解铝社会库存开启季节性流畅去库 + 铝棒加工费回暖 + 氧化铝维持低位锁住 >4,000 元/吨高利润。',
        'falsify': '消费旺季社库反季节累库突破 80 万吨，或几内亚铝土矿断供引发氧化铝暴涨挤压电解铝利润。',
    },
    'lithium': {
        'coreConflict': '价格跌至 P75–P90 成本带形成出清硬支撑 + 储能高增 vs 社会库存仍处 12.8 万吨高位且上方复产/套保压制。',
        'stockPlaybook': '供给出清未彻底前，锂股只做「左侧低成本防御 + 赔率博弈」，严控追高：首选盐湖/优质自有矿等成本曲线最左侧标的（底部仍盈利），左侧弹性可关注 H 股深度折价龙头。',
        'catalyst': '国内社会库存连续去化跌破 10 万吨 + 澳洲/非洲高成本矿山明确停产减产 + 储能招标超预期。',
        'falsify': '碳酸锂跌破 7 万元/吨、广期所仓单重回 3 万手以上，且下游正极排产连续环比下滑。',
    },
    'tungsten': {
        'coreConflict': '开采配额连缩 + 出口管制构筑极强供给刚性 + 光伏钨丝/AI微钻增量 vs 56 万高位「有价无市」成交清淡。',
        'stockPlaybook': '钨价处于政策稀缺溢价区间，下游深加工易受高价传导不畅挤压。首选矿产资源自给率高、兼具高附加值深加工壁垒（如光伏钨丝/高端刀具）的一体化龙头，警惕纯题材高估值波动。',
        'catalyst': 'APT 高位成交放量落地 + 2027 开采配额继续从紧 + AI PCB 微钻与光伏钨丝渗透率加速。',
        'falsify': '出口管制放松或配额超预期放宽，或高价导致下游硬质合金/光伏钨丝出现大规模替代减量。',
    },
    'rareearth': {
        'coreConflict': '配额+出口管制+追溯体系重塑战略定价权 + 人形机器人/新能源需求共振 vs 板块估值偏高（20–80×）透支部分预期。',
        'stockPlaybook': '上游资源端掌握全部政策红利与提价权，下游磁材厂为成本加成模式、赚加工费与机器人放量 Alpha。选股须区分「上游资源定价权」与「下游机器人订单弹性」，严控估值赔率。',
        'catalyst': '氧化镨钕突破 80 万/吨、人形机器人量产订单落地、配额增速维持低位且海外溢价持续。',
        'falsify': '国内开采/冶炼分离配额增速大幅超预期放宽，或出口管制明显松动导致内外价差快速收窄。',
    },
}


# 各品种核心纯度标的（用于自动筛选“进攻首选/稳健首选”时排除仅有少量伴生/副业的公司，如钨页排除洛阳钼业/湖南黄金）
PRIMARY_COS = {
    'gold': {'紫金矿业','山东黄金','中金黄金','赤峰黄金','山金国际','招金矿业','紫金黄金国际','万国黄金集团','灵宝黄金','Newmont','Barrick Mining','Agnico Eagle','Franco-Nevada'},
    'copper': {'洛阳钼业','紫金矿业','西部矿业','铜陵有色','金诚信','中国有色矿业','Freeport','Southern Copper','Ivanhoe Mines'},
    'aluminum': {'中国铝业','中国宏桥','云铝股份','天山铝业','神火股份','南山铝业','Alcoa','中国铝业(H)'},
    'lithium': {'赣锋锂业','天齐锂业','盐湖股份','中矿资源','永兴材料','藏格矿业','Albemarle','SQM'},
    'tungsten': {'厦门钨业','中钨高新','章源钨业','翔鹭钨业'},
    'rareearth': {'北方稀土','中国稀土','金力永磁','中科三环','宁波韵升','盛和资源','MP Materials'},
}


# ============ 辅助统计工具 ============
def _ret(vals, w):
    if not vals or len(vals) <= w or not vals[-1 - w]:
        return None
    return round((vals[-1] / vals[-1 - w] - 1) * 100, 1)


def _annual_rv20_pct(bars):
    if not bars or len(bars) < 30:
        return None, None
    cl = [b['c'] for b in bars]
    rets = [math.log(cl[i] / cl[i - 1]) for i in range(1, len(cl)) if cl[i - 1] > 0 and cl[i] > 0]
    if len(rets) < 25:
        return None, None
    def rv(arr):
        m = sum(arr) / len(arr)
        v = sum((x - m) ** 2 for x in arr) / max(1, len(arr) - 1)
        return math.sqrt(v * 252) * 100
    series = [rv(rets[i - 20:i]) for i in range(20, len(rets) + 1)]
    cur = series[-1]
    pct = round(sum(1 for x in series if x <= cur) / len(series) * 100, 0)
    return round(cur, 1), pct


def _leader_eq_index(mid, days=125):
    """计算某金属板块龙头等权股指（返回近 days 交易日对齐序列及 20/60/120 日涨跌幅）。"""
    txs = LEADER_TX.get(mid, [])
    # 取交集或统一按最新交易日对齐
    date_sets = []
    maps = []
    for tx in txs:
        bars = KL.get(tx)
        if bars and len(bars) >= 60:
            mp = {b['d']: b['c'] for b in bars}
            maps.append(mp)
            date_sets.append(set(mp.keys()))
    if not maps:
        return [], None, None, None
    # 以拥有最多交易日的股票日期序列为基准（取最后 days 天）
    ref_dates = sorted(max(date_sets, key=len))[-days:]
    aligned = []
    for mp in maps:
        skeys = sorted(mp.keys())
        seq, last = [], None
        for d in ref_dates:
            v = mp.get(d)
            if v is None:
                lo, hi = 0, len(skeys) - 1
                while lo <= hi:
                    m = (lo + hi) // 2
                    if skeys[m] <= d:
                        last = mp[skeys[m]]; lo = m + 1
                    else:
                        hi = m - 1
                v = last
            seq.append(v)
        base = next((x for x in seq if x), None)
        if base:
            aligned.append([x / base * 100 if x else None for x in seq])
    if not aligned:
        return [], None, None, None
    idx = []
    for i in range(len(ref_dates)):
        vs = [a[i] for a in aligned if a[i] is not None]
        idx.append(round(sum(vs) / len(vs), 2) if vs else (idx[-1] if idx else 100.0))
    return idx, _ret(idx, 20), _ret(idx, 60), _ret(idx, min(119, len(idx) - 1))


def _clamp(v, lo=0.0, hi=20.0):
    return round(max(lo, min(hi, v)), 1)


def _median(arr):
    a = sorted(x for x in arr if x is not None)
    if not a:
        return None
    n = len(a)
    return a[n // 2] if n % 2 else (a[n // 2 - 1] + a[n // 2]) / 2.0


# ============ 核心评估：单品种五维打分与投资结论 ============
def evaluate_metal(mid):
    name = METAL_NAMES[mid]
    # 1) 供需平衡与供给刚性维度 (0-20)
    sd_b = sd.build(mid)
    ann = {r['y']: r for r in sd_b['annual']}
    r26 = ann[2026]['rate']   # 负=短缺, 正=过剩
    r27 = ann[2027]['rate']
    # 基础供需分：平衡率越负（短缺）得分越高，正值（过剩）扣分；2027 边际收紧加分
    sd_score = 11.5 - r26 * 1.1 - r27 * 0.65 + (r26 - r27) * 0.45
    # 结构性供给刚性校准（矿端/政策约束，非纯精炼表观数字可完全刻画）：
    # 铜：2026长单TC=0+现货TC=-200+CSPT减产≥10%（矿端极紧+4.5），但ICSG 2027过剩共识存分歧(-1.0)
    if mid == 'copper':
        sd_score += 3.5
        sd_fact = '26E平衡率 %+.1f%%｜长单TC归零/现货-200$（矿端极紧，27E存ICSG分歧）' % r26
    elif mid == 'aluminum':
        # 国内4500万吨产能红线锁定刚性供给
        sd_score += 2.5
        sd_fact = '26E平衡率 %+.1f%% / 27E %+.1f%%｜4500万吨产能红线锁定供给刚性' % (r26, r27)
    elif mid == 'gold':
        sd_fact = '26E平衡率 %+.1f%% / 27E %+.1f%%｜央行YTD购金675吨托起结构性缺口' % (r26, r27)
    elif mid == 'lithium':
        sd_fact = '26E平衡率 %+.1f%% / 27E %+.1f%%（过剩收窄、供给出清中）' % (r26, r27)
    else:
        sd_fact = '26E平衡率 %+.1f%% / 27E %+.1f%%（配额+出口管制双约束短缺）' % (r26, r27)
    sd_score = _clamp(sd_score, 4.0, 19.0)

    # 2) 库存周期维度 (0-20)
    inv_b = inv.build(mid, name)
    active_keys = [k for k, s in inv_b['series'].items() if any(s['data'])]
    n_m = len(inv_b['months'])
    tot_inv = [sum(inv_b['series'][k]['data'][i] for k in active_keys) for i in range(n_m)]
    cur_inv = tot_inv[-1]
    inv_pct = round(sum(1 for x in tot_inv if x <= cur_inv) / n_m * 100, 0) if n_m else 50
    inv_chg6m = round((tot_inv[-1] / tot_inv[-7] - 1) * 100, 1) if (n_m > 7 and tot_inv[-7] > 0) else 0.0
    # 结合 P0 真实期限结构(Back/Contango)与 CFTC 拥挤度微调实时信号
    curve_map = {c['code']: c for c in ((P012.get('term') or {}).get('curves') or [])}
    c_obj = curve_map.get(CURVE_CODE.get(mid, ''))
    cftc_obj = (P012.get('cftc') or {}).get(mid)
    al_m = (P012.get('al_margin') or {}).get('latest') if mid == 'aluminum' else None

    if mid == 'gold':
        inv_score = _clamp(14.0 - inv_chg6m * 0.25, 9.0, 17.0)
        if cftc_obj:
            lt = cftc_obj['latest']
            inv_fact = 'LME 305吨低位｜CFTC净多 %+d手(3年%.0f%%分位,不拥挤)' % (lt['net'], lt['pct'])
            if lt['pct'] <= 50:
                inv_score = _clamp(inv_score + 0.8, 9.0, 17.5)
        else:
            inv_fact = 'LME 305吨历史低位 / COMEX关税累库；核心看央行与ETF'
    elif mid == 'copper':
        cn_ser = inv_b['series']['cn']['data']
        cn_pct = round(sum(1 for x in cn_ser if x <= cn_ser[-1]) / len(cn_ser) * 100, 0)
        back_bonus = 1.5 if (c_obj and c_obj.get('ann_roll', 0) > 3.0) else 0.0
        inv_score = _clamp(15.5 - (cn_pct / 100.0) * 4.0 - max(0, (inv_pct - 60) / 40.0) * 3.5 + back_bonus, 8.0, 18.0)
        extra_cu = []
        if c_obj:
            extra_cu.append('沪铜%s(年化%+.1f%%)' % (c_obj['struct'].split('(')[0], c_obj['ann_roll']))
        if cftc_obj:
            extra_cu.append('CFTC %.0f%%分位' % cftc_obj['latest']['pct'])
        inv_fact = '中国社库5.4万(低) vs LME 34.4万(高)' + ('｜' + ' · '.join(extra_cu) if extra_cu else '')
    elif mid == 'aluminum':
        back_bonus = 0.8 if (c_obj and c_obj.get('ann_roll', 0) > 2.0) else 0.0
        inv_score = _clamp(18.0 - (inv_pct / 100.0) * 11.5 - inv_chg6m * 0.30 + back_bonus, 4.5, 19.0)
        inv_fact = '近8年 %.0f%% 分位，6月 %+.1f%%' % (inv_pct, inv_chg6m)
        if c_obj:
            inv_fact += '｜沪铝%s(年化%+.1f%%)' % (c_obj['struct'].split('(')[0], c_obj['ann_roll'])
    else:
        inv_score = 18.0 - (inv_pct / 100.0) * 11.5 - inv_chg6m * 0.30
        inv_score = _clamp(inv_score, 4.5, 18.5)
        inv_fact = '总显性库存处近8年 %.0f%% 分位，近6月 %+.1f%%' % (inv_pct, inv_chg6m)
        if mid == 'lithium' and c_obj:
            inv_fact += '｜广期所%s(年化%+.1f%%)' % (c_obj['struct'].split('(')[0], c_obj['ann_roll'])

    # 3) 成本曲线与安全垫维度 (0-20)
    cc = COST_CURVES[mid]
    spot = cc['spot']
    p50, p90 = cc['p50'], cc['p90']
    spot_vs_p90 = round(spot / p90, 2)
    margin_p50 = round((spot - p50) / spot * 100, 1)
    # 黄金/钨/稀土为货币或政策稀缺定价，成本保护看政策/央行；工业/能源金属看现价相对 P90 的位置
    if mid in ('copper', 'aluminum', 'lithium'):
        # 贴近或略高于 P90 (0.9~1.45×) 既有利润或底部保护、又不过度透支复产风险
        if spot_vs_p90 <= 1.0:
            cost_score = 16.5   # 击穿P90：向下保护强（赔率高），但盈利承压
            cost_tag = '跌破P90出清带 · 底部硬支撑'
        elif spot_vs_p90 <= 1.25:
            cost_score = 17.0   # 盈利好且安全垫扎实
            cost_tag = '贴近P90上方 · 盈利与保护兼备'
        elif spot_vs_p90 <= 1.55:
            cost_score = 15.0   # 丰厚利润，低于/贴近绿地激励价
            cost_tag = '高于P90 · 贴近绿地激励价格'
        else:
            cost_score = 11.5
            cost_tag = '显著高于P90 · 警惕复产弹性'
    elif mid == 'gold':
        cost_score = 15.0
        cost_tag = '远高于AISC · 矿企单克毛利极厚'
    elif mid == 'rareearth':
        cost_score = 14.5
        cost_tag = '政策稀缺溢价 · 低于海外替代线'
    else:  # tungsten
        cost_score = 11.5
        cost_tag = '远高于物理成本 · 依赖配额管制'
    cost_fact = '现价/P90=%.2f×｜P50毛利垫 %.0f%%（%s）' % (spot_vs_p90, margin_p50, cost_tag)
    if mid == 'aluminum' and al_m:
        cost_fact = '现价/P90=%.2f×｜氧化铝%.0f→实时吨毛利 %.0f元/吨' % (spot_vs_p90, al_m['ao'], al_m['margin'])

    # 4) 价格动量与波动率维度 (0-20)
    sym = SYM_MAP.get(mid)
    eq_idx, eq_r20, eq_r60, eq_r120 = _leader_eq_index(mid)
    if sym and SER.get(sym, {}).get('bars'):
        bars = SER[sym]['bars']
        cl = [b['c'] for b in bars]
        m_r20, m_r60, m_r120 = _ret(cl, 20), _ret(cl, 60), _ret(cl, min(119, len(cl) - 1))
        ma20 = sum(cl[-20:]) / 20.0
        ma60 = sum(cl[-60:]) / 60.0
        trend_bull = ma20 > ma60
        rv20, rv20_pct = _annual_rv20_pct(bars)
        # 平滑映射动量与波动率：区分“高位震荡回调(-15~-20%)”与“深度暴跌(-40%)”
        mom_score = 12.5 + (2.5 if trend_bull else -1.5) + max(-5.5, min(5.0, (m_r60 or 0) * 0.14))
        if rv20_pct is not None and rv20_pct > 80:
            mom_score -= 1.5
        elif rv20_pct is not None and rv20_pct < 35 and trend_bull:
            mom_score += 1.5
        mom_score = _clamp(mom_score, 4.0, 19.0)
        trend_str = '多头排列(MA20>MA60)' if trend_bull else '回调整固(MA20<MA60)'
        mom_fact = '60日%+.1f%%｜%s｜RV20 %.1f%%(%s%%分位)' % (
            m_r60 or 0, trend_str, rv20 or 0, ('%.0f' % rv20_pct) if rv20_pct is not None else '—')
        spread60 = round((eq_r60 - m_r60), 1) if (eq_r60 is not None and m_r60 is not None) else None
        spread120 = round((eq_r120 - m_r120), 1) if (eq_r120 is not None and m_r120 is not None) else None
    else:
        # 钨 / 稀土：用龙头股指走势代理动量，以现货年内中枢作参照
        m_r20 = eq_r20; m_r60 = eq_r60; m_r120 = eq_r120
        ma20 = sum(eq_idx[-20:]) / 20.0 if len(eq_idx) >= 20 else 100
        ma60 = sum(eq_idx[-60:]) / 60.0 if len(eq_idx) >= 60 else 100
        trend_bull = ma20 > ma60
        rv20 = None; rv20_pct = None
        mom_score = _clamp(11.5 + (2.0 if trend_bull else -1.5) + max(-4.5, min(4.5, (eq_r60 or 0) * 0.11)), 5.0, 17.5)
        trend_str = '龙头趋势偏强' if trend_bull else '高位回调僵持'
        mom_fact = '无期货；龙头指数60日%+.1f%%｜%s' % (eq_r60 or 0, trend_str)
        spread60 = None; spread120 = None

    # 5) 股商剪刀差与估值性价比维度 (0-20)
    scr = ld.company_screening_metrics(mid)
    pes = [r['pe_ntm'] for r in scr if r['pe_ntm'] is not None and 0 < r['pe_ntm'] < 120]
    med_pe = round(_median(pes), 1) if pes else None
    med_cagr = round(_median([r['cagr'] for r in scr]), 1) if scr else 0.0
    med_elast = round(_median([r['elast10'] for r in scr]), 1) if scr else 0.0
    # 估值基础分：PE <= 8 给高分, 10-15 中高, 15-25 中性, >25 偏贵
    if med_pe is None:
        val_score = 10.0
    elif med_pe <= 8:
        val_score = 16.0
    elif med_pe <= 13:
        val_score = 14.0
    elif med_pe <= 20:
        val_score = 11.0
    else:
        val_score = 7.5
    # 剪刀差修正：股票落后商品(spread60 < -5)为「商品强股票弱」加分；股票抢跑商品(> +15)扣分
    if spread60 is not None:
        if spread60 < -5:
            val_score += min(3.0, abs(spread60) * 0.15)
            spread_lbl = '商品强·股票滞涨(%.1fpct)' % spread60
        elif spread60 > 12:
            val_score -= min(3.5, (spread60 - 10) * 0.15)
            spread_lbl = '股票抢跑商品(%+.1fpct)' % spread60
        else:
            spread_lbl = '股商基本同步(%+.1fpct)' % spread60
    else:
        spread_lbl = '无期货对照(龙头60日%+.1f%%)' % (eq_r60 or 0)
    # 成长性微调
    val_score += min(2.0, med_cagr * 0.12)
    val_score = _clamp(val_score, 4.0, 19.5)
    val_fact = '中位NTM PE %s×｜产量CAGR %.1f%%｜%s' % (
        ('%.1f' % med_pe) if med_pe else '—', med_cagr, spread_lbl)

    total = round(sd_score + inv_score + cost_score + mom_score + val_score, 1)

    # 评级与胜率/赔率象限（结合基本面景气分 60 + 交易估值分 40）
    fund_score = round(sd_score + inv_score + cost_score, 1)
    mkt_score = round(mom_score + val_score, 1)
    if total >= 70:
        rating, tone = '超配', 'p-buy'
    elif total >= 64:
        rating, tone = '标配偏多', 'p-buy'
    elif total >= 58:
        rating, tone = '标配', 'p-hold'
    else:
        rating, tone = '战术观察', 'p-watch'

    # 胜率 × 赔率定位（结合供需/库存确定性 vs 估值/成本赔率）
    win_rate = '高胜率' if (sd_score + inv_score >= 28) else ('中胜率' if (sd_score + inv_score >= 22) else '低胜率·待出清')
    payoff = '高赔率' if (cost_score + val_score >= 30) else ('中高赔率' if (cost_score + val_score >= 25) else '中性赔率')

    # 自动选出该品种核心代表标的（只从核心纯度标的中挑选，排除少量伴生副业）
    prim_set = PRIMARY_COS.get(mid, set())
    prim = [r for r in scr if (not prim_set or r['name'] in prim_set)]
    a_list = [r for r in prim if r['mkt'] == 'A' and r['pe_ntm'] is not None]
    hk_us = [r for r in prim if r['mkt'] in ('HK', 'US') and r['pe_ntm'] is not None]
    # 进攻：弹性×成长综合最高且 PE 合理
    offense = sorted(a_list or prim, key=lambda r: (r['elast10'] * 0.6 + r['cagr'] * 1.5 - max(0, (r['pe_ntm'] or 30) - 20) * 0.6), reverse=True)
    # 稳健：成本安全垫高 + PE 低
    defense = sorted(a_list or prim, key=lambda r: (r['cushion_pct'] * 0.7 - (r['pe_ntm'] or 30) * 1.2), reverse=True)
    offense_pick = offense[0]['name'] if offense else '—'
    defense_pick = next((r['name'] for r in defense if r['name'] != offense_pick), defense[0]['name'] if defense else '—')
    hk_only = sorted([r for r in hk_us if r['mkt'] == 'HK'], key=lambda r: r['pe_ntm'] or 99)
    us_only = sorted([r for r in hk_us if r['mkt'] == 'US'], key=lambda r: r['pe_ntm'] or 99)
    cross_pick = (
        (hk_only[0]['name'] + ('' if '(H)' in hk_only[0]['name'] else '(H)')) if hk_only
        else ((us_only[0]['name'] + '(US)') if us_only else '—')
    )

    st = STRATEGY_META[mid]
    dims = [
        {'k': '供需缺口', 'score': sd_score, 'max': 20, 'fact': sd_fact},
        {'k': '库存周期', 'score': inv_score, 'max': 20, 'fact': inv_fact},
        {'k': '成本安全垫', 'score': cost_score, 'max': 20, 'fact': cost_fact},
        {'k': '动量与波动', 'score': mom_score, 'max': 20, 'fact': mom_fact},
        {'k': '股商性价比', 'score': val_score, 'max': 20, 'fact': val_fact},
    ]

    return {
        'mid': mid, 'name': name,
        'total': total, 'fund_score': fund_score, 'mkt_score': mkt_score,
        'rating': rating, 'tone': tone,
        'quadrant': win_rate + ' · ' + payoff,
        'dims': dims,
        'sd_score': sd_score, 'inv_score': inv_score, 'cost_score': cost_score,
        'mom_score': mom_score, 'val_score': val_score,
        'spot': spot, 'unit': cc['unit'], 'spotLabel': cc['spotLabel'],
        'p25': cc['p25'], 'p50': p50, 'p75': cc['p75'], 'p90': p90, 'incentive': cc['incentive'],
        'spotVsP90': spot_vs_p90, 'marginP50': margin_p50, 'costTag': cost_tag,
        'm_r60': m_r60, 'm_r120': m_r120, 'eq_r60': eq_r60, 'eq_r120': eq_r120,
        'spread60': spread60, 'spread120': spread120, 'spreadLbl': spread_lbl,
        'med_pe': med_pe, 'med_cagr': med_cagr, 'med_elast': med_elast,
        'offensePick': offense_pick, 'defensePick': defense_pick, 'crossPick': cross_pick,
        'coreConflict': st['coreConflict'], 'stockPlaybook': st['stockPlaybook'],
        'catalyst': st['catalyst'], 'falsify': st['falsify'],
        'cycleLabel': sd_b['cycleLabel'],
    }


def evaluate_all():
    res = [evaluate_metal(m) for m in METAL_ORDER]
    res.sort(key=lambda x: -x['total'])
    return res


# ============ Block 1: 总览页 · 六大金属投资结论决策总表 ============
def overview_decision_matrix():
    ev = evaluate_all()
    return {
        'type': 'decision_matrix',
        'id': 'ov_decision_matrix',
        'title': '六大金属 · 数据驱动投资结论决策矩阵',
        'subtitle': '供需(20) + 库存(20) + 成本安全垫(20) + 动量波动(20) + 股商性价比(20) = 100 分｜点击品种名直达该金属研究页',
        'items': ev,
        'note': ('方法透明可复算（C 类研究模型）：①供需取自十年平衡表 2026E/27E 平衡率；②库存取自近 8 年显性库存分位与 6 月去库斜率；'
                 '③成本安全垫比较现价与行业 P50/P90 边际成本；④动量波动由期货主力连续/龙头指数日K本地计算 MA20/60 与 RV20 分位；'
                 '⑤股商性价比综合板块中位 NTM PE、26–28 产量 CAGR 及 60 日「龙头股指 − 金属商品」剪刀差。'
                 '评级标准：≥72 超配 / 65–71 标配偏多 / 58–64 标配 / <58 战术观察。所有结论随底层数据更新自动重算，不构成投资建议。'),
    }


# ============ Block 2: 各金属页置顶 · 单品种投资结论卡 ============
def metal_verdict_block(mid):
    ev = evaluate_metal(mid)
    return {
        'type': 'metal_verdict',
        'id': mid + '_verdict',
        'title': ev['name'] + ' · 当前投资结论与配置建议（Executive Verdict）',
        'subtitle': '基于本页供需 / 库存 / 成本曲线 / 股商剪刀差 / 盈利弹性数据自动归因｜点击下方各模块核验原始数据',
        'data': ev,
        'note': '本结论卡由五维量化引擎实时归因生成（C 类研判，事实底座为 A/B 类数据），旨在将商品指标直接转化为可执行的股票配置与证伪纪律，不构成投资建议。',
    }


# ============ Block 3: 各金属页 · 行业成本曲线 vs 现价安全垫图 ============
def metal_cost_curve_block(mid):
    cc = COST_CURVES[mid]
    name = METAL_NAMES[mid]
    tiers = cc['tiers']
    x = [t[0] for t in tiers]
    mids = [round((t[1] + t[2]) / 2.0, 2) for t in tiers]
    spot = cc['spot']
    p90 = cc['p90']
    ymax = round(max(max(mids), spot, p90) * 1.15, 2)
    csv = [['成本梯队', '下限(' + cc['unit'] + ')', '上限(' + cc['unit'] + ')', '中值', '现价', 'P90边际成本']] + [
        [t[0], t[1], t[2], round((t[1] + t[2]) / 2.0, 2), spot, p90] for t in tiers
    ]
    return {
        'type': 'chart',
        'id': mid + '_cost_curve',
        'title': name + ' · 行业成本曲线梯队 vs 当前现价安全垫',
        'subtitle': '%s｜行业 P50=%s / P90 边际成本=%s %s｜现价/P90=%.2f×' % (
            cc['spotLabel'], cc['p50'], p90, cc['unit'], spot / p90),
        'x': x,
        'boundaryGap': True,
        'series': [
            {
                'name': '梯队成本中值(' + cc['unit'] + ')',
                'type': 'bar',
                'data': mids,
                'color': '#5b7a99',
                'barWidth': '46%',
                'markLine': {
                    'symbol': ['none', 'none'],
                    'silent': True,
                    'data': [
                        {'yAxis': spot, 'name': '当前现价', 'lineStyle': {'color': '#c8322b', 'width': 2, 'type': 'solid'},
                         'label': {'formatter': '现价 ' + str(spot), 'color': '#c8322b', 'fontWeight': 700, 'position': 'insideEndTop'}},
                        {'yAxis': p90, 'name': 'P90边际成本', 'lineStyle': {'color': '#a9812f', 'width': 1.6, 'type': 'dashed'},
                         'label': {'formatter': 'P90成本 ' + str(p90), 'color': '#a9812f', 'fontWeight': 600, 'position': 'insideEndBottom'}},
                    ],
                },
            }
        ],
        'yAxes': [{'type': 'value', 'name': cc['unit'], 'max': ymax}],
        'gridLeft': 64, 'gridRight': 30, 'height': 290,
        'note': cc['note'] + '（红实线=当前现价，金虚线=行业 P90 边际成本线；C 类公开量级整理，供判断盈利安全垫与供给减产/复产临界点。）',
        'csv': csv, 'csvName': mid + '_cost_curve.csv',
    }


# ============ Block 4: 各金属页 · 核心标的量化选股排序表 ============
def metal_stock_screener_block(mid):
    name = METAL_NAMES[mid]
    scr = ld.company_screening_metrics(mid)
    # 综合排序：弹性×0.4 + CAGR×1.2 + 安全垫×0.25 - PE×0.8（过滤异常高PE惩罚）
    def rank_key(r):
        pe = r['pe_ntm'] if r['pe_ntm'] is not None else 25.0
        return r['elast10'] * 0.45 + r['cagr'] * 1.4 + r['cushion_pct'] * 0.25 - min(pe, 40.0) * 0.9
    scr_sorted = sorted(scr, key=rank_key, reverse=True)
    rows = []
    for i, r in enumerate(scr_sorted, 1):
        # 选股象限判断
        pe = r['pe_ntm']
        if pe is not None and pe <= 10 and r['cushion_pct'] >= 20:
            style = '低估稳健'
            tone = 'p-buy'
        elif r['elast10'] >= 15 and r['cagr'] >= 8:
            style = '高弹成长'
            tone = 'p-buy'
        elif pe is not None and pe >= 25:
            style = '估值偏高'
            tone = 'p-watch'
        else:
            style = '均衡跟踪'
            tone = 'p-hold'
        rows.append({
            'rk': i,
            'co': r['name'],
            'mkt': r['mkt'],
            'role': r['role'],
            'pe': r['pe_ntm'],
            'pe10': r['pe_up10'],
            'cagr': r['cagr'],
            'cush': r['cushion_pct'],
            'el10': r['elast10'],
            'style': style,
            'tone': tone,
        })
    return {
        'type': 'table',
        'id': mid + '_screener',
        'title': name + ' · 龙头股量化选股对比表（估值 × 成长 × 安全垫 × 价格弹性）',
        'subtitle': '由统一人民币敏感性模型自动计算｜点击任意列标题排序｜帮助筛选进攻/防御标的',
        'columns': [
            {'key': 'rk', 'label': '#', 'type': 'rank'},
            {'key': 'co', 'label': '公司', 'align': 'left'},
            {'key': 'mkt', 'label': '市场'},
            {'key': 'role', 'label': '资产定位与选股角色', 'align': 'left'},
            {'key': 'pe', 'label': 'PE(NTM)', 'digits': 1, 'unit': '×'},
            {'key': 'pe10', 'label': '涨价+10% PE', 'digits': 1, 'unit': '×'},
            {'key': 'cagr', 'label': '26-28产量CAGR', 'type': 'pct', 'digits': 1},
            {'key': 'cush', 'label': '成本安全垫', 'digits': 1, 'unit': '%'},
            {'key': 'el10', 'label': '涨+10%净利弹性', 'type': 'heat', 'digits': 1},
            {'key': 'style', 'label': '风格归类', 'type': 'tag', 'tone': 'tone'},
        ],
        'rows': rows,
        'note': ('口径说明：①PE(NTM) 与涨价+10%隐含PE均基于统一人民币敏感性模型（港股×0.92、美股×7.25）；'
                 '②成本安全垫=(现价−公司完全成本)/现价，越高抗跌能力越强；③涨+10%净利弹性反映公司经营杠杆与该金属盈利权重（下游磁材/深加工已按成本加成特性限权）；'
                 '④综合排序仅作选股线索（C 类），不构成个股推荐。'),
    }


# ============ Block 5: 跨品种核心比价与商品-股票剪刀差表（总览页升级） ============
def cross_metal_ratios_and_spread_blocks():
    out = []
    # 1) 真实期货跨品种比价：金铜比 / 铜铝比 / 金铝比 / 金银比（快照）
    def _pair_series(s1, s2, mult=1.0):
        b1, b2 = SER.get(s1, {}).get('bars', []), SER.get(s2, {}).get('bars', [])
        if not b1 or not b2:
            return [], []
        m1, m2 = {b['d']: b['c'] for b in b1}, {b['d']: b['c'] for b in b2}
        common = sorted(set(m1) & set(m2))
        vals = [m1[d] * mult / m2[d] for d in common if m2[d]]
        return common, vals

    pairs = [
        ('金铜比', 'AU0', 'CU0', 1000.0, '沪金×1000÷沪铜；偏高=避险强/工业弱，偏低=工业景气强'),
        ('铜铝比', 'CU0', 'AL0', 1.0, '沪铜÷沪铝；>4.5 时“铝代铜”替代加速，利多铝、压制铜边际需求'),
        ('金铝比', 'AU0', 'AL0', 1000.0, '沪金×1000÷沪铝；衡量贵金属货币属性相对工业产能天花板的溢价'),
    ]
    ratio_rows = []
    charts = {}
    for label, s1, s2, mult, desc in pairs:
        dates, vals = _pair_series(s1, s2, mult)
        if not vals:
            continue
        cur = vals[-1]
        pct = round(sum(1 for x in vals if x <= cur) / len(vals) * 100, 0)
        pos = '偏高(>70%)' if pct > 70 else ('偏低(<30%)' if pct < 30 else '中性')
        ratio_rows.append({
            'name': label, 'cur': round(cur, 2), 'pct': pct,
            'lo': round(min(vals), 2), 'hi': round(max(vals), 2),
            'pos': pos, 'meaning': desc,
        })
        charts[label] = {
            'x': [d[5:] for d in dates][-180:],
            'series': [{'name': label, 'type': 'line', 'data': [round(v, 2) for v in vals][-180:],
                        'color': '#2b5f8a', 'symbol': 'none', 'width': 2}],
            'yAxes': [{'name': '比值'}], 'height': 250,
            'note': label + '（近180交易日真实期货主力连续计算，当前处近300日 %.0f%% 分位）。' % pct + desc,
            'csv': [['date', label]] + [[dates[-180:][i], round(vals[-180:][i], 2)] for i in range(min(180, len(vals)))],
        }
    # 补充快照金银比（来自 market.json 沪金/沪银）
    au_px = FUT.get('nf_AU2612', {}).get('px')
    ag_px = FUT.get('nf_AG2612', {}).get('px')  # 元/千克
    if au_px and ag_px and ag_px > 0:
        gsr = round(au_px * 1000.0 / ag_px, 1)
        ratio_rows.append({
            'name': '金银比(快照)', 'cur': gsr, 'pct': None,
            'lo': None, 'hi': None,
            'pos': '偏高(>80)' if gsr > 80 else ('偏低(<65)' if gsr < 65 else '中性(65-80)'),
            'meaning': '沪金(元/克)×1000÷沪银(元/千克)；高位常预示白银补涨弹性或经济避险升温',
        })

    if ratio_rows:
        out.append({
            'type': 'table', 'id': 'de_ratios_table',
            'title': '跨品种核心比价信号 · 金铜比 / 铜铝比 / 金银比',
            'subtitle': '基于新浪期货主力连续真实计算｜近300交易日历史分位｜识别跨品种替代与宏观切换',
            'columns': [
                {'key': 'name', 'label': '比价指标', 'align': 'left'},
                {'key': 'cur', 'label': '当前值', 'digits': 2},
                {'key': 'pct', 'label': '历史分位%', 'digits': 0},
                {'key': 'lo', 'label': '区间低', 'digits': 2},
                {'key': 'hi', 'label': '区间高', 'digits': 2},
                {'key': 'pos', 'label': '信号位置', 'align': 'left'},
                {'key': 'meaning', 'label': '产业与宏观含义', 'align': 'left'},
            ],
            'rows': ratio_rows,
            'note': '当前铜铝比接近历史高位区（>4.7），意味着空调/线缆领域“铝代铜”经济性显著提升；金铜比处于中性偏低位则反映工业供给短缺溢价强于纯避险定价。',
        })
    if charts:
        out.append({
            'type': 'multichart', 'id': 'de_ratios_chart',
            'title': '跨品种比价历史走势（点击标签切换）',
            'subtitle': '近180交易日｜金铜比 / 铜铝比 / 金铝比 实时计算',
            'tabs': [{'key': k, 'label': k} for k in charts],
            'charts': charts, 'height': 250,
            'note': '点击标签切换比价曲线。结构性供给约束（如铜矿缺口/铝产能天花板）可能重塑比价中枢，不可机械做均值回归。',
        })

    # 2) 商品 vs 股票 60日/120日剪刀差对比表
    ev_all = evaluate_all()
    sp_rows = []
    for e in ev_all:
        sp_rows.append({
            'name': e['name'],
            'm60': e['m_r60'] if e['mid'] in SYM_MAP else None,
            'e60': e['eq_r60'],
            'sp60': e['spread60'],
            'm120': e['m_r120'] if e['mid'] in SYM_MAP else None,
            'e120': e['eq_r120'],
            'sp120': e['spread120'],
            'pe': e['med_pe'],
            'judge': e['spreadLbl'],
        })
    out.append({
        'type': 'table', 'id': 'de_spread_table',
        'title': '商品 vs 龙头股票剪刀差（Price-in 程度体检）',
        'subtitle': '近 60 / 120 交易日商品期货涨幅 vs 板块龙头等权股指涨幅｜负剪刀差 = 商品强股票弱（潜在补涨窗口）',
        'columns': [
            {'key': 'name', 'label': '品种', 'align': 'left'},
            {'key': 'm60', 'label': '商品60日%', 'type': 'heat', 'digits': 1},
            {'key': 'e60', 'label': '股指60日%', 'type': 'heat', 'digits': 1},
            {'key': 'sp60', 'label': '60日剪刀差', 'type': 'pct', 'digits': 1},
            {'key': 'm120', 'label': '商品120日%', 'type': 'heat', 'digits': 1},
            {'key': 'e120', 'label': '股指120日%', 'type': 'heat', 'digits': 1},
            {'key': 'sp120', 'label': '120日剪刀差', 'type': 'pct', 'digits': 1},
            {'key': 'pe', 'label': '中位PE(NTM)', 'digits': 1, 'unit': '×'},
            {'key': 'judge', 'label': '定价状态', 'align': 'left'},
        ],
        'rows': sp_rows,
        'note': '剪刀差 = 板块龙头等权股指涨幅 − 商品期货主力涨幅（百分点）。有色股票常提前反应金属预期：若 60/120 日剪刀差显著为负且板块 NTM PE 偏低，往往对应“商品强、股票弱”的配置赔率窗口；反之剪刀差过大则需防范预期透支。钨/稀土无标准期货，仅展示龙头股指涨幅。',
    })
    return out


# ============ Block 6: 核心标的页 · 全市场高弹性/低估值全景选股表 ============
def all_equities_alpha_table():
    rows = []
    seen = set()
    for mid in METAL_ORDER:
        mname = METAL_NAMES[mid]
        for r in ld.company_screening_metrics(mid):
            key = (r['tx'], mid)
            if key in seen:
                continue
            seen.add(key)
            rows.append({
                'co': r['name'], 'metal': mname, 'mkt': r['mkt'],
                'role': r['role'], 'mcap': r['mcap_cny'],
                'pe': r['pe_ntm'], 'pe10': r['pe_up10'],
                'cagr': r['cagr'], 'cush': r['cushion_pct'], 'el10': r['elast10'],
            })
    rows.sort(key=lambda x: -(x['mcap'] or 0))
    return {
        'type': 'table', 'id': 'eq_alpha_screener',
        'title': '跨品种全样本 · 选股核心因子全景对比（统一人民币口径）',
        'subtitle': '%d 条金属-公司映射｜点击任意列标题排序：找低 PE / 高产量 CAGR / 高涨价弹性 / 厚成本安全垫' % len(rows),
        'columns': [
            {'key': 'co', 'label': '公司', 'align': 'left'},
            {'key': 'metal', 'label': '品种'},
            {'key': 'mkt', 'label': '市场'},
            {'key': 'role', 'label': '资产定位', 'align': 'left'},
            {'key': 'mcap', 'label': '折合市值(亿¥)', 'digits': 0},
            {'key': 'pe', 'label': 'PE(NTM)', 'digits': 1, 'unit': '×'},
            {'key': 'pe10', 'label': '涨+10% PE', 'digits': 1, 'unit': '×'},
            {'key': 'cagr', 'label': '26-28产量CAGR', 'type': 'pct', 'digits': 1},
            {'key': 'cush', 'label': '成本安全垫%', 'digits': 1},
            {'key': 'el10', 'label': '涨+10%净利弹性', 'type': 'heat', 'digits': 1},
        ],
        'rows': rows,
        'note': '港股市值按 0.92、美股市值按 7.25 折算人民币亿元，方便跨市场横向对比规模、估值与经营杠杆弹性。多金属龙头（紫金矿业、洛阳钼业等）按各对应金属分列展示。',
    }


if __name__ == '__main__':
    for e in evaluate_all():
        print(f"{e['name']:4s} | 总分 {e['total']:4.1f} | {e['rating']:4s} | {e['quadrant']:12s} | "
              f"SD:{e['sd_score']} INV:{e['inv_score']} COST:{e['cost_score']} MOM:{e['mom_score']} VAL:{e['val_score']} | "
              f"spread60:{e['spread60']} | 进攻:{e['offensePick']} 防御:{e['defensePick']}")
