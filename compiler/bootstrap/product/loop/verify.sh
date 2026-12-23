#!/bin/bash
set -euo pipefail
d=bootstrap/product/loop
shasum -a256 -c "$d/data.sha256"
head -35 "$d/raw.jsonl" | shasum -a256 | grep -q '^e9bf3a52a55a8820b9d93f22b1296d5f549f4d9db9186c15f1d48ab07d5d2393 '
bun "$d/experiment.ts" "$1" | diff -u "$d/score.jsonl" -
bun "$d/report.ts" | diff -u "$d/metrics.md" -
bash "$d/exports.sh" "$1"
