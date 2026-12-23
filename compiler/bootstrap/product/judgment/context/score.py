import sys,json,hashlib
from pathlib import Path
from collections import Counter
here=Path(__file__).resolve().parent
sys.path.insert(0,str(here.parent))
from collect import domains,parse,questions,balanced,split
rev={k:hashlib.sha256(Path("../",f).read_bytes()).hexdigest() for k,f in
     [("draft","SPEC.md"),("grammar","grammar.ebnf"),("skill",".pi/skills/tenon/SKILL.md")]}
cases=json.loads((here/"input.json").read_text())
rubric=json.loads((here/"rubric.json").read_text())
data=list(map(json.loads,(here/"replies.jsonl").read_text().splitlines()))
db={r["key"]:r for r in data}
assert len(db)==len(data)==24
for item in data:
    r=item["reply"]
    if r["result"]=="ok":
        assert r["revision"]==rev
        assert (r["model"],r["provider"],r["loaded"],r["limits"])==("Small","x-herald",True,[4096])
print(json.dumps(dict(calls=len(data),tokens=sum(sum((x["reply"]["usage"] or {}).values()) for x in data),
                      missing=sum(x["reply"]["usage"] is None for x in data),ms=round(sum(x["ms"] for x in data),2))))
for mode in ("unrestricted","agent","structured"):
    counts=Counter()
    scores=[]
    for i,(k,_) in enumerate(cases):
        rows=[c["values"] for c in domains[k]["accepted"]]
        allowed=[q for q in questions(rows) if q[0]+1 in rubric[i]]
        def weight(q):
            yes=sum(split(rows,q))
            return max(yes,len(rows)-yes)
        best=min(allowed,key=weight,default=None)
        ok=0
        for rep in range(3):
            r=db[f"{i}/{rep}"]["reply"]
            if mode=="agent":
                if r["result"]!="ok":
                    counts["invalid"]+=1
                    continue
                q=parse(r,rows)
                if q is None and r["answer"].strip()!="?":
                    counts["invalid"]+=1
                    continue
            else:
                q=best if mode=="structured" else balanced(rows)
            if q is None:
                if best is None:
                    counts["correctStop"]+=1
                    ok+=1
                else:
                    counts["unnecessaryStop"]+=1
            elif q not in allowed:
                counts["inaccessible"]+=1
            else:
                counts["useful"]+=1
                counts["best"]+=int(weight(q)==weight(best))
                ok+=1
        scores.append(ok)
    print(json.dumps(dict(policy=mode,success=sum(scores),byCase=scores,metrics=dict(counts))))
