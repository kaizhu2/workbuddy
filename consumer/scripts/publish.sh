#!/usr/bin/env bash
# 消费板块研究终端 v4 · 一键重建并发布（严格遵循 14 标签内容模板）
# 用法：在仓库根目录执行  bash consumer/scripts/publish.sh
set -e
cd "$(dirname "$0")/../.."
echo "==> [1/5] 抓取全量数据（行情/5年财报/Yahoo一致预期/回购/防雷/期货/宏观）"
python3 consumer/scripts/extract_legacy.py
python3 consumer/scripts/fetch_all_v3.py
python3 consumer/scripts/fetch_v4_enrich.py
python3 consumer/scripts/integrate_repo_data.py
echo "==> [2/5] 运行 v4 五维评分、防雷红线与子板块/个股投资建议引擎"
python3 consumer/scripts/build_analytics_v3.py
echo "==> [3/5] 生成去重优化后的 sector_data.js（已原生遵循 14 标签与社零并入宏观）"
python3 consumer/scripts/gen_site_v3.py
echo "==> [4/5] 校验模板（不符则中止，防止旧模板被推送）"
python3 consumer/scripts/verify_template.py
echo "==> [5/5] 完成。检查无误后： git add consumer/ && git commit && git push"
echo "    （本地预览：python3 -m http.server 8899  → http://localhost:8899/consumer/）"
