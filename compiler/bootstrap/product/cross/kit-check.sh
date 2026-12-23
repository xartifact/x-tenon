#!/bin/bash
set -euo pipefail
cd tenon-cli
shasum -a256 -c SHA256SUMS >/dev/null
files=(bootstrap/{lexer,header/header,names/names,tree/tree,expr/expr,exports/exports,blocks/blocks,bindings/bindings,links/links,scalars/scalars,emit/emit}.ten)
d=$(mktemp -d)
trap 'rm -rf "$d"' EXIT
bash bootstrap/product/build.sh compiler.c "$d/rebuilt"
cmp tenon "$d/rebuilt"
at=$(LC_ALL=C awk '/pub fn node\(/{print bytes+7;exit} {bytes+=length+1}' bootstrap/expr/expr.ten)
env -i PATH='' ./tenon query "${files[@]}" --entry emit.start --at bootstrap/expr/expr.ten "$at" >"$d/result"
grep -q '"arity":6,"public":true' "$d/result"
grep -q '"file":"bootstrap/blocks/blocks.ten","byte":[0-9]*,"line":9,' "$d/result"
test "$(grep -o '"byte":' "$d/result" |wc -l)" -eq 7
echo 'kit: identical rebuilt CLI, six resolved expr.node calls across two files'
