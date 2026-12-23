#!/bin/bash
set -euo pipefail
d=bootstrap/product/evidence76
(cd "$d"; shasum -a256 -c design.sha256; shasum -a256 -c data.sha256)
python3 -B "$d/collect.py"
python3 -B "$d/score.py" "$1" | diff -u "$d/results.txt" -
echo '48 Small replies, 96 decisions, reference snapshots and cold C verified'
(cd "$d/followup"; shasum -a256 -c design.sha256; shasum -a256 -c data.sha256)
python3 -B "$d/followup/check.py" "$1" | diff -u "$d/followup/results.txt" -
echo '18 clarification replies, host-only comparison and refusal tests verified'
