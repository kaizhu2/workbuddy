#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""业务分部 / 核心KPI 抓取公共库。

数据源（全部为公开接口，无需鉴权）：
  1) 东方财富 datacenter F10   财报 / 主营构成 / 公司概况 / 财务指标（A / 港 / 美股）
  2) 东方财富 push2 clist      板块与指数成分（沪深300 / 创业板指 / 港股通）
  3) 腾讯 qt.gtimg.cn          实时行情（价格 / 市值 / 涨跌）
  4) frankfurter.dev           CNY / HKD / USD 汇率
"""
import json
import re
import time
import urllib.parse
import urllib.request

UA = {'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36'}
EM = 'https://datacenter-web.eastmoney.com/api/data/v1/get'
CLIST = 'https://push2his.eastmoney.com/api/qt/clist/get'
TXQ = 'https://qt.gtimg.cn/q='
FX_URL = 'https://api.frankfurter.dev/v1/latest?base=USD&symbols=CNY,HKD'

_last_call = [0.0]


def _sleep_rate(min_gap=0.22):
    gap = time.time() - _last_call[0]
    if gap < min_gap:
        time.sleep(min_gap - gap)
    _last_call[0] = time.time()


def http_text(url, timeout=25, tries=3, headers=None, encoding='utf-8'):
    """带重试的 GET，返回文本；连续失败抛出最后异常。"""
    hdrs = dict(UA)
    if headers:
        hdrs.update(headers)
    last = None
    for i in range(tries):
        try:
            _sleep_rate()
            req = urllib.request.Request(url, headers=hdrs)
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return r.read().decode(encoding, 'ignore')
        except Exception as e:  # noqa: BLE001
            last = e
            time.sleep(min(6.0, 0.8 * (2 ** i)))
    raise last if last else RuntimeError('http failed')


def http_json(url, timeout=25, tries=3, headers=None):
    return json.loads(http_text(url, timeout=timeout, tries=tries, headers=headers))


def em_get(report, filt, columns='ALL', page_size=500, source='F10', sort='REPORT_DATE',
           page=1, timeout=25, tries=4):
    """东方财富 datacenter F10 查询。限流（服务器繁忙）/ 5xx / 超时退避重试。"""
    params = {
        'reportName': report, 'columns': columns, 'pageSize': str(page_size),
        'pageNumber': str(page), 'source': source, 'client': 'PC',
    }
    if sort:
        params['sortColumns'] = sort
        params['sortTypes'] = '-1'
    if filt:
        params['filter'] = filt
    url = EM + '?' + urllib.parse.urlencode(params)
    last_msg = None
    i = 0
    while i < tries:
        txt = http_text(url, timeout=timeout, tries=1)
        try:
            j = json.loads(txt)
        except ValueError:
            last_msg = 'bad json'
            time.sleep(min(8.0, 1.5 * (2 ** i)))
            i += 1
            continue
        msg = str(j.get('message') or '')
        # 明确的限流 / 空响应：退避重试（数据确实为空时最终会返回空列表）
        if not j.get('result') and any(k in msg for k in ('繁忙', '频繁', '限流', '稍后再试')):
            last_msg = msg
            # 最后一轮：去掉排序参数再试（带 REPORT_DATE 排序的查询更易触发限流）
            if i >= tries - 1 and 'sortColumns' in params:
                params.pop('sortColumns')
                params.pop('sortTypes', None)
                url = EM + '?' + urllib.parse.urlencode(params)
                tries = i + 3
            time.sleep(min(10.0, 2.0 * (2 ** i)))
            i += 1
            continue
        return j
    return {'success': False, 'message': last_msg or 'failed', 'result': None}


def em_rows(report, filt, **kw):
    j = em_get(report, filt, **kw)
    return ((j.get('result') or {}).get('data')) or []


CLIST_HOSTS = ['push2his.eastmoney.com', '33.push2.eastmoney.com', '92.push2.eastmoney.com',
               'push2.eastmoney.com']


def clist(fs, fields='f12,f14', page_size=100, max_pages=40, timeout=20):
    """push2 板块 / 成分列表，翻页取全，主机镜像轮换。返回 [(code, name)]。"""
    out = []
    for pn in range(1, max_pages + 1):
        j = None
        for hi, host in enumerate(CLIST_HOSTS):
            url = ('https://%s/api/qt/clist/get?pn=%d&pz=%d&fs=%s&fields=%s'
                   % (host, pn, page_size, urllib.parse.quote(fs), fields))
            try:
                j = http_json(url, timeout=timeout, tries=4)
                break
            except Exception:  # noqa: BLE001
                if hi == len(CLIST_HOSTS) - 1:
                    raise
                time.sleep(1.0)
        d = (j.get('data') or {}).get('diff')
        if not d:
            break
        rows = list(d.values()) if isinstance(d, dict) else d
        for x in rows:
            out.append((str(x.get('f12')), str(x.get('f14') or '')))
        total = (j.get('data') or {}).get('total') or 0
        if pn * page_size >= total:
            break
        time.sleep(0.15)
    return out


def tencent_quote(tx_list, timeout=15):
    """腾讯实时行情。tx 如 sh600519 / hk00700 / usNVDA。返回 {tx: [fields]}。"""
    out = {}
    for i in range(0, len(tx_list), 40):
        chunk = tx_list[i:i + 40]
        txt = http_text(TXQ + ','.join(chunk), timeout=timeout, encoding='gbk')
        for line in txt.strip().split('\n'):
            m = re.match(r'^v_([A-Za-z0-9._]+)="([^"]*)"', line)
            if not m:
                continue
            out[m.group(1).lower()] = m.group(2).split('~')
        time.sleep(0.1)
    return out


def fx_rates(fallback=(('CNY', 6.7017), ('HKD', 7.8263))):
    """USD 兑其它货币汇率；接口不可达时用近似固定值。"""
    try:
        j = http_json(FX_URL, timeout=12, tries=2)
        r = j.get('rates') or {}
        if r.get('CNY') and r.get('HKD'):
            return {'USD': 1.0, 'CNY': float(r['CNY']), 'HKD': float(r['HKD'])}
    except Exception:  # noqa: BLE001
        pass
    return {'USD': 1.0, **dict(fallback)}


# ---------------- 标的解析 ----------------

def parse_symbol(text):
    """解析用户输入为 {mkt, code}。A股 6 位 / 港股 4-5 位 / 美股字母。"""
    s = str(text).strip().upper()
    m = re.match(r'^(\d{6})(?:\.(SH|SZ|BJ))?$', s)
    if m:
        code, suf = m.group(1), m.group(2)
        if not suf:
            suf = 'SH' if code[0] == '6' else ('BJ' if code[0] in '48' else 'SZ')
        return {'mkt': 'A', 'code': code + '.' + suf}
    m = re.match(r'^(\d{4,5})(?:\.HK)?$', s)
    if m:
        return {'mkt': 'HK', 'code': m.group(1).zfill(5) + '.HK'}
    m = re.match(r'^([A-Z][A-Z0-9.\-]{0,9})$', s)
    if m:
        return {'mkt': 'US', 'code': m.group(1)}
    return None


def a_secu(code):
    return code


def hk_secu(code):
    return code


def us_filter(code):
    sufs = ['.O', '.N', '.A', '']
    return '(SECUCODE in ("' + '","'.join(code + s for s in sufs) + '"))'


def mkt_secu_filter(sym):
    if sym['mkt'] == 'A':
        return '(SECUCODE="%s")' % sym['code']
    if sym['mkt'] == 'HK':
        return '(SECUCODE="%s")' % sym['code']
    return us_filter(sym['code'])


def tx_of(sym):
    if sym['mkt'] == 'A':
        c = sym['code'].split('.')[0]
        pre = {'SH': 'sh', 'SZ': 'sz', 'BJ': 'bj'}[sym['code'].split('.')[1]]
        return pre + c
    if sym['mkt'] == 'HK':
        return 'hk' + sym['code'].split('.')[0]
    return 'us' + sym['code']


def num(v, default=None):
    try:
        f = float(v)
        return None if f != f else f
    except (TypeError, ValueError):
        return default


CCY_NAME = {'A': 'CNY', 'HK': 'HKD', 'US': 'USD'}
CCY_UNIT = {'CNY': '亿元', 'HKD': '亿港元', 'USD': '亿美元'}

def http_bytes(url, timeout=25, tries=3, headers=None):
    """带重试的 GET，返回原始字节（下载 xls / csv 用）。"""
    hdrs = dict(UA)
    if headers:
        hdrs.update(headers)
    last = None
    for i in range(tries):
        try:
            _sleep_rate()
            req = urllib.request.Request(url, headers=hdrs)
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return r.read()
        except Exception as e:  # noqa: BLE001
            last = e
            time.sleep(min(6.0, 0.8 * (2 ** i)))
    raise last if last else RuntimeError('http failed')
