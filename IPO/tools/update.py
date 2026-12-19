#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""IPO 全景看板数据更新脚本 (供 GitHub Actions / 本地运行)。

工作流 steps: cd IPO/tools && python3 update.py
核心能力:
  1) 统一读取 shared/l1-governance.json 的 L1 汇率口径 (HKD/USD -> CNY)
  2) 使用 Yahoo Finance (主) + 腾讯分段后复权/前复权 (备) 抓取全周期日K线与官方拆合股/分红事件
     - 精确计算 cumSplit 与前复权发行价 adjIssuePrice = issuePrice / cumSplit
     - 严格校验基准日 (首条K线距 listDate <= 10 天才计算 ret1/ret5/ret21，避免截断错算)
     - 修正首周(第5交易日 index=4)与首月(第21交易日 index=20)索引，不足天数置 None
  3) 修正东方财富实时行情 f59 小数位缩放，不覆盖已核定的上市市值
  4) 全量补齐官方解禁时间:
     - 本地/线上 WorkBuddy 解禁日历 (lockup/data/lockup-data.json)
     - 港股: 港交所披露易 (HKEXnews) 配发结果公告 PDF 官方解析 (PyMuPDF)
     - A股: 东方财富限售解禁明细 RPT_LIFT_STAGE (含追加承诺限售)
     - 美股: SEC EDGAR 424B4 / 424B3 / F-1 招股书 lock-up 条款 (支持 EFTS 全文检索兜底)
  5) 增量发现港股/A股新上市 IPO，刷新 subscribe.json 状态，并输出 IPO/data/meta.json 与 updates.json
