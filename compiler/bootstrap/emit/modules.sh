#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../.."
dir=$(mktemp -d)
trap 'rm -rf "$dir"' EXIT
files=(bootstrap/{lexer,header/header,names/names,tree/tree,expr/expr,exports/exports,blocks/blocks,bindings/bindings,links/links,scalars/scalars,emit/emit}.ten)
"$1" build "${files[@]}" --entry emit.start --profile release -o "$dir/gen" >/dev/null
bun bootstrap/emit/pack.ts "${files[@]}" >"$dir/all"
cp bootstrap/lexer.ten "$dir"
cat >"$dir/a" <<'TENON'
module a pub fn value()->U64{return 40} pub fn start()->U64{return 7}
TENON
echo 'module b pub fn value()->U64{return 2}' >"$dir/b"
echo 'module app import a import b pub fn start()->U64{return a.value()+b.value()}' >"$dir/app"
echo 'module b fn value()->U64{return 2}' >"$dir/private"
for order in 'a b app' 'a app b' 'b a app' 'b app a' 'app a b' 'app b a'; do
  read -r x y z <<< "$order"
  bun bootstrap/emit/pack.ts "$dir/$x" "$dir/$y" "$dir/$z" >"$dir/input"
  (cd "$dir";env -i PATH="" ./gen input app > app.c;clang -O1 -std=c11 app.c -o run;code=0;./run || code=$?;test "$code" = 42)
done
bun bootstrap/emit/pack.ts "$dir/a" "$dir/private" "$dir/app" >"$dir/hidden"
bun bootstrap/emit/pack.ts "$dir/b" "$dir/b" >"$dir/duplicate"
bun bootstrap/emit/pack.ts "$dir/a" "$dir/app" >"$dir/missing"
cd "$dir"
reject() {
  local code=0
  env -i PATH="" ./gen "$1" "$2" > rejected || code=$?
  test "$code" = "$3"
  test ! -s rejected
}
reject hidden app 9
reject duplicate b 12
reject missing app 6
reject input absent 2
printf 'TNP1\037' > broken
reject broken app 3
env -i PATH="" ./gen input a > a.c
clang -O1 -std=c11 a.c -o other
code=0; ./other || code=$?
test "$code" = 7
env -i PATH="" ./gen all emit > compiler.c
clang -O1 -std=c11 compiler.c -o generated
env -i PATH="" ./gen lexer.ten > ref.c
env -i PATH="" ./generated lexer.ten > actual.c
cmp ref.c actual.c
echo '6 module permutations, alternate entry, 5 rejections and 11-module compiler passed'
