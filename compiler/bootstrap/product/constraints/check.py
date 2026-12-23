"""Host-level binding checks on a real compiler session."""
import sys, tempfile
from pathlib import Path

here = Path(__file__).resolve().parent
sys.path.insert(0, str(here.parent / "general"))
from check import original, goal, build, write, Session, site
from intent_binding import Clarify

cli = str(Path(sys.argv[1]).resolve())
text = ("给 lib.calc 追加 U64 参数 mode，调用时传入 7；从 lib.calc 提取辅助函数 plusThree；"
        "将 lib.calc 改名为 compute；交换 lib.diff 的第 1 和第 2 个参数；把 lib.fee 移到 dest。")


def blocked(f, *args, **kwargs):
    try:
        f(*args, **kwargs)
    except Clarify:
        return
    raise AssertionError("unsafe request accepted")


with tempfile.TemporaryDirectory() as tmp, tempfile.TemporaryDirectory() as ref:
    root, cold = Path(tmp), Path(ref)
    args = [*original, "--entry", "app.start"]
    write(root, original)
    digest = build(cli, cold, goal)
    sites = [site(goal, n) for n in ("compute", "plusThree", "fee", "diff")]
    with Session(cli, args, cold) as oracle:
        target = oracle.snapshot, oracle.query(sites)
    for flags in ([], ["--incremental"]):
        with Session(cli, args + flags, root, {"PATH": ""}) as s:
            rev = s.snapshot
            for bad in ("Swap parameters 1 and 5 of lib.diff", "Rename absent to total",
                        "Extract helper h from lib.diff", "Move it to dest",
                        "Rename calc to result; do not update callers"):
                blocked(s.bind, bad, expected=rev)
            prior = s.bind(text, expected=rev)
            latest = s.bind(text.replace("mode", "policy"), expected=rev)
            blocked(prior.submit, "1")
            blocked(latest.submit, "?")
            blocked(latest.submit, "1")
            req = s.bind(text, expected=rev)
            ids = {(o.target, o.op): str(o.number) for o in req.options}
            answer = " ".join(ids[c.target, c.op] for c in reversed(req.evidence))
            for invalid in ("", answer + " 1", answer + " mode 9", answer + ";1 abc",
                            answer.split(" ", 1)[1], answer + " " + answer,
                            answer.replace(ids["lib.calc", "rename"], ids["lib.calc", "move"], 1)):
                blocked(req.submit, invalid)
                assert s.snapshot == rev
            stale = s.bind(text, expected=rev)
            s.choices(["fee"], expected=rev)
            blocked(stale.submit, answer)
            req = s.bind(text, expected=rev)
            response = req.submit(answer)
            assert (s.snapshot, s.query(sites)) == target
            if flags:
                assert digest == response["cSha256"]
            blocked(req.submit, answer)
            blocked(s.bind, text, expected=rev)
    assert all((root / f).read_text() == src for f, src in original.items())
    write(root, {**original, "dest": original["dest"] + " fn calc()->U64{return 1}"})
    with Session(cli, args, root) as s:
        blocked(s.bind, "Rename calc to newCalc", expected=s.snapshot)
        r = s.bind("Rename lib.calc to newCalc", expected=s.snapshot)
        assert {o.target for o in r.options} == {"lib.calc"}
print("bound: five operations, evidence, stale menu, ambiguity, override, refusal, exact snapshot and cold C passed")
