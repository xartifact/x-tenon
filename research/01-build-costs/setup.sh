#!/bin/bash
set -euo pipefail
: "${D:?fresh temporary directory required}"
mkdir "$D/base"
cp -R fixture "$D/base/"
cp -R "$D/rg" "$D/base/rg"
cd "$D/base"
git init -q -b codex/bench
git add -f .
git -c user.name=Lab -c user.email=lab@example.invalid -c commit.gpgsign=false commit -qm baseline
for i in 1 2 3 4; do
  dir="$HOME/.codex/worktrees/$(basename "$D")-$i/tenon-lab"
  git worktree add --detach "$dir" HEAD
done
git worktree list
