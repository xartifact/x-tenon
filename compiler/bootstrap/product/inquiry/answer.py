"""Scripted human follow-up. Only consumes requests that stopped at a missing field."""
from pathlib import Path
import json
here=Path(__file__).resolve().parent
labels=json.loads((here/"reference.json").read_text())
jobs=list(map(json.loads,(here/"requests.jsonl").read_text().splitlines()))
for d in map(json.loads,(here/"first.jsonl").read_text().splitlines()):
    if d["status"]!="pending":
        continue
    i=int(d["key"].split("/")[0])
    if d["field"] in ("target","name"):
        print(json.dumps(dict(key=d["key"],field=d["field"],value=labels[i] if d["field"]=="name" else "core."+jobs[i]["original"])))
