#!/usr/bin/env python3
"""做空数据分析 · 统一多因子模型与滚动样本外回测引擎（港股 / 美股 / A股）

核心方法论（v2）：
  1. 点时间数据卫生：前复权拆合股检测、流动性过滤（港美股 20 日均成交额 >= 1000 万本币；A股剔除 ETF 的前 350 两融活跃股）、周收益缩尾防极端异常。
  2. Rank-Gaussian 截面标准化：消除极端单股离群值对线性打分的扭曲。
  3. 市场结构化因子设计：
     - 港股（8 因子）：校准后 H 股 SI%、淡仓 4 周变动、20 日均沽空占比、短期沽空脉冲(5D-20D)、真实空头回补天数(DTC)、南向 20 日流向、波动率调整 12 周动量(剔除近1周)、20 日波动率。
     - 美股（7 因子）：SI%、20 日均沽空占比、沽空波动率、流动性(log成交额)、距 60 日高点回撤、下行波动率、1 周反转。
     - A股（6 因子，市值+波动率双中性化）：融券占流通市值%(A股版SI%)、融券 4 周增速、融资 4 周增速(杠杆拥挤)、融资 4 周换手热度、融资占流通市值%、1 周短期反转。
  4. 零前视滚动权重：样本外每期仅用截至 t-1 的扩展窗口 Spearman Rank IC，经贝叶斯样本量收缩与单因子 32% 上限归一化。
  5. 换手控制与净收益评估：打分 EMA 平滑 + 持仓缓冲带（大幅降低周换手），同步输出毛收益、扣费+借券净收益、多头增强超额与 Q1–Q5 五分位单调性。
"""
import json, math, os
import numpy as np

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(BASE, 'data')

FEAT_META = {
    # HK
    'si_pct':        {'label': '淡仓占股本 SI%',   'desc': '港股已按 H 股流通股本校准'},
    'd_si_4w':       {'label': '淡仓 4 周变动',    'desc': '近 20 交易日 SI% 边际增减'},
    'sr_ma20':       {'label': '20日均沽空占比',   'desc': '持续性日常卖空压力中枢'},
    'sr_shock':      {'label': '沽空短期脉冲',     'desc': '5日均减 20日均沽空占比'},
    'd2c':           {'label': '空头回补天数 DTC', 'desc': '淡仓股数 / 20日均成交股数'},
    'conn_chg20':    {'label': '南向 20 日流向',   'desc': '港股通持股占比 20 日变化'},
    'mom_12w_s1':    {'label': '风控动量 12W-1W',  'desc': '12周涨幅剔除近1周/波动率'},
    'vol_20d':       {'label': '20日波动率',       'desc': '低波防御/高波风险溢价'},
    # US
    'sr_std20':      {'label': '沽空占比波动率',   'desc': '20日 FINRA 沽空占比标准差'},
    'log_turn':      {'label': '流动性规模',       'desc': '20日均成交额对数'},
    'high60_prox':   {'label': '60日高点回撤比',   'desc': '现价 / 近60日最高价'},
    'down_vol':      {'label': '下行波动率',       'desc': '20日负收益半方差开根'},
    'rev_1w':        {'label': '1周短期反转',      'desc': '近5交易日涨跌幅'},
    # CN
    'sec_si_pct':    {'label': '融券占流通%(SI%)', 'desc': '融券余额 / 流通市值（市值+波动中性）'},
    'd_sec_4w':      {'label': '融券 4 周增速',    'desc': '近4周融券余额对数变动（中性）'},
    'fin_flow_4w':   {'label': '融资 4 周增速',    'desc': '近4周融资余额增速/杠杆拥挤（中性）'},
    'fin_turn_4w':   {'label': '融资 4 周换手热度','desc': '(融资买入+偿还)/融资余额（中性）'},
    'fin_ratio':     {'label': '融资占流通市值%',  'desc': '融资余额 / 流通市值（中性）'},
}

