#!/bin/bash
# Run inside a freshly extracted kit.
set -euo pipefail
shasum -a256 -c SHA256SUMS >/dev/null
d=$(mktemp -d)
trap 'rm -rf "$d"' EXIT
sources=(bootstrap/{lexer,header/header,names/names,tree/tree,expr/expr,exports/exports,blocks/blocks,bindings/bindings,links/links,scalars/scalars,emit/emit}.ten)
incremental(){
  env -i PATH='' TENON_CACHE="$d" TENON_INCREMENTAL=1 TENON_TRACE=1 ./tenon "$@"
}
incremental emit "${sources[@]}" --entry emit.start -o "$d/cold.c" 2>"$d/log"
cmp compiler.c "$d/cold.c"
sed 's/b < 194/b < 193/' bootstrap/lexer.ten >"$d/lexer.ten"
sources[0]="$d/lexer.ten"
incremental emit "${sources[@]}" --entry emit.start -o "$d/edit.c" 2>"$d/log"
grep 'functions 165/166 reused' "$d/log"
env -i PATH='' ./tenon emit "${sources[@]}" --entry emit.start -o "$d/full.c"
cmp "$d/edit.c" "$d/full.c"
(cd "$d" && shasum -a256 edit.c)
# Preserve relative paths so identities are portable.
(
 cd "$d"
 sed 's/var count = 1/var count = true/' lexer.ten >broken.tenon
)
cli="$PWD/tenon"
(cd "$d"
 rc=0
 env -i PATH='' "$cli" check broken.tenon --entry lexer.start --format agent >agent || rc=$?
 test "$rc" = 13
 cat agent)