"""
import os
import re
import json
import html
import sys
import time
import math
import datetime as dt
from concurrent.futures import ThreadPoolExecutor, as_completed
import requests

try:
    import fitz  # PyMuPDF
except ImportError:
    fitz = None

TOOLS = os.path.dirname(os.path.abspath(__file__))
SITE = os.path.dirname(TOOLS)
REPO = os.path.dirname(SITE)
DATA = os.path.join(SITE, 'data')
TODAY = dt.date.today()

# 通用合规 User-Agent
AGENT_UA = 'Mozilla/5.0 (compatible; Google-Agent; +https://developers.google.com/crawling/docs/crawlers-fetchers/google-agent)'
H = {'User-Agent': AGENT_UA, 'Referer': 'https://gu.qq.com/'}
EH = {'User-Agent': AGENT_UA, 'Referer': 'https://quote.eastmoney.com/'}
EMH = {'User-Agent': AGENT_UA, 'Referer': 'https://data.eastmoney.com/xg/xg/dxsyl.html'}
AH = {'User-Agent': AGENT_UA}
YH = {'User-Agent': AGENT_UA, 'Accept': 'application/json'}
SEC_H = {'User-Agent': AGENT_UA}

# 港交所配发结果 PDF 解析正则 (与 lockup/tools/hk_official.py 对齐)
HK_DATE_RE = re.compile(r'(\d{4})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日')
HK_EN_DATE_RE = re.compile(
    r'(?:(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{1,2}),?\s+(\d{4})|'
    r'(\d{1,2})\s+(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{4}))',
    re.I
)
MONTH_MAP = {
    'january': 1, 'february': 2, 'march': 3, 'april': 4, 'may': 5, 'june': 6,
    'july': 7, 'august': 8, 'september': 9, 'october': 10, 'november': 11, 'december': 12
}


def load(p, default=None):
    if not os.path.exists(p):
        return default
    with open(p, encoding='utf-8') as f:
        return json.load(f)


def save(p, obj, pretty=False):
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p, 'w', encoding='utf-8') as f:
        if pretty:
            json.dump(obj, f, ensure_ascii=False, indent=2)
        else:
            json.dump(obj, f, ensure_ascii=False, separators=(',', ':'))


def txt(s):
    s = re.sub(r'<br\s*/?>', ' ', s, flags=re.I)
    s = re.sub('<[^>]+>', ' ', s)
    return re.sub(r'\s+', ' ', html.unescape(s)).strip()


def num(s):
    if not s:
        return None
    s = str(s).replace(',', '').replace('%', '').strip()
    if s in ('-', 'N/A', '—', ''):
        return None
    try:
        return float(s)
    except Exception:
        return None


def pct(a, b):
    if a is None or b is None or b <= 0:
        return None
    return round((a / b - 1.0) * 100.0, 2)


def next_weekday(d):
    while d.weekday() >= 5:
        d += dt.timedelta(days=1)
    return d


def load_l1_fx():
    """读取全站 L1 统一汇率口径"""
    gov = load(os.path.join(REPO, 'shared', 'l1-governance.json'), {}) or {}
    fx_obj = gov.get('fx') or {}
    hkd = float(fx_obj.get('HKDCNY') or 0.8563)
    usd = float(fx_obj.get('USDCNY') or 6.7017)
    asof = fx_obj.get('asof') or TODAY.isoformat()
    return {'HK': hkd, 'US': usd, 'A': 1.0, 'asof': asof}


# ---------- 1. 实时行情与总市值 (东方财富, 修正 f59 缩放) ----------
def secid(mkt, code):
    if mkt == 'A':
        if code.startswith('6'):
            return ['1.' + code]
        return ['0.' + code, '1.' + code]
    if mkt == 'HK':
        return ['116.' + code]
    return ['105.' + code, '106.' + code, '107.' + code]


def fetch_quote(rec):
    mkt, code = rec['market'], rec['code']
    # Primary 1: Tencent qt.gtimg.cn for A/HK (stable in cloud CI, avoids push2 rate limits)
    if mkt in ('A', 'HK'):
        tx = (f'hk{code.zfill(5)}' if mkt == 'HK'
              else (f'sh{code}' if code.startswith('6') else (f'bj{code}' if code.startswith(('4', '8', '9')) else f'sz{code}')))
        try:
            r = requests.get(f'https://qt.gtimg.cn/q={tx}', headers={'User-Agent': EH.get('User-Agent', 'Mozilla/5.0')}, timeout=8)
            raw = r.content.decode('gbk', 'ignore')
            if '="' in raw:
                f = raw.split('="', 1)[1].split('"', 1)[0].split('~')
                px = float(f[3]) if len(f) > 3 and f[3] else 0.0
                if px > 0:
                    out = {'last': round(px, 4)}
                    mc = float(f[45]) if len(f) > 45 and f[45] else 0.0
                    if mc > 0:
                        out['mcapNowYi'] = round(mc, 4)
                    return rec, out
        except Exception:
            pass
    # Primary 2 (US & A/HK fallback): Yahoo Finance v8 meta
    try:
        ysym = yahoo_symbol(rec)
        r = requests.get(
            f'https://query1.finance.yahoo.com/v8/finance/chart/{ysym}',
            params={'range': '5d', 'interval': '1d'},
            headers={'User-Agent': EH.get('User-Agent', 'Mozilla/5.0')},
            timeout=10
        )
        res = ((r.json() or {}).get('chart') or {}).get('result') or []
        if res:
            meta = res[0].get('meta') or {}
            px = meta.get('regularMarketPrice') or meta.get('chartPreviousClose') or 0
            if isinstance(px, (int, float)) and px > 0:
                return rec, {'last': round(float(px), 4)}
    except Exception:
        pass
    # Fallback 3 (last resort): Eastmoney push2
    for sid in secid(mkt, code):
        try:
            r = requests.get(
                'https://push2.eastmoney.com/api/qt/stock/get',
                params={'secid': sid, 'fields': 'f43,f59,f116', 'ut': 'fa5fd1943c7b386f172d6893dbfba10b'},
                headers=EH, timeout=8
            )
            d = (r.json() or {}).get('data')
            if d and isinstance(d.get('f43'), (int, float)) and d['f43'] > 0:
                dec = d.get('f59')
                scale = 10 ** int(dec) if isinstance(dec, int) and 0 <= dec <= 6 else (1000 if mkt == 'HK' else 100)
                px = d['f43'] / scale
                mc = d.get('f116') or 0
                out = {'last': round(px, 4)}
                if isinstance(mc, (int, float)) and mc > 0:
                    out['mcapNowYi'] = round(mc / 1e8, 4)
                return rec, out
        except Exception:
            pass
    return rec, None


# ---------- 2. 历史K线与精确拆合股/分红复权 ----------
def yahoo_symbol(rec):
    m, c = rec['market'], rec['code']
    if m == 'HK':
        # 5位港股代码转4位(如 02525 -> 2525.HK, 00700 -> 0700.HK)
        n = int(c) if c.isdigit() else c
        return f'{n:04d}.HK' if isinstance(n, int) else f'{c}.HK'
    if m == 'A':
        if c.startswith('6'):
            return f'{c}.SS'
        if c.startswith(('4', '8', '9')):
            return f'{c}.BJ'
        return f'{c}.SZ'
    return c.replace('.', '-')


def fetch_kline_yahoo(rec):
    """Yahoo Finance v8/chart: 一次获取全周期日K + 官方 splits + adjclose"""
    sym = yahoo_symbol(rec)
    ld = rec.get('listDate') or '2021-12-01'
    try:
        d0 = dt.date.fromisoformat(ld) - dt.timedelta(days=30)
        p1 = int(dt.datetime(d0.year, d0.month, d0.day, tzinfo=dt.timezone.utc).timestamp())
    except Exception:
        p1 = 1638316800  # 2021-12-01
    p2 = int(time.time()) + 86400 * 2
    try:
        r = requests.get(
            f'https://query1.finance.yahoo.com/v8/finance/chart/{sym}',
            params={'period1': str(p1), 'period2': str(p2), 'interval': '1d', 'events': 'splits,div'},
            headers=YH,
            timeout=15
        )
        if r.status_code != 200:
            return None
        res = (r.json().get('chart') or {}).get('result')
        if not res:
            return None
        j = res[0]
        ts = j.get('timestamp') or []
        if not ts:
            return None
        q = (j.get('indicators') or {}).get('quote', [{}])[0]
        closes = q.get('close') or []
        vols = q.get('volume') or []
        adj_list = ((j.get('indicators') or {}).get('adjclose') or [{}])[0].get('adjclose') or []
        tz_off = (j.get('meta') or {}).get('gmtoffset') or 0

        rows = []
        seen = set()
        for i, t in enumerate(ts):
            c = closes[i] if i < len(closes) else None
            if c is None or not math.isfinite(c) or c <= 0:
                continue
            # 使用交易所本地日期避免跨时区日期偏移
            dstr = dt.datetime.fromtimestamp(t + tz_off, tz=dt.timezone.utc).strftime('%Y-%m-%d')
            if dstr in seen:
                continue
            seen.add(dstr)
            v = vols[i] if i < len(vols) and vols[i] is not None else 0
            adj = adj_list[i] if i < len(adj_list) and adj_list[i] is not None and math.isfinite(adj_list[i]) and adj_list[i] > 0 else c
            # 估算成交额(万本币/股*价)用于附图柱状图展示
            amt = round(float(v) * float(c) / 1e4, 1) if rec['market'] in ('HK', 'A') else round(float(v), 1)
            rows.append((dstr, float(c), float(adj), amt))
        rows.sort(key=lambda x: x[0])

        # 官方拆合股事件
        splits_raw = (j.get('events') or {}).get('splits') or {}
        splits = []
        for sv in splits_raw.values():
            sd = dt.datetime.fromtimestamp(sv['date'] + tz_off, tz=dt.timezone.utc).strftime('%Y-%m-%d')
            num_s = float(sv.get('numerator') or 1)
            den_s = float(sv.get('denominator') or 1)
            if num_s > 0 and den_s > 0 and abs(num_s / den_s - 1.0) > 1e-4:
                ratio_str = sv.get('splitRatio') or f'{num_s:g}:{den_s:g}'
                splits.append((sd, num_s / den_s, ratio_str))
        splits.sort(key=lambda x: x[0])
        return {'src': 'yahoo', 'rows': rows, 'splits': splits}
    except Exception:
        return None


def kline_sym_qq(rec):
    m, c = rec['market'], rec['code']
    if m == 'HK':
        return ['hk' + c], 'hkfqkline'
    if m == 'A':
        if c.startswith('6'):
            return ['sh' + c], 'fqkline'
        if c.startswith(('4', '8', '9')):
            return ['bj' + c], 'fqkline'
        return ['sz' + c], 'fqkline'
    return ['us' + c + '.OQ', 'us' + c + '.N', 'us' + c], 'usfqkline'


def fetch_kline_qq_paginated(rec):
    """腾讯K线分段抓取兜底 (按 2 年分段，突破单次 640 条上限，并对比 hfq/qfq 还原拆合股因子)"""
    syms, path = kline_sym_qq(rec)
    url = f'https://web.ifzq.gtimg.cn/appstock/app/{path}/get'
    ld = rec.get('listDate') or '2021-12-01'
    try:
        y0 = max(2021, int(ld[:4]))
    except Exception:
        y0 = 2021
    y1 = TODAY.year
    windows = []
    cur = y0
    while cur <= y1:
        end_y = min(cur + 1, y1)
        windows.append((f'{cur}-01-01', f'{end_y}-12-31'))
        cur = end_y + 1

    best_sym = None
    qfq_map = {}
    hfq_map = {}
    for s in syms:
        tmp_q = {}
        tmp_h = {}
        for beg, end in windows:
            for mode, target in [('qfq', tmp_q), ('hfq', tmp_h)]:
                try:
                    j = requests.get(url, params={'param': f'{s},day,{beg},{end},640,{mode}'}, headers=H, timeout=15).json()
                    d = (j.get('data') or {}).get(s, {})
                    rows = d.get(f'{mode}day') or d.get('day') or []
                    for x in rows:
                        if len(x) >= 3:
                            cl = float(x[2])
                            if cl > 0:
                                vol = float(x[5]) if len(x) > 5 and x[5] else 0.0
                                target[x[0]] = (cl, vol)
                except Exception:
                    pass
        if len(tmp_q) > len(qfq_map):
            best_sym = s
            qfq_map = tmp_q
            hfq_map = tmp_h
        if len(qfq_map) >= 30:
            break

    if not qfq_map:
        return None

    dates = sorted(qfq_map.keys())
    rows = []
    for d in dates:
        qc, qv = qfq_map[d]
        hc = hfq_map[d][0] if d in hfq_map else qc
        rows.append((d, qc, hc, round(qv, 1)))
    return {'src': 'qq', 'rows': rows, 'splits': []}


def fetch_kline_best(rec):
    data = fetch_kline_yahoo(rec)
    if data and data['rows']:
        return rec, data
    data = fetch_kline_qq_paginated(rec)
    if data and data['rows']:
        return rec, data
    return rec, None


def process_series(rec, data):
    """处理K线序列与拆合股/分红复权指标，严格校验基准日"""
    if not data or not data.get('rows'):
        return rec, None

    rows = data['rows']
    src = data['src']
    ld = rec.get('listDate') or ''
    idx = next((i for i, x in enumerate(rows) if x[0] >= ld), None) if ld else 0
    if idx is None:
        return rec, None
    hist_all = rows[idx:]
    if not hist_all:
        return rec, None

    # 校验基准日：首条K线距上市日期的日历天数
    first_bar_date = hist_all[0][0]
    day_gap = 0
    if ld:
        try:
            day_gap = (dt.date.fromisoformat(first_bar_date) - dt.date.fromisoformat(ld)).days
        except Exception:
            day_gap = 0
    base_ok = (day_gap <= 10)

    px = rec.get('issuePrice')
    cum_split = 1.0
    split_labels = []

    if src == 'yahoo':
        post_splits = []
        for sd, ratio, rstr in data.get('splits', []):
            # 只计入上市日之后发生的拆合股
            if not ld or sd > ld:
                post_splits.append((sd, ratio, rstr))
                cum_split *= ratio
                split_labels.append(f'{sd} {rstr}')
        # 校验 Yahoo 是否已将全部 splits 实际应用到 close[0] (防止个别近期合股/拆股未回溯到首日K线导致倍差)
        c0_chk = hist_all[0][1]
        if base_ok and px and px > 0 and post_splits and c0_chk > 0:
            raw_full = c0_chk * cum_split
            if raw_full < px * 0.22 or raw_full > px * 8.0:
                best_split = cum_split
                best_err = abs(math.log(max(raw_full, 1e-9) / px))
                # 尝试各前缀组合 (Yahoo 常遗漏最新一次拆合股的回溯)
                pref = 1.0
                cands = [1.0]
                for _, r_s, _ in post_splits:
                    pref *= r_s
                    cands.append(pref)
                for cs in cands:
                    rf = c0_chk * cs
                    err = abs(math.log(max(rf, 1e-9) / px))
                    if (0.25 * px <= rf <= 6.0 * px) and err < best_err - 0.5:
                        best_err = err
                        best_split = cs
                cum_split = best_split
        adj_issue = round(px / cum_split, 4) if (px and cum_split > 0) else px
        # 复权口径收益计算:
        #   Day 1: raw_first / issuePrice - 1 == close[0] / adj_issue - 1
        #   Day t: (1 + ret1) * (adjclose[t] / adjclose[0]) - 1 (同时计入拆合股与分红)
        #   若无完整首日K线 (base_ok=False): 仅按 split-adjusted close[-1] / adj_issue - 1 计算 retNow
        c0, a0 = hist_all[0][1], hist_all[0][2]
        c_last, a_last = hist_all[-1][1], hist_all[-1][2]
        raw_first = round(c0 * cum_split, 4)

        def ret_at_idx(i):
            ci, ai = hist_all[i][1], hist_all[i][2]
            if not px or px <= 0 or not adj_issue or adj_issue <= 0:
                return None
            # 优先使用 adjclose 计算含分红+拆合股的全收益；防止异常负值/零值
            if a0 > 0 and ai > 0:
                ratio_tr = (c0 / adj_issue) * (ai / a0)
                # 健全性校验: adjclose 比例不应与 split-adjusted 价格偏离超 5 倍(防止个别数据源异常分红)
                ratio_sp = ci / adj_issue
                if ratio_sp > 0 and 0.2 <= (ratio_tr / ratio_sp) <= 5.0:
                    return round((ratio_tr - 1.0) * 100.0, 2)
            return pct(ci, adj_issue)

        if base_ok:
            rec['firstClose'] = raw_first
            rec['ret1'] = pct(c0, adj_issue)
            rec['ret5'] = ret_at_idx(4) if len(hist_all) >= 5 else None
            rec['ret21'] = ret_at_idx(20) if len(hist_all) >= 21 else None
            rec['retNow'] = ret_at_idx(len(hist_all) - 1)
        else:
            rec['firstClose'] = None
            rec['ret1'] = None
            rec['ret5'] = None
            rec['ret21'] = None
            rec['retNow'] = pct(c_last, adj_issue)
    else:
        # Tencent fallback: rows[i] = (date, qfq_close, hfq_close, vol)
        q0, h0 = hist_all[0][1], hist_all[0][2]
        q_last, h_last = hist_all[-1][1], hist_all[-1][2]
        if base_ok and q0 > 0 and h0 > 0:
            cum_split = h0 / q0
            adj_issue = round(px / cum_split, 4) if px else px
            rec['firstClose'] = round(h0, 4)
            rec['ret1'] = pct(h0, px)
            rec['ret5'] = pct(hist_all[4][2], px) if len(hist_all) >= 5 else None
            rec['ret21'] = pct(hist_all[20][2], px) if len(hist_all) >= 21 else None
            rec['retNow'] = pct(h_last, px)
            if abs(cum_split - 1.0) > 0.05:
                split_labels.append(f'复权因子 {cum_split:.2f}×')
        else:
            adj_issue = px
            rec['firstClose'] = None
            rec['ret1'] = None
            rec['ret5'] = None
            rec['ret21'] = None
            rec['retNow'] = pct(q_last, px)

    rec['last'] = round(hist_all[-1][1], 4)
    rec['lastDate'] = hist_all[-1][0]
    rec['adjIssuePrice'] = adj_issue
    if abs(cum_split - 1.0) > 1e-3:
        rec['cumSplit'] = round(cum_split, 4)
        if split_labels:
            rec['splits'] = split_labels
    else:
        rec.pop('cumSplit', None)
        rec.pop('splits', None)

    if not base_ok:
        rec['histStartDate'] = first_bar_date
    else:
        rec.pop('histStartDate', None)

    # 仅在上市市值缺失时，使用前复权首尾价比例反推 (避免覆盖招股书核定市值)
    if (not rec.get('mcapListYi') or rec.get('mcapListYi') <= 0) and base_ok and rec.get('mcapNowYi') and hist_all[-1][1] > 0:
        rec['mcapListYi'] = round(rec['mcapNowYi'] * hist_all[0][1] / hist_all[-1][1], 4)

    # 上市前15日 sparkline (qfq 价格)
    pre = [[x[0], round(x[1], 4)] for x in hist_all[:15]]
    step = max(1, math.ceil(len(hist_all) / 280))
    hist = [
        [x[0], round(x[1], 4), round(x[3], 1)]
        for i, x in enumerate(hist_all)
        if i % step == 0 or i == len(hist_all) - 1
    ]
    return rec, {'pre': pre, 'hist': hist}


# ---------- 3. 港股/A股 增量新股发现 & subscribe.json 刷新 ----------
def parse_list_page(t):
    m = re.search(r'<table class="ns2 dataTable" style="width:100%;">(.*?)</table>', t, re.S)
    if not m:
        return []
    out = []
    for row in re.findall(r'<tr[^>]*>(.*?)</tr>', m.group(1), re.S):
        cells = [txt(c) for c in re.findall(r'<td[^>]*>(.*?)</td>', row, re.S)]
        if len(cells) < 13:
            continue
        code = re.search(r'(\d{5})\.HK', cells[1])
        if not code:
            continue
        out.append({
            'code': code.group(1),
            'name': cells[1].split(' ')[0] if cells[1] else '',
            'listDate': cells[2].replace('/', '-'),
            'offerPrice': num(cells[5]),
            'listPrice': num(cells[6]),
            'subscription': num(cells[7]),
            'winRate': cells[9]
        })
    return out


def fetch_new_hk(existing):
    found = []
    seen = set(existing)
    for page in range(1, 6):
        try:
            r = requests.get(
                f'https://www.aastocks.com/tc/stocks/market/ipo/listedipo.aspx?s=3&o=0&page={page}',
                headers=AH, timeout=20
            )
            rows = parse_list_page(r.text)
        except Exception:
            rows = []
        for x in rows:
            if x['code'] not in seen and x['listDate'] >= '2021-12-15':
                seen.add(x['code'])
                found.append(x)
        time.sleep(0.25)
    return found[:60]


def enrich_hk_detail(code):
    out = {}
    for sub, keys in [
        ('upcomingipo/company-summary', [('保薦人', 'sponsors'), ('包銷商', 'underwriters'), ('上市市值', 'mcapExact'), ('集資淨額', 'raiseNet'), ('行業', 'sectorRaw')]),
        ('upcomingipo/company-info', [('律師', 'lawyers'), ('核數師', 'auditor')])
    ]:
        try:
            t = requests.get(
                f'https://www.aastocks.com/tc/stocks/market/ipo/{sub}?symbol={code}',
                headers=AH, timeout=15
            ).text
            for lab, key in keys:
                m = re.search(r'>' + lab + r'</td>\s*<td[^>]*>(.*?)</td>', t, re.S)
                if not m:
                    continue
                v = txt(m.group(1))
                if key == 'mcapExact':
                    nums = re.findall(r'[\d,]+', v)
                    if nums:
                        out['mcapListYi'] = round(float(nums[0].replace(',', '')) / 1e8, 4)
                elif key == 'raiseNet':
                    nums = re.findall(r'[\d,.]+', v)
                    if nums:
                        val = float(nums[0].replace(',', ''))
                        if '百萬' in v:
                            out['raiseYi'] = round(val / 100.0, 4)
                        elif '億' in v:
                            out['raiseYi'] = round(val, 4)
                        elif val > 1e5:
                            out['raiseYi'] = round(val / 1e8, 4)
                elif key in ('sponsors', 'underwriters'):
                    out[key] = [z.strip(' 、') for z in re.split(r'\s{2,}|\s+/?\s+', v) if z.strip(' 、') and z.strip(' 、') != 'N/A']
                elif key == 'sectorRaw':
                    out['sectorRaw'] = v
                else:
                    names = [txt(z) for z in re.split(r'<br\s*/?>', m.group(1), flags=re.I)]
                    out[key] = [z for z in names if z and z != 'N/A'][:8]
        except Exception:
            pass
    return out


# ---------- 4. 官方解禁时间全量补齐 ----------
def _hk_get_stock_id(code):
    try:
        r = requests.get(
            'https://www1.hkexnews.hk/search/prefix.do',
            params=dict(callback='cb', lang='ZH', type='A', name=code, market='SEHK'),
            headers=AH, timeout=15
        ).text
        m = re.search(r'"stockId":(\d+)', r)
        return int(m.group(1)) if m else None
    except Exception:
        return None


def _hk_find_allotment_pdfs(code, stock_id, listing_iso):
    try:
        ld = dt.date.fromisoformat(listing_iso)
    except Exception:
        return []
    frm = (ld - dt.timedelta(days=20)).strftime('%Y%m%d')
    to = (ld + dt.timedelta(days=10)).strftime('%Y%m%d')
    for lang, kw in [('ZH', ('配發結果', '發售價及配發結果')), ('EN', ('Allotment Results', 'Offer Price and Allotment'))]:
        try:
            r = requests.get(
                'https://www1.hkexnews.hk/search/titleSearchServlet.do',
                headers=AH,
                params=dict(
                    sortDir=0, sortByOptions='DateTime', category=0, market='SEHK', stockId=stock_id,
                    documentType=-1, fromDate=frm, toDate=to, title='', searchType=0,
                    t1code=-2, t2Gcode=-2, t2code=-2, t3code=-2, lang=lang
                ),
                timeout=18
            ).json()
            rows = json.loads(r.get('result') or '[]')
            matches = []
            for row in rows:
                blob = (row.get('SHORT_TEXT') or '') + ' ' + (row.get('TITLE') or '')
                if any(k.lower() in blob.lower() for k in kw) and row.get('FILE_TYPE') == 'PDF':
                    matches.append('https://www1.hkexnews.hk' + row['FILE_LINK'])
            primary = [u for u in matches if not re.search(r'修訂|更正|補充|澄清|clarif|supplement', u, re.I)]
            secondary = [u for u in matches if u not in primary]
            if primary or secondary:
                return (primary + secondary)[:2]
        except Exception:
            pass
    return []


def _parse_dates_in_text(text):
    out = []
    for y, m, d in HK_DATE_RE.findall(text):
        try:
            out.append(dt.date(int(y), int(m), int(d)).isoformat())
        except Exception:
            pass
    for m in HK_EN_DATE_RE.finditer(text):
        try:
            if m.group(1):
                mo, dy, yr = MONTH_MAP[m.group(1).lower()], int(m.group(2)), int(m.group(3))
            else:
                dy, mo, yr = int(m.group(4)), MONTH_MAP[m.group(5).lower()], int(m.group(6))
            out.append(dt.date(yr, mo, dy).isoformat())
        except Exception:
            pass
    return sorted(set(out))


def parse_hk_allotment_lockup(code, list_date):
    """从港交所披露易配发结果 PDF 解析官方基石与老股东/控股股东禁售截止日"""
    if fitz is None:
        return None
    sid = _hk_get_stock_id(code)
    if not sid:
        return None
    pdfs = _hk_find_allotment_pdfs(code, sid, list_date)
    if not pdfs:
        return None

    try:
        ld = dt.date.fromisoformat(list_date)
    except Exception:
        return None
    min_d = (ld + dt.timedelta(days=60)).isoformat()
    max_d = (ld + dt.timedelta(days=1500)).isoformat()

    corner_dates = []
    holder_dates = []
    for url in pdfs:
        try:
            raw = requests.get(url, headers=AH, timeout=30).content
            doc = fitz.open(stream=raw, filetype='pdf')
            full_lines = []
            for pg in doc:
                t = pg.get_text('text')
                if any(k in t for k in ('禁售', '基石', '控股股東', '發售前投資者', '現有股東', 'Lock-up', 'Cornerstone', 'Controlling')):
                    full_lines.extend(t.splitlines())
            doc.close()
        except Exception:
            continue

        section = None
        for line in full_lines:
            s = line.strip()
            if not s:
                continue
            if re.search(r'^(基石投資者|基石投资者|Cornerstone\s+Investor)', s, re.I):
                section = 'corner'
            elif re.search(r'^(控股股東|控股股东|首次公開發售前投資者|首次公开发售前投资者|現有股東|现有股东|其他現有股東|Controlling\s+Shareholder|Pre-IPO\s+Investor|Existing\s+Shareholder)', s, re.I):
                section = 'holder'
            elif re.search(r'^(公眾持股量|公開持股量|全球發售的|Public\s+Float)', s, re.I):
                section = None

            if section:
                ds = [d for d in _parse_dates_in_text(s) if min_d <= d <= max_d]
                if ds:
                    if section == 'corner':
                        corner_dates.extend(ds)
                    else:
                        holder_dates.extend(ds)

        if corner_dates or holder_dates:
            break

    if not corner_dates and not holder_dates:
        return None

    res = {'source': '港交所披露易配发结果公告'}
    notes = []
    if corner_dates:
        end_c = min(corner_dates)
        res['lockupCorner'] = next_weekday(dt.date.fromisoformat(end_c) + dt.timedelta(days=1)).isoformat()
        notes.append(f'基石禁售至 {end_c}')
    if holder_dates:
        end_h = min(holder_dates)
        res['lockupHolder'] = next_weekday(dt.date.fromisoformat(end_h) + dt.timedelta(days=1)).isoformat()
        notes.append(f'控股/Pre-IPO股东禁售至 {end_h}')
    res['note'] = '；'.join(notes)
    return res


_LOCKUP_WORD = {
    'one': 1, 'two': 2, 'three': 3, 'four': 4, 'five': 5, 'six': 6, 'seven': 7,
    'eight': 8, 'nine': 9, 'ten': 10, 'twelve': 12, 'fifteen': 15, 'eighteen': 18
}


def _lockup_clean(t):
    return re.sub(r'\s+', ' ', html.unescape(re.sub('<[^>]+>', ' ', t)))


def _lockup_parse_days(t):
    t2 = _lockup_clean(t)
    durs = []
    for s in re.split(r'(?<=[.;])\s+(?=[A-Z])', t2):
        if not re.search(r'lock[\s\-]*up', s, re.I):
            continue
        pats = [
            r'(?:period of|for)\s+(?:up to\s+)?(\d{2,3})\s*(?:calendar\s+)?days?',
            r'(\d{2,3})\s*(?:calendar\s+)?days?\s+(?:immediately\s+)?(?:after|following)\s+(?:the\s+date\s+of\s+(?:this|the)\s+(?:final\s+)?prospectus|closing of this offering|the closing of this offering|the effective date)',
            r'(\d{2,3})[\s\-]*day\s+lock',
            r'period of (one|two|three|four|five|six|seven|eight|nine|ten|twelve|fifteen|eighteen)\s+months?',
            r'(one|two|three|four|five|six|seven|eight|nine|ten|twelve|fifteen|eighteen)\s+months?\s+(?:after|following)\s+(?:the\s+date\s+of\s+(?:this|the)\s+(?:final\s+)?prospectus|closing)'
        ]
        for p in pats:
            for m in re.finditer(p, s, re.I):
                d = int(m.group(1)) if m.group(1).isdigit() else _LOCKUP_WORD[m.group(1).lower()] * 30
                if 30 <= d <= 420:
                    durs.append(d)
    if not durs:
        return None
    c = {}
    for d in durs:
        c[d] = c.get(d, 0) + 1
    return max(c.items(), key=lambda x: x[1])[0]


def _sec_filings(cik):
    cf = os.path.join(TOOLS, 'sec_cache')
    os.makedirs(cf, exist_ok=True)
    p = os.path.join(cf, cik + '_filings.json')
    if os.path.exists(p):
        return load(p, [])
    j = requests.get(f'https://data.sec.gov/submissions/CIK{cik}.json', headers=SEC_H, timeout=25).json()
    out = []
    rec = j.get('filings', {}).get('recent', {})
    for i, f in enumerate(rec.get('form', [])):
        if f in ('424B4', '424B5', '424B3', 'F-1/A', 'S-1/A'):
            out.append((rec['filingDate'][i], rec['accessionNumber'][i], rec['primaryDocument'][i], f))
    save(p, out)
    return out


def _sec_efts_find(name, list_date):
    """当 ticker 已退市/更名不在 company_tickers.json 时，用 SEC EFTS 全文搜索 424B4"""
    try:
        ld = dt.date.fromisoformat(list_date)
        start = (ld - dt.timedelta(days=20)).isoformat()
        end = (ld + dt.timedelta(days=15)).isoformat()
        qname = re.sub(r'[,\.]|\b(inc|corp|corporation|ltd|limited|llc|plc|holdings|group|company|co)\b', '', name, flags=re.I).strip()
        if len(qname) < 3:
            return None
        r = requests.get(
            'https://efts.sec.gov/LATEST/search-index',
            params={'q': f'"{qname}" "lock-up"', 'forms': '424B4', 'dateRange': 'custom', 'startdt': start, 'enddt': end},
            headers=SEC_H, timeout=20
        ).json()
        hits = (r.get('hits') or {}).get('hits') or []
        if not hits:
            return None
        src = hits[0].get('_source') or {}
        ciks = src.get('ciks') or []
        adsh = src.get('adsh')
        fdate = src.get('file_date') or list_date
        fid = hits[0].get('_id', '')
        doc = fid.split(':')[1] if ':' in fid else ''
        if ciks and adsh and doc:
            return str(ciks[0]).zfill(10), fdate, adsh, doc
    except Exception:
        pass
    return None


def _us_lockup(r, ticker_map):
    cik = ticker_map.get(r['code'].upper())
    dtf = acc = doc = None
    if cik:
        try:
            fl = _sec_filings(cik)
            b4 = [x for x in fl if (len(x) < 4 or x[3] in ('424B4', '424B3'))]
            cand = [x for x in b4 if x[0] <= r['listDate']] or b4 or fl
            if cand:
                cand.sort(key=lambda x: x[0])
                pick = cand[-1]
                dtf, acc, doc = pick[0], pick[1], pick[2]
        except Exception:
            pass
    if not acc:
        ef = _sec_efts_find(r.get('name', ''), r.get('listDate', ''))
        if ef:
            cik, dtf, acc, doc = ef
    if not cik or not acc or not doc:
        return None
    key = acc.replace('-', '')
    url = f'https://www.sec.gov/Archives/edgar/data/{int(cik)}/{key}/{doc}'
    try:
        t = requests.get(url, headers=SEC_H, timeout=30).text
    except Exception:
        return None
    if len(t) < 3000:
        return None
    days = _lockup_parse_days(t)
    if not days:
        return None
    try:
        anchor = dtf or r['listDate']
        end = (dt.date.fromisoformat(anchor) + dt.timedelta(days=days)).isoformat()
    except Exception:
        return None
    return end, days, anchor


def sync_lockup(records):
    """官方解禁数据同步: WorkBuddy 解禁日历 -> 港交所披露易 PDF -> 东财 A股明细 -> SEC 424B4"""
    # 0) 清除无来源的旧推算值
    for r in records:
        if (r.get('lockupCorner') or r.get('lockupHolder')) and not r.get('lockupSource'):
            r['lockupCorner'] = None
            r['lockupHolder'] = None
        r.pop('lockupEst', None)

    # 1) WorkBuddy 解禁日历 (优先读本地仓库文件，速度快且最新)
    cal = load(os.path.join(REPO, 'lockup', 'data', 'lockup-data.json'))
    if not cal:
        try:
            cal = requests.get('https://kaizhu2.github.io/workbuddy/lockup/data/lockup-data.json', headers=AH, timeout=25).json()
        except Exception:
            cal = {}
    if cal:
        idx = {}
        for k, mkt in [('a', 'A'), ('hk', 'HK'), ('us', 'US')]:
            for e in cal.get(k, []):
                if e.get('est'):
                    continue
                idx.setdefault((mkt, e['code']), []).append(e)
        for r in records:
            es = idx.get((r['market'], r['code']))
            if not es:
                continue
            corner, holder, notes = [], [], []
            for e in es:
                cat = e.get('cat') or ''
                ck = e.get('catKey')
                if ck in ('ipo_corner', 'ipo_place') or (ck == 'mixed' and re.search(r'基石|战略配售|机构配售', cat)):
                    corner.append(e)
                elif ck in ('ipo_holder', 'mixed'):
                    holder.append(e)
                notes.append(f"{e.get('date')} {cat}")
            if corner or holder:
                if corner:
                    r['lockupCorner'] = min(e['date'] for e in corner if e.get('date'))
                if holder:
                    r['lockupHolder'] = min(e['date'] for e in holder if e.get('date'))
                r['lockupSource'] = 'WorkBuddy 解禁日历（官方披露/招股书核定）'
                r['lockupNote'] = '；'.join(notes[:2])
    n1 = sum(1 for r in records if r.get('lockupCorner') or r.get('lockupHolder'))

    # 2) 港股缺口: 港交所披露易配发结果公告 PDF (带本地缓存)
    hk_cache_path = os.path.join(TOOLS, 'hk_lockup_cache.json')
    hk_cache = load(hk_cache_path, {}) or {}
    hk_todo = [r for r in records if r['market'] == 'HK' and (not r.get('lockupCorner') or not r.get('lockupHolder'))]

    def _do_hk_lock(r):
        c = r['code']
        if c in hk_cache:
            return r, hk_cache[c]
        info = parse_hk_allotment_lockup(c, r.get('listDate', ''))
        return r, info

    if hk_todo:
        with ThreadPoolExecutor(max_workers=8) as ex:
            futs = [ex.submit(_do_hk_lock, r) for r in hk_todo]
            for f in as_completed(futs):
                r, info = f.result()
                if info:
                    hk_cache[r['code']] = info
                    if not r.get('lockupCorner') and info.get('lockupCorner'):
                        r['lockupCorner'] = info['lockupCorner']
                    if not r.get('lockupHolder') and info.get('lockupHolder'):
                        r['lockupHolder'] = info['lockupHolder']
                    if not r.get('lockupSource'):
                        r['lockupSource'] = info.get('source', '港交所披露易配发结果公告')
                    if info.get('note') and not r.get('lockupNote'):
                        r['lockupNote'] = info['note']
        save(hk_cache_path, hk_cache)
    n_hk = sum(1 for r in records if r['market'] == 'HK' and (r.get('lockupCorner') or r.get('lockupHolder')))

    # 3) A股缺口: 东方财富限售解禁明细 (补齐任意缺失一侧，含追加承诺限售)
    a_todo = [r for r in records if r['market'] == 'A' and (not r.get('lockupCorner') or not r.get('lockupHolder'))]

    def _do_a_lock(r):
        try:
            j = requests.get(
                'https://datacenter-web.eastmoney.com/api/data/v1/get',
                params={
                    'reportName': 'RPT_LIFT_STAGE', 'columns': 'ALL', 'source': 'WEB',
                    'client': 'WEB', 'pageNumber': 1, 'pageSize': 50,
                    'filter': f'(SECURITY_CODE="{r["code"]}")'
                },
                headers=EMH, timeout=18
            ).json()
            rows = (j.get('result') or {}).get('data') or []
            corner, holder, types = [], [], []
            for e in rows:
                ty = e.get('FREE_SHARES_TYPE') or ''
                dte = (e.get('FREE_DATE') or '')[:10]
                if not dte:
                    continue
                if '首发' in ty:
                    types.append(f'{dte} {ty}')
                    if any(k in ty for k in ('战略配售', '机构配售', '网下')):
                        corner.append(dte)
                    elif any(k in ty for k in ('原股东', '一般股份', '限售')):
                        holder.append(dte)
                elif '追加承诺' in ty:
                    types.append(f'{dte} {ty}')
                    holder.append(dte)
            return r, (min(corner) if corner else None, min(holder) if holder else None, sorted(set(types))[:2])
        except Exception:
            return r, (None, None, [])

    if a_todo:
        with ThreadPoolExecutor(max_workers=10) as ex:
            for f in as_completed([ex.submit(_do_a_lock, r) for r in a_todo]):
                r, (c_d, h_d, tys) = f.result()
                changed = False
                if not r.get('lockupCorner') and c_d:
                    r['lockupCorner'] = c_d
                    changed = True
                if not r.get('lockupHolder') and h_d:
                    r['lockupHolder'] = h_d
                    changed = True
                if changed:
                    r['lockupSource'] = r.get('lockupSource') or '东方财富限售解禁明细（IPO 相关批次）'
                    if tys:
                        r['lockupNote'] = '；'.join(tys)
    n_a = sum(1 for r in records if r['market'] == 'A' and (r.get('lockupCorner') or r.get('lockupHolder')))

    # 4) 美股缺口: SEC 424B4 / EFTS 招股书 lock-up 条款
    us_todo = [r for r in records if r['market'] == 'US' and not r.get('lockupCorner') and not r.get('lockupHolder')]
    if us_todo:
        try:
            ticker_map = {
                v['ticker'].upper(): str(v['cik_str']).zfill(10)
                for v in requests.get('https://www.sec.gov/files/company_tickers.json', headers=SEC_H, timeout=25).json().values()
            }
        except Exception:
            ticker_map = {}
        # SEC 限速 10 req/s，使用 4 并发稳妥运行
        with ThreadPoolExecutor(max_workers=4) as ex:
            futs = {ex.submit(_us_lockup, r, ticker_map): r for r in us_todo}
            for f in as_completed(futs):
                r = futs[f]
                try:
                    info = f.result()
                except Exception:
                    info = None
                if info:
                    end, days, anchor = info
                    r['lockupCorner'] = end
                    r['lockupHolder'] = end
                    r['lockupSource'] = f'SEC 424B4 招股书（{anchor} + {days} 天）'
                    r['lockupNote'] = f'招股书 lock-up 条款：{days} 天'
    n_us = sum(1 for r in records if r['market'] == 'US' and (r.get('lockupCorner') or r.get('lockupHolder')))
    print(f'lockup sync: cal={n1} | HK={n_hk} A={n_a} US={n_us}', file=sys.stderr, flush=True)


_SPAC_NAME = re.compile(r'\b(acquisition corp|acquisition corporation|acquisition company|blank check|special purpose acquisition)\b', re.I)


def filter_spacs(us_records):
    codes = []
    for r in us_records:
        if _SPAC_NAME.search(r.get('name', '')):
            codes.append(r['code'])
    return codes


def refresh_subscribe_status(records):
    """刷新 subscribe.json 中已上市标的的状态与发行价"""
    sub_path = os.path.join(DATA, 'subscribe.json')
    subs = load(sub_path, []) or []
    rec_map = {(r['market'], r['code']): r for r in records}
    changed = False
    for s in subs:
        r = rec_map.get((s.get('market'), s.get('code')))
        if r:
            if s.get('status') != '已上市':
                s['status'] = '已上市'
                changed = True
            if not s.get('issuePrice') and r.get('issuePrice'):
                s['issuePrice'] = r['issuePrice']
                changed = True
            if not s.get('subscription') and r.get('subscription'):
                s['subscription'] = r['subscription']
                changed = True
            if not s.get('mcapListYi') and r.get('mcapListYi'):
                s['mcapListYi'] = r['mcapListYi']
                changed = True
    if changed:
        save(sub_path, subs, pretty=True)


def main():
    t_start = time.time()
    ipo_path = os.path.join(DATA, 'ipo.json')
    records = load(ipo_path, [])
    fx = load_l1_fx()
    print(f'IPO records: {len(records)}, FX={fx}', file=sys.stderr, flush=True)

    # 1) 增量发现港股新上市 IPO
    existing_hk = set(r['code'] for r in records if r['market'] == 'HK')
    newhk = fetch_new_hk(existing_hk)
    print(f'new HK candidates: {len(newhk)}', file=sys.stderr, flush=True)
    for x in newhk:
        d = enrich_hk_detail(x['code'])
        rec = {
            'market': 'HK', 'code': x['code'], 'name': x['name'], 'sector': '其他',
            'listDate': x['listDate'], 'issuePrice': x['offerPrice'] or x['listPrice'],
            'subscription': x['subscription'], 'winRate': x['winRate'],
            'mcapListYi': d.get('mcapListYi'), 'raiseYi': d.get('raiseYi'),
            'sponsors': d.get('sponsors') or [], 'underwriters': d.get('underwriters') or [],
            'lawyers': d.get('lawyers') or [], 'auditor': d.get('auditor') or [],
            'source': 'AAStocks 新增IPO',
            'lockupCorner': None, 'lockupHolder': None
        }
        records.append(rec)

    # 2) 刷新 A 股认购倍数/保荐人/承销商/行业 + 增量发现新上市 A 股
    try:
        eu = 'https://datacenter-web.eastmoney.com/api/data/v1/get'
        basep = {
            'reportName': 'RPTA_APP_IPOAPPLY', 'columns': 'ALL',
            'sortColumns': 'LISTING_DATE,SECURITY_CODE', 'sortTypes': '-1,-1',
            'source': 'WEB', 'client': 'WEB',
            'filter': '(LISTING_DATE>=\'2021-12-01\')(TRADE_MARKET_CODE!="069001017")'
        }
        j = requests.get(eu, params={**basep, 'pageNumber': 1, 'pageSize': 500}, headers=EMH, timeout=25).json()
        pages = (j.get('result') or {}).get('pages', 1)
        emap = {}
        for pg in range(1, pages + 1):
            jj = j if pg == 1 else requests.get(eu, params={**basep, 'pageNumber': pg, 'pageSize': 500}, headers=EMH, timeout=25).json()
            for row in (jj.get('result') or {}).get('data') or []:
                emap[row['SECURITY_CODE']] = row

        def split_org(v):
            return [x.strip() for x in re.split(r'[,，、;；]', str(v)) if x.strip()] if v else []

        existing_a = set(r['code'] for r in records if r['market'] == 'A')
        acnt = 0
        new_a = 0
        for r in records:
            if r['market'] != 'A' or r['code'] not in emap:
                continue
            e = emap[r['code']]
            acnt += 1
            try:
                v = float(e.get('ONLINE_ES_MULTIPLE'))
                if v > 0:
                    r['subscription'] = round(v, 2)
            except Exception:
                pass
            if split_org(e.get('RECOMMEND_ORG')):
                r['sponsors'] = split_org(e['RECOMMEND_ORG'])
            if split_org(e.get('UNDERWRITER_ORG')):
                r['underwriters'] = split_org(e['UNDERWRITER_ORG'])
            if e.get('INDUSTRY_NAME'):
                r['csrcIndustry'] = e['INDUSTRY_NAME']
            if e.get('MAIN_BUSINESS'):
                r['mainBusiness'] = e['MAIN_BUSINESS']
            r['subSource'] = '东方财富打新收益率(网上超额认购倍数)'

        # 补充新上市 A 股 (近 30 天内已上市但尚未入库)
        cut_a = (TODAY - dt.timedelta(days=45)).isoformat()
        for code, e in emap.items():
            ld = (e.get('LISTING_DATE') or '')[:10]
            ipx = num(e.get('ISSUE_PRICE'))
            if code not in existing_a and ld and cut_a <= ld <= TODAY.isoformat() and ipx and ipx > 0:
                if not code.startswith(('0', '3', '6')):
                    continue
                raise_yi = round(float(e['TOTAL_RAISE_FUNDS']) / 1e8, 4) if e.get('TOTAL_RAISE_FUNDS') else None
                records.append({
                    'market': 'A', 'code': code, 'name': e.get('SECURITY_NAME') or code,
                    'sector': '工业', 'csrcIndustry': e.get('INDUSTRY_NAME') or '',
                    'listDate': ld, 'issuePrice': ipx,
                    'subscription': round(float(e['ONLINE_ES_MULTIPLE']), 2) if e.get('ONLINE_ES_MULTIPLE') else None,
                    'raiseYi': raise_yi, 'mcapListYi': None, 'mcapNowYi': None,
                    'sponsors': split_org(e.get('RECOMMEND_ORG')),
                    'underwriters': split_org(e.get('UNDERWRITER_ORG')),
                    'lawyers': [], 'auditor': [],
                    'source': '东方财富新股首发(增量)', 'lockupCorner': None, 'lockupHolder': None
                })
                new_a += 1
        print(f'A-share refreshed={acnt}, new={new_a}', file=sys.stderr, flush=True)
    except Exception as ex:
        print('A-share EM refresh failed:', str(ex)[:120], file=sys.stderr, flush=True)

    # 3) 刷新实时行情与总市值
    q_ok = 0
    with ThreadPoolExecutor(max_workers=16) as ex:
        futs = [ex.submit(fetch_quote, r) for r in records]
        for f in as_completed(futs):
            r, q = f.result()
            if q:
                r.update(q)
                q_ok += 1
    print(f'quotes refreshed: {q_ok}/{len(records)}', file=sys.stderr, flush=True)

    # 4) 刷新全周期 K 线 + 精确拆合股/分红复权指标
    series = {}
    with ThreadPoolExecutor(max_workers=16) as ex:
        futs = [ex.submit(fetch_kline_best, r) for r in records]
        for f in as_completed(futs):
            r, data = f.result()
            r, s = process_series(r, data)
            if s:
                series[r['market'] + '|' + r['code']] = s
    print(f'series rebuilt: {len(series)}/{len(records)}', file=sys.stderr, flush=True)

    # 5) 补齐缺失港股律师团 (仅对缺失项并发刷新，修复原 as_completed zip 错位 bug)
    hk_miss_law = [r for r in records if r['market'] == 'HK' and not r.get('lawyers')]

    def refresh_lawyer(r):
        try:
            t = requests.get(
                f'https://www.aastocks.com/tc/stocks/market/ipo/upcomingipo/company-info?symbol={r["code"]}',
                headers=AH, timeout=15
            ).text
            m = re.search(r'>律師</td>\s*<td[^>]*>(.*?)</td>', t, re.S)
            if m:
                names = [txt(x) for x in re.split(r'<br\s*/?>', m.group(1), flags=re.I)]
                names = [z for z in names if z and z != 'N/A']
                if names:
                    r['lawyers'] = names[:8]
        except Exception:
            pass
        return r

    if hk_miss_law:
        with ThreadPoolExecutor(max_workers=8) as ex:
            list(ex.map(refresh_lawyer, hk_miss_law))
        print(f'missing HK lawyers refreshed: {len(hk_miss_law)}', file=sys.stderr, flush=True)

    # 6) 统一 L1 汇率折算人民币市值
    for r in records:
        rate = fx[r['market']]
        r['mcapNowCnyYi'] = round((r.get('mcapNowYi') or 0) * rate, 2) if r.get('mcapNowYi') else None
        r['mcapListCnyYi'] = round((r.get('mcapListYi') or 0) * rate, 2) if r.get('mcapListYi') else None

    # 7) 美股 SPAC 过滤
    drop = set(filter_spacs([r for r in records if r['market'] == 'US']))
    if drop:
        records = [r for r in records if not (r['market'] == 'US' and r['code'] in drop)]
        print('SPAC removed:', sorted(drop), file=sys.stderr, flush=True)

    # 8) 官方解禁时间全量同步
    try:
        sync_lockup(records)
    except Exception as ex:
        print('lockup sync failed:', str(ex)[:150], file=sys.stderr, flush=True)

    # 9) 清洗与落盘 ipo.json + series_*.json (修复原 k in series 键名不匹配 bug!)
    records = [r for r in records if r.get('issuePrice') and r.get('listDate')]
    save(ipo_path, records)

    for mkt in ['HK', 'A', 'US']:
        p = os.path.join(DATA, f'series_{mkt}.json')
        s = load(p, {}) or {}
        valid_codes = set()
        for r in records:
            if r['market'] == mkt:
                k = r['code']
                valid_codes.add(k)
                full_k = mkt + '|' + k
                if full_k in series:
                    s[k] = series[full_k]
        # 清理已剔除标的的冗余序列
        s = {k: v for k, v in s.items() if k in valid_codes}
        save(p, s)

    # 10) 刷新 subscribe.json 状态
    refresh_subscribe_status(records)

    # 11) 生成 IPO/data/meta.json (供前端动态读取基准日/汇率/覆盖率)
    all_last_dates = [r['lastDate'] for r in records if r.get('lastDate')]
    all_list_dates = [r['listDate'] for r in records if r.get('listDate')]
    as_of = max(all_last_dates) if all_last_dates else TODAY.isoformat()
    meta = {
        'asOf': as_of,
        'updatedAt': dt.datetime.now(dt.timezone(dt.timedelta(hours=8))).strftime('%Y-%m-%d %H:%M'),
        'dateMin': min(all_list_dates) if all_list_dates else '2021-12-15',
        'dateMax': max(all_list_dates) if all_list_dates else as_of,
        'fx': {'HKDCNY': fx['HK'], 'USDCNY': fx['US'], 'asof': fx['asof']},
        'counts': {m: sum(1 for r in records if r['market'] == m) for m in ('HK', 'A', 'US')},
        'splitAdjustedCount': sum(1 for r in records if r.get('cumSplit')),
        'lockupCoverage': {
            m: {
                'total': sum(1 for r in records if r['market'] == m),
                'withAny': sum(1 for r in records if r['market'] == m and (r.get('lockupCorner') or r.get('lockupHolder'))),
                'withCorner': sum(1 for r in records if r['market'] == m and r.get('lockupCorner')),
                'withHolder': sum(1 for r in records if r['market'] == m and r.get('lockupHolder')),
            }
            for m in ('HK', 'A', 'US')
        }
    }
    save(os.path.join(DATA, 'meta.json'), meta, pretty=True)

    # 12) 更新根目录 updates.json (北京时间)
    upd = os.path.join(REPO, 'updates.json')
    if os.path.exists(upd):
        try:
            u = load(upd)
            u.setdefault('items', {})['ipo'] = meta['updatedAt']
            save(upd, u, pretty=True)
        except Exception:
            pass

    elapsed = round(time.time() - t_start, 1)
    print(f'done in {elapsed}s: {len(records)} IPOs, {len(series)} series, splits={meta["splitAdjustedCount"]}', file=sys.stderr, flush=True)


if __name__ == '__main__':
    main()
