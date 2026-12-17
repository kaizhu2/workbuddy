# -*- coding: utf-8 -*-
"""出海分析数据构建：乘联会分企业新能源出口 + 海外工厂清单。"""
import os, re, json, time, glob

HERE = os.path.dirname(os.path.abspath(__file__))

MAP = {
    "上汽集团": ["上汽乘用车", "上汽通用五菱", "上汽大通"],
    "奇瑞控股": ["奇瑞汽车"],
    "长安汽车": ["长安汽车"],
    "长城汽车": ["长城汽车"],
    "吉利汽车": ["吉利汽车"],
    "比亚迪": ["比亚迪汽车", "比亚迪"],
    "江淮汽车": ["江淮汽车"],
    "东风汽车": ["东风汽车"],
    "北汽集团": ["北京汽车制造厂", "北汽乘用车"],
    "中国重汽": [],
}


def parse_nev():
    out = {}
    for f in sorted(glob.glob(os.path.join(HERE, '.cache_cpca_text', '20*.txt'))):
        key = os.path.basename(f)[:-4]
        t = open(f, encoding='utf-8', errors='ignore').read()
        m = re.search(
            r'(?:厂商出口方面|新能源出口方面)(?:优秀的企业是)?[：:]?\s*(.{20,1600}?)'
            r'(?:其他车企|从自主品牌出口市场|总体来看|从海外体系建设|$)', t, re.S)
        if not m:
            continue
        seg = re.sub(r'[\s\n]+', '', m.group(1))
        d = {}
        for name, v in re.findall(r'([\u4e00-\u9fa5A-Za-z]+)[（(：:]?([\d,，]+)辆', seg):
            vv = v.replace(',', '').replace('，', '').strip()
            if vv.isdigit():
                d[name] = int(vv)
        if d:
            out[key] = d
    return out


def build_export():
    nev = parse_nev()
    months = []
    y, m = 2024, 1
    while (y, m) <= (2026, 11):
        months.append('%d-%02d' % (y, m))
        m += 1
        if m > 12:
            y, m = y + 1, 1
    series = {}
    for b in MAP:
        arr = []
        for k in months:
            d = nev.get(k, {})
            hit = any(x in d for x in MAP[b]) if MAP[b] else False
            arr.append(sum(d.get(x, 0) for x in MAP[b]) if hit else None)
        series[b] = arr
    annual = {
        "2024": {"上汽集团": 107.1, "奇瑞控股": 114.4, "长安汽车": 53.6, "长城汽车": 45.3,
                 "吉利汽车": 53.2, "比亚迪": 43.3, "江淮汽车": None, "东风汽车": None,
                 "北汽集团": None, "中国重汽": 13.5},
        "2025": {"上汽集团": 95.0, "奇瑞控股": 134.4, "长安汽车": 63.7, "长城汽车": 50.6,
                 "吉利汽车": 60.6, "比亚迪": 105.4, "江淮汽车": 22.2, "东风汽车": 28.0,
                 "北汽集团": 30.8, "中国重汽": 15.0},
        "2026YTD": {"上汽集团": 93.2, "奇瑞控股": 133.8, "长安汽车": None, "长城汽车": None,
                    "吉利汽车": None, "比亚迪": 116.2, "江淮汽车": None, "东风汽车": None,
                    "北汽集团": None, "中国重汽": 16.1},
    }
    meta = {
        "nev": "乘联分会 CPCA《全国乘用车市场分析》月度正文「厂商出口方面优秀的企业」段落（新能源乘用车厂商出口，辆）",
        "annual": "中国汽车工业协会 CAAM 整车出口企业排名、上市公司年报及公开报道（万辆，含商用车）",
        "note": "中国重汽年度为重卡出口（2024 官方 13.5 万、2025 约 15 万、2026 为 1-9 月 16.1 万），与其他集团整车口径不完全可比。新能源出口为乘联会厂商口径（含纯电/插混/增程）；「上汽集团」=上汽乘用车+上汽通用五菱+上汽大通。空白=当月未进入乘联会披露名单，不等于出口为 0。中国重汽以重卡出口为主，未纳入乘联会新能源乘用车榜。年度整车出口含商用车，与月度新能源出口口径不同，不可直接比较。",
    }
    return {"months": months, "series": series, "annual": annual, "meta": meta}


def main():
    raw = json.load(open(os.path.join(HERE, 'overseas_factories.json'), encoding='utf-8'))
    geo = json.load(open(os.path.join(HERE, 'overseas_geo_cache.json'), encoding='utf-8'))
    facts = []
    for r in raw['factories']:
        k = r['country'] + '|' + r['city']
        ll = geo.get(k) or [39.9, 116.4]
        f = dict(r)
        f['lat'], f['lng'] = ll[0], ll[1]
        facts.append(f)
    exp = build_export()
    out = {
        "meta": {
            "generated": time.strftime('%Y-%m-%d %H:%M'),
            "brands": list(MAP.keys()),
            "sources": raw['sources'],
            "export": exp['meta'],
            "note": "海外工厂为公开报道人工整理，产能多为规划值而非实际产量；「实际产量/交付」仅在有明确披露时填写并注明统计时点，留空代表未取得可核验公开值。工厂状态按最近一次公开披露标注，项目进度可能变化。",
        },
        "factories": facts,
        "export": {"months": exp['months'], "series": exp['series'], "annual": exp['annual']},
    }
    js = ('/* 由 build_overseas.py 自动生成，请勿手改。来源见 meta.sources */\n'
          'window.OVERSEAS_DATA = ' + json.dumps(out, ensure_ascii=False, separators=(',', ':')) + ';\n')
    p = os.path.join(HERE, '..', 'data', 'overseas_data.js')
    open(p, 'w', encoding='utf-8').write(js)
    print('written', p, len(js), 'facts', len(facts))
    for b in out['meta']['brands']:
        arr = exp['series'][b]
        print(b, 'months', sum(v is not None for v in arr), 'last', arr[-1])


if __name__ == '__main__':
    main()
