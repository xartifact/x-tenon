#!/bin/bash
# Inject faults only into a disposable planner. Both mutations still typecheck.
set -euo pipefail
d=$(mktemp -d)
trap 'rm -rf "$d"' EXIT
mkdir -p "$d/bootstrap/product"
cp bootstrap/product/{driver.c,*.h,build.sh,facts.ten,certify.ten,transform.ten} "$d/bootstrap/product/"
for f in bootstrap/{lexer,header/header,names/names,tree/tree,expr/expr,exports/exports,blocks/blocks,bindings/bindings,links/links,scalars/scalars,emit/emit}.ten;do
 mkdir -p "$d/${f%/*}"
 cp "$f" "$d/$f"
done
echo 'module lib pub fn calc(a: U64,b: U64,c: U64)->U64{return a - b}' >"$d/lib"
echo 'module app import lib pub fn start()->U64{return lib.calc(9,4,1)}' >"$d/app"
for fault in clean missing wrong; do
 case $fault in
 clean) expr='' ;;
 missing) expr='/val useSite =/s/= change.*/= 0/' ;;
 wrong) expr='/val useSite =/s/left, right/left, 3/' ;;
 esac
 sed "$expr" bootstrap/product/query.ten >"$d/bootstrap/product/query.ten"
 bash "$d/bootstrap/product/build.sh" "$1" "$d/cli"
 "$d/cli" refactor "$d/lib" "$d/app" --entry app.start --at "$d/lib" 18 --swap 1 2 >"$d/out"
 expected=false
 if [[ $fault == clean ]];then expected=true;fi
 grep -q "\"verified\":\"emit\"" "$d/out"
 grep -q "\"verified\":$expected" "$d/out"
 snap=$(sed -E 's/^.*"snapshot":"([^"]+)".*/\1/' "$d/out")
 printf 'intent %s 1:18 swap 1 2\n1:18\n' "$snap" | "$d/cli" serve "$d/lib" "$d/app" --entry app.start --incremental >"$d/session"
 if [[ $fault == clean ]];then
   sed -n '2p' "$d/session" | grep -q '"mode":"rebuild"'
 else
   sed -n '2p' "$d/session" | grep -q H26
   sed -n '3p' "$d/session" | grep -q '"declaration"'
 fi
 echo "$fault emitted, proof=$expected"
done
# For the last (wrong, still compilable) plan, matching pins cannot waive proof.
snap=$(sed -E 's/^.*"snapshot":"([^"]+)".*/\1/' "$d/out")
candidate=$(sed -E 's/^.*"candidate":"([^"]+)".*/\1/' "$d/out")
rc=0
"$d/cli" refactor "$d/lib" "$d/app" --entry app.start --at "$d/lib" 18 --swap 1 2 --expect-snapshot "$snap" --candidate "$candidate" --publish "$d/new" --require-proof >"$d/error" || rc=$?
test "$rc" = 26
grep -q H26 "$d/error"
test ! -e "$d/new"
# An unrelated unused function of the same arity can be renamed without
# breaking emission or changing the call graph. Reject the extra edit.
echo 'module other pub fn calc(a: U64,b: U64,c: U64)->U64{return a + b}' >"$d/other"
sed -e 's/if tree.get(index, slot + 4) == target/if tree.get(index, slot + 8) == 3/' \
    -e 's/change(src, file, target - file/change(src, file, tree.get(index, slot + 4) - file/' \
    bootstrap/product/query.ten >"$d/bootstrap/product/query.ten"
bash "$d/bootstrap/product/build.sh" "$1" "$d/cli"
"$d/cli" refactor "$d/lib" "$d/app" "$d/other" --entry app.start --at "$d/lib" 18 --rename subtract >"$d/out"
grep -q '"verified":"emit"' "$d/out"
grep -q '"verified":false' "$d/out"
grep -q '/other"' "$d/out"
echo 'unrelated rename emitted, proof=false'
