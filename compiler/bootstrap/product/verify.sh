#!/bin/bash
# Run from compiler/ or from the root of the standalone kit.
set -euo pipefail
dir=$(mktemp -d)
trap 'rm -rf "$dir"' EXIT
files=(bootstrap/{lexer,header/header,names/names,tree/tree,expr/expr,exports/exports,blocks/blocks,bindings/bindings,links/links,scalars/scalars,emit/emit}.ten)
bash bootstrap/product/build.sh "$1" "$dir/tenon"
cp "$1" "$dir/input.c"
driver=$(cd bootstrap/product && pwd)
(cd "$dir" && bash "$driver/build.sh" input.c other)
cmp "$dir/other" "$dir/tenon"
cli(){ env -i PATH='' "$dir/tenon" "$@"; }
test "$(cli --version)" = 'tenon 0.2.0'
test "$(cli -V)" = 'tenon 0.2.0'
cli emit "${files[@]}" --entry emit.start -o "$dir/regenerated.c"
cmp "$1" "$dir/regenerated.c"
cli build "${files[@]}" --entry emit.start -o "$dir/compiler"
cli build bootstrap/lexer.ten --entry lexer.start -o "$dir/lexer"
cli build "${files[@]}" --entry scalars.start -o "$dir/checker"
cli build "${files[@]}" --entry lexer.start -o "$dir/multi"
"$dir/lexer" bootstrap/emit/emit.ten >"$dir/tokens"
"$dir/multi" bootstrap/emit/emit.ten >"$dir/linked"
cmp "$dir/tokens" "$dir/linked"
test -s "$dir/tokens"
env -i PATH='' "$dir/compiler" bootstrap/lexer.ten >"$dir/lexer.c"
cli bootstrap/lexer.ten >"$dir/base.c"
cmp "$dir/lexer.c" "$dir/base.c"
cd "$dir"
printf 'module app import lib pub fn start()->U64{return lib.answer()}' >"a b.tenon"
echo 'module lib pub fn answer()->U64{return 42}' >lib.tenon
cli build --entry app.start "a b.tenon" -o 'my tool' lib.tenon
cp 'my tool' keep
reject(){
  local want=$1 got=0
  shift
  cli build "$@" 2>err || got=$?
  test "$got" = "$want"
  test -s err
  cmp 'my tool' keep
  test -z "$(find . -name '.tenon-*' -print -quit)"
}
reject 6 "a b.tenon" --entry app.start -o 'my tool'
grep -q 'E6' err
reject 12 lib.tenon lib.tenon --entry app.start -o 'my tool'
reject 2 lib.tenon --entry lib.start -o 'my tool'
reject 3 absent --entry app.start -o 'my tool'
echo 'module bad pub fn start()->U64{return true}' >bad
reject 13 bad --entry bad.start -o 'my tool'
grep -q 'type mismatch' err
reject 3 lib.tenon --entry lib.start -o lib.tenon
ln lib.tenon alias
reject 3 lib.tenon --entry lib.start -o alias
ln -s lib.tenon sym
reject 3 lib.tenon --entry lib.start -o sym
reject 3 lib.tenon --entry lib.start -o .
actual=0
'./my tool' || actual=$?
test "$actual" = 42
printf '\003\000\000\000bad' >frame
actual=0
./checker frame >diagnostic || actual=$?
test "$actual" = 1
test -s diagnostic
echo 'CLI: compiler C fixed point, lexer, checker, multi-module entry, exit 42 and 9 protected failures passed'
echo 'module app import lib pub fn start()->U64{return lib.f()}' >'a"b'
echo 'module lib fn f()->U64{return 1}' >private
for mode in check build emit;do
  args=()
  if [[ $mode != check ]];then args=(-o 'my tool');fi
  rc=0
  cli "$mode" private 'a"b' --entry app.start --format json "${args[@]}" >result || rc=$?
  test "$rc" = 9
  grep -F '"primary":{"file":"a\"b","byte":53},"related":{"file":"private","byte":14}' result
  cmp 'my tool' keep
