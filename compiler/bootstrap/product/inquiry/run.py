"""Replay archived predictions. No references are available to this worker."""
from pathlib import Path
import json,sys,time,hashlib,tempfile,subprocess
from collect import jobs,project,materialize,Inquiry,Clarify,here
from session.approval import encode

cli=str(Path(sys.argv[1]).resolve())
data=[json.loads(x) for x in (here/"replies.jsonl").read_text().splitlines()]
db={r["key"]:r for r in data}
assert len(data)==len(db)==len(jobs())*6

def sha(b):
    return hashlib.sha256(b).hexdigest()


def execute(i,mode,key,user=None):
    job=jobs()[i]
    src=project(job["original"])
    files=tuple((f,t.encode()) for f,t in src.items())
    with tempfile.TemporaryDirectory() as tmp:
        materialize(Path(tmp),files)
        out=dict(key=key)
        start=time.monotonic()
        try:
            q=Inquiry(cli,tmp,src,"app.start",job["text"],trusted_sample=True)
            out.update(known=dict(q.facts.known),missing=list(q.facts.missing),options=list(q.options()))
            r=db[key]["reply"] if key in db else None
            if r and r["result"]!="ok":
                out["status"]=r["result"]
                return out
            if mode=="full":
                answer=r["answer"].strip()
                if answer=="?":
                    out["status"]="unresolved"
                    return out
                target,name=answer.split(" ")
                if target!=q.facts.value("target"):
                    raise Clarify("wrong original")
                if q.field()=="name":
                    q.suggest(name)
                elif q.facts.value("name")!=name:
                    raise Clarify("name differs from request")
            elif mode=="field":
                assert bool(q.prompt())==bool(r)
                if r:
                    q.suggest(r["answer"].strip())
            elif mode=="single" and q.prompt() and len(q.options())==1:
                # Post-hoc deterministic control using the same evidence gate.
                q.suggest(q.options()[0])
            if user is not None:
                assert q.field()==user["field"]
                q.answer(user["field"],user["value"])
            if q.field():
                out.update(status="pending",field=q.field())
                return out
            doc=q.preview()
            out["reviewBytes"]=len(encode(doc))
            if not doc["sampleEqual"]:
                q.reject()
                out["status"]="behavior"
                return out
            received=q.approve(doc["approvalId"],doc)
            out.update(status="delivered",files={f:sha(b) for f,b in received},generated=doc["coldC"][1],
                       sample=doc["sample"][1],answers=doc["facts"]["answers"])
        except (ValueError,subprocess.SubprocessError) as e:
            out.update(status="blocked",reason=str(e) if isinstance(e,ValueError) else type(e).__name__)
        finally:
            out["localMs"]=round(1000*(time.monotonic()-start),3)
            assert all((Path(tmp)/f).read_bytes()==b for f,b in files)
        return out


def main():
    follow="--follow" in sys.argv
    record="--record" in sys.argv
    dest=here/("follow.jsonl" if follow else "first.jsonl")
    if record:
        assert not dest.exists()
    rows=[]
    if follow:
        for a in map(json.loads,(here/"answers.jsonl").read_text().splitlines()):
            key=a["key"]
            i,_,mode=key.split("/")
            rows.append(execute(int(i),mode,key,a))
    else:
        modes=["full","field","host","single"]
        for rep in range(3):
            for i in range(len(jobs())):
                k=(rep+i)%4
                for mode in modes[k:]+modes[:k]:
                    rows.append(execute(i,mode,f"{i}/{rep}/{mode}"))
    if record:
        with dest.open("x") as f:
            for row in rows:
                print(json.dumps(row),file=f)
    else:
        archived=list(map(json.loads,dest.read_text().splitlines()))
        assert len(rows)==len(archived)
        for row,old in zip(rows,archived):
            assert dict(row,localMs=old["localMs"])==old,row["key"]
    print(dest.name,len(rows))


if __name__=="__main__":
    main()
