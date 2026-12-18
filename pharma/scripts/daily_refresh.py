# -*- coding: utf-8 -*-
"""
医药板块研究站 v2.0 · 每日全量数据刷新与页面重建（供 GitHub Actions 定时调用）

工作流（严格保持 v2.0 14页签完整格式）：
  1. 运行 fetch_pharma_data.main()：抓取最新 70 家核心龙头腾讯实时行情、近2年前复权K线(YF)、
     东财F10最新三表与一致预期、全球医药对标(XBI/美债10Y/LLY等)，写入 live_market_financials.json（带旧值兜底）。
  2. 运行 build_site.rebuild()：重算 11 大子赛道五维评分与 70 只核心个股四维投资建议，
     按当前 v2.0 14页签结构重新生成 decision_results.json 与 sector_data.js。
  3. 对全市场扩展清单（非核心70部分）同步刷新腾讯最新 price / mcap / ev（绝不覆盖 chg_1y）。
  4. 若步骤1遇网络极端异常，自动降级为仅刷新腾讯行情并保底执行 build_site.rebuild()。

用法：
  python3 pharma/scripts/daily_refresh.py                # 完整每日刷新（默认）
  python3 pharma/scripts/daily_refresh.py --quotes-only  # 仅刷新腾讯行情 + 重算决策/重建站点
  python3 pharma/scripts/daily_refresh.py --dry-run      # 只预览行情抓取，不写回文件
"""
import json, os, re, sys, time, urllib.request
from datetime import datetime, timezone, timedelta

HERE = os.path.dirname(os.path.abspath(__file__))
DATA_DIR = os.path.normpath(os.path.join(HERE, '..', 'data'))
SECTOR_JS = os.environ.get('SECTOR_JS', os.path.join(DATA_DIR, 'sector_data.js'))
DRY = '--dry-run' in sys.argv
QUOTES_ONLY = '--quotes-only' in sys.argv
CST = timezone(timedelta(hours=8))
TODAY = datetime.now(CST).strftime('%Y-%m-%d')

IDX_PRICE, IDX_CHG, IDX_MCAP = 3, 32, 45
sys.path.insert(0, HERE)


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


def refresh_sector_quotes_only():
    """仅刷新 sector_data.js 中的 price / chg_1d / mcap / ev（绝不覆盖 chg_1y）。"""
    raw = open(SECTOR_JS, encoding='utf-8').read()
    prefix_end = raw.index('*/') + 2
    head = raw[:prefix_end]
    js = raw[raw.index('{', prefix_end):raw.rfind('}') + 1]
    D = json.loads(js)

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
    print('发现代码 %d 个' % len(std_codes), flush=True)
    quotes = fetch_quotes(sorted(std_codes))
    print('抓到行情 %d 个' % len(quotes), flush=True)
    if len(quotes) < 10:
        print('抓取失败过多，放弃写回以保护数据')
        return 1

    cnt = dict(price=0, chg_1d=0, mcap=0, ev=0)
    FX_TO_CNY = {'CNY': 1.0, 'HKD': 0.92, 'USD': 7.2}

    def refresh(o):
        if isinstance(o, dict):
            _, std = norm(o.get('code'))
            q = quotes.get(std) if std else None
            if q:
                if 'price' in o and q.get('price') is not None:
                    old = o['price']
                    o['price'] = round(q['price'], 3)
                    if old != o['price']:
                        cnt['price'] += 1
                if 'chg_1d' in o and q.get('chg') is not None:
                    old = o['chg_1d']
                    o['chg_1d'] = round(q['chg'], 2)
                    if old != o['chg_1d']:
                        cnt['chg_1d'] += 1
                if 'mcap' in o and q.get('mcap') is not None:
                    old = o['mcap']
                    o['mcap'] = round(q['mcap'], 2)
                    if old != o['mcap']:
                        cnt['mcap'] += 1
                if 'ev' in o and 'netcash_yi' in o and o.get('netcash_yi') is not None and q.get('mcap') is not None:
                    o['ev'] = round(q['mcap'] - o['netcash_yi'], 2)
                    cnt['ev'] += 1
                if 'mcap_cny' in o and q.get('mcap') is not None:
                    ccy = o.get('ccy') or o.get('ccy_mcap') or 'CNY'
                    o['mcap_cny'] = round(q['mcap'] * FX_TO_CNY.get(ccy, 1.0), 1)
            for v in o.values():
                refresh(v)
        elif isinstance(o, list):
            for v in o:
                refresh(v)

    refresh(D)
    print('全站行情刷新计数:', cnt, flush=True)
    if DRY:
        print('[dry-run] 不写文件')
        return 0

    meta = D.get('meta', {})
    meta['updated'] = TODAY
    meta['asof'] = re.sub(r'行情[^·]*·', '行情 腾讯/YF %s ·' % TODAY, meta.get('asof', ''))
    new_js = json.dumps(D, ensure_ascii=False, indent=1)
    with open(SECTOR_JS, 'w', encoding='utf-8') as f:
        f.write(head + '\nwindow.SECTOR_DATA = ' + new_js + ';\n')
    print('已写回', SECTOR_JS, '日期', TODAY, flush=True)
    return 0


def main():
    if DRY:
        return refresh_sector_quotes_only()

    if not QUOTES_ONLY:
        print('=== [Step 1/5] Running fetch_pharma_data.py (70 core stocks + F10 + K-lines + global peers) ===', flush=True)
        try:
            import fetch_pharma_data
            fetch_pharma_data.main()
        except Exception as e:
            print('WARN: fetch_pharma_data failed (%r), falling back to quotes-only refresh' % e, flush=True)
            return refresh_sector_quotes_only()

        print('=== [Step 2/5] Running build_p0_signals.py (Cross-module positioning + ClinicalTrials v2 + OpenFDA) ===', flush=True)
        try:
            import build_p0_signals
            build_p0_signals.main()
        except Exception as e:
            print('WARN: build_p0_signals failed (%r), keeping existing p0_signals.json' % e, flush=True)

        print('=== [Step 3/5] Running fetch_p1_macro_funding.py (SEC EDGAR MNC R&D + Biotech funding + P1 indicators) ===', flush=True)
        try:
            import fetch_p1_macro_funding
            fetch_p1_macro_funding.main()
        except Exception as e:
            print('WARN: fetch_p1_macro_funding failed (%r), keeping existing p1_macro_funding.json' % e, flush=True)

    print('=== [Step 4/5] Running build_site.py (16 tabs v3.0 rebuild) ===', flush=True)
    import build_site
    build_site.rebuild()

    print('=== [Step 5/5] Refreshing remaining non-core quotes in sector_data.js ===', flush=True)
    return refresh_sector_quotes_only()


if __name__ == '__main__':
    sys.exit(main())
