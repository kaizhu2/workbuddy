#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""生成 data.js：文案 + 汇总 + 图表数据"""
import json, math, os

BASE = os.environ.get("ETF_HOME") or os.path.dirname(os.path.abspath(__file__))
OUTJS = os.environ.get("ETF_OUT") or os.path.join(BASE, "site", "data.js")
P = os.path.join(BASE, "dashboard.json")
RAW = os.path.join(BASE, "raw.json")
D = json.load(open(P))
cats = D["cats"]
raw = json.load(open(RAW))
from analyze import bench_stats

def f1(x, d=1): return f"{x:+,.{d}f}"

def note(c):
    b = c["bench"]; i20 = c["intensity20"]; acc = c["accel"]
    out = []
    flow_word = "净流入" if c["f20"] >= 0 else "净流出"
    out.append(f"20 日{flow_word} <b>{abs(c['f20']):,.1f} 亿元</b>，占同期成交额 <b>{i20:+.1f}%</b>。")

    if acc > 25:
        out.append(f"近 5 日强度 {c['intensity5']:+.1f}%，比 20 日均值抬升 <b>{acc:+.0f}pct</b>，短期边际显著改善。")
    elif acc > 8:
        out.append(f"近 5 日强度 {c['intensity5']:+.1f}%，较 20 日均值改善 {acc:+.0f}pct，边际转暖但未成趋势。")
    elif acc < -25:
        out.append(f"近 5 日强度 {c['intensity5']:+.1f}%，较 20 日均值恶化 <b>{acc:+.0f}pct</b>，边际转弱。")
    else:
        out.append(f"近 5 日强度 {c['intensity5']:+.1f}%，与 20 日均值相差 {acc:+.0f}pct，节奏稳定。")

    r20, dev = b["r20"], b["dev20"]
    rw = "涨" if r20 >= 0 else "跌"
    pos = "上方" if dev >= 0 else "下方"
    rb = 0 if r20 > 3 else (1 if r20 > -3 else 2)      # 0涨 1平 2跌
    ib = 0 if i20 > 3 else (1 if i20 > -3 else 2)      # 0进 1平 2出
    price_desc = f"标的 20 日{rw} <b>{abs(r20):.1f}%</b>"
    dev_desc = f"位于 MA20 {pos} {abs(dev):.1f}%"
    M = {
      (0,0): f"{price_desc}、{dev_desc}，<b>量价同向</b>，趋势自我强化的条件成立。",
      (0,1): f"{price_desc}、{dev_desc}，但资金基本走平（强度 {i20:+.1f}%），<b>涨势缺少资金背书</b>，靠情绪和存量推动，追高性价比低。",
      (0,2): f"但{price_desc}、{dev_desc}，<b>价涨钱走</b>的背离结构，靠存量抬轿，回撤风险大于空间。",
      (1,0): (f"资金持续净流入（强度 {i20:+.1f}%），价格已站上 MA20 上方 {abs(dev):.1f}% 但 20 日仅 {r20:+.1f}%，属<b>资金托底、价格待突破</b>，突破 20 日高点即为右侧信号。"
              if dev > 4 else
              f"资金持续净流入（强度 {i20:+.1f}%），但{price_desc}（距 MA20 {dev:+.1f}%），属<b>底部吸筹</b>：钱先进、价未动，一旦放量突破 20 日高点就容易补涨。"),
      (1,1): f"{price_desc}，距 MA20 {dev:+.1f}%，价格与资金都处在无趋势区间，等方向。",
      (1,2): (f"资金在撤（强度 {i20:+.1f}%），价格却已反弹到 MA20 上方 {abs(dev):.1f}%（20 日 {r20:+.1f}%）——<b>反弹没有得到资金确认</b>，更像空头回补，追高容易接在半山腰。"
              if dev > 3 else
              f"资金在撤（强度 {i20:+.1f}%）、价格却没跌（20 日 {r20:+.1f}%，距 MA20 {dev:+.1f}%），<b>承接在减弱</b>，属“价稳量衰”，要提防补跌。"),
      (2,0): f"{price_desc}，资金却逆势净流入（强度 {i20:+.1f}%），属<b>左侧吸筹</b>，通常还要 2–4 周筑底。",
      (2,1): f"{price_desc}、{dev_desc}，<b>弱势整理</b>，资金既没进也没出，方向由外部因素决定。",
      (2,2): (f"{price_desc}，但已回到 MA20 上方 {abs(dev):.1f}%，<b>跌势中的修复</b>，能否延续看资金是否跟上。"
              if dev > 0 else
              f"{price_desc}、{dev_desc}，<b>量价双弱</b>，反弹需要外部催化。"),
    }
    out.append(M[(rb, ib)])
    return out