def norm_ppf(p):
    a = [-3.969683028665376e+01,  2.209460984245205e+02, -2.759285104469687e+02,
          1.383577518672690e+02, -3.066479806614716e+01,  2.506628277459239e+00]
    b = [-5.447609879822406e+01,  1.615858368580409e+02, -1.556989798598866e+02,
          6.680131188771972e+01, -1.328068155288572e+01]
    c = [-7.784894002430293e-03, -3.223964580411365e-01, -2.400758277161838e+00,
         -2.549732539343734e+00,  4.374664141464968e+00,  2.938163982698783e+00]
    d = [ 7.784695709041462e-03,  3.224671290700398e-01,  2.445134137142996e+00,
          3.754408661907416e+00]
    plow, phigh = 0.02425, 1.0 - 0.02425
    if p < plow:
        q = math.sqrt(-2.0 * math.log(p))
        return (((((c[0]*q+c[1])*q+c[2])*q+c[3])*q+c[4])*q+c[5]) / ((((d[0]*q+d[1])*q+d[2])*q+d[3])*q+1.0)
    elif p <= phigh:
        q = p - 0.5; r = q * q
        return (((((a[0]*r+a[1])*r+a[2])*r+a[3])*r+a[4])*r+a[5])*q / (((((b[0]*r+b[1])*r+b[2])*r+b[3])*r+b[4])*r+1.0)
    else:
        q = math.sqrt(-2.0 * math.log(1.0 - p))
        return -(((((c[0]*q+c[1])*q+c[2])*q+c[3])*q+c[4])*q+c[5]) / ((((d[0]*q+d[1])*q+d[2])*q+d[3])*q+1.0)

def rank_z(vals_dict):
    items = [(k, v) for k, v in vals_dict.items() if v is not None and math.isfinite(v)]
    n = len(items)
    if n < 15:
        return {}
    items.sort(key=lambda x: x[1])
    return {k: norm_ppf((i + 0.5) / n) for i, (k, _) in enumerate(items)}

def neutralize_multi(z_dict, ctrls):
    common = [c for c in z_dict if all(c in ct for ct in ctrls)]
    if len(common) < 25:
        return z_dict
    X = np.column_stack([np.ones(len(common))] + [[ct[c] for c in common] for ct in ctrls])
    y = np.array([z_dict[c] for c in common])
    beta, _, _, _ = np.linalg.lstsq(X, y, rcond=None)
    resid = y - X @ beta
    sd = float(resid.std())
    if sd > 1e-9:
        resid = (resid - float(resid.mean())) / sd
    return {c: float(resid[i]) for i, c in enumerate(common)}

def spearman(xs, ys):
    if len(xs) < 15:
        return None
    rx = np.argsort(np.argsort(xs)).astype(float)
    ry = np.argsort(np.argsort(ys)).astype(float)
    rx -= rx.mean(); ry -= ry.mean()
    den = math.sqrt(float((rx * rx).sum() * (ry * ry).sum()))
    return float((rx * ry).sum() / den) if den > 1e-12 else 0.0

def adj_prices(raw_px):
    out = list(raw_px)
    last_i = None
    for i in range(len(out) - 1, -1, -1):
        if out[i] is not None and out[i] > 0:
            if last_i is not None:
                ratio = out[last_i] / out[i]
                if (last_i - i) <= 3 and (ratio > 2.2 or ratio < 0.45):
                    for j in range(0, i + 1):
                        if out[j] is not None:
                            out[j] = out[j] * ratio
            last_i = i
    return out

