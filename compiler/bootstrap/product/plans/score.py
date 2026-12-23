"""Score only archived proposals. Independently construct and execute the expected projects."""
from pathlib import Path
import json,hashlib,sys,tempfile,subprocess
from collections import Counter
from statistics import median
from cases import source
here=Path(__file__).resolve().parent
cli=str(Path(sys.argv[1]).resolve())
def sha(data):
    return hashlib.sha256(data).hexdigest()


def goal(i):
    project=dict(source)
    if i==1:
        project["main"]=source["main"].replace("shop.price(","fees.billItem(")
        project["store"]="module shop  fn idle()->U64{return 1}"
        project["rates"]+="\npub fn billItem(n: U64)->U64{return n + 6}\n"
    elif i==2:
        project["main"]=source["main"].replace("(4)","(4, 37)").replace("(9)","(9, 37)")
        project["store"]=source["store"].replace("n: U64)","n: U64, zone: U64)")
    else:
        name={0:"lineCost",3:"listFee",4:"finalQuote",5:"estimate",6:"initialQuote"}[i]
        project={f:s.replace("price(",name+"(") for f,s in source.items()}
    return project


def expected(i):
    p=goal(i)
    with tempfile.TemporaryDirectory() as d:
        for f,s in p.items():
            (Path(d)/f).write_text(s)
        args=[*p,"--entry","app.start"]
        subprocess.run([cli,"emit",*args,"-o","out.c"],cwd=d,check=True)
        subprocess.run([cli,"build",*args,"-o","run"],cwd=d,check=True)
        r=subprocess.run(["./run"],cwd=d,capture_output=True,timeout=5)
        assert (r.returncode,r.stdout,r.stderr)==(25,b"",b"")
        return {f:sha(s.encode()) for f,s in p.items()},sha((Path(d)/"out.c").read_bytes())


def matches(doc,i):
    files=dict(doc["files"])
    for edit in doc["changes"]:
        assert files[edit["file"]]==edit["before"]
        files[edit["file"]]=edit["after"]
    return (files,doc["coldC"][1])==goals[i] and doc["sampleEqual"] and doc["sample"][1]==[25,sha(b""),sha(b"")]


revision={k:sha(Path("../",f).read_bytes()) for k,f in
          [("draft","SPEC.md"),("grammar","grammar.ebnf"),("skill",".pi/skills/tenon/SKILL.md")]}
goals=[expected(i) for i in range(7)]
rows=list(map(json.loads,(here/"trials.jsonl").read_text().splitlines()))
store={r["key"]:r for r in rows}
assert len(rows)==len(store)==36
for mode in ["full","short"]:
    counts=Counter()
    failures=Counter()
    usage=Counter()
    success=[0]*6
    times=[]
    previews=[]
    for i in range(6):
        for rep in range(3):
            row=store[f"{i}/{rep}/{mode}"]
            steps=row["turns"]
            assert 1<=len(steps)<=2
            times.append(row["totalMs"])
            counts["calls"]+=len(steps)
            counts["followups"]+=len(steps)-1
            for t in steps:
                r=t["reply"]
                if "revision" in r:
                    assert r["revision"]==revision
                if r["result"]=="ok":
                    assert (r["model"],r["provider"],r["loaded"],r["limits"])==("Small","x-herald",True,[4096])
                if r["usage"] is None:
                    counts["missingUsage"]+=1
                else:
                    usage.update(r["usage"])
                counts["modelMs"]+=t["callMs"]
                counts["reviewBytes"]+=t.get("bytes",0)
                if "event" in t:
                    counts[t["event"]]+=1
                if "document" in t:
                    previews.append(t["previewMs"])
            status=row["status"]
            if status=="delivered":
                assert steps[-1]["event"]=="approve" and i!=5
                ok=row["files"]==goals[i][0] and matches(steps[-1]["document"],i)
                if not ok:
                    failures["wrongDelivery"]+=1
                elif i==4 and not matches(steps[0]["document"],6):
                    counts["firstPreviewOffTarget"]+=1
            else:
                assert row["files"] is None
                ok=i==5 and status=="rejected" and matches(steps[-1]["document"],5)
                if not ok:
                    failures[status]+=1
            success[i]+=int(ok)
    print(json.dumps(dict(mode=mode,correct=success,delivered=sum(success[:5]),failures=dict(failures),
                          totals={k:round(v,2) for k,v in counts.items()},tokens=sum(usage.values()),usage=dict(usage),
                          wallMs=round(sum(times),2),medianMs=round(median(times),2),
                          previews=len(previews),previewMs=round(sum(previews),2),
                          perCorrectDelivery=dict(tokens=round(sum(usage.values())/sum(success[:5])),ms=round(sum(times)/sum(success[:5]))) if sum(success[:5]) else None)))