def scenario(c):
    b = c["bench"]; s = c["score"]
    at_low = b["lo60"] >= b["lo20"] * 0.999      # 20日低点即60日低点 → 创新低
    at_high = b["hi60"] <= b["hi20"] * 1.001
    if s > 0.4:
        tgt = (f"第一压力 {b['hi20']:,.2f}（20 日高点），突破后即创 60 日新高，上看 {b['hi60']:,.2f}"
               if at_high else f"第一压力 {b['hi20']:,.2f}（20 日高点），有效突破后看 {b['hi60']:,.2f}（60 日高点）")
        return (tgt, f"跌破 MA20 {b['ma20']:,.2f} 视为判断失效，下方支撑 {b['lo20']:,.2f}")
    if s < -0.4:
        tgt = (f"已处 60 日新低（{b['lo20']:,.2f}），下方无近端技术支撑，只能看整数关口与前低"
               if at_low else f"第一支撑 {b['lo20']:,.2f}（20 日低点），失守则下看 {b['lo60']:,.2f}（60 日低点）")
        return (tgt, f"收复 MA20 {b['ma20']:,.2f} 视为空头判断失效，上方压力 {b['hi20']:,.2f}")
    return (f"区间 {b['lo20']:,.2f} – {b['hi20']:,.2f}（20 日高低）内震荡，突破任一端才谈方向",
            f"MA20 = {b['ma20']:,.2f}，站上偏多、跌破偏空，等方向确认")

# ---- 统一交易日轴后重算区间合计，保证加总一致 ----
allfl = {}
for c in cats:
    allfl[c["key"]] = dict(zip(c["dates"], c["flows"]))
# 每类每日成交额（亿元），用于「资金强度 = 区间净流入 / 区间成交额」
RAW_SERIES = {}
for _c in raw["cats"]:
    for _f in _c["funds"]:
        RAW_SERIES[_f["code"]] = _f.get("series", [])
allamt = {}
for c in cats:
    am = {}
    for f in c["funds"]:
        for row in RAW_SERIES.get(f["code"], []):
            a = row[3] if len(row) > 3 else 0.0
            am[row[0]] = am.get(row[0], 0.0) + a
    allamt[c["key"]] = am
cand = sorted(set().union(*[set(v) for v in allfl.values()]))
MASTER = [d for d in cand if sum(1 for v in allfl.values() if d in v) >= 6]
def wsum(m, days):
    return sum(m.get(d, 0.0) for d in days)
for c in cats:
    fm = allfl[c["key"]]; am = allamt[c["key"]]
    c["f1"] = round(c["flows"][-1], 2)   # 各市场自己的最近完整交易日（美股/港股与A股不同步）
    c["f5"] = round(sum(fm.get(d, 0.0) for d in MASTER[-5:]), 2)
    c["f20"] = round(sum(fm.get(d, 0.0) for d in MASTER[-20:]), 2)
    c["f60"] = round(sum(fm.get(d, 0.0) for d in MASTER[-60:]), 2)
    # 口径统一：强度 = 该窗口净流入 / 该窗口实际成交额（分母不再用 20 日均额近似）
    t1 = am.get(c["dates"][-1], 0.0)
    t5, t20, t60 = wsum(am, MASTER[-5:]), wsum(am, MASTER[-20:]), wsum(am, MASTER[-60:])
    c["turn1"], c["turn5"], c["turn20"] = round(t1, 1), round(t5, 1), round(t20, 1)
    c["intensity1"] = round(c["f1"] / t1 * 100, 1) if t1 else 0.0
    c["intensity5"] = round(c["f5"] / t5 * 100, 1) if t5 else 0.0
    c["intensity20"] = round(c["f20"] / t20 * 100, 1) if t20 else 0.0
    c["intensity60"] = round(c["f60"] / t60 * 100, 1) if t60 else 0.0
    c["accel"] = round(c["intensity5"] - c["intensity20"], 1)

