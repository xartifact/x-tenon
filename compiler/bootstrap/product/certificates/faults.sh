#!/bin/bash
# Disposable faulty planner, unmodified checker. Mutations remain well typed.
set -euo pipefail
d=$(mktemp -d)
trap 'rm -rf "$d"' EXIT
mkdir -p "$d/bootstrap/product"
cp bootstrap/product/{driver.c,*.h,build.sh,*.ten} "$d/bootstrap/product/"
for f in bootstrap/{lexer,header/header,names/names,tree/tree,expr/expr,exports/exports,blocks/blocks,bindings/bindings,links/links,scalars/scalars,emit/emit}.ten;do
 mkdir -p "$d/${f%/*}"; cp "$f" "$d/$f"
done
sed -i.bak 's/stdout(slice(src, param, argEnd))/val wrong = "9" stdout(wrong)/;s/stdout(num)/val mismatch = "8" stdout(mismatch)/;s/stdout(slice(src, begin, stop))/stdout(slice(src, begin, stop - 2)) val changed = "4}" stdout(changed)/' "$d/bootstrap/product/transform.ten"
bash "$d/bootstrap/product/build.sh" "$1" "$d/cli"
cd "$d"
echo 'module lib pub fn calc(x: U64)->U64{return x + 3} fn keep()->U64{return 1}' >lib
echo 'module app import lib import dest pub fn start()->U64{return lib.calc(8)}' >app
echo 'module dest pub fn keep()->U64{return 0}' >dest
mkdir -m700 private
reject(){
 local args=(refactor app lib dest --entry app.start --at lib 18 "$@")
 ./cli "${args[@]}" >plan
 grep -q '"verified":"emit"' plan
 grep -q '"verified":false' plan
 snap=$(sed -E 's/.*"snapshot":"([^"]+)".*/\1/' plan)
 candidate=$(sed -E 's/.*"candidate":"([^"]+)".*/\1/' plan)
 rc=0
 TENON_INCREMENTAL=1 TENON_CACHE="$PWD/private" ./cli "${args[@]}" --expect-snapshot "$snap" --candidate "$candidate" --require-proof --publish out >err || rc=$?
 test "$rc" = 26
 grep -q H26 err
 test ! -e out
 test -z "$(ls -A private)"
 local op="${1#--}"
 shift
 printf 'compose %s 2:18 rename compute;2:18 %s %s\n2:18\nintent %s 2:18 rename safe\n' "$snap" "$op" "$*" "$snap" |
   ./cli serve app lib dest --entry app.start --incremental >session
 sed -n '2p' session | grep -q H26
 sed -n '3p' session | grep -q '"file":"app"'
 sed -n '4p' session | grep -q '"mode":"rebuild"'
 echo "$op: independent check refused publication and rolled back staged rename"
}
reject --extract helper
reject --move dest
reject --add-param mode 7
