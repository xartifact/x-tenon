"""Compare the previous released CLI with the new private session emitter."""

import sys, subprocess, json, struct, hashlib
from pathlib import Path
from tempfile import TemporaryDirectory
from statistics import median
from time import perf_counter_ns

here = Path(__file__).resolve().parent
sys.path.insert(0, str(here.parent / "overlay"))
from trial import Session, initial, write, args, sites, clean


def report(rows):
    series = {}
    for mode in ("prior", "current"):
        group = [r for r in rows if r["mode"] == mode]
        series[mode] = [r["total"] for r in group]
        print(
            mode,
            "open, edit, total ms",
            *[
                round(median(x), 3)
                for x in (
                    [r["open"] for r in group],
                    [v for r in group for v in r["edit"]],
                    series[mode],
                )
            ],
            "journal file bytes per direction",
            group[0]["fileBytesEach"],
        )
    ratios = [a / b for a, b in zip(series["current"], series["prior"])]
    print(
        "paired reduction %",
        round((1 - median(ratios)) * 100, 2),
        "wins",
        sum(x < 1 for x in ratios),
    )


if sys.argv[1] == "--report":
    report([json.loads(x) for x in open(sys.argv[2])])
    sys.exit()
bins = list(map(lambda x: str(Path(x).resolve()), sys.argv[1:3]))
steps = next(
    r["steps"]
    for r in map(
        json.loads, (here.parent / "overlay/live.jsonl").read_text().splitlines()
    )
    if r["passed"]
)


def elapsed(t):
    return (perf_counter_ns() - t) / 1e6


with TemporaryDirectory() as tmp:
    root = Path(tmp)
    write(root, initial())
    (root / "input").write_bytes(
        b"TNP1" + b"".join(struct.pack("<I", len(b)) + b for b in initial().values())
    )
    (root / "empty").touch()
    first = subprocess.run(
        [bins[0], "input", "@emit", "empty"], cwd=root, check=True, capture_output=True
    )
    assert struct.unpack("<II", first.stderr[-8:]) == (0, 166)
    for i in range(12):
        traces = []
        for j in [0, 1] if i % 2 == 0 else [1, 0]:
            data = initial()
            sizes = [len(first.stderr)]
            times = []
            t = perf_counter_ns()
            with Session(bins[j], [*args, "--incremental"], root, {"PATH": ""}) as s:
                trace = [s.query(sites(data))]
                opened = elapsed(t)
                for step in steps:
                    f, a, b, v = step["edit"]
                    start = perf_counter_ns()
                    r = s.patch(
                        f, a, b, v, expected=s.snapshot, old=data[f][a:b].decode()
                    )
                    data[f] = data[f][:a] + v.encode() + data[f][b:]
                    trace.append((r["cSha256"], s.query(sites(data))))
                    times.append(elapsed(start))
                    sizes.append(r["functions"]["journalBytes"])
                    assert r["functions"]["checked"] == 1
                    if j:
                        assert r["skippedBodies"] == 165
            total = elapsed(t)
            assert data == clean
            assert (
                trace[-1][0]
                == hashlib.sha256(Path(sys.argv[3]).read_bytes()).hexdigest()
            )
            traces.append((trace, sizes))
            # Previous driver writes+reads each new journal, then writes+reads
            # that same journal as the input for the next edit.
            print(
                json.dumps(
                    dict(
                        round=i,
                        mode=["prior", "current"][j],
                        open=opened,
                        edit=times,
                        total=total,
                        journals=sizes,
                        fileBytesEach=0 if j else sum(sizes) + sum(sizes[:-1]),
                    )
                ),
                flush=True,
            )
        assert traces[0] == traces[1]
