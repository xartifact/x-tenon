"""All permutations must resolve against the initial, not intermediate, source."""
import hashlib
import subprocess
import sys
from itertools import permutations
from pathlib import Path
from tempfile import TemporaryDirectory

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "session"))
from client import Session

cli = str(Path(sys.argv[1]).resolve())
args = ["app", "lib", "--entry", "app.start"]
app = "module app import lib pub fn start()->U64{return lib.calc(9, 4) + lib.plus(3)}"
lib = "module lib pub fn calc(a: U64, b: U64)->U64{return a - b} pub fn plus(n: U64)->U64{return n + 1}"
new_app = app.replace("plus", "increment").replace("calc(9, 4)", "plus(4, 9)")
new_lib = lib.replace("plus", "increment").replace("calc(a: U64, b: U64)", "plus(b: U64, a: U64)")
rename = ("app", app.index("calc"), "rename", "plus")
vacate = ("lib", lib.index("plus"), "rename", "increment")
swap = ("lib", lib.index("calc"), "swap", 1, 2)
env = {"PATH": ""}


def write(root, a, b):
    (root / "app").write_text(a)
    (root / "lib").write_text(b)


def reject(s, actions, code):
    snap = s.snapshot
    symbols = s.query([("app", app.index("calc"))])
    try:
        s.compose(actions, expected=snap)
    except ValueError as e:
        assert str(e) == code, e
    else:
        raise AssertionError(actions)
    assert s.snapshot == snap and symbols == s.query([("app", app.index("calc"))])


with TemporaryDirectory() as tmp, TemporaryDirectory() as ref:
    root = Path(tmp)
    expected = Path(ref)
    write(root, app, lib)
    write(expected, new_app, new_lib)
    sites = [("app", new_app.index("plus")), ("lib", new_lib.index("increment"))]
    with Session(cli, args, expected, env) as cold:
        final = cold.snapshot, cold.query(sites)
    subprocess.run([cli, "emit", *args, "-o", "out"], cwd=ref, env=env, check=True)
    digest = hashlib.sha256((expected / "out").read_bytes()).hexdigest()
    for folder in (root, expected):
        subprocess.run([cli, "build", *args, "-o", "program"], cwd=folder, check=True)
        assert subprocess.run([folder / "program"]).returncode == 9
    for flags in ([], ["--incremental"]):
        with Session(cli, args + flags, root, env) as s:
            original = s.snapshot
            s.track("before", rename[:2])
            reject(s, [rename], "H28")
            reject(s, [swap, (*rename[:2], "swap", 1, 2)], "H28")
            reject(s, [rename, (*vacate[:3], "calc")], "H28")
            reject(s, [vacate, (*rename[:3], "increment")], "H28")
            reject(s, [swap, (*vacate[:3], "read")], "H25")
            reject(s, [swap, ("lib", 0, "rename", "invalid")], "H24")
            assert s.tracked
            for actions in permutations([rename, swap, vacate]):
                result = s.compose(actions, expected=original)
                assert not s.tracked
                assert (s.snapshot, s.query(sites)) == final
                if flags:
                    assert result["cSha256"] == digest
                s.compose([(*sites[1], "rename", "plus"), (*sites[0], "rename", "calc"),
                           (*sites[0], "swap", 1, 2)], expected=s.snapshot)
                assert s.snapshot == original
            s.compose([rename, vacate], expected=original)
            try:
                s.send(f"compose {original} 1:53 rename abc")
            except RuntimeError as e:
                assert "H22" in str(e)
            else:
                raise AssertionError("stale")
        assert (root / "app").read_text() == app and (root / "lib").read_text() == lib
print("compose: 6 orders x 2 modes, inverse, exit 9, cold queries, guards, conflicts and rollback passed")
