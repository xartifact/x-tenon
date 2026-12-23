#!/bin/bash
# Offline checks only. Do not replace chronological Small observations.
set -euo pipefail
d=bootstrap/product/general
shasum -a256 -c "$d/data.sha256"
python3 -B "$d/report.py" | diff -u "$d/results.txt" -
python3 -B "$d/experiment.py" "$1"
python3 -B "$d/experiment.py" "$1" --wide
python3 -B "$d/control.py" "$1" | diff -u "$d/control.txt" -
