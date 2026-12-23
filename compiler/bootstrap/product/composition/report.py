import json
from pathlib import Path
from statistics import median

rows = list(map(json.loads, Path(__file__).with_name("timing.jsonl").read_text().splitlines()))
assert len(rows) == 20 and len({r["sha"] for r in rows}) == 1
series = []
for mode in ("single", "compose"):
    group = sorted((r for r in rows if r["mode"] == mode), key=lambda r: r["pair"])
    assert [r["pair"] for r in group] == list(range(10))
    assert len(set(r["bytes"] for r in group)) == 1
    series.append([r["ms"] for r in group])
    print(mode, group[0]["bytes"], "bytes", round(median(series[-1]), 3), "ms")
ratios = [b / a for a, b in zip(*series)]
print("paired reduction", round(100 * (1 - median(ratios)), 2), "% wins", sum(r < 1 for r in ratios))
