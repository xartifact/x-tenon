#!/bin/bash
set -euo pipefail
base=$(cd "$(dirname "$0")" && pwd)
d=$(mktemp -d)
trap 'rm -rf "$d"' EXIT
bash "$base/build.sh" "$1" "$d"
bash "$base/parser.sh" "$d/decision"
bash "$base/contracts.sh" "$d"
bash "$base/collect.sh" "$d" >"$d/rows"
python3 -B "$base/check.py" "$d/rows"
cmp "$d/rows" "$base/rows.tsv"
sed '1s/true$/false/' "$d/rows" >"$d/tampered"
if cmp -s "$d/rows" "$d/tampered";then sed '1s/false$/true/' "$d/rows" >"$d/tampered";fi
if python3 -B "$base/check.py" "$d/tampered" >/dev/null 2>&1;then exit 1;fi
echo 'decision: 94 complete rows, 21 prior behaviors, tamper rejected'
