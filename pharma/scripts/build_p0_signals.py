# -*- coding: utf-8 -*-
"""
医药板块研究终端 v3.0 · P0 跨模块资金筹码 + ClinicalTrials 增量 + OpenFDA 安全/短缺雷达

功能：
  1. 跨模块读取本仓已自动刷新的 6 大机构级资金与筹码数据库（零重复抓取、每日联动更新）：
     - jijinzhongcang/data.js：主动公募医疗保健 12 季度仓位趋势 + 70 家核心股重仓基金数与季环比变动
     - hkconnect/data/series.json & sector.json：港股核心医药南向持股市值/持股比例/5日与20日净流入 + 医疗板块南向曲线
     - short/data/hk.json：港股核心医药日沽空占比、SFC空头余额(SI%)、空头变动与 DTC 轧空天数
     - AHPremium/data/ah_data.js：医疗保健 A/H 溢价指数曲线 + 22 家 A+H 医药股实时溢价率与历史分位
     - 13F/data.js：全球四大生物医药专户基金（Baker Bros / RA Capital / Perceptive / ADAR1）2026Q3 重仓与加减仓动向
     - events/earnings_preannounce.json & equity_incentive.json：核心 70 家业绩预告与股权激励动态
  2. 实时抓取官方免费 JSON API：
     - ClinicalTrials.gov API v2：核心创新药企近期更新的 II/III 期临床状态变动（入组完成/完成/提前终止/主要完成日）
     - OpenFDA FAERS API：全球 8 大重磅旗舰药物近 3 年不良事件报告趋势与高发反应（安全性黑天鹅预警雷达）
     - OpenFDA Drug Shortages API：美国 FDA 官方短缺药清单（映射中国原料药/注射剂出口机会）

输出：pharma/data/p0_signals.json
"""
import json, math, os, re, ssl, time, urllib.parse, urllib.request
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone, timedelta

HERE = os.path.dirname(os.path.abspath(__file__))
DATA_DIR = os.path.normpath(os.path.join(HERE, '..', 'data'))
REPO_ROOT = os.path.normpath(os.path.join(HERE, '..', '..'))
LIVE_PATH = os.path.join(DATA_DIR, 'live_market_financials.json')
OUT_PATH = os.path.join(DATA_DIR, 'p0_signals.json')
CTX = ssl._create_unverified_context()
CST = timezone(timedelta(hours=8))
TODAY = datetime.now(CST).strftime('%Y-%m-%d')


def load_js_obj(path):
    raw = open(path, encoding='utf-8', errors='ignore').read()
    i = raw.find('{')
    j = raw.rfind('}')
    return json.loads(raw[i:j + 1])


def fetch_json(url, retries=2, timeout=12):
    for i in range(retries):
        try:
            req = urllib.request.Request(url, headers={
                'User-Agent': 'PharmaResearchDesk/3.0 (research@workbuddy.local)',
                'Connection': 'close',
            })
            return json.loads(urllib.request.urlopen(req, timeout=timeout, context=CTX).read().decode('utf-8', 'ignore'))
        except Exception:
            if i == retries - 1:
                return None
            time.sleep(0.35 * (i + 1))


