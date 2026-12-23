"""Read-only replay metrics. Includes failed runs and marks unreported usage."""
import hashlib
import json
from collections import Counter
from pathlib import Path
from statistics import median

here = Path(__file__).resolve().parent
root = here.parents[3]
revision = {k: hashlib.sha256((root / name).read_bytes()).hexdigest() for k, name in
            [("draft", "SPEC.md"), ("grammar", "grammar.ebnf"), ("skill", ".pi/skills/tenon/SKILL.md")]}
hashes = {}
for cap, path in [(1024, "small.jsonl"), (4096, "wide.jsonl")]:
    records = [json.loads(s) for s in (here / path).read_text().splitlines()]
    index = {r["key"]: r for r in records}
    assert len(records) == len(index) == 18
    for r in records:
        a = r["reply"]
        assert a["revision"] == revision
        assert a["hash"] == hashes.setdefault(r["key"], a["hash"])
        if a["result"] != "timeout":
            assert (a["model"], a["provider"], a["loaded"], a["limits"]) == ("Small", "x-herald", True, [cap])
        assert r["totalMs"] >= a["ms"] - 1
    for mode in ["single", "compose"]:
        passed = Counter()
        outcomes = Counter()
        tokens = Counter()
        times = []
        model = []
        known = 0
        for task in ["compiler", "move", "evolve"]:
            for rep in range(3):
                row = index[f"{task}/{rep}/{mode}"]
                status = row["status"]
                if status.startswith(("Expecting", "Extra data", "Unterminated")):
                    status = "format"
                outcomes[status] += 1
                passed[task] += int(status == "pass")
                times.append(row["totalMs"])
                model.append(row["reply"]["ms"])
                if row["reply"]["usage"] is not None:
                    known += 1
                    tokens.update(row["reply"]["usage"])
        print(json.dumps(dict(cap=cap, mode=mode, passed=dict(passed), outcomes=dict(outcomes),
                              ms=round(sum(times), 2), medianMs=median(times), piMs=sum(model),
                              usageReported=known, tokens=dict(tokens), totalTokens=sum(tokens.values()))))

compiler = [json.loads(line) for line in (here / "compiler.jsonl").read_text().splitlines()]
assert len(compiler) == 20 and len({r["sha"] for r in compiler}) == 1
runs = {}
for mode in ("single", "compose"):
    group = sorted((r for r in compiler if r["mode"] == mode), key=lambda r: r["pair"])
    assert [r["pair"] for r in group] == list(range(10))
    runs[mode] = [r["ms"] for r in group]
    print(mode, "compiler median ms", round(median(runs[mode]), 3))
ratios = [b / a for a, b in zip(runs["single"], runs["compose"])]
print("median reduction %", round((1 - median(ratios))*100, 2), "wins", sum(r < 1 for r in ratios))
