#!/bin/bash
set -euo pipefail
d=bootstrap/product/review
shasum -a256 -c "$d/data.sha256"
bun "$d/trial.ts" "$1" | diff -u "$d/score.jsonl" -
bun "$d/metrics.ts" | diff -u "$d/metrics.md" -
bun "$d/trial.ts" "$1" --recovery | diff -u "$d/retry-score.jsonl" -