# ==============================================================================
# 1. 本地跨模块资金与筹码解析
# ==============================================================================
def extract_jijin(core_codes):
    """提取公募基金医疗保健 12 季度持仓占比趋势 + 核心 70 家重仓基金数/市值/环比变化。"""
    fp = os.path.join(REPO_ROOT, 'jijinzhongcang', 'data.js')
    if not os.path.exists(fp):
        return {}
    jj = load_js_obj(fp)
    meta = jj.get('meta', {})
    quarters = meta.get('quarters', [])
    latest_q = meta.get('latest') or (quarters[-1] if quarters else '')
    prev_q = meta.get('prev') or (quarters[-2] if len(quarters) >= 2 else '')
    stocks = jj.get('stocks', {})
    hc_codes = {c for c, v in stocks.items() if v.get('gics') == '医疗保健'}

    q_total_mv = defaultdict(float)
    q_hc_mv = defaultdict(float)
    co_latest = defaultdict(lambda: {'n': 0, 'mv': 0.0})
    co_prev = defaultdict(lambda: {'n': 0, 'mv': 0.0})

    for f in jj.get('funds', []):
        qs = f.get('quarters') or {}
        for q, qd in qs.items():
            for h in (qd.get('h') or []):
                c = str(h.get('code', ''))
                v_wan = float(h.get('v') or 0.0)  # 万元
                q_total_mv[q] += v_wan
                if c in hc_codes:
                    q_hc_mv[q] += v_wan
                if q == latest_q and c in core_codes:
                    co_latest[c]['n'] += 1
                    co_latest[c]['mv'] += v_wan / 10000.0  # 亿元
                elif q == prev_q and c in core_codes:
                    co_prev[c]['n'] += 1
                    co_prev[c]['mv'] += v_wan / 10000.0

    q_series = []
    for q in quarters:
        tot = q_total_mv.get(q, 0.0)
        hc = q_hc_mv.get(q, 0.0)
        pct = round(hc / tot * 100.0, 2) if tot > 0 else 0.0
        q_series.append({'q': q, 'hc_yi': round(hc / 10000.0, 1), 'tot_yi': round(tot / 10000.0, 1), 'pct': pct})

    per_stock = {}
    for c in core_codes:
        cur, prv = co_latest[c], co_prev[c]
        per_stock[c] = {
            'fund_n': cur['n'],
            'fund_n_chg': cur['n'] - prv['n'],
            'fund_mv_yi': round(cur['mv'], 2),
            'fund_mv_chg': round(cur['mv'] - prv['mv'], 2),
        }

    # 医疗保健 Q3 基金增持/减持前十（直接取自 accum 或按市值变动排序）
    hc_add = [x for x in (meta.get('accum') or {}).get('add', []) if x.get('gics') == '医疗保健']
    return {
        'asof': meta.get('generated_at', ''),
        'latest_q': latest_q,
        'prev_q': prev_q,
        'n_funds': meta.get('n_funds', 0),
        'hc_series': q_series,
        'latest_hc_pct': q_series[-1]['pct'] if q_series else None,
        'latest_hc_yi': q_series[-1]['hc_yi'] if q_series else None,
        'per_stock': per_stock,
        'hc_top_add': hc_add[:10],
    }


