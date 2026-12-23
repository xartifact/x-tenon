"""Construct complete adaptive trees without receiving a preferred leaf."""
import hashlib,json,re,subprocess,sys,time
from pathlib import Path
here=Path(__file__).resolve().parent
sys.path.insert(0,str(here.parent))
from session.decisions import questions,split,balanced
domains=list(map(json.loads,(here/"domains.jsonl").read_text().splitlines()))
path=here/"responses.jsonl"


def partitions(rows):
    return {min(s,tuple(not x for x in s)) for s in (split(rows,q) for q in questions(rows))}


def prompt(d,rows):
    labels="\n".join(f"{i+1}. {label}" for i,(_,label) in enumerate(d["probes"]))
    return f"""Select one useful yes/no question for a Tenon product owner.
Request: {d["request"]}
Observable outcomes (columns numbered from 1):
{labels}
Remaining possible behaviors (one row per candidate, equal probability):
{json.dumps(rows)}
Choose a column and an integer threshold to ask whether that outcome is <= threshold.
Both answers must be possible. Pick an observed value in the chosen column. Prefer the most evenly balanced split to minimize follow-up rounds.
Reply only with the column number and threshold separated by one space. No explanation or markup."""


def parse(reply,rows):
    if reply["result"]!="ok":
        return None
    m=re.fullmatch(r"([1-9][0-9]?) (0|[1-9][0-9]?)",reply["answer"].strip())
    if m:
        q=int(m[1])-1,int(m[2])
        if q in questions(rows):
            return q
    return None


def collect(live):
    data=list(map(json.loads,path.read_text().splitlines())) if path.exists() else []
    db={x["key"]:x for x in data}
    assert len(db)==len(data)
    seen=set()
    def build(i,rep,rows,branch):
        if len(rows)<=1:
            return
        q=balanced(rows)
        if len(partitions(rows))>1:
            key=f"{i}/{rep}/{branch}"
            seen.add(key)
            user=prompt(domains[i],rows)
            if key in db:
                reply=db[key]["reply"]
            else:
                assert live
                t=time.monotonic()
                try:
                    reply=json.loads(subprocess.check_output(["bun",str(here.parent/"evidence76/ask.ts")],
                                      input=user.encode(),timeout=34))
                except (subprocess.SubprocessError,json.JSONDecodeError):
                    reply=dict(result="transport",answer=None,usage=None)
                record=dict(key=key,reply=reply,ms=round((time.monotonic()-t)*1000,3))
                with path.open("a") as f:
                    print(json.dumps(record,ensure_ascii=False),file=f)
                print(key,reply["result"],parse(reply,rows),flush=True)
            if "hash" in reply:
                assert hashlib.sha256(user.encode()).hexdigest()==reply["hash"]
            q=parse(reply,rows) or q
        bits=split(rows,q)
        for v in (True,False):
            build(i,rep,[r for r,b in zip(rows,bits) if b==v],branch+str(int(v)))
    for rep in range(3):
        for i,d in enumerate(domains):
            build(i,rep,[c["values"] for c in d["accepted"]],"r")
    if not live:
        assert seen==db.keys()


if __name__=="__main__":
    collect("--live" in sys.argv)
