#!/bin/bash
set -euo pipefail
base=$(cd "$(dirname "$0")" && pwd)
d=$(mktemp -d)
trap 'rm -rf "$d"' EXIT
bash "$base/../contracts/build.sh" "$1" "$d"
python3 -B "$base/reference.py" "$d"
python3 -B "$base/session.py" "$d"
python3 -B "$base/consume.py" "$d" | diff -u "$base/score.txt" -
echo 'resident: independent TSV oracle, isolated workers and direct fact replay passed'
