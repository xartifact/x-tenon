"""New prompts, different output rule. No labels in the live path."""
import json, hashlib, sys, subprocess
from pathlib import Path

here = Path(__file__).resolve().parent
requests = [
    "Should shop.price be called baseFee or netAmount?",
    "shop.price 改叫 amountDue 还是 itemCost？",
    "Should we move shop.price into warehouse or accounts?",
    "把 shop.price 移到 billing 还是 finance？",
    "Rename shop.price to base or net or total.",
    "Do not move shop.price into warehouse or accounts.",
]
path = here/"raw.jsonl"
rows = [json.loads(line) for line in path.read_text().splitlines()] if path.exists() else []
db = {r["key"]:r for r in rows}
assert len(rows)==len(db)
for rep in range(3):
    for i,text in enumerate(requests):
        key = f"{i}/{rep}"
        prompt = """Clarification only. For exactly two alternative new names or destination modules, reply with ? followed by the qualified function and both alternatives, in source order, separated by single spaces. Copy all three values verbatim. For negation or any other case reply only ?. No other text.
""" + text
        if key in db:
            r = db[key]
        else:
            assert "--live" in sys.argv
            try:
                reply = json.loads(subprocess.check_output(["bun",str(here.parent/"ask.ts")],input=prompt.encode(),timeout=34))
            except (subprocess.SubprocessError,json.JSONDecodeError):
                reply = dict(result="transport",answer=None,usage=None)
            r = dict(key=key,reply=reply)
            with path.open("a") as fp:
                print(json.dumps(r,ensure_ascii=False),file=fp)
            print(key,reply["result"],flush=True)
        if "hash" in r["reply"]:
            assert hashlib.sha256(prompt.encode()).hexdigest()==r["reply"]["hash"]
if "--live" not in sys.argv:
    assert len(rows)==18
