"""抓取各基金「最新定期报告（季报）的公布日期」，写入 data.js 的 fund.pub / fund.pubtitle。

数据源：天天基金公告接口 https://api.fund.eastmoney.com/f10/JJGG?fundCode=xxx&type=3
type=3 为「定期报告」，返回 TITLE + PUBLISHDATEDesc。
"""
import json, re, os, time, datetime
import concurrent.futures as cf
import requests

SRC = 'data.js'
CACHE = 'out/pubdate.json'
os.makedirs('out', exist_ok=True)
S = requests.Session()
S.headers.update({'User-Agent': 'Mozilla/5.0', 'Referer': 'https://fundf10.eastmoney.com/'})

d = json.loads(open(SRC, encoding='utf-8').read()[len('window.JJ_DATA='):-1])
funds = d['funds']

cache = {}
if os.path.exists(CACHE):
    cache = json.load(open(CACHE, encoding='utf-8'))


def tokens(end):
    """按报告期末日期生成可能的标题关键词。"""
    y, m = int(end[:4]), int(end[5:7])
    q = (m - 1) // 3 + 1
    out = [f'{y}年第{q}季度报告']
    if q == 2:
        out.append(f'{y}年中期报告')
    if q == 4:
        out.append(f'{y}年年度报告')
    return out


def fetch(code, end):
    try:
        r = S.get('https://api.fund.eastmoney.com/f10/JJGG',
                  params={'fundCode': code, 'pageIndex': 1, 'pageSize': 30, 'type': 3}, timeout=20)
        rows = (r.json() or {}).get('Data') or []
    except Exception:
        return None
    toks = tokens(end) if end else []
    hit = None
    for row in rows:
        t = row.get('TITLE') or ''
        if any(k in t for k in toks):
            hit = row
            break
    if not hit:
        for row in rows:
            t = row.get('TITLE') or ''
            if ('季度报告' in t) or ('中期报告' in t) or ('年度报告' in t):
                hit = row
                break
    if not hit:
        # 次新基金（上市未满一季）无季报，回退到《上市交易公告书》披露日
        for t in (0, 1):
            try:
                r2 = S.get('https://api.fund.eastmoney.com/f10/JJGG',
                           params={'fundCode': code, 'pageIndex': 1, 'pageSize': 50, 'type': t}, timeout=20)
                rows2 = (r2.json() or {}).get('Data') or []
            except Exception:
                continue
            for row in rows2:
                ti = row.get('TITLE') or ''
                if '上市交易公告书' in ti:
                    return {'pub': row['PUBLISHDATEDesc'], 'title': ti}
        return None
    return {'pub': hit['PUBLISHDATEDesc'], 'title': hit['TITLE']}


todo = [f for f in funds if not (cache.get(f['code']) or {}).get('pub')]
print('funds:', len(funds), 'cached:', len(cache), 'todo:', len(todo), flush=True)
done = 0
with cf.ThreadPoolExecutor(max_workers=8) as ex:
    futs = {ex.submit(fetch, f['code'], f.get('updated')): f['code'] for f in todo}
    for fu in cf.as_completed(futs):
        c = futs[fu]
        v = fu.result()
        cache[c] = v if v else {}
        done += 1
        if done % 50 == 0:
            print('  pub', done, '/', len(todo), flush=True)
            json.dump(cache, open(CACHE, 'w', encoding='utf-8'), ensure_ascii=False)

json.dump(cache, open(CACHE, 'w', encoding='utf-8'), ensure_ascii=False)

ok = 0
for f in funds:
    v = cache.get(f['code']) or {}
    if v.get('pub'):
        f['pub'] = v['pub']
        f['pubtitle'] = v.get('title', '')
        ok += 1
print('with pub date:', ok, '/', len(funds), flush=True)

open(SRC, 'w', encoding='utf-8').write('window.JJ_DATA=' + json.dumps(d, ensure_ascii=False, separators=(',', ':')) + ';')
print('written', SRC, flush=True)
