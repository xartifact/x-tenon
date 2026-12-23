"""Cold oracle for five transformations across three files."""
import hashlib, subprocess, sys, tempfile
from pathlib import Path
from itertools import permutations

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "session"))
from client import Session

original = {
    "app": "module app import lib import dest pub fn start()->U64{return lib.calc(8) + lib.fee(3) + lib.diff(9, 4)}",
    "lib": "module lib pub fn calc(x: U64)->U64{return x + 3} pub fn fee(x: U64)->U64{return x + 1} pub fn diff(a: U64, b: U64)->U64{return a - b}",
    "dest": "module dest pub fn keep()->U64{return 0}",
}
goal = {
    "app": "module app import lib import dest pub fn start()->U64{return lib.compute(8, 7) + dest.fee(3) + lib.diff(4, 9)}",
    "lib": "module lib pub fn compute(x: U64, mode: U64)->U64{return plusThree(x) }\nfn plusThree(x: U64)->U64{return x + 3}  pub fn diff(b: U64, a: U64)->U64{return a - b}",
    "dest": "module dest pub fn keep()->U64{return 0}\npub fn fee(x: U64)->U64{return x + 1}\n",
}
def site(src, name):
    return next((f, text.index("fn " + name + "(") + 3) for f, text in src.items() if "fn " + name + "(" in text)


def write(root, src):
    for f, text in src.items():
        (root / f).write_text(text)


def build(cli, root, src):
    write(root, src)
    args = [*src, "--entry", "app.start"]
    subprocess.run([cli, "build", *args, "-o", "run"], cwd=root, check=True)
    assert subprocess.run([root / "run"]).returncode == 20
    subprocess.run([cli, "emit", *args, "-o", "out"], cwd=root, check=True)
    return hashlib.sha256((root / "out").read_bytes()).hexdigest()


def test(cli):
    calc, fee, diff = (site(original, n) for n in ("calc", "fee", "diff"))
    actions = [(*fee, "move", "dest"), (*calc, "add-param", "mode", 7),
               (*diff, "swap", 1, 2), (*calc, "extract", "plusThree"),
               ("app", original["app"].index("calc"), "rename", "compute")]
    with tempfile.TemporaryDirectory() as a, tempfile.TemporaryDirectory() as b:
        root, ref = Path(a), Path(b)
        build(cli, root, original)
        digest = build(cli, ref, goal)
        for i, files in enumerate(permutations(original)):
            args = [*files, "--entry", "app.start"]
            sites = [site(goal, name) for name in ("compute", "fee", "diff", "plusThree")]
            with Session(cli, args, ref) as cold:
                expected = cold.snapshot, cold.query(sites)
            for flags in ([], ["--incremental"]):
                with Session(cli, args + flags, root) as s:
                    before = s.snapshot
                    prior = s.query([calc, fee, diff])
                    for bad, code in [([*actions[1:], (*fee, "move", "missing")], "H25"),
                                      ([*actions, (*fee, "extract", "helper")], "H28"),
                                      ([*actions, actions[1]], "H28")]:
                        try:
                            s.compose(bad, expected=before)
                        except ValueError as e:
                            assert str(e) == code, e
                        else:
                            raise AssertionError("accepted invalid stage")
                        assert s.snapshot == before and s.query([calc, fee, diff]) == prior
                    order = actions[i:] + actions[:i]
                    r = s.compose(order if flags else order[::-1], expected=before)
                    assert (s.snapshot, s.query(sites)) == expected
                    if flags and i == 0:
                        assert r["cSha256"] == digest
        # A failed private stage must restore the last accepted overlay, even
        # when that overlay no longer shares byte positions with the disk.
        with Session(cli, [*original, "--entry", "app.start", "--incremental"], root) as s:
            s.compose([(*fee, "rename", "surcharge")], expected=s.snapshot)
            saved = s.snapshot
            observed = s.query([fee, calc])
            try:
                s.compose([(*calc, "extract", "plusThree"), (*fee, "move", "missing")], expected=saved)
            except ValueError as error:
                assert str(error) == "H25"
            else:
                raise AssertionError("accepted missing destination")
            assert saved == s.snapshot and observed == s.query([fee, calc])
            try:
                s.compose([(*fee, "rename", "fee"), *actions], expected=saved)
            except ValueError as error:
                assert str(error) == "H24"
            else:
                raise AssertionError("accepted a displaced declaration site")
            assert saved == s.snapshot and observed == s.query([fee, calc])
            current = {f: text.replace("fee", "surcharge") for f, text in original.items()}
            relocated = [(*site(current, "diff"), *a[2:]) if a[:2] == diff else a for a in actions]
            r = s.compose([(*fee, "rename", "fee"), *relocated], expected=saved)
            assert r["cSha256"] == digest
        assert all((root / f).read_text() == text for f, text in original.items())
    print("general: five intents, six file orders x two modes, late rollback, cold C and exit 20 passed")


if __name__ == "__main__":
    test(str(Path(sys.argv[1]).resolve()))
