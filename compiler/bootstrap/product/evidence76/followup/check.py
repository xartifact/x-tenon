"""Run separately from the live prompt worker."""
import hashlib, json, sys, tempfile
from pathlib import Path
from trial import requests, db
here = Path(__file__).resolve().parent
sys.path.insert(0,str(here.parents[1]))
sys.path.insert(0,str(here.parent))
from session.client import Session
from session.clarification import question, Clarify
from session.grounding import apply_verified
from inputs import source
from direct import local_question
cli = str(Path(sys.argv[1]).resolve())
revision = {k:hashlib.sha256(Path("../",f).read_bytes()).hexdigest() for k,f in
            [("draft","SPEC.md"),("grammar","grammar.ebnf"),("skill",".pi/skills/tenon/SKILL.md")]}
goals = [("rename","baseFee","netAmount"),("rename","amountDue","itemCost"),
         ("move","warehouse","accounts"),("move","billing","finance")]


def rejected(fn):
    try:
        fn()
    except Clarify:
        return
    raise AssertionError("invalid question accepted")


with tempfile.TemporaryDirectory() as tmp:
    for f,t in source.items():
        (Path(tmp)/f).write_text(t)
    for flags in ([],["--incremental"]):
        with Session(cli,[*source,"--entry","app.start",*flags],tmp) as s:
            rev = s.snapshot
            prior = s.bind("Rename shop.price to baseFee",expected=rev)
            def ask(text,reply):
                return question(s,text,reply,expected=rev)
            msg = "? shop.price baseFee netAmount"
            for bad in ("? shop.price netAmount baseFee","? shop.price baseFee net","? shop.tax baseFee netAmount",
                        "rename shop.price baseFee","? name baseFee netAmount",msg+" extra"):
                rejected(lambda:ask(requests[0],bad))
            rejected(lambda:apply_verified(prior))
            for text,reply in [(requests[0].replace("shop","missing"),msg.replace("shop","missing")),
                               (requests[4],"? shop.price base net"),(requests[5],"? shop.price warehouse accounts"),
                               ("Rename shop.price to net or net.","? shop.price net net")]:
                rejected(lambda:ask(text,reply))
            good = [0]*6
            total = ms = missing = 0
            for key,r in db.items():
                i = int(key.split("/")[0])
                reply = r["reply"]
                if reply["usage"] is None:
                    missing+=1
                else:
                    total+=sum(reply["usage"].values())
                ms+=reply.get("ms",0)
                if reply["result"]!="ok":
                    continue
                assert reply["revision"]==revision
                assert (reply["provider"],reply["model"],reply["limits"],reply["loaded"])==("x-herald","Small",[4096],True)
                answer = reply["answer"].strip()
                try:
                    q = ask(requests[i],answer)
                except Clarify:
                    good[i]+=int(i>=4 and answer=="?")
                else:
                    assert i<4 and (q.operation,*q.alternatives)==goals[i]
                    assert not hasattr(q,"submit") and q.target=="shop.price"
                    assert [requests[i].encode()[a:b].decode() for a,b in q.spans]==[q.target,*q.alternatives]
                    good[i]+=1
                assert s.snapshot==rev
            assert s.snapshot==rev
            local = []
            for i,text in enumerate(requests):
                try:
                    q = local_question(s,text,rev)
                except Clarify:
                    local.append(i>=4)
                else:
                    local.append(i<4 and (q.operation,*q.alternatives)==goals[i])
                assert s.snapshot==rev
            print("host only, six distinct inputs:", local)
            # A new, explicit user message is required. The question itself has no commit path.
            apply_verified(s.bind("Rename shop.price to baseFee",expected=rev))
            rejected(lambda:ask(requests[0],msg))
            assert s.snapshot!=rev
            print(dict(incremental=bool(flags),correct=good,tokens=total,piMs=ms,unknownUsage=missing))
    assert all((Path(tmp)/f).read_text()==t for f,t in source.items())
