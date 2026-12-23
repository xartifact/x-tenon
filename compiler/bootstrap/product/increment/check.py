from pathlib import Path
import hashlib, sys, subprocess, tempfile

here = Path(__file__).resolve().parent
sys.path.insert(0, str(here.parent / "overlay"))
from trial import cli, Session, initial, write, sites, args, clean, cold, tasks

with tempfile.TemporaryDirectory() as tmp:
    root = Path(tmp)
    base = root / "base"
    ref = root / "ref"
    for p in (base, ref):
        p.mkdir()
    data = initial()
    write(base, data)
    env = {"PATH": ""}

    def verify(s, file, a, b, text, expected):
        replacement = text.encode()
        previous = data[file]
        r = s.patch(file, a, b, text, expected=s.snapshot)
        data[file] = previous[:a] + replacement + previous[b:]
        write(ref, data)
        assert r["skippedBodies"] == expected, (file, r)
        assert (s.snapshot, s.query(sites(data))) == cold(ref, data, env)
        subprocess.run([cli, "emit", *args, "-o", "out"], cwd=ref, env=env, check=True)
        assert r["cSha256"] == hashlib.sha256((ref / "out").read_bytes()).hexdigest()

    with Session(cli, [*args, "--incremental"], base, env) as s:
        for file, name, good, bad, _ in tasks:
            start = data[file].index(
                bad, data[file].index(b"fn " + name.encode() + b"(")
            )
            i = next(i for i, c in enumerate(bad) if 48 <= c <= 57)
            j = next(
                (j for j in range(i, len(bad)) if not 48 <= bad[j] <= 57), len(bad)
            )
            verify(
                s,
                file,
                start + i,
                start + j,
                good[i : len(good) - (len(bad) - j)].decode(),
                165,
            )
        assert data == clean
        f = "lexer.tenon"
        verify(s, f, 0, 0, "// moved\n", 166)
        a = data[f].index(b"    if b < 128")
        verify(s, f, a, a, "// body\n", 165)
        a = data[f].index(b"128")
        try:
            s.patch(f, a, a + 3, "18446744073709551616", expected=s.snapshot)
        except ValueError as e:
            assert str(e) == "H25"
        else:
            raise AssertionError("overflow")
        verify(s, f, a, a + 3, "0128", 165)
        verify(s, f, a - 1, a + 4, " 128", 165)
        verify(s, f, 0, 9, "", 0)
        a = data[f].index(b"// body")
        verify(s, f, a, a + 8, "", 165)
        assert data == clean
        a = data[f].index(b"return start + width(b)")
        old = "return start + width(b)"
        new = "if b == 0 { return start } // }\n return start + width(width(b))"
        verify(s, f, a, a + len(old), new, 165)
        verify(s, f, a, a + len(new), old, 165)
        a = data[f].index(b"fn width")
        verify(s, f, a, a, "pub ", 0)
        verify(s, f, a, a + 4, "", 0)
        assert data == clean
    print(
        "increment: 13 cold-equivalent edits, growth, shrink, relocated calls, comments, rollback and fallback passed"
    )
