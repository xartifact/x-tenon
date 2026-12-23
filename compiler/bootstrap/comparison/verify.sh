#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../.."
dir=$(mktemp -d)
trap 'rm -rf "$dir"' EXIT
cargo test --offline --locked --lib --features comparison-hints lexer_matches_seed
cargo test --offline --locked --lib --features comparison-full lexer_matches_seed
bash bootstrap/comparison/build.sh "$dir"
bun bootstrap/comparison/semantics.ts "$dir"
for variant in base hints full; do
  for unit in bindings links; do
    score=bootstrap/comparison/$unit-$variant.jsonl
    if [[ "$variant" == base ]]; then score=bootstrap/$unit/score.jsonl; fi
    bun bootstrap/blocks/replay.ts "$dir/$variant" "--$unit" "--comparison-$variant" | diff -u "$score" -
  done
done
bun bootstrap/comparison/grade.ts "$dir" | diff -u bootstrap/comparison/fresh.jsonl -
bun bootstrap/comparison/report.ts | diff -u bootstrap/comparison/summary.jsonl -
