#!/bin/bash
set -euo pipefail
root=$1
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
cat >"$tmp/main" <<'SRC'
module shop
import helper
pub fn fee(n: U64) -> U64 ensures bound = result < 10; {
    return helper.fee(n)
}
SRC
echo 'module helper pub fn fee(n: U64)->U64{return inner(n)} fn inner(x: U64)->U64{return x} fn unused(){stdout("log")}' >"$tmp/helper"
"$root/tenon-contract" --run 1 "$tmp/main" "$tmp/helper" | grep -q 'true$'
deny(){
  if "$@" >"$tmp/out" 2>"$tmp/err";then exit 1;else
    code=$?
    if [[ $code != 26 ]];then cat "$tmp/err";exit 1;fi
  fi
  test ! -s "$tmp/out"
}
for body in 'stdout("noise")' 'stderr("noise")' 'val b = arg(0)' 'val b = read("missing")' 'var b = "x" setByte(edit b,0,1)' 'while false { stdout("never") }';do
  sed "s/return x/$body return x/" "$tmp/helper" >"$tmp/dirty"
  deny "$root/tenon-contract" --run 1 "$tmp/main" "$tmp/dirty"
done
sed 's/return helper.fee(n)/stdout("noise") return n/' "$tmp/main" >"$tmp/direct"
deny "$root/tenon-contract" --lower 1 "$tmp/direct" "$tmp/helper"
echo 'module policy import helper decision {choose x = [0]; observe y = helper.fee(x); require safe = y < 1;}' >"$tmp/policy"
deny "$root/tenon-explore" --run "$tmp/policy" "$tmp/dirty"
echo 'module helper pub fn fee(n: U64)->U64{return n} pub fn check(n: U64)->Bool{stdout("noise") return true}' >"$tmp/test"
sed 's/result < 10/helper.check(result)/' "$tmp/main" >"$tmp/post"
deny "$root/tenon-contract" --run 1 "$tmp/post" "$tmp/test"
sed 's/y < 1/helper.check(y)/' "$tmp/policy" >"$tmp/check"
deny "$root/tenon-explore" --run "$tmp/check" "$tmp/test"
echo 'purity: unrelated logging accepted, direct, transitive and predicate effects blocked'