def calc_weights(ic_hist, feats, max_w=0.32):
    raw = {}
    for f in feats:
        arr = ic_hist.get(f) or []
        m = len(arr)
        if m < 6:
            raw[f] = 0.0
            continue
        mu = float(np.mean(arr))
        sd = float(np.std(arr))
        ir = (mu / (sd + 0.025)) * (m / (m + 10.0))
        if abs(mu) < 0.004:
            ir *= 0.25
        raw[f] = ir
    tot = sum(abs(v) for v in raw.values())
    if tot < 1e-9:
        return {f: 0.0 for f in feats}
    w = {f: raw[f] / tot for f in feats}
    for _ in range(3):
        capped = {f: max(-max_w, min(max_w, v)) for f, v in w.items()}
        t2 = sum(abs(v) for v in capped.values())
        w = {f: (v / t2 if t2 > 1e-9 else 0.0) for f, v in capped.items()}
    return w

def run_walkforward(weekly_data, live_z, live_raw, feats, names, mkt,
                    cost_bps=20, borrow_ann=0.015, pct=0.10, keep_mult=1.5, ema_alpha=0.65,
                    prev_bt=None):
    nw = len(weekly_data)
    split = int(nw * 0.55)
    wdates = [x[0] for x in weekly_data]

    ic_all = {f: [] for f in feats}
    for k in range(nw):
        _, z_f, fwd_ret = weekly_data[k]
        for f in feats:
            common = [c for c in fwd_ret if c in z_f[f]]
            ic = spearman([z_f[f][c] for c in common], [fwd_ret[c] for c in common])
            if ic is not None:
                ic_all[f].append((k, ic))

    def weights_at(k_cut):
        hist = {f: [ic for (idx, ic) in ic_all[f] if idx < k_cut] for f in feats}
        return calc_weights(hist, feats)

    w_train = weights_at(split)
    w_final = weights_at(nw)

    def sim(start_k, end_k, expanding=False, label=''):
        prev_s = {}
        L_set, S_set = set(), set()
        rg_l, rn_l, ex_l, longs, shorts, mkts, turns = [], [], [], [], [], [], []
        cg, cn_c, ce = [1.0], [1.0], [1.0]
        q_rets = [[], [], [], [], []]
        for k in range(start_k, end_k):
            w = weights_at(k) if expanding else w_train
            _, z_f, fwd_ret = weekly_data[k]
            scores = {}
            for c in fwd_ret:
                s, wt = 0.0, 0.0
                for f, wf in w.items():
                    if wf == 0.0: continue
                    zv = z_f[f].get(c)
                    if zv is not None:
                        s += wf * zv; wt += abs(wf)
                if wt > 0.25:
                    rs = s / wt
                    scores[c] = ema_alpha * rs + (1.0 - ema_alpha) * prev_s[c] if c in prev_s else rs
            prev_s = dict(scores)
            ranked = sorted(scores.items(), key=lambda x: x[1], reverse=True)
            n = len(ranked)
            if n < 30: continue
            qsz = n // 5
            for qi in range(5):
                sl = ranked[(4 - qi) * qsz : (5 - qi) * qsz] if qi > 0 else ranked[4 * qsz:]
                if sl:
                    q_rets[qi].append(float(np.mean([fwd_ret[c] for c, _ in sl])))
            top_n = max(12, int(n * pct))
            keep_n = int(n * pct * keep_mult)
            rp = {c: i for i, (c, _) in enumerate(ranked)}
            nL = {c for c in L_set if c in rp and rp[c] < keep_n}
            for c, _ in ranked:
                if len(nL) >= top_n: break
                nL.add(c)
            nS = {c for c in S_set if c in rp and rp[c] >= n - keep_n}
            for c, _ in reversed(ranked):
                if len(nS) >= top_n: break
                nS.add(c)
            rL = float(np.mean([fwd_ret[c] for c in nL]))
            rS = float(np.mean([fwd_ret[c] for c in nS]))
            rM = float(np.mean([fwd_ret[c] for c in scores]))
            to = 0.5 * ((1.0 - len(nL & L_set) / len(nL)) + (1.0 - len(nS & S_set) / len(nS))) if L_set else 0.5
            L_set, S_set = nL, nS

            rg = 0.5 * (rL - rS)
            wk_cost = to * (cost_bps / 10000.0) * 2.0 + 0.5 * (borrow_ann / 52.0)
            rn = rg - wk_cost
            ex = rL - rM  # Long-only excess vs universe equal-weight
            rg_l.append(rg); rn_l.append(rn); ex_l.append(ex)
            longs.append(rL); shorts.append(rS); mkts.append(rM); turns.append(to)
            cg.append(round(cg[-1] * (1.0 + rg), 4))
            cn_c.append(round(cn_c[-1] * (1.0 + rn), 4))
            ce.append(round(ce[-1] * (1.0 + ex), 4))

        def calc_st(rs, cv):
            p = len(rs)
            if p < 2:
                return 0.0, 0.0, 0.0, 0.0, 0.0
            tot = (cv[-1] - 1.0) * 100.0
            ann = (cv[-1] ** (52.0 / p) - 1.0) * 100.0 if cv[-1] > 0 else -100.0
            mu, sd = float(np.mean(rs)), float(np.std(rs, ddof=1))
            sh = (mu / sd * math.sqrt(52.0)) if sd > 1e-9 else 0.0
            wr = sum(1 for r in rs if r > 0) / p * 100.0
            pk = 1.0; mdd = 0.0
            for v in cv:
                if v > pk: pk = v
                dd = (v / pk - 1.0) * 100.0
                if dd < mdd: mdd = dd
            return round(tot, 2), round(ann, 2), round(sh, 2), round(wr, 1), round(mdd, 2)

        tot_g, ann_g, sh_g, wr_g, mdd_g = calc_st(rg_l, cg)
        tot_n, ann_n, sh_n, wr_n, mdd_n = calc_st(rn_l, cn_c)
        tot_e, ann_e, sh_e, wr_e, mdd_e = calc_st(ex_l, ce)
        return {
            'label': label, 'periods': len(rg_l),
            'total_return': tot_g, 'ann_return': ann_g, 'win_rate': wr_g, 'sharpe': sh_g, 'max_dd': mdd_g,
            'total_net': tot_n, 'ann_net': ann_n, 'sharpe_net': sh_n, 'max_dd_net': mdd_n,
            'excess_ann': ann_e, 'excess_sharpe': sh_e, 'excess_mdd': mdd_e, 'excess_wr': wr_e,
            'avg_long': round(float(np.mean(longs)) * 100.0, 2) if longs else 0.0,
            'avg_short': round(float(np.mean(shorts)) * 100.0, 2) if shorts else 0.0,
            'avg_mkt': round(float(np.mean(mkts)) * 100.0, 2) if mkts else 0.0,
            'avg_turn': round(float(np.mean(turns)) * 100.0, 1) if turns else 0.0,
            'excess': round(float(np.mean(rg_l)) * 100.0, 2) if rg_l else 0.0,
            'quintiles': [round(float(np.mean(q)) * 100.0, 3) if q else 0.0 for q in q_rets],
            'curve': cg, 'curve_net': cn_c, 'curve_excess': ce,
        }

    train_res = sim(0, split, expanding=False, label='训练期')
    test_res = sim(split, nw, expanding=True, label='样本外')

    # IC summary
    ic_sum, tr_ic, te_ic, ic_ir = {}, {}, {}, {}
    for f in feats:
        arr_all = [x[1] for x in ic_all[f]]
        arr_tr = [x[1] for x in ic_all[f] if x[0] < split]
        arr_te = [x[1] for x in ic_all[f] if x[0] >= split]
        ic_sum[f] = round(float(np.mean(arr_all)), 4) if arr_all else 0.0
        tr_ic[f] = round(float(np.mean(arr_tr)), 4) if arr_tr else 0.0
        te_ic[f] = round(float(np.mean(arr_te)), 4) if arr_te else 0.0
        sd_a = float(np.std(arr_all)) if len(arr_all) > 2 else 0.0
        ic_ir[f] = round(float(np.mean(arr_all)) / sd_a * math.sqrt(52.0), 2) if sd_a > 1e-9 else 0.0

    # Preserve existing opt_meta / opt_detail on HK/US if present
    opt_meta = (prev_bt or {}).get('opt_meta') or {}
    opt_detail_map = {}
    for lst_k in ('top10', 'bot10'):
        for it in ((prev_bt or {}).get(lst_k) or []):
            if it.get('code') and it.get('opt_detail'):
                opt_detail_map[it['code']] = it['opt_detail']

    # Score live cross-section
    live_codes = set()
    for f in feats:
        live_codes.update(live_z[f].keys())
    scored = []
    scores_map = {}
    for c in live_codes:
        s, wt = 0.0, 0.0
        z_obj = {}
        f_obj = {}
        for f in feats:
            zv = live_z[f].get(c)
            z_obj[f] = round(zv, 3) if zv is not None else None
            rv = live_raw[f].get(c)
            f_obj[f] = round(rv, 4) if rv is not None else None
            wf = w_final.get(f, 0.0)
            if zv is not None and wf != 0.0:
                s += wf * zv; wt += abs(wf)
        if wt < 0.25:
            continue
        comp = s / wt
        # Blend opt signal at 15% if cached for this code
        od = opt_detail_map.get(c) or {}
        if od and opt_meta.get('weights'):
            os_s, os_w = 0.0, 0.0
            for ok, ov in od.items():
                ow = opt_meta['weights'].get(ok, 0.0)
                if ov is not None and ow != 0.0:
                    os_s += ow * ov; os_w += abs(ow)
            if os_w > 0:
                comp = 0.85 * comp + 0.15 * (os_s / os_w)
        rec = {'code': c, 'score': round(comp, 4), 'z': z_obj, 'f': f_obj, 'opt_detail': od}
        scored.append(rec)
        # Compact per-stock lookup for Page 2 个股评分透视: [score, [z_f1, z_f2, ...]]
        scores_map[c] = [round(comp, 3), [round(z_obj[f], 2) if z_obj[f] is not None else None for f in feats]]

    scored.sort(key=lambda x: x['score'], reverse=True)
    w_out = {f: round(w_final[f], 3) for f in feats}
    if mkt in ('hk', 'us') and opt_meta:
        w_out['opt'] = 0.15

    return {
        'mkt': mkt,
        'version': 'v2',
        'n_codes': len(scored),
        'n_weeks': nw,
        'split_idx': split,
        'wdates': wdates,
        'feats': feats,
        'feat_meta': {f: FEAT_META.get(f, {'label': f, 'desc': ''}) for f in feats},
        'ic': ic_sum, 'train_ic': tr_ic, 'test_ic': te_ic, 'ic_ir': ic_ir,
        'weights': w_out,
        'cost_cfg': {'cost_bps': cost_bps, 'borrow_ann': round(borrow_ann * 100, 2), 'pct': int(pct * 100)},
        'train': train_res,
        'test': test_res,
        'top10': scored[:10],
        'bot10': list(reversed(scored[-10:])),
        'scores_map': scores_map,
        'opt_meta': opt_meta,
    }

