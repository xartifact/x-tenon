"""Continuous compiler repair. Model calls and deterministic performance replay are separate."""

import json, re, sys, subprocess
from itertools import permutations
from pathlib import Path
from tempfile import TemporaryDirectory
from time import perf_counter_ns

here = Path(__file__).resolve().parent
sys.path.insert(0, str(here.parent / "session"))
from client import Session

names = (
    "lexer header names tree expr exports blocks bindings links scalars emit".split()
)
files = [n + ".tenon" for n in names]
clean = {
    f: (Path("bootstrap") / ("" if i == 0 else names[i]) / (names[i] + ".ten")).read_bytes()
    for i, f in enumerate(files)
}
tasks = [
    (
        "lexer.tenon",
        "width",
        b"b < 128",
        b"b < 9",
        "Restore the first threshold for ASCII vs multibyte UTF-8.",
    ),
    (
        "scalars.tenon",
        "frameAt",
        b"return 64 + eight",
        b"return 999 + eight",
        "Repair the address formula. Frame zero follows eight 8-byte header fields. Each subsequent frame occupies 16 bytes.",
    ),
    (
        "emit.tenon",
        "atom",
        b"if 57 < byte(src, at)",
        b"if 8 < byte(src, at)",
        "Restore the decimal digit upper bound in the error 13 guard (ASCII).",
    ),
]
args = [*files, "--entry", "emit.start"]
cli = str(Path(sys.argv[1]).resolve())
live = "--live" in sys.argv
measure = "--measure" in sys.argv
recover = "--recover" in sys.argv


def initial():
    data = clean.copy()
    for f, name, good, bad, goal in tasks:
        start = data[f].index(b"fn " + name.encode() + b"(")
        i = data[f].index(good, start)
        data[f] = data[f][:i] + bad + data[f][i + len(good) :]
    return data


def sites(data):
    return [
        (f, data[f].index(b"fn " + name.encode() + b"(") + 3) for f, name, *_ in tasks
    ]


def write(root, data):
    for f, src in data.items():
        (root / f).write_bytes(src)


def cold(root, data, env):
    cmd = [cli, "query", *args]
    for f, n in sites(data):
        cmd += ["--at", f, str(n)]
    out = json.loads(subprocess.check_output(cmd, cwd=root, env=env))
    return out["snapshot"], out["symbols"]


def fix(step, data, symbols, previous, trial_id, feedback=""):
    f, name, good, bad, goal = tasks[step]
    at = symbols[step]["declaration"]["byte"] - 3
    src = data[f]
    end = src.index(b"\n}", at) + 2
    body = src[at:end].decode()
    prompt = (
        "Tenon compiler maintenance, step "
        + str(step + 1)
        + "/3. Prior applied edits: "
        + json.dumps(previous)
        + "\n"
        + goal
        + " Change one decimal token. Reply ONLY JSON [old,new] as two integers.\n"
        + body
        + "\nResolved function (byte locations): "
        + json.dumps(symbols[step], separators=(",", ":"))
    )
    if feedback:
        prompt += feedback
        trial_id += "/retry"
    cmd = ["bun", str(here / "ask.ts"), trial_id]
    if live:
        cmd += ["--live"]
    r = json.loads(subprocess.check_output(cmd, input=prompt.encode(), timeout=110))
    try:
        parsed = json.loads(r["answer"])
        if recover and isinstance(parsed, dict) and set(parsed) == {"old", "new"}:
            parsed = [parsed["old"], parsed["new"]]
        old, new = parsed
        assert type(old) == type(new) == int and 0 <= new < 2**64
        hits = list(
            re.finditer(rb"(?<!\w)" + str(old).encode() + rb"(?!\w)", src[at:end])
        )
        assert len(hits) == 1
        h = hits[0]
        return [f, at + h.start(), at + h.end(), str(new)], r
    except (TypeError, ValueError, AssertionError):
        if recover and not feedback and r["answer"]:
            edit, retry = fix(
                step,
                data,
                symbols,
                previous,
                trial_id,
                "\nPrevious reply "
                + r["answer"]
                + " rejected. Choose an old decimal token present exactly once in this function. Return [old,new].",
            )
            r["retry"] = retry["usage"]
            r["ms"] += retry["ms"]
            return edit, r
        return None, r


