# -*- coding: utf-8 -*-
"""港股通入通门槛每日估算与候选池联动刷新。

由 GitHub Actions 每日（北京时间 04:43 / 12:43 / 16:30）调用。
口径：港交所官方名单核心宇宙 2465 只（主板普通股 + 房托基金，不含 -T / ETF / GEM / 人民币柜台）。
     用腾讯行情字段 [44]（港股上市部分市值，亿港元）刷新当前市值；
     滚动 12 个月日均市值（修复原 cap * ratio12 把单日涨跌放大到整年均值的错误）：
       设基准日 asof(live_universe.json) 时的 12 月均市值为 avg0 = cap0 * ratio12，
       距基准日已过交易日数 d_elapsed（工作日近似，上限 250），则：
       avg12(t) = (1 - w) * avg0 + w * cap_live(t), 其中 w = min(1.0, d_elapsed / 250.0)。
     覆盖率边界：新纳入 94% / 指数目标 95% / 缓冲退出 96%。
同时联动更新 data.js 中的 threshold、entry/exit 现价与滚动均市值及达标/风险判定、kpi 计数与 future 候选名单。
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
BASE_ASOF = UNI.get('asof', '2026-12-08')
HEADERS = {'User-Agent': 'Mozilla/5.0'}
BATCH = 80
HKT = datetime.timezone(datetime.timedelta(hours=8))


def trading_days_between(d0_str, d1_str):
    """估算两个 ISO 日期之间的港股交易日数（工作日近似，不含当日则>=0）。"""
    try:
        d0 = datetime.date.fromisoformat(d0_str)
        d1 = datetime.date.fromisoformat(d1_str)
    except ValueError:
        return 0
    if d1 <= d0:
        return 0
    cnt = 0
    cur = d0 + datetime.timedelta(days=1)
    while cur <= d1:
        if cur.weekday() < 5:
            cnt += 1
        cur += datetime.timedelta(days=1)
    return cnt


def fetch_caps():
    caps = {}
    n = len(CODES)
    for i in range(0, n, BATCH):
        batch = CODES[i:i + BATCH]
        query = 'q=' + ''.join('hk%s,' % row[0] for row in batch)
        ok = False
        for _ in range(3):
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


def sync_screening(data, now_caps, avg_caps):
    """根据最新动态门槛与滚动市值，同步刷新 entry/exit 判定、kpi 计数与 future 候选卡片。"""
    t = data.setdefault('threshold', {})
    e_rule = float(t.get('entry_rule', 50))
    e_dyn = float(t.get('entry_dyn', 92))
    x_rule = float(t.get('exit_rule', 40))
    x_dyn = float(t.get('exit_dyn', 60))

    n_entry = n_near = 0
    for r in data.get('entry', []):
        c = r.get('code')
        if c in now_caps:
            r['cur'] = round(now_caps[c], 1)
        if c in avg_caps:
            r['avg'] = round(avg_caps[c], 1)
        avg_v = float(r.get('avg', 0) or 0)
        old_flag = str(r.get('flag', ''))
        if 'W股' in old_flag:
            continue
        if avg_v >= e_dyn:
            r['flag'] = f'达标(动态门槛~{e_dyn:.0f}亿)'
            n_entry += 1
        elif avg_v >= e_rule:
            r['flag'] = f'接近({e_rule:.0f}-{e_dyn:.0f}亿)'
            n_near += 1
        else:
            r['flag'] = f'市值不足(<{e_rule:.0f}亿)'
    data.get('entry', []).sort(key=lambda x: -float(x.get('avg', 0) or 0))

    n_exit = 0
    for r in data.get('exit', []):
        c = r.get('code')
        if c in now_caps:
            r['cur'] = round(now_caps[c], 1)
        if c in avg_caps:
            r['avg'] = round(avg_caps[c], 1)
        avg_v = float(r.get('avg', 0) or 0)
        if avg_v < x_rule:
            r['risk'] = f'高(<{x_rule:.0f}亿)'
            n_exit += 1
        elif avg_v < x_dyn:
            r['risk'] = f'中({x_rule:.0f}-{x_dyn:.0f}亿动态区)'
            n_exit += 1
        else:
            r['risk'] = f'安全(≥{x_dyn:.0f}亿)'
    data.get('exit', []).sort(key=lambda x: float(x.get('avg', 0) or 0))

    kpi = data.setdefault('kpi', {})
    kpi['n_entry'] = n_entry
    kpi['n_near'] = n_near
    kpi['n_exit'] = n_exit

    # 同步刷新未来定期检讨卡片的候选芯片
    cands_top = [
        {'c': r['code'], 'n': r['name'], 'avg': r['avg']}
        for r in data.get('entry', []) if '达标' in str(r.get('flag', ''))
    ][:12]
    near_top = [
        {'c': r['code'], 'n': r['name'], 'avg': r['avg']}
        for r in data.get('entry', []) if '接近' in str(r.get('flag', ''))
    ][:8]
    for f in data.get('future', []):
        if f.get('kind') == 'ah':
            continue
        if 'cands' in f:
            f['cands'] = cands_top
        if 'near' in f:
            f['near'] = near_top


def main():
    today = datetime.datetime.now(HKT).strftime('%Y-%m-%d')
    d_elapsed = trading_days_between(BASE_ASOF, today)
    w = min(1.0, d_elapsed / 250.0)

    caps = fetch_caps()
    live = 0
    now_caps, avg_caps = {}, {}
    for code, ratio, cap0 in CODES:
        cap = caps.get(code) or cap0
        if code in caps:
            live += 1
        now_caps[code] = cap
        avg0 = cap0 * ratio
        # 滚动 12 个月均值：避免用单日涨跌缩放过去整年均值
        avg_caps[code] = (1.0 - w) * avg0 + w * cap

    res = {
        'entry_dyn': crossing(avg_caps, 0.94),   # 12月均市值口径 · 纳入线
        'exit_dyn': crossing(avg_caps, 0.96),    # 12月均市值口径 · 剔除线
        'entry_now': crossing(now_caps, 0.94),   # 当前时点口径 · 纳入线
        'exit_now': crossing(now_caps, 0.96),    # 当前时点口径 · 剔除线
    }

    path = os.path.join(HERE, 'data.js')
    raw = open(path, encoding='utf-8').read().strip()
    prefix = 'window.RT_DATA='
    if not raw.startswith(prefix) or not raw.endswith(';'):
        raise SystemExit('data.js 格式异常，已中止以免破坏文件')
    data = json.loads(raw[len(prefix):-1])
    t = data.setdefault('threshold', {})
    t.update(res)
    t['est_asof'] = today
    t['base_asof'] = BASE_ASOF
    t['roll_days'] = d_elapsed
    t['n_quote'] = live
    t['n_universe'] = len(CODES)

    sync_screening(data, now_caps, avg_caps)

    open(path, 'w', encoding='utf-8').write(prefix + json.dumps(data, ensure_ascii=False, separators=(',', ':')) + ';')

    summary = {'date': today, 'base_asof': BASE_ASOF, 'roll_days': d_elapsed,
               'live_quotes': live, 'universe': len(CODES), **res}
    print(json.dumps(summary, ensure_ascii=False), flush=True)


if __name__ == '__main__':
    main()
