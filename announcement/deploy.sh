#!/usr/bin/env bash
# 发布公告终端到 https://kaizhu2.github.io/workbuddy/announcement
#
# 用法:
#   GITHUB_TOKEN=ghp_xxx bash announcement/deploy.sh
#
# Token 权限: 仓库 kaizhu2/workbuddy 的 Contents = Read and write

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
REMOTE="https://github.com/kaizhu2/workbuddy.git"
BRANCH="${BRANCH:-main}"
USER_NAME="kaizhu2"

if [[ -z "${GITHUB_TOKEN:-}" ]]; then
  echo "ERROR: GITHUB_TOKEN is not set."
  exit 1
fi

cd "$REPO_DIR"

git config --local credential.helper ""
git config --local "credential.https://github.com.username" "$USER_NAME"
git config --local "http.https://github.com/.extraheader" \
  "Authorization: Basic $(printf '%s:%s' "$USER_NAME" "$GITHUB_TOKEN" | base64 -w0)"

echo "==> Remote: $REMOTE"
echo "==> Branch: $BRANCH"

# 只提交公告终端相关文件
git add announcement/
git status --short

if git diff --cached --quiet; then
  echo "==> 没有变更，结束。"
else
  git commit -m "announcement: 公告与权益披露终端"
  git push -u origin "HEAD:refs/heads/$BRANCH"
fi

git config --local --unset "http.https://github.com/.extraheader" || true

echo "==> Done."
echo "Pages: https://kaizhu2.github.io/workbuddy/announcement/"
