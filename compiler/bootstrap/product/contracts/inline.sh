#!/bin/bash
set -euo pipefail
base=$(cd "$(dirname "$0")" && pwd)
cli=$1/tenon-contract
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
src=$base/rates.contract
"$cli" --run 59,60,61 "$src" >"$tmp/rows"
test "$(grep -c 'true$' "$tmp/rows")" = 3
sed 's/if n < 60/if n < 61/' "$src" >"$tmp/wrong"
"$cli" --run 59,60,61 "$tmp/wrong" >"$tmp/bad"
test "$(grep -c 'false$' "$tmp/bad")" = 1
grep -q $'^choose.n=60\tobserve.result=6\trequire.ceiling=true\trequire.eligible=false\tfalse$' "$tmp/bad"
for change in 's/result < 7/result/' 's/ceiling/eligible/' 's/n: U64/n: Bool/' 's/ensures/unknown/g' 's/ < 7;/ < 7/' 's/pub fn member/fn member/';do
  sed "$change" "$src" >"$tmp/bad"
  if "$cli" --run 60 "$tmp/bad" >"$tmp/rows" 2>"$tmp/err";then exit 1;fi
  test ! -s "$tmp/rows"
done
echo 'inline: two named postconditions, isolated n=60 counterexample, six invalid programs suppressed'
