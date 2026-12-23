#!/bin/bash
# Offline replay. No pi requests or log writes.
set -euo pipefail
d=bootstrap/product/choices
shasum -a256 -c "$d/data.sha256"
python3 -B "$d/control.py" "$1" | diff -u "$d/control.txt" -
python3 -B "$d/paired.py" "$1"
python3 -B "$d/paired.py" "$1" --wide
python3 -B "$d/report.py" | diff -u "$d/results.txt" -
python3 -B "$d/spacing.py" "$1" | diff -u "$d/spacing.txt" -
python3 -B "$d/labels.py" "$1"
python3 -B "$d/labels.py" "$1" --wide
