#!/usr/bin/env python3
"""系统性校验 CUSIP→ticker 映射（OpenFIGI 官方库）

对 holdings_raw 中出现的全部 CUSIP 逐一查询 OpenFIGI：
  - OpenFIGI 给出权威 ticker 且与现映射不同 → 覆盖
  - 现映射缺失且 OpenFIGI 有 → 补全
  - OpenFIGI 无数据 → 保留现状（多为债券/期权/外国证券）
可断点续跑（缓存 openfigi_cache.json），增量落盘。
用法： python3 verify_cusip.py            # 预览
       WRITE=1 python3 verify_cusip.py    # 应用
"""
import json, gzip, os, sys, time, subprocess, re, datetime

HERE = os.path.dirname(os.path.abspath(__file__))
CACHE = HERE + '/openfigi_cache.json'
MAP = HERE + '/cusip_map_named.json.gz'
RAW = HERE + '/holdings_raw.json.gz'
BATCH = 10
SLEEP = 0.7          # 配合 ~1.9s 延迟约 22 批/分钟
SAVE_EVERY = 20


def load_json_gz(p):
    return json.load(gzip.open(p, 'rt', encoding='utf-8'))


def save_json_gz(p, obj):
    with open(p, 'wb') as f:
        subprocess.run(['gzip', '-6', '-c'], input=json.dumps(obj, ensure_ascii=False).encode('utf-8'),
                       stdout=f, check=True)


def norm_tick(t):
    if not t:
        return None
    t = str(t).upper().strip()
    t = t.replace('/', '.').replace(' ', '')
    if not re.match(r'^[A-Z][A-Z0-9.\-]{0,9}$', t):
        return None
    return t


def query(batch):
    body = json.dumps([{'idType': 'ID_CUSIP', 'idValue': c} for c in batch])
    for attempt in range(3):
        try:
            r = subprocess.run(['curl', '-s', '--max-time', '40', '-X', 'POST',
                                'https://api.openfigi.com/v3/mapping',
                                '-H', 'Content-Type: application/json',
                                '--data-binary', body],
                               capture_output=True, timeout=60)
            txt = r.stdout.decode('utf-8', 'ignore')
            if not txt.strip():
                raise ValueError('empty response')
            res = json.loads(txt)
            if isinstance(res, dict) and res.get('error'):
                raise ValueError(str(res.get('error'))[:120])
            return res
        except Exception as e:
            if attempt == 2:
                print('  batch failed:', e, flush=True)
                return [{} for _ in batch]
            time.sleep(15 * (attempt + 1))
    return [{} for _ in batch]


def pick(item):
    """从 OpenFIGI 结果挑最合适的美国交易所股票/ETF ticker（非美交易所一律不采纳）"""
    data = (item or {}).get('data') or []
    best = None
    for e in data:
        if e.get('marketSector') != 'Equity' or e.get('exchCode') != 'US':
            continue
        tk = norm_tick(e.get('ticker'))
        if not tk:
            continue
        score = 0
        if (e.get('securityType') or '') in ('Common Stock', 'ETF', 'Depositary Receipt'):
            score += 2
        if (e.get('securityType2') or '') in ('Common Stock', 'ETF', 'Depositary Receipt'):
            score += 1
        if best is None or score > best[0]:
            best = (score, tk, e.get('name') or '')
    return (best[1], best[2]) if best else (None, None)


