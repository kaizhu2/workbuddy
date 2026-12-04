#!/usr/bin/env python3
"""从 HKEX「List of Securities」提取普通股代码列表 → technical/tools/pool.json

GitHub Actions 每周构建 scores.json 的第一步；列表下载失败时保留旧 pool.json，
让 build_scores.js 仍可用上一周的股票池。
"""
import json
import io
import sys
import urllib.request

import openpyxl

URL = "https://www.hkex.com.hk/eng/services/trading/securities/securitieslists/ListOfSecurities.xlsx"
OUT = __file__.replace("pool_hkex.py", "pool.json")

# 只保留正股（排除权证、牛熊证、债券、ETP、REITs 等）
KEEP = {"Equity"}


def main() -> int:
    req = urllib.request.Request(URL, headers={"User-Agent": "Mozilla/5.0"})
    data = urllib.request.urlopen(req, timeout=90).read()
    wb = openpyxl.load_workbook(io.BytesIO(data))
    ws = wb[wb.sheetnames[0]]
    codes = []
    for row in ws.iter_rows(min_row=4, values_only=True):
        code, cat = row[0], row[2]
        if code is None or cat is None:
            continue
        code = str(code).strip()
        if not (code.isdigit() and len(code) == 5):
            continue
        if str(cat).strip() not in KEEP:
            continue
        # 排除人民币双柜台（代码 8 开头）
        if code.startswith("8"):
            continue
        # 排除除牌/待上市标记等（第 5 列后无强约束，直接全收）
        codes.append(code)
    codes = sorted(set(codes))
    with open(OUT, "w") as f:
        json.dump({"codes": codes, "n": len(codes)}, f)
    print(f"pool.json: {len(codes)} 只正股")
    return 0


if __name__ == "__main__":
    sys.exit(main())
