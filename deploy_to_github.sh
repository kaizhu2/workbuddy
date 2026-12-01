#!/usr/bin/env bash
# Push the HK stock dashboard to https://github.com/kaizhu2/workbuddy.git
#
# Usage:
#   GITHUB_TOKEN=ghp_xxxxxxxxxxxx bash deploy_to_github.sh
#
# Create a token at: https://github.com/settings/tokens
#   - Fine-grained token: repository access = kaizhu2/workbuddy, permission Contents = Read and write
#   - Classic token: scope = repo
#
# Optional: set BRANCH to push a branch other than main (default: main)

set -euo pipefail

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REMOTE="https://github.com/kaizhu2/workbuddy.git"
BRANCH="${BRANCH:-main}"
USER_NAME="kaizhu2"

if [[ -z "${GITHUB_TOKEN:-}" ]]; then
  echo "ERROR: GITHUB_TOKEN is not set."
  echo "Run: GITHUB_TOKEN=ghp_xxx bash $0"
  exit 1
fi

cd "$REPO_DIR"

# Use an in-memory credential helper so the token never lands on disk.
git config --local credential.helper ""
git config --local "credential.https://github.com.username" "$USER_NAME"
git config --local "http.https://github.com/.extraheader" "Authorization: Basic $(printf '%s:%s' "$USER_NAME" "$GITHUB_TOKEN" | base64 -w0)"

echo "==> Remote: $REMOTE"
echo "==> Branch: $BRANCH"
echo "==> Commits to push:"
git log --oneline -5

echo "==> Pushing..."
git push -u origin "HEAD:refs/heads/$BRANCH"

# Clear the credential from local config after pushing.
git config --local --unset "http.https://github.com/.extraheader" || true

echo "==> Done."
echo "Repo:  https://github.com/kaizhu2/workbuddy"
echo "Pages: enable in Settings > Pages > Source: Deploy from branch > $BRANCH / root"
