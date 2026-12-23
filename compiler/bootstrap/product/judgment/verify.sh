#!/bin/bash
set -euo pipefail
d=bootstrap/product/judgment
(cd "$d";shasum -a256 -c design.sha256;shasum -a256 -c data.sha256;cd context;shasum -a256 -c design.sha256)
python3 -B "$d/collect.py"
python3 -B "$d/score.py" "$1"|diff -u "$d/results.txt" -
python3 -B "$d/context/ask.py"
python3 -B "$d/context/score.py"|diff -u "$d/context/results.txt" -
echo "judgment: 26 Small nodes, 315 decision paths and 24 context-sensitive first questions replayed"
python3 -B "$d/context/diagnose.py" | diff -u "$d/context/diagnosis.txt" -
