from pathlib import Path
import json
from statistics import median

here = Path(__file__).resolve().parent


def load(name):
    return [
        json.loads(line) for line in (here / (name + ".jsonl")).read_text().splitlines()
    ]


assert load("small")[:11] == load("strict")
for group in ("live", "recovered"):
    for mode in ("cold", "overlay"):
        rows = [r for r in load(group) if r["mode"] == mode]
        steps = [s for r in rows for s in r["steps"]]
        usage = [s[k] for s in steps for k in ("usage", "retry") if k in s]
        assert len(rows) == 3
        print(
            group,
            mode,
            "passed",
            sum(r["passed"] for r in rows),
            "calls",
            len(usage),
            "input",
            sum(u["input"] + u["cacheRead"] + u["cacheWrite"] for u in usage),
            "output",
            sum(u["output"] for u in usage),
            "model ms",
            sum(s["modelMs"] for s in steps),
        )
if (here / "paired.jsonl").exists():
    rows = load("paired")
    assert len(rows) == 36 and all(r["passed"] and r["cacheBytes"] == 0 for r in rows)
    groups = {}
    for mode in ("cold", "rebuild", "overlay"):
        series = [r for r in rows if r["mode"] == mode]
        assert [r["round"] for r in series] == list(range(12))
        groups[mode] = [r["total"] for r in series]
        print(
            mode,
            "open",
            round(median(r["open"] for r in series), 3),
            "edit",
            round(median(s["ms"] for r in series for s in r["steps"]), 3),
            "total",
            round(median(groups[mode]), 3),
            "rewritten",
            series[0]["sourceRewrites"],
        )
    for ref in ("cold", "rebuild"):
        ratios = [a / b for a, b in zip(groups["overlay"], groups[ref])]
        print(
            ref,
            "paired reduction %",
            round(100 * (1 - median(ratios)), 2),
            "wins",
            sum(x < 1 for x in ratios),
        )