def extract_hkconnect_and_short(core_hk_codes):
    """提取港股核心医药股的南向持股/净流入 + SFC空头(SI%)/日沽空占比/DTC轧空天数。"""
    hkc_path = os.path.join(REPO_ROOT, 'hkconnect', 'data', 'series.json')
    hksec_path = os.path.join(REPO_ROOT, 'hkconnect', 'data', 'sector.json')
    short_path = os.path.join(REPO_ROOT, 'short', 'data', 'hk.json')

    hkc_res = {'per_stock': {}, 'sector_curve': []}
    sh_res = {'per_stock': {}}

    short_shares_map = {}
    if os.path.exists(short_path):
        sh = json.load(open(short_path, encoding='utf-8'))
        sh_res['asof_daily'] = sh.get('asof_daily', '')
        sh_res['asof_si'] = sh.get('asof_si', '')
        short_shares_map = sh.get('shares') or {}
        si_last = sh.get('si_last') or {}
        si_prev = sh.get('si_prev') or {}
        charts = sh.get('chart') or {}
        for code5 in core_hk_codes:
            tot_sh = short_shares_map.get(code5)
            sl = si_last.get(code5) or {}
            sp = si_prev.get(code5) or {}
            ch = charts.get(code5) or []
            si_sh = sl.get('sh')
            si_hkd = (sl.get('hkd') or 0.0) / 1e8  # 亿HKD
            prev_sh = sp.get('sh')
            si_pct = round(si_sh / tot_sh * 100.0, 2) if (si_sh and tot_sh and tot_sh > 0) else None
            si_chg = round((si_sh / prev_sh - 1.0) * 100.0, 1) if (si_sh and prev_sh and prev_sh > 0) else None
            # 近20日平均成交额 & 最新日沽空占比 (chart每行: [close, daily_short_ratio, turnover, sb_ratio, si_pct])
            recent = ch[-20:] if ch else []
            turnovers = [x[2] for x in recent if len(x) >= 3 and x[2] and x[2] > 0]
            avg_to = sum(turnovers) / len(turnovers) if turnovers else None
            dtc = round((sl.get('hkd') or 0.0) / avg_to, 1) if (sl.get('hkd') and avg_to and avg_to > 0) else None
            sr_vals = [x[1] for x in reversed(recent) if len(x) >= 2 and x[1] is not None]
            daily_sr = round(sr_vals[0], 1) if sr_vals else None
            if si_pct is not None or daily_sr is not None:
                sh_res['per_stock'][code5] = {
                    'si_pct': si_pct,
                    'si_hkd_yi': round(si_hkd, 2) if sl.get('hkd') else None,
                    'si_chg': si_chg,
                    'daily_sr': daily_sr,
                    'dtc': dtc,
                }

    if os.path.exists(hkc_path):
        hks = json.load(open(hkc_path, encoding='utf-8'))
        dates = hks.get('dates') or []
        hkc_res['asof'] = dates[-1] if dates else ''
        shares_d = hks.get('shares') or {}
        close_d = hks.get('close') or {}
        for code5 in core_hk_codes:
            sh_arr = shares_d.get(code5) or []
            cl_arr = close_d.get(code5) or []
            if len(sh_arr) < 25 or len(cl_arr) < 25:
                continue
            cur_s, cur_p = sh_arr[-1], cl_arr[-1]
            s5, s20, s60 = sh_arr[-6], sh_arr[-21], sh_arr[-61] if len(sh_arr) > 61 else sh_arr[0]
            tot_sh = short_shares_map.get(code5)
            ratio_pct = round(cur_s / tot_sh * 100.0, 2) if (cur_s and tot_sh and tot_sh > 0) else None
            mv_yi = round(cur_s * cur_p / 1e8, 2) if (cur_s and cur_p) else None
            flow_5d_yi = round((cur_s - s5) * cur_p / 1e8, 2) if (cur_s is not None and s5 is not None and cur_p) else None
            flow_20d_yi = round((cur_s - s20) * cur_p / 1e8, 2) if (cur_s is not None and s20 is not None and cur_p) else None
            ratio_chg_20d = round((cur_s - s20) / tot_sh * 100.0, 2) if (tot_sh and tot_sh > 0 and cur_s is not None and s20 is not None) else None
            hkc_res['per_stock'][code5] = {
                'sb_ratio': ratio_pct,
                'sb_mv_yi': mv_yi,
                'sb_flow_5d': flow_5d_yi,
                'sb_flow_20d': flow_20d_yi,
                'sb_ratio_chg_20d': ratio_chg_20d,
            }

        if os.path.exists(hksec_path):
            hksec = json.load(open(hksec_path, encoding='utf-8'))
            hc_vals = ((hksec.get('sector') or {}).get('医疗保健') or {}).get('val') or []
            if hc_vals and len(hc_vals) == len(dates):
                # 按月抽样最近18个月南向医疗持股市值曲线
                m_map = {}
                for dt, v in zip(dates, hc_vals):
                    if v and v > 0:
                        m_map[dt[:7]] = round(v, 1)
                hkc_res['sector_curve'] = [[m, m_map[m]] for m in sorted(m_map.keys())[-18:]]

    return hkc_res, sh_res