done
cli check bootstrap-missing --format json --entry a.start >result 2>/dev/null || test "$?" = 3
grep -q '"phase":"input"' result
cli check 'a b.tenon' lib.tenon --entry app.start --format json |grep -q '"status":"ok"'
printf 'app.start\na b.tenon\nlib.tenon\n' >Tenon.pkg
locked_failure(){
  rc=0
  cli "$@" 2>err || rc=$?
  test "$rc" = 3
  cmp keep 'my tool'
}
locked_failure build --locked -o 'my tool'
cli lock
cli build --locked -o 'my tool'
cmp keep 'my tool'
cp Tenon.lock saved
printf ' ' >>lib.tenon
locked_failure build --locked -o 'my tool'
cmp Tenon.lock saved
cli lock
cli check --locked
locked_failure emit --locked -o Tenon.pkg
locked_failure emit --locked -o Tenon.lock
printf 'app.start\nlib.tenon\na b.tenon\n' >Tenon.pkg
locked_failure build --locked -o 'my tool'
cli lock
cli check --locked
printf 'app.start\n../bad\n' >Tenon.pkg
locked_failure lock
echo 'package: offline lock, source/order drift, metadata and path guards passed'
mkdir -m 700 shared
mkdir tree1 tree2
echo 'module app pub fn start()->U64{return 42}' >tree1/main
cp tree1/main tree2/main
cached(){
  env -i PATH='' TENON_CACHE="$PWD/shared" TENON_TRACE=1 TENON_TOOLCHAIN="$1" "$dir/tenon" build "$2/main" --entry app.start -o "$2/app" 2>"$2/log"
  grep -q "emit $3" "$2/log"
  grep -q "link $4" "$2/log"
}
cached v1 tree1 miss miss
cached v1 tree2 hit hit
cmp tree{1,2}/app
printf 'bad' >"$(echo shared/link-*)"
cached v1 tree2 hit miss
printf 'bad' >"$(echo shared/emit-*)"
cached v1 tree2 miss hit
printf ' ' >>tree2/main
cached v1 tree2 miss hit
cached v2 tree2 hit miss
echo 'module app pub fn start()->U64{return 43}' >tree2/main
cached v2 tree2 miss miss
rc=0
tree2/app || rc=$?
test "$rc" = 43
echo 'cache: relocated hit, corrupted stages, whitespace, toolchain and semantic changes passed'
mkdir -m700 units
unit(){
  env -i PATH='' TENON_CACHE="$PWD/units" TENON_TRACE=1 TENON_INCREMENTAL=1 "$dir/tenon" emit app lib --entry app.start -o changed.c --format json >diagnostic.json 2>unit.log
}
compare_unit(){
  unit
  grep -F "functions $1 reused" unit.log
  cli emit app lib --entry app.start -o full.c
  cmp full.c changed.c
}
reject_unit(){
  cp changed.c saved.c
  rc=0
  unit || rc=$?
  test "$rc" = "$1"
  rc=0
  cli emit app lib --entry app.start -o full.c --format json >full.json || rc=$?
  test "$rc" = "$1"
  cmp full.json diagnostic.json
  cmp changed.c saved.c
}
echo 'module app import lib pub fn start()->U64{return lib.f(12)} fn other()->U64{return 10}' >app
echo 'module lib pub fn f(x: U64 )->U64{return 18}' >lib
compare_unit 0/3
echo 'module lib pub fn f(x: U64 )->U64{return 19}' >lib
compare_unit 2/3
echo 'module lib pub fn f(x: Bool)->U64{return 19}' >lib
reject_unit 13
echo 'module lib pub fn f(y: U64 )->U64{return 19}' >lib
compare_unit 1/3
echo 'module lib     fn f(y: U64 )->U64{return 19}' >lib
reject_unit 9
echo 'module lib pub fn f(y: U64 )->U64{return f(y)}' >lib
reject_unit 2
echo 'module lib pub fn f(y: U64 )->U64{return 20}' >lib
printf bad >"$(echo units/units-*)"
compare_unit 0/3
echo 'module lib pub fn f(y: U64 )->U64{return 21}' >lib
compare_unit 2/3
printf 'module app import lib\npub fn start()->U64{val s="榫" return lib.f()}' >app
echo 'module lib fn f()->U64{return 10}' >lib
rc=0
cli check app lib --entry app.start --format agent >agent || rc=$?
test "$rc" = 9
grep -F '"schema":"tenon.agent/0.2-draft1"' agent
grep -F '"line":2,"byteColumn":' agent
grep -F '"related":{"file":"lib","byte":14,"line":1,"byteColumn":15' agent
rev=$(sed -n 's/.*"snapshot":"\([a-f0-9]*\)".*/\1/p' agent)
test "${#rev}" = 64
rc=0
cli check app lib --entry app.start --format agent --expect-snapshot "$rev" >same || rc=$?
test "$rc" = 9
cmp same agent
stale(){
  rc=0
  cli build "$@" --expect-snapshot "$rev" --format agent -o 'my tool' >stale || rc=$?
  test "$rc" = 22
  grep -q '"code":"H22"' stale
  cmp 'my tool' keep
}
stale lib app --entry app.start
stale app lib --entry lib.start
cp app renamed
stale renamed lib --entry app.start
echo 'module lib pub fn f()->U64{return 10}' >lib
stale app lib --entry app.start
cli check app lib --entry app.start --format agent >ok
grep -q '"status":"ok"' ok
echo 'agent: UTF-8, primary, related, changed file, entry, order and path passed'
echo 'module app pub fn start()->U64{val n=0 n=1 return n}' >broken
rc=0
cli check broken --entry app.start --format agent --suggest >suggestion || rc=$?
test "$rc" = 14
grep -q '"expected":"val","replacement":"var"' suggestion
grep -q '"phase":"emit","cSha256":"' suggestion
echo 'module app pub fn start()->U64{val n=0 n=1 return true}' >broken
rc=0
cli check broken --entry app.start --format agent --suggest >suggestion || rc=$?
test "$rc" = 14
grep -Fq '"suggestions":[]' suggestion
echo 'repair: verified edit and suppressed partial fix passed'
echo 'module app pub fn start()->U64{val total=42 return totla}' >broken
rc=0
cli check broken --entry app.start --format agent --suggest >suggestion || rc=$?
test "$rc" = 4
grep -q '"expected":"totla","replacement":"total"' suggestion
echo 'module app pub fn start()->U64{val cuts=1 val cats=2 return cots}' >broken
rc=0
cli check broken --entry app.start --format agent --suggest >suggestion || rc=$?
test "$rc" = 4
grep -Fq '"suggestions":[]' suggestion
echo 'repair: unique transposition and ambiguous binding passed'
# The caller keeps both identifiers and selects the new output path.
echo 'module app pub fn start()->U64{val total=42 return totla}' >draft
cp draft original
rc=0
cli review draft --entry app.start >review.json || rc=$?
test "$rc" = 4
rev=$(sed -n 's/.*"snapshot":"\([a-f0-9]*\)".*/\1/p' review.json)
edit=$(sed -n 's/.*"id":"\([a-f0-9]*\)".*/\1/p' review.json)
test "${#rev}" = 64
test "${#edit}" = 64
stage(){
  cli stage draft --entry app.start --expect-snapshot "$rev" --approve "$1" -o "$2"
}
rc=0
stage "$rev" rejected >status || rc=$?
test "$rc" = 23
test ! -e rejected
grep -q '"code":"H23"' status
stage "$edit" accepted >status
cmp original draft
sed 's/totla/total/' draft >want
cmp want accepted
for file in accepted draft sym;do
  rc=0
  stage "$edit" "$file" >status 2>err || rc=$?
  test "$rc" = 3
