#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../.."
cli=$1
cargo test --offline --locked --lib --features comparison-full scalars_match_seed
out=$(mktemp -d)
trap 'rm -rf "$out"' EXIT
files=(bootstrap/{lexer,header/header,names/names,tree/tree,expr/expr,exports/exports,blocks/blocks,bindings/bindings,links/links,scalars/scalars}.ten)
"$cli" build "${files[@]}" --entry scalars.start --profile release -o "$out/types" >/dev/null
bun bootstrap/links/pack.ts "$out/types" --types "${files[@]}" >"$out/facts"
for ty in U64 Bool Unit Bytes View ReadBytes EditBytes;do grep -q "\"type\":\"$ty\"" "$out/facts";done
bun bootstrap/scalars/replay.ts "$cli" | diff -u bootstrap/scalars/score.jsonl -
