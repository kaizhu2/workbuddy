#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""数据可信度自检：结构完整性 + 与线上接口逐项对照。

检查项
------
A. 结构：季度窗口连续、每只基金季度数、每季持仓条数、字段缺失、数值合法性
B. 持仓：随机抽样基金，用另一套解析逻辑重抓最新季报，逐只比对代码/占比/股数/市值
C. 价格：随机抽样股票，按季度末单独拉日线，比对季末收盘价；现价比对实时行情
D. 规模：抽样基金比对 F10 规模变动表最新一期
E. 公布日：抽样基金比对公告接口标题与日期
F. 口径：A股TOP 只数、港股≥20% 门槛、去重结果、来源清单

用法：python3 verify.py [--n 8]
"""
import argparse, datetime, json, os, random, re, sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import lib_jj as JJ

DATA = os.path.abspath(HERE + '/../data.js')

ok_n = fail_n = 0
fails = []


def check(name, cond, detail=''):
    global ok_n, fail_n
    if cond:
        ok_n += 1
        print(f'  ✓ {name}' + (f'  {detail}' if detail else ''))
    else:
        fail_n += 1
        fails.append(f'{name} {detail}')
        print(f'  ✗ {name}  {detail}')


def load():
    s = open(DATA, encoding='utf-8').read()
    assert s.startswith('window.JJ_DATA='), 'data.js 格式异常'
    return json.loads(s[len('window.JJ_DATA='):-1])


def indep_holdings(code, year):
    """独立解析：不复用 lib_jj 的解析器，直接用表格行正则。"""
    s = JJ.http_get(f'https://fundf10.eastmoney.com/FundArchivesDatas.aspx?type=jjcc&code={code}'
                    f'&topline=10&year={year}&month=12&dt=14')
    if not s:
        return {}
    m = re.search(r'content:"(.*?)",arr', s, re.S)
    if not m:
        return {}
    out = {}
    for end, body in re.findall(r"截止至：<font class='px12'>([\d-]+)</font>(.*?)</table>", m.group(1), re.S):
        rows = []
        for tr in re.findall(r'<tr>(.*?)</tr>', body, re.S):
            txt = [re.sub(r'<[^>]+>', '', c).strip() for c in re.findall(r'<td[^>]*>(.*?)</td>', tr, re.S)]
            pct = [t for t in txt if t.endswith('%')]
            codes = [t for t in txt if re.fullmatch(r'\d{5,6}|[A-Z]{1,5}', t)]
            if not pct or not codes:
                continue
            i = txt.index(pct[0])
            try:
                rows.append((codes[0], float(pct[0].rstrip('%')), float(txt[i + 1].replace(',', '')),
                             float(txt[i + 2].replace(',', ''))))
            except Exception:
                continue
        if rows:
            rows.sort(key=lambda x: -x[1])
            out[end] = rows[:10]
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--n', type=int, default=8)
    args = ap.parse_args()
    random.seed(20261206)
    D = load()
    M = D['meta']
    Q = M['quarters']
    L, P = M['latest'], M['prev']
    funds, stocks = D['funds'], D['stocks']

    print(f'\n== A. 结构完整性（{M["generated_at"]}，{Q[0]}..{L}）==')
    check('季度窗口 12 季且连续', len(Q) == 12 and all(
        (int(Q[i][:4]) * 4 + int(Q[i][-1])) + 1 == int(Q[i + 1][:4]) * 4 + int(Q[i + 1][-1]) for i in range(len(Q) - 1)),
        f'{Q[0]}..{Q[-1]}')
    check('最新季度与今日匹配', JJ.qend(L) <= datetime.date.today().isoformat(),
          f'{L} 季末 {JJ.qend(L)}')
    bad_q = [f['code'] for f in funds if len(f['quarters']) < 10]
    check('基金季度覆盖 ≥10 季', not bad_q, f'不足者 {len(bad_q)} 只')
    bad_h = [(f['code'], q, len(b['h'])) for f in funds for q, b in f['quarters'].items()
             if not (1 <= len(b['h']) <= 10)]
    check('每季持仓 1–10 只（前十大口径）', not bad_h, f'异常 {len(bad_h)} 处')
    bad_r = [(f['code'], q, h['code']) for f in funds for q, b in f['quarters'].items()
             for h in b['h'] if not (0 < h['r'] <= 100)]
    check('占净值比在 (0,100]', not bad_r, f'异常 {len(bad_r)} 处')
    bad_sum = [(f['code'], q) for f in funds for q, b in f['quarters'].items()
               if sum(h['r'] for h in b['h']) > 100.5]
    check('单季前十大合计 ≤100%', not bad_sum, f'异常 {len(bad_sum)} 处')
    no_pub = [f['code'] for f in funds if not f['pub']]
    check('季报公布日齐全', not no_pub, f'缺失 {len(no_pub)} 只')
    no_scale = [f['code'] for f in funds if not f['scale']]
    check('规模齐全', not no_scale, f'缺失 {len(no_scale)} 只')
    no_nav = [f['code'] for f in funds if not f['navs']]
    check('净值序列齐全', not no_nav, f'缺失 {len(no_nav)} 只')
    no_gics = [c for c, s in stocks.items() if s['gics'] == '其他']
    check('行业归类覆盖率 ≥97%', len(no_gics) <= len(stocks) * 0.03,
          f'未归类 {len(no_gics)}/{len(stocks)}')
    bad_p = [(c, q) for c, s in stocks.items() for q, v in s['p'].items() if not (v > 0)]
    check('季末价均为正数', not bad_p, f'异常 {len(bad_p)} 处')
    no_px = [c for c, s in stocks.items() if len(s['p']) < 6]
    check('个股季度价覆盖 ≥6 季', not no_px, f'不足者 {len(no_px)} 只')
    check('现价/总市值覆盖率 ≥95%',
          sum(1 for s in stocks.values() if s.get('now') and s.get('cap')) >= len(stocks) * 0.95,
          f'{sum(1 for s in stocks.values() if s.get("now") and s.get("cap"))}/{len(stocks)}')

    print('\n== F. 样本口径 ==')
    u = M.get('universe') or {}
    n_a = sum(1 for f in funds if f['tag'] == 'a')
    n_hk = sum(1 for f in funds if f['tag'] == 'hk')
    check('A股 TOP 只数符合设定', n_a == u.get('a_top', 300), f'{n_a} 只（门槛 {funds[-1]["scale"]:.1f} 亿）')
    check('两部分按代码去重', len({f['code'] for f in funds}) == len(funds), f'合计 {len(funds)} 只')
    check('港股高配均 ≥20%', all(f['hk'] >= 20 for f in funds if f['tag'] == 'hk'),
          f'{n_hk} 只')
    check('A股 TOP 按规模降序', all(funds[i]['scale'] >= funds[i + 1]['scale'] for i in range(n_a - 1)))
    dup_name = len(funds) - len({re.sub(r"[（(][A-Za-z]?[）)]$|[-A-Z]$", '', f['name']) for f in funds})
    check('份额类别无重复', dup_name == 0, f'重名 {dup_name} 只')

    print(f'\n== B. 持仓对照线上（随机 {args.n} 只）==')
    picks = random.sample(funds, args.n)
    for f in picks:
        live = indep_holdings(f['code'], int(L[:4]))
        end = f['quarters'][L]['end']
        lh = live.get(end)
        if not lh:
            check(f'{f["code"]} {f["name"]}', False, '线上无该季数据')
            continue
        mine = [(h['code'], h['r'], h['s'], h['v']) for h in f['quarters'][L]['h']]
        same = len(mine) == len(lh) and all(
            a[0] == b[0] and abs(a[1] - b[1]) < 0.01 and abs(a[2] - b[2]) < 0.01 and abs(a[3] - b[3]) < 1
            for a, b in zip(mine, lh))
        check(f'{f["code"]} {f["name"]} 前十大', same,
              f'{end} {len(mine)}/{len(lh)} 条' + ('' if same else f' 差异 {mine[0]} vs {lh[0]}'))

    print(f'\n== C. 季末价 / 现价对照行情（随机 {args.n} 只）==')
    spicks = random.sample(list(stocks.items()), args.n)
    for c, s in spicks:
        q = L if s['p'].get(L) else sorted(s['p'])[-2]
        end = JJ.qend(q)
        start = (datetime.date.fromisoformat(end) - datetime.timedelta(days=12)).isoformat()
        sid = JJ.tx_prefix(c, s['hk'])
        t = JJ.http_get(f'https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param={sid},day,{start},{end},20,qfq',
                        headers={'User-Agent': JJ.UA['User-Agent']})
        live = None
        try:
            arr = json.loads(t)['data'][sid]
            rows = arr.get('qfqday') or arr.get('day') or []
            rows = [r for r in rows if r[0][:10] <= end]
            if rows:
                live = float(sorted(rows, key=lambda r: r[0])[-1][2])
        except Exception:
            pass
        mine = s['p'].get(q)
        check(f'{c} {s["name"]} {q} 季末价', live is not None and abs(mine - live) < 0.02,
              f'本地 {mine} / 线上 {live}')
        qq = JJ.batch_quotes([sid]).get(c) or {}
        if qq.get('px'):
            check(f'{c} 现价', abs(qq['px'] - s['now']) < 0.02, f'本地 {s["now"]} / 线上 {qq["px"]}')
            if qq.get('cap') and s.get('cap'):
                check(f'{c} 总市值', abs(qq['cap'] - s['cap']) / qq['cap'] < 0.02,
                      f'本地 {s["cap"]:.1f} / 线上 {qq["cap"]:.1f} 亿')

    print(f'\n== D. 规模对照 F10（随机 {args.n} 只）==')
    for f in random.sample(funds, args.n):
        live = JJ.fund_scale(f['code'])
        check(f'{f["code"]} {f["name"]}', abs(live - f['scale']) < max(0.5, live * 0.01),
              f'本地 {f["scale"]} / 线上 {live} 亿')

    print(f'\n== E. 公布日对照公告（随机 {args.n} 只）==')
    for f in random.sample(funds, args.n):
        v = JJ.report_pubinfo(f['code'], f['updated']) or {}
        check(f'{f["code"]} {f["name"]}', v.get('pub') == f['pub'],
              f'本地 {f["pub"]} / 线上 {v.get("pub")} · {(v.get("title") or "")[:24]}')

    print(f'\n== 汇总 ==\n通过 {ok_n} 项，失败 {fail_n} 项')
    if fails:
        print('失败明细：')
        for x in fails[:20]:
            print('  -', x)
    return 0 if fail_n == 0 else 1


if __name__ == '__main__':
    sys.exit(main())
