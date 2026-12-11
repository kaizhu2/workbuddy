# -*- coding: utf-8 -*-
"""港股通入通门槛每日估算。

由 GitHub Actions 每日（北京时间 04:43）调用。
口径：港交所官方名单核心宇宙 2465 只（主板普通股 + 房托基金，不含 -T / ETF / GEM / 人民币柜台）。
     用腾讯行情字段 [44]（港股上市部分市值，亿港元）刷新当前市值；
     过去 12 个月日均市值 = 当前市值 × live_universe.json 中预存的逐股系数（无 K 线小票用市场比例兜底）。
     覆盖率边界：新纳入 94% / 指数目标 95% / 缓冲退出 96%。
只更新 data.js 中的门槛相关字段，事件样本、候选名单、K 线等结构数据保持不变。
"""
import datetime
import json
import os
import re
import time

import requests

HERE = os.path.dirname(os.path.abspath(__file__))
UNI = json.load(open(os.path.join(HERE, 'live_universe.json'), encoding='utf-8'))
CODES = UNI['codes']  # [[code, ratio12, cap0], ...]
HEADERS = {'User-Agent': 'Mozilla/5.0'}
BATCH = 80


def fetch_caps():
    caps = {}
    n = len(CODES)
    for i in range(0, n, BATCH):
        batch = CODES[i:i + BATCH]
        query = 'q=' + ''.join('hk%s,' % row[0] for row in batch)
        ok = False
        for attempt in range(3):
            try:
                r = requests.get('https://qt.gtimg.cn/' + query, headers=HEADERS, timeout=25)
                r.encoding = 'gbk'
                got = 0
                for m in re.finditer(r'v_hk(\d+)="([^"]+)"', r.text):
                    fields = m.group(2).split('~')
                    if len(fields) > 44:
                        try:
                            cap = float(fields[44])
                        except (TypeError, ValueError):
                            continue
                        if cap > 0:
                            caps[m.group(1).zfill(5)] = cap
                            got += 1
                if got > 0:
                    ok = True
                    break
            except Exception:
                pass
            time.sleep(1.5)
        if not ok:
            # 整批失败时沿用基准市值，避免总量失真
            for row in batch:
                caps[row[0]] = row[2]
        time.sleep(0.15)
        if (i // BATCH) % 10 == 0:
            print('fetched %d/%d' % (i, n), flush=True)
    return caps


def crossing(caps, target):
    pairs = sorted(caps.items(), key=lambda x: x[1], reverse=True)
    total = sum(v for _, v in pairs)
    cum = 0.0
    for _, v in pairs:
        cum += v
        if cum >= target * total:
            return round(v, 2)
    return None


def main():
    caps = fetch_caps()
    live = 0
    now_caps, avg_caps = {}, {}
    for code, ratio, cap0 in CODES:
        cap = caps.get(code) or cap0
        if code in caps:
            live += 1
        now_caps[code] = cap
        avg_caps[code] = cap * ratio

    res = {
        'entry_dyn': crossing(avg_caps, 0.94),   # 12月均市值口径 · 纳入线
        'exit_dyn': crossing(avg_caps, 0.96),    # 12月均市值口径 · 剔除线
        'entry_now': crossing(now_caps, 0.94),   # 当前时点口径 · 纳入线
        'exit_now': crossing(now_caps, 0.96),    # 当前时点口径 · 剔除线
    }
    today = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=8))).strftime('%Y-%m-%d')

    path = os.path.join(HERE, 'data.js')
    raw = open(path, encoding='utf-8').read().strip()
    prefix = 'window.RT_DATA='
    if not raw.startswith(prefix) or not raw.endswith(';'):
        raise SystemExit('data.js 格式异常，已中止以免破坏文件')
    data = json.loads(raw[len(prefix):-1])
    t = data.setdefault('threshold', {})
    t.update(res)
    t['est_asof'] = today
    t['n_quote'] = live
    t['n_universe'] = len(CODES)
    # asof 保持结构数据日期不变，门槛估算日期单独放 est_asof
    open(path, 'w', encoding='utf-8').write(prefix + json.dumps(data, ensure_ascii=False, separators=(',', ':')) + ';')

    summary = {'date': today, 'live_quotes': live, 'universe': len(CODES), **res}
    print(json.dumps(summary, ensure_ascii=False), flush=True)


if __name__ == '__main__':
    main()