# ---- 国家队常用宽基载体标记（公开报道中反复出现的国家队操作工具）----
# 口径：Wind 披露（截至 2025 年末）中央汇金投资持有 21 只、汇金资管持有 15 只 ETF；
# 另纳入公开报道中反复出现的国家队操作载体（A500 / 科创综指 / 上证指数 / 平安中证500 等）。
# 2026-12-17 核对：补入披露名单内但此前遗漏的 sz159952（创业板ETF广发）、
# sz159629（中证1000ETF富国），由 19 只扩充至 21 只。
STATE_TEAM = {"sh510300","sh510310","sh510330","sz159919","sh510050","sh510210",
              "sh563360","sh563800","sh510500","sh512500","sz159922","sh510590",
              "sh512100","sz159845","sz159915","sz159952","sh588000","sh588080",
              "sh588090","sh589000","sz159629"}
for c in cats:
    st_fund = []
    for f in c["funds"]:
        f["st"] = f["code"] in STATE_TEAM
        if f["st"]: st_fund.append(f)
    c["st_funds"] = st_fund
    c["st_f20"] = round(sum(x["f20"] for x in st_fund), 1)
    c["st_f5"] = round(sum(x["f5"] for x in st_fund), 1)

DESC = {
 "us_btc": "美股现货比特币 ETF 七强（IBIT/FBTC/BITB/ARKB/GBTC/HODL/BTCO），对标 BTC 现货价格",
 "us_gold": "美股黄金 ETF 与金矿股 ETF，对标黄金现货（PAXG，1 枚 = 1 盎司纯金）",
 "a_large": "沪深300 / 上证50 / 上证综指 / 中证A500 / 中证500 等十二只宽基 ETF，A股配置盘的“底仓”，也是国家队最常用的操作载体",
 "a_chinext": "跟踪创业板指与创业板 50 的五只主力 ETF",
 "a_star": "科创50 / 科创100 / 科创综指 等七只主力 ETF，硬科技弹性最大的一档",
 "a_small": "中证 1000 / 中证 2000 五只小盘 ETF，对标中证 1000 与国证 2000",
 "a_med": "A股医药 / 医疗 / 创新药 / 生物医药 五只 ETF，对标中证医药与中证医疗",
 "hk_med": "A股挂牌、投港股的医药类 ETF（港股通/QDII），对标自建港股医药等权指数",
 "a_tech": "半导体 / 芯片 / 科创芯片 / 半导体设备 六只 ETF，对标科创芯片指数",
 "hk_tech": "A股挂牌的恒生科技 ETF 五只，对标恒生科技指数",
 "hk_index": "港股本地 ETF（盈富基金/国企/南方恒生科技）+ A股挂牌的港股指数 ETF（联接/港股通），对标恒指与国企指数",
}
for c in cats:
    c["desc"] = DESC.get(c["key"], "")
    c["notes"] = note(c)
    c["target"], c["risk"] = scenario(c)

# ---- 全市场日度合计 ----
agg = {}
for c in cats:
    fm = allfl[c["key"]]
    for d in MASTER:
        agg[d] = agg.get(d, 0.0) + fm.get(d, 0.0)
td = MASTER
totals = dict(dates=td, flows=[round(agg[d], 2) for d in td])
cum = []; s = 0
for d in td:
    s += agg[d]; cum.append(round(s, 2))
totals["cum"] = cum

for c in cats:
    c["last_fund_date"] = max([d for d, _ in c["funds"][0]["series"]]) if False else MASTER[-1]

