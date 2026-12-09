#!/usr/bin/env python3
"""增量补充特殊代码类型股票到现有静态数据文件。
覆盖：BRK.B / BRK.A（伯克希尔多类别、带点代码）、GOOG（谷歌 C 类，与 GOOGL 并存）。
复用 fetch_fin / fetch_prices / fetch_valforecast 的抓取解析逻辑，
只抓取新增股票，追加到 fin-data / price-data / valseries-data / forecast-data 四个 JSON。
"""
import json, sys, datetime, urllib.request
sys.path.insert(0, '/root/.codebuddy/artifact/2f8a7d30-9c21-4f0b-1d8f-c6d04eeca000')
import fetch_fin as F
import fetch_prices as P
import fetch_valforecast as V

# (显示名, (市场, 代码), finKey, 腾讯 tvTicker 代码)
NEW = [
    ('伯克希尔B', ('US', 'BRK.B'), 'US:BRK.B', 'usBRK.B.N'),
    ('伯克希尔A', ('US', 'BRK.A'), 'US:BRK.A', 'usBRK.A.N'),
    ('谷歌C',    ('US', 'GOOG'),  'US:GOOG',   'usGOOG.OQ'),
]

def tx_kline_full(key, want=2600):
    """腾讯前复权日线，翻页取满 want 条。"""
    all_rows = []
    end = ''
    for page in range(5):
        take = min(1000, want - len(all_rows))
        if take <= 0: break
        p = f'{key},day,,{end},{take},qfq'
        txt = P.get(P.TX_US.format(p=p))
        if not txt: break
        try: node = (json.loads(txt).get('data') or {}).get(key) or {}
        except Exception: break
        arr = None
        for k in ('qfqday', 'day'):
            if isinstance(node.get(k), list) and node[k]:
                arr = node[k]; break
        if not arr: break
        rows = []
        for x in arr:
            if isinstance(x, list) and len(x) >= 3:
                try:
                    c = float(x[2])
                    if c > 0: rows.append((x[0], c))
                except Exception: pass
        if not rows: break
        all_rows = rows + all_rows
        if len(rows) < take: break
        end = rows[0][0]
    seen = {}
    for d, c in all_rows: seen[d[:10]] = c
    cut = (datetime.date.today() - datetime.timedelta(days=365*10+20)).isoformat()
    return [[d, seen[d]] for d in sorted(seen) if d >= cut]

def main():
    fin = json.load(open('fin-data.json'))
    price = json.load(open('price-data.json'))
    valser = json.load(open('valseries-data.json'))
    fcst = json.load(open('forecast-data.json'))

    for name, mktcode, key, txkey in NEW:
        print(f'=== {name} ({key}) ===', flush=True)
        # 1) 财务
        r = F.scrape_stock(name, mktcode)
        if r.get('periods'):
            fin['stocks'][key] = r
            print(f'  财务: {len(r["periods"])} 期, {len(r.get("fields",[]))} 字段', flush=True)
        else:
            print('  财务: 失败', flush=True)
        # 2) 股价（前复权）
        px = tx_kline_full(txkey)
        if px:
            price['stocks'][key] = px
            print(f'  股价: {len(px)} 点 {px[0][0]}~{px[-1][0]}', flush=True)
        else:
            print('  股价: 失败', flush=True)
        # 3) 估值序列（依赖财务 + 股价）
        if r.get('periods') and px:
            vs = V.gen_valseries({key: r}, {key: px})
            if key in vs:
                valser['stocks'][key] = vs[key]
                print(f'  估值序列: {len(vs[key])} 点', flush=True)
        # 4) 预测
        fc = V.fetch_forecast(key)
        fcst['stocks'][key] = fc
        print(f'  预测: {len(fc)} 季', flush=True)

    fin['generated'] = datetime.datetime.now().isoformat(timespec='seconds')
    price['generated'] = fin['generated']
    for fn, obj in [('fin-data.json', fin), ('price-data.json', price),
                    ('valseries-data.json', valser), ('forecast-data.json', fcst)]:
        with open(fn, 'w') as f:
            json.dump(obj, f, ensure_ascii=False, separators=(',', ':'))
        import os
        print(f'Wrote {fn}: {os.path.getsize(fn)/1024:.0f} KB, {len(obj["stocks"])} stocks', flush=True)

if __name__ == '__main__':
    main()