def main():
    cmap = load_json_gz(MAP)
    raw = load_json_gz(RAW)
    names, value = {}, {}
    for _, f in raw.items():
        for q, rows in f.get('quarters', {}).items():
            for r in rows:
                c = r['c']
                if r.get('n'):
                    names.setdefault(c, set()).add(r['n'])
                value[c] = value.get(c, 0) + (r.get('v') or 0)
    cusips = sorted(names, key=lambda c: -value.get(c, 0))   # 大额优先
    print('cusips:', len(cusips), flush=True)

    cache = {}
    if os.path.exists(CACHE):
        try:
            cache = json.load(open(CACHE))
        except Exception:
            cache = {}
    todo = [c for c in cusips if c not in cache]
    print('cached:', len(cache), '| to query:', len(todo), flush=True)

    t0 = time.time()
    import threading, concurrent.futures as cf
    lock = threading.Lock()
    last = [0.0]
    MIN_GAP = 2.6          # 24 req/min，略低于 25/min 限制

    def run_batch(i):
        with lock:
            now = time.time()
            wait = last[0] + MIN_GAP - now
            if wait > 0:
                time.sleep(wait)
            last[0] = time.time()
        batch = todo[i:i + BATCH]
        res = query(batch)
        with lock:
            for c, item in zip(batch, res):
                tk, nm = pick(item)
                cache[c] = {'t': tk, 'name': nm}
            done = len(cache)
            if (i // BATCH) % 40 == 0 or i + BATCH >= len(todo):
                json.dump(cache, open(CACHE, 'w'))
                el = time.time() - t0
                rate = done / max(1, el) * 60
                eta = (len(todo) - (i + BATCH)) / max(1.0, rate) if rate else 0
                print(f'  {done}/{len(cusips)} cached  {rate:.0f}/min  ETA {eta:.0f} min', flush=True)

    idxs = list(range(0, len(todo), BATCH))
    with cf.ThreadPoolExecutor(max_workers=4) as ex:
        list(ex.map(run_batch, idxs))
    json.dump(cache, open(CACHE, 'w'))

    # ---- 比对 ----
    overrides, fills, kept = [], [], 0
    for c in cusips:
        of = cache.get(c) or {}
        tk = of.get('t')
        cur = (cmap.get(c) or {}).get('t')
        cur = cur if isinstance(cur, str) else None
        if not tk:
            kept += 1
            continue
        if cur is None:
            fills.append((c, tk, of.get('name') or ''))
        elif cur != tk:
            overrides.append((c, cur, tk, of.get('name') or ''))
    print(f'\nOpenFIGI resolved: {sum(1 for c in cusips if (cache.get(c) or {}).get("t"))}/{len(cusips)}')
    print(f'overrides (mapping corrected): {len(overrides)}')
    print(f'fills (missing added): {len(fills)}')
    print(f'no OF data (kept as-is): {kept}')

    def nms(c):
        return ' / '.join(sorted(' '.join((x or '').split()) for x in names.get(c, [])))[:60]

    print('\n--- overrides sample (by value) ---')
    for c, cur, tk, nm in sorted(overrides, key=lambda x: -value.get(x[0], 0))[:30]:
        print(f'  {c} {cur:>8s} -> {tk:<8s} | {nms(c)}')
    print('\n--- fills sample (by value) ---')
    for c, tk, nm in sorted(fills, key=lambda x: -value.get(x[0], 0))[:20]:
        print(f'  {c} -> {tk:<8s} | {nms(c)}')

    if os.environ.get('WRITE') != '1':
        print('\nPREVIEW ONLY (set WRITE=1 to apply)')
        return

    # 备份
    bak = MAP + '.bak.' + datetime.datetime.now().strftime('%Y%m%d%H%M')
    if not os.path.exists(bak):
        with open(bak, 'wb') as f:
            subprocess.run(['gzip', '-6', '-c'], input=json.dumps(cmap, ensure_ascii=False).encode('utf-8'),
                           stdout=f, check=True)
    for c, cur, tk, nm in overrides:
        cmap[c] = {'t': tk, 'name': nm or nms(c), 'sec': ''}
    for c, tk, nm in fills:
        cmap[c] = {'t': tk, 'name': nm or nms(c), 'sec': ''}
    save_json_gz(MAP, cmap)
    print(f'\nSAVED {len(overrides)} overrides + {len(fills)} fills -> {MAP}')
    print('backup:', bak)


if __name__ == '__main__':
    main()
