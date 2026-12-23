from pathlib import Path
import sys, tempfile
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from session.grounding import Question, apply_verified, Clarify
from session.client import Session
from general.check import original, goal, build, write

cli = str(Path(sys.argv[1]).resolve())
args = [*original, "--entry", "app.start"]
def reject(f):
    try:
        f()
    except ValueError:
        return
    raise AssertionError("accepted")

with tempfile.TemporaryDirectory() as tmp, tempfile.TemporaryDirectory() as ref:
    write(Path(tmp), original)
    digest = build(cli, Path(ref), goal)
    with Session(cli,args,ref) as cold:
        expected = cold.snapshot
    for flags in ([],["--incremental"]):
        with Session(cli,args+flags,tmp) as s:
            before = s.snapshot
            def ask(text, answer):
                return s.ground(text,answer,expected=s.snapshot)
            stale = ask("lib.calc 改叫 compute。","rename lib.calc compute")
            question = ask("Rename lib.calc to compute or sum.", "? name compute sum")
            assert question == Question("name",("compute","sum"))
            reject(lambda:apply_verified(stale))
            reject(lambda:ask("lib.calc 改叫 compute。","rename lib.calc sum"))
            reject(lambda:apply_verified(ask("lib.calc 改叫 fee。","rename lib.calc fee")))
            assert s.snapshot == before
            req = ask("Append the U64 parameter mode with argument 7 at every call, rename lib.calc to compute, and extract its original body to a private helper plusThree.",
                      "add-param lib.calc mode 7;rename lib.calc compute;extract lib.calc plusThree")
            apply_verified(req)
            reject(lambda:s.ground("lib.calc 改叫 compute。","rename lib.calc compute",expected=before))
            apply_verified(ask("Can you move the function lib.fee into dest?", "move lib.fee dest"))
            out = apply_verified(ask("对调 lib.diff 第 1 和第 2 个参数。","swap lib.diff 1 2"))
            assert s.snapshot == expected
            if flags:
                assert out["cSha256"] == digest
    assert all((Path(tmp)/f).read_text()==t for f,t in original.items())
print("grounding: clarification, collision rollback, revision, 5 operations, cold snapshot/C and native exit 20")
