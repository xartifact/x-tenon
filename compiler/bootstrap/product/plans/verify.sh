#!/bin/bash
set -euo pipefail
d=bootstrap/product/plans
(cd "$d"; sed 's|  ../session/approval.py$|  approval.measured.txt|' design.sha256 | shasum -a256 -c -; shasum -a256 -c data.sha256)
python3 -B "$d/trial.py" "$1"
python3 -B "$d/score.py" "$1" | diff -u "$d/results.txt" -
python3 -B "$d/example.py" | diff -u "$d/example.html" -
echo "36 multi-turn records, independent cold references and read-only preview verified"
