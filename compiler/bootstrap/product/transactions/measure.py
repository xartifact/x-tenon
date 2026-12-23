"""Paired edit latency on all eleven bootstrap modules. Run from compiler/."""
import json
from pathlib import Path
from statistics import median
import sys
from tempfile import TemporaryDirectory
from time import perf_counter_ns

here = Path(__file__).resolve().parent
sys.path.insert(0, str(here.parent / "overlay"))
from trial import Session, clean, write, args


def report(rows):
    assert len(rows) == 24
    series = []
    for mode in ("ms70", "ms71"):
        group = sorted((r for r in rows if r["mode"] == mode), key=lambda r: r["pair"])
        assert [r["pair"] for r in group] == list(range(12))
        assert all(r["skipped"] == ([0, 0] if mode == "ms70" else [165, 165]) for r in group)
        times = [sum(r["ms"]) for r in group]
        series.append(times)
        print(mode, "median ms per edit", round(median(t for r in group for t in r["ms"]), 3),
              "median ms per pair of edits", round(median(times), 3))
    ratios = [new / old for old, new in zip(*series)]
    print("median paired reduction %", round(100 * (1 - median(ratios)), 2),
          "wins", sum(r < 1 for r in ratios))


if sys.argv[1] == "--report":
    report(list(map(json.loads, (here / "latency.jsonl").read_text().splitlines())))
    sys.exit()

bins = [str(Path(p).resolve()) for p in sys.argv[1:]]
assert len(bins) == 2
name = "lexer.tenon"
before = "return start + width(b)"
after = "if b == 0 { return start } // }\n return start + width(width(b))"
at = clean[name].index(before.encode())
site = (name, clean[name].index(b"fn width") + 3)
with TemporaryDirectory() as tmp:
    root = Path(tmp)
    write(root, clean)
    for pair in range(12):
        traces = []
        for index in ([0, 1] if pair % 2 == 0 else [1, 0]):
            times, skipped, trace = [], [], []
            with Session(bins[index], args + ["--incremental"], root, {"PATH": ""}) as session:
                initial = session.snapshot
                for old, new in [(before, after), (after, before)]:
                    t = perf_counter_ns()
                    result = session.patch(name, at, at + len(old), new, old=old, expected=session.snapshot)
                    times.append((perf_counter_ns() - t) / 1e6)
                    skipped.append(result["skippedBodies"])
                    trace.append((result["cSha256"], session.query([site])))
                assert session.snapshot == initial
            traces.append(trace)
            print(json.dumps(dict(mode=["ms70", "ms71"][index], pair=pair, ms=times,
                                  skipped=skipped, sha=[item[0] for item in trace])), flush=True)
        assert traces[0] == traces[1]
