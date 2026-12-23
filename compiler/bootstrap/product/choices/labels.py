"""Exploratory replication on the failed signature task only. Same strict parser."""
import sys
import paired

assert paired.tasks[2][0] == "evolve"
paired.params["add-param"] = "NEW_PARAMETER_NAME CALL_ARGUMENT_INTEGER"
paired.log = paired.here / ("labels-wide.jsonl" if paired.wide else "labels-small.jsonl")
rows = [paired.json.loads(line) for line in paired.log.read_text().splitlines()] if paired.log.exists() else []
paired.saved = {r["key"]: r for r in rows}
assert len(paired.saved) == len(rows)
for rep in range(3):
    paired.attempt(paired.tasks[2], rep, "pick")
print("3 exploratory outcomes checked at", 4096 if paired.wide else 1024)
