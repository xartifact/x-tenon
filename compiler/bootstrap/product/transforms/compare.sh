#!/bin/bash
set -euo pipefail
d=$(mktemp -d)
trap 'rm -rf "$d"' EXIT
echo 'module app import lib import dest pub fn start()->U64{return lib.calc(8) + lib.calc(3)}' >"$d/app"
echo 'module dest pub fn keep()->U64{return 2}' >"$d/dest"
for sign in + -;do
 echo "module lib pub fn calc(x: U64)->U64{return x $sign 3} fn keep()->U64{return 0}" >"$d/lib"
 for op in '--extract plusThree' '--move dest' '--add-param mode 7';do
  for i in 1 2;do
   "${!i}" refactor "$d/app" "$d/lib" "$d/dest" --entry app.start --at "$d/lib" 18 $op >"$d/$i"
   sed -E 's/"snapshot":"[^"]+"/"snapshot":null/' "$d/$i" >"$d/$i.json"
  done
  diff -u "$d/1.json" "$d/2.json"
  echo "$sign $op identical"
 done
done