def extract_ah_premium():
    """提取医疗保健 A/H 溢价指数曲线 + 全部 22 家 A+H 医药股折溢价。"""
    fp = os.path.join(REPO_ROOT, 'AHPremium', 'data', 'ah_data.js')
    if not os.path.exists(fp):
        return {}
    ah = load_js_obj(fp)
    ph_stocks = [s for s in ah.get('stocks', []) if s.get('gics') == '医疗保健']
    rows = []
    per_code = {}
    for s in ph_stocks:
        ser = s.get('series') or []
        prems = [x[1] for x in ser if len(x) >= 2 and x[1] is not None]
        cur = s.get('latestPrem')
        pct = None
        if cur is not None and prems:
            pct = round(sum(1 for x in prems if x <= cur) / len(prems) * 100.0, 0)
        rec = {
            'name': s.get('name'), 'a': s.get('a'), 'hk': s.get('hk'),
            'latestA': s.get('latestA'), 'latestH': s.get('latestH'),
            'prem': round(cur, 1) if cur is not None else None,
            'prem_pct': pct,
            'min_prem': round(min(prems), 1) if prems else None,
            'max_prem': round(max(prems), 1) if prems else None,
            'asof': s.get('end'),
        }
        rows.append(rec)
        if s.get('a'):
            per_code[str(s['a'])] = rec
        if s.get('hk'):
            per_code[str(s['hk'])] = rec
    rows.sort(key=lambda x: -(x['prem'] if x['prem'] is not None else -999))

    sec_ser = (ah.get('sectors') or {}).get('医疗保健') or []
    m_curve = {}
    for pt in sec_ser:
        if len(pt) >= 2 and pt[1] is not None:
            m_curve[str(pt[0])[:7]] = round(float(pt[1]), 1)
    curve = [[m, m_curve[m]] for m in sorted(m_curve.keys())[-24:]]
    avg_prem = round(sum(r['prem'] for r in rows if r['prem'] is not None) / max(1, sum(1 for r in rows if r['prem'] is not None)), 1)
    return {
        'asof': (ah.get('meta') or {}).get('asof') or (rows[0]['asof'] if rows else ''),
        'count': len(rows),
        'avg_prem': avg_prem,
        'rows': rows,
        'per_code': per_code,
        'curve': curve,
    }


