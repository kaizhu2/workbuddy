#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""生成 data.js：文案 + 汇总 + 图表数据 + 各市场逻辑传导结论"""
import json, math, os

BASE = os.environ.get("ETF_HOME") or os.path.dirname(os.path.abspath(__file__))
OUTJS = os.environ.get("ETF_OUT") or os.path.join(BASE, "..", "data.js")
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
    at_low = b["lo60"] >= b["lo20"] * 0.999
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

# ---- 统一交易日轴（用于全市场跨日汇总），同时保留各类别自身完整交易日窗口口径 ----
allfl = {c["key"]: dict(zip(c["dates"], c["flows"])) for c in cats}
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
min_master = max(6, len(cats) // 2)
MASTER = [d for d in cand if sum(1 for v in allfl.values() if d in v) >= min_master]

# 修复：每个类别的 f1/f5/f20/f60 与 turn1/turn5/turn20/turn60 严格使用该类别自身的完整交易日序列，
# 保证 类别合计 == 成分股之和，杜绝美股/A股节假日错位造成的加总偏差！
for c in cats:
    ds = c["dates"]
    fm = allfl[c["key"]]; am = allamt[c["key"]]
    c["f1"] = round(fm.get(ds[-1], 0.0), 2)
    c["f5"] = round(sum(fm.get(d, 0.0) for d in ds[-5:]), 2)
    c["f20"] = round(sum(fm.get(d, 0.0) for d in ds[-20:]), 2)
    c["f60"] = round(sum(fm.get(d, 0.0) for d in ds[-60:]), 2)
    t1 = am.get(ds[-1], 0.0)
    t5 = sum(am.get(d, 0.0) for d in ds[-5:])
    t20 = sum(am.get(d, 0.0) for d in ds[-20:])
    t60 = sum(am.get(d, 0.0) for d in ds[-60:])
    c["turn1"], c["turn5"], c["turn20"], c["turn60"] = round(t1, 1), round(t5, 1), round(t20, 1), round(t60, 1)
    c["intensity1"] = round(c["f1"] / t1 * 100, 1) if t1 else 0.0
    c["intensity5"] = round(c["f5"] / t5 * 100, 1) if t5 else 0.0
    c["intensity20"] = round(c["f20"] / t20 * 100, 1) if t20 else 0.0
    c["intensity60"] = round(c["f60"] / t60 * 100, 1) if t60 else 0.0
    c["accel"] = round(c["intensity5"] - c["intensity20"], 1)
    c["last_fund_date"] = ds[-1]
    # 删除不需要传给前端的原始逐日成交额数组，控制 data.js 体积
    c.pop("amts", None)

# ---- 国家队常用宽基载体标记（严格保留原有 21 只，严禁增删！）----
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
 "us_btc": "美股现货比特币 ETF 全景（IBIT/FBTC/GBTC/BTC/BITB/ARKB/HODL/EZBC/BRRR/BTCO），对标 BTC 现货价格",
 "cn_gold": "中国内地挂牌黄金现货 ETF（跟踪 SGE Au9999）与黄金股 ETF，反映内资避险与人民币计价黄金需求",
 "us_gold": "美国挂牌实物黄金 ETF（GLD/IAU/GLDM/SGOL/IAUM/AAAU）与金矿股 ETF（GDX/GDXJ），反映全球美元计价黄金配置",
 "us_core": "美股前 50 大股票 ETF 中的核心宽基 12 强（标普500 / 全美股市 / 等权标普 / 道指），美股大盘 Beta 锚",
 "us_growth": "美股前 50 大股票 ETF 中的科技成长 11 强（纳指100 / 信息技术 / 半导体 / 大盘成长 / 质量因子）",
 "us_value": "美股前 50 大股票 ETF 中的价值红利与防御行业 10 强（大盘价值 / 高股息 / 金融 / 医疗 / 溢价收益）",
 "us_smid": "美股前 50 大股票 ETF 中的中小盘广度 7 强（标普中盘 / 小盘 / 罗素2000），验证美股上涨广度",
 "us_intl": "美股前 50 大股票 ETF 中的全球与非美股票 10 强（发达市场 / 新兴市场 / 全球除美），观测美元资产外溢节奏",
 "a_large": "沪深300 / 上证50 / 上证综指 / 中证A500 / 中证500 / 深100 宽基 ETF，A股配置盘底仓（含国家队核心载体）",
 "a_chinext": "跟踪创业板指与创业板 50 的五只主力 ETF，高弹性成长风向标",
 "a_star": "科创50 / 科创100 / 科创综指 七只主力 ETF，硬科技核心弹性板块",
 "a_small": "中证 1000 / 中证 2000 五只小盘 ETF，衡量 A 股小微盘情绪与市场广度",
 "a_tech": "半导体 / 芯片 / 科创芯片 / 通信 / 人工智能 九只科技主线 ETF，A 股景气成长进攻矛",
 "a_div": "上证红利 / 中证红利 / 红利低波 四只高股息防御 ETF，A 股杠铃策略的防御盾",
 "a_fin": "证券 / 券商 / 银行 / 金融 四只权重与风险偏好先锋 ETF，牛熊切换的弹性放大器",
 "a_cons": "白酒 / 消费 / 煤炭 / 有色 / 化工 / 军工 / 光伏 八只内需与顺周期行业 ETF",
 "a_med": "A股医药 / 医疗 / 创新药 / 生物医药 五只 ETF，对标中证医药与中证医疗",
 "hk_index": "港股本地核心宽基（盈富基金/国企ETF）+ A股挂牌港股宽基与香港证券/金融 ETF",
 "hk_tech": "港股本地恒科 ETF（南方3033/安硕3067/恒生3032）+ A股挂牌恒生科技与中概互联网 ETF",
 "hk_div": "港股通红利 / 低波红利 / 港交所高股息 ETF，南向配置盘的核心收益来源",
 "hk_med": "港股创新药与生物科技 ETF（广发/易方达/华夏/博时/南方 + 港股本地华夏恒生生科）",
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

cn_axis = sorted(allfl["a_large"])
for k in CN_IDX_KEYS:
    if len(allfl[k]) > len(cn_axis):
        cn_axis = sorted(allfl[k])

raw_fund_flow = {}
for c in raw["cats"]:
    for f in c["funds"]:
        raw_fund_flow[f["code"]] = dict((r[0], r[2]) for r in f["series"])

def cn_series(codes):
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

cn_ma20 = []
for i in range(len(cn_total)):
    w = cn_total[max(0, i - 19):i + 1]
    cn_ma20.append(round(sum(w) / len(w), 2))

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
    hist=dict(dates=cn_days[-20:], values=last20),   # 修复：与 last20 同源使用 cn_days[-20:]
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
    minute=minute_avg,
)

