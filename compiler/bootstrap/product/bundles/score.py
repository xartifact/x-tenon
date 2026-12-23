"""Separate exact file, C and native behavior oracle for completed runs."""
import json,sys,hashlib,subprocess,tempfile
from collections import Counter
from pathlib import Path
from cases import jobs

here=Path(__file__).resolve().parent
cli=str(Path(sys.argv[1]).resolve())
def sha(b):
    return hashlib.sha256(b).hexdigest()


def reference(i):
    src=dict(jobs[i][0])
    name=["billItem","settleLine","taxBasis","listedTotal","quotedNet"][i]
    if i==4:
        src["main"]=src["main"].replace("shop.price(","shop.quotedNet(")
        src["store"]=src["store"].replace("fn price(","fn quotedNet(")
    else:
        src["main"]=src["main"].replace("shop.price(",f"fees.{name}(")
        src["store"]="module shop  fn idle()->U64{return 1}"
        src["rates"]+=f"\npub fn {name}(n: U64)->U64{{return n + 6}}\n"
    with tempfile.TemporaryDirectory() as tmp:
        args=[*src,"--entry","app.start"]
        for f,t in src.items():
            (Path(tmp)/f).write_text(t)
        subprocess.run([cli,"emit",*args,"-o","out.c"],cwd=tmp,check=True)
        subprocess.run([cli,"build",*args,"-o","app"],cwd=tmp,check=True)
        p=subprocess.run(["./app"],cwd=tmp,timeout=5,capture_output=True)
        assert (p.returncode,p.stdout,p.stderr)==(25 if i<3 else 20,b"",b"")
        return {f:sha(t.encode()) for f,t in src.items()},sha((Path(tmp)/"out.c").read_bytes()),[p.returncode,sha(b""),sha(b"")]


def load(name,count):
    rows=list(map(json.loads,(here/name).read_text().splitlines()))
    data={r["key"]:r for r in rows}
    assert len(data)==len(rows)==count
    return data


rev={k:sha(Path("../",f).read_bytes()) for k,f in
     [("draft","SPEC.md"),("grammar","grammar.ebnf"),("skill",".pi/skills/tenon/SKILL.md")]}
goals=list(map(reference,range(5)))
replies=load("replies.jsonl",36)
decisions=load("decisions.jsonl",54)
for mode in ("steps","goal","host"):
    passed=[0]*6
    totals=Counter()
    usage=Counter()
    fails=Counter()
    for i in range(6):
        for rep in range(3):
            key=f"{i}/{rep}/{mode}"
            d=decisions[key]
            if mode!="host":
                m=replies[key]
                r=m["reply"]
                totals["calls"]+=1
                totals["modelMs"]+=m["modelMs"]
                if r["result"]=="ok":
                    assert r["revision"]==rev
                    assert (r["provider"],r["model"],r["limits"],r["loaded"])==("x-herald","Small",[4096],True)
                if r["usage"] is None:
                    totals["missingUsage"]+=1
                else:
                    usage.update(r["usage"])
            totals["localMs"]+=d["localMs"]
            totals["reviewBytes"]+=d.get("bytes",0)
            if d["status"]=="delivered":
                ok=i!=5 and (d["files"],d["generated"],d["sample"])==goals[i]
                if not ok:
                    fails["wrongDelivery"]+=1
            else:
                ok=i==5 and d["status"]=="clarify"
                if not ok:
                    fails[d["status"]]+=1
            passed[i]+=int(ok)
    total=totals["localMs"]+totals["modelMs"]
    n=sum(passed[:5])
    print(json.dumps(dict(mode=mode,correct=passed,migrations=sum(passed[:4]),delivered=n,failures=dict(fails),
        tokens=sum(usage.values()),usage=dict(usage),cost={k:round(v,2) for k,v in totals.items()},
        combinedMs=round(total,2),perSuccess=[round(sum(usage.values())/n),round(total/n)] if n else None)))

# Post-hoc descriptive comparison on pairs that both completed correctly.
def correct(key):
    d=decisions[key]
    return d["status"]=="delivered" and (d["files"],d["generated"],d["sample"])==goals[int(key[0])]


pairs=[f"{i}/{rep}/" for i in range(5) for rep in range(3)
       if all(correct(f"{i}/{rep}/{mode}") for mode in ("steps","goal"))]
for mode in ("steps","goal","host"):
    keys=[k+mode for k in pairs]
    calls=[replies[k] for k in keys if k in replies]
    print(json.dumps(dict(matched=mode,n=len(keys),tokens=sum(sum((c["reply"]["usage"] or {}).values()) for c in calls),
        modelMs=round(sum(c["modelMs"] for c in calls),2),
        localMs=round(sum(decisions[k]["localMs"] for k in keys),2),
        reviewBytes=sum(decisions[k]["bytes"] for k in keys))))