def extract_13f_biotech():
    """提取全球四大顶级医药专户对冲基金 (Baker Bros / RA Capital / Perceptive / ADAR1) 13F 动向。"""
    fp = os.path.join(REPO_ROOT, '13F', 'data.js')
    if not os.path.exists(fp):
        return {}
    f13 = load_js_obj(fp)
    meta = f13.get('meta', {})
    tickers = f13.get('tickers', {})
    bio_keys = ['BAKER BROS', 'RA CAPITAL', 'PERCEPTIVE ADVISORS', 'ADAR1 CAPITAL']
    bio_funds = [f for f in f13.get('funds', []) if any(k in f.get('name', '').upper() for k in bio_keys)]

    # 聚合 4 大医药专户的共识重仓 & 季环比变化
    agg = defaultdict(lambda: {'val_m': 0.0, 'prev_m': 0.0, 'funds': [], 'new_in': 0, 'add_in': 0})
    fund_summaries = []
    for f in bio_funds:
        fn = f['name']
        h_cur = {x['t']: x for x in (f.get('holdings') or []) if x.get('t')}
        h_prv = {x['t']: x for x in (f.get('hprev') or []) if x.get('t')}
        tot_v = sum(x.get('v', 0) for x in h_cur.values()) / 1e9
        fund_summaries.append({'name': fn, 'period': f.get('period'), 'n_pos': len(h_cur), 'aum_b': round(tot_v, 2)})
        for t, x in h_cur.items():
            v_m = (x.get('v') or 0.0) / 1e6
            pv_m = (h_prv.get(t, {}).get('v') or 0.0) / 1e6
            s_cur = x.get('s') or 0.0
            s_prv = h_prv.get(t, {}).get('s') or 0.0
            agg[t]['val_m'] += v_m
            agg[t]['prev_m'] += pv_m
            agg[t]['funds'].append(fn.split()[0])
            if s_prv == 0 and s_cur > 0:
                agg[t]['new_in'] += 1
            elif s_prv > 0 and s_cur > s_prv * 1.1:
                agg[t]['add_in'] += 1

    # 映射代表性全球美股医药方向与中国赛道对照
    CN_MAP = {
        'INCY': 'JAK/血液自免 → 恒瑞/诺诚健华/泽璟',
        'BGNE': '百济神州美股ADR → 百济神州(688235)',
        'ONC': '百济神州(BeOne)美股 → 百济神州(688235)',
        'ARGX': 'FcRn自免龙头 → 荣昌/和铂/再鼎',
        'VRTX': '囊性纤维化/非阿片镇痛 → 海思科/恒瑞',
        'ACAD': 'CNS神经系统 → 绿叶/恩华/先声',
        'ALNY': 'siRNA小核酸绝对龙头 → 瑞博/圣诺/舶望/恒瑞',
        'SMMT': '依沃西(PD-1/VEGF)美股合作方 → 康方生物(09926.HK)',
        'ASC': '细胞凋亡/血液瘤 → 亚盛医药(06855.HK)',
        'MADR': 'MASH脂肪肝首药 → 歌礼/众生/信达/恒瑞',
        'INSM': '呼吸罕见病/支气管扩张 → 创新药呼吸赛道',
        'PCVX': '下一代肺炎多价疫苗 → 康泰/康希诺',
        'KRYS': '基因疗法 → 基因编辑/细胞治疗',
        'NUVL': '新一代ROS1/ALK脑渗透TKI → 艾力斯/迪哲/亚盛',
        'RVMD': 'RAS(ON)广谱抑制剂 → 劲方/加科思/益方',
        'VKTX': 'GLP-1/GIP口服与注射 → 信达/恒瑞/联邦/翰森',
        'CGON': '溶瘤病毒/膀胱癌 → 肿瘤免疫创新',
        'RYTM': '罕见肥胖代谢 → 代谢GLP-1赛道',
        'KRTX': 'CNS精神分裂新机制 → 神经中枢赛道',
        'IMVT': 'FcRn二代自免 → 自免创新药',
        'CYTK': '心肌肌球蛋白抑制剂 → 心血管创新(信立泰)',
    }

    rows = []
    for t, info in agg.items():
        if info['val_m'] < 50:
            continue
        tk = tickers.get(t) or {}
        chg_pct = round((info['val_m'] / info['prev_m'] - 1) * 100.0, 1) if info['prev_m'] > 10 else None
        status = '新建仓' if info['new_in'] > 0 and info['prev_m'] < 5 else ('加仓' if info['add_in'] > 0 else '核心重仓')
        rows.append({
            'ticker': t,
            'name': tk.get('n') or tk.get('name') or t,
            'n_funds': len(info['funds']),
            'funds': ' / '.join(info['funds']),
            'val_m': round(info['val_m'], 1),
            'chg_pct': chg_pct,
            'status': status,
            'cn_map': CN_MAP.get(t, '前沿美股Biotech/医药专户重仓方向'),
        })
    rows.sort(key=lambda x: (-x['n_funds'], -x['val_m']))
    return {
        'latestQ': meta.get('latestQ', '2026Q3'),
        'funds': fund_summaries,
        'top_holdings': rows[:28],
    }


def extract_events(core_raw_codes):
    """提取核心 70 家近期业绩预告与股权激励事件。"""
    per_code = defaultdict(list)
    for fn, label in [('earnings_preannounce.json', '业绩预告'), ('equity_incentive.json', '股权激励')]:
        fp = os.path.join(REPO_ROOT, 'events', fn)
        if not os.path.exists(fp):
            continue
        d = json.load(open(fp, encoding='utf-8'))
        for c in core_raw_codes:
            arr = d.get(c) or []
            for ev in arr[-2:]:
                per_code[c].append({'d': ev.get('d'), 't': label, 'st': ev.get('st'), 'desc': (ev.get('desc') or '')[:60]})
    return dict(per_code)


