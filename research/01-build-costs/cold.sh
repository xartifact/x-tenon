#!/bin/bash
set -euo pipefail
: "${D:?missing temporary path}"
cd "$HOME/.codex/worktrees/$(basename "$D")-1/tenon-lab/fixture"
export ZIG_GLOBAL_CACHE_DIR="$D/empty-global"
[[ ! -e "$ZIG_GLOBAL_CACHE_DIR" && ! -e "$D/empty-local" && ! -e "$D/empty-out" ]]
for i in 1 2; do
  /usr/bin/time -p zig build -j2 --summary all --cache-dir "$D/empty-local" --prefix "$D/empty-out"
  "$D/empty-out/bin/digest-lab"
  du -sk "$D/empty-local" "$D/empty-out" "$ZIG_GLOBAL_CACHE_DIR"
done
