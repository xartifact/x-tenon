"""One pi call per independent task. Offline by default. Never retry recorded failures."""
import hashlib, json, re, subprocess, sys, tempfile, time
from pathlib import Path

here = Path(__file__).resolve().parent
general = here.parent / "general"
sys.path.insert(0, str(general))
from experiment import Session, cli, env, execute, live, prompt_for, site, tasks, wide, write

log = here / ("wide.jsonl" if wide else "small.jsonl")
rows = [json.loads(line) for line in log.read_text().splitlines()] if log.exists() else []
saved = {r["key"]: r for r in rows}
assert len(rows) == len(saved)
params = {"rename": "name", "swap": "i j", "extract": "helper", "move": "module", "add-param": "name integer"}


def numbered_prompt(task, menu):
    _, _, _, _, _, goal = task
    context = prompt_for(task, "compose").split("Current source or resolved lines:\n", 1)[1]
    lines = "\n".join(f'{c["id"]} {c["target"]} {c["op"]} {params[c["op"]]}' for c in menu)
    return f"""Tenon maintenance. {goal}
One atomic batch. The Tenon compiler schedules dependencies, any order is allowed.
Current source or resolved lines:
{context}
Compiler choices (ID, original target, operation, arguments; swap uses 1-based i<j):
{lines}
Select by ID. Reply only one line of ID and argument(s) separated by spaces. Separate selections with ; and no surrounding spaces. No names of operations, JSON, Markdown or explanations."""


def pick(s, answer):
    fields = answer.strip().split(";")
    if not 1 <= len(fields) <= 5:
        raise ValueError("invalid list")
    items = []
    for field in fields:
        if not re.fullmatch(r"[1-9][0-9]{0,6}(?: [a-zA-Z0-9_]+){1,2}", field):
            raise ValueError("format")
        number, *args = field.split(" ")
        items.append([int(number), *args])
    return s.pick(items, expected=s.snapshot)["cSha256"]


def attempt(task, rep, mode):
    label, src, expected, names, entry, _ = task
    key = f"{label}/{rep}/{mode}"
    args = [*src, "--entry", entry]
    with tempfile.TemporaryDirectory() as tmp, tempfile.TemporaryDirectory() as ref:
        write(Path(tmp), src)
        write(Path(ref), expected)
        subprocess.run([cli, "emit", *args, "-o", "out"], cwd=ref, env=env, check=True)
        digest = hashlib.sha256((Path(ref) / "out").read_bytes()).hexdigest()
        with Session(cli, args, ref, env) as cold:
            target = cold.snapshot
        start = time.perf_counter()
        with Session(cli, args + ["--incremental"], tmp, env) as s:
            menu = None
            if mode == "pick":
                menu = s.choices(names, expected=s.snapshot)
                prompt = numbered_prompt(task, menu)
            else:
                sites = {name: site(src, name) for name in names}
                s.query(list(sites.values()), brief=True)
                prompt = prompt_for(task, "compose")
            text = "\n".join([Path("../SPEC.md").read_text(), Path("../grammar.ebnf").read_text(), prompt])
            prompt_hash = hashlib.sha256(text.encode()).hexdigest()
            if key in saved:
                reply = saved[key]["reply"]
                assert saved[key]["menu"] == menu
            else:
                assert live, key
                cmd = ["bun", str(general / "ask.ts")] + (["--wide"] if wide else [])
                reply = json.loads(subprocess.check_output(cmd, input=prompt.encode(), timeout=35))
            assert reply["hash"] == prompt_hash
            status = reply["result"]
            if status == "ok":
                try:
                    if mode == "pick":
                        actual = pick(s, reply["answer"])
                    else:
                        actual = execute(s, reply["answer"], sites, "compose")
                    status = "pass" if (actual, s.snapshot) == (digest, target) else "mismatch"
                except json.JSONDecodeError:
                    status = "format"
                except (KeyError, ValueError, TypeError) as e:
                    status = str(e)[:80]
            total = round((time.perf_counter()-start)*1000, 2)
            if key in saved:
                assert saved[key]["status"] == status and saved[key]["cold"] == digest, key
            else:
                record = dict(key=key, menu=menu, reply=reply, status=status, totalMs=total, cold=digest)
                with log.open("a") as fp:
                    print(json.dumps(record), file=fp)
                print(key, status, total, flush=True)


if __name__ == "__main__":
    for rep in range(3):
        for i, task in enumerate(tasks):
            for mode in (["json", "pick"] if (rep+i)%2 == 0 else ["pick", "json"]):
                attempt(task, rep, mode)
    print("18 outcomes checked at", 4096 if wide else 1024)