# ================= 国家队载体独立口径（21 只保持原样） =================
st_rows = []
for c in raw["cats"]:
    for f in c["funds"]:
        if f["code"] in STATE_TEAM:
            st_rows.append((c["short"], f))
st_rows.sort(key=lambda x: (x[1]["code"]))

st_daily = {}
st_turn = {}
st_px = {}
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

# ---- 场外联接基金（A股/港股/中国黄金头部 ETF 的场外入口）----
import feedcalc
f_cats, f_mkt, f_curves, f_lag = feedcalc.build(MASTER)
for c in cats:
    f = f_cats.get(c["key"])
    if not f:
        continue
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
    q_end=f_cats["a_large"]["q_end"] if "a_large" in f_cats else None,
    q_start=f_cats["a_large"].get("q_start") if "a_large" in f_cats else None,
    n=sum(c["n"] for c in f_cats.values()),
    scale=round(sum(c["scale"] for c in f_cats.values()), 1),
    qflow=round(sum(c["qflow"] for c in f_cats.values()), 1),
    cats=f_cats, mkt=f_mkt, curves=f_curves,
)

# ================= 各市场逻辑传导链与投资结论引擎 =================
byk = {c["key"]: c for c in cats}

def _grp(keys):
    arr = [byk[k] for k in keys if k in byk]
    f5 = sum(x["f5"] for x in arr)
    f20 = sum(x["f20"] for x in arr)
    t5 = sum(x["turn5"] for x in arr)
    t20 = sum(x["turn20"] for x in arr)
    i5 = round(f5 / t5 * 100, 1) if t5 else 0.0
    i20 = round(f20 / t20 * 100, 1) if t20 else 0.0
    r20 = round(sum(x["bench"]["r20"] for x in arr) / len(arr), 2) if arr else 0.0
    return dict(f5=round(f5, 1), f20=round(f20, 1), i5=i5, i20=i20, r20=r20, n=len(arr))

