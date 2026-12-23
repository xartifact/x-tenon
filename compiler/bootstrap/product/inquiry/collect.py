"""Frozen prompt builder. No reference edit or scoring import."""
from pathlib import Path
import json,hashlib,sys,subprocess,time,tempfile
here=Path(__file__).resolve().parent
sys.path.insert(0,str(here.parent))
from session.inquiry import Inquiry,Clarify
from session.preview import materialize

def project(name):
    return {"app":f"module app import core import extra pub fn start()->U64{{return core.{name}(3) + core.{name}(8)}}",
            "lib":f"module core pub fn {name}(n: U64)->U64{{return n + 4}} fn spare()->U64{{return 0}}",
            "other":"module extra pub fn unrelated(x: U64)->U64{return x + 2}"}

def jobs():
    return [json.loads(line) for line in (here/"requests.jsonl").read_text().splitlines()]


def collect(cli,live):
    path=here/"replies.jsonl"
    rows=[json.loads(x) for x in path.read_text().splitlines()] if path.exists() else []
    db={r["key"]:r for r in rows}
    assert len(db)==len(rows)
    for i,job in enumerate(jobs()):
        text=job["text"]
        src=project(job["original"])
        with tempfile.TemporaryDirectory() as tmp:
            materialize(Path(tmp),tuple((k,v.encode()) for k,v in src.items()))
            try:
                inquiry=Inquiry(cli,tmp,list(src),"app.start",text)
                prompt=inquiry.prompt()
            except Clarify:
                prompt=None
        full=("Read the project and request. Give only ORIGINAL NEWNAME, where ORIGINAL is the existing "
              "qualified module.function and NEWNAME is the exact new short identifier. Separate with one space. "
              "If unclear reply only ?. No Markdown or explanation.\n"+"\n".join(src.values())+"\nRequest: "+text)
        for rep in range(3):
            for mode in (["full","field"] if (rep+i)%2==0 else ["field","full"]):
                key=f"{i}/{rep}/{mode}"
                user=full if mode=="full" else prompt
                if key not in db:
                    assert live
                    start=time.monotonic()
                    reply=None
                    if user:
                        try:
                            reply=json.loads(subprocess.check_output(["bun",str(here.parent/"evidence76/ask.ts")],
                                                                     input=user.encode(),timeout=34))
                        except (subprocess.SubprocessError,json.JSONDecodeError):
                            reply=dict(result="transport",answer=None,usage=None)
                    row=dict(key=key,reply=reply,ms=round((time.monotonic()-start)*1000,3) if user else 0)
                    with path.open("a") as f:
                        print(json.dumps(row,ensure_ascii=False),file=f)
                    print(key,reply["result"] if reply else "skip",flush=True)
                else:
                    reply=db[key]["reply"]
                assert (reply is None)==(user is None)
                if reply and "hash" in reply:
                    assert reply["hash"]==hashlib.sha256(user.encode()).hexdigest()
    if not live:
        assert len(rows)==len(jobs())*6

if __name__=="__main__":
    collect(str(Path(sys.argv[1]).resolve()),"--live" in sys.argv)
