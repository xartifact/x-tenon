#!/bin/bash
set -euo pipefail
base=$(cd "$(dirname "$0")" && pwd)
out=$1
"$out/tenon" emit "$base"/../{lexer,header/header,names/names,tree/tree}.ten "$base"/{evidence,plan}.ten --entry plan.start -o "$out/plan.c"
/usr/bin/clang -std=c11 -O1 -I"$out" "$base/worker.c" -o "$out/kernel"
rm "$out/plan.c"
