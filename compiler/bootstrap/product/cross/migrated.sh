#!/bin/bash
# Run in a disposable directory containing the three audited packs.
set -euo pipefail
d=$(mktemp -d)
trap 'rm -rf "$d"' EXIT
for t in 0 1;do
  cp "$t.pack" "$d/input"
  "$1" "$d/input" emit >"$d/first.c"
  for gen in first second;do
    cp "$d/$gen.c" "$d/compiler.c"
    (cd "$d" && env -i PATH='' /usr/bin/clang -O1 -std=c11 compiler.c -o tenon)
    mv "$d/tenon" "$d/$gen"
    env -i PATH='' "$d/$gen" "$d/input" emit >"$d/next.c"
    cmp "$d/$gen.c" "$d/next.c"
    env -i PATH='' "$d/$gen" original.pack emit >"$d/base.c"
    cmp "$2" "$d/base.c"
    if [[ $gen == first ]];then cp "$d/next.c" "$d/second.c";fi
  done
  cmp "$d/first" "$d/second"
  echo "$t: migrated compiler fixed point and original C reproduced"
done
