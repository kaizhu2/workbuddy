#!/usr/bin/env python3
"""补充行业市值数据（腾讯实时行情 field 44 = 港股部分市值，单位亿港元）。

港股 H 股（AH 两地上市）的 field 45 是公司总市值（含非港股股本），field 44
才是港股部分市值（H 股股本 × 港股价格）；纯港股两者相同。页面统一采用
field 44，避免把 A 股 / 其他市场股本计入港股市值。

个股日成交额优先使用 fetch_data.py 输出的最新完整交易日成交额缓存
（.hk_recent_cache.json），避免每日 CI 在盘中（如 09:43）运行时用残缺
的实时 f[37] 覆盖完整日成交额。
"""
import json, os, re, requests, concurrent.futures
from collections import defaultdict

REPO = os.environ.get("REPO") or os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
UA = "Mozilla/5.0 (compatible; Google-Agent; +https://developers.google.com/crawling/docs/crawlers-fetchers/google-agent)"
HEADERS = {"User-Agent": UA, "Referer": "https://gu.qq.com/"}

path = f"{REPO}/crowding/data.js"
s = open(path, encoding="utf-8").read().replace("window.CROWD_DATA=", "", 1).rstrip().rstrip(";")
D = json.loads(s)
universe = D["universe"]
codes = list(universe.keys())

# 读取最近完整交易日的个股成交额缓存（亿港元）
last_amt_cache = {}
cache_path = f"{REPO}/crowding/.hk_recent_cache.json"
if os.path.exists(cache_path):
    try:
        last_amt_cache = json.load(open(cache_path, encoding="utf-8")).get("last_amt_yi") or {}
    except Exception:
        last_amt_cache = {}


def fetch_batch(batch):
    url = "https://qt.gtimg.cn/q=" + ",".join("hk" + c for c in batch)
    try:
        r = requests.get(url, headers=HEADERS, timeout=25)
        r.encoding = "gbk"
        out = {}
        for m in re.finditer(r'v_hk(\d{5})="([^"]*)"', r.text):
            code, f = m.group(1), m.group(2).split("~")
            if len(f) > 45:
                try:
                    cap = float(f[44])           # 港股部分市值（H股股本×港股价格），亿港元
                except ValueError:
                    cap = 0.0
                try:
                    live_amt = float(f[37]) / 1e8     # 成交额：港元 -> 亿港元
                except ValueError:
                    live_amt = 0.0
                # 优先采用最新完整交易日成交额，避免盘中快照被 0 或极小值污染
                amt = last_amt_cache.get(code, live_amt)
                out[code] = (cap, amt)
        return out
    except Exception:
        return {}


batches = [codes[i:i + 80] for i in range(0, len(codes), 80)]
mcap_by_code = {}
with concurrent.futures.ThreadPoolExecutor(max_workers=10) as ex:
    for out in ex.map(fetch_batch, batches):
        mcap_by_code.update(out)

ind_mcap = defaultdict(float)
ind_count = defaultdict(int)
for code, (cap, amt) in mcap_by_code.items():
    if code in universe:
        ind = universe[code][1]
        ind_mcap[ind] += cap
        ind_count[ind] += 1

D["mcap"] = {ind: round(v, 1) for ind, v in ind_mcap.items()}
D["mcapN"] = {ind: ind_count[ind] for ind in ind_mcap}
# 个股级别数据，供展开成分股使用：[港股部分市值(亿港元), 最新完整日成交额(亿港元)]
D["mcapStock"] = {code: [round(cap, 3), round(amt, 4)]
                  for code, (cap, amt) in mcap_by_code.items() if code in universe}

with open(path, "w", encoding="utf-8") as f:
    f.write("window.CROWD_DATA=")
    json.dump(D, f, separators=(",", ":"), ensure_ascii=False)
    f.write(";")

print(f" fetched {len(mcap_by_code)}/{len(codes)} stocks, {len(ind_mcap)} industries (cache_hits={len(last_amt_cache)})")
for ind in sorted(ind_mcap, key=lambda x: -ind_mcap[x])[:8]:
    print(f"  {ind_mcap[ind]:>10.0f} 亿  {ind} ({ind_count[ind]}只)")
