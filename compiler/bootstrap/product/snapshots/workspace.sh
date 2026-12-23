#!/bin/bash
# Two independent source trees share only the private fact directory.
set -euo pipefail
cli=$(cd "$(dirname "$1")" && pwd)/$(basename "$1")
d=$(mktemp -d)
trap 'rm -rf "$d"' EXIT
cd "$d"
mkdir -m700 cache first second
export TENON_FACTS=1 TENON_CACHE="$d/cache"
echo 'module app import lib pub fn start()->U64{return lib.left(2) + lib.right(3)}' >first/app
echo 'module lib pub fn left(x: U64)->U64{return leaf(x)} fn leaf(x: U64)->U64{return x + 1} pub fn right(x: U64)->U64{return x + 4}' >first/lib
cp first/app second/app
sed 's/x + 1/x + 2/' first/lib >second/lib
preview(){
 local dir=$1 name=$2 hits=$3
 (
 cd "$dir"
 at=$(awk -v name="$name" '{print index($0,"fn " name "(")+2}' lib)
 args=(refactor app lib --entry app.start --at lib "$at" --extract helper)
 "$cli" "${args[@]}" >cached
 TENON_FACTS=0 "$cli" "${args[@]}" >cold
 grep -Fq "\"reuse\":{\"functions\":$hits," cached
 sed -E 's/,"reuse":\{[^}]+\}//' cached |cmp - cold
 )
}
preview first left 0
preview first right 0
preview second right 1
preview second left 0
preview second left 2
preview first left 0
preview first right 1
test "$(find cache -name 'facts-*'|wc -l)" -eq 2
echo 'two trees: independent right hits, leaf invalidates left, switch-back miss, 2 bounded records, 7 cold matches'
