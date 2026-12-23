#!/bin/bash
set -euo pipefail
d=bootstrap/product/constraints
(cd bootstrap/product; shasum -a256 -c constraints/design.sha256; shasum -a256 -c constraints/recognizer.sha256)
shasum -a256 -c "$d/data.sha256"
python3 -B "$d/measure.py" | diff -u "$d/score.txt" -
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
python3 -B "$d/predict.py" "$1" --snapshots "$tmp/snap"
python3 -B "$d/score.py" "$1" "$tmp/snap" | diff -u "$d/results.txt" -