done
cmp original draft
cmp want accepted
printf ' ' >>draft
rc=0
stage "$edit" stale-edit >status || rc=$?
test "$rc" = 22
test ! -e stale-edit
cp original draft
printf 'app.start\ndraft\n' >Tenon.pkg
cli lock
cp Tenon.lock unchanged
cli stage --locked --expect-snapshot "$rev" --approve "$edit" -o locked-edit >status
cmp locked-edit want
cmp original draft
cmp unchanged Tenon.lock
echo 'review: matching ID, stale snapshot, no overwrite and locked package passed'
cli emit want --entry app.start -o good.c
restore() {
  cli stage --locked --expect-snapshot "$rev" --restore-c "$1" -o "$2"
}
restore good.c recovered >status
grep -q '"kind":"identical-c"' status
cmp recovered want
sed 's/42/43/' want >other
cli emit other --entry app.start -o different.c
cp good.c extended.c
printf ' ' >>extended.c
for bad in different.c extended.c; do
  rc=0
  restore "$bad" blocked >status || rc=$?
  test "$rc" = 23
  test ! -e blocked
  ! grep -q '"proof"' status
done
rc=0
restore good.c recovered >status 2>err || rc=$?
test "$rc" = 3
rc=0
cli stage draft --entry app.start --expect-snapshot stale --restore-c good.c -o blocked >status || rc=$?
test "$rc" = 22
test ! -e blocked
cmp original draft
cmp unchanged Tenon.lock
echo 'restore: exact C, changed value, trailing byte, stale and existing output passed'
# The four real compiler regressions must recover the trusted self-host output.
cd - >/dev/null
for k in 3 4 5 7; do
  cp "${files[$k]}" "$dir/gold"
  case "$k" in
    3) sed 's/var n = value/val n = value/' ;;
    4) sed 's/tree.put(edit out, cursor + 2, start)/tree.put(out, cursor + 2, start)/' ;;
    5) sed 's/val open = header.next(src, name)/val open = header.nexx(src, name)/' ;;
    7) sed 's/tree.get(table, i)/tree.get(tabel, i)/' ;;
  esac <"$dir/gold" >"$dir/fault"
  inputs=("${files[@]}")
  inputs[$k]="$dir/fault"
  rc=0
  cli review "${inputs[@]}" --entry emit.start >"$dir/report" || rc=$?
  test "$rc" != 0
  snap=$(sed -E 's/.*"snapshot":"([^"]+)".*/\1/' "$dir/report")
  cli stage "${inputs[@]}" --entry emit.start --expect-snapshot "$snap" --restore-c "$dir/input.c" -o "$dir/restored-$k" >"$dir/proof"
  grep -q '"kind":"identical-c"' "$dir/proof"
  cmp "$dir/gold" "$dir/restored-$k"
