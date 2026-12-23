#!/bin/bash
set -euo pipefail
base=$(cd "$(dirname "$0")/.." && pwd)
mkdir -p "$2/bootstrap/product"
cp "$1" "$2/tenon"
cp "$base/tenon-explore" "$2/"
cp "$base/evidence.ten" "$2/bootstrap/product/"
"$2/tenon" build "$base/../lexer.ten" "$base/../header/header.ten" "$base/evidence.ten" "$base/decision.ten" --entry decision.start -o "$2/decision"
"$2/tenon" build "$base"/../{lexer,header/header,names/names,tree/tree,expr/expr,exports/exports,blocks/blocks,bindings/bindings,links/links}.ten "$base/audit.ten" --entry audit.start -o "$2/audit"
