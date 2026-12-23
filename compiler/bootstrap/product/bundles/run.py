"""Apply archived replies in disposable projects. No reference transformations."""
from pathlib import Path
import json,sys,tempfile,time,subprocess
from cases import jobs

here=Path(__file__).resolve().parent
sys.path.insert(0,str(here.parent))
from session.migration import MigrationReview,parse_goal,Clarify
from session.approval import Review,encode
from session.preview import sha,materialize

cli=str(Path(sys.argv[1]).resolve())
data=list(map(json.loads,(here/"replies.jsonl").read_text().splitlines()))
db={r["key"]:r for r in data}
assert len(data)==len(db)==36
path=here/"decisions.jsonl"
record="--record" in sys.argv
if record:
    assert not path.exists()
old={} if record else {r["key"]:r for r in map(json.loads,path.read_text().splitlines())}
assert record or len(old)==54


def apply(src,text,key,mode):
    with tempfile.TemporaryDirectory() as tmp:
        files=tuple((f,t.encode()) for f,t in src.items())
        materialize(Path(tmp),files)
        result=dict(key=key)
        start=time.monotonic()
        try:
            if mode=="host":
                try:
                    g=parse_goal(text)
                    answer=f"{g.original} {g.destination}"
                except Clarify:
                    answer="?"
            else:
                reply=db[key]["reply"]
                if reply["result"]!="ok":
                    result["status"]=reply["result"]
                    return result
                answer=reply["answer"].strip()
            result["answer"]=answer
            if answer=="?":
                result["status"]="clarify"
                return result
            cls=Review if mode=="steps" else MigrationReview
            review=cls(cli,tmp,src,"app.start",trusted_sample=True)
            doc=review.propose(text,answer)
            result["bytes"]=len(encode(doc))
            if not doc["sampleEqual"]:
                review.reject()
                result["status"]="behavior"
                return result
            delivered=review.approve(doc["approvalId"],doc)
            result.update(status="delivered",files={k:sha(v) for k,v in delivered},
                          generated=doc["coldC"][1],sample=doc["sample"][1],
                          operations=doc["operations"])
            if "candidate" in doc.get("intent",{}):
                c=doc["intent"]["candidate"]
                result["schedule"]=c["steps"]
                assert doc["snapshots"]==[c["snapshot"],c["result"]]
        except (ValueError,subprocess.SubprocessError) as e:
            result.update(status="blocked",reason=str(e) if isinstance(e,ValueError) else type(e).__name__)
        finally:
            result["localMs"]=round(1000*(time.monotonic()-start),3)
            assert all((Path(tmp)/f).read_bytes()==b for f,b in files)
        return result


records=[]
for rep in range(3):
    for i,(src,text) in enumerate(jobs):
        modes=["steps","goal","host"]
        shift=(i+rep)%3
        for mode in modes[shift:]+modes[:shift]:
            key=f"{i}/{rep}/{mode}"
            row=apply(src,text,key,mode)
            if record:
                records.append(row)
            else:
                assert dict(row,localMs=old[key]["localMs"])==old[key],key
if record:
    with path.open("x") as f:
        for r in records:
            print(json.dumps(r,ensure_ascii=False),file=f)
