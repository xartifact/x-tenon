#!/bin/bash
set -euo pipefail
d=bootstrap/product/inquiry
(cd "$d";sed 's|  ../session/inquiry.py$|  measured.py.txt|' design.sha256|shasum -a256 -c -;shasum -a256 -c data.sha256)
python3 -B "$d/ambiguity.py" "$1"
python3 -B "$d/collect.py" "$1"
python3 -B "$d/run.py" "$1"
python3 -B "$d/answer.py"|diff -u "$d/answers.jsonl" -
python3 -B "$d/run.py" "$1" --follow
python3 -B "$d/score.py" "$1"|diff -u "$d/results.txt" -
echo 'held-out requests: 33 Small calls, 96 decisions and 9 simulated follow-ups passed'