# ==============================================================================
# 2. 实时抓取 ClinicalTrials.gov API v2 增量变更雷达
# ==============================================================================
CT_SPONSORS = [
    ('BeiGene', '百济神州'),
    ('Jiangsu HengRui Medicine', '恒瑞医药'),
    ('Innovent Biologics', '信达生物'),
    ('Akeso', '康方生物'),
    ('Sichuan Kelun-Biotech', '科伦博泰生物'),
    ('RemeGen', '荣昌生物'),
    ('InnoCare Pharma', '诺诚健华'),
    ('Chia Tai Tianqing', '中国生物制药'),
    ('CSPC', '石药集团'),
    ('Hansoh', '翰森制药'),
    ('Dizal', '迪哲医药'),
    ('Keymed Biosciences', '康诺亚'),
    ('Ascentage Pharma', '亚盛医药'),
    ('SystImmune', '百利天恒'),
]

STATUS_CN = {
    'RECRUITING': '招募中',
    'ACTIVE_NOT_RECRUITING': '入组完成·随访中',
    'COMPLETED': '已完成',
    'TERMINATED': '提前终止(预警)',
    'NOT_YET_RECRUITING': '尚未招募',
    'SUSPENDED': '已暂停(预警)',
}


def fetch_clinicaltrials_radar():
    print('[P0-CT] Fetching live ClinicalTrials.gov API v2 updates for 14 sponsors...', flush=True)
    items = []

    def _one(pair):
        sp, cn = pair
        q = urllib.parse.quote(sp)
        url = (
            'https://clinicaltrials.gov/api/v2/studies?query.spons=%s'
            '&filter.overallStatus=RECRUITING,ACTIVE_NOT_RECRUITING,COMPLETED,TERMINATED,SUSPENDED'
            '&sort=LastUpdatePostDate:desc&pageSize=6'
        ) % q
        j = fetch_json(url, retries=2, timeout=12)
        out = []
        for st in (j or {}).get('studies', []):
            ps = st.get('protocolSection') or {}
            idm = ps.get('identificationModule') or {}
            stm = ps.get('statusModule') or {}
            dsm = ps.get('designModule') or {}
            cdm = ps.get('conditionsModule') or {}
            ivm = ps.get('armsInterventionsModule') or {}
            phases = dsm.get('phases') or []
            if not any(p in ('PHASE2', 'PHASE3', 'PHASE4') for p in phases):
                continue
            status = stm.get('overallStatus') or ''
            pcd = (stm.get('primaryCompletionDateStruct') or {}).get('date') or '—'
            upd = (stm.get('lastUpdatePostDateStruct') or {}).get('date') or '—'
            enroll = (dsm.get('enrollmentInfo') or {}).get('count')
            drugs = [iv.get('name') for iv in (ivm.get('interventions') or []) if iv.get('type') in ('DRUG', 'BIOLOGICAL')][:2]
            out.append({
                'nct': idm.get('nctId'),
                'co': cn,
                'drug': ' + '.join(drugs) if drugs else (idm.get('briefTitle') or '')[:40],
                'phase': '/'.join(p.replace('PHASE', 'P') for p in phases),
                'status_raw': status,
                'status': STATUS_CN.get(status, status),
                'condition': ', '.join((cdm.get('conditions') or [])[:2]),
                'enroll': enroll,
                'pcd': pcd,
                'updated': upd,
                'url': 'https://clinicaltrials.gov/study/' + str(idm.get('nctId') or ''),
            })
        return out

    with ThreadPoolExecutor(max_workers=6) as ex:
        for res in ex.map(_one, CT_SPONSORS):
            items.extend(res)
    items.sort(key=lambda x: str(x.get('updated') or ''), reverse=True)
    # 去重 NCT
    seen = set()
    dedup = []
    for x in items:
        if x['nct'] and x['nct'] not in seen:
            seen.add(x['nct'])
            dedup.append(x)
    print('  -> ClinicalTrials live updates fetched:', len(dedup), flush=True)
    return dedup[:60]


