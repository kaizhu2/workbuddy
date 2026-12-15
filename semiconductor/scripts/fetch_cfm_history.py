#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
CFM 闪存市场 · 历史价格抓取器（并发 + 增量落盘）
=====================================================
从 CFM 闪存市场(www.chinaflashmarket.com)产品页内联 sampleData 提取历史价格序列。

数据特点：
  - 来源：CFM 闪存市场公开产品页（周低点/周高点/本周价，美元计价）
  - 频率：周度；页面公开"最近三个月"(13周) 与 "最近半年"(26周)
  - 覆盖：DDR4/DDR5/RDIMM/SSD/eMMC/eMCP/UFS/LPDDR 等约 40 个产品
  - CFM 站点响应极慢且不稳定，故采用并发抓取 + 逐页增量落盘，中断也不丢数据

口径警告（重要）：
  - CFM 价格是"周度现货价"，与 DRAMeXchange/TrendForce 的"日度现货价"口径不同；
    两者不可混算为同一序列。本抓取器输出独立文件 data/cfm_history.json，
    前端单独展示，页面明确标注来源与口径。

输出：semiconductor/data/cfm_history.json
用法：
  python3 fetch_cfm_history.py              # 抓取最近半年（26周）
  python3 fetch_cfm_history.py --months 3   # 抓取最近三个月
  python3 fetch_cfm_history.py --workers 10 # 自定义并发数
