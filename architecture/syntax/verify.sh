#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
for style in prefix typed bare; do
  bun check.ts "$style" "examples/$style.tenon" >"$tmp/$style.json"
  diff -u evidence/interface.json "$tmp/$style.json"
done
bun tests.ts >"$tmp/tests.json"
diff -u evidence/tests.json "$tmp/tests.json"
shasum -a 256 -c evidence/replay.sha256
bun score.ts >"$tmp/score.json"
diff -u evidence/score.json "$tmp/score.json"
echo "Interface, negative cases, change previews and model scoring OK"
