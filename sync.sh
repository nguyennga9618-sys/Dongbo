#!/bin/sh
cd "$(dirname "$0")" || exit 1

REMOTE=https://github.com/nguyennga9618-sys/Dongbo.git
if git remote get-url origin >/dev/null 2>&1; then
  git remote set-url origin "$REMOTE"
else
  git remote add origin "$REMOTE"
fi

GIT_DIR=$(git rev-parse --git-dir) || exit 1
if [ -f "$GIT_DIR/MERGE_HEAD" ] || [ -d "$GIT_DIR/rebase-merge" ] || [ -d "$GIT_DIR/rebase-apply" ]; then
  echo "Dang ket merge/rebase do. Xu ly truoc, khong sync."
  exit 1
fi

git add -A
git diff --cached --quiet || git commit -m "update $(date '+%d/%m %H:%M')"

if ! git rev-parse HEAD >/dev/null 2>&1; then
  echo "Chua co commit de dong bo."
  exit 1
fi

if git rev-parse --abbrev-ref '@{u}' >/dev/null 2>&1; then
  git pull --rebase || {
    echo "Pull bi conflict. Thay doi cua ban van nam trong commit local, khong mat."
    echo "Giai quyet conflict, roi: git rebase --continue"
    exit 1
  }
  git push && echo "Dongbo: da dong bo"
else
  git push -u origin HEAD && echo "Dongbo: da dong bo"
fi