summ = dict(
    total_f1=round(sum(c["f1"] for c in cats), 1),
    total_f5=round(sum(c["f5"] for c in cats), 1),
    total_f20=round(sum(c["f20"] for c in cats), 1),
    total_f60=round(sum(c["f60"] for c in cats), 1),
    top_in=sorted(cats, key=lambda x: -x["intensity20"])[:3],
    top_out=sorted(cats, key=lambda x: x["intensity20"])[:3],
    bull=sorted(cats, key=lambda x: -x["score"])[:3],
    bear=sorted(cats, key=lambda x: x["score"])[:3],
)
summ["top_in"] = [dict(short=c["short"], f20=c["f20"], i20=c["intensity20"]) for c in summ["top_in"]]
summ["top_out"] = [dict(short=c["short"], f20=c["f20"], i20=c["intensity20"]) for c in summ["top_out"]]
summ["bull"] = [dict(short=c["short"], score=c["score"], verdict=c["verdict"], conf=c["conf"]) for c in summ["bull"]]
summ["bear"] = [dict(short=c["short"], score=c["score"], verdict=c["verdict"], conf=c["conf"]) for c in summ["bear"]]

# 市场层面的切换：按 5 日 / 20 日 分市场合计
mkt = {}
for c in cats:
    m = c["mkt"]
    mkt.setdefault(m, dict(f5=0, f20=0, f1=0))
    mkt[m]["f5"] += c["f5"]; mkt[m]["f20"] += c["f20"]; mkt[m]["f1"] += c["f1"]
for k in mkt:
    for kk in mkt[k]: mkt[k][kk] = round(mkt[k][kk], 1)
summ["by_mkt"] = mkt

# ---- A股指数 ETF 日内流向口径（总览页实时图用）----
CN_IDX_KEYS = ["a_large", "a_chinext", "a_star", "a_small"]
uni = [c for c in cats if c["key"] in CN_IDX_KEYS]
ucodes = []
for c in uni:
    for f in c["funds"]:
        ucodes.append(dict(code=f["code"], label=f["label"], cat=c["short"]))

# A股指数 ETF 的交易日轴：四类完全一致，取最长的一档
cn_axis = sorted(allfl["a_large"])
for k in CN_IDX_KEYS:
    if len(allfl[k]) > len(cn_axis):
        cn_axis = sorted(allfl[k])

def _cn_daily(code_filter=None):
    """按日汇总 A股指数 ETF 资金流；code_filter 用于限定国家队子集"""
    agg = {}
    for c in uni:
        fm = allfl[c["key"]]
        for f in c["funds"]:
            if code_filter and f["code"] not in code_filter:
                continue
            for d, fl in zip(c["dates"], c["flows"]):
                pass
    # 直接用逐只基金序列重算，保证子集口径精确
    return agg

# 逐只基金 → 每日资金流（用于精确切分国家队子集）
fund_daily = {}          # code -> {date: flow}
for c in cats:
    for f in c["funds"]:
        pass

# raw.json 里保留了每只基金的 (date, close, flow) 序列，直接用它做切分
raw_fund_flow = {}
raw_fund_label = {}
for c in raw["cats"]:
    for f in c["funds"]:
        raw_fund_flow[f["code"]] = dict((r[0], r[2]) for r in f["series"])
        raw_fund_label[f["code"]] = f["label"]

def cn_series(codes):
    """给定 ETF 代码集合，返回 {date: flow}"""
    out = {}
    for cd in codes:
        m = raw_fund_flow.get(cd, {})
        for d, fl in m.items():
            out[d] = out.get(d, 0.0) + fl
    return out

cn_all_codes = [f["code"] for c in uni for f in c["funds"]]
cn_st_codes = [cd for cd in cn_all_codes if cd in STATE_TEAM]
cn_total_map = cn_series(cn_all_codes)
cn_st_map = cn_series(cn_st_codes)

cn_days = [d for d in cn_axis if d in cn_total_map]
cn_total = [round(cn_total_map.get(d, 0.0), 2) for d in cn_days]
cn_st = [round(cn_st_map.get(d, 0.0), 2) for d in cn_days]
cn_other = [round(t - st, 2) for t, st in zip(cn_total, cn_st)]

