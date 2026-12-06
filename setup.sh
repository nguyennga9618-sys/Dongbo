#!/bin/sh
cd "$(dirname "$0")" || exit 1

REMOTE=https://github.com/nguyennga9618-sys/Dongbo.git
if git remote get-url origin >/dev/null 2>&1; then
  git remote set-url origin "$REMOTE"
else
  git remote add origin "$REMOTE"
fi

if [ -d "$(git rev-parse --git-dir)/rebase-merge" ] || [ -f "$(git rev-parse --git-dir)/MERGE_HEAD" ]; then
  echo "Dang ket merge/rebase do. Xu ly truoc, khong sync."
  exit 1
fi

git add -A
git diff --cached --quiet || git commit -m "update"

if ! git rev-parse HEAD >/dev/null 2>&1; then
  echo "Chua co commit de dong bo."
  exit 1
fi

if git rev-parse --abbrev-ref '@{u}' >/dev/null 2>&1; then
  git pull --rebase || { echo "Pull bi conflict. Du lieu van an toan trong commit local. Giai quyet roi chay lai."; exit 1; }
  git push && echo "Dongbo: da dong bo"
else
  git push -u origin HEAD && echo "Dongbo: da dong bo"
fi
