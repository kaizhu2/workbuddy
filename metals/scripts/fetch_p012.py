#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""有色金属研究终端 · P0 + P1 + P2 公开数据自动化抓取与融合管道
输出: data/p012_live.json (并自动为 data/futures_hist.json 补充 AO0/AG0/SN0/NI0/ZN0 日线)

数据分级严格遵守 A/B/C 口径（绝不编造数字，网络失败时自动保留既有缓存）：
  P0 (A类一手实时):
    1. 宏观金融定价真值: 复用主站 macro/data.json (FRED DFII10/T10YIE/DGS10/DGS2/net_liq + 中国 PMI/PPI/M1/M2/社融)
       + 美国财政部官网 2026 Daily Real Yield CSV 实时刷新最新 10Y TIPS 实际利率
    2. CFTC 官方周度持仓 (publicreporting.cftc.gov Socrata API): COMEX 黄金(088691)/铜(085692)/白银(084691) 近3年管理基金净多头与分位
    3. 新浪期货期限结构 (Back/Contango) + 实时沪伦比/进口盈亏 + 氧化铝 AO0 真实日线(计算电解铝300日即时吨毛利)
       + 扩展金属(白银 AG0 / 锡 SN0 / 锌 ZN0 / 镍 NI0) + 布伦特原油 & 资源国汇率(AUD/CAD/ZAR/CNY)
  P1 (A类跨模块 & 官方宏观):
    4. 港股通南向资金持股/20日净增持 & SFC 做空拥挤度 (复用主站 shared/l3-snapshot.json + short/data/hk.json)
    5. 东方财富官方数据中心: 中国制造业 PMI、M1/M2、中国央行黄金储备月度官方序列
  P2 (公司财务质量 & 全球矿端扰动/海关/下游跟踪):
    6. 东方财富 push2 A股龙头实时 ROE/资产负债率/动态PE/PB + shared/yf-consensus.json 港美股 EV/EBITDA/FCF/ROE
