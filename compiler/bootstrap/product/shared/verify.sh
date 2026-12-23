#!/bin/bash
set -euo pipefail
base=$(cd "$(dirname "$0")" && pwd)
d=$(mktemp -d)
trap 'rm -rf "$d"' EXIT
bash "$base/../contracts/build.sh" "$1" "$d"
python3 -B "$base/check.py" "$d" 2>"$d/errors" || { cat "$d/errors" >&2;exit 1; }
python3 -B "$base/diff.py" "$d/plan"
