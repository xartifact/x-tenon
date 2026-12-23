#!/bin/bash
# Run from compiler/. The caller supplies a fresh output directory.
set -euo pipefail
export LC_ALL=C
if [[ $# != 3 || ( $1 != --seed && $1 != --from ) ]];then
  echo 'usage: bash bootstrap/emit/selfhost.sh --seed RUST_TENON|--from TENON NEW_DIRECTORY' >&2
  exit 2
fi
files=(bootstrap/{lexer,header/header,names/names,tree/tree,expr/expr,exports/exports,blocks/blocks,bindings/bindings,links/links,scalars/scalars,emit/emit}.ten)
mkdir "$3"
out=$(cd "$3" && pwd)
mkdir "$out"/{first,second,third}
# No Bun required to produce the input frames.
frame(){
  local file n shift
  for file in "$@"; do
    n=$(wc -c <"$file")
    for shift in 0 8 16 24; do
      printf "\\$(printf '%03o' "$(( (n >> shift) & 255 ))")"
    done
    cat "$file"
  done
}
frame "${files[@]}" >"$out/frames"
{ printf TNP1;cat "$out/frames"; } >"$out/source.pack"
if [[ $1 == --seed ]];then
  "$2" build "${files[@]}" --entry emit.start --profile release -o "$out/first/tenon" > "$out/seed.json"
else
  cp "$2" "$out/first/tenon"
fi
cp bootstrap/lexer.ten bootstrap/emit/trace.h "$out/"
cd "$out"
# Only the previous compiler and the identical source package enter each directory.
host(){
  env -i PATH='' /usr/bin/clang -std=c11 -O1 "$@"
}
for pair in first:second second:third;do
  prev=${pair%:*}
  next=${pair#*:}
  cp "$prev/tenon" "$next/previous"
  cp source.pack "$next/input"
  (cd "$next"
    env -i PATH='' ./previous input emit >compiler.c
    host compiler.c -o tenon
    rm previous input
  )
done
cmp second/compiler.c third/compiler.c
cmp second/tenon third/tenon
env -i PATH='' ./third/tenon source.pack emit >fixed.c
cmp third/compiler.c fixed.c
# Test real modules, including the checker's own type facts and primary/related spans.
printf 'module bad pub fn start()->U64 {var x="abc" val w=slice(x,0,2) setByte(edit x,1,3) stdout(w) return 0}' > conflict
printf 'module bad pub fn start()->U64 {val n=0 n=1 return n}' > immutable
printf 'module bad pub fn start()->U64 {return missing}' > unknown
printf 'module bad pub fn start()->U64 {return true}' > wrong
printf 'module bad pub fn start()->U64 {return 1+}' > syntax
printf 'module bad pub fn start()->U64 {return start()}' > cycle
printf 'module bad pub fn start()->U64 {return 18446744073709551616}' > large
printf 'module demo pub fn start()->U64 {var b=zeros(16) setByte(edit b,0,42) stdout(slice(b,0,1)) return byte(b,0)}' > storage
printf '\300\200' > invalid
check_exit(){
  local wanted=$1 actual=0
  shift
  env -i PATH='' "$@" || actual=$?
  if [[ $actual != "$wanted" ]];then echo "expected $wanted, got $actual from $*" >&2;exit 1;fi
}
for stage in second third;do
  (
    cd "$stage"
    host -D_POSIX_C_SOURCE=200809L -include ../trace.h compiler.c -o traced
    check_exit 0 ./traced ../source.pack emit >trace.c 2>events
    cmp trace.c compiler.c
    test -s events
    for name in lexer scalars;do
      check_exit 0 ./tenon ../source.pack "$name" >"$name.c"
      host "$name.c" -o "$name"
    done
    check_exit 0 ./lexer ../lexer.ten >tokens
    check_exit 8 ./lexer ../invalid >invalid.out
    test ! -s invalid.out
    check_exit 3 ./lexer ../absent 2>missing.err
    test "$(cat missing.err)" = 'missing file'
    check_exit 0 ./scalars ../frames >facts
    test -s facts
    test $(( $(wc -c <facts) % 17 )) = 0
    for item in conflict:21 immutable:14 unknown:4 wrong:13 syntax:1 cycle:2 large:16;do
      name=${item%:*}
      code=${item#*:}
      check_exit "$code" ./tenon "../$name" >rejected
      test ! -s rejected
      echo "$name $code"
      if [[ $name != cycle ]]; then
        frame "../$name" >bad.pack
        check_exit "$code" ./scalars bad.pack >"$name.diag"
        test -s "$name.diag"
      fi
    done >status
    check_exit 0 ./tenon ../storage >storage.c
    host storage.c -o storage
    check_exit 42 ./storage >byte
    test "$(cat byte)" = '*'
  )
done
for artifact in events lexer.c scalars.c storage.c tokens facts status missing.err byte second/*.diag;do
  cmp "second/${artifact##*/}" "third/${artifact##*/}"
done
host --version | head -1
shasum -a 256 source.pack first/tenon {second,third}/{compiler.c,tenon,tokens,facts,status,events}
echo "fixed point verified, $(( $(wc -c <second/facts)/17 )) type facts"
