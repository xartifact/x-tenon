#!/bin/bash
set -euo pipefail
cli=$1/tenon-explore
base=$(cd "$(dirname "$0")" && pwd)
temp=$(mktemp -d)
trap 'rm -rf "$temp"' EXIT
"$cli" --run "$base/split.decision" "$base"/{rates,reserve}.ten >"$temp/result"
test "$(wc -l <"$temp/result")" -eq 56
test "$(grep -c 'true$' "$temp/result")" = 6
"$cli" --run "$base/split.decision" "$base"/{reserve,rates}.ten | cmp - "$temp/result"
for bad in 'observe y = true; require valid = true;' 'observe y = x; require valid = y;' 'observe y = missing; require valid = true;';do
  echo "module policy decision {choose x = [1]; $bad}" >"$temp/policy"
  if "$cli" --run "$temp/policy" >"$temp/out" 2>"$temp/err";then exit 1;fi
  test ! -s "$temp/out"
done
echo 'module policy decision {choose x = [255]; observe y = x + 1; require valid = y < 1;}' >"$temp/policy"
"$cli" --run "$temp/policy" | grep -q $'observe.y=256\trequire.valid=false\tfalse$'
echo 'decision execution: 56 combinations, 6 accepted, stable import order, type/name failures and unsatisfiable domain checked'
echo "module policy decision {choose x = [$(seq 0 255 | paste -sd, -)]; observe y = x; require valid = true;}" >"$temp/full"
"$cli" --run "$temp/full" >"$temp/all"
test "$(wc -l <"$temp/all")" -eq 256
tail -1 "$temp/all" | grep -q $'choose.x=255\tobserve.y=255\trequire.valid=true\ttrue$'
echo 'decision execution: inclusive 256 candidate boundary'
# Mutate only the source contract. The same compiled business modules now allow four splits.
sed 's/1 < service/3 < service/' "$base/split.decision" >"$temp/strict"
"$cli" --run "$temp/strict" "$base"/{rates,reserve}.ten >"$temp/new"
test "$(grep -c 'true$' "$temp/new")" = 4
cut -f1-6 "$temp/new" | cmp - <(cut -f1-6 "$temp/result")
echo 'decision execution: stronger floor changes 6 to 4, observations and conservation unchanged'
# First row succeeds. Underflow in the second must invalidate the entire evidence set.
echo 'module policy decision {choose x = [1,2]; observe delta = 1 - x; require target = delta == 0;}' >"$temp/partial"
if "$cli" --run "$temp/partial" >"$temp/first" 2>"$temp/err";then exit 1;else test $? = 70;fi
test ! -s "$temp/first"
grep -q underflow "$temp/err"
echo 'decision execution: late underflow suppressed partial evidence'
