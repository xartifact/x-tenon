"""Scoring-only worker. No model, intent extraction, or planning code."""
import hashlib, json, re, subprocess, sys, tempfile
from collections import Counter
from pathlib import Path
from statistics import median
from inputs import jobs

here = Path(__file__).resolve().parent
root = here.parents[3]
sys.path.insert(0, str(here.parent / "session"))
from client import Session
cli = str(Path(sys.argv[1]).resolve())
rows = [json.loads(s) for s in (here / "predictions.jsonl").read_text().splitlines()]
store = {r["key"]:r for r in rows}
assert len(rows) == len(store) == 36
replay = json.loads(Path(sys.argv[2]).read_text()) if len(sys.argv) > 2 else {}
assert len(sys.argv) == 2 or set(replay) == set(store)
revision = {k:hashlib.sha256((root/name).read_bytes()).hexdigest() for k,name in
            [("draft","SPEC.md"), ("grammar","grammar.ebnf"), ("skill",".pi/skills/tenon/SKILL.md")]}


def oracle(i, src):
    if i == 0:
        data = dict(src)
        for f in ("expr.tenon", "blocks.tenon"):
            data[f] = re.sub(r"\bnode\(([^,\n]+, [^,\n]+, )([^,\n]+), ([^,\n]+), ",
                             r"append(\1\3, \2, ", src[f].replace("append(", "parseUnit("))
        return data
    if i == 1:
        return {"main": "module app import shop import fees pub fn start()->U64{return fees.chargeItem(4) + fees.chargeItem(9)}",
                "store": "module shop  fn idle()->U64{return 1}",
                "rates": "module fees pub fn other()->U64{return 2}\npub fn chargeItem(n: U64)->U64{return n + 6}\n"}
    if i == 2:
        return {"main": "module app import shop import fees pub fn start()->U64{return shop.quoteTotal(4, 43) + shop.quoteTotal(9, 43)}",
                "store": "module shop pub fn quoteTotal(n: U64, regionCode: U64)->U64{return plusSix(n) }\nfn plusSix(n: U64)->U64{return n + 6} fn idle()->U64{return 1}",
                "rates": src["rates"]}
    return src


def expected(i, src, entry):
    args = [*src, "--entry", entry]
    with tempfile.TemporaryDirectory() as tmp:
        for f, text in oracle(i, src).items():
            (Path(tmp)/f).write_text(text)
        with Session(cli, args, tmp) as cold:
            snapshot = cold.snapshot
        if i:
            subprocess.run([cli, "build", *args, "-o", "run"], cwd=tmp, check=True)
            assert subprocess.run([Path(tmp)/"run"]).returncode == 25
        subprocess.run([cli, "emit", *args, "-o", "out"], cwd=tmp, check=True)
        return snapshot, hashlib.sha256((Path(tmp)/"out").read_bytes()).hexdigest()


goals = [expected(i, src, entry) for i, (src, entry, _) in enumerate(jobs)]
for i in range(4):
    for rep in range(3):
        a,b = [store[f"{i}/{rep}/{m}"] for m in ("raw", "bound")]
        assert a["menu"] == b["menu"]
for mode in ["raw", "bound", "host"]:
    passed = [0]*4
    outcomes, usage = Counter(), Counter()
    times, prep = [], []
    reported = 0
    pi = 0
    for row in rows:
        if row["mode"] != mode:
            continue
        key = row["key"]
        i = int(key.split("/")[0])
        assert key.endswith("/"+mode)
        a = row["reply"]
        if mode != "host":
            assert a["revision"] == revision
            if a["result"] != "timeout":
                assert (a["model"],a["provider"],a["loaded"],a["limits"]) == ("Small","x-herald",True,[4096])
            if a["usage"] is not None:
                reported += 1
                usage.update(a["usage"])
        pi += a["ms"]
        times.append(row["totalMs"])
        prep.append(row["prepMs"])
        snap, digest = goals[i]
        exact = replay.get(key, row["snapshot"]) == snap
        if row["result"] != "committed":
            assert row["unchanged"] and row["c"] is None
        if i == 3:
            ok = row["result"] == "clarify" and row["unchanged"] and exact
        else:
            ok = row["result"] == "committed" and exact and row["c"] == digest
        passed[i] += int(ok)
        outcomes["pass" if ok else ("wrong_edit" if row["result"] == "committed" else row["result"])] += 1
    edits = [r for r in rows if r["mode"] == mode and not r["key"].startswith("3/")]
    editCost = dict(ms=round(sum(r["totalMs"] for r in edits),2),
                    tokens=sum(sum((r["reply"].get("usage") or {}).values()) for r in edits))
    print(json.dumps(dict(editsOnly=editCost, mode=mode, passed=passed, outcomes=dict(outcomes), ms=round(sum(times),2),
                          medianMs=round(median(times),2), medianPrepMs=round(median(prep),3),
                          piMs=pi, reported=reported, usage=dict(usage), totalTokens=sum(usage.values()))))
