"""Measure exclusive helper time in disposable copies of the fixed-point emitter."""

import json, re, struct, subprocess, sys, time
from tempfile import TemporaryDirectory
from pathlib import Path
from statistics import median

groups = {
    "link": "links_prepare links_checkBody",
    "scalar": "scalars_standalone",
    "type": "scalars_binary scalars_declared scalars_signature scalars_numberFits",
    "range": "scalars_bounds scalars_inherit scalars_constant scalars_derive scalars_overlaps",
    "ownership": "scalars_permission scalars_mode scalars_available scalars_conflict scalars_loopIssue scalars_event scalars_borrowedBefore scalars_closePath scalars_mergeThen scalars_backEdge scalars_transfer scalars_argument scalars_duringWrite",
    "lower": "emit_lower",
}
header = r"""
#include <time.h>
static unsigned long long totals[6], calls[6];
static long current=-1;
static unsigned long long last;
static void tick(int next) {
    struct timespec t;
    clock_gettime(CLOCK_MONOTONIC,&t);
    unsigned long long now=(unsigned long long)t.tv_sec*1000000000+t.tv_nsec;
    if(current>=0) totals[current]+=now-last;
    last=now;
    current=next;
}
static void leave(int *parent){tick(*parent);}
__attribute__((destructor)) static void report(void) {
    for(int i=0;i<6;i++) fprintf(stderr,"%llu %llu\n",totals[i],calls[i]);
}
"""


def instrument(src, fine):
    src = src.replace("#include <stdio.h>", "#include <stdio.h>\n" + header, 1)
    for i, (key, names) in enumerate(groups.items()):
        if not fine and key in ("type", "range", "ownership"):
            continue
        for name in names.split():
            guard = f"int parent __attribute__((cleanup(leave)))=current; tick({i}); calls[{i}]++;"
            src, n = re.subn(
                r"(^static U ft\d+_" + name + r"\([^\n]*\)\{)$",
                r"\1" + guard,
                src,
                flags=re.M,
            )
            assert n == 1, name
    return src


def summary(rows):
    for mode in ("plain", "coarse", "fine"):
        series = [r for r in rows if r["mode"] == mode]
        assert len(series) == 12
        print(mode, "wall ms", round(median(r["wall"] for r in series), 3))
        for k in groups:
            if series[0].get(k, [0, 0])[1]:
                print(
                    k,
                    round(median(r[k][0] for r in series) / 1e6, 4),
                    "ms",
                    series[0][k][1],
                    "calls",
                )


if sys.argv[1] == "--report":
    summary([json.loads(s) for s in open(sys.argv[2])])
    sys.exit()
src = Path(sys.argv[1]).read_text()
names = (
    "lexer header names tree expr exports blocks bindings links scalars emit".split()
)
data = [
    (Path("bootstrap") / ("" if n == "lexer" else n) / (n + ".ten")).read_bytes()
    for n in names
]
with TemporaryDirectory() as tmp:
    p = Path(tmp)
    (p / "input").write_bytes(
        b"TNP1" + b"".join(struct.pack("<I", len(x)) + x for x in data)
    )
    modes = ["plain", "coarse", "fine"]
    for mode in modes:
        (p / "compiler.c").write_text(
            src if mode == "plain" else instrument(src, mode == "fine")
        )
        subprocess.run(
            ["/usr/bin/clang", "-O1", "-std=c11", "compiler.c", "-o", mode],
            cwd=p,
            check=True,
        )
    for i in range(-1, 12):
        order = modes[i % 3 :] + modes[: i % 3]
        for mode in order if i % 2 else reversed(order):
            t = time.perf_counter_ns()
            r = subprocess.run(
                ["./" + mode, "input", "emit"], cwd=p, capture_output=True, check=True
            )
            row = dict(mode=mode, round=i, wall=(time.perf_counter_ns() - t) / 1e6)
            assert r.stdout == src.encode()
            if mode != "plain":
                row.update(
                    zip(
                        groups,
                        [list(map(int, s.split())) for s in r.stderr.splitlines()],
                        strict=True,
                    )
                )
            if i >= 0:
                print(json.dumps(row))
