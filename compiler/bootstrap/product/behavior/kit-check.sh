#!/bin/bash
# Run in a clean standalone kit.
set -euo pipefail
shasum -a256 -c SHA256SUMS >/dev/null
d=$(mktemp -d)
trap 'rm -rf "$d"' EXIT
cli="$PWD/tenon"
cd "$d"
printf 'module demo import lib pub fn start()->U64{return lib.answr()}' >main
printf 'module lib pub fn answer()->U64{return 42}' >lib
rc=0
env -i PATH='' "$cli" check main lib --entry demo.start --format agent --suggest >result || rc=$?
test "$rc" = 7
grep -q '"replacement":"answer"' result
cat result
sed 's/answr/answer/' main >fixed
env -i PATH='' "$cli" emit fixed lib --entry demo.start -o candidate.c
grep -q "$(shasum -a256 candidate.c|cut -d' ' -f1)" result
env -i PATH='' "$cli" build fixed lib --entry demo.start -o verified
rc=0
./verified || rc=$?
test "$rc" = 42
echo 'verified return 42'