# ==============================================================================
# 3. 实时抓取 OpenFDA FAERS 安全性雷达 & 美国短缺药目录
# ==============================================================================
FAERS_DRUGS = [
    ('KEYTRUDA', 'K药 (默沙东 · PD-1)', 'PD-1/VEGF双抗头对头基准(康方/三生)'),
    ('BRUKINSA', '泽布替尼 (百济 · BTK)', '百济神州核心全球放量大单品'),
    ('IMBRUVICA', '伊布替尼 (强生/艾伯维 · BTK)', '泽布替尼头对头替代竞品'),
    ('ENHERTU', 'DS-8201 (第一三共/AZ · HER2 ADC)', '全球ADC标杆·关注ILD肺毒性'),
    ('MOUNJARO', '替尔泊肽 (礼来 · GLP-1/GIP)', 'GLP-1双靶点龙头·映射信达/恒瑞/药明'),
    ('OZEMPIC', '司美格鲁肽 (诺和诺德 · GLP-1)', 'GLP-1全球大单品·关注胃肠/胰腺安全'),
    ('DUPIXENT', '度普利尤单抗 (赛诺菲 · IL-4R)', '自免药王·映射康诺亚CM310/三生'),
    ('PADCEV', '维恩妥尤单抗 (辉瑞/安斯泰来 · Nectin-4 ADC)', '尿路上皮癌ADC标杆·映射迈威/荣昌'),
]


def fetch_openfda_radar():
    print('[P0-FDA] Fetching live OpenFDA FAERS safety radar & Drug Shortages...', flush=True)
    faers_rows = []

    def _faers(item):
        drug, label, cn_map = item
        q = urllib.parse.quote('patient.drug.medicinalproduct:"%s"' % drug)
        j_cnt = fetch_json('https://api.fda.gov/drug/event.json?search=%s&count=receivedate' % q)
        j_rea = fetch_json('https://api.fda.gov/drug/event.json?search=%s+AND+serious:1&count=patient.reaction.reactionmeddrapt.exact' % q)
        by_yr = defaultdict(int)
        for pt in (j_cnt or {}).get('results', []):
            yr = str(pt.get('time', ''))[:4]
            if yr in ('2023', '2024', '2025', '2026'):
                by_yr[yr] += int(pt.get('count') or 0)
        top_r = [r.get('term') for r in ((j_rea or {}).get('results') or [])[:4]]
        y24, y25, y26 = by_yr['2024'], by_yr['2025'], by_yr['2026']
        yoy_25 = round((y25 / y24 - 1) * 100.0, 1) if y24 > 50 else None
        return {
            'drug': drug, 'label': label, 'cn_map': cn_map,
            'r2023': by_yr['2023'], 'r2024': y24, 'r2025': y25, 'r2026': y26,
            'yoy_25': yoy_25,
            'top_reactions': ' / '.join(top_r) if top_r else '—',
        }

    with ThreadPoolExecutor(max_workers=4) as ex:
        for r in ex.map(_faers, FAERS_DRUGS):
            faers_rows.append(r)

    # FDA Drug Shortages (live API)
    shortages = []
    j_sh = fetch_json('https://api.fda.gov/drug/shortages.json?search=status:%22Current%22&limit=35')
    seen_g = set()
    for it in (j_sh or {}).get('results', []):
        gn = it.get('generic_name') or ''
        if not gn or gn in seen_g:
            continue
        seen_g.add(gn)
        tc = ', '.join(it.get('therapeutic_category') or []) if isinstance(it.get('therapeutic_category'), list) else str(it.get('therapeutic_category') or '—')
        shortages.append({
            'generic': gn[:55],
            'category': tc[:40],
            'status': it.get('status') or 'Current',
            'dosage': (it.get('dosage_form') or '—')[:30],
            'updated': it.get('update_date') or it.get('initial_posting_date') or '—',
            'company': (it.get('company_name') or '—')[:36],
        })
    print('  -> OpenFDA FAERS=%d, Current Drug Shortages=%d' % (len(faers_rows), len(shortages)), flush=True)
    return {'faers': faers_rows, 'shortages': shortages[:25]}


