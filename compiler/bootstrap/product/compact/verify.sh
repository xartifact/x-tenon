#!/bin/bash
set -euo pipefail
base=$(cd "$(dirname "$0")" && pwd)
d=$(mktemp -d)
trap 'rm -rf "$d"' EXIT
bash "$base/../contracts/build.sh" "$1" "$d"
python3 -B "$base/check.py" "$d/compact"
bash "$base/reuse.sh" "$d"
python3 -B "$base/trial.py" "$d" | diff -u "$base/score.txt" -
echo 'compact: strict and fence-tolerant Small scores replayed'
