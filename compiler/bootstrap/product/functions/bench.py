"""Paired fresh sessions. Compare only the opt-in function journal."""

import json, sys, subprocess, hashlib
from pathlib import Path
from tempfile import TemporaryDirectory
from statistics import median
from time import perf_counter_ns

here = Path(__file__).resolve().parent
sys.path.insert(0, str(here.parent / "overlay"))
from trial import cli, Session, initial, write, sites, args, clean


def report(records):
    records = [r for r in records if not r["rssKiB"]]
    for project in ("small", "compiler"):
        for mode in ("full", "units"):
            rows = [r for r in records if r["case"] == project and r["mode"] == mode]
            assert [r["round"] for r in rows] == list(range(12))
            print(
                project,
                mode,
                "open/median edit/total ms",
                *(
                    round(median(s), 3)
                    for s in (
                        [r["open"] for r in rows],
                        [x for r in rows for x in r["edits"]],
                        [r["total"] for r in rows],
                    )
                ),
            )
        pairs = [
            {r["mode"]: r for r in records if r["case"] == project and r["round"] == i}
            for i in range(12)
        ]
        ratios = [p["units"]["total"] / p["full"]["total"] for p in pairs]
        print(
            "paired reduction %",
            round(100 * (1 - median(ratios)), 2),
            "wins",
            sum(x < 1 for x in ratios),
        )


if sys.argv[1] == "--report":
    report([json.loads(line) for line in open(sys.argv[2])])
    sys.exit()


def elapsed(t):
    return (perf_counter_ns() - t) / 1e6


def rss(s):
    return int(subprocess.check_output(["ps", "-o", "rss=", "-p", str(s.proc.pid)]))


def case(name):
    if name == "compiler":
        runs = [
            json.loads(line)
            for line in (here.parent / "overlay/live.jsonl").read_text().splitlines()
        ]
        moves = [step["edit"] for step in next(r for r in runs if r["passed"])["steps"]]
        return initial(), args, moves, sites
    src = b"module app fn f()->U64{return 1} pub fn start()->U64{return f()}"
    i = src.index(b"1")
    return (
        {"app": src},
        ["app", "--entry", "app.start"],
        [("app", i, i + 1, x) for x in "234"],
        lambda data: [("app", src.index(b"f("))],
    )


def run(root, name, mode, index, probe=False):
    data, argv, moves, locate = case(name)
    write(root, data)
    cache = root / "cache"
    cache.mkdir(mode=0o700, exist_ok=True)
    env = {"PATH": "", "TENON_CACHE": str(cache)}
    trace = []
    samples = []
    units = []
    costs = []
    start = perf_counter_ns()
    with Session(
        cli, argv + (["--incremental"] if mode == "units" else []), root, env
    ) as s:
        trace.append((s.snapshot, s.query(locate(data))))
        opened = elapsed(start)
        if probe:
            samples.append(rss(s))
        for f, a, b, value in moves:
            t = perf_counter_ns()
            old = data[f][a:b]
            r = s.patch(f, a, b, value, expected=s.snapshot, old=old.decode())
            data[f] = data[f][:a] + value.encode() + data[f][b:]
            trace.append((s.snapshot, s.query(locate(data))))
            costs.append(elapsed(t))
            if probe:
                samples.append(rss(s))
            if mode == "units":
                units.append(r["functions"])
                assert units[-1]["checked"] == 1
            else:
                assert "functions" not in r
    total = elapsed(start)
    assert not list(cache.iterdir())
    if name == "compiler":
        assert data == clean
        if mode == "units":
            assert (
                r["cSha256"]
                == hashlib.sha256(Path(sys.argv[2]).read_bytes()).hexdigest()
            )
    print(
        json.dumps(
            dict(
                case=name,
                round=index,
                mode=mode,
                open=opened,
                edits=costs,
                total=total,
                units=units,
                rssKiB=samples,
                cacheBytes=0,
            )
        ),
        flush=True,
    )
    return trace


with TemporaryDirectory() as tmp:
    for case_name in ("small", "compiler"):
        for i in range(13):
            traces = [
                run(Path(tmp), case_name, m, i, i == 12)
                for m in (("full", "units") if i % 2 == 0 else ("units", "full"))
            ]
            assert traces[0] == traces[1]
