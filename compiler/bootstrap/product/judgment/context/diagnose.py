"""Post-hoc partition equivalence only. Never change the user's threshold."""
from pathlib import Path
import json,sys,re
here=Path(__file__).resolve().parent
sys.path.insert(0,str(here.parent))
from collect import domains,parse,questions,split
data=list(map(json.loads,(here/"replies.jsonl").read_text().splitlines()))
cases=json.loads((here/"input.json").read_text())
allowed=json.loads((here/"rubric.json").read_text())
for r in data:
    i=int(r["key"].split("/")[0])
    rows=[c["values"] for c in domains[cases[i][0]]["accepted"]]
    reply=r["reply"]
    if parse(reply,rows) is not None or reply["answer"]=="?":
        continue
    m=re.fullmatch(r"(\d+) (\d+)",reply["answer"] or "")
    if not m:
        print(r["key"],reply["result"])
        continue
    col,t=map(int,m.groups())
    assert col in allowed[i]
    mask=split(rows,(col-1,t))
    same=[b for j,b in questions(rows) if j==col-1 and split(rows,(j,b))==mask]
    print(r["key"],"column",col,"threshold",t,"yes",sum(mask),"no",len(mask)-sum(mask),"same partition at",same)