def build_market_conclusions():
    mc = {}
    # 1. A股市场传导链
    cn_grow = _grp(["a_chinext", "a_star", "a_tech", "a_small"])
    cn_def = _grp(["a_div"])
    cn_fin = _grp(["a_fin"])
    cn_fd = f_mkt.get("CN", {})
    cn_style_spread = round(cn_grow["i20"] - cn_def["i20"], 1)
    if state_team["f5"] > 0 and cn_grow["f5"] > 0:
        cn_stance, cn_tone = "托底确认 + 成长进攻", "up"
        cn_action = "国家队宽基短线托底且成长/科技同步获得资金回补，风险偏好回升；以科技成长为进攻矛、红利低波做底仓，跌破 MA20 止损。"
    elif state_team["f5"] > 0 and cn_grow["f5"] <= 0:
        cn_stance, cn_tone = "权重护盘 + 杠铃防御", "flat"
        cn_action = "国家队护盘稳住指数下沿，但成长板块仍在失血，市场偏防御；优先配置红利低波与大盘宽基，等待成长 5 日资金转正再切换。"
    elif cn_grow["f5"] > 0 and state_team["f5"] <= 0:
        cn_stance, cn_tone = "存量博弈 + 成长轮动", "up"
        cn_action = "宽基权重缺乏托底而成长独强，属典型存量主题轮动；控制总仓位，聚焦高景气科创/芯片/AI，快进快出不追高。"
    else:
        cn_stance, cn_tone = "全面收缩 + 现金防御", "down"
        cn_action = "国家队载体与成长板块短线同步净流出，增量资金缺位；收缩风险敞口至红利防御或现金，耐心等待卖压衰竭信号。"
    mc["CN"] = dict(
        stance=cn_stance, tone=cn_tone,
        steps=[
            dict(k="01 政策底仓", t="国家队宽基托底力度",
                 v=f"5日 {state_team['f5']:+.1f}亿 / 20日 {state_team['f20']:+.1f}亿",
                 d="国家队 21 只宽基载体是 A 股下行缓冲垫：" + ("近 5 日转正，指数下方承接增强。" if state_team["f5"] > 0 else "近 5 日仍为负，权重护盘暂未发力。")),
            dict(k="02 风格剪刀差", t="成长进攻 vs 红利防御",
                 v=f"成长强度 {cn_grow['i20']:+.1f}% vs 红利 {cn_def['i20']:+.1f}%",
                 d=f"成长相对红利 20 日资金强度差 {cn_style_spread:+.1f}pct，且近 5 日成长净流入 {cn_grow['f5']:+.1f} 亿，" + ("资金偏好向高弹性成长倾斜。" if cn_style_spread > 0 else "防御属性占优，资金抱团高股息。")),
            dict(k="03 情绪放大器", t="金融券商与场外申赎验证",
                 v=f"金融 5日 {cn_fin['f5']:+.1f}亿 · 场外季申购 {cn_fd.get('qflow', 0):+.1f}亿",
                 d="券商银行反映市场风险偏好弹性，叠加强度真实的场外联接季度净申购，用于确认是否具备持续增量承接。"),
        ],
        conclusion=cn_action,
    )

    # 2. 港股市场传导链
    hk_idx = _grp(["hk_index"])
    hk_t = _grp(["hk_tech"])
    hk_d = _grp(["hk_div"])
    hk_m = _grp(["hk_med"])
    hk_fd = f_mkt.get("HK", {})
    if hk_t["f5"] > 0 and hk_idx["f5"] > 0:
        hk_stance, hk_tone = "恒科引领 + 全面修复", "up"
        hk_action = "港股宽基与科技互联网 5 日共振流入，流动性改善确立；以恒生科技/互联网为核心弹性仓位，辅以港股创新药轮动。"
    elif hk_d["f20"] > 0 and hk_t["f20"] <= 0:
        hk_stance, hk_tone = "高股息避险 + 科技磨底", "flat"
        hk_action = "资金回避高估值科技、集中配置港股通红利吃息；采取“港股红利底仓 + 恒生科技左侧定投”策略，待恒科站稳 MA20 再加码。"
    elif hk_t["f5"] > 0:
        hk_stance, hk_tone = "科技超跌反弹", "up"
        hk_action = "恒生科技与中概互联短线获得回补，但宽基底仓仍偏弱；按波段反弹交易，以恒生科技 MA20 为防守线。"
    else:
        hk_stance, hk_tone = "流动性承压 + 谨慎观望", "down"
        hk_action = "港股指数与科技双弱，外资与南向未形成合力；降低港股 Beta 敞口，仅保留低波高股息或景气医药结构机会。"
    mc["HK"] = dict(
        stance=hk_stance, tone=hk_tone,
        steps=[
            dict(k="01 大盘锚", t="恒指/国企本地与跨境底仓",
                 v=f"5日 {hk_idx['f5']:+.1f}亿 / 20日 {hk_idx['f20']:+.1f}亿",
                 d="剔除恒科错配并按 HKD/CNY 折算后，精准反映盈富/国企及港股金融的真实大盘资金流向。"),
            dict(k="02 进攻弹性", t="恒生科技与中概互联网",
                 v=f"5日 {hk_t['f5']:+.1f}亿 · 20日强度 {hk_t['i20']:+.1f}%",
                 d="汇集港交所本地恒科(3033/3067)与跨境互联龙头，对美元流动性与国内政策预期最敏感。"),
            dict(k="03 防御与承接", t="港股高股息 + 创新药 + 场外联接",
                 v=f"红利20日 {hk_d['f20']:+.1f}亿 · 医药 {hk_m['f20']:+.1f}亿",
                 d=f"港股场外联接季度净申购 {hk_fd.get('qflow', 0):+.1f} 亿；高股息承接防御资金，医药提供独立产业周期阿尔法。"),
        ],
        conclusion=hk_action,
    )

    # 3. 美股前50大股票ETF传导链
    us_c = _grp(["us_core"])
    us_g = _grp(["us_growth"])
    us_v = _grp(["us_value"])
    us_s = _grp(["us_smid"])
    us_i = _grp(["us_intl"])
    gv_spread = round(us_g["i20"] - us_v["i20"], 1)
    if us_c["f20"] > 0 and us_s["f20"] > 0:
        us_stance, us_tone = "广度扩散 + 顺势偏多", "up"
        us_action = "核心标普宽基与中小盘广度同步净流入，属于健康牛市扩散结构；维持核心宽基底仓，并按科技/价值强弱做卫星超配。"
    elif us_c["f20"] > 0 and us_g["i20"] > us_v["i20"] and us_s["f20"] <= 0:
        us_stance, us_tone = "巨头抱团 + 广度收敛", "flat"
        us_action = "资金集中在大盘宽基与科技成长（QQQ/SMH），中小盘广度未跟上，谨防拥挤度回撤；核心持有标普/纳指，不追高小盘。"
    elif us_v["i20"] > us_g["i20"] and (us_v["f5"] > 0 or us_i["f5"] > 0):
        us_stance, us_tone = "高低切换 + 价值/非美轮动", "flat"
        us_action = "资金从高估值科技成长向价值红利（VTV/SCHD/XLV）及非美发达/新兴市场（VEA/IEMG）切换；顺应高低切换，增配价值红利与全球分散配置。"
    else:
        us_stance, us_tone = "美股去杠杆 + 防御优先", "down"
        us_action = "前 50 大股票 ETF 整体承压，核心宽基与成长均现资金流出；降低美股高 Beta 成长仓位，转向医疗/高股息或对冲资产。"
    mc["US"] = dict(
        stance=us_stance, tone=us_tone,
        steps=[
            dict(k="01 核心 Beta", t="标普500与全美大盘宽基（12只）",
                 v=f"5日 {us_c['f5']:+.1f}亿 / 20日 {us_c['f20']:+.1f}亿",
                 d=f"以 VOO/IVV/SPY/VTI 为核心的美股底仓，20日资金强度 {us_c['i20']:+.1f}%，决定美股系统性承接力度。"),
            dict(k="02 风格轮动", t="科技成长（11只）vs 价值红利（10只）",
                 v=f"成长 {us_g['i20']:+.1f}% vs 价值 {us_v['i20']:+.1f}%",
                 d=f"成长-价值强度剪刀差 {gv_spread:+.1f}pct，" + ("AI/半导体与大盘成长仍主导主线。" if gv_spread > 0 else "资金正切向价值、高股息与金融医疗防御。")),
            dict(k="03 广度与外溢", t="中小盘广度（7只）与非美全球（10只）",
                 v=f"中小盘 {us_s['i20']:+.1f}% · 非美全球 {us_i['i20']:+.1f}%",
                 d="中小盘(IWM/IJH)决定行情广度是否健康；非美发达/新兴(VEA/IEMG/VXUS)反映美元资本是否向外溢流。"),
        ],
        conclusion=us_action,
    )

    # 4. 中美黄金 ETF 传导链
    g_cn = _grp(["cn_gold"])
    g_us = _grp(["us_gold"])
    g_fd = f_mkt.get("GOLD", {})
    us_gold_cat = byk.get("us_gold", {})
    cn_gold_cat = byk.get("cn_gold", {})
    miner_f20 = sum(f["f20"] for f in us_gold_cat.get("funds", []) if f["code"] in ("GDX", "GDXJ")) + \
                sum(f["f20"] for f in cn_gold_cat.get("funds", []) if f["code"] in ("sh517520", "sz159562"))
    if g_us["f20"] > 0 and g_cn["f20"] > 0:
        g_stance, g_tone = "中美共振 + 趋势多头", "up"
        g_action = "美元外盘与人民币内盘黄金 ETF 同步净流入，形成全球宏观与内资避险共振；顺势持有实物黄金 ETF，金矿股作为高弹性增强。"
    elif g_cn["f20"] > 0 and g_us["f20"] <= 0:
        g_stance, g_tone = "内强外弱 + 人民币溢价驱动", "flat"
        g_action = "美国外盘获利了结而中国内盘持续吸筹，支撑来自内资避险与汇率对冲；适合分批低吸内盘黄金 ETF，警惕外盘回调拖累。"
    elif g_us["f20"] > 0 and g_cn["f20"] <= 0:
        g_stance, g_tone = "外强内弱 + 美元利率主导", "up"
        g_action = "海外宏观配置盘主导流入而内盘滞后，国际金价定价权偏强；可逢回调布局实物黄金，以国际金价 MA20 为趋势防线。"
    else:
        g_stance, g_tone = "中美同撤 + 拥挤度出清", "down"
        g_action = "中美黄金 ETF 近 20 日同步净流出，前期多头拥挤度正在出清；暂不左侧重仓接飞刀，等待 5 日资金强度转正与站回 MA20。"
    mc["GOLD"] = dict(
        stance=g_stance, tone=g_tone,
        steps=[
            dict(k="01 全球定价锚", t="美股实物黄金与金矿（8只）",
                 v=f"5日 {g_us['f5']:+.1f}亿 / 20日 {g_us['f20']:+.1f}亿",
                 d=f"GLD/IAU/GLDM 等反映全球实际利率与美元信用定价，20日资金强度 {g_us['i20']:+.1f}%。"),
            dict(k="02 内资避险盘", t="中国黄金 ETF 与黄金股（9只）",
                 v=f"5日 {g_cn['f5']:+.1f}亿 / 20日 {g_cn['f20']:+.1f}亿",
                 d=f"以华安518880/博时/易方达为代表的内盘黄金，20日强度 {g_cn['i20']:+.1f}%，叠加场外黄金联接季申购 {g_fd.get('qflow', 0):+.1f} 亿。"),
            dict(k="03 杠杆验证", t="金矿股弹性确认（GDX/GDXJ/517520）",
                 v=f"金矿股 20日净流入 {miner_f20:+.1f}亿",
                 d="金矿股相对实物黄金具备 1.5–2x 经营杠杆：" + ("金矿股同步净流入，强化趋势信心。" if miner_f20 > 0 else "金矿股率先净流出，提示短期风险偏好转弱。")),
        ],
        conclusion=g_action,
    )

    # 5. BTC ETF 传导链
    btc_cat = byk.get("us_btc", {})
    btc_b = btc_cat.get("bench", {})
    btc_funds = btc_cat.get("funds", [])
    ibit = next((f for f in btc_funds if f["code"] == "IBIT"), None)
    ibit_share = round(ibit["amt20"] / btc_cat["amt_daily"] * 100, 1) if (ibit and btc_cat.get("amt_daily")) else 0.0
    if btc_cat.get("f20", 0) > 0 and btc_b.get("dev20", 0) > 0:
        b_stance, b_tone = "机构增配 + 趋势确认", "up"
        b_action = "现货 BTC ETF 持续净流入且币价站稳 MA20 上方，华尔街通道资金形成正向驱动；可顺势持有，跌破 MA20 减仓。"
    elif btc_cat.get("f20", 0) < 0 and btc_cat.get("accel", 0) > 0:
        b_stance, b_tone = "失血减速 + 左侧筑底观察", "flat"
        b_action = "20 日仍净流出但近 5 日流出斜率明显放缓（卖压衰竭），进入左侧磨底期；严控仓位，等待币价收复 MA20 且 IBIT 连续净流入确认右侧。"
    elif btc_cat.get("f20", 0) > 0 and btc_b.get("dev20", 0) <= 0:
        b_stance, b_tone = "资金抄底 + 价格筑底背离", "flat"
        b_action = "ETF 逆势吸筹而现货仍在 MA20 下方，属机构左侧接盘结构；适合分批定投，不宜加杠杆追波动。"
    else:
        b_stance, b_tone = "通道失血 + 去杠杆防御", "down"
        b_action = "现货 ETF 持续净流出且币价受制于 MA20/MA60 下方，加密资产处于去杠杆阶段；以观望为主，切忌逆势扛单。"
    mc["BTC"] = dict(
        stance=b_stance, tone=b_tone,
        steps=[
            dict(k="01 龙头虹吸", t="IBIT 等现货 ETF 通道资金",
                 v=f"5日 {btc_cat.get('f5',0):+.1f}亿 / 20日 {btc_cat.get('f20',0):+.1f}亿",
                 d=f"涵盖 {len(btc_funds)} 只现货 BTC ETF（龙头 IBIT 占成交额 {ibit_share:.1f}%），反映合规机构资金边际买卖意愿。"),
            dict(k="02 持续性与斜率", t="净流入天数与资金加速度",
                 v=f"正流入 {btc_cat.get('pos_days',0)}/20日 · 加速度 {btc_cat.get('accel',0):+.1f}pct",
                 d="加密资产高波动下，连续性（pos_days）与 5 日相对 20 日斜率比单日脉冲更能识别真实趋势或卖压衰竭。"),
            dict(k="03 现货位置", t="BTC 现货相对均线偏离度",
                 v=f"20日涨跌 {btc_b.get('r20',0):+.2f}% · 距MA20 {btc_b.get('dev20',0):+.2f}%",
                 d=f"当前现货 {btc_b.get('last',0):,.0f} 美元（MA20={btc_b.get('ma20',0):,.0f}），高弹性资产必须严格锚定均线与 20 日高低点执行纪律。"),
        ],
        conclusion=b_action,
    )

    # 6. 总览跨市场传导链
    all_cn = _grp([c["key"] for c in cats if c["mkt"] == "CN"])
    all_hk = _grp([c["key"] for c in cats if c["mkt"] == "HK"])
    all_us = _grp([c["key"] for c in cats if c["mkt"] == "US"])
    all_gd = _grp([c["key"] for c in cats if c["mkt"] == "GOLD"])
    all_bt = _grp([c["key"] for c in cats if c["mkt"] == "BTC"])
    ranked_mkts = sorted([("A股", all_cn), ("港股", all_hk), ("美股股票", all_us), ("黄金", all_gd), ("BTC", all_bt)],
                         key=lambda x: -x[1]["i20"])
    top_m, bot_m = ranked_mkts[0], ranked_mkts[-1]
    mc["ALL"] = dict(
        stance=f"主攻 {top_m[0]} · 规避 {bot_m[0]}",
        tone="up" if top_m[1]["i20"] > 0 else "flat",
        steps=[
            dict(k="01 全球风险锚", t="美股 Top50 与 BTC 风险偏好",
                 v=f"美股强度 {all_us['i20']:+.1f}% · BTC {all_bt['i20']:+.1f}%",
                 d="美股与加密资产共同锚定全球美元流动性与风险偏好，决定外资是否愿意增配高弹性权益。"),
            dict(k="02 宏观避险锚", t="中美黄金双市场定价",
                 v=f"黄金合计 20日 {all_gd['f20']:+.1f}亿（强度 {all_gd['i20']:+.1f}%）",
                 d="黄金同步走强通常对应实际利率下行或避险升温；若股金同弱则提示流动性收紧。"),
            dict(k="03 中国资产联动", t="A股（含国家队）与港股共振",
                 v=f"A股 {all_cn['i20']:+.1f}% · 港股 {all_hk['i20']:+.1f}%",
                 d="跨市场 20 日资金强度排序：" + " > ".join(f"{k}({v['i20']:+.1f}%)" for k, v in ranked_mkts) + "。"),
        ],
        conclusion=f"当前 5 大板块中，{top_m[0]} 20 日资金强度最高（{top_m[1]['i20']:+.1f}%，净流入 {top_m[1]['f20']:+.1f} 亿），{bot_m[0]} 最弱（{bot_m[1]['i20']:+.1f}%）。结合因子检验结论（趋势动量与偏离 MA60 有效、资金强度作拥挤度校验），建议顺势超配高评分且站稳 MA20 的强势板块，对弱势失血板块严格等待右侧信号。",
    )
    return mc

market_conclusions = build_market_conclusions()

meta = dict(D["meta"])
meta["data_date"] = MASTER[-1]
meta["btc_date"] = next((c["bench"]["last_date"] for c in cats if c["key"] == "us_btc"), MASTER[-1])
meta["n_funds"] = sum(len(c["funds"]) for c in cats)
out = dict(meta=meta, summary=summ, totals=totals, cats=cats,
           intraday_cn=out_intraday, state_team=state_team, feeders=feeders,
           market_conclusions=market_conclusions)
js = "window.ETF_DATA=" + json.dumps(out, ensure_ascii=False, separators=(",", ":")) + ";"
os.makedirs(os.path.dirname(OUTJS), exist_ok=True)
open(OUTJS, "w").write(js)
print("data.js", round(len(js) / 1024), "KB", "cats:", len(cats), "funds:", meta["n_funds"])
print("state_team n=%s f1=%s f5=%s f20=%s i1=%s i5=%s i20=%s mean20=%s" % (
    state_team["n"], state_team["f1"], state_team["f5"], state_team["f20"],
    state_team["intensity1"], state_team["intensity5"], state_team["intensity20"],
    state_team["mean20"]))