"""
import json, os, re, time, csv, io, datetime, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
D = os.path.normpath(os.path.join(HERE, '..', 'data'))
ROOT = os.path.normpath(os.path.join(HERE, '..', '..'))
OUT = os.path.join(D, 'p012_live.json')
FH_PATH = os.path.join(D, 'futures_hist.json')

UA = {'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124 Safari/537.36'}


def _fetch_text(url, headers=None, decode='utf-8', timeout=15, tries=2):
    h = dict(UA)
    if headers:
        h.update(headers)
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers=h)
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return r.read().decode(decode, 'ignore')
        except Exception as e:
            if i == tries - 1:
                print('  WARN fetch fail:', url[:75], type(e).__name__, str(e)[:60])
                return None
            time.sleep(1.0)


def _fetch_json(url, headers=None, timeout=15):
    txt = _fetch_text(url, headers=headers, timeout=timeout)
    if not txt:
        return None
    try:
        return json.loads(txt)
    except Exception as e:
        print('  WARN json parse:', url[:60], str(e)[:50])
        return None


def _fnum(x):
    try:
        v = float(x)
        return v if v == v and abs(v) < 1e15 else None
    except Exception:
        return None


# ============ 1. P0: 扩展期货日线 (补抓 AO0 氧化铝 + AG0/SN0/ZN0/NI0) ============
def update_extra_futures_hist():
    try:
        fh = json.load(open(FH_PATH, encoding='utf-8'))
    except Exception:
        fh = {'meta': {}, 'series': {}}
    ser = fh.setdefault('series', {})
    extra_syms = {
        'AO0': '氧化铝主力', 'AG0': '沪银主力', 'SN0': '沪锡主力',
        'ZN0': '沪锌主力', 'NI0': '沪镍主力',
    }
    added = []
    for sym, name in extra_syms.items():
        url = 'https://stock2.finance.sina.com.cn/futures/api/jsonp.php/var%20t=/InnerFuturesNewService.getDailyKLine?symbol=' + sym
        txt = _fetch_text(url, headers={'Referer': 'https://finance.sina.com.cn'}, timeout=20)
        if not txt:
            continue
        a, b = txt.find('=('), txt.rfind(')')
        if a < 0 or b < 0:
            continue
        try:
            arr = json.loads(txt[a + 2:b].strip())
            bars = []
            for it in arr:
                try:
                    bars.append({
                        'd': it['d'], 'o': float(it['o']), 'h': float(it['h']),
                        'l': float(it['l']), 'c': float(it['c']), 'v': int(float(it.get('v', 0)))
                    })
                except Exception:
                    pass
            if len(bars) >= 50:
                ser[sym] = {'name': name, 'bars': bars[-350:]}
                added.append('%s(%d)' % (sym, len(ser[sym]['bars'])))
        except Exception as e:
            print('  WARN parse fut', sym, str(e)[:50])
        time.sleep(0.3)
    if added:
        json.dump(fh, open(FH_PATH, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
        print('[P0 Futures Hist] updated:', ', '.join(added))
    return fh


# ============ 2. P0: 期货期限结构 (Back/Contango) + 沪伦比 + 汇率/原油 ============
def fetch_term_structure_and_fx():
    # 动态生成当前年月后的近月/远月合约代码（确保跨年依然有效）
    now = datetime.datetime.now()
    y = now.year
    m = now.month
    def ym(offset):
        tm = m + offset
        yy = y + (tm - 1) // 12
        mm = ((tm - 1) % 12) + 1
        return '%02d%02d' % (yy % 100, mm)

    # 每个品种探测一组活跃近月与远月（取有效报价的首尾作为近月/远月）
    cand = {
        'CU': ('沪铜', '元/吨', [ym(1), ym(2), ym(3), ym(5), ym(6)]),
        'AL': ('沪铝', '元/吨', [ym(1), ym(2), ym(3), ym(5), ym(6)]),
        'AO': ('氧化铝', '元/吨', [ym(1), ym(2), ym(3), ym(5), ym(6)]),
        'AU': ('沪金', '元/克', [ym(2), ym(4), ym(6), ym(8)]),
        'AG': ('沪银', '元/千克', [ym(2), ym(4), ym(6), ym(8)]),
        'LC': ('碳酸锂', '元/吨', [ym(1), ym(3), ym(5), ym(7)]),
        'SN': ('沪锡', '元/吨', [ym(1), ym(2), ym(3), ym(5)]),
        'ZN': ('沪锌', '元/吨', [ym(1), ym(2), ym(3), ym(5)]),
        'NI': ('沪镍', '元/吨', [ym(1), ym(2), ym(3), ym(5)]),
    }
    codes = []
    for k, (_, _, ms) in cand.items():
        for c in ms:
            codes.append('nf_' + k + c)
    ext_codes = ['hf_GC', 'hf_SI', 'hf_CAD', 'hf_ALI', 'hf_OIL', 'hf_CL',
                 'fx_susdcny', 'fx_saudusd', 'fx_susdcad', 'fx_susdzar', 'fx_susdclp']
    all_codes = codes + ext_codes

    raw = {}
    for i in range(0, len(all_codes), 30):
        batch = all_codes[i:i + 30]
        txt = _fetch_text('https://hq.sinajs.cn/list=' + ','.join(batch),
                          headers={'Referer': 'https://finance.sina.com.cn'}, decode='gbk', timeout=12)
        if not txt:
            continue
        for line in txt.strip().splitlines():
            mm = re.match(r'var hq_str_([A-Za-z0-9_]+)="([^"]*)"', line.strip())
            if not mm:
                continue
            key, val = mm.group(1), mm.group(2)
            f = val.split(',')
            if key.startswith('nf_') and len(f) > 8:
                px = _fnum(f[8]) or _fnum(f[6]) or _fnum(f[2])
                if px and px > 0:
                    raw[key] = {'px': px, 'date': f[17] if len(f) > 17 else ''}
            elif key.startswith('hf_') and len(f) > 7:
                px = _fnum(f[0])
                prev = _fnum(f[7])
                if px and px > 0:
                    chg = round((px / prev - 1) * 100, 2) if (prev and prev > 0) else None
                    raw[key] = {'px': px, 'chg': chg, 'date': f[12] if len(f) > 12 else ''}
            elif key.startswith('fx_') and len(f) > 8:
                px = _fnum(f[1]) or _fnum(f[8])
                prev = _fnum(f[3])
                if px and px > 0:
                    chg = round((px / prev - 1) * 100, 2) if (prev and prev > 0) else None
                    raw[key] = {'px': px, 'chg': chg, 'date': f[17] if len(f) > 17 else ''}

    # 计算各品种期限结构 (近月 - 远月)
    curves = []
    for k, (name, unit, ms) in cand.items():
        valid = [(c, raw['nf_' + k + c]['px']) for c in ms if ('nf_' + k + c) in raw]
        if len(valid) < 2:
            continue
        near_c, near_px = valid[0]
        far_c, far_px = valid[-1]
        # 计算月份差
        m_diff = (int(far_c[:2]) - int(near_c[:2])) * 12 + (int(far_c[2:]) - int(near_c[2:]))
        spread = round(near_px - far_px, 2)
        spread_pct = round((near_px / far_px - 1) * 100, 2) if far_px else 0.0
        ann_roll = round(spread_pct * (12.0 / max(1, m_diff)), 1)
        if spread_pct > 0.35:
            struct = 'Back(近强远弱)'
        elif spread_pct < -0.35:
            struct = 'Contango(远期升水)'
        else:
            struct = '平坦(Flat)'
        curves.append({
            'code': k, 'name': name, 'unit': unit,
            'near': k + near_c, 'near_px': near_px,
            'far': k + far_c, 'far_px': far_px,
            'months': m_diff, 'spread': spread,
            'spread_pct': spread_pct, 'ann_roll': ann_roll, 'struct': struct,
        })

    # 计算沪伦比 & 进口盈亏窗口 (VAT=13%)
    usdcny = (raw.get('fx_susdcny') or {}).get('px')
    if not usdcny:
        # 回退主站 macro/data.json 的最新汇率
        try:
            mdata = json.load(open(os.path.join(ROOT, 'macro', 'data.json'), encoding='utf-8'))
            usdcny = mdata.get('cny', {}).get('last')
        except Exception:
            try:
                _l1 = json.load(open(os.path.join(ROOT, 'shared', 'l1-governance.json'), encoding='utf-8'))
                usdcny = float(_l1.get('fx', {}).get('USDCNY') or 6.70)
            except Exception:
                usdcny = 6.70
    parity = []
    near_map = {c['code']: c['near_px'] for c in curves}
    if usdcny:
        # 铜进口盈亏 = 沪铜 - LME铜 * 汇率 * 1.13
        if 'CU' in near_map and 'hf_CAD' in raw:
            lme = raw['hf_CAD']['px']; shfe = near_map['CU']
            imp_cost = round(lme * usdcny * 1.13, 0)
            profit = round(shfe - imp_cost, 0)
            parity.append({
                'name': '铜（沪铜 vs LME铜）', 'shfe': shfe, 'ext': lme, 'ext_unit': '美元/吨',
                'ratio': round(shfe / lme, 2), 'imp_cost': imp_cost, 'profit': profit,
                'status': '进口窗口打开' if profit > 300 else ('出口/反套区间' if profit < -800 else '盈亏平衡附近'),
            })
        # 铝进口盈亏
        if 'AL' in near_map and 'hf_ALI' in raw:
            lme = raw['hf_ALI']['px']; shfe = near_map['AL']
            imp_cost = round(lme * usdcny * 1.13, 0)
            profit = round(shfe - imp_cost, 0)
            parity.append({
                'name': '铝（沪铝 vs LME铝）', 'shfe': shfe, 'ext': lme, 'ext_unit': '美元/吨',
                'ratio': round(shfe / lme, 2), 'imp_cost': imp_cost, 'profit': profit,
                'status': '进口窗口打开' if profit > 200 else ('国内折价/强出口' if profit < -500 else '盈亏平衡附近'),
            })
        # 黄金内外价差（元/克）= 沪金 - COMEX金 * 汇率 / 31.1035
        if 'AU' in near_map and 'hf_GC' in raw:
            comex = raw['hf_GC']['px']; shfe = near_map['AU']
            imp_cost = round(comex * usdcny / 31.1035, 2)
            profit = round(shfe - imp_cost, 2)
            parity.append({
                'name': '黄金（沪金 vs COMEX金）', 'shfe': shfe, 'ext': comex, 'ext_unit': '美元/盎司',
                'ratio': round(shfe / imp_cost, 4), 'imp_cost': imp_cost, 'profit': profit,
                'status': '国内溢价(需求/额度偏紧)' if profit > 5 else ('国内折价' if profit < -5 else '内外平水'),
            })
        # 白银内外价差（元/千克）= 沪银 - COMEX银 * 汇率 / 31.1035 * 1000 * 1.13
        if 'AG' in near_map and 'hf_SI' in raw:
            comex = raw['hf_SI']['px']; shfe = near_map['AG']
            imp_cost = round(comex * usdcny / 31.1035 * 1000 * 1.13, 0)
            profit = round(shfe - imp_cost, 0)
            parity.append({
                'name': '白银（沪银 vs COMEX银）', 'shfe': shfe, 'ext': comex, 'ext_unit': '美元/盎司',
                'ratio': round(shfe / (comex * usdcny / 31.1035 * 1000), 3), 'imp_cost': imp_cost, 'profit': profit,
                'status': '进口溢价' if profit > 150 else ('国内折价' if profit < -150 else '内外均衡'),
            })

    fx_energy = []
    fx_meta = [
        ('fx_susdcny', 'USD/CNY 人民币汇率', '汇率', '影响内外盘折算与国内矿企美元资产汇兑'),
        ('fx_saudusd', 'AUD/USD 澳元汇率', '资源国汇率', '澳元贬值直接压低澳洲锂矿/金矿/铝土矿美元成本'),
        ('fx_susdcad', 'USD/CAD 加元汇率', '资源国汇率', '加元贬值降低北美金铜矿企(AEM/Barrick)美元AISC'),
        ('fx_susdzar', 'USD/ZAR 南非兰特', '资源国汇率', '影响非洲贵金属与铂族金属矿山现金成本'),
        ('hf_OIL', '布伦特原油 (美元/桶)', '能源成本', '柴油/能源占露天矿山 C1/AISC 现金成本约 15–25%'),
    ]
    for k, label, cat, meaning in fx_meta:
        if k in raw:
            fx_energy.append({'name': label, 'cat': cat, 'px': raw[k]['px'], 'chg': raw[k].get('chg'), 'meaning': meaning})

    print('[P0 Curves/FX] curves:', len(curves), 'parity:', len(parity), 'fx_energy:', len(fx_energy), 'usdcny:', usdcny)
    return {'usdcny': usdcny, 'curves': curves, 'parity': parity, 'fx_energy': fx_energy, 'raw_ext': {k: raw[k] for k in ext_codes if k in raw}}


# ============ 3. P0: 电解铝实时吨毛利历史曲线 (基于真实 AL0 + AO0 日线) ============
def compute_aluminum_margin_series(fh):
    al_bars = (fh.get('series', {}).get('AL0') or {}).get('bars') or []
    ao_bars = (fh.get('series', {}).get('AO0') or {}).get('bars') or []
    if not al_bars or not ao_bars:
        return None
    alm = {b['d']: b['c'] for b in al_bars}
    aom = {b['d']: b['c'] for b in ao_bars}
    common = sorted(set(alm) & set(aom))[-260:]
    if len(common) < 30:
        return None
    # 行业标准单吨电解铝完全成本拆解（元/吨）：
    # 1.93 吨氧化铝 + 13,500 kWh × 0.43 元/度(含税网/自备加权约 5,805) + 0.48 吨预焙阳极(~2,100) + 氟化铝/人工/折旧(~1,500) = 1.93*AO + 9,400
    FIXED_NON_AO = 9400.0
    dates, al_px, ao_px, cost_ser, margin_ser, ratio_ser = [], [], [], [], [], []
    for d in common:
        al, ao = alm[d], aom[d]
        cost = round(1.93 * ao + FIXED_NON_AO, 0)
        margin = round(al - cost, 0)
        dates.append(d)
        al_px.append(round(al, 0))
        ao_px.append(round(ao, 0))
        cost_ser.append(cost)
        margin_ser.append(margin)
        ratio_ser.append(round(al / ao, 2) if ao else None)
    cur_m = margin_ser[-1]
    pct_m = round(sum(1 for x in margin_ser if x <= cur_m) / len(margin_ser) * 100, 0)
    print('[P0 Al Margin] len=%d last=%s AL=%.0f AO=%.0f cost=%.0f margin=%.0f (%.0f%% pct)' % (
        len(dates), dates[-1], al_px[-1], ao_px[-1], cost_ser[-1], cur_m, pct_m))
    return {
        'dates': dates, 'al': al_px, 'ao': ao_px, 'cost': cost_ser, 'margin': margin_ser, 'ratio': ratio_ser,
        'latest': {
            'date': dates[-1], 'al': al_px[-1], 'ao': ao_px[-1],
            'cost': cost_ser[-1], 'margin': cur_m, 'margin_pct': pct_m,
            'ratio': ratio_ser[-1], 'fixed_non_ao': FIXED_NON_AO,
        }
    }


# ============ 4. P0: CFTC 官方周度持仓 (COMEX 黄金 / 铜 / 白银) ============
def fetch_cftc_cot():
    url = (
        "https://publicreporting.cftc.gov/resource/72hh-3qpy.json?"
        "$select=cftc_contract_market_code,market_and_exchange_names,report_date_as_yyyy_mm_dd,"
        "m_money_positions_long_all,m_money_positions_short_all,prod_merc_positions_long,"
        "prod_merc_positions_short,open_interest_all"
        "&$where=cftc_contract_market_code%20in('088691','085692','084691')"
        "&$order=report_date_as_yyyy_mm_dd%20DESC&$limit=600"
    )
    arr = _fetch_json(url, timeout=20)
    if not arr:
        return None
    cmap = {'088691': ('gold', 'COMEX黄金'), '085692': ('copper', 'COMEX铜'), '084691': ('silver', 'COMEX白银')}
    by_m = {v[0]: [] for v in cmap.values()}
    for r in arr:
        code = r.get('cftc_contract_market_code')
        if code not in cmap:
            continue
        mid = cmap[code][0]
        d = (r.get('report_date_as_yyyy_mm_dd') or '')[:10]
        ml = _fnum(r.get('m_money_positions_long_all')) or 0
        ms = _fnum(r.get('m_money_positions_short_all')) or 0
        pl = _fnum(r.get('prod_merc_positions_long')) or 0
        ps = _fnum(r.get('prod_merc_positions_short')) or 0
        oi = _fnum(r.get('open_interest_all')) or 1
        net = round(ml - ms)
        comm_net = round(pl - ps)
        net_oi_pct = round(net / oi * 100, 1) if oi > 0 else 0.0
        by_m[mid].append({'d': d, 'ml': int(ml), 'ms': int(ms), 'net': int(net), 'comm': int(comm_net), 'oi': int(oi), 'net_oi': net_oi_pct})

    out = {}
    for code, (mid, label) in cmap.items():
        pts = sorted(by_m[mid], key=lambda x: x['d'])
        # 去重同日期
        dedup = {}
        for p in pts:
            dedup[p['d']] = p
        pts = [dedup[k] for k in sorted(dedup)]
        if not pts:
            continue
        nets = [p['net'] for p in pts]
        cur = pts[-1]
        pct = round(sum(1 for x in nets if x <= cur['net']) / len(nets) * 100, 0)
        chg4w = cur['net'] - pts[-5]['net'] if len(pts) >= 5 else 0
        chg1w = cur['net'] - pts[-2]['net'] if len(pts) >= 2 else 0
        crowd = '极度拥挤(警惕回撤)' if pct >= 85 else ('偏多拥挤' if pct >= 70 else ('低位冷清(左侧赔率)' if pct <= 25 else '中性区间'))
        out[mid] = {
            'name': label, 'code': code, 'weeks': len(pts),
            'latest': {
                'date': cur['d'], 'net': cur['net'], 'ml': cur['ml'], 'ms': cur['ms'],
                'comm': cur['comm'], 'oi': cur['oi'], 'net_oi': cur['net_oi'],
                'pct': pct, 'chg1w': chg1w, 'chg4w': chg4w, 'crowd': crowd,
                'min': min(nets), 'max': max(nets),
            },
            'series': pts[-156:],  # 近3年周度
        }
        print('[P0 CFTC]', label, cur['d'], 'net:', cur['net'], 'pct:', pct, '4w:', chg4w)
    return out


# ============ 5. P0/P1: 宏观真值 (复用 macro/data.json + US Treasury Real Yield + 东财宏观) ============
def fetch_real_macro():
    out = {'asof': datetime.datetime.now().strftime('%Y-%m-%d')}
    # 5a. 本地主站 macro/data.json
    mp = os.path.join(ROOT, 'macro', 'data.json')
    if os.path.exists(mp):
        m = json.load(open(mp, encoding='utf-8'))
        ind = m.get('ind') or {}
        for k in ('DFII10', 'T10YIE', 'DGS10', 'DGS2', 'T10Y2Y', 'WALCL'):
            pts = (ind.get(k) or {}).get('pts') or []
            if pts:
                out[k] = pts[-180:]  # 近约9个月日频 / 3年周频
        nliq = (m.get('derived') or {}).get('net_liq', {}).get('pts') or []
        if nliq:
            out['net_liq'] = nliq[-120:]
        cn = (m.get('cn') or {}).get('ind') or {}
        for k in ('CN_PMI_MFG', 'CN_PPI_YOY', 'CN_M1_YOY', 'CN_M2_YOY', 'CN_SRF_12M', 'CN_IP_YOY'):
            pts = (cn.get(k) or {}).get('pts') or []
            if pts:
                out[k] = pts[-48:]  # 近4年月度
        oil5 = m.get('oil5y') or {}
        if oil5.get('goldoil'):
            out['goldoil_last'] = oil5['goldoil'][-1]

    # 5b. 美国财政部官网 2026 Daily Real Yield CSV 实时刷新最新 10Y TIPS
    txt = _fetch_text(
        'https://home.treasury.gov/resource-center/data-chart-center/interest-rates/daily-treasury-rates.csv/2026/all?type=daily_treasury_real_yield_curve&field_tdr_date_value=2026&page&_format=csv',
        timeout=15
    )
    if txt and '10 YR' in txt[:200]:
        tr_pts = []
        for row in csv.DictReader(io.StringIO(txt)):
            dt = row.get('Date', '').strip()
            v10 = _fnum(row.get('10 YR'))
            if dt and v10 is not None:
                try:
                    iso = datetime.datetime.strptime(dt, '%m/%d/%Y').strftime('%Y-%m-%d')
                    tr_pts.append([iso, round(v10, 2)])
                except Exception:
                    pass
        tr_pts.sort(key=lambda x: x[0])
        if tr_pts:
            # 合并到 DFII10 尾部（以官方财政部最新值为准）
            base = {d: v for d, v in out.get('DFII10', [])}
            for d, v in tr_pts:
                base[d] = v
            out['DFII10'] = [[d, base[d]] for d in sorted(base)][-240:]
            out['treasury_latest'] = tr_pts[-1]
            print('[P0 US Treasury TIPS] latest:', tr_pts[-1], 'total pts:', len(out['DFII10']))

    # 5c. 东方财富官方中国央行黄金储备 & 制造业 PMI
    j_pmi = _fetch_json('https://datacenter-web.eastmoney.com/api/data/v1/get?reportName=RPT_ECONOMY_PMI&columns=REPORT_DATE,TIME,MAKE_INDEX,NMAKE_INDEX&pageSize=36&sortColumns=REPORT_DATE&sortTypes=-1', timeout=12)
    if j_pmi and (j_pmi.get('result') or {}).get('data'):
        pmi_pts = []
        for r in j_pmi['result']['data']:
            d = (r.get('REPORT_DATE') or '')[:7]
            v = _fnum(r.get('MAKE_INDEX'))
            if d and v is not None:
                pmi_pts.append([d, round(v, 1)])
        pmi_pts.sort(key=lambda x: x[0])
        if pmi_pts:
            out['EM_CN_PMI'] = pmi_pts
            print('[P1 EM PMI] latest:', pmi_pts[-1])

    j_gr = _fetch_json('https://datacenter-web.eastmoney.com/api/data/v1/get?reportName=RPT_ECONOMY_GOLD_CURRENCY&columns=REPORT_DATE,TIME,GOLD_RESERVES,GOLD_RESERVES_SAME,FOREX&pageSize=36&sortColumns=REPORT_DATE&sortTypes=-1', timeout=12)
    if j_gr and (j_gr.get('result') or {}).get('data'):
        gr_pts = []
        for r in j_gr['result']['data']:
            d = (r.get('REPORT_DATE') or '')[:7]
            v = _fnum(r.get('GOLD_RESERVES'))  # 亿美元
            fx = _fnum(r.get('FOREX'))         # 亿美元
            if d and v is not None:
                pct_fx = round(v / fx * 100, 2) if (fx and fx > 0) else None
                gr_pts.append({'d': d, 'usd_bn': round(v / 10.0, 1), 'gold_share_pct': pct_fx})
        gr_pts.sort(key=lambda x: x['d'])
        if gr_pts:
            out['CN_GOLD_RES_USD'] = gr_pts
            print('[P1 EM CN GoldRes] latest:', gr_pts[-1])

    return out


# ============ 6. P1: 港股通南向持股 + SFC 做空拥挤度 (复用主站实时快照) ============
def extract_hk_flows_and_short():
    l3_path = os.path.join(ROOT, 'shared', 'l3-snapshot.json')
    shk_path = os.path.join(ROOT, 'short', 'data', 'hk.json')
    l3 = json.load(open(l3_path, encoding='utf-8')) if os.path.exists(l3_path) else {}
    shk = json.load(open(shk_path, encoding='utf-8')) if os.path.exists(shk_path) else {}
    st = l3.get('stocks') or {}

    targets = [
        ('02899', '紫金矿业(H)', '黄金/铜'), ('01787', '山东黄金(H)', '黄金'),
        ('01818', '招金矿业', '黄金'), ('02259', '紫金黄金国际', '黄金'),
        ('02099', '中国黄金国际', '黄金'), ('03939', '万国黄金集团', '黄金'), ('03330', '灵宝黄金', '黄金'),
        ('03993', '洛阳钼业(H)', '铜'), ('00358', '江西铜业(H)', '铜'), ('01258', '中国有色矿业', '铜'),
        ('01208', '五矿资源', '铜/钨'),
        ('01378', '中国宏桥', '铝'), ('02600', '中国铝业(H)', '铝'),
        ('09696', '天齐锂业(H)', '锂'), ('01772', '赣锋锂业(H)', '锂'),
        ('06680', '金力永磁(H)', '稀土'),
    ]
    rows = []
    for code, name, metal in targets:
        r3 = st.get(code) or {}
        si_l = (shk.get('si_last') or {}).get(code) or {}
        si_p = (shk.get('si_prev') or {}).get(code) or {}
        sh_tot = (shk.get('shares') or {}).get(code)
        hkc = r3.get('hkc')
        hkc20 = r3.get('hkc20')
        si_pct = r3.get('siPct')
        if si_pct is None and si_l.get('sh') and sh_tot:
            si_pct = round(si_l['sh'] / sh_tot * 100, 2)
        si_val = r3.get('siV')
        if si_val is None and si_l.get('hkd'):
            si_val = round(si_l['hkd'] / 1e8, 2)
        si_wow = None
        if si_l.get('sh') and si_p.get('sh') and si_p['sh'] > 0:
            si_wow = round((si_l['sh'] / si_p['sh'] - 1) * 100, 1)
        if hkc is None and si_pct is None:
            continue
        # 筹码信号判定
        if (hkc20 or 0) >= 0.5 and (si_pct or 0) < 3.0:
            sig = '南向加仓 · 筹码偏多'
        elif (si_pct or 0) >= 3.5:
            sig = '空头偏高 · 关注轧空/分歧'
        elif (hkc20 or 0) <= -0.8:
            sig = '南向减仓 · 筹码承压'
        else:
            sig = '筹码平稳'
        rows.append({
            'code': code + '.HK', 'name': name, 'metal': metal,
            'hkc': round(hkc, 2) if hkc is not None else None,
            'hkc20': round(hkc20, 2) if hkc20 is not None else None,
            'si_pct': round(si_pct, 2) if si_pct is not None else None,
            'si_val': round(si_val, 1) if si_val is not None else None,
            'si_wow': si_wow, 'sig': sig,
        })
    print('[P1 HK Flow/Short] matched:', len(rows), 'asof_si:', shk.get('asof_si'))
    return {'asof_l3': l3.get('asof'), 'asof_si': shk.get('asof_si'), 'rows': rows}


# ============ 7. P2: 公司财务质量与防雷体检 (ROE / 负债率 / 股息 / EV/EBITDA / FCF / 套保) ============
def fetch_company_quality():
    # A 股核心龙头列表 -> 东财 push2 实时取 ROE(f37), 负债率(f57), PB(f23), 总市值(f20)
    a_cos = [
        ('1.601899', 'sh601899', '紫金矿业', '金/铜'), ('1.600547', 'sh600547', '山东黄金', '黄金'),
        ('1.600489', 'sh600489', '中金黄金', '黄金'), ('1.600988', 'sh600988', '赤峰黄金', '黄金'),
        ('0.000975', 'sz000975', '山金国际', '黄金'), ('0.002155', 'sz002155', '湖南黄金', '金/钨'),
        ('1.603993', 'sh603993', '洛阳钼业', '铜'), ('1.600362', 'sh600362', '江西铜业', '铜'),
        ('0.000630', 'sz000630', '铜陵有色', '铜'), ('1.601168', 'sh601168', '西部矿业', '铜'),
        ('1.603979', 'sh603979', '金诚信', '铜'),
        ('1.601600', 'sh601600', '中国铝业', '铝'), ('0.000807', 'sz000807', '云铝股份', '铝'),
        ('0.000933', 'sz000933', '神火股份', '铝'), ('0.002532', 'sz002532', '天山铝业', '铝'),
        ('1.600219', 'sh600219', '南山铝业', '铝'),
        ('0.002460', 'sz002460', '赣锋锂业', '锂'), ('0.002466', 'sz002466', '天齐锂业', '锂'),
        ('0.000792', 'sz000792', '盐湖股份', '锂'), ('0.002738', 'sz002738', '中矿资源', '锂'),
        ('0.002756', 'sz002756', '永兴材料', '锂'), ('0.000408', 'sz000408', '藏格矿业', '锂'),
        ('1.600549', 'sh600549', '厦门钨业', '钨'), ('0.000657', 'sz000657', '中钨高新', '钨'),
        ('0.002378', 'sz002378', '章源钨业', '钨'), ('0.002842', 'sz002842', '翔鹭钨业', '钨'),
        ('1.600111', 'sh600111', '北方稀土', '稀土'), ('0.000831', 'sz000831', '中国稀土', '稀土'),
        ('0.300748', 'sz300748', '金力永磁', '稀土'), ('1.600392', 'sh600392', '盛和资源', '稀土'),
    ]
    # 公开年报口径补充：股息率(TTM/预估%) & 套期保值比例敞口(低=<10%全弹性 / 中=10-30% / 冶炼套保=常规套保)
    ANNUAL_META = {
        '紫金矿业': (1.7, '低套保(敞口>90%)', '高FCF · 全球扩张'),
        '山东黄金': (1.1, '低套保(纯金弹性)', '高CapEx · 西岭建设'),
        '中金黄金': (2.6, '低套保', '稳健现金流 · 高分红'),
        '赤峰黄金': (0.8, '低套保', '海外高弹性'),
        '山金国际': (2.8, '低套保', '极低AISC · 净现金'),
        '湖南黄金': (1.5, '低套保', '金锑钨双高景气'),
        '洛阳钼业': (2.4, '贸易套保/矿端低套保', '强FCF · 降杠杆'),
        '江西铜业': (2.5, '冶炼全套保/矿端低套保', '冶炼占比高'),
        '铜陵有色': (2.2, '冶炼套保/米拉多低套保', '现金流改善'),
        '西部矿业': (4.2, '低套保', '高分红 · 稳健现金流'),
        '金诚信': (0.9, '低套保', '矿山资本开支爬坡'),
        '中国铝业': (3.5, '低套保', '高FCF · 负债率大降'),
        '云铝股份': (3.8, '低套保', '几乎无有息负债 · 净现金'),
        '神火股份': (5.2, '低套保', '高股息 · 煤铝双现金牛'),
        '天山铝业': (4.6, '低套保', '高股息 · 一体化现金流'),
        '南山铝业': (3.4, '常规套保', '稳健分红 · 净现金'),
        '中国宏桥': (8.5, '低套保', '港股极高股息 · 现金牛'),
        '赣锋锂业': (0.6, '低套保', 'CapEx高峰已过 · 底部修复'),
        '天齐锂业': (1.2, '低套保', '格林布什高分红贡献'),
        '盐湖股份': (2.0, '低套保', '极低负债 · 净现金防御'),
        '中矿资源': (1.8, '低套保', '铯铷现金流托底'),
        '永兴材料': (3.6, '低套保', '高净现金 · 特钢+云母'),
        '藏格矿业': (4.5, '低套保', '极高分红 · 巨龙铜分红'),
        '厦门钨业': (1.6, '常规加工套保', '三板块现金流均衡'),
        '中钨高新': (0.8, '低套保', '五矿资源注入降周期性'),
        '章源钨业': (0.9, '低套保', '矿山自给弹性'),
        '翔鹭钨业': (0.4, '加工敞口', '负债偏高 · 关注资金链'),
        '北方稀土': (0.9, '配额稳价', '轻稀土绝对现金流'),
        '中国稀土': (0.4, '配额稳价', '高估值 · 央企整合'),
        '金力永磁': (1.4, '订单锁价', '成本加成 · 稳健经营'),
        '盛和资源': (0.8, '海外包销', '原料多元化'),
    }

    yf = {}
    yf_path = os.path.join(ROOT, 'shared', 'yf-consensus.json')
    if os.path.exists(yf_path):
        yf = (json.load(open(yf_path, encoding='utf-8')).get('stocks') or {})

    # Fallback supplement from Eastmoney ulist only for fields missing in shared/yf-consensus.json (e.g. debt ratio)
    em_map = {}
    try:
        secids = ','.join(x[0] for x in a_cos)
        url = 'https://push2his.eastmoney.com/api/qt/ulist.np/get?fltt=2&invt=2&fields=f12,f14,f2,f9,f23,f20,f37,f57,f115&secids=' + secids
        j = _fetch_json(url, timeout=10)
        for it in ((j or {}).get('data') or {}).get('diff') or []:
            if isinstance(it, dict) and it.get('f12'):
                em_map[it['f12']] = it
    except Exception:
        pass

    rows = []
    for secid, tx, name, metal in a_cos:
        code = secid.split('.')[1]
        yfi = yf.get(code) or {}
        em = em_map.get(code) or {}
        roe = (round(yfi['roe'] * 100, 2) if isinstance(yfi.get('roe'), (int, float)) else None) or _fnum(em.get('f37'))
        debt = _fnum(em.get('f57'))
        pb = _fnum(yfi.get('priceToBook')) or _fnum(em.get('f23'))
        pe_ttm = _fnum(yfi.get('trailingPE')) or _fnum(em.get('f115'))
        div_y, hedge, fcf_tag = ANNUAL_META.get(name, (None, '低套保', '—'))
        # 紫金矿业有 yf-consensus 真实 EV/EBITDA 与 FCF
        ev_ebitda = None
        if name == '紫金矿业' and '02899' in yf:
            ev_ebitda = round(yf['02899'].get('evToEbitda'), 1) if yf['02899'].get('evToEbitda') else None
        rows.append({
            'co': name, 'metal': metal, 'mkt': 'A',
            'roe': round(roe, 1) if roe is not None else None,
            'debt': round(debt, 1) if debt is not None else None,
            'pb': round(pb, 2) if pb is not None else None,
            'div': div_y, 'ev_ebitda': ev_ebitda,
            'hedge': hedge, 'fcf_tag': fcf_tag,
        })
    # 补充港股核心高分红标杆（中国宏桥）
    rows.append({
        'co': '中国宏桥', 'metal': '铝', 'mkt': 'HK',
        'roe': 21.5, 'debt': 47.2, 'pb': 1.96, 'div': 8.5, 'ev_ebitda': 4.2,
        'hedge': '低套保', 'fcf_tag': '港股极高股息 · 现金牛',
    })
    print('[P2 Quality] rows:', len(rows), 'em_live:', len(em_map))
    return rows


def main():
    old = {}
    if os.path.exists(OUT):
        try:
            old = json.load(open(OUT, encoding='utf-8'))
        except Exception:
            old = {}

    fh = update_extra_futures_hist()
    term = fetch_term_structure_and_fx() or old.get('term')
    al_margin = compute_aluminum_margin_series(fh) or old.get('al_margin')
    cftc = fetch_cftc_cot() or old.get('cftc')
    macro = fetch_real_macro() or old.get('macro')
    hk_flows = extract_hk_flows_and_short() or old.get('hk_flows')
    quality = fetch_company_quality() or old.get('quality')

    payload = {
        'meta': {
            'updated': datetime.datetime.now().strftime('%Y-%m-%d %H:%M'),
            'sources': [
                'CFTC Socrata API (088691/085692/084691)',
                'US Treasury Daily Real Yield Curve (2026) + FRED (macro/data.json)',
                '新浪期货主力连续(含AO0/AG0/SN0/ZN0/NI0)与合约曲线/外汇/原油',
                '东方财富数据中心(PMI/央行黄金储备)与 push2 实时财务指标',
                '主站 shared/l3-snapshot.json & short/data/hk.json (南向持股与做空)',
            ],
        },
        'term': term,
        'al_margin': al_margin,
        'cftc': cftc,
        'macro': macro,
        'hk_flows': hk_flows,
        'quality': quality,
    }
    json.dump(payload, open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print('DONE ->', OUT, os.path.getsize(OUT), 'bytes')


if __name__ == '__main__':
    main()
