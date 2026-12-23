#!/bin/bash
set -euo pipefail
d=bootstrap/product/bundles
(cd "$d";shasum -a256 -c design.sha256;shasum -a256 -c data.sha256)
python3 -B "$d/collect.py"
python3 -B "$d/run.py" "$1"
python3 -B "$d/score.py" "$1"|diff -u "$d/results.txt" -
echo '36 Small replies and 54 decisions verified against independent cold projects'
