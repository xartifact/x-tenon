import sys, tempfile
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "general"))
from check import Session, original, write

cli = str(Path(sys.argv[1]).resolve())
def reject(code, fn, *args, **kw):
    try:
        fn(*args, **kw)
    except ValueError as e:
        assert str(e) == code, e
    else:
        raise AssertionError(code)

with tempfile.TemporaryDirectory() as tmp:
    root = Path(tmp)
    src = dict(original)
    src["lib"] += " fn keep(x: U64)->U64{return x + 1} fn log(b: read Bytes)->U64{stdout(b) return 2}"
    write(root, src)
    with Session(cli, [*src, "--entry", "app.start"], root, {"PATH": ""}) as s:
        rev = s.snapshot
        def options(*names):
            return s.choices(names, expected=rev)
        for names in [("keep",), ("calc", "lib.calc"), ("missing",), ("lib.calc", "absent")]:
            reject("H24", options, *names)
        reject("H25", options, "app.start")
        assert [x["op"] for x in options("log")] == ["rename"]
        assert {x["op"] for x in options("lib.keep")} == {"rename", "extract"}
        first = options("lib.calc", "diff")
        assert first == options("lib.calc") + options("diff")
        assert len({x["id"] for x in first}) == 6
        assert {x["op"] for x in first if x["target"] == "diff"} == {"rename", "swap"}
        assert {x["op"] for x in first if x["target"] == "lib.calc"} == {"rename", "move", "add-param", "extract"}
        assert s.snapshot == rev
print("choices: qualified names, ambiguity, aliases, stable IDs, visibility, effects and entry passed")

from check import goal, site, build

with tempfile.TemporaryDirectory() as tmp, tempfile.TemporaryDirectory() as other:
    root, ref = Path(tmp), Path(other)
    write(root, original)
    digest = build(cli, ref, goal)
    args = [*original, "--entry", "app.start"]
    sites = [site(goal, name) for name in ("compute", "plusThree", "diff", "fee")]
    with Session(cli, args, ref) as cold:
        target = cold.snapshot, cold.query(sites)
    for flags in ([], ["--incremental"]):
        with Session(cli, args + flags, root, {"PATH": ""}) as s:
            rev = s.snapshot
            names = ["lib.fee", "calc", "diff"]
            reject("H24", s.pick, [[2, "ignored"]], expected=rev)
            menu = s.choices(names, expected=rev)
            ids = {(x["target"], x["op"]): x["id"] for x in menu}
            actions = [[ids["lib.fee", "move"], "dest"], [ids["calc", "add-param"], "mode", 7],
                       [ids["diff", "swap"], 1, 2], [ids["calc", "extract"], "plusThree"],
                       [ids["calc", "rename"], "compute"]]
            s.choices(["diff"], expected=rev)
            reject("H24", s.pick, actions, expected=rev)
            assert menu == s.choices(names, expected=rev)
            reject("H24", s.send, f"pick {rev} 010 name")
            reject("H24", s.pick, [[999999, "bad"]], expected=rev)
            reject("invalid argument", s.pick, [[actions[0][0], "dest;1 2 3"]], expected=rev)
            reject("H28", s.pick, [actions[0], actions[0]], expected=rev)
            reject("H25", s.pick, [*actions[1:], [actions[0][0], "missing"]], expected=rev)
            assert s.snapshot == rev
            result = s.pick(actions, expected=rev)
            assert (s.snapshot, s.query(sites)) == target
            if flags:
                assert result["cSha256"] == digest
            reject("H24", s.pick, actions, expected=s.snapshot)
            try:
                s.send(f"pick {rev} 2 other")
            except RuntimeError as error:
                assert "H22" in str(error)
            else:
                raise AssertionError("stale selection")
        assert all((root / f).read_text() == text for f, text in original.items())
print("pick: five operations, scoped IDs, stale, duplicate, late rollback and cold equivalence passed")