def main():
    live = json.load(open(LIVE_PATH, encoding='utf-8'))
    cos = live['companies']
    core_raw_codes = {c['code'].split('.')[0] for c in cos}
    core_hk_codes = [c['code'].split('.')[0] for c in cos if c['market'] == 'HK']

    print('[P0-1] Extracting local repo cross-module signals (jijin / hkconnect / short / AH / 13F / events)...', flush=True)
    jijin = extract_jijin(core_raw_codes)
    hkc, short = extract_hkconnect_and_short(core_hk_codes)
    ah = extract_ah_premium()
    f13 = extract_13f_biotech()
    evs = extract_events(core_raw_codes)

    ct_radar = fetch_clinicaltrials_radar()
    fda_radar = fetch_openfda_radar()

    # 汇总 70 家核心公司的跨模块资金筹码卡片数据（供「资金筹码」页与「个股透视」共用）
    per_company = {}
    jj_ps = jijin.get('per_stock') or {}
    hkc_ps = hkc.get('per_stock') or {}
    sh_ps = short.get('per_stock') or {}
    ah_pc = ah.get('per_code') or {}

    for c in cos:
        raw_c = c['code'].split('.')[0]
        jj_i = jj_ps.get(raw_c) or {}
        hk_i = hkc_ps.get(raw_c) or {}
        sh_i = sh_ps.get(raw_c) or {}
        ah_i = ah_pc.get(raw_c) or {}
        ev_i = evs.get(raw_c) or []
        per_company[c['name']] = {
            'name': c['name'], 'code': c['code'], 'sub': c['sub'], 'market': c['market'],
            'mcap_cny': c.get('mcap_cny'), 'chg_1y': c.get('chg_1y'), 'chg_3m': c.get('chg_3m'),
            'fund_n': jj_i.get('fund_n'), 'fund_n_chg': jj_i.get('fund_n_chg'),
            'fund_mv_yi': jj_i.get('fund_mv_yi'), 'fund_mv_chg': jj_i.get('fund_mv_chg'),
            'sb_ratio': hk_i.get('sb_ratio'), 'sb_mv_yi': hk_i.get('sb_mv_yi'),
            'sb_flow_5d': hk_i.get('sb_flow_5d'), 'sb_flow_20d': hk_i.get('sb_flow_20d'),
            'sb_ratio_chg_20d': hk_i.get('sb_ratio_chg_20d'),
            'si_pct': sh_i.get('si_pct'), 'si_hkd_yi': sh_i.get('si_hkd_yi'),
            'si_chg': sh_i.get('si_chg'), 'daily_sr': sh_i.get('daily_sr'), 'dtc': sh_i.get('dtc'),
            'ah_prem': ah_i.get('prem'), 'ah_prem_pct': ah_i.get('prem_pct'),
            'latest_event': (ev_i[-1]['d'] + ' ' + ev_i[-1]['t'] + '(' + str(ev_i[-1].get('st') or '') + ')') if ev_i else None,
        }

    payload = {
        'asof': TODAY,
        'generated_at': datetime.now(CST).strftime('%Y-%m-%d %H:%M:%S CST'),
        'jijin': jijin,
        'hkconnect': hkc,
        'short': short,
        'ah_premium': ah,
        'f13_biotech': f13,
        'per_company': per_company,
        'ct_radar': ct_radar,
        'openfda': fda_radar,
    }
    with open(OUT_PATH, 'w', encoding='utf-8') as f:
        json.dump(payload, f, ensure_ascii=False, indent=1)
    print('DONE! Saved %s (jijin=%s%%, hk_sb=%d, hk_short=%d, ah=%d, 13F=%d, CT=%d, FAERS=%d, Shortages=%d)' % (
        OUT_PATH, jijin.get('latest_hc_pct'), len(hkc_ps), len(sh_ps), ah.get('count', 0),
        len(f13.get('top_holdings', [])), len(ct_radar), len(fda_radar['faers']), len(fda_radar['shortages'])), flush=True)


if __name__ == '__main__':
    main()
