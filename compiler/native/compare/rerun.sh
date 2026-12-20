#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../.."
dir=native/compare
if [[ $# == 0 ]]; then
  (cd "$dir" && shasum -a 256 -c data.sha256)
  bun "$dir/summary.ts" | diff -u "$dir/summary.json" -
  exit
fi
[[ "$1" == "--measure" && "$(uname -sm)" == "Darwin arm64" ]]
out=$(mktemp -d)
echo "$out"
cargo build --offline --locked
target=$(cargo metadata --offline --locked --no-deps --format-version 1 | bun -e 'console.log((await Bun.stdin.json()).target_directory)')
cli="$target/debug/tenon"
bun "$dir/bench.ts" "$cli" >"$out/raw.jsonl"
bun "$dir/extra.ts" "$cli" >"$out/extra.jsonl"
bun "$dir/steady.ts" "$cli" >"$out/steady.jsonl"
bun "$dir/phases.ts" "$cli" >"$out/phases.jsonl"
bun "$dir/summary.ts" "$out" >"$out/summary.json"
