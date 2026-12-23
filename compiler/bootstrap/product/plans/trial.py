"""Capture live Agent interaction. No reference edits or scoring code."""
import sys,json,time,tempfile,hashlib,subprocess
from pathlib import Path
from cases import source,cases
here=Path(__file__).resolve().parent
sys.path.insert(0,str(here.parent))
from session.approval import Review, encode
from session.preview import materialize,sha

cli = str(Path(sys.argv[1]).resolve())
prefix = "\n".join([Path("../SPEC.md").read_text(),Path("../grammar.ebnf").read_text(),*source.values(),""])
path = here/"trials.jsonl"
stored = [json.loads(s) for s in path.read_text().splitlines()] if path.exists() else []
archive = {r["key"]:r for r in stored}
assert len(stored)==len(archive)
live = "--live" in sys.argv
files = tuple((k,v.encode()) for k,v in source.items())


def ask(mode,history,old):
    prompt = (prefix if mode=="full" else "") + """Propose a Tenon edit for review. Reply only with operations:
rename TARGET NAME | move TARGET MODULE | add-param TARGET NAME INTEGER | extract TARGET HELPER | swap TARGET I J
Preserve qualified original targets. Combine using ; with no surrounding spaces. Single spaces within each operation.
For ambiguous alternatives reply only ?. Never approve. On revision, replace the entire plan on the original source using the latest user instruction.
""" + "\n".join(history)
    if old is None:
        assert live
        try:
            r=json.loads(subprocess.check_output(["bun",str(here.parent/"evidence76/ask.ts")],
                                                  input=prompt.encode(),timeout=34))
        except (subprocess.SubprocessError,json.JSONDecodeError):
            r=dict(result="transport",usage=None,answer=None)
    else:
        r=old
    if "hash" in r:
        assert r["hash"]==sha(prompt.encode())
    return r


def trial(mode,case,key,old,root):
    review=Review(cli,root,source,"app.start",trusted_sample=True)
    text,event,next_text=case
    history=["User: "+text]
    turns=[]
    start=time.monotonic()
    delivered=None
    status="stopped"
    for i in range(2):
        t=time.monotonic()
        reply=ask(mode,history,old["turns"][i]["reply"] if old else None)
        turn=dict(reply=reply)
        if not old:
            turn["callMs"]=round((time.monotonic()-t)*1000,3)
        turns.append(turn)
        if reply["result"]!="ok":
            status=reply["result"]
            break
        answer=reply["answer"].strip()
        history.append("Agent: "+answer)
        if answer=="?":
            if not i and event=="clarify":
                history.append("User: "+next_text)
                turn["event"]="clarified"
                continue
            status="unresolved"
            break
        if event=="clarify" and not i:
            status="premature"
            break
        t=time.monotonic()
        try:
            doc=review.propose(text if not i else text+"\n"+next_text,answer)
        except (ValueError,subprocess.SubprocessError) as e:
            status="invalid"
            turn["error"]=str(e) if isinstance(e,ValueError) else type(e).__name__
            break
        if not old:
            turn["previewMs"]=round(1000*(time.monotonic()-t),3)
        turn["bytes"]=len(encode(doc))
        turn["document"]=doc
        if not doc["sampleEqual"]:
            review.reject()
            status="changed"
            break
        if event=="reject":
            review.reject()
            turn["event"]=status="rejected"
            break
        if not i and event=="revise":
            review.reject()
            turn["event"]="revise"
            history.append("User: "+next_text)
            continue
        turn["event"]="approve"
        delivered=review.approve(doc["approvalId"],doc)
        status="delivered"
        break
    ms=round(1000*(time.monotonic()-start),3)
    assert all((root/name).read_bytes()==content for name,content in files)
    return dict(key=key,status=status,turns=turns,totalMs=ms,
                files={name:sha(data) for name,data in delivered} if delivered else None)


def stable(row):
    row=json.loads(json.dumps(row))
    del row["totalMs"]
    for t in row["turns"]:
        for k in ("callMs","previewMs"):
            t.pop(k,None)
        if "document" in t:
            d=t["document"]
            assert len(encode(d))==t["bytes"]
            assert d.pop("approvalId")==sha(encode(d))
            for field in ("compiler","snapshots","nonce"):
                del d[field]
    return row


with tempfile.TemporaryDirectory() as tmp:
    root=Path(tmp)
    materialize(root,files)
    for rep in range(3):
        for i,case in enumerate(cases):
            for mode in (["short","full"] if (rep+i)%2 else ["full","short"]):
                key=f"{i}/{rep}/{mode}"
                old=archive.get(key)
                if live and old:
                    continue
                result=trial(mode,case,key,old,root)
                if old:
                    assert stable(result)==stable(old),key
                else:
                    with path.open("a") as fp:
                        print(json.dumps(result,ensure_ascii=False),file=fp)
                    print(key,result["status"],flush=True)
if not live:
    assert len(stored)==36
