# -*- coding: utf-8 -*-
"""
医药板块研究站 · 每日行情刷新（供 GitHub Actions 调用）

设计原则（真实性 / 一致性）：
  1. 只刷新「有实时公开源、口径明确」的纯行情字段：现价 price、当日涨跌幅 chg、总市值 mcap。
  2. 腾讯行情(https://qt.gtimg.cn) 为免费公开实时源；总市值口径与站内存量数据一致（亿元，A股CNY/港股HKD）。
  3. PE / PS / 财务 / 一致预期 / BD / 管线 / 审批 / 新闻 等为低频研究数据，口径复杂，
     不随每日行情刷新，避免把研判/估值基准的口径冲掉。
  4. 个股透视页 EV = mcap - netcash_yi，随 mcap 同步保持自洽（若有净现金字段）。
  5. 幂等：无实质变化则不写回，避免无意义提交。

用法：
  python3 pharma_daily_refresh.py                # 抓取并写回 pharma/data/sector_data.js
  python3 pharma_daily_refresh.py --dry-run      # 只预览，不写文件
"""
import json, re, sys, time, urllib.request, os
from datetime import datetime, timezone, timedelta

SECTOR_JS = os.environ.get('SECTOR_JS', 'pharma/data/sector_data.js')
DRY = '--dry-run' in sys.argv
CST = timezone(timedelta(hours=8))
TODAY = datetime.now(CST).strftime('%Y-%m-%d')

# 腾讯行情字段索引（A股/港股格式统一）
IDX_PRICE, IDX_CHG, IDX_MCAP = 3, 32, 45


def norm(code):
    """把 603259.SH / SH.688235 / 03692.HK / HK.03692 归一化为 (tencent_code, std_code)。"""
    if not code:
        return None, None
    m = re.match(r'^(SH|SZ|HK)\.(\d{4,6})$', str(code).strip(), re.I)
    if m:
        mkt, num = m.group(1).upper(), m.group(2)
    else:
        m = re.match(r'^(\d{4,6})\.(SH|SZ|HK)$', str(code).strip(), re.I)
        if not m:
            return None, None
        num, mkt = m.group(1), m.group(2).upper()
    pre = {'SH': 'sh', 'SZ': 'sz', 'HK': 'hk'}[mkt]
    return pre + num, num + '.' + mkt


def fnum(x):
    try:
        v = float(x)
        return v if v == v and abs(v) < 1e9 else None
    except Exception:
        return None


def fetch_quotes(std_codes):
    """批量抓腾讯行情，返回 {std_code: {price,chg,mcap}}。"""
    tcodedict = {}
    for c in std_codes:
        tc, std = norm(c)
        if tc:
            tcodedict[tc] = std
    out = {}
    keys = list(tcodedict.keys())
    for i in range(0, len(keys), 50):
        batch = keys[i:i + 50]
        url = 'https://qt.gtimg.cn/q=' + ','.join(batch)
        try:
            req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'})
            txt = urllib.request.urlopen(req, timeout=20).read().decode('gbk', 'ignore')
        except Exception as e:
            print('  fetch err batch', i, repr(e)[:80])
            continue
        for line in txt.split(';'):
            m = re.search(r'v_([a-z]{2}\d{4,6})="([^"]*)"', line)
            if not m:
                continue
            tc, payload = m.group(1), m.group(2)
            std = tcodedict.get(tc)
            if not std:
                continue
            f = payload.split('~')
            if len(f) <= IDX_MCAP:
                continue
            rec = dict(price=fnum(f[IDX_PRICE]), chg=fnum(f[IDX_CHG]), mcap=fnum(f[IDX_MCAP]))
            if rec['price'] is not None or rec['chg'] is not None:
                out[std] = rec
        time.sleep(0.15)
    return out


def main():
    raw = open(SECTOR_JS, encoding='utf-8').read()
    prefix_end = raw.index('*/') + 2
    head = raw[:prefix_end]
    js = raw[raw.index('{', prefix_end):raw.rfind('}') + 1]
    D = json.loads(js)

    # 1) 收集所有出现的规范化代码
    std_codes = set()

    def collect(o):
        if isinstance(o, dict):
            c = o.get('code')
            if c:
                _, std = norm(c)
                if std:
                    std_codes.add(std)
            for v in o.values():
                collect(v)
        elif isinstance(o, list):
            for v in o:
                collect(v)

    collect(D)
    print('发现代码 %d 个' % len(std_codes))
    quotes = fetch_quotes(sorted(std_codes))
    print('抓到行情 %d 个' % len(quotes))
    if len(quotes) < 10:
        print('抓取失败过多，放弃写回以保护数据')
        return 1

    # 2) 递归刷新纯行情字段（只改已存在的键，不新增）
    cnt = dict(price=0, chg=0, mcap=0, ev=0, date=0)

    def refresh(o):
        if isinstance(o, dict):
            _, std = norm(o.get('code'))
            q = quotes.get(std) if std else None
            if q:
                # V2.0 修复：只更新 price / chg_1d / mcap，绝不覆盖历史近一年涨跌幅(chg_1y / 全市场chg)！
                if 'price' in o and q.get('price') is not None:
                    old = o['price']
                    o['price'] = round(q['price'], 3)
                    if old != o['price']:
                        cnt['price'] += 1
                if 'chg_1d' in o and q.get('chg') is not None:
                    old = o['chg_1d']
                    o['chg_1d'] = round(q['chg'], 2)
                    if old != o['chg_1d']:
                        cnt['chg'] += 1
                if 'mcap' in o and q.get('mcap') is not None:
                    old = o['mcap']
                    o['mcap'] = round(q['mcap'], 2)
                    if old != o['mcap']:
                        cnt['mcap'] += 1
                # 个股透视 EV 自洽：EV = mcap - netcash_yi
                if 'ev' in o and 'netcash_yi' in o and o.get('netcash_yi') is not None and q.get('mcap') is not None:
                    o['ev'] = round(q['mcap'] - o['netcash_yi'], 2)
                    cnt['ev'] += 1
                # V12: 核心表市值RMB折算列随 mcap 同步（近似汇率，跨币种可比）
                FX_TO_CNY = {'CNY': 1.0, 'HKD': 0.92, 'USD': 7.2}
                if 'mcap_cny' in o and q.get('mcap') is not None:
                    ccy = o.get('ccy') or o.get('ccy_mcap') or 'CNY'
                    o['mcap_cny'] = round(q['mcap'] * FX_TO_CNY.get(ccy, 1.0), 1)
            for v in o.values():
                refresh(v)
        elif isinstance(o, list):
            for v in o:
                refresh(v)

    refresh(D)

    # 3) 更新时间戳
    meta = D.get('meta', {})
    meta['updated'] = TODAY
    asof = meta.get('asof', '')
    asof = re.sub(r'行情[^·]*·', '行情 腾讯行情 %s ·' % TODAY, asof)
    meta['asof'] = asof
    cnt['date'] += 1
    print('更新计数:', cnt)

    # 4) 幂等写回
    new_js = json.dumps(D, ensure_ascii=False, indent=1)
    if new_js == js and meta.get('updated') == TODAY:
        print('无实质变化，跳过写回')
        return 0
    if DRY:
        print('[dry-run] 不写文件')
        return 0
    with open(SECTOR_JS, 'w', encoding='utf-8') as f:
        f.write(head + '\nwindow.SECTOR_DATA = ' + new_js + ';\n')
    print('已写回', SECTOR_JS, '日期', TODAY)
    return 0


if __name__ == '__main__':
    sys.exit(main())
