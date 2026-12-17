#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""更新后自检：数据是否完整、是否够新、关键口径与龙头标的是否齐全。失败则退出码 1，CI 不会提交。"""
import json, os, sys
from datetime import datetime, timezone

BASE = os.environ.get("ETF_HOME") or os.path.dirname(os.path.abspath(__file__))
OUTJS = os.environ.get("ETF_OUT") or os.path.join(BASE, "..", "data.js")

errs, warns = [], []
try:
    s = open(OUTJS, encoding="utf-8").read()
    d = json.loads(s.split("=", 1)[1].rstrip().rstrip(";"))
except Exception as e:
    print("FATAL 无法解析 data.js:", e)
    sys.exit(1)

meta = d.get("meta", {})
dd = meta.get("data_date")
try:
    age = (datetime.now(timezone.utc).date() - datetime.strptime(dd, "%Y-%m-%d").date()).days
except Exception:
    age = 999
if age > 5:
    errs.append(f"data_date={dd} 已过期 {age} 天")

cats = d.get("cats", [])
if len(cats) < 20:
    errs.append(f"类别数只有 {len(cats)}（应 ≥20）")

all_codes = set()
us_equity_count = 0
for c in cats:
    if len(c.get("dates", [])) < 60 or len(c.get("flows", [])) < 60:
        errs.append(f"{c.get('short')} 序列过短 ({len(c.get('flows', []))})")
    if not c.get("amt_daily"):
        errs.append(f"{c.get('short')} 缺少日均成交额")
    i20 = c.get("intensity20")
    if i20 is None or abs(i20) > 120:
        errs.append(f"{c.get('short')} 强度异常 {i20}")
    fsum = round(sum(f.get("f20", 0.0) for f in c.get("funds", [])), 2)
    if abs(fsum - c.get("f20", 0.0)) > max(1.0, abs(fsum) * 0.03):
        warns.append(f"{c.get('short')} 类别 f20={c.get('f20')} 与成分之和 {fsum} 存在偏差")
    for f in c.get("funds", []):
        all_codes.add(f["code"])
    if c.get("mkt") == "US":
        us_equity_count += len(c.get("funds", []))

# 关键龙头标的不可静默丢失
for must in ("IBIT", "VOO", "SPY", "QQQ", "GLD", "sh518880", "sh510300", "hk02800", "hk03033"):
    if must not in all_codes:
        errs.append(f"核心龙头标的 {must} 缺失")

if us_equity_count < 45:
    errs.append(f"美股股票 ETF 仅抓到 {us_equity_count} 只（目标前 50 大）")

# 国家队载体必须严格为 21 只
st = d.get("state_team", {})
if st.get("n", 0) != 21:
    errs.append(f"国家队载体数量异常：{st.get('n')} 只（应严格保持 21 只）")
for k in ("intensity1", "intensity5", "intensity20"):
    v = st.get(k)
    if v is None or abs(v) > 100:
        errs.append(f"国家队 {k}={v} 越界（应 ≤100%）")

fd = d.get("feeders", {})
if not fd.get("cats"):
    errs.append("feeders 为空")
else:
    n = sum(c.get("n", 0) for c in fd["cats"].values())
    if n < 30:
        errs.append(f"联接基金只抓到 {n} 只")
    if not fd.get("asof"):
        errs.append("联接基金净值日期缺失")

# 一致性：国家队 20 日强度应等于 20 日净流入 ÷ 20 日成交额
try:
    calc = st["f20"] / st["turn20"] * 100
    if abs(calc - st["intensity20"]) > 0.2:
        warns.append(f"国家队 i20 口径不一致 {calc:.1f} vs {st['intensity20']}")
except Exception:
    pass

print(f"data_date={dd} (滞后 {age} 天)  类别={len(cats)}  总ETF={len(all_codes)}  美股股票={us_equity_count}  国家队={st.get('n')} 只 "
      f"i1/i5/i20={st.get('intensity1')}/{st.get('intensity5')}/{st.get('intensity20')}  "
      f"联接={sum(c.get('n',0) for c in fd.get('cats',{}).values())} 只  asof={fd.get('asof')}")
for w in warns:
    print("WARN", w)
if errs:
    for e in errs:
        print("FAIL", e)
    sys.exit(1)
print("OK 自检通过")