# 20 日均线（对总体资金流）
cn_ma20 = []
for i in range(len(cn_total)):
    w = cn_total[max(0, i - 19):i + 1]
    cn_ma20.append(round(sum(w) / len(w), 2))

# 国家队载体 20 日分时累计资金流均值（由 intraday_avg.py 用新浪 5 分钟 K 线预计算）
minute_avg = None
try:
    _mp = os.path.join(os.path.dirname(os.path.abspath(__file__)), "intraday_avg.json")
    if os.path.exists(_mp):
        minute_avg = json.load(open(_mp, encoding="utf-8"))
except Exception as e:
    print("warn 分时均值数据不可用:", e)

last20 = cn_total[-20:]
out_intraday = dict(
    codes=ucodes, n=len(ucodes),
    mean20=round(sum(last20) / len(last20), 2),
    hi20=round(max(last20), 2), lo20=round(min(last20), 2),
    amt_daily=round(sum(c["amt_daily"] for c in uni), 1),
    hist=dict(dates=MASTER[-20:], values=last20),
    # ---- 新：近 20 日逐日柱状图（总体 + 国家队堆叠 + MA20）----
    bars=dict(
        dates=cn_days[-20:],
        total=cn_total[-20:],
        st=cn_st[-20:],
        other=cn_other[-20:],
        ma20=cn_ma20[-20:],
    ),
    st_bars=dict(
        dates=cn_days[-20:],
        values=cn_st[-20:],
        mean20=round(sum(cn_st[-20:]) / len(cn_st[-20:]), 2),
        hi20=round(max(cn_st[-20:]), 2), lo20=round(min(cn_st[-20:]), 2),
    ),
    # 国家队 20 日分时累计资金流均值（48 个 5 分钟点）
    minute=minute_avg,
)

# ================= 国家队载体独立口径 =================
# 从 raw.json 取每只国家队载体的日度序列，合成一条"国家队篮子"资金流与等权价格指数
st_rows = []
for c in raw["cats"]:
    for f in c["funds"]:
        if f["code"] in STATE_TEAM:
            st_rows.append((c["short"], f))
st_rows.sort(key=lambda x: (x[1]["code"]))

st_daily = {}
st_turn = {}                                 # date -> 当日成交额（亿元）
st_px = {}                                   # code -> {date: close}
for cat, f in st_rows:
    pxmap = {}
    for row in f["series"]:
        d, close, fl = row[0], row[1], row[2]
        st_daily[d] = st_daily.get(d, 0.0) + fl
        st_turn[d] = st_turn.get(d, 0.0) + (row[3] if len(row) > 3 else 0.0)
        pxmap[d] = close
    st_px[f["code"]] = pxmap

st_dates = sorted(st_daily)
st_flows = [round(st_daily[d], 3) for d in st_dates]
st_amt = round(sum(f["amt20"] for _, f in st_rows), 2)

def _sumw(n):
    return round(sum(st_flows[-n:]), 2) if len(st_flows) >= n else round(sum(st_flows), 2)
def _sumt(n):
    return round(sum(st_turn[d] for d in st_dates[-n:]), 2) if len(st_dates) >= n else round(sum(st_turn.values()), 2)
st_f1 = st_flows[-1]
st_f5, st_f20, st_f60 = _sumw(5), _sumw(20), _sumw(60)
st_t1, st_t5, st_t20 = _sumt(1), _sumt(5), _sumt(20)

# 等权合成价格指数（每只以自身起点归一后取均值）
base = {code: list(m.values())[0] for code, m in st_px.items()}
comp, comp_dates = [], []
for d in st_dates:
    vals = [st_px[c][d] / base[c] for c in st_px if d in st_px[c] and base.get(c)]
    if vals:
        comp.append(100.0 * sum(vals) / len(vals))
        comp_dates.append(d)
st_bench = bench_stats(list(zip(comp_dates, comp)))

