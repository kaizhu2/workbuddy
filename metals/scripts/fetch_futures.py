#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""有色金属研究终端 · 期货主力连续日线抓取（统一路由 tools/data_fetcher.py）"""
import datetime
import os
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, '..', '..'))
sys.path.insert(0, REPO)

from tools.data_fetcher import fetch_sina_futures_kline, safe_write_json

OUT = os.path.normpath(os.path.join(HERE, '..', 'data', 'futures_hist.json'))
SYMS = {
    'CU0': '沪铜主力', 'AL0': '沪铝主力', 'LC0': '碳酸锂主力', 'AU0': '沪金主力',
    'AG0': '沪银主力', 'NI0': '沪镍主力', 'SN0': '沪锡主力', 'ZN0': '沪锌主力',
}
MAX_BARS = 780  # 3年交易日窗口


def fetch(sym, tries=3):
    return fetch_sina_futures_kline(sym)


def main():
    out = {
        'meta': {
            'asof': datetime.datetime.now().strftime('%Y-%m-%d %H:%M'),
            'source': '新浪财经期货主力连续 InnerFuturesNewService.getDailyKLine (tools/data_fetcher)',
            'note': '主力连续合约换月跳空，价格用于趋势观察，非可交易连续序列',
        },
        'series': {},
    }
    for sym, name in SYMS.items():
        print('抓取', name, sym, '...', flush=True)
        k = fetch(sym)
        out['series'][sym] = {'name': name, 'bars': k[-MAX_BARS:]}
        print('  ', len(k), 'bars, last', k[-1] if k else None, flush=True)
        time.sleep(0.3)
    if safe_write_json(OUT, out, min_items=2):
        print('写入', OUT, os.path.getsize(OUT), 'bytes')


if __name__ == '__main__':
    main()
