"""Independent reference edits and cold execution. Never used by collect.py."""
import hashlib, json, sys, subprocess, tempfile, time
from pathlib import Path
from collections import Counter
from inputs import requests, source

here = Path(__file__).resolve().parent
sys.path.insert(0,str(here.parent))
from session.client import Session
from session.grounding import Question, recognize, proposal, Clarify, apply_verified

cli = str(Path(sys.argv[1]).resolve())
args = [*source, "--entry", "app.start"]
labels = [
    "rename shop.price netCost",
    "move shop.price fees;rename shop.price chargeNet",
    "add-param shop.price district 28",
    "extract shop.price addSix",
    "rename shop.price ticketCost",
    "move shop.price fees",
    "? name gross subtotal",
    "?",
]


def oracle(i):
    src = dict(source)
    if i in (0,4):
        name = "netCost" if i==0 else "ticketCost"
        return {k:v.replace("price(",name+"(") for k,v in src.items()}
    if i in (1,5):
        name = "chargeNet" if i==1 else "price"
        src["main"] = src["main"].replace("shop.price(",f"fees.{name}(")
        src["store"] = "module shop  fn idle()->U64{return 1}"
        src["rates"] += "\npub fn "+name+"(n: U64)->U64{return n + 6}\n"
    if i==2:
        src["main"] = src["main"].replace("(4)","(4, 28)").replace("(9)","(9, 28)")
        src["store"] = src["store"].replace("n: U64)","n: U64, district: U64)")
    if i==3:
        src["store"] = src["store"].replace("return n + 6","return addSix(n) }\nfn addSix(n: U64)->U64{return n + 6")
    return src


def write(root, data):
    for f,t in data.items():
        (Path(root)/f).write_text(t)


def cold(i):
    with tempfile.TemporaryDirectory() as tmp:
        write(tmp,oracle(i))
        with Session(cli,args,tmp) as s:
            snapshot = s.snapshot
        subprocess.run([cli,"build",*args,"-o","app"],cwd=tmp,check=True)
        assert subprocess.run(["./app"],cwd=tmp).returncode==25
        subprocess.run([cli,"emit",*args,"-o","app.c"],cwd=tmp,check=True)
        return snapshot,hashlib.sha256((Path(tmp)/"app.c").read_bytes()).hexdigest()


def execute(text, mode, row, goal):
    with tempfile.TemporaryDirectory() as tmp:
        write(tmp,source)
        start = time.perf_counter_ns()
        answer = result = digest = None
        if mode in ("host","route"):
            try:
                answer = proposal(recognize(text))
            except Clarify:
                if mode=="host":
                    answer = "?"
        used = answer is None
        if used:
            reply = row["reply"]
            if reply["result"]=="ok":
                answer = reply["answer"].strip()
            else:
                result = reply["result"]
        with Session(cli,args+["--incremental"],tmp,{"PATH":""}) as s:
            before = s.snapshot
            if result is None:
                try:
                    plan = s.ground(text,answer,expected=before)
                    if isinstance(plan,Question):
                        result = "clarify-"+plan.field
                    else:
                        digest = apply_verified(plan)["cSha256"]
                        result = "commit"
                except ValueError as exc:
                    result = "blocked "+str(exc)
            elapsed = (time.perf_counter_ns()-start)/1e6
            if result=="commit":
                assert (s.snapshot,digest)==goal,(text,s.snapshot,goal,digest)
            else:
                assert s.snapshot==before
        return dict(used=used,answer=answer,result=result,c=digest),round(elapsed,4)


data = [json.loads(x) for x in (here/"responses.jsonl").read_text().splitlines()]
rows = {x["key"]:x for x in data}
assert len(data)==len(rows)==48
revision = {k:hashlib.sha256(Path("../",f).read_bytes()).hexdigest() for k,f in
            [("draft","SPEC.md"),("grammar","grammar.ebnf"),("skill",".pi/skills/tenon/SKILL.md")]}
for item in data:
    r = item["reply"]
    if "revision" in r:
        assert r["revision"]==revision
    if r["result"]=="ok":
        assert (r["loaded"],r["model"],r["provider"],r["limits"])==(True,"Small","x-herald",[4096])
goals = list(map(cold,range(8)))
log = here/"execution.jsonl"
record = "--record" in sys.argv
archive = {} if record else {x["key"]:x for x in map(json.loads,log.read_text().splitlines())}
if record:
    assert not log.exists()
out = []
for mode in ("full","short","route","host"):
    metrics = Counter()
    usage = Counter()
    errors = Counter()
    for rep in range(3):
        for i,text in enumerate(requests):
            key = f"{i}/{rep}/{mode}"
            row = rows[f"{i}/{rep}/"+("full" if mode=="full" else "short")]
            result,ms = execute(text, mode, row, goals[i])
            if record:
                out.append(dict(**result,key=key,localMs=ms))
            else:
                assert all(archive[key][k]==v for k,v in result.items()),key
                ms = archive[key]["localMs"]
            metrics["localMs"] += ms
            if result["used"]:
                metrics["calls"]+=1
                metrics["modelMs"]+=row["wallMs"]
                if row["reply"]["usage"] is None:
                    metrics["unknownUsage"]+=1
                else:
                    usage.update(row["reply"]["usage"])
            exact = result["answer"]==labels[i]
            if i<6:
                metrics["exactProposals"]+=int(exact)
                metrics["commits"]+=int(result["result"]=="commit")
                if i>=4:
                    metrics["openExact"]+=int(exact)
                if result["result"]!="commit":
                    errors[result["result"]]+=1
            else:
                assert result["result"]!="commit"
                metrics["targetedQuestion" if i==6 else "negationStop"]+=int(exact)
    print(json.dumps(dict(mode=mode,metrics={k:round(v,2) for k,v in metrics.items()},tokens=sum(usage.values()),
                          usage=dict(usage),unsuccessful=dict(errors)),ensure_ascii=False))
if record:
    with log.open("x") as f:
        for x in out:
            print(json.dumps(x,ensure_ascii=False),file=f)
else:
    assert len(archive)==96
