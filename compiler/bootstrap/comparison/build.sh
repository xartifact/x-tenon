#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../.."
dir=$1
mkdir -p "$dir"
target=$(cargo metadata --offline --locked --no-deps --format-version 1 | bun -e 'console.log((await Bun.stdin.json()).target_directory)')
for variant in hints full base; do
  opts=()
  if [[ "$variant" != base ]]; then opts=(--features "comparison-$variant"); fi
  cargo build --offline --locked "${opts[@]}"
  cp "$target/debug/tenon" "$dir/$variant"
done