def ms(t):
    return (perf_counter_ns() - t) / 1e6


def play(root, mode, round, replay=None):
    data = initial()
    write(root, data)
    cache = root / "cache"
    cache.mkdir(mode=0o700)
    env = {"TENON_CACHE": str(cache), "PATH": ""}
    log = []
    t = perf_counter_ns()
    s = Session(cli, args, root, env) if mode != "cold" else None
    try:
        if s:
            snap = s.snapshot
            symbols = s.query(sites(data))
        else:
            snap, symbols = cold(root, data, env)
        opened = ms(t)
        if not measure:
            assert (snap, symbols) == cold(root, data, env)
        for step in range(3):
            if replay is None:
                edit, r = fix(
                    step,
                    data,
                    symbols,
                    [x["edit"] for x in log],
                    f"{round}/{mode}/{step}",
                )
            else:
                edit = replay[step]
            record = {"edit": edit}
            if replay is None:
                record.update(usage=r["usage"], modelMs=r["ms"])
            if replay is None and "retry" in r:
                record["retry"] = r["retry"]
            log.append(record)
            if not edit:
                break
            f, a, b, text = edit
            t = perf_counter_ns()
            data[f] = data[f][:a] + text.encode() + data[f][b:]
            if s:
                try:
                    # Same output bytes, include preceding space to force the general path.
                    if mode == "rebuild":
                        assert data[f][a - 1 : a] == b" "
                        a -= 1
                        text = " " + text
                    status = s.patch(f, a, b, text, expected=snap)
                    assert status["mode"] == (
                        "rebuild" if mode == "rebuild" else "rebase"
                    )
                except ValueError as err:
                    record["error"] = str(err)
                    break
                snap = s.snapshot
                symbols = s.query(sites(data))
                record["reuse"] = status["reusedRows"]
            else:
                (root / f).write_bytes(data[f])
                snap, symbols = cold(root, data, env)
            record["ms"] = ms(t)
            record["snapshot"] = snap
            if not measure:
                with TemporaryDirectory() as tmp:
                    write(Path(tmp), data)
                    assert (snap, symbols) == cold(Path(tmp), data, env)
        t = perf_counter_ns()
    finally:
        if s:
            s.close()
    closed = ms(t)
    assert not list(cache.iterdir())
    assert all(
        (root / f).read_bytes() == src for f, src in (initial() if s else data).items()
    )
    passed = data == clean and len(log) == 3 and "snapshot" in log[-1]
    if passed and not measure:
        with TemporaryDirectory() as tmp:
            write(Path(tmp), data)
            subprocess.run(
                [cli, "emit", *args, "-o", "result.c"], cwd=tmp, check=True, env=env
            )
            assert (Path(tmp) / "result.c").read_bytes() == Path(
                sys.argv[2]
            ).read_bytes()
    return dict(
        mode=mode,
        round=round,
        passed=passed,
        open=opened,
        steps=log,
        total=opened + closed + sum(x.get("ms", 0) for x in log),
        cacheBytes=0,
        sourceRewrites=0
        if s
        else sum(len(data[x["edit"][0]]) for x in log if x["edit"]),
    )


if __name__ == "__main__":
    replay = None
    if measure:
        records = [
            json.loads(line) for line in (here / "live.jsonl").read_text().splitlines()
        ]
        replay = [x["edit"] for x in next(r for r in records if r["passed"])["steps"]]
    orders = list(permutations(["cold", "overlay", "rebuild"]))
    for i in range(12 if measure else 3):
        results = []
        order = (
            orders[i % 6]
            if measure
            else (["cold", "overlay"] if i % 2 == 0 else ["overlay", "cold"])
        )
        for mode in order:
            with TemporaryDirectory() as tmp:
                result = play(Path(tmp), mode, i, replay)
            print(json.dumps(result), flush=True)
            results.append(result)
        if measure:
            assert all(x["passed"] for x in results)
            assert len({tuple(y["snapshot"] for y in x["steps"]) for x in results}) == 1
