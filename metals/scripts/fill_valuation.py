#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""补齐个股透视/估值表的缺失字段。

1) 用腾讯行情刷新全部标的的 PB / PE(TTM) / 总市值，写入 stockview.json 与 market.json(quotes)。
   - A股:  PB=idx46, PE=idx39, 总市值=idx45
   - 港股/美股: PB=idx43, PE=idx39, 总市值=idx45
2) 补齐 ntm.json 中缺失的 NTM PE：
   - 港股：stockanalysis.com/quote/hkg/{code}/statistics/ Forward PE
   - 美股：stockanalysis.com/stocks/{ticker}/statistics/ Forward PE
   - A股：东财 F10 一致预期（无覆盖则标记 fallback_ttm，以 TTM 替代并明示）
3) Ivanhoe(IVPAF)：腾讯报价补现价/PE/PB，NTM 用 TSX 同一标的 IVN 的 Forward PE。

输出：
  data/stockview.json  (pb/pe_ttm/mcap 刷新)
  data/market.json     (quotes 增加 pb 字段)
  data/ntm.json        (缺失项补齐，带 source/method/fallback 标记)
"""
import json, os, re, time, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
D = os.path.normpath(os.path.join(HERE, '..', 'data'))
UA = {'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36'}
ASOF = '2026-12-13'


def get(url, decode='utf-8', tries=3, headers=None):
    h = dict(UA)
    if headers:
        h.update(headers)
    for i in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=h), timeout=25) as r:
                return r.read().decode(decode, 'ignore')
        except Exception as e:
            if i == tries - 1:
                print('  FAIL', url[:70], repr(e)[:50])
                return None
            time.sleep(1 + i)


def num(x):
    try:
        v = float(x)
        return v
    except Exception:
        return None


# ---------- 1. 行情刷新 ----------
def refresh_quotes():
    svp = os.path.join(D, 'stockview.json')
    data = json.load(open(svp, encoding='utf-8'))
    st = data['stocks']
    mk0 = json.load(open(os.path.join(D, 'market.json'), encoding='utf-8'))
    syms = list(dict.fromkeys(list(st.keys()) + list(mk0.get('quotes', {}).keys())))
    got = {}
    for i in range(0, len(syms), 30):
        chunk = syms[i:i + 30]
        t = get('https://qt.gtimg.cn/q=' + ','.join(chunk), decode='gbk')
        if not t:
            continue
        for line in t.split('\n'):
            m = re.match(r'v_([A-Za-z0-9._]+)="([^"]*)"', line.strip())
            if not m:
                continue
            f = m.group(2).split('~')
            if len(f) < 47:
                continue
            px = num(f[3])
            if not px or px <= 0:
                continue
            is_a = m.group(1)[:2] in ('sh', 'sz')
            pb = num(f[46]) if is_a else num(f[43])
            if pb is None or pb <= 0:
                pb = num(f[43]) if is_a else num(f[46])
            got[m.group(1)] = {'px': px, 'pe_ttm': num(f[39]), 'pb': pb, 'mcap': num(f[45])}
        time.sleep(0.2)

    for tx, rec in got.items():
        if tx not in st:
            continue
        st[tx]['px'] = rec['px']
        st[tx]['pe_ttm'] = rec['pe_ttm']
        if rec['pb'] is not None:
            st[tx]['pb'] = rec['pb']
        if rec['mcap']:
            st[tx]['mcap'] = rec['mcap']
    json.dump(data, open(svp, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))

    # market.json quotes: 增加 pb（A股原 mcap 字段实为 PB，统一到 pb）
    mkp = os.path.join(D, 'market.json')
    mk = json.load(open(mkp, encoding='utf-8'))
    q = mk.get('quotes', {})
    n = 0
    for tx, rec in got.items():
        if tx not in q:
            continue
        old = q[tx]
        old_pb = old.get('mcap') if tx[:2] in ('sh', 'sz') else old.get('pb')
        pb = rec['pb'] if rec['pb'] is not None else old_pb
        if pb is not None:
            old['pb'] = pb
            n += 1
    json.dump(mk, open(mkp, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print('行情刷新 %d 条，quotes 补 PB %d 条' % (len(got), n))
    return got


# ---------- 2. stockanalysis Forward PE ----------
def sa_forward_pe(url):
    t = get(url, headers={'Referer': 'https://stockanalysis.com/'})
    if not t:
        return None
    i = t.find('>Forward PE<')
    if i < 0:
        i = t.find('Forward PE')
    if i < 0:
        return None
    seg = t[i:i + 500]
    tds = re.findall(r'<td[^>]*>(.*?)</td>', seg, re.S)
    for x in tds:
        v = re.sub(r'<[^>]+>', '', x).strip().replace(',', '')
        if re.fullmatch(r'-?\d+(\.\d+)?', v):
            f = float(v)
            if f > 0:
                return f
    return None


def sa_pb(url):
    t = get(url, headers={'Referer': 'https://stockanalysis.com/'})
    if not t:
        return None
    i = t.find('>PB Ratio<')
    seg = t[i:i + 400] if i >= 0 else ''
    for x in re.findall(r'<td[^>]*>(.*?)</td>', seg, re.S):
        v = re.sub(r'<[^>]+>', '', x).strip().replace(',', '')
        if re.fullmatch(r'-?\d+(\.\d+)?', v):
            return float(v)
    return None


# ---------- 3. A 股一致预期 ----------
def em_forecast_eps(code):
    """返回 (2027E 均值EPS, 机构数) 或 (None, 0)。"""
    url = 'https://emweb.securities.eastmoney.com/PC_HSF10/ProfitForecast/PageAjax?code=%s' % code
    t = get(url, headers={'Referer': 'https://emweb.securities.eastmoney.com/'})
    if not t:
        return None, 0
    try:
        d = json.loads(t)
    except Exception:
        return None, 0
    best = None
    for row in d.get('yctj_chart', []):
        if str(row.get('YEAR')) in ('2027', '2028') and row.get('EPS'):
            best = float(row['EPS'])
    return best, len(d.get('pjtj', []))


def main():
    got = refresh_quotes()
    sv = json.load(open(os.path.join(D, 'stockview.json'), encoding='utf-8'))['stocks']
    ntm = json.load(open(os.path.join(D, 'ntm.json'), encoding='utf-8'))

    # 目标：当前缺失 NTM 的标的
    targets = []
    for tx, s in sv.items():
        have = None
        for g in ('a', 'us', 'hk'):
            if tx in ntm.get(g, {}) and ntm[g][tx].get('ntm_pe'):
                have = ntm[g][tx]['ntm_pe']
        if have is None:
            targets.append(tx)

    print('缺失 NTM 标的:', len(targets))
    filled = 0
    for tx in targets:
        s = sv[tx]
        nm = s['name']
        mkt = s.get('mkt')
        rec = None
        if mkt == 'HK':
            code = tx[2:].lstrip('0')
            fpe = sa_forward_pe('https://stockanalysis.com/quote/hkg/%s/statistics/' % code)
            if fpe:
                rec = {'ntm_pe': round(fpe, 2), 'source': 'stockanalysis.com Forward PE (HKG)',
                       'method': 'H股一致预期直接取用', 'asof': ASOF}
        elif mkt == 'US':
            tick = tx[2:].lower()
            fpe = sa_forward_pe('https://stockanalysis.com/stocks/%s/statistics/' % tick)
            if not fpe and tx == 'usIVPAF':
                fpe = sa_forward_pe('https://stockanalysis.com/quote/tsx/IVN/statistics/')
                if fpe:
                    rec = {'ntm_pe': round(fpe, 2), 'source': 'stockanalysis.com Forward PE (TSX:IVN 同一标的)',
                           'method': 'TSX 主上市地一致预期', 'asof': ASOF}
            if fpe and not rec:
                rec = {'ntm_pe': round(fpe, 2), 'source': 'stockanalysis.com Forward PE (US)',
                       'method': '美股一致预期直接取用', 'asof': ASOF}
        elif mkt == 'A':
            code = ('SH' if tx.startswith('sh') else 'SZ') + tx[2:]
            eps, orgs = em_forecast_eps(code)
            px = s.get('px')
            if eps and px:
                rec = {'ntm_pe': round(px / eps, 2), 'source': '东方财富F10一致预期EPS',
                       'method': '2027E一致预期EPS', 'orgs': orgs, 'eps': eps, 'asof': ASOF}

        if rec is None:
            # 无一致预期：以 TTM 替代并明示
            ttm = s.get('pe_ttm')
            if ttm and ttm > 0:
                rec = {'ntm_pe': round(ttm, 2), 'fallback_ttm': True,
                       'source': '无一致预期覆盖，以 PE(TTM) 替代', 'method': 'TTM fallback', 'asof': ASOF}
        if rec:
            grp = {'A': 'a', 'US': 'us', 'HK': 'hk'}[mkt]
            ntm.setdefault(grp, {})[tx] = rec
            filled += 1
            print('  +', nm, tx, rec['ntm_pe'], '|', rec['source'][:36])
        else:
            print('  - 仍缺失', nm, tx)

    # Ivanhoe 行情兜底（腾讯报价已刷新，确认写回）
    if 'usIVPAF' in sv and not sv['usIVPAF'].get('px'):
        q = got.get('usIVPAF')
        if q:
            sv['usIVPAF'].update({'px': q['px'], 'pe_ttm': q['pe_ttm'], 'pb': q['pb'], 'mcap': q['mcap']})

    ntm['meta']['asof'] = ASOF
    ntm['meta']['fill_note'] = '港股纯H股/无覆盖标的：stockanalysis Forward PE；无任何一致预期者以 PE(TTM) 替代并标注 fallback_ttm。'
    json.dump(ntm, open(os.path.join(D, 'ntm.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    data['stocks'] = sv
    data.setdefault('meta', {})['asof'] = ASOF
    json.dump(data, open(os.path.join(D, 'stockview.json'), 'w', encoding='utf-8'),
              ensure_ascii=False, separators=(',', ':'))
    print('NTM 补齐 %d 个' % filled)


if __name__ == '__main__':
    main()
