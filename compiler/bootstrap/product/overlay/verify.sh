#!/bin/bash
set -euo pipefail
dir=bootstrap/product/overlay
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
python3 -B "$dir/check.py" "$1"
for group in live recovered; do
  flags=()
  if [[ $group == recovered ]]; then flags+=(--recover); fi
  python3 -B "$dir/trial.py" "$1" "$2" "${flags[@]}" > "$work/new"
  python3 - "$work/new" "$dir/$group.jsonl" <<'PY'
import json,sys
def scores(path):
    return [json.loads(line,object_hook=lambda row:{k:v for k,v in row.items()
            if k not in ('open','total','ms','snapshot')}) for line in open(path)]
actual,expected=map(scores,sys.argv[1:])
assert len(actual)==6 and actual==expected
print(sys.argv[2],sum(r['passed'] for r in actual),'of 6 chains reproduced a byte-identical compiler')
PY
done
