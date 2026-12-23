#!/bin/bash
# Every source order and a caller-selected identity. Keep a same-named
# declaration and an unrelated effect outside the reachable graph.
set -euo pipefail
cli=$(cd "$(dirname "$1")" && pwd)/$(basename "$1")
d=$(mktemp -d)
trap 'rm -rf "$d"' EXIT
cd "$d"
echo 'module app import lib import math pub fn start()->U64{return lib.calc(2) + math.calc(1)}' >app
echo 'module lib import math pub fn calc(x: U64)->U64{val n = math.inc(x) return n + x}' >lib
echo 'module math pub fn calc(x: U64)->U64{return x + 4} pub fn inc(x: U64)->U64{return double(x) + 1} fn double(x: U64)->U64{return x + x} fn noisy(b: read Bytes)->U64{stdout(b) return 1}' >math
pos=$(LC_ALL=C awk '{print index($0,"lib.calc(")+3}' app)
n=0
for order in 'app lib math' 'app math lib' 'lib app math' 'lib math app' 'math lib app' 'math app lib';do
  n=$((n+1))
  args=(refactor $order --entry app.start --at app "$pos" --add-param mode 9)
  "$cli" "${args[@]}" >plan
  snap=$(sed -E 's/.*"snapshot":"([^"]+)".*/\1/' plan)
  candidate=$(sed -E 's/.*"candidate":"([^"]+)".*/\1/' plan)
  grep -q '"verified":true' plan
  "$cli" "${args[@]}" --expect-snapshot "$snap" --candidate "$candidate" --require-proof --publish "out$n" >result
  cmp math "out$n/math"
  sed 's/lib.calc(2)/lib.calc(2, 9)/' app | cmp - "out$n/app"
  sed 's/calc(x: U64)/calc(x: U64, mode: U64)/' lib | cmp - "out$n/lib"
  (cd "out$n"; "$cli" build --locked -o run; rc=0; ./run || rc=$?; test "$rc" = 12)
done
echo '6 source orders: selected via caller, 3 reachable functions, same-name isolation, locked result 12'
