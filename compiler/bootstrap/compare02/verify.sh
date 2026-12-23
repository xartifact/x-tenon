#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../.."
d=$(mktemp -d)
trap 'rm -rf "$d"' EXIT
bash bootstrap/comparison/build.sh "$d"
files=(bootstrap/{lexer,header/header,names/names,tree/tree,expr/expr,exports/exports,blocks/blocks,bindings/bindings,links/links,scalars/scalars,emit/emit}.ten)
for mode in base full;do
  mkdir "$d/$mode-src"
  for file in "${files[@]}";do cp "$file" "$d/$mode-src/";done
  if [[ $mode == full ]];then
    bun - "$d/full-src" <<'JS'
import {readFileSync,writeFileSync} from "node:fs";
const dir=Bun.argv[2];
for(const [file,old,next] of [
["lexer","    if a == 33",readFileSync("bootstrap/comparison/pairs.inc","utf8")+"    if a == 33"],
["expr",'"< == !="','"< == != > <= >="']
]){
const path=dir+"/"+file+".ten";
const text=readFileSync(path,"utf8");
if(text.split(old).length!==2)throw Error("candidate patch drift");
writeFileSync(path,text.replace(old,next));
}
JS
  fi
  "$d/$mode" build "$d/$mode-src/"*.ten --entry emit.start --profile release -o "$d/gen-$mode" >/dev/null
done
"$d/full" build "$d/full-src/"*.ten --entry scalars.start --profile release -o "$d/scalars" >/dev/null
TENON_COMPARISONS=full bun bootstrap/compare02/check.ts "$d"
