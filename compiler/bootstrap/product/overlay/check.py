import json
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "session"))
from client import Session

cli = str(Path(sys.argv[1]).resolve())
args = ["lib", "app", "--entry", "app.start"]
lib = "module lib pub fn add(x: U64)->U64{return x + 1}\n"
app = "module app import lib pub fn start()->U64{return lib.add(2)}\n"
sites = [("lib", 18), ("app", 53)]


def reject(s, line, code):
    try:
        s.send(line)
    except ValueError as e:
        assert str(e) == code
    else:
        raise AssertionError(line)


with TemporaryDirectory() as tmp:
    root = Path(tmp)
    (root / "lib").write_text(lib)
    (root / "app").write_text(app)
    with Session(cli, args, root) as s:
        original = s.snapshot
        before = s.query(sites)
        i = lib.index("1")
        for bad, code in [
            ("1 0 999 00", "H24"),
            ("1 0 0 f", "H24"),
            ("2 0 0 xy", "H24"),
            (f"1 {i} {i + 1} 66616c7365", "H25"),
        ]:
            reject(s, f"patch {original} {bad}", code)
            assert s.query(sites) == before
        s.patch("lib", i, i + 1, "123", expected=original)
        assert s.snapshot != original
        changed = s.query(sites)
        assert "123" in changed[0]["declaration"]["excerpt"]
        reject(s, f"patch {s.snapshot} 1 0 6 ", "H25")
        assert s.query(sites) == changed
        s.patch("lib", i, i + 3, "1", expected=s.snapshot)
        assert s.snapshot == original and s.query(sites) == before
        assert (root / "lib").read_text() == lib
        try:
            s.send("patch " + "0" * 64 + " 1 0 0 20")
        except RuntimeError:
            assert s.proc.returncode == 22
        else:
            raise AssertionError("stale edit")
print(
    "overlay: rejected edits, rollback, round trip, stale pin and untouched disk passed"
)

with TemporaryDirectory() as tmp:
    root = Path(tmp)
    base = root / "base"
    cold = root / "cold"
    base.mkdir()
    cold.mkdir()
    sources = {"lib": lib + "pub fn sub(x: U64)->U64{return x - 1}\n", "app": app}
    for f, src in sources.items():
        (base / f).write_text(src)
    (base / "Tenon.pkg").write_text("app.start\nlib\napp\n")
    subprocess.run([cli, "lock"], cwd=base, check=True)
    with Session(cli, ["--locked"], base) as s:
        s.track("declaration", ("lib", sources["lib"].index("sub")))
        s.track("call", sites[1])

        def step(file, needle, replacement, mode):
            text = sources[file]
            start = text.index(needle)
            r = s.patch(
                file, start, start + len(needle), replacement, expected=s.snapshot
            )
            assert r["mode"] == mode and (
                r["reusedRows"] == 4 if mode == "rebase" else not r["reusedRows"]
            )
            sources[file] = text[:start] + replacement + text[start + len(needle) :]
            for f, src in sources.items():
                (cold / f).write_text(src)
            anchors = [
                ("lib", sources["lib"].index("sub")),
                ("app", sources["app"].index("lib.") + 4),
            ]
            if mode == "rebase":
                assert list(s.tracked.values()) == anchors
            else:
                assert not s.tracked
            points = anchors + [("lib", sources["lib"].index("add"))]
            cmd = [cli, "query", *args]
            for f, i in points:
                cmd += ["--at", f, str(i)]
            result = json.loads(subprocess.check_output(cmd, cwd=cold))
            assert s.snapshot == result["snapshot"]
            assert s.query(points) == result["symbols"]

        step("lib", "1", "12345", "rebase")
        step("lib", "12345", "3", "rebase")
        step("app", "", "// track\n", "rebase")
        step("lib", "", "// note\n", "rebase")
        step("app", "add", "sub", "rebuild")
        step("lib", "x - 1", "add(x)", "rebuild")
        (base / "app").write_text(app + "\n")
        try:
            s.query(sites)
        except RuntimeError:
            assert s.proc.returncode == 22
        else:
            raise AssertionError("overlay masked external change")
print(
    "overlay: locked, six cold matches, declaration and call relocation, retarget, new edge and disk drift passed"
)
