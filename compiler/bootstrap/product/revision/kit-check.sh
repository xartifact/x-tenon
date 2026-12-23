#!/bin/bash
# Run after loop/kit-check.sh in a fresh kit.
set -euo pipefail
d=$(mktemp -d)
trap 'rm -rf "$d"' EXIT
cli="$PWD/tenon"
cd "$d"
echo 'module app import lib pub fn start()->U64{var x=zeros(1) return lib.go(x)}' >app
echo 'module lib pub fn go(x: edit Bytes)->U64{return len(x)}' >lib
rc=0
env -i PATH='' "$cli" check app lib --entry app.start --format agent --suggest >result || rc=$?
test "$rc" = 18
cat result
grep -q '"replacement":"edit "' result
sed 's/lib.go(x)/lib.go(edit x)/' app >fixed
env -i PATH='' "$cli" emit fixed lib --entry app.start -o candidate.c
expected=$(shasum -a256 candidate.c|cut -d' ' -f1)
grep -q "$expected" result
