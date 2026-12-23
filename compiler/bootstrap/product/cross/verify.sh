#!/bin/bash
set -euo pipefail
d=bootstrap/product/cross
shasum -a256 -c "$d/data.sha256"
bun "$d/fixtures.ts" "$1" | diff -u "$d/fixtures.txt" -
bun "$d/trial.ts" "$1" | diff -u "$d/score.jsonl" -
bun "$d/retry.ts" "$1" --recovery | diff -u "$d/retry-score.json" -
bun "$d/metrics.ts" | diff -u "$d/metrics.md" -
