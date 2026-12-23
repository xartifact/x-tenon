"""Independent replay only. No oracle is read by the decision compiler."""
import json
import sys
from collections import Counter
from pathlib import Path

root = Path(__file__).resolve().parent
sys.path.insert(0, str(root.parent))
from session.decisions import balanced, split

rounds = []
oracle = (root.parent / "judgment/domains.jsonl").read_text().splitlines()
rows = iter(Path(sys.argv[1]).read_text().splitlines())
assert len(oracle) == 4
for line, size in zip(oracle, [10, 16, 56, 12]):
    case = json.loads(line)
    expected = Counter(tuple(item["values"]) for item in case["accepted"])
    seen = set()
    actual = Counter()
    for _ in range(size):
        *columns, passed = next(rows).split("\t")
        groups = {"choose": {}, "observe": {}, "require": {}}
        for column in columns:
            field, value = column.split("=")
            kind, name = field.split(".")
            assert name not in groups[kind]
            if kind == "require":
                assert value in ("false", "true")
                groups[kind][name] = value == "true"
            else:
                groups[kind][name] = int(value)
        key = tuple(groups["choose"].items())
        assert key and key not in seen
        seen.add(key)
        values = tuple(groups["observe"].values())
        rules = groups["require"]
        assert len(values) == len(case["probes"])
        assert len(rules) == len(case["rules"])
        assert passed == str(all(rules.values())).lower()
        if size == 56:
            assert rules == {"conserved": values[2] == 10, "floor": values[1] >= 2}
        if passed == "true":
            actual[values] += 1
    assert actual == expected, (actual, expected)
    for goal in actual:
        remaining = tuple(actual.elements())
        steps = 0
        while len(remaining) > 1:
            question = balanced(remaining)
            assert question is not None
            answer, = split([goal], question)
            remaining = tuple(row for row, match in zip(remaining, split(remaining, question)) if answer == match)
            steps += 1
        assert remaining == (goal,)
        rounds.append(steps)
    print(f"{size} candidates, {sum(actual.values())} matched, {size-sum(actual.values())} rejected")
assert next(rows, None) is None
print(f"balanced questions: {sum(rounds)} across {len(rounds)} goals, mean {sum(rounds)/len(rounds):.2f}")
