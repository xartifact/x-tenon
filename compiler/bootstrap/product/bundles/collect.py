"""No recognizer, compilation or reference data in this worker."""
from pathlib import Path
import json,sys,subprocess,time,hashlib
from cases import jobs

here=Path(__file__).resolve().parent
path=here/"replies.jsonl"
rows=[json.loads(x) for x in path.read_text().splitlines()] if path.exists() else []
db={r["key"]:r for r in rows}
assert len(db)==len(rows)
formats={
    "steps":"Reply with rename ORIGINAL NEWNAME or move ORIGINAL MODULE. For a combined request output move ORIGINAL MODULE;rename ORIGINAL NEWNAME on one line. Repeat the same fully qualified original target.",
    "goal":"Reply with ORIGINAL MODULE.NEWNAME for a move with a rename, or ORIGINAL NEWNAME for a rename only. ORIGINAL is the fully qualified original target. Compiler plans all steps.",
}
for rep in range(3):
    for i,(src,request) in enumerate(jobs):
        for mode in (["steps","goal"] if (i+rep)%2==0 else ["goal","steps"]):
            key=f"{i}/{rep}/{mode}"
            prompt="""Propose the requested Tenon edit. Copy identifiers exactly. If ambiguous reply only ?.
"""+formats[mode]+"""
Single spaces, no Markdown, explanation or other text.
Original project:
"""+"\n".join(src.values())+"\nUser: "+request
            if key not in db:
                assert "--live" in sys.argv
                t=time.monotonic()
                try:
                    r=json.loads(subprocess.check_output(["bun",str(here.parent/"evidence76/ask.ts")],
                                                         input=prompt.encode(),timeout=34))
                except (subprocess.SubprocessError,json.JSONDecodeError):
                    r=dict(result="transport",answer=None,usage=None)
                row=dict(key=key,reply=r,modelMs=round(1000*(time.monotonic()-t),3))
                with path.open("a") as f:
                    print(json.dumps(row,ensure_ascii=False),file=f)
                print(key,r["result"],flush=True)
            else:
                r=db[key]["reply"]
            if "hash" in r:
                assert r["hash"]==hashlib.sha256(prompt.encode()).hexdigest()
if "--live" not in sys.argv:
    assert len(db)==36
