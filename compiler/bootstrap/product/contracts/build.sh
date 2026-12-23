#!/bin/bash
set -euo pipefail
base=$(cd "$(dirname "$0")/.." && pwd)
bash "$base/decision/build.sh" "$1" "$2"
cp "$base/tenon-contract" "$2/"
"$2/tenon" build "$base/../lexer.ten" "$base/../header/header.ten" "$base/evidence.ten" "$base/contract.ten" --entry contract.start -o "$2/contract"
"$2/tenon" build "$base/../lexer.ten" "$base/../header/header.ten" "$base/evidence.ten" "$base/compact.ten" --entry compact.start -o "$2/compact"
cp "$base"/{resident,encode}.c "$2/bootstrap/product/"
"$2/tenon" emit "$base/../lexer.ten" "$base/../header/header.ten" "$base/evidence.ten" "$base/compact.ten" --entry compact.start -o "$2/compact.c"
/usr/bin/clang -std=c11 -O1 -I"$2" -c "$2/bootstrap/product/encode.c" -o "$2/encode.o"
rm "$2/compact.c"
"$2/tenon" build "$base"/../{lexer,header/header,names/names,tree/tree,expr/expr,exports/exports,blocks/blocks,bindings/bindings,links/links}.ten "$base/evidence.ten" "$base/impact.ten" --entry impact.start -o "$2/impact"
cp "$base"/{delta.pl,Policy.pm,invoke.c} "$2/bootstrap/product/"
src=("$base"/../{lexer,header/header,names/names,tree/tree,expr/expr,exports/exports,blocks/blocks,bindings/bindings,links/links}.ten)
"$2/tenon" build "${src[@]}" "$base"/../{scalars/scalars,emit/emit}.ten --entry emit.start -o "$2/frontend"
"$2/tenon" build "${src[@]}" "$base"/{audit,evidence,impact,checked}.ten --entry checked.start -o "$2/checked"
"$2/tenon" build "$base"/../{lexer,header/header,names/names,tree/tree}.ten "$base"/{evidence,plan}.ten --entry plan.start -o "$2/plan"
bash "$base/worker.sh" "$2"
"$2/tenon" build "$base"/../{lexer,header/header,names/names,tree/tree}.ten "$base/frames.ten" --entry frames.start -o "$2/frames"
