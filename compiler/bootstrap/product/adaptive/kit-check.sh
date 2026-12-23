#!/bin/bash
# Run against an unpacked standalone kit in a disposable directory.
set -euo pipefail
cd tenon-cli
shasum -a256 -c SHA256SUMS >/dev/null
d=$(mktemp -d)
trap 'rm -rf "$d"' EXIT
cli=$PWD/tenon
cd "$d"
printf 'module sample pub fn start()->U64{val total=41 val backup=7 return totla}\n' >broken
sed 's/totla/total/' broken >first
sed 's/totla/backup/' broken >second
for f in first second; do
  "$cli" emit "$f" --entry sample.start -o "$f.c"
done
cp broken before
rc=0
"$cli" review broken --entry sample.start >report || rc=$?
test "$rc" = 4
snapshot=$(sed -E 's/.*"snapshot":"([^"]+)".*/\1/' report)
restore() {
  env -i PATH='' "$cli" stage broken --entry sample.start --expect-snapshot "$snapshot" --restore-c "$1" -o recovered
}
rc=0
restore second.c >report || rc=$?
test "$rc" = 23
test ! -e recovered
restore first.c >report
grep -q '"kind":"identical-c"' report
digest=$(shasum -a256 first.c | cut -d' ' -f1)
grep -q "$digest" report
cmp before broken
cmp first recovered
"$cli" build recovered --entry sample.start -o sample
rc=0
./sample || rc=$?
test "$rc" = 41
echo "kit: trusted 7 rejected candidate 41, trusted 41 restored and ran"