done
echo 'restore: four compiler regressions recovered with zero model calls'
cd "$dir"
evidence_case() {
  rc=0
  cli review --evidence "$1" --entry app.start >trace || rc=$?
  test "$rc" = 4
  grep -q "\"search\":\"$2\"" trace
  grep -q '"intentVerified":false' trace
}
evidence_case draft unique
grep -q '"after":"module app pub fn start()->U64{val total=42 return total}"' trace
echo 'module app pub fn start()->U64{val cats=11 val cuts=12 return cots}' >two
evidence_case two ambiguous
grep -q '"passed":2' trace
grep -q '"suggestions":\[\]' trace
echo 'module app pub fn start()->U64{val cats=11 return cots} // aots bots dots eots fots gots hots iots jots kots lots mots nots' >many
evidence_case many truncated
grep -q '"trials":\[\]' trace
grep -q '"suggestions":\[\]' trace
echo 'module app pub fn start()->U64{return cots} // cats' >none
evidence_case none none
grep -q '"replacement":"cats","emit":false' trace
echo 'evidence: exact line, rejected trial, ambiguity and search cap passed'
echo 'module lib pub fn add(n: U64)->U64{return n + 1}' >library
echo 'module app import lib pub fn start()->U64{return lib.add(lib.add(5))} // lib.add' >caller
echo 'module other pub fn add(n: U64)->U64{return n + 2} fn local()->U64{return add(3)}' >other
cli query caller other library --entry app.start --at library 18 >decl.json
grep -q '"arity":1,"public":true,"declaration":{"file":"library","byte":18' decl.json
grep -q '"file":"caller","byte":53' decl.json
grep -q '"file":"caller","byte":61' decl.json
! grep -q '"file":"other"' decl.json
snap=$(sed -E 's/.*"snapshot":"([^"]+)".*/\1/' decl.json)
cli query caller other library --entry app.start --at caller 61 --expect-snapshot "$snap" >use.json
cmp decl.json use.json
printf 'app.start\ncaller\nother\nlibrary\n' >Tenon.pkg
cli lock
cli query --locked --at caller 53 >locked.json
cmp decl.json locked.json
cli query --locked --at caller 61 --at library 18 --at caller 53 --expect-snapshot "$snap" >batch.json
grep -q '"symbols":\[' batch.json
printf "1:61 3:18 1:53\n1:0\nbrief 3:18\n" | cli serve --locked --expect-snapshot "$snap" >session.jsonl
test "$(wc -l <session.jsonl)" -eq 4
sed -n "2p" session.jsonl | grep -q "excerpt"
sed -n "3p" session.jsonl | grep -q H24
sed -n "4p" session.jsonl | grep -q declaration
echo "session: locked batch, rejected bad site and resumed"
printf 'patch %s 1 0 6 00\npatch %s 1 0 0 2f2f780a\n1:57\n' "$snap" "$snap" | cli serve --locked >edited.jsonl
sed -n '2p' edited.jsonl | grep -q H25
sed -n '3p' edited.jsonl | grep -q '"mode":"rebase"'
sed -n '4p' edited.jsonl | grep -q '"file":"caller","byte":65'
cli query --locked --at caller 53 | cmp - locked.json
echo "overlay: rollback, relocation and unchanged baseline passed"
! grep -q '"functions"' edited.jsonl
printf 'patch %s 3 25 28 426f6f6c\npatch %s 3 46 47 3132\n' "$snap" "$snap" | cli serve --locked --incremental >units.jsonl
sed -n '2p' units.jsonl | grep -q H25
sed -n '3p' units.jsonl | grep -q '"skippedBodies":3'
sed -n '3p' units.jsonl | grep -q '"reused":3,"checked":1'
sed 's/+ 1}/+ 12}/' library >newlib
cli emit caller other newlib --entry app.start -o units.c
grep -q "$(shasum -a 256 units.c | cut -d' ' -f1)" units.jsonl
printf 'replace %s 1 0 6 616161616161 00\nreplace %s 1 0 6 6d6f64756c65 6d6f64756c65\n' "$snap" "$snap" | cli serve --locked --incremental >guard.jsonl
sed -n '2p' guard.jsonl | grep -q H27
sed -n '3p' guard.jsonl | grep -q '"reused":4,"checked":0'
sed -n '3p' guard.jsonl | grep -q '"skippedBodies":0'
printf 'txn %s 1 53 616464 73756d 3 18 616464 73756d\nintent %s 1:53 rename sum\n1:61\n' "$snap" "$snap" | cli serve --locked --incremental >txn.jsonl
sed -n '2p' txn.jsonl | grep -q H25
sed -n '3p' txn.jsonl | grep -q '"mode":"rebuild"'
sed -n '4p' txn.jsonl | grep -q '"file":"library","byte":18'
printf 'patch %s 3 42 47 6e202b2031202b2032\n1:61\n' "$snap" | cli serve --locked --incremental >body.jsonl
sed -n '2p' body.jsonl | grep -q '"skippedBodies":3'
sed -n '3p' body.jsonl | grep -q '"file":"library","byte":18'
printf 'compose %s 1:53 rename sum;3:18 rename bad\ncompose %s 1:53 rename sum;2:20 rename sum\n1:61 2:20\n' "$snap" "$snap" | cli serve --locked --incremental >compose.jsonl
sed -n '2p' compose.jsonl | grep -q H28
sed -n '3p' compose.jsonl | grep -q '"mode":"rebuild"'
sed -n '4p' compose.jsonl | grep -q '"file":"other","byte":20'
echo "compose: duplicate identity rejected, separate modules accepted"
echo "transaction: partial rename rejected, complete intent accepted, body replay passed"
echo "function journal: rejected signature, 3/4 bodies skipped, structural fallback and C match"
test "$(grep -o '"declaration":' batch.json | wc -l)" -eq 3
rc=0
cli query --locked --at caller 61 --at caller 52 >partial.json || rc=$?
test "$rc" = 24
! grep -q '"symbols"' partial.json
for bad in 52 54 77 -1 53x 4294967349;do
  rc=0
  cli query --locked --at caller "$bad" >status || rc=$?
  test "$rc" = 24
  ! grep -q '"symbol"' status
