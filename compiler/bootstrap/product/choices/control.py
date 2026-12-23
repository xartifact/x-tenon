"""Deterministic controls for the same source, target and strict decoders."""
import json, time, hashlib, subprocess, tempfile, sys
from pathlib import Path
from paired import Session, cli, env, tasks, write, execute, pick, site

plans = {
    "compiler": [["node", "rename", "append"], ["node", "swap", 3, 4], ["append", "rename", "parseExpr"]],
    "move": [["calc", "move", "dest"], ["calc", "rename", "quote"]],
    "evolve": [["calc", "add-param", "mode", 7], ["calc", "rename", "compute"], ["calc", "extract", "plusThree"]],
}
for label, src, expected, names, entry, _ in tasks:
    with tempfile.TemporaryDirectory() as tmp, tempfile.TemporaryDirectory() as ref:
        args = [*src, "--entry", entry]
        write(Path(tmp), src)
        write(Path(ref), expected)
        with Session(cli, args, ref, env) as cold:
            target = cold.snapshot
        subprocess.run([cli, "emit", *args, "-o", "out"], cwd=ref, env=env, check=True)
        digest = hashlib.sha256((Path(ref) / "out").read_bytes()).hexdigest()
        for rep in range(10 if "--measure" in sys.argv else 1):
            for mode in (["json", "pick"] if rep % 2 == 0 else ["pick", "json"]):
                with Session(cli, args + ["--incremental"], tmp, env) as s:
                    t = time.perf_counter_ns()
                    if mode == "pick":
                        choices = s.choices(names, expected=s.snapshot)
                        ids = {(x["target"], x["op"]): x["id"] for x in choices}
                        answer = ";".join(" ".join(map(str, [ids[k, op], *params])) for k, op, *params in plans[label])
                    else:
                        sites = {name: site(src, name) for name in names}
                        s.query(list(sites.values()), brief=True)
                        answer = json.dumps(plans[label], separators=(",", ":"))
                    sent = time.perf_counter_ns()
                    actual = pick(s, answer) if mode == "pick" else execute(s, answer, sites, "compose")
                    end = time.perf_counter_ns()
                    assert (actual, s.snapshot) == (digest, target)
                    if "--measure" in sys.argv:
                        print(json.dumps(dict(task=label, mode=mode, rep=rep, bytes=len(answer.encode()),
                                              prepare=(sent-t)/1e6, submit=(end-sent)/1e6, sha=digest)))
                    else:
                        print(label, mode, len(answer.encode()), answer)
