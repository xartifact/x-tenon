import hashlib,json,subprocess,sys,time
from pathlib import Path
here=Path(__file__).resolve().parent
sys.path.insert(0,str(here.parent))
from collect import domains,prompt

cases=json.loads((here/"input.json").read_text())
path=here/"replies.jsonl"
data=list(map(json.loads,path.read_text().splitlines())) if path.exists() else []
db={r["key"]:r for r in data}
assert len(data)==len(db)
for rep in range(3):
    for i,(index,limits) in enumerate(cases):
        key=f"{i}/{rep}"
        d=domains[index]
        user=prompt(d,[c["values"] for c in d["accepted"]])+"\nAdditional user constraint: "+limits+"""
Only ask about an observable the user explicitly has access to. Do not infer an inaccessible value from other columns. If no accessible question can split candidates, reply only ?."""
        if key not in db:
            assert "--live" in sys.argv
            t=time.monotonic()
            try:
                r=json.loads(subprocess.check_output(["bun",str(here.parents[1]/"evidence76/ask.ts")],
                                                      input=user.encode(),timeout=34))
            except (subprocess.SubprocessError,json.JSONDecodeError):
                r=dict(result="transport",usage=None,answer=None)
            row=dict(key=key,reply=r,ms=round(1000*(time.monotonic()-t),3))
            with path.open("a") as f:
                print(json.dumps(row,ensure_ascii=False),file=f)
            print(key,r["result"],flush=True)
        else:
            r=db[key]["reply"]
        if "hash" in r:
            assert hashlib.sha256(user.encode()).hexdigest()==r["hash"]
if "--live" not in sys.argv:
    assert len(db)==24
