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
        doc["model_v2"] = {
            "asof": w.get("generated", "")[:10],
            "n_factors": w["n_factors"], "n_stocks": w["n_stocks"],
            "generated": w["generated"], "train": w["train"], "oos": w["oos"],
            "baseline_sharpe": w["baseline"]["sharpe"], "baseline_ic": w["baseline"]["ic"],
            "train_sharpe": w["train_result"]["sharpe"], "train_ic": w["train_result"]["ic"],
            "train_ann": w["train_result"]["ann"], "train_mdd": w["train_result"]["mdd"],
            "fold_sharpe": w["fold_detail"]["folds"], "fold_mean": w["fold_detail"]["mean"],
            "oos_sharpe": w["oos_result"]["sharpe"] if w.get("oos_result") else None,
            "cat_sum": w["cat_sum"],
            "note": "新模型训练快照(静态)；基础行情/旧评分每日更新。样本内Sharpe见上，样本外仅参考。"
        }
        doc["note_v2"] = "comp_v2 为新模型评分（29因子横截面训练快照）；comp 为旧19技术逐股择时评分。"
    json.dump(doc, open(SCORES, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    print(f"injected comp_v2 into {n}/{len(doc['rows'])} rows")
    return 0


if __name__ == "__main__":
    sys.exit(main())
