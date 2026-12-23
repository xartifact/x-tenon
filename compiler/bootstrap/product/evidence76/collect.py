"""Prompt builder and archive. Does not read labels, verifier or oracle."""
from pathlib import Path
import json, hashlib, subprocess, sys, time
from inputs import source, requests

here = Path(__file__).resolve().parent
path = here/"responses.jsonl"
rows = [json.loads(line) for line in path.read_text().splitlines()] if path.exists() else []
archive = {r["key"]:r for r in rows}
assert len(rows)==len(archive)
full = "\n".join([Path("../SPEC.md").read_text(),Path("../grammar.ebnf").read_text(),*source.values(),""])
for rep in range(3):
    for i,text in enumerate(requests):
        for mode in (["full","short"] if (rep+i)%2==0 else ["short","full"]):
            key = f"{i}/{rep}/{mode}"
            prompt = (full if mode=="full" else "") + """Extract Tenon maintenance intent. Return only literal fields from the request.
Allowed lines: rename TARGET NAME | move TARGET MODULE | extract TARGET HELPER | add-param TARGET NAME INTEGER | swap TARGET I J
Keep qualified targets verbatim. Join operations in mention order with ; and no surrounding spaces. Single spaces between fields.
If there are two alternative names output ? name FIRST SECOND in mention order. If negated, missing or unclear output only ?.
No code block or explanation. Request follows:
""" + text
            if key in archive:
                row = archive[key]
            else:
                assert "--live" in sys.argv
                t = time.monotonic()
                try:
                    reply = json.loads(subprocess.check_output(["bun",str(here/"ask.ts")],input=prompt.encode(),timeout=34))
                except (subprocess.SubprocessError,json.JSONDecodeError):
                    reply = dict(result="transport",usage=None,answer=None)
                row = dict(key=key,reply=reply,wallMs=round(1000*(time.monotonic()-t),3))
                with path.open("a") as f:
                    print(json.dumps(row,ensure_ascii=False),file=f)
                print(key,reply["result"],flush=True)
            r = row["reply"]
            if "hash" in r:
                assert r["hash"] == hashlib.sha256(prompt.encode()).hexdigest()
if "--live" not in sys.argv:
    assert len(rows)==48