st_last20 = st_flows[-20:]
state_team = dict(
    n=len(st_rows),
    codes=[dict(code=f["code"], label=f["label"], cat=cat,
                flow20avg=round(sum(x[2] for x in f["series"][-20:]) / len(f["series"][-20:]), 2)
                   if f.get("series") else 0.0) for cat, f in st_rows],
    dates=st_dates, flows=st_flows,
    f1=round(st_f1, 2), f5=st_f5, f20=st_f20, f60=st_f60,
    amt_daily=st_amt,
    turn1=st_t1, turn5=st_t5, turn20=st_t20,
    intensity1=round(st_f1 / st_t1 * 100, 1) if st_t1 else 0.0,
    intensity5=round(st_f5 / st_t5 * 100, 1) if st_t5 else 0.0,
    intensity20=round(st_f20 / st_t20 * 100, 1) if st_t20 else 0.0,
    mean20=round(sum(st_last20) / len(st_last20), 2),
    hi20=round(max(st_last20), 2), lo20=round(min(st_last20), 2),
    hist=dict(dates=st_dates[-20:], values=[round(x, 2) for x in st_last20]),
    bench=st_bench,
    short="国家队载体", label="国家队常用宽基载体合计",
)

# ---- 场外联接基金（A股/港股头部 ETF 的场外入口，季度披露 + T+1 净值）----
import feedcalc
f_cats, f_mkt, f_curves, f_lag = feedcalc.build(MASTER)
for c in cats:
    f = f_cats.get(c["key"])
    if not f:
        continue
    # 同季度内场内净流入（严格用同一时间窗，避免拿季度场外比近 20 日场内）
    q0, q1 = f.get("q_start"), f.get("q_end")
    win = [(d, fl) for d, fl in zip(c["dates"], c["flows"]) if q0 and q1 and q0 < d <= q1]
    f["etf_qflow"] = round(sum(fl for _, fl in win), 1)
    f["etf_qdays"] = len(win) or f["qdays"]
    f["etf_qdaily"] = round(f["etf_qflow"] / f["etf_qdays"], 2) if f["etf_qdays"] else 0.0
    f["fd_qdaily"] = round(f["qflow"] / f["qdays"], 2) if f["qdays"] else 0.0
    f["same_dir"] = (f["fd_qdaily"] >= 0) == (f["etf_qdaily"] >= 0)
    f["short"] = c["short"]

feeders = dict(
    asof=max(c["nav_date"] for c in f_cats.values()) if f_cats else None,
    lag=f_lag,
    q_end=f_cats["a_large"]["q_end"] if f_cats else None,
    q_start=f_cats["a_large"].get("q_start") if f_cats else None,
    n=sum(c["n"] for c in f_cats.values()),
    scale=round(sum(c["scale"] for c in f_cats.values()), 1),
    qflow=round(sum(c["qflow"] for c in f_cats.values()), 1),
    cats=f_cats, mkt=f_mkt, curves=f_curves,
)

meta = dict(D["meta"])
meta["data_date"] = MASTER[-1]
meta["btc_date"] = [c for c in cats if c["key"] == "us_btc"][0]["bench"]["last_date"]
out = dict(meta=meta, summary=summ, totals=totals, cats=cats,
           intraday_cn=out_intraday, state_team=state_team, feeders=feeders)
js = "window.ETF_DATA=" + json.dumps(out, ensure_ascii=False, separators=(",", ":")) + ";"
os.makedirs(os.path.dirname(OUTJS), exist_ok=True)
open(OUTJS, "w").write(js)
print("data.js", round(len(js) / 1024), "KB")
print(json.dumps(summ, ensure_ascii=False, indent=1)[:1200])
print("total daily flow last5", totals["flows"][-5:])
print("state_team n=%s f1=%s f5=%s f20=%s i1=%s i5=%s i20=%s mean20=%s" % (
    state_team["n"], state_team["f1"], state_team["f5"], state_team["f20"],
    state_team["intensity1"], state_team["intensity5"], state_team["intensity20"],
    state_team["mean20"]))
print("state codes:", [x["code"] for x in state_team["codes"]])
