#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""补全 NTM PE: 美股 forward PE (stockanalysis.com) + 港股(A+H一致预期换算/纯H用forward估计)
合并进 data/ntm.json
"""
import json, os, re, time, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
D = os.path.normpath(os.path.join(HERE, '..', 'data'))
MARKET = json.load(open(os.path.join(D, 'market.json'), encoding='utf-8'))
Q = MARKET['quotes']
ntm = json.load(open(os.path.join(D, 'ntm.json'), encoding='utf-8'))

UA = {'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)'}

def fetch_us_fpe(ticker):
    url = 'https://stockanalysis.com/stocks/%s/statistics/' % ticker.lower()
    for a in range(2):
        try:
            req = urllib.request.Request(url, headers=UA)
            html = urllib.request.urlopen(req, timeout=20).read().decode('utf-8', 'ignore')
            m = re.search(r'forward PE ratio is (\d+(?:\.\d+)?)', html)
            if m:
                return round(float(m.group(1)), 2)
            m2 = re.search(r'Forward PE[\s\S]{0,400}?([\d]+\.[\d]+)x', html)
            if m2:
                return round(float(m2.group(1)), 2)
            return None
        except Exception as e:
            if a == 1: print('US ERR', ticker, str(e)[:40], flush=True)
            time.sleep(0.5)
    return None

# 美股 ticker 映射: tx -> stockanalysis ticker
US_MAP = {
    'usNEM':'NEM','usB':'B','usAEM':'AEM','usFNV':'FNV',
    'usFCX':'FCX','usSCCO':'SCCO','usIVPAF':None,
    'usAA':'AA','usRIO':'RIO',
    'usALB':'ALB','usSQM':'SQM',
    'usMP':'MP',
}
print('=== US forward PE ===', flush=True)
us = {}
for tx, tk in US_MAP.items():
    if not tk: continue
    fpe = fetch_us_fpe(tk)
    us[tx] = fpe
    print(tx, tk, fpe, flush=True)
    time.sleep(0.2)

# 港股: A+H 两地上市, 用 A股 NTM EPS(人民币) 与 现价(港元) 计算
# NTM_PE_H = H股港元价 / (ntm_eps_CNY * HKD_CNY)  ; HKD/CNY≈0.92, 即 eps_CNY/hkd_cny = eps_HKD... 
# 正确: EPS是人民币, H股价是港元。PE = 价格/每股盈利, 需同币种。
# PE_H = (H股价港元 * 0.92 换算成人民币) / eps_CNY
def _load_l1_hkdcny(default=0.8559):
    try:
        _p = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'shared', 'l1-governance.json')
        return float(json.load(open(_p, encoding='utf-8')).get('fx', {}).get('HKDCNY') or default)
    except Exception:
        return default
HKD_CNY = _load_l1_hkdcny()
AH_MAP = {
    'hk02899':'sh601899','hk01787':'sh600547','hk03993':'sh603993',
    'hk00358':'sh600362','hk02600':'sh601600','hk01378':None,
    'hk01772':'sz002460','hk09696':'sz002466','hk06680':'sz300748',
    'hk01818':None,'hk02099':None,'hk01258':None,
}
print('=== HK NTM PE (A/H换算) ===', flush=True)
hk = {}
for htx, atx in AH_MAP.items():
    d = Q.get(htx, {})
    px_hkd = d.get('px')
    if atx and atx in ntm['a'] and ntm['a'][atx].get('ntm_eps') and px_hkd:
        eps_cny = ntm['a'][atx]['ntm_eps']
        pe = round((px_hkd * HKD_CNY) / eps_cny, 2)
        hk[htx] = {'ntm_pe': pe, 'method': 'A/H一致预期换算', 'eps_cny': eps_cny,
                   'note': 'H股价×0.92(港元兑人民币)/A股2027E一致预期EPS。同一公司盈利共享,仅币种换算。'}
        print(htx, 'PE=', pe, 'from', atx, flush=True)
    else:
        hk[htx] = {'ntm_pe': None, 'method': '纯H股/无A股对应',
                   'note': '无对应A股一致预期,且公开源缺少一致预期EPS;PE留空不以TTM充当NTM。'}
        print(htx, 'no anchor', flush=True)

ntm['us'] = {tx: {'ntm_pe': v, 'source': 'stockanalysis.com forward PE', 'asof':'2026-12-13',
                  'note': '分析师一致预期未来12个月PE(Forward/NTM)。'} for tx,v in us.items()}
ntm['hk'] = hk
ntm['meta']['hk_us_note'] = '美股:stockanalysis.com Forward PE(真实一致预期);港股A+H:A股2027E一致预期EPS换算;纯H股无可靠一致预期则留空。'
json.dump(ntm, open(os.path.join(D,'ntm.json'),'w',encoding='utf-8'), ensure_ascii=False, separators=(',',':'))
print('DONE. A=%d US=%d HK=%d' % (len(ntm['a']), sum(1 for v in us.values() if v), sum(1 for v in hk.values() if v.get('ntm_pe'))), flush=True)
