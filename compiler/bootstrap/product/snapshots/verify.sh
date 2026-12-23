#!/bin/bash
# Replay saved replies through the current CLI. Never open a live model session.
set -euo pipefail
d=bootstrap/product/snapshots
bun "$d/trial.ts" "$1" |diff -u "$d/score.jsonl" -
bun "$d/trial.ts" "$1" --controlled |diff -u "$d/controlled-score.jsonl" -
bash "$d/workspace.sh" "$1"
