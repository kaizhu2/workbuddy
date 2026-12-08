#!/usr/bin/env python3
"""修正 live_config.js 中明显错误的 GICS 行业分类，并重算配对池的层级标签。

来源核对：东方财富港股 F10「所属行业」（BELONG_INDUSTRY）+ 人工确认。
只修正确凿的错误（如古茗被标成 Capital Markets、兖煤澳洲被标成 Food Products）。

配对池条目结构：[target, other, level, note, group, indA, indB, secA, secB]
重算规则（L1N/L1S 次新股路径保持不变）：
  同二级行业 → L1；同 Sector 不同行业 → L2；跨 Sector → L3
"""
import json, io, re, sys

PATH = "/workspace/workbuddy/longshort/live_config.js"

# code: (industry, sector, 备注)
FIX = {
    "01364": ("Hotels, Restaurants & Leisure", "Consumer Discretionary", "古茗：现制茶饮连锁，原误标 Capital Markets/Financials"),
    "03668": ("Oil, Gas & Consumable Fuels", "Energy", "兖煤澳洲：煤炭，原误标 Food Products/Staples"),
    "01277": ("Oil, Gas & Consumable Fuels", "Energy", "力量发展：煤炭，原误标 Real Estate"),
    "00165": ("Capital Markets", "Financials", "光大控股：金融控股，原误标 Real Estate"),
    "02450": ("Construction Materials", "Materials", "淮北绿金：绿色建材，原误标 Oil & Gas/Energy"),
    "03288": ("Food Products", "Consumer Staples", "海天味业：调味品，原误标 Chemicals/Materials"),
    "02685": ("Consumer Finance", "Financials", "量化派：助贷/AI 金融，原误标 Health Care"),
    "06681": ("Health Care Equipment & Supplies", "Health Care", "脑动极光：数字疗法，原误标 Communication Services"),
    "06699": ("Health Care Equipment & Supplies", "Health Care", "时代天使：隐形正畸，原误标 Software/IT"),
    "01405": ("Hotels, Restaurants & Leisure", "Consumer Discretionary", "达势股份：达美乐中国，原误标 Food Products/Staples"),
    "01833": ("Health Care Providers & Services", "Health Care", "平安好医生：互联网医疗，原误标 Specialty Retail"),
    "00020": ("Software", "Information Technology", "商汤：AI 软件，原误标 Broadline Retail"),
    "00136": ("Media", "Communication Services", "中国儒意：影视内容，原误标 Textiles/Discretionary"),
    "00326": ("Media", "Communication Services", "中国星集团：影视，原误标 Leisure Products"),
    "00995": ("Transportation Infrastructure", "Industrials", "皖通高速：收费公路，原误标 Electric Utilities"),
    "02670": ("Machinery", "Industrials", "云迹科技：服务机器人，原误标 Health Care"),
    "00631": ("Machinery", "Industrials", "三一国际：矿山机械，原误标 Electronic Equipment/IT"),
    "00819": ("Electrical Equipment", "Industrials", "天能动力：动力电池，原误标 Electronic Equipment/IT"),
    "01286": ("Machinery", "Industrials", "鹰普精密：精密铸件，原误标 Technology Hardware/IT"),
    "00392": ("Gas Utilities", "Utilities", "北京控股：燃气公用，原误标 Beverages/Staples"),
    "06069": ("Consumer Finance", "Financials", "盛业：供应链金融，原误标 Professional Services"),
    "02858": ("Consumer Finance", "Financials", "易鑫集团：汽车金融，原误标 Software/IT"),
    "00751": ("Household Durables", "Consumer Discretionary", "创维集团：电视/家电，原误标 Technology Hardware/IT"),
    "02698": ("Personal Care Products", "Consumer Staples", "乐舒适：婴童护理，原误标 Textiles/Discretionary"),
    "02517": ("Food Products", "Consumer Staples", "锅圈：食材零售，原误标 Hotels/Discretionary"),
    "02276": ("Health Care Equipment & Supplies", "Health Care", "康耐特光学：镜片，原误标 Textiles/Discretionary"),
    "00568": ("Oil, Gas & Consumable Fuels", "Energy", "山东墨龙：油田装备，原误标 Chemicals/Materials"),
    "00586": ("Construction & Engineering", "Industrials", "海螺创业：环保工程，原误标 Water Utilities"),
    "03393": ("Electronic Equipment, Instruments & Components", "Information Technology", "威胜控股：智能电表，原误标 Gas Utilities"),
    "06656": ("Electrical Equipment", "Industrials", "思格新能源：储能逆变器，原误标 Utilities"),
    "00753": ("Passenger Airlines", "Industrials", "国航：仅修正行业标签（原 Aerospace & Defense）"),
    "02588": ("Passenger Airlines", "Industrials", "中银航空租赁：仅修正行业标签（原 Aerospace & Defense）"),
}

NOTE = {
    "L1": "同 GICS 二级行业",
    "L2": "兄弟行业：同 Sector 内业务相近",
    "L3": "跨一级行业（协整 + 因子双重确认）",
    "L1N": "次新股 / 同 GICS 二级行业",
    "L1S": "次新股 / 短窗配对",
}


def main():
    src = io.open(PATH, encoding="utf-8").read()
    head = "window.STOCK_CFG="
    i = src.index(head)
    body = src[i + len(head):].strip()
    tail = ";" if body.endswith(";") else ""
    cfg = json.loads(body.rstrip(";"))

    uni, pool = cfg["uni"], cfg["pool"]
    changed = []
    for code, (ind, sec, why) in FIX.items():
        if code not in uni:
            print("!! 不在 universe:", code)
            continue
        old = (uni[code][1], uni[code][2])
        if old == (ind, sec):
            continue
        uni[code][1] = ind
        uni[code][2] = sec
        changed.append((code, uni[code][0], old, (ind, sec), why))

    # 重算配对池层级（涉及变更标的的条目；其余条目层级保持原样）
    touched = set(c for c, *_ in changed)
    relabeled = 0
    for key, ent in pool.items():
        for dirn in ("long", "short"):
            for e in ent.get(dirn, []):
                tgt, oth, lvl = e[0], e[1], e[2]
                e[5], e[6] = uni[tgt][1], uni[oth][1]
                e[7], e[8] = uni[tgt][2], uni[oth][2]
                if tgt not in touched and oth not in touched:
                    continue
                if lvl in ("L1N", "L1S"):
                    continue
                new = "L1" if e[5] == e[6] else ("L2" if e[7] == e[8] else "L3")
                if new != lvl:
                    e[2] = new
                    e[3] = e[4] = NOTE[new]
                    relabeled += 1
        # lt/st 模板对同样重算不了层级（无层级字段），保持

    out = head + json.dumps(cfg, ensure_ascii=False, separators=(",", ":")) + tail + "\n"
    io.open(PATH, "w", encoding="utf-8").write(out)

    print("修正分类 %d 只，重标配对层级 %d 条" % (len(changed), relabeled))
    for c, n, old, new, why in changed:
        print("  %s %-18s %s/%s → %s/%s  # %s" % (c, n, old[1], old[0], new[1], new[0], why))


if __name__ == "__main__":
    main()