"""
import json, os, re, sys, datetime, time, threading
import requests
from concurrent.futures import ThreadPoolExecutor, as_completed

UA = {'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36'}
HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.normpath(os.path.join(HERE, '..', 'data', 'cfm_history.json'))
BASE = 'https://www.chinaflashmarket.com'

# 产品清单（从 CFM 首页提取并固定；避免每次抓首页超时）
PRODUCTS = [
    ("/price/ews/100222", "DDR4 16Gb 3200"),
    ("/price/ews/100221", "DDR4 8Gb 3200"),
    ("/price/ews/100265", "DDR5 24Gb Major"),
    ("/price/ews/100266", "DDR5 16Gb Major"),
    ("/price/ews/100267", "DDR5 16Gb eTT"),
    ("/price/ems/100262", "DDR5 RDIMM 32GB"),
    ("/price/ews/100322", "DDR5 UDIMM 8GB 5600"),
    ("/price/ews/100323", "DDR5 UDIMM 8GB 6000"),
    ("/price/ews/100268", "DDR5 UDIMM 16GB 5600"),
    ("/price/ews/100320", "DDR5 SODIMM 8GB 5600"),
    ("/price/ews/100321", "DDR5 SODIMM 16GB 5600"),
    ("/price/ews/100231", "SSD(PCIe 3.0) 256GB"),
    ("/price/ews/100232", "SSD(PCIe 3.0) 512GB"),
    ("/price/ews/100233", "SSD(PCIe 3.0) 1TB"),
    ("/price/ews/100243", "SSD(PCIe 4.0) 512GB"),
    ("/price/ews/100244", "SSD(PCIe 4.0) 1TB"),
    ("/price/ews/100245", "SSD(PCIe 4.0) 2TB"),
    ("/price/ews/100172", "SSD(PCIe 3.0) 256GB"),
    ("/price/ews/100173", "SSD(PCIe 3.0) 512GB"),
    ("/price/ews/100250", "SSD(PCIe 3.0) 1TB"),
    ("/price/ews/100251", "SSD(PCIe 4.0) 512GB"),
    ("/price/ews/100252", "SSD(PCIe 4.0) 1TB"),
    ("/price/ews/100253", "SSD(PCIe 4.0) 2TB"),
    ("/price/ews/100324", "LPDDR5X 128Gb"),
    ("/price/ews/100325", "LPDDR5X 96Gb"),
    ("/price/ews/100326", "LPDDR5X 64Gb"),
    ("/price/ews/100142", "eMMC 64GB 5.1"),
    ("/price/ews/100143", "eMMC 128GB 5.1"),
    ("/price/ews/100260", "eMMC 256GB 5.1"),
    ("/price/ews/100180", "eMCP 64GB+32Gb"),
    ("/price/ews/100209", "eMCP 128GB+32Gb"),
    ("/price/ews/100181", "eMCP 128GB+48Gb"),
    ("/price/ews/100234", "UFS 2.2 64GB(现货)"),
    ("/price/ews/100185", "UFS 2.2 128GB(现货)"),
    ("/price/ews/100186", "UFS 2.2 256GB(现货)"),
    ("/price/ews/100238", "uMCP 4GB+128GB"),
    ("/price/ews/100239", "uMCP 6GB+128GB"),
    ("/price/ews/100240", "uMCP 8GB+128GB"),
    ("/price/ews/100263", "eMMC 32GB"),
    ("/price/ews/100264", "eMMC 16GB"),
]

_lock = threading.Lock()


def parse_sample_data(html, fetch_year, fetch_month):
    m = re.search(r'(?:var\s+)?sampleData\s*=\s*(\[.*?\]);', html, re.S)
    if not m:
        return None
    try:
        arr = json.loads(m.group(1))
    except Exception:
        return None
    by_cat = {}
    for rec in arr:
        d, v, cat = rec.get('date'), rec.get('value'), rec.get('category')
        if not d or v is None or not cat:
            continue
        parts = d.replace('-', '/').split('/')
        if len(parts) != 2:
            continue
        try:
            mo, day = int(parts[0]), int(parts[1])
        except ValueError:
            continue
        # 跨年推断：数据月份 > 抓取月份+2 视为上一年（如抓取在1月，数据12月属上年）
        year = fetch_year - 1 if mo > fetch_month + 2 else fetch_year
        iso = f'{year:04d}-{mo:02d}-{day:02d}'
        # 统一 category 键名（去掉 ($) 等）
        cat_key = re.sub(r'\s*\(.*?\)\s*', '', cat).strip()
        by_cat.setdefault(cat_key, {})[iso] = v
    return by_cat or None


def fetch_one(path, name, months, fetch_year, fetch_month, retries=2):
    # CFM 页面：无后缀=最近3个月(13周)，/2=最近半年(26周)，/1=最近3个月
    # months>=6 走半年档(/2)，否则走三个月档(/1)
    suffix = '/2' if months >= 6 else '/1'
    url = BASE + path + suffix
    last_err = ''
    for attempt in range(retries + 1):
        try:
            r = requests.get(url, headers=UA, timeout=(12, 40))
            r.raise_for_status()
            data = parse_sample_data(r.text, fetch_year, fetch_month)
            if not data:
                return None, 'no sampleData'
            avg = data.get('本周价') or data.get('本周均价') or {}
            low = data.get('周低点') or {}
            high = data.get('周高点') or {}
            dates = sorted(avg.keys())
            if not dates:
                return None, 'no 本周价 series'
            points = [{'d': d, 'a': avg.get(d), 'l': low.get(d), 'h': high.get(d)} for d in dates]
            return {'id': path.replace('/price/', '').replace('/', '_'), 'path': path,
                    'name': name, 'src': 'cfm', 'points': points}, None
        except Exception as e:
            last_err = f'{type(e).__name__}: {str(e)[:50]}'
            time.sleep(1 + attempt)
    return None, last_err


def main():
    months = 6
    workers = 8
    if '--months' in sys.argv:
        try: months = int(sys.argv[sys.argv.index('--months') + 1])
        except Exception: pass
    if '--workers' in sys.argv:
        try: workers = int(sys.argv[sys.argv.index('--workers') + 1])
        except Exception: pass
    now = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=8)))
    fetch_year, fetch_month = now.year, now.month

    print('=== CFM 历史价格抓取（并发） ===', flush=True)
    print(f'周期: 最近{months}个月 | 产品:{len(PRODUCTS)} | 并发:{workers}', flush=True)

    results = []
    with ThreadPoolExecutor(max_workers=workers) as ex:
        futs = {ex.submit(fetch_one, p, n, months, fetch_year, fetch_month): (p, n) for p, n in PRODUCTS}
        done = 0
        for fut in as_completed(futs):
            done += 1
            rec, err = fut.result()
            if rec:
                results.append(rec)
                print(f'  [{done}/{len(PRODUCTS)}] OK {rec["name"]}: {len(rec["points"])}周', flush=True)
            else:
                print(f'  [{done}/{len(PRODUCTS)}] SKIP {futs[fut][1]}: {err}', flush=True)
            # 每抓到一批就增量落盘（中断不丢）
            if done % 8 == 0 or done == len(PRODUCTS):
                save(results, months, now)

    save(results, months, now)
    print(f'\n完成: {len(results)}/{len(PRODUCTS)} 个产品', flush=True)


def save(results, months, now):
    out = {
        'meta': {
            'source': 'CFM闪存市场 (www.chinaflashmarket.com)',
            'source_url': BASE,
            'frequency': 'weekly',
            'window': f'最近{months}个月',
            'unit': 'USD',
            'note': 'CFM 公开周度现货价（周低/周高/本周价）。口径与 DRAMeXchange/TrendForce 日度现货价不同，'
                    '为独立历史序列，不可与日度数据混算。页面公开最近半年，更早历史需付费。',
            'fetchedAt': now.strftime('%Y-%m-%d %H:%M'),
            'productCount': len(results),
        },
        'products': sorted(results, key=lambda x: x['name']),
    }
    os.makedirs(os.path.dirname(DATA), exist_ok=True)
    json.dump(out, open(DATA, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))


if __name__ == '__main__':
    main()
