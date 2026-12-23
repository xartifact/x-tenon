"""Replay all hidden targets through the actual approval gate and score question policies."""
from pathlib import Path
from collections import Counter
from functools import lru_cache
from statistics import mean
import hashlib,json,sys,tempfile
from cases import make,CASES
from domain import report
from collect import domains,here,path,parse,partitions
from session.decisions import Decision,balanced,split,questions

cli=str(Path(sys.argv[1]).resolve())
data=list(map(json.loads,path.read_text().splitlines()))
db={r["key"]:r for r in data}
assert len(db)==len(data)
rev={k:hashlib.sha256(Path("../",f).read_bytes()).hexdigest() for k,f in
     [("draft","SPEC.md"),("grammar","grammar.ebnf"),("skill",".pi/skills/tenon/SKILL.md")]}
for item in data:
    r=item["reply"]
    if r["result"]=="ok":
        assert r["revision"]==rev
        assert (r["model"],r["provider"],r["loaded"],r["limits"])==("Small","x-herald",True,[4096])


@lru_cache(None)
def optimal(rows):
    # Sum of leaf depths: every remaining leaf incurs the current question.
    if len(rows)<=1:
        return 0,None
    def total(q):
        mask=split(rows,q)
        return len(rows)+sum(optimal(tuple(r for r,b in zip(rows,mask) if b==v))[0] for v in (True,False))
    return min((total(q),q) for q in questions(rows))


def tokens(item):
    return sum((item["reply"]["usage"] or {}).values())


nodes={}
def play(i,rep,d,policy,target):
    state=Decision(d,CASES[i][0])
    branch="r"
    log=[]
    calls=[]
    while len(state.rows())>1:
        rows=state.rows()
        q=balanced(rows)
        if policy=="fixed":
            q=questions(rows)[0]
        elif policy=="optimal":
            q=optimal(rows)[1]
        elif policy in ("agent","guarded") and len(partitions(rows))>1:
            key=f"{i}/{rep}/{branch}"
            item=db[key]
            calls.append(key)
            proposed=parse(item["reply"],rows)
            def worst(pair):
                yes=sum(split(rows,pair))
                return max(yes,len(rows)-yes)
            nodes[key]=dict(n=len(rows),best=worst(q),actual=worst(proposed) if proposed else None)
            if proposed is None and policy=="agent":
                state.reject()
                return log,calls,False
            q=proposed or q
        question=state.ask(*q)
        # The hidden target is not read until the question has been issued.
        answer=target.values[q[0]]<=q[1]
        remaining=state.answer(question["id"],answer)
        assert 0<remaining<len(rows)
        branch+=str(int(answer))
        log.append([question["text"],answer,remaining])
    doc=state.preview()
    assert doc["target"]==target.snapshot and doc["coldC"][1]==target.generated
    assert state.approve(doc["approvalId"],doc)==target.files
    return log,calls,True


policies=("fixed","balanced","optimal","agent","guarded")
runs={p:[] for p in policies}
examples=[]
for i,case in enumerate(CASES):
    with tempfile.TemporaryDirectory() as tmp:
        d=make(i,Path(tmp),cli)
        assert json.loads(json.dumps(report(i,d)))==domains[i]
        for policy in policies:
            for rep in range(3):
                for j,target in enumerate(d.candidates):
                    log,calls,ok=play(i,rep,d,policy,target)
                    runs[policy].append((i,len(log),calls,ok))
                    if policy=="guarded" and rep==0 and j==0:
                        examples.append(dict(request=case[0],questions=log,calls=calls))
assert nodes.keys()==db.keys()
print(json.dumps(dict(calls=len(data),tokens=sum(map(tokens,data)),missing=sum(x["reply"]["usage"] is None for x in data),
        modelMs=round(sum(x["ms"] for x in data),2),valid=sum(n["actual"] is not None for n in nodes.values()),
        bestSplit=sum(n["actual"]==n["best"] for n in nodes.values()),invalid=[k for k,n in nodes.items() if n["actual"] is None])))
for policy,rows in runs.items():
    lengths=[l for _,l,_,ok in rows if ok]
    calls=[k for _,_,c,_ in rows for k in c]
    byCase=[]
    for i in range(4):
        values=[l for j,l,_,ok in rows if i==j and ok]
        byCase.append([len(values),round(mean(values),3) if values else None])
    print(json.dumps(dict(policy=policy,attempts=len(rows),correct=len(lengths),turns=sum(lengths),
                          failedTurns=sum(l for _,l,_,ok in rows if not ok),
                          average=round(mean(lengths),3) if lengths else None,maximum=max(lengths,default=None),
                          cases=byCase,pathCalls=len(calls),pathTokens=sum(tokens(db[k]) for k in calls))))
for example in examples:
    print(json.dumps(example,ensure_ascii=False))
