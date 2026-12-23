import hashlib, json, subprocess, sys
from pathlib import Path
from tempfile import TemporaryDirectory

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "session"))
from client import Session

cli = str(Path(sys.argv[1]).resolve())
with TemporaryDirectory() as tmp:
    root = Path(tmp)
    base = root / "base"
    cold = root / "cold"
    cache = root / "cache"
    for d in (base, cold, cache):
        d.mkdir(mode=0o700)
    env = {
        "PATH": "",
        "TENON_CACHE": str(cache),
        "TENON_FACTS": "packed",
        "TENON_INCREMENTAL": "1",
    }
    data = {
        "leaf": "module leaf pub fn f(x: U64)->U64{return 1} fn spare()->U64{return 8}",
        "mid": "module mid import leaf pub fn wrap()->U64{return leaf.f(3)}",
        "app": "module app import mid pub fn start()->U64{return mid.wrap()}",
        "other": "module other pub fn f(x: U64)->U64{return x}",
    }
    args = [*data, "--entry", "app.start"]
    for f, src in data.items():
        (base / f).write_text(src)
    with Session(cli, [*args, "--incremental"], base, env) as s:

        def edit(file, old, new, checked):
            text = data[file]
            a = text.index(old)
            changed = {**data, file: text[:a] + new + text[a + len(old) :]}
            for f, src in changed.items():
                (cold / f).write_text(src)
            ref = subprocess.run(
                [cli, "emit", *args, "-o", "out"],
                cwd=cold,
                env={"PATH": ""},
                capture_output=True,
            )
            pin = s.snapshot
            assert (ref.returncode == 0) == (checked is not None), (
                old,
                new,
                ref.stderr,
            )
            try:
                r = s.patch(file, a, a + len(old), new, expected=pin)
            except ValueError as e:
                assert checked is None and str(e) == "H25" and s.snapshot == pin
                return
            assert checked is not None
            assert (
                r["cSha256"] == hashlib.sha256((cold / "out").read_bytes()).hexdigest()
            )
            units = r["functions"]
            assert (units["reused"], units["checked"]) == (5 - checked, checked), (
                new,
                units,
            )
            at = changed["mid"].index("wrap")
            q = json.loads(
                subprocess.check_output(
                    [cli, "query", *args, "--at", "mid", str(at)],
                    cwd=cold,
                    env={"PATH": ""},
                )
            )
            assert s.snapshot == q["snapshot"] and s.query([("mid", at)]) == [
                q["symbol"]
            ]
            data.update(changed)

        edit("leaf", "1", "123", 1)
        edit("leaf", "x: U64", "x: Bool", None)
        edit("leaf", "123", "18446744073709551616", None)
        edit("leaf", "pub fn", "fn", None)
        edit("leaf", "123", "f(1)", None)
        edit("leaf", "123", "124", 1)
        edit("leaf", "x: U64", "value: U64", 2)
        edit("leaf", "", "// moved\n", 0)
        edit("mid", "leaf.f(3)", "leaf.f(4)", 1)
        edit(
            "mid",
            "import leaf pub fn wrap()->U64{return leaf.f",
            "import other pub fn wrap()->U64{return other.f",
            1,
        )
        edit("leaf", "value: U64", "v: U64", 1)
        edit("other", "return x", "return true", None)
        edit("other", "x: U64", "x: U64 ", 2)
        edit(
            "app",
            "return mid.wrap()",
            "var b=zeros(1) return mid.wrap() + byte(b, 0)",
            1,
        )
        assert not list(cache.iterdir())
    (base / "leaf").write_text(
        "module leaf pub fn first(b: read Bytes)->U64{return byte(b, 0)}"
    )
    (base / "app").write_text(
        'module app import leaf pub fn start()->U64{val b="A" return leaf.first(b)}'
    )
    for flag in ([], ["--incremental"]):
        with Session(
            cli, ["app", "leaf", "--entry", "app.start", *flag], base, env
        ) as s:
            p = (base / "leaf").read_text().index("read")
            for mode in ("edit", "take"):
                try:
                    s.patch("leaf", p, p + 4, mode, expected=s.snapshot)
                except ValueError as e:
                    assert str(e) == "H25"
                else:
                    raise AssertionError("stale read caller")
            r = s.patch("leaf", 0, 0, "// ok\n", expected=s.snapshot)
            assert ("functions" in r) == bool(flag)
            if flag:
                assert r["functions"]["reused"] == 2
    assert not list(cache.iterdir())
print(
    "functions: cold C, snapshots, direct and transitive invalidation, visibility, cycles, overflow, access changes, rollback, default off passed"
)