def build_hk_model(d):
    dates = d['chart_dates']; ch = d['chart']
    adj_ch = {c: (adj_prices([r[0] for r in arr]), arr) for c, arr in ch.items()}
    feats = ['si_pct', 'd_si_4w', 'sr_ma20', 'sr_shock', 'd2c', 'conn_chg20', 'mom_12w_s1', 'vol_20d']
    w_idx = list(range(60, len(dates) - 5, 5))

    def extract_at(t):
        raw_f = {f: {} for f in feats}
        for c, (pxs, arr) in adj_ch.items():
            if t >= len(arr): continue
            p0 = pxs[t]
            if not p0 or p0 <= 0: continue
            turns = [arr[j][2] for j in range(t - 19, t + 1) if arr[j][2] and arr[j][2] > 0]
            if len(turns) < 10: continue
            at20 = sum(turns) / len(turns)
            if at20 < 1e7: continue
            si0, si20 = arr[t][4], arr[t - 20][4]
            if si0 is not None:
                raw_f['si_pct'][c] = si0
                if si20 is not None: raw_f['d_si_4w'][c] = si0 - si20
                sh = (d.get('hk_shares') or {}).get(c) or d.get('shares', {}).get(c)
                if sh and si0 > 0: raw_f['d2c'][c] = (si0 / 100.0 * sh) / (at20 / p0)
            srs20 = [arr[j][1] for j in range(t - 19, t + 1) if arr[j][1] is not None]
            srs5 = [arr[j][1] for j in range(t - 4, t + 1) if arr[j][1] is not None]
            if len(srs20) >= 8:
                ma = sum(srs20) / len(srs20); raw_f['sr_ma20'][c] = ma
                if len(srs5) >= 3: raw_f['sr_shock'][c] = sum(srs5) / len(srs5) - ma
            c0, c20 = arr[t][3], arr[t - 20][3]
            if c0 is not None and c20 is not None: raw_f['conn_chg20'][c] = c0 - c20
            rets20 = [pxs[j] / pxs[j - 1] - 1.0 for j in range(t - 19, t + 1)
                      if pxs[j] and pxs[j - 1] and pxs[j - 1] > 0 and abs(pxs[j] / pxs[j - 1] - 1.0) < 0.35]
            if len(rets20) >= 10:
                v20 = float(np.std(rets20))
                if v20 > 0:
                    raw_f['vol_20d'][c] = v20
                    if pxs[t - 5] and pxs[t - 60] and pxs[t - 60] > 0:
                        raw_f['mom_12w_s1'][c] = (pxs[t - 5] / pxs[t - 60] - 1.0) / (v20 * math.sqrt(55.0))
        return raw_f

    wdata = []
    for k in range(len(w_idx)):
        t = w_idx[k]
        t_next = w_idx[k + 1] if k + 1 < len(w_idx) else len(dates) - 1
        if t_next <= t: continue
        raw_f = extract_at(t)
        fwd_ret = {}
        for c, (pxs, arr) in adj_ch.items():
            if t_next >= len(arr): continue
            p0, p1 = pxs[t], pxs[t_next]
            if p0 and p1 and p0 > 0 and p1 > 0 and any(c in raw_f[f] for f in feats):
                fwd_ret[c] = max(-0.35, min(0.50, p1 / p0 - 1.0))
        wdata.append((dates[t], {f: rank_z(raw_f[f]) for f in feats}, fwd_ret))

    live_raw = extract_at(len(dates) - 1)
    live_z = {f: rank_z(live_raw[f]) for f in feats}
    return run_walkforward(wdata, live_z, live_raw, feats, d.get('names', {}), 'hk',
                           cost_bps=25, borrow_ann=0.015, pct=0.10, keep_mult=1.5, ema_alpha=0.70,
                           prev_bt=d.get('bt'))

