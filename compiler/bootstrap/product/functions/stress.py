"""Check that consecutive successful and failed patches never advance the wrong journal."""

import sys, hashlib, subprocess, json
from pathlib import Path
from tempfile import TemporaryDirectory

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "overlay"))
from trial import Session, args, cli, write, initial, sites, cold

with TemporaryDirectory() as tmp:
    root = Path(tmp)
    cache = root / "cache"
    cache.mkdir(mode=0o700)
    env = {"PATH": "", "TENON_CACHE": str(cache)}
    data = initial()
    f = "lexer.tenon"
    pos = data[f].index(b"b < 9", data[f].index(b"fn width(")) + 4
    expected = {}
    for number in ("128", "9"):
        variant = initial()
        variant[f] = data[f][:pos] + number.encode() + data[f][pos + 1 :]
        write(root, variant)
        subprocess.run([cli, "emit", *args, "-o", "out"], cwd=root, env={"PATH":""}, check=True)
        expected[number] = (
            cold(root, variant, {"PATH":""}),
            hashlib.sha256((root / "out").read_bytes()).hexdigest(),
        )
    assert not list(cache.iterdir())
    rss = {}
    with Session(cli, [*args, "--incremental"], root, env) as s:

        def sample(i):
            rss[i] = int(
                subprocess.check_output(["ps", "-o", "rss=", "-p", str(s.proc.pid)])
            )

        sample(0)
        old = "9"
        failed = 0
        sizes = []
        for i in range(1, 101):
            number = "9" if old == "128" else "128"
            if i % 10 == 0:
                pin = s.snapshot
                try:
                    s.patch(f, pos, pos + len(old), "false", old=old, expected=pin)
                except ValueError as err:
                    assert str(err) == "H25" and s.snapshot == pin
                    failed += 1
                else:
                    raise AssertionError("invalid candidate accepted")
            r = s.patch(f, pos, pos + len(old), number, old=old, expected=s.snapshot)
            data[f] = data[f][:pos] + number.encode() + data[f][pos + len(old) :]
            old = number
            assert ((s.snapshot, s.query(sites(data))), r["cSha256"]) == expected[
                number
            ]
            assert r["functions"]["checked"] == 1 and r["functions"]["reused"] == 165
            sizes.append(r["functions"]["journalBytes"])
            if i in (1, 2, 10, 25, 50, 75, 100):
                sample(i)
        assert not list(cache.iterdir())
    print(
        json.dumps(
            dict(
                matches=len(sizes),
                rollback=failed,
                rssKiB=rss,
                journalBytes=[min(sizes), max(sizes)],
            )
        )
    )
