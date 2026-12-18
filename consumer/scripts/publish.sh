#!/usr/bin/env bash
# 消费板块研究终端 · 一键重建并发布（遵循最新内容模板）
# 用法：在 _wb/ 目录执行  bash consumer/scripts/publish.sh
set -e
cd "$(dirname "$0")/../.."
echo "==> [1/5] 抓取并重建缓存"
python3 consumer/scripts/fetch_all_v3.py
python3 consumer/scripts/build_analytics_v3.py
python3 consumer/scripts/integrate_repo_data.py
python3 consumer/scripts/extract_legacy.py
echo "==> [2/5] 生成 sector_data.js（已内置新模板）"
python3 consumer/scripts/gen_site_v3.py
echo "==> [3/5] 硬性套用结构重构（幂等，保证 14 标签 / 社零并入宏观）"
python3 consumer/scripts/restructure_v3.py
echo "==> [4/5] 校验模板（不符则中止，防止旧模板被推送）"
python3 consumer/scripts/verify_template.py
echo "==> [5/5] 完成。检查无误后： git add -A && git commit && git push"
echo "    （本地预览：python3 -m http.server 8899  → http://localhost:8899/consumer/）"
