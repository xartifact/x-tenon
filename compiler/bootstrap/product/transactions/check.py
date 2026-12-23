"""Cold equivalence and rollback for in-memory transactions."""
import hashlib, subprocess, sys, tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "session"))
from client import Session

cli = str(Path(sys.argv[1]).resolve())
lib = "module lib pub fn add(n: U64)->U64{return n + 1}"
app = "module app import lib pub fn start()->U64{return lib.add(lib.add(5))} // lib.add"
args = ["caller", "library", "--entry", "app.start"]
env = {"PATH": ""}


def write(root, a, b):
    (root / "caller").write_text(a)
    (root / "library").write_text(b)


def compare(s, result, a, b, name="add"):
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp)
        write(root, a, b)
        sites = [("caller", a.index(name)), ("library", b.index(name))]
        with Session(cli, args, root, env) as cold:
            assert cold.snapshot == s.snapshot
            assert cold.query(sites) == s.query(sites)
        if "functions" in result:
            subprocess.run([cli, "emit", *args, "-o", "out"], cwd=root, env=env, check=True)
            assert result["cSha256"] == hashlib.sha256((root / "out").read_bytes()).hexdigest()


def reject(s, edits, code):
    before = s.snapshot
    try:
        s.transaction(edits, expected=before)
    except ValueError as e:
        assert str(e) == code, e
    else:
        raise AssertionError(code)
    assert s.snapshot == before


for flags in ([], ["--incremental"]):
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp)
        write(root, app, lib)
        with Session(cli, args + flags, root, env) as s:
            first = s.snapshot
            s.track("target", ("caller", 53))
            edits = [("caller", app.index("5")+2, "", ", 2"),
                     ("library", lib.index(")"), "", ", m: U64"),
                     ("caller", app.index("5"), "5", "5, 1")]
            reject(s, edits[:2], "H25")
            assert s.tracked
            result = s.transaction(edits, expected=first)
            assert not s.tracked
            a = app.replace("5))", "5, 1), 2)")
            b = lib.replace(")", ", m: U64)")
            compare(s, result, a, b)
            one = ("caller", 53, "add", "foo")
            reject(s, [one, ("library", 18, "bad", "foo")], "H27")
            reject(s, [one, ("caller", 54, "d", "z")], "H28")
            reject(s, [one, ("caller", 53, "", "a")], "H28")
            reject(s, [one, ("library", 18, "add", "foo")], "H25")
            compare(s, result, a, b)
            try:
                s.send(f"txn {first} 1 0 - 20")
            except RuntimeError as e:
                assert "H22" in str(e)
            else:
                raise AssertionError("stale transaction")
        assert (root / "caller").read_text() == app and (root / "library").read_text() == lib
print("transactions: joint arity migration, guards, overlaps, rollback and stale revision passed")

for flags in ([], ["--incremental"]):
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp)
        a = app.replace("lib.add(5)", "5, 7")
        b = lib.replace("n: U64", "n: U64, m: U64").replace("+ 1", "- m")
        write(root, a, b)
        with Session(cli, args + flags, root, env) as s:
            original = s.snapshot
            for bad in ("start", "read", "7", "add(", "module", "byte"):
                try:
                    s.rename("caller", 53, bad, expected=original)
                except ValueError as e:
                    assert str(e) == "H25", e
                else:
                    raise AssertionError(bad)
            result = s.rename("caller", 53, "difference", expected=original)
            a = a.replace("add", "difference", 1)
            b = b.replace("add", "difference")
            compare(s, result, a, b, "difference")
            result = s.swap("library", 18, 1, 2, expected=s.snapshot)
            a = a.replace("5, 7", "7, 5")
            b = b.replace("n: U64, m: U64", "m: U64, n: U64")
            compare(s, result, a, b, "difference")
print("intents: call-site rename, declaration swap, protected names and chained overlays passed")

# A replacement strictly inside a function can still close it, add another
# declaration and reuse its original closing brace. Never restore old slots.
with tempfile.TemporaryDirectory() as tmp:
    root = Path(tmp)
    write(root, app, lib)
    with Session(cli, args + ["--incremental"], root, env) as s:
        pos = lib.index("n + 1")
        old = "n + 1"
        injected = "n } fn extra()->U64{ return 2"
        r = s.patch("library", pos, pos + len(old), injected, expected=s.snapshot)
        assert r["skippedBodies"] == 0
        compare(s, r, app, lib.replace(old, injected))
        r = s.patch("library", pos, pos + len(injected), old, expected=s.snapshot)
        assert r["skippedBodies"] == 0
        compare(s, r, app, lib)
        for invalid in ('"foo', 'n //', 'n + false', 'add(n)'):
            before = s.snapshot
            try:
                s.patch("library", pos, pos + len(old), invalid, expected=before)
            except ValueError as e:
                assert str(e) == "H25", e
            else:
                raise AssertionError(invalid)
            assert s.snapshot == before
            compare(s, r, app, lib)
        # Rebuild qualified call rows in lexical order, then consume them
        # directly in the intent checker.
        at = app.index("5")
        r = s.patch("caller", at, at + 1, "lib.add(3)", expected=s.snapshot)
        assert r["skippedBodies"] == 1
        a = app.replace("5", "lib.add(3)")
        compare(s, r, a, lib)
        r = s.rename("caller", 61, "bump", expected=s.snapshot)
        compare(s, r, a.replace("add", "bump", 3), lib.replace("add", "bump"), "bump")
print("boundaries: scope escape, malformed input, type, cycle, nested qualified calls and intent passed")
