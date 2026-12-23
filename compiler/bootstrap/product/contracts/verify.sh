#!/bin/bash
set -euo pipefail
base=$(cd "$(dirname "$0")" && pwd)
d=$(mktemp -d)
trap 'rm -rf "$d"' EXIT
bash "$base/build.sh" "$1" "$d"
bash "$base/inline.sh" "$d"
bash "$base/purity.sh" "$d"
bash "$base/bounds.sh" "$d" | tee "$d/results"
cmp "$base/after.txt" "$d/results"
