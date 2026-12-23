#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../.."
out=$(mktemp -d)
trap 'rm -rf "$out"' EXIT
files=(bootstrap/{lexer,header/header,names/names,tree/tree,expr/expr,exports/exports,blocks/blocks,bindings/bindings,links/links}.ten)
"$1" build "${files[@]}" --entry links.start --profile release -o "$out/links" >/dev/null
bun bootstrap/links/pack.ts "$out/links" "${files[@]}" >"$out/first"
reverse=()
for f in "${files[@]}"; do reverse=("$f" "${reverse[@]}"); done
bun bootstrap/links/pack.ts "$out/links" "${reverse[@]}" >"$out/second"
cmp "$out/first" "$out/second"
bun - "$out/first" "${files[@]}" <<'JS'
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
const [file,...sources]=Bun.argv.slice(2);
const ids=new Set();
for(const src of sources) ids.add("sha256:"+createHash("sha256").update(await Bun.file(src).bytes()).digest("hex"));
const rows=(await Bun.file(file).text()).trim().split("\n").map(JSON.parse);
assert.ok(rows.length);
for(const row of rows){
  assert.equal(row.code,0);
  assert.ok(ids.has(row.source));
  assert.ok(row.target===null || ids.has(row.target));
}
console.log("snapshot calls",rows.length);
JS
bun bootstrap/blocks/replay.ts "$1" --links --index-start >"$out/replay"
grep '"control":"index-start"' "$out/replay" | diff -u bootstrap/links/index-start.jsonl -
grep -v '"control":"index-start"' "$out/replay" | diff -u bootstrap/links/score.jsonl -
