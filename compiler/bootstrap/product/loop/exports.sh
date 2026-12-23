#!/bin/bash
set -euo pipefail
d=$(mktemp -d)
trap 'rm -rf "$d"' EXIT
files=(bootstrap/lexer.ten bootstrap/header/header.ten)
sed '9s/header.next(src, name)/header.wordEnd(src, name)/' bootstrap/exports/exports.ten >"$d/alternate.ten"
"$1" build "${files[@]}" bootstrap/exports/exports.ten --entry exports.start -o "$d/original"
"$1" build "${files[@]}" "$d/alternate.ten" --entry exports.start -o "$d/alternative"
for gap in '' ' ';do
  printf 'module lib pub fn g%s(self: edit Bytes) {}' "$gap" >"$d/input"
  "$d/original" "$d/input" >"$d/reference"
  "$d/alternative" "$d/input" >"$d/actual"
  test -s "$d/reference"
  printf 'gap=%d original=[%s] alternative=[%s]\n' "${#gap}" "$(cat "$d/reference")" "$(cat "$d/actual")"
  if [[ -z $gap ]];then cmp "$d/reference" "$d/actual";else test ! -s "$d/actual";fi
done