def build_us_model(d):
    dates = d['chart_dates']; ch = d['chart']
    adj_ch = {c: (adj_prices([r[0] for r in arr]), arr) for c, arr in ch.items()}
    feats = ['si_pct', 'sr_ma20', 'sr_std20', 'log_turn', 'high60_prox', 'down_vol', 'rev_1w']
    w_idx = list(range(60, len(dates) - 5, 5))

    def extract_at(t):
        raw_f = {f: {} for f in feats}
        for c, (pxs, arr) in adj_ch.items():
            if t >= len(arr): continue
            p0 = pxs[t]
            if not p0 or p0 <= 0: continue
            turns = [arr[j][2] * (pxs[j] or p0) for j in range(t - 19, t + 1) if arr[j][2] and arr[j][2] > 0]
            if len(turns) < 10: continue
            at20 = sum(turns) / len(turns)
            if at20 < 1e7: continue
            raw_f['log_turn'][c] = math.log(at20)
            if arr[t][4] is not None: raw_f['si_pct'][c] = arr[t][4]
            srs20 = [arr[j][1] for j in range(t - 19, t + 1) if arr[j][1] is not None]
            if len(srs20) >= 10:
                raw_f['sr_ma20'][c] = sum(srs20) / len(srs20)
                raw_f['sr_std20'][c] = float(np.std(srs20))
            pxs60 = [pxs[j] for j in range(t - 59, t + 1) if pxs[j] and pxs[j] > 0]
            if len(pxs60) >= 30: raw_f['high60_prox'][c] = p0 / max(pxs60)
            rets20 = [pxs[j] / pxs[j - 1] - 1.0 for j in range(t - 19, t + 1)
                      if pxs[j] and pxs[j - 1] and pxs[j - 1] > 0 and abs(pxs[j] / pxs[j - 1] - 1.0) < 0.35]
            if len(rets20) >= 10:
                neg = [r for r in rets20 if r < 0]
                raw_f['down_vol'][c] = math.sqrt(sum(r * r for r in neg) / len(rets20))
            if pxs[t - 5] and pxs[t - 5] > 0:
                raw_f['rev_1w'][c] = p0 / pxs[t - 5] - 1.0
        return raw_f

    wdata = []
    for k in range(len(w_idx)):
        t = w_idx[k]
        t_next = w_idx[k + 1] if k + 1 < len(w_idx) else len(dates) - 1
        if t_next <= t: continue
        raw_f = extract_at(t)
        fwd_ret = {}
        for c, (pxs, arr) in adj_ch.items():
            if t_next >= len(arr): continue
            p0, p1 = pxs[t], pxs[t_next]
            if p0 and p1 and p0 > 0 and p1 > 0 and any(c in raw_f[f] for f in feats):
                fwd_ret[c] = max(-0.35, min(0.50, p1 / p0 - 1.0))
        wdata.append((dates[t], {f: rank_z(raw_f[f]) for f in feats}, fwd_ret))

    live_raw = extract_at(len(dates) - 1)
    live_z = {f: rank_z(live_raw[f]) for f in feats}
    return run_walkforward(wdata, live_z, live_raw, feats, d.get('names', {}), 'us',
                           cost_bps=10, borrow_ann=0.010, pct=0.10, keep_mult=1.5, ema_alpha=0.70,
                           prev_bt=d.get('bt'))

