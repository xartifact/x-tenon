#!/bin/bash
set -euo pipefail
base=$(cd "$(dirname "$0")" && pwd)
d=$(mktemp -d)
trap 'rm -rf "$d"' EXIT
bash "$base/../contracts/build.sh" "$1" "$d"
bash "$base/plan.sh" "$d"
python3 -B "$base/test.py" "$d" 2>"$d/expected-errors" | diff -u "$base/cases.json" -
echo 'delta: 12 revisions including relocation, retarget, prerequisite, removal and rollback matched full TSV'
