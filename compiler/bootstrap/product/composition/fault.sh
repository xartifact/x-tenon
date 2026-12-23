#!/bin/bash
# Introduce an unplanned edge after local checks; both programs still compile.
set -euo pipefail
d=$(mktemp -d)
trap 'rm -rf "$d"' EXIT
mkdir -p "$d/bootstrap/product"
cp bootstrap/product/{*.h,build.sh,*.ten} "$d/bootstrap/product/"
for f in bootstrap/{lexer,header/header,names/names,tree/tree,expr/expr,exports/exports,blocks/blocks,bindings/bindings,links/links,scalars/scalars,emit/emit}.ten; do
    mkdir -p "$d/${f%/*}"
    cp "$f" "$d/$f"
done
echo 'module lib pub fn calc(a: U64,b: U64)->U64{return a - b} pub fn peer(a: U64,b: U64)->U64{return a + b}' >"$d/lib"
echo 'module app import lib pub fn start()->U64{return lib.calc(9,4)}' >"$d/app"
# Same arity, same length, different target. Only mutate the qualified use.
sed '/if(!status \&\& !review_graph(0/i\
    if(!status) for(size_t i=0;i+8<=revised_size;i++)\
        if(!memcmp(revised+i,"lib.diff",8)) memcpy(revised+i+4,"peer",4);
' bootstrap/product/driver.c >"$d/bootstrap/product/driver.c"
grep -q 'memcpy(revised+i+4' "$d/bootstrap/product/driver.c"
bash "$d/bootstrap/product/build.sh" "$1" "$d/cli"
cd "$d"
sed 's/calc(a: U64,b: U64)/diff(b: U64,a: U64)/' lib >wronglib
sed 's/calc(9,4)/peer(4,9)/' app >wrongapp
./cli emit wronglib wrongapp --entry app.start -o wrong.c
snap=$(./cli query lib app --entry app.start --at lib 18 | sed -E 's/.*"snapshot":"([^"]+)".*/\1/')
printf 'compose %s 1:18 rename diff;1:18 swap 1 2\n1:18\nintent %s 1:18 rename safe\n' "$snap" "$snap" |
    ./cli serve lib app --entry app.start --incremental >out
sed -n '2p' out | grep -q H26
sed -n '3p' out | grep -q '"file":"app"'
sed -n '4p' out | grep -q '"mode":"rebuild"'
echo 'composition: independently rejected compilable redirection after local checks, old revision reusable'
