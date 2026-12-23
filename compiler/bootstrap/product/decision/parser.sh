#!/bin/bash
set -euo pipefail
temp=$(mktemp -d)
trap 'rm -rf "$temp"' EXIT
valid='module policy decision {choose x = [0,255]; observe y = x + 1; require limit = y < 8;}'
probe(){
  printf %s "$1" >"$temp/src"
  "$cli" "$temp/src" >"$temp/out" 2>"$temp/err"
}
cli=$1
probe "$valid"
probe "module policy import rates decision { choose x = [0,1]; choose y = [1]; observe t = rates.sum(x,y); require stable = t == 3; }"
for bad in '' "x" "${valid/0,255/}" "${valid/0,255/1,}" "${valid/0,255/01}" "${valid/0,255/2,1}" "${valid/0,255/1,1}" "${valid/255/256}" "${valid/observe y/observe x}" "${valid/x + 1/arg(0)}" "${valid/x + 1/zzx}" "${valid/x + 1/x } return 1" "${valid/require/observe}" "${valid/observe/require}" "${valid} junk" "module policy decision {choose x = [$(seq 0 128 | paste -sd, -)]; choose y = [1,2]; observe z = x; require q = true;}";do
  if probe "$bad";then echo "unexpected success $bad";exit 1;else test $? = 2;fi
  test ! -s "$temp/out"
done
echo 'decision parser: 2 valid, 16 rejected'
