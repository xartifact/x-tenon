#!/bin/bash
set -euo pipefail
base=$(cd "$(dirname "$0")" && pwd)
d=$(mktemp -d)
trap 'rm -rf "$d"' EXIT
bash "$base/../contracts/build.sh" "$1" "$d"
for check in noop state trace loss; do
  python3 -B "$base/$check.py" "$d"
done
python3 -B "$base/../cost/frames.py" "$d"
python3 -B "$base/../execution/check.py" "$d"