def build_cn_model(panel):
    dates = panel['dates']; weeks = panel['weeks']; names = panel.get('names', {})
    feats = ['sec_si_pct', 'd_sec_4w', 'fin_flow_4w', 'fin_turn_4w', 'fin_ratio', 'rev_1w']

    def extract_at(k):
        w0 = weeks[dates[k]]
        w_1 = weeks[dates[k - 1]]
        w_4 = weeks[dates[k - 4]]
        raw_f = {f: {} for f in feats}; raw_mc = {}; raw_vol = {}
        for c, v0 in w0.items():
            p0 = v0[0]
            if not p0 or p0 <= 0: continue
            rzye, rqye, zb = v0[1], v0[2], v0[4]
            if rzye > 0 and zb and zb > 0.05:
                fmcap = rzye / (zb / 100.0)
                raw_mc[c] = math.log(fmcap)
                raw_f['sec_si_pct'][c] = (rqye / 1e4) / fmcap * 100.0
                raw_f['fin_ratio'][c] = zb
            ft = []
            for j in range(max(0, k - 3), k + 1):
                wj = weeks[dates[j]]
                if c in wj and wj[c][1] > 0:
                    ft.append((wj[c][5] + wj[c][6]) / (wj[c][1] * 1e4))
            if len(ft) >= 2:
                raw_f['fin_turn_4w'][c] = sum(ft) / len(ft)
            if c in w_1 and w_1[c][0] > 0:
                r1 = p0 / w_1[c][0] - 1.0
                if -0.32 < r1 < 0.45:
                    raw_f['rev_1w'][c] = r1
            if c in w_4 and w_4[c][1] > 0:
                raw_f['fin_flow_4w'][c] = rzye / w_4[c][1] - 1.0
                raw_f['d_sec_4w'][c] = math.log((rqye + 10.0) / (w_4[c][2] + 10.0))
            wrets = []
            for j in range(max(1, k - 7), k + 1):
                wj, wjm = weeks[dates[j]], weeks[dates[j - 1]]
                if c in wj and c in wjm and wjm[c][0] > 0:
                    rj = wj[c][0] / wjm[c][0] - 1.0
                    if -0.32 < rj < 0.45:
                        wrets.append(rj)
            if len(wrets) >= 5:
                raw_vol[c] = float(np.std(wrets))
        z_mc, z_vol = rank_z(raw_mc), rank_z(raw_vol)
        z_f = {f: neutralize_multi(rank_z(raw_f[f]), [z_mc, z_vol]) for f in feats}
        return raw_f, z_f

    wdata = []
    for k in range(12, len(dates) - 1):
        raw_f, z_f = extract_at(k)
        w0, w1 = weeks[dates[k]], weeks[dates[k + 1]]
        fwd_ret = {}
        for c, v0 in w0.items():
            if c not in w1: continue
            p0, p1 = v0[0], w1[c][0]
            if p0 > 0 and p1 > 0:
                r = p1 / p0 - 1.0
                if -0.32 < r < 0.45:
                    fwd_ret[c] = r
        wdata.append((dates[k], z_f, fwd_ret))

    live_raw, live_z = extract_at(len(dates) - 1)
    bt = run_walkforward(wdata, live_z, live_raw, feats, names, 'cn',
                         cost_bps=15, borrow_ann=0.025, pct=0.15, keep_mult=1.5, ema_alpha=0.60)
    # Attach names for scored stocks so frontend CN Page 2 has instant name lookup
    bt['names'] = {c: names.get(c, c) for c in bt['scores_map']}
    return bt