done
echo ' ' >>library
rc=0
cli query caller other library --entry app.start --at caller 53 --expect-snapshot "$snap" >status || rc=$?
test "$rc" = 22
echo 'query: cross-file, nested calls, shadowing, locked package, invalid site and stale snapshot passed'
echo 'module lib pub fn calc(a: U64,b: U64)->U64{return a - b}' >math.tenon
echo 'module app import lib pub fn start()->U64{return lib.calc(9,4)}' >main.tenon
cp math.tenon math.original
cp main.tenon main.original
printf 'app.start\nmain.tenon\nmath.tenon\n' >Tenon.pkg
cli lock
cp Tenon.lock old-lock
refactor(){ cli refactor --locked --at math.tenon 18 "$@"; }
refactor --swap 1 2 >preview
snap=$(sed -E 's/.*"snapshot":"([^"]+)".*/\1/' preview)
candidate=$(sed -E 's/.*"candidate":"([^"]+)".*/\1/' preview)
publish(){ refactor --swap 1 2 --expect-snapshot "$snap" --candidate "$candidate" --publish "$1" --require-proof; }
rc=0
refactor --rename diff --expect-snapshot "$snap" --candidate "$candidate" --publish wrong >err || rc=$?
test "$rc" = 23
test ! -e wrong
rc=0
refactor --swap 1 2 --expect-snapshot stale --candidate "$candidate" --publish stale-migration >err || rc=$?
test "$rc" = 22
test ! -e stale-migration
mkdir occupied
ln -s occupied refactor-link
for path in occupied refactor-link;do
  rc=0
  publish "$path" >err || rc=$?
  test "$rc" = 3
