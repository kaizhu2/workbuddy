#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
半导体现货价日度抓取器
数据源：
  1. https://www.dramexchange.com/
  2. https://www.trendforce.cn/price/dram/dram_spot
  3. https://www.trendforce.cn/price/flash/flash_spot
输出：semiconductor/data/daily_prices.json（追加历史 + 当日快照）
说明：TrendForce 与 DRAMeXchange 同集团、价格一致；cn 站额外覆盖 SO-DIMM/NAND MLC/OEM SSD。
      历史序列由本脚本从上线日起逐日累积（付费墙无法一次抓回历史）。
"""
import json, os, re, sys, datetime
import requests
from bs4 import BeautifulSoup

# GitHub Actions runner 使用 UTC，而业务口径与源站均为北京时间(UTC+8)。
# 统一用北京时间记日期/抓取时间，避免凌晨定时任务把日期记成前一天。
CN_TZ = datetime.timezone(datetime.timedelta(hours=8))
def cn_today():
    return datetime.datetime.now(CN_TZ).date().isoformat()
def cn_stamp():
    return datetime.datetime.now(CN_TZ).strftime('%Y-%m-%d %H:%M')

UA = {'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36'}
HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.normpath(os.path.join(HERE, '..', 'data', 'daily_prices.json'))
SOURCES = {
    'dxe': 'https://www.dramexchange.com/',
    'tf_dram': 'https://www.trendforce.cn/price/dram/dram_spot',
    'tf_flash': 'https://www.trendforce.cn/price/flash/flash_spot',
}

def num(x):
    x = x.replace(',', '').replace('▲', '').replace('▼', '').replace('—', '').replace('%', '').strip()
    m = re.search(r'-?\d+\.?\d*', x)
    return float(m.group()) if m else None

AVG_KEYS = ('盘平均', '均价', '盘平', 'Average', 'Avg')
CHG_KEYS = ('涨跌', 'Change')

def parse_table(tbl):
    rows = tbl.find_all('tr')
    if len(rows) < 2:
        return []
    hdr = [' '.join(c.get_text(' ', strip=True).split()) for c in rows[0].find_all(['th', 'td'])]
    out = []
    for r in rows[1:]:
        cells = [' '.join(c.get_text(' ', strip=True).split()) for c in r.find_all(['th', 'td'])]
        if len(cells) < 3 or not cells[0]:
            continue
        avg = None; chg = None
        for i, h in enumerate(hdr):
            if i >= len(cells): break
            if avg is None and any(k in h for k in AVG_KEYS):
                avg = num(cells[i])
            if chg is None and any(k in h for k in CHG_KEYS):
                chg = num(cells[i])
        if avg is None:  # 无明确均价列时取倒数第2个数值列（跳过走势图按钮）
            nums = [num(c) for c in cells[1:] if num(c) is not None]
            avg = nums[-2] if len(nums) >= 2 else (nums[0] if nums else None)
        out.append({'name': cells[0], 'avg': avg, 'chg': chg})
    return out

SRC_PRIORITY = {'dxe': 1, 'tf_dram': 2, 'tf_flash': 2}  # cn 站表头更清晰，优先覆盖

def fetch():
    snapshot = {'items': {}, 'updated': {}}
    for key, url in SOURCES.items():
        try:
            r = requests.get(url, headers=UA, timeout=30)
            soup = BeautifulSoup(r.text, 'html.parser')
            # 更新时间戳
            txt = ' '.join(soup.get_text(' ', strip=True).split())
            m = re.search(r'更新日期\s*([\d\-]+)\s*([\d:]+)', txt) or re.search(r'Last Update[:\s]*([\d.]+)\s*([\d:]+)', txt)
            snapshot['updated'][key] = (m.group(1) + ' ' + m.group(2)) if m else ''
            for tbl in soup.find_all('table'):
                for item in parse_table(tbl):
                    nm = item['name']
                    if item['avg'] is None:
                        continue
                    # 过滤导航/说明文字误抓：名称过长或含明显非产品关键词
                    if len(nm) > 40 or any(kw in nm for kw in ('Loading', 'LastUpdate', 'Contract Price', 'StartUpdate', 'search method', 'display content', 'Brand Interface')):
                        continue
                    k = re.sub(r'\s+', '', nm)
                    rec = snapshot['items'].setdefault(k, {'name': nm, 'avg': item['avg'], 'chg': item['chg'], 'src': [], '_p': 0})
                    if key not in rec['src']:
                        rec['src'].append(key)
                    # 高优先级来源覆盖数值
                    if SRC_PRIORITY.get(key, 0) >= rec['_p']:
                        rec['avg'] = item['avg']; rec['chg'] = item['chg']; rec['_p'] = SRC_PRIORITY.get(key, 0)
            print(f'  {key}: {len(snapshot["items"])} items cum, updated={snapshot["updated"][key]}')
        except Exception as e:
            print(f'  {key} ERROR: {e}', file=sys.stderr)
    for rec in snapshot['items'].values():
        rec.pop('_p', None)
    return snapshot

def main():
    print('抓取现货价快照...')
    snap = fetch()
    today = cn_today()
    hist = {'meta': {'sources': SOURCES, 'note': 'TrendForce/DRAMeXchange 同集团现货价；历史由脚本逐日累积，付费墙无法回补。',
                     'lastFetch': cn_stamp()},
            'dates': [], 'series': {}}
    if os.path.exists(DATA):
        try:
            hist = json.load(open(DATA, encoding='utf-8'))
        except Exception:
            pass
    # 当日快照写入 series（每个产品按日期追加）
    for k, rec in snap['items'].items():
        s = hist['series'].setdefault(k, {'name': rec['name'], 'src': rec['src'], 'points': []})
        src = rec['src']
        if 'tf_dram' in src or 'tf_flash' in src:
            s['src'] = src
        pts = s['points']
        if not pts or pts[-1]['d'] != today:
            pts.append({'d': today, 'a': rec['avg'], 'c': rec['chg']})
        else:
            pts[-1] = {'d': today, 'a': rec['avg'], 'c': rec['chg']}
        if len(pts) > 400:
            s['points'] = pts[-400:]
    if today not in hist['dates']:
        hist['dates'].append(today)
    hist['meta']['lastFetch'] = cn_stamp()
    hist['meta']['updated'] = snap['updated']
    os.makedirs(os.path.dirname(DATA), exist_ok=True)
    json.dump(hist, open(DATA, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print(f'写入 {DATA}: {len(hist["series"])} 个产品, {len(hist["dates"])} 个日期')

if __name__ == '__main__':
    main()
