"""Paired scores with all failures and provider-reported usage retained."""
import hashlib, json
from collections import Counter
from pathlib import Path
from statistics import median

here = Path(__file__).resolve().parent
root = here.parents[3]
revision = {k: hashlib.sha256((root / name).read_bytes()).hexdigest() for k, name in
            [("draft", "SPEC.md"), ("grammar", "grammar.ebnf"), ("skill", ".pi/skills/tenon/SKILL.md")]}


def load(path):
    return [json.loads(s) for s in path.read_text().splitlines()]


labels = ["compiler", "move", "evolve"]
controls = load(here / "controls.jsonl")
assert len(controls) == 60
hashes, digests = {}, {}
for label in labels:
    for mode in ["json", "pick"]:
        group = [r for r in controls if (r["task"], r["mode"]) == (label, mode)]
        assert sorted(r["rep"] for r in group) == list(range(10))
        assert all(r["sha"] == digests.setdefault(label, r["sha"]) for r in group)
        assert len({r["bytes"] for r in group}) == 1
        print(label, mode, group[0]["bytes"], "bytes, prepare / total ms",
              round(median(r["prepare"] for r in group), 3),
              round(median(r["prepare"]+r["submit"] for r in group), 3))

for cap, path in [(1024, "small.jsonl"), (4096, "wide.jsonl")]:
    rows = load(here / path)
    index = {r["key"]: r for r in rows}
    assert len(index) == len(rows) == 18
    prior = {r["key"]: r["reply"]["hash"] for r in load(here.parent / "general" / path)}
    for mode in ("json", "pick"):
        outcomes, passed, tokens = Counter(), Counter(), Counter()
        known = 0
        times, model = [], []
        for label in labels:
            for rep in range(3):
                row = index[f"{label}/{rep}/{mode}"]
                a = row["reply"]
                assert row["cold"] == digests[label]
                assert a["revision"] == revision
                assert a["hash"] == hashes.setdefault((label, mode), a["hash"])
                if mode == "json":
                    assert a["hash"] == prior[f"{label}/{rep}/compose"]
                if a["result"] != "timeout":
                    assert (a["provider"], a["model"], a["loaded"], a["limits"]) == ("x-herald", "Small", True, [cap])
                if a["usage"] is not None:
                    tokens.update(a["usage"])
                    known += 1
                passed[label] += int(row["status"] == "pass")
                outcomes[row["status"]] += 1
                times.append(row["totalMs"])
                model.append(a["ms"])
        print(json.dumps(dict(cap=cap, mode=mode, passed=dict(passed), outcomes=dict(outcomes),
                              ms=round(sum(times), 2), medianMs=median(times), piMs=sum(model),
                              reported=known, tokens=dict(tokens), totalTokens=sum(tokens.values()))))
    pairs = Counter()
    for label in labels:
        for rep in range(3):
            both = [mode for mode in ("json", "pick") if index[f"{label}/{rep}/{mode}"]["status"] == "pass"]
            pairs["+".join(both) or "neither"] += 1
    print(cap, "paired successes", dict(pairs))
    complete = [(r, index[key.replace("/json", "/pick")]) for key, r in index.items()
                if key.endswith("/json") and r["reply"]["usage"] is not None
                and index[key.replace("/json", "/pick")]["reply"]["usage"] is not None]
    print("complete pairs", len(complete), "token sums JSON, pick",
          [sum(sum(pair[i]["reply"]["usage"].values()) for pair in complete) for i in range(2)])
    extra = load(here / ("labels-" + path))
    assert len(extra) == 3 and {r["key"] for r in extra} == {f"evolve/{i}/pick" for i in range(3)}
    for row in extra:
        a = row["reply"]
        assert a["revision"] == revision and a["hash"] != hashes["evolve", "pick"]
        assert a["hash"] == hashes.setdefault("labels", a["hash"])
        assert (a["provider"], a["model"], a["loaded"], a["limits"]) == ("x-herald", "Small", True, [cap])
        assert row["menu"] == index[row["key"]]["menu"] and row["cold"] == digests["evolve"]
    print("exploratory labels", cap, dict(Counter(r["status"] for r in extra)),
          sum(sum(r["reply"]["usage"].values()) for r in extra), "tokens",
          round(sum(r["totalMs"] for r in extra), 2), "ms")