def run_all():
    for m, fn in (('hk', build_hk_model), ('us', build_us_model)):
        p = os.path.join(DATA, f'{m}.json')
        d = json.load(open(p, encoding='utf-8'))
        bt = fn(d)
        d['bt'] = bt
        json.dump(d, open(p, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
        # Refresh summary JSON
        slim = {k: v for k, v in d.items() if k not in ('chart', 'chart_dates', 'si_last', 'si_prev')}
        slim['has_chart'] = True
        json.dump(slim, open(os.path.join(DATA, f'{m}_summary.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
        te = bt['test']
        print(f'{m.upper()} v2 model: n={bt["n_codes"]}, weeks={bt["n_weeks"]}, OOS Gross={te["ann_return"]:+.1f}% (Sh {te["sharpe"]}), Net={te["ann_net"]:+.1f}% (Sh {te["sharpe_net"]}), MDD={te["max_dd"]}%, Turn={te["avg_turn"]}%, Q1-Q5={te["quintiles"]}')

    cp_path = os.path.join(DATA, 'cn_panel.json')
    cn_path = os.path.join(DATA, 'cn_margin.json')
    if os.path.exists(cp_path) and os.path.exists(cn_path):
        panel = json.load(open(cp_path, encoding='utf-8'))
        cn = json.load(open(cn_path, encoding='utf-8'))
        bt_cn = build_cn_model(panel)
        cn['bt'] = bt_cn
        json.dump(cn, open(cn_path, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
        te = bt_cn['test']
        print(f'CN v2 model: n={bt_cn["n_codes"]}, weeks={bt_cn["n_weeks"]}, OOS LS Gross={te["ann_return"]:+.1f}% (Sh {te["sharpe"]}, WR {te["win_rate"]}%), Long-Excess={te["excess_ann"]:+.1f}% (Sh {te["excess_sharpe"]}, MDD {te["excess_mdd"]}%), Turn={te["avg_turn"]}%, Q1-Q5={te["quintiles"]}')

if __name__ == '__main__':
    run_all()
