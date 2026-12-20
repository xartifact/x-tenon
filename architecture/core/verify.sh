#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
bun cases.ts >"$tmp/cases.json"
bun matrix.ts >"$tmp/matrix.json"
bun compare.ts >"$tmp/comparison.json"
for name in cases matrix comparison; do
  diff -u "evidence/$name.json" "$tmp/$name.json"
done
rustc --edition 2024 -O cost.rs -o "$tmp/cost"
"$tmp/cost" >"$tmp/cost.txt"
diff -u evidence/cost.txt "$tmp/cost.txt"
source_file=../../research/03-memory-safety/rust/projection.rs
rustc --edition 2024 -O --test "$source_file" -o "$tmp/projection"
"$tmp/projection"
rustc --edition 2024 -O --crate-type lib --emit asm "$source_file" -o "$tmp/projection.s"
if grep -Eq 'scoped = .*origin|origin = .*scoped' "$tmp/projection.s"; then
  echo 'projection: common function body'
else
  echo 'projection: inspect target-specific assembly before drawing conclusions' >&2
  exit 1
fi
