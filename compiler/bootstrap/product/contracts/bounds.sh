#!/bin/bash
set -euo pipefail
base=$(cd "$(dirname "$0")" && pwd)
cli=$1/tenon-contract
d=$(mktemp -d)
trap 'rm -rf "$d"' EXIT
sed 's/if n < 60/if n < 61/' "$base/rates.contract" >"$d/late.contract"
sed 's/if n < 60/if n < 59/' "$base/rates.contract" >"$d/early.contract"
sed 's/return 12/return 0/' "$base/trial.contract" >"$d/zero.contract"
testcase(){
  local src=$base/$1.contract
  if [[ -f $d/$1.contract ]];then src=$d/$1.contract;fi
  "$cli" --run auto "$src" >"$d/auto"
  "$cli" --run all "$src" >"$d/all"
  test "$(wc -l <"$d/all")" -eq 256
  test "$(cut -f1 "$d/auto" |cut -d= -f2|paste -sd, -)" = "$2"
  awk -F '\t' 'NR==FNR{a[$1]=$0;next} !($1 in a)||a[$1]!=$0{exit 1}' "$d/all" "$d/auto"
  test "$(awk '/false$/{n++} END{print n+0}' "$d/auto")" = "$3"
  test "$(awk '/false$/{n++} END{print n+0}' "$d/all")" = "$4"
  echo "$1 samples=$(wc -l <"$d/auto" | tr -d " ") failures=$3/$4 (auto/all)"
  cat "$d/auto" >>"$d/samples"
  cat "$d/all" >>"$d/full"
}
testcase rates 0,59,60,61,255 0 0
testcase trial 0,7,8,9,13,14,15,255 0 0
testcase edges 0,1,2,254,255 0 0
testcase early 0,58,59,60,255 1 1
testcase late 0,60,61,62,255 1 1
testcase zero 0,7,8,9,13,14,15,255 4 7
testcase hidden "$(seq 0 255 | paste -sd, -)" 1 1
grep -q $'^choose.n=42\tobserve.result=2\trequire.bounded=false\tfalse$' "$d/all"
for condition in 'n + 1 < 60' 'n < 256';do
  sed "s/n < 60/$condition/" "$base/rates.contract" >"$d/bad"
  "$cli" --run auto "$d/bad" >"$d/out"
  test "$(wc -l <"$d/out")" -eq 256
done
(cd "$d" && shasum -a 256 samples full)
