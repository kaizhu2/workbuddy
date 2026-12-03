# -*- coding: utf-8 -*-
"""抓取「下一财年一致预期营收增速」（stockanalysis forecast 页），追加到 market_data.py。

为什么单独抓：
  Forward PS 需要 NTM 每股营收。原先用「一致预期 EPS 增速」近似，遇到京东这种
  利润率大幅修复的公司（EPS +111%，营收只 +4%）会把 PS 打掉一半，明显失真。
  这里直接取分析师对下一财年营收增速的共识。
"""
import re, sys, time, json
import requests

sys.path.insert(0, "/workspace/hk-valuation")
from constants import HSI, HSTECH

HDR = {"User-Agent": ("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
                      "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0 Safari/537.36")}

CODES = []
for c, _, _ in HSI + HSTECH:
    if c not in CODES:
        CODES.append(c)


def parse(t):
    rows = re.findall(r"<tr[^>]*>(.*?)</tr>", t, re.S)
    for row in rows:
        cells = [re.sub(r"<[^>]+>", "", c).strip()
                 for c in re.findall(r"<t[hd][^>]*>(.*?)</t[hd]>", row, re.S)]
        if cells and cells[0] == "Revenue Growth":
            vals = cells[1:]
            # 取最后一个能解析成百分数的列（即最近的预测年份）
            for v in reversed(vals):
                m = re.match(r"^(-?\d+(?:\.\d+)?)%$", v)
                if m:
                    return float(m.group(1))
    return None


def main():
    out = {}
    for code in CODES:
        num = code.split(".")[0]
        try:
            r = requests.get(f"https://stockanalysis.com/quote/hkg/{num}/forecast/", headers=HDR, timeout=25)
            g = parse(r.text) if r.status_code == 200 else None
        except Exception as e:
            g = None
        out[code] = g
        print(code, g)
        time.sleep(0.15)

    path = "/workspace/hk-valuation/market_data.py"
    s = open(path, encoding="utf-8").read()
    s = re.sub(r"\nREV_GROWTH = \{.*?\}\n", "\n", s, flags=re.S)
    s += "\n# 下一财年一致预期营收增速（%），stockanalysis forecast 页；None = 券商无覆盖\n"
    s += "REV_GROWTH = " + json.dumps(out).replace("null", "None") + "\n"
    open(path, "w", encoding="utf-8").write(s)
    print("ok", sum(1 for v in out.values() if v is not None), "/", len(out))


if __name__ == "__main__":
    main()
