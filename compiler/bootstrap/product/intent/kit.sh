#!/bin/bash
# Run inside a temporary directory with an unpacked kit and migrated.sh.
set -euo pipefail
root=$PWD/tenon-cli
cd "$root"
files=(bootstrap/{lexer,header/header,names/names,tree/tree,expr/expr,exports/exports,blocks/blocks,bindings/bindings,links/links,scalars/scalars,emit/emit}.ten)
frame(){
  local file n shift
  printf TNP1
  for file in "$@"; do
    n=$(wc -c <"$file")
    for shift in 0 8 16 24; do
      printf "\\$(printf '%03o' "$(( (n >> shift) & 255 ))")"
    done
    cat "$file"
  done
}
frame "${files[@]}" >../original.pack
cases=(0 1 2)
if [[ -f bootstrap/product/transform.ten ]];then cases+=(3);fi
for t in "${cases[@]}";do
  name=node
  case "$t" in
    0) op=(--swap 3 4);;
    1) name=append; op=(--swap 5 6);;
    2) op=(--rename appendRecord);;
  esac
  at=$(LC_ALL=C awk -v name="$name" 'index($0,"pub fn " name "(")==1 {print n+7;exit} {n+=length+1}' bootstrap/expr/expr.ten)
  args=(refactor "${files[@]}" --entry emit.start --at bootstrap/expr/expr.ten "$at" "${op[@]}")
  proof=(--require-proof)
  if [[ $t == 3 ]];then
    src=bootstrap/emit/emit.ten
    at=$(LC_ALL=C awk '/^fn offset\(/{print n+3;exit} {n+=length+1}' "$src")
    args=(refactor "${files[@]}" --entry emit.start --at "$src" "$at" --extract scaleOffset)
    if [[ ! -f bootstrap/product/certify.ten ]];then proof=();fi
  fi
  ./tenon "${args[@]}" >../plan
  snapshot=$(sed -E 's/.*"snapshot":"([^"]+)".*/\1/' ../plan)
  candidate=$(sed -E 's/.*"candidate":"([^"]+)".*/\1/' ../plan)
  if [[ $t == 3 ]];then
    # Reviewed fixture only. Never derive approval from the generated plan.
    test "$candidate" = 158d67c954cfdfbda550539361d271fc35b7b98359360c72182cd8ffc3d21b7f
    if [[ -f bootstrap/product/certify.ten ]];then grep -q '"verified":true' ../plan;else grep -q '"verified":false' ../plan;fi
  fi
  env -i PATH='' ./tenon "${args[@]}" --expect-snapshot "$snapshot" --candidate "$candidate" ${proof[@]+"${proof[@]}"} --publish "../out$t" >../result
  (
    cd "../out$t"
    "$root/tenon" check --locked
    frame "${files[@]##*/}" >"../$t.pack"
    test "$(shasum -a256 "../$t.pack"|cut -d' ' -f1)" = "$candidate"
  )
done
cd ..
bash migrated.sh ./tenon-cli/tenon tenon-cli/compiler.c
