"""Run from compiler/ on macOS. Time I/O separately from tokenization and RSS polling."""

import json
from pathlib import Path
import re
import statistics as stats
import subprocess
import sys
from tempfile import TemporaryDirectory
from time import perf_counter_ns
from client import Session


def summary(rows):
    for mode in ("batch", "cli", "full", "brief"):
        group = [r for r in rows if r["mode"] == mode]
        assert len(group) == 8
        print(
            mode,
            {
                k: round(stats.median(r[k] for r in group), 3)
                for k in ("open", "request", "total", "tokens", "bytes", "disk")
            },
        )


if sys.argv[1] == "--report":
    summary([json.loads(line) for line in open(sys.argv[2])])
    sys.exit()

import tiktoken

enc = tiktoken.get_encoding("o200k_base")
cli = str(Path(sys.argv[1]).resolve())
names = (
    "lexer header names tree expr exports blocks bindings links scalars emit".split()
)
paths = [Path("bootstrap") / (n if n == "lexer" else n + "/" + n) for n in names]
inputs = [p.with_suffix(".ten").read_bytes() for p in paths]
files = [p.name + ".tenon" for p in paths]
args = [*files, "--entry", "emit.start"]
sites = [
    (files[i], m.start(1))
    for i, data in enumerate(inputs)
    for m in re.finditer(rb"\bfn ([a-zA-Z0-9_]+)\(", data)
]
# Sixteen different declarations spread over the compiler, two per turn.
pairs = [[sites[(2 * i + j) * len(sites) // 16] for j in range(2)] for i in range(8)]


def command(points):
    return [cli, "query", *args, *[x for f, b in points for x in ("--at", f, str(b))]]


def project(symbol):
    return json.loads(
        json.dumps(symbol),
        object_hook=lambda d: {
            k: v for k, v in d.items() if k not in ("line", "byteColumn", "excerpt")
        },
    )


def rss(s):
    return int(subprocess.check_output(["ps", "-o", "rss=", "-p", str(s.proc.pid)]))


def ms(t):
    return (perf_counter_ns() - t) / 1e6


def run(mode, index):
    replies, times, symbols = [], [], []
    opened = 0
    start = perf_counter_ns()
    if mode in ("cli", "batch"):
        for pts in pairs if mode == "cli" else [sum(pairs, [])]:
            t = perf_counter_ns()
            obj = json.loads(subprocess.check_output(command(pts), cwd=root, env=env))
            times.append(ms(t))
            assert obj["snapshot"] == base["snapshot"]
            replies.append(obj)
            symbols.extend(obj["symbols"])
    else:
        with Session(cli, args, root, env) as s:
            opened = ms(start)
            assert s.snapshot == base["snapshot"]
            replies.append(s.header)
            for pts in pairs:
                t = perf_counter_ns()
                answer = s.query(pts, mode == "brief")
                times.append(ms(t))
                replies.append(dict(error=None, symbols=answer))
                symbols.extend(answer)
        assert s.proc.returncode == 0
    total = ms(start)
    assert symbols == (project(base["symbols"]) if mode == "brief" else base["symbols"])
    wire = [json.dumps(o, separators=(",", ":"), ensure_ascii=False) for o in replies]
    assert sorted(p.name for p in root.iterdir()) == sorted(files + ["cache"])
    disk = sum(p.stat().st_blocks * 512 for p in cache.rglob("*") if p.is_file())
    assert not list(cache.iterdir())
    print(
        json.dumps(
            dict(
                round=index,
                mode=mode,
                open=opened,
                request=stats.median(times),
                total=total,
                requests=times,
                bytes=sum(len(w.encode()) for w in wire),
                tokens=sum(len(enc.encode_ordinary(w)) for w in wire),
                disk=disk,
            )
        ),
        flush=True,
    )


with TemporaryDirectory() as tmp:
    root = Path(tmp)
    cache = root / "cache"
    cache.mkdir(mode=0o700)
    env = {"PATH": "", "TENON_CACHE": str(cache)}
    for f, data in zip(files, inputs):
        (root / f).write_bytes(data)
    base = json.loads(
        subprocess.check_output(command(sum(pairs, [])), cwd=root, env=env)
    )
    modes = ["cli", "full", "brief", "batch"]
    for i in range(8):
        seq = modes[i % 4 :] + modes[: i % 4]
        for mode in seq if i < 4 else reversed(seq):
            run(mode, i)
    with Session(cli, args, root, env) as s:
        samples = {0: rss(s)}
        for i in range(1, 1001):
            n = (i - 1) % 8
            assert s.query(pairs[n]) == base["symbols"][2 * n : 2 * n + 2]
            if i in (1, 10, 100, 500, 1000):
                samples[i] = rss(s)
        assert not list(cache.iterdir())
    print(
        json.dumps(
            dict(
                rssKiB=samples,
                sites=pairs,
                snapshot=base["snapshot"],
                tokenizer=tiktoken.__version__,
            )
        ),
        file=sys.stderr,
    )
