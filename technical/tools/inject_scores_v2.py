#!/usr/bin/env python3
"""CI 步骤：把训练好的新模型评分(comp_v2)补丁合并回每日重建的 scores.json。

background
----------
daily-scores-update workflow 每天用 build_scores.js 全量重建 scores.json，
会覆盖离线训练注入的 comp_v2。本脚本在 build_scores.js 之后运行，把
panel/scores_v2_patch.json（训练快照，静态）按 code merge 回去。

新评分是"权重训练快照"，不随每日行情变化；这是刻意的——权重来自固定样本内训练，
每日只更新基础行情/旧评分。补丁更新时需重跑 tools/train_weights_final.py + build_scores_v2.py。
"""
import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))  # technical/
SCORES = os.path.join(ROOT, "scores.json")
PATCH = os.path.join(ROOT, "panel", "scores_v2_patch.json")
WFILE = os.path.join(ROOT, "panel", "weights_v2.json")


def main():
    if not os.path.exists(PATCH):
        print("no scores_v2_patch.json, skip")
        return 0
    patch = json.load(open(PATCH, encoding="utf-8"))["patch"]
    doc = json.load(open(SCORES, encoding="utf-8"))
    n = 0
    for r in doc["rows"]:
        p = patch.get(r["code"])
        if not p:
            continue
        r["comp_v2"] = p["comp_v2"]
        r["comp_v2_pct"] = p["comp_v2_pct"]
        r["f_detail"] = p["f_detail"]
        n += 1
    if os.path.exists(WFILE):
        w = json.load(open(WFILE, encoding="utf-8"))
        sci = w.get("science") or {}
        # 若存在锁定测试段科学报告，同步其测试段 IR/Sharpe/DSR 与分年明细，保证 rank.html 与 research_v2.html 口径一致
        sfile = os.path.join(ROOT, "panel", "science", "science_report_all_ir.json")
        srep = json.load(open(sfile, encoding="utf-8")) if os.path.exists(sfile) else {}
        stest = srep.get("test") or {}
        sdsr = stest.get("dsr") or {}
        doc["model_v2"] = {
            "asof": w.get("generated", "")[:10],
            "n_factors": w["n_factors"], "n_stocks": w["n_stocks"],
            "generated": w["generated"], "method": w.get("method", ""),
            "train": w["train"], "oos": w["oos"],
            "baseline_sharpe": w["baseline"]["sharpe"], "baseline_ic": w["baseline"]["ic"],
            "train_sharpe": w["train_result"]["sharpe"], "train_ic": w["train_result"]["ic"],
            "train_ann": w["train_result"]["ann"], "train_mdd": w["train_result"]["mdd"],
            "select_ir": round(srep["select_ir"], 2) if srep.get("select_ir") is not None else sci.get("select_ir"),
            "oos_sharpe": round(stest["sharpe"], 2) if stest.get("sharpe") is not None else (w["oos_result"]["sharpe"] if w.get("oos_result") else None),
            "oos_ic": round(stest["excess_ir"], 2) if stest.get("excess_ir") is not None else sci.get("test_ir"),
            "oos_ann": round(stest["ann"] * 100, 1) if stest.get("ann") is not None else None,
            "oos_mdd": round(stest["mdd"] * 100, 1) if stest.get("mdd") is not None else None,
            "dsr": round(sdsr["dsr"], 2) if sdsr.get("dsr") is not None else sci.get("dsr"),
            "n_trials": sdsr.get("n_trials") or sci.get("n_trials"),
            "yearly": stest.get("yearly"),
            "fold_sharpe": w["fold_detail"]["folds"], "fold_mean": w["fold_detail"]["mean"],
            "cat_sum": w["cat_sum"],
            "note": "41因子科学ICIR模型快照(19技术+5量价+5横截面+12基本面)；基础行情每日更新。"
        }
        doc["note"] = "股票池=港股通全部股票（排除 ETF），来自港股通持股看板；由 GitHub Actions 每日收盘后自动构建推送。综合评分 comp_v2 为 41 因子科学 ICIR 模型快照（港股通全样本基准）；回测字段沿用上次结果，不重跑。"
        doc["note_v2"] = "综合评分(comp_v2)为唯一口径：科学ICIR模型(41因子)快照；实时分析页同源展示并叠加 7 因子实时纯技术核心评分。"
    json.dump(doc, open(SCORES, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    print(f"injected comp_v2 into {n}/{len(doc['rows'])} rows")
    return 0


if __name__ == "__main__":
    sys.exit(main())
