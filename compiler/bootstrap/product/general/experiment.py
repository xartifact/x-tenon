"""Paired first-attempt experiment. Replay never calls pi."""
import hashlib, json, re, subprocess, sys, tempfile, time
from pathlib import Path
from check import Session, site, write

here = Path(__file__).resolve().parent
sys.path.insert(0, str(here.parent / "overlay"))
from trial import clean, files

cli = str(Path(sys.argv[1]).resolve())
live = "--live" in sys.argv
wide = "--wide" in sys.argv
log = here / ("wide.jsonl" if wide else "small.jsonl")
rows = [json.loads(line) for line in log.read_text().splitlines()] if log.exists() else []
cache = {r["key"]: r for r in rows}
assert len(cache) == len(rows)
env = {"PATH": ""}
compiler = {f: clean[f].decode() for f in files}
changed = dict(compiler)
for f in ("expr.tenon", "blocks.tenon"):
    changed[f] = re.sub(r"\bnode\(([^,\n]+, [^,\n]+, )([^,\n]+), ([^,\n]+), ",
                        r"append(\1\3, \2, ", compiler[f].replace("append(", "parseExpr("))
base = {
    "app": "module app import lib import dest pub fn start()->U64{return lib.calc(8) + lib.calc(3)}",
    "lib": "module lib pub fn calc(x: U64)->U64{return x + 3} fn keep()->U64{return 0}",
    "dest": "module dest pub fn keep()->U64{return 0}",
}
moved = {
    "app": base["app"].replace("lib.calc", "dest.quote"),
    "lib": "module lib  fn keep()->U64{return 0}",
    "dest": base["dest"] + "\npub fn quote(x: U64)->U64{return x + 3}\n",
}
evolved = {
    **base, "app": base["app"].replace("calc(8)", "compute(8, 7)").replace("calc(3)", "compute(3, 7)"),
    "lib": "module lib pub fn compute(x: U64, mode: U64)->U64{return plusThree(x) }\nfn plusThree(x: U64)->U64{return x + 3} fn keep()->U64{return 0}",
}
tasks = [
    ("compiler", compiler, changed, ["node", "append"], "emit.start",
     "Rename the original node to append, exchange its kind and arity positions, and rename the original append to parseExpr. Migrate every caller."),
    ("move", base, moved, ["calc"], "app.start",
     "Relocate calc to dest under the new name quote with all callers migrated."),
    ("evolve", base, evolved, ["calc"], "app.start",
     "Append the U64 parameter mode with argument 7 at every call, rename calc to compute, and extract its original body to a private helper plusThree."),
]


def prompt_for(task, mode):
    label, src, _, names, _, goal = task
    context = "\n".join(src.values()) if label != "compiler" else "\n".join(
        f + " " + line.strip() for f, text in src.items() for line in text.splitlines()
        if re.search(r"\b(node|append)\(", line))
    policy = ("Your array executes in order, one operation per commit. Plan dependencies yourself."
              if mode == "single" else "One atomic batch. The Tenon compiler schedules dependencies, any order is allowed.")
    return f"""Tenon maintenance. {goal}
{policy}
Use original function keys {names} even across renames. Return only a JSON array of operation arrays.
Formats: [key,"rename",name], [key,"swap",i,j] (one-based i<j), [key,"move",module], [key,"extract",helper], [key,"add-param",name,integer].
Names must be free when assigned. Swap migrates calls. Extract needs a unary function. Move requires a public independent unary function and removes the old site. Add-param needs a public unary function. After a move the old key is unavailable to further single commits.
Current source or resolved lines:
{context}"""


def execute(s, response, sites, mode):
    ops = json.loads(response)
    if type(ops) is not list or not 1 <= len(ops) <= 5:
        raise ValueError("invalid list")
    actions = []
    for op in ops:
        if type(op) is not list or len(op) < 3 or op[0] not in sites:
            raise ValueError("invalid target")
        actions.append((*sites[op[0]], *op[1:]))
    if mode == "single":
        for act in actions:
            r = s.compose([act], expected=s.snapshot)
    else:
        r = s.compose(actions, expected=s.snapshot)
    return r["cSha256"]


def attempt(task, rep, mode):
    label, src, expected, names, entry, _ = task
    key = f"{label}/{rep}/{mode}"
    args = [*src, "--entry", entry]
    prompt = prompt_for(task, mode)
    text = "\n".join([Path("../SPEC.md").read_text(), Path("../grammar.ebnf").read_text(), prompt])
    prompt_hash = hashlib.sha256(text.encode()).hexdigest()
    with tempfile.TemporaryDirectory() as tmp, tempfile.TemporaryDirectory() as ref:
        root = Path(tmp)
        write(root, src)
        write(Path(ref), expected)
        subprocess.run([cli, "emit", *args, "-o", "out"], cwd=ref, env=env, check=True)
        digest = hashlib.sha256((Path(ref) / "out").read_bytes()).hexdigest()
        with Session(cli, args, ref, env) as correct:
            target = correct.snapshot
        start = time.perf_counter()
        with Session(cli, args + ["--incremental"], root, env) as s:
            sites = {name: site(src, name) for name in names}
            s.query(list(sites.values()), brief=True)
            saved = cache.get(key)
            if not saved:
                assert live, key
                raw = subprocess.check_output(["bun", str(here / "ask.ts")] + (["--wide"] if wide else []), input=prompt.encode(), timeout=35)
                result = json.loads(raw)
            else:
                result = saved["reply"]
            assert result["hash"] == prompt_hash
            status = result["result"]
            if status == "ok":
                try:
                    actual = execute(s, result["answer"], sites, mode)
                    status = "pass" if actual == digest and s.snapshot == target else "mismatch"
                except (KeyError, ValueError, TypeError) as e:
                    status = str(e)[:80]
            total = round((time.perf_counter()-start)*1000, 2)
            if not saved:
                row = dict(key=key, reply=result, status=status, totalMs=total, cold=digest)
                with log.open("a") as fp:
                    print(json.dumps(row), file=fp)
                print(key, status, total, flush=True)
            else:
                assert saved["status"] == status and saved["cold"] == digest, key


if __name__ == "__main__":
    for rep in range(3):
        for i, task in enumerate(tasks):
            for mode in (["single", "compose"] if (rep+i)%2 == 0 else ["compose", "single"]):
                attempt(task, rep, mode)
    print("Small: 18 independent compiler-checked outcomes")