done
publish migrated >left & p1=$!
publish migrated >right & p2=$!
a=0;b=0
wait "$p1" || a=$?
wait "$p2" || b=$?
test "$a:$b" = 0:3 || test "$a:$b" = 3:0
grep -q 'calc(4,9)' migrated/main.tenon
grep -q 'calc(b: U64,a: U64)' migrated/math.tenon
(cd migrated && cli build --locked -o app && { result=0; ./app || result=$?; test "$result" = 5; })
refactor --rename diff >renamed
renamed=$(sed -E 's/.*"candidate":"([^"]+)".*/\1/' renamed)
refactor --rename diff --expect-snapshot "$snap" --candidate "$renamed" --publish named --require-proof >result
grep -q 'lib.diff(9,4)' named/main.tenon
(cd named && cli build --locked -o app && { result=0; ./app || result=$?; test "$result" = 5; })
cmp math.tenon math.original
cmp main.tenon main.original
cmp Tenon.lock old-lock
echo 'refactor: locked rename/swap, native behavior, stale plan, concurrent no-overwrite passed'
mkdir first-src second-src
cp main.tenon first-src/same.tenon
cp math.tenon second-src/same.tenon
collision(){ cli refactor first-src/same.tenon second-src/same.tenon --entry app.start --at second-src/same.tenon 18 --rename diff "$@"; }
collision >collision-plan
snap=$(sed -E 's/.*"snapshot":"([^"]+)".*/\1/' collision-plan)
rc=0
collision --expect-snapshot "$snap" --candidate "$renamed" --publish partial-package >err || rc=$?
test "$rc" = 3
test ! -e partial-package
test -z "$(find . -name '.tenon-??????' -print)"
echo 'refactor: partial staging cleaned on duplicate basename'
# Closed project, three modules. Require the independent closed-body check.
mkdir extensions
cd extensions
echo 'module lib pub fn calc(x: U64)->U64{return x + 3} fn keep()->U64{return 0}' >lib
echo 'module dest pub fn keep()->U64{return 0}' >dest
echo 'module app import lib import dest pub fn start()->U64{return lib.calc(8) + lib.calc(3)}' >app
edit(){ cli refactor app lib dest --entry app.start --at lib 18 "$@"; }
observe(){ result=0; ./run || result=$?; test "$result" = 17; }
cli build app lib dest --entry app.start -o run
observe
certified(){
 local name=$1
 shift
 edit "$@" >preview
 grep -q '"verified":true' preview
 snap=$(sed -E 's/.*"snapshot":"([^"]+)".*/\1/' preview)
 candidate=$(sed -E 's/.*"candidate":"([^"]+)".*/\1/' preview)
 edit "$@" --expect-snapshot "$snap" --candidate "$candidate" --publish "$name" --require-proof >result
 (cd "$name" && cli build --locked -o run && observe)
}
certified extracted --extract plusThree
grep -q 'return plusThree(x)' extracted/lib
grep -q 'fn plusThree(x: U64)' extracted/lib
certified moved --move dest
grep -q 'dest.calc(8) + dest.calc(3)' moved/app
grep -q 'pub fn calc' moved/dest
! grep -q 'fn calc' moved/lib
certified evolved --add-param mode 7
grep -q 'calc(x: U64, mode: U64)' evolved/lib
grep -q 'lib.calc(8, 7) + lib.calc(3, 7)' evolved/app
printf 'compose %s 2:18 extract plusThree;2:18 move dest\ncompose %s 2:18 add-param mode 7;2:18 extract plusThree;2:18 rename compute\n2:18\n' "$snap" "$snap" | cli serve app lib dest --entry app.start --incremental >general
sed -n '2p' general | grep -q H28
sed -n '3p' general | grep -q '"mode":"rebuild"'
sed -n '4p' general | grep -q '"arity":2'
printf 'compose %s 2:18 move dest;2:18 rename compute\n' "$snap" | cli serve app lib dest --entry app.start >relocated
sed -n '2p' relocated | grep -q '"mode":"rebuild"'
printf 'choices %s lib.calc\npick %s 7 compute;8 plusThree;9 mode 7\n2:18\n' "$snap" "$snap" | cli serve app lib dest --entry app.start --incremental >numbered
sed -n '2p' numbered | grep -q '"id":7,"target":"lib.calc","op":"rename"'
sed -n '3p' numbered | grep -q '"mode":"rebuild"'
sed -n '4p' numbered | grep -q '"arity":2'
echo 'choices: resolved by module and name, numbered rename, extract and add-param passed'
echo 'general: dependent extraction, evolution, relocation and conflict passed'
decline(){ rc=0; edit "$@" >err || rc=$?; test "$rc" = 25; }
decline --extract keep
decline --extract len
decline --move lib
decline --add-param x 7
decline --add-param mode -1
echo 'module app import lib pub fn start()->U64{return lib.calc(8)}' >app
decline --move dest
echo 'module app import lib pub fn start()->U64{return lib.calc(lib.calc(8))}' >app
decline --add-param mode 7
echo 'module lib pub fn calc(x: U64)->U64{return x + x}' >lib
edit --extract twice >preview
grep -q "twice(x)" preview
echo 'proof gate: rename/swap accepted, extract/move/add-param verified, behavior and refusals verified'
# Exercise a reachable read-only chain. The unrelated effect is unreachable.
echo 'module dest pub fn first(b: read Bytes)->U64{return byte(b, 0)} fn noisy(b: read Bytes)->U64{stdout(b) return 1}' >dest
echo 'module lib import dest pub fn calc(b: read Bytes)->U64{return dest.first(b) + 2 - 1}' >lib
echo 'module app import lib pub fn start()->U64{val b="A" return lib.calc(b)}' >app
graph(){ cli refactor app lib dest --entry app.start --at lib 30 "$@"; }
observeRead(){ result=0; ./run || result=$?; test "$result" = 66; }
cli build app lib dest --entry app.start -o run
observeRead
graph --extract readOffset >preview
snap=$(sed -E 's/.*"snapshot":"([^"]+)".*/\1/' preview)
candidate=$(sed -E 's/.*"candidate":"([^"]+)".*/\1/' preview)
graph --extract readOffset --expect-snapshot "$snap" --candidate "$candidate" --publish chain --require-proof >result
grep -q 'fn readOffset(b: read Bytes)' chain/lib
(cd chain && cli build --locked -o run && observeRead)
rejectGraph(){ rc=0; graph "$@" >err || rc=$?; test "$rc" = 25; }
rejectGraph --move dest
echo 'module dest pub fn first(b: read Bytes)->U64{return noisy(b)} fn noisy(b: read Bytes)->U64{stdout(b) return 1}' >dest
rejectGraph --extract captured
echo 'module dest pub fn first(b: read Bytes)->U64{return first(b)}' >dest
rc=0; graph --extract looped >err || rc=$?; test "$rc" = 2; grep -q E2 err
echo "module dest pub fn keep()->U64{return 0}" >dest
echo 'module lib pub fn calc(b: edit Bytes)->U64{return byte(b, 0)}' >lib
echo 'module app import lib pub fn start()->U64{var b=zeros(1) return lib.calc(edit b)}' >app
decline --extract writable
echo 'module lib pub fn calc(b: take Bytes)->U64{return byte(b, 0)}' >lib
echo 'module app import lib pub fn start()->U64{var b=zeros(1) return lib.calc(take b)}' >app
rc=0; edit --extract transferred >err || rc=$?; test "$rc" = 2; grep -q E2 err
echo 'module lib pub fn calc(x: U64)->Bool{return x == 1}' >lib
echo 'module app import lib pub fn start()->U64{if lib.calc(1){return 1} return 0}' >app
decline --extract flag
echo 'Tenon transforms: read chain 66, unreachable I/O isolated, transitive effects, cycles, edit/take and type changes declined'
# Only successful --require-proof publication may prime the build cache.
mkdir -m700 proofcache
cacheDir=$PWD/proofcache
seed(){ env -i PATH='' TENON_CACHE="$cacheDir" TENON_TRACE=1 TENON_INCREMENTAL=1 "$dir/tenon" "$@"; }
echo 'module lib pub fn calc(x: U64)->U64{return x + 3} fn keep()->U64{return 1}' >lib
echo 'module app import lib pub fn start()->U64{return lib.calc(8)}' >app
op=(refactor app lib --entry app.start --at lib 18 --extract helper)
seed "${op[@]}" >plan
grep -q '"functions":1,"input":"U64"' plan
snap=$(sed -E 's/.*"snapshot":"([^"]+)".*/\1/' plan)
candidate=$(sed -E 's/.*"candidate":"([^"]+)".*/\1/' plan)
rc=0
seed "${op[@]}" --expect-snapshot "$snap" --candidate wrong --publish declined --require-proof >err || rc=$?
test "$rc" = 23
test ! -e declined
test -z "$(ls -A proofcache)"
seed "${op[@]}" --expect-snapshot "$snap" --candidate "$candidate" --publish primed --require-proof >result 2>log
grep -F 'functions 0/4 reused' log
(
 cd primed
 seed emit --locked -o warm.c 2>log
 grep -F 'emit hit' log
 cli emit --locked -o cold.c
 cmp cold.c warm.c
 sed 's/return 1}/return 2}/' lib >tmp
 mv tmp lib
 seed emit app lib --entry app.start -o changed.c 2>log
 grep -F 'emit miss' log
 grep -F 'functions 3/4 reused' log
 cli emit app lib --entry app.start -o cold.c
 cmp cold.c changed.c
 echo 'module lib pub fn calc(x: Bool)->U64{return 3}' >lib
 rc=0
 seed emit app lib --entry app.start -o invalid.c 2>log || rc=$?
 test "$rc" = 13
 test ! -e invalid.c
)
echo 'proof reuse: rejected publish left cache empty, locked hit, local change 3/4, incompatible signature rejected'
# Cross-snapshot premise reuse is opt-in and never carries authorization.
mkdir facts-lab
cd facts-lab
mkdir -m700 store
fact(){ env -i PATH='' TENON_CACHE="$PWD/store" TENON_FACTS=1 "$dir/tenon" refactor "$@"; }
echo 'module app import lib pub fn start()->U64{return lib.calc(2)}' >app
echo 'module lib import dep pub fn calc(x: U64)->U64{return dep.twice(x) + 1}' >lib
echo 'module dep pub fn twice(x: U64)->U64{return inc(x) + x} fn inc(x: U64)->U64{return x + 1}' >dep
previewFacts(){
 fact "$@" --entry app.start --at app 53 --add-param mode 7 >plan
 grep -q '"verified":true' plan
 grep -q '"proof":"rechecked"' plan
}
hit(){ grep -q '"reuse":{"functions":3,"reachable":3' plan; }
miss(){ grep -q '"reuse":{"functions":0,"reachable":3' plan; }
previewFacts app lib dep
miss
snap=$(sed -E 's/.*"snapshot":"([^"]+)".*/\1/' plan)
candidate=$(sed -E 's/.*"candidate":"([^"]+)".*/\1/' plan)
mv dep renamed
echo 'module lib import dep fn unused()->U64{return 9} pub fn calc(x: U64)->U64{return dep.twice(x) + 1}' >lib
previewFacts renamed app lib
hit
echo 'module app import lib pub fn start()->U64{return lib.calc(2) + lib.calc(1)}' >app
previewFacts app lib renamed
hit
grep -q '"migratedCalls":2' plan
rc=0
fact app lib renamed --entry app.start --at app 53 --add-param mode 7 --expect-snapshot "$snap" --candidate "$candidate" --publish stale --require-proof >err || rc=$?
test "$rc" = 22
test ! -e stale
echo 'module dep pub fn twice(x: U64)->U64{return inc(x) + x} fn inc(x: U64)->U64{return x + 2}' >renamed
previewFacts app lib renamed
miss
previewFacts app lib renamed
hit
printf bad >"$(echo store/facts-*)"
previewFacts app lib renamed
miss
test "$(wc -c <"$(echo store/facts-*)")" -eq 128
previewFacts app lib renamed
hit
echo 'module dep pub fn twice(x: U64)->U64{return inc(x) + x} fn inc(x: U64)->U64{val b="x" stdout(b) return x + 2}' >renamed
rc=0
fact app lib renamed --entry app.start --at app 53 --add-param mode 7 >err || rc=$?
test "$rc" = 25
echo 'module dep pub fn twice(x: U64)->U64{return inc(x) + x} fn inc(x: Bool)->U64{return 1}' >renamed
rc=0
fact app lib renamed --entry app.start --at app 53 --add-param mode 7 >err || rc=$?
test "$rc" = 13
echo 'cross-snapshot: 3/3 after relocation, caller rechecked, stale pins declined, leaf/corruption miss, effects and type rejected'
# Packed facts are opt-in. Two simultaneous misses must merge, not replace.
mkdir -m700 aggregate
echo 'module pack pub fn start()->U64{return left(1) + right(2)} fn left(x: U64)->U64{return x + 1} fn right(y: U64)->U64{return y + 2}' >source
point(){ awk -v f="$1" '{print index($0,"fn " f "(")+2}' source; }
packed(){
  env -i PATH='' TENON_CACHE="$PWD/aggregate" TENON_FACTS=packed "$dir/tenon" refactor source --entry pack.start --at source "$(point "$1")" --extract helper
}
env -i PATH='' TENON_CACHE="$PWD/aggregate" "$dir/tenon" refactor source --entry pack.start --at source "$(point left)" --extract helper >off
test -z "$(ls -A aggregate)"
! grep -q '"reuse"' off
packed left >a & a1=$!
packed right >b & b1=$!
wait "$a1"
wait "$b1"
test "$(wc -c <aggregate/facts-v1.pack)" -eq 320
for label in left right;do
  packed "$label" >result
  grep -q '"reuse":{"functions":1,' result
done
printf '!' | dd of=aggregate/facts-v1.pack bs=1 seek=70 conv=notrunc 2>/dev/null
packed left >result
grep -q '"reuse":{"functions":0,' result
test "$(wc -c <aggregate/facts-v1.pack)" -eq 192
packed left >result
grep -q '"reuse":{"functions":1,' result
sed -E 's/,"reuse":\{[^}]+\}//' result |cmp - off
echo 'batch and packed facts: default off, two writers merged, damaged pack rebuilt, cold equivalence'
