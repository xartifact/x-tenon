#!/bin/bash
set -euo pipefail
: "${D:?temporary directory required}"
mkdir "$D/base"
cp -R fixture/. "$D/base/"
cd "$D/base"
git init -q -b codex/bench
git add -f .
git -c user.name=Lab -c user.email=lab@example.invalid -c commit.gpgsign=false commit -qm baseline
for i in 1 2 3 4; do
  git worktree add --detach "$HOME/.codex/worktrees/$(basename "$D")-$i/packages" HEAD
done
git worktree list
