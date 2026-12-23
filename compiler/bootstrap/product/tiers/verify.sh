#!/bin/bash
set -euo pipefail
d=bootstrap/product/tiers
shasum -a256 -c "$d/data.sha256"
bun "$d/guards.ts"
bun "$d/trial.ts" "$1" | diff -u "$d/score.jsonl" -
bun "$d/metrics.ts" | diff -u "$d/metrics.md" -
