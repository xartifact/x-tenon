"""Independent scoring of the first pass and scripted follow-ups."""
import hashlib,json,sys,tempfile,subprocess
from pathlib import Path
from collections import Counter

here=Path(__file__).resolve().parent
cli=str(Path(sys.argv[1]).resolve())
def sha(b):
    return hashlib.sha256(b).hexdigest()

def read(name):
    return list(map(json.loads,(here/(name+".jsonl")).read_text().splitlines()))

def table(name):
    data=read(name)
    out={r["key"]:r for r in data}
    assert len(out)==len(data)
    return out

def reference(new):
    expected={"app":f"module app import core import extra pub fn start()->U64{{return core.{new}(3) + core.{new}(8)}}",
              "lib":f"module core pub fn {new}(n: U64)->U64{{return n + 4}} fn spare()->U64{{return 0}}",
              "other":"module extra pub fn unrelated(x: U64)->U64{return x + 2}"}
    with tempfile.TemporaryDirectory() as tmp:
        root=Path(tmp)
        for f,t in expected.items():
            (root/f).write_text(t)
        args=[*expected,"--entry","app.start"]
        subprocess.run([cli,"emit",*args,"-o","out"],cwd=root,check=True)
        subprocess.run([cli,"build",*args,"-o","run"],cwd=root,check=True)
        proc=subprocess.run(["./run"],cwd=root,timeout=5,capture_output=True)
        assert (proc.returncode,proc.stdout,proc.stderr)==(19,b"",b"")
        return {k:sha(t.encode()) for k,t in expected.items()},sha((root/"out").read_bytes()),[19,sha(b""),sha(b"")]


revision={k:sha(Path("../",f).read_bytes()) for k,f in
          [("draft","SPEC.md"),("grammar","grammar.ebnf"),("skill",".pi/skills/tenon/SKILL.md")]}
goals=list(map(reference,json.loads((here/"reference.json").read_text())))
first,answers,follow,replies=map(table,["first","answers","follow","replies"])
assert len(goals)==len(read("requests"))==8
assert len(first)==96 and len(replies)==48 and answers.keys()==follow.keys()
assert all(first[k]["status"]=="pending" and first[k]["field"]==a["field"] for k,a in answers.items())

def passed(row,i):
    return row["status"]=="delivered" and (row["files"],row["generated"],row["sample"])==goals[i]

for mode in ("full","field","host","single"):
    counts=Counter()
    usage=Counter()
    ok=[0]*len(goals)
    final=[0]*len(goals)
    for i in range(len(goals)):
        for rep in range(3):
            key=f"{i}/{rep}/{mode}"
            row=first[key]
            if key in replies and replies[key]["reply"]:
                r=replies[key]["reply"]
                counts["calls"]+=1
                counts["modelMs"]+=replies[key]["ms"]
                if r["result"]=="ok":
                    assert r["revision"]==revision
                    assert (r["provider"],r["model"],r["loaded"],r["limits"])==("x-herald","Small",True,[4096])
                if r["usage"] is None:
                    counts["unknownUsage"]+=1
                else:
                    usage.update(r["usage"])
            counts["localMs"]+=row["localMs"]
            counts["reviewBytes"]+=row.get("reviewBytes",0)
            ok[i]+=int(passed(row,i))
            if not passed(row,i):
                counts["wrongDelivery" if row["status"]=="delivered" else row["status"]]+=1
            if key in follow:
                counts["userFields"]+=1
                row=follow[key]
                counts["followRerunMs"]+=row["localMs"]
            final[i]+=int(passed(row,i))
    total=counts["localMs"]+counts["modelMs"]
    print(json.dumps(dict(mode=mode,first=ok,correct=sum(ok),after=sum(final),tokens=sum(usage.values()),
          usage=dict(usage),metrics={k:round(v,2) for k,v in counts.items()},combinedMs=round(total,2),
          perCorrect=[round(sum(usage.values())/sum(ok),1),round(total/sum(ok),2)] if sum(ok) else None)))
