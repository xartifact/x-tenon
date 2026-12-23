#!/bin/bash
set -euo pipefail
d=bootstrap/product/intent
shasum -a256 -c "$d/data.sha256"
bun "$d/trial.ts" "$1" | diff -u "$d/score.jsonl" -
bun "$d/trial.ts" "$1" --bound | diff -u "$d/bound-score.jsonl" -
bun "$d/metrics.ts" | diff -u "$d/metrics.md" -
