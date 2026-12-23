#!/bin/bash
set -euo pipefail
base=$(cd "$(dirname "$0")" && pwd)
root=$(cd "$1" && pwd)
d=$(mktemp -d)
trap 'rm -rf "$d"' EXIT
cp "$base/overlap.contract" "$d/source"
cli=$root/tenon-contract
deny(){
  if "$@" >"$d/out" 2>"$d/error";then exit 1;fi
  test ! -s "$d/out"
}
"$cli" "$d/source" >"$d/brief"
cmp "$base/expected.txt" "$d/brief"
"$cli" --full "$d/source" >"$d/all"
test "$(wc -l <"$d/all")" -eq 256
"$cli" --run all "$d/source" | cmp - "$d/all"
"$cli" --prepare "$d/computed" "$d/source"
deny "$cli" --prepare "$d/computed" "$d/source"
# Remove the source and give repeat a copy of the reader with no compiler.
rm "$d/source"
mkdir "$d/read"
cp "$root"/{tenon-contract,compact} "$d/read/"
reader=$d/read/tenon-contract
for run in 1 2 3;do
  "$reader" --repeat "$d/computed" | cmp - "$d/brief"
done
"$reader" --repeat "$d/computed" --full | cmp - "$d/all"
printf x >>"$d/computed/snapshot"
deny "$reader" --repeat "$d/computed"
grep -q 'snapshot changed' "$d/error"
sed 's/return 8/return 4 - n/' "$base/overlap.contract" >"$d/broken"
deny "$cli" "$d/broken"
grep -q underflow "$d/error"
sed 's/return 8/stdout("noise") return 8/' "$base/overlap.contract" >"$d/io"
deny "$cli" --prepare "$d/rejected" "$d/io"
test ! -e "$d/rejected"
shasum -a 256 <"$d/all"
echo '79 distinct failed inputs, 158 violations; default, full, three compiler-free repeats, stale bytes, underflow and audit verified'
