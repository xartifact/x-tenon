"""Prediction worker. Does not import the scorer, fixtures with labels, or prior trials."""
import hashlib, json, re, subprocess, sys, tempfile, time
from pathlib import Path
from inputs import jobs

here = Path(__file__).resolve().parent
sys.path.insert(0, str(here.parent / "session"))
from client import Session
from intent_binding import Clarify

cli = str(Path(sys.argv[1]).resolve())
path = here / "predictions.jsonl"
records = [json.loads(line) for line in path.read_text().splitlines()] if path.exists() else []
archive = {r["key"]: r for r in records}
assert len(records) == len(archive)
params = {"rename":"name", "extract":"helper", "swap":"i j", "move":"module", "add-param":"name integer"}


def present(src, request):
    # Retrieve visible declarations independently of the constraint extractor.
    # Include every mentioned qualified function and its resolved source lines.
    names = []
    for name in re.findall(r"\b[a-z][a-zA-Z0-9_]*\.[a-z][a-zA-Z0-9_]*\b", request, flags=re.ASCII):
        if name not in names:
            names.append(name)
    relevant = {n.split(".")[1] for n in names}
    context = "\n".join(src.values()) if sum(map(len, src.values())) < 4000 else "\n".join(
        f + " " + line.strip() for f, text in src.items() for line in text.splitlines()
        if any(re.search(r"\b" + re.escape(n) + r"\(", line) for n in relevant))
    return names, context


def prompt(text, context, menu, mode):
    lines = "\n".join(f'{c["id"]} {c["target"]} {c["op"]} {params[c["op"]]}' for c in menu)
    fmt = ("Reply only with the selected IDs separated by a single space. The host binds arguments from the original request."
           if mode == "bound" else
           "Reply only with ID and argument(s) separated by spaces. Separate selections with ; and no surrounding spaces.")
    return f"""Tenon maintenance. Select every operation explicitly requested. If ambiguous or incomplete reply only ?.
User request: {text}
Original source or matching lines:
{context}
Compiler menu (original target, one-based swap indices). Compiler schedules dependencies.
{lines}
{fmt} No Markdown, tool calls or explanation."""


def perform(session, request, mode, answer):
    if answer.strip() == "?":
        return "clarify", None
    if mode == "bound":
        if request is None:
            return "unresolved", None
        result = request.submit(answer)
    elif mode == "host":
        if request is None:
            return "clarify", None
        # Explicitly authorized in this disposable test only. The host already
        # knows the operation set on the restricted grammar.
        ids = {(x.target, x.op): x.number for x in request.options}
        result = request.submit(" ".join(str(ids[e.target, e.op]) for e in request.evidence))
    else:
        lines = answer.strip().split(";")
        if any(not re.fullmatch(r"[1-9][0-9]{0,6}(?: [a-zA-Z0-9_]+){1,2}", line) for line in lines):
            return "format", None
        result = session.pick([[int(i), *a] for i,*a in (line.split() for line in lines)], expected=session.snapshot)
    return "committed", result["cSha256"]


def trial(source, entry, text, key, mode):
    old = archive.get(key)
    if not old:
        assert "--live" in sys.argv, key
    with tempfile.TemporaryDirectory() as tmp:
        for f, content in source.items():
            (Path(tmp)/f).write_text(content)
        start = time.perf_counter_ns()
        with Session(cli, [*source, "--entry", entry, "--incremental"], tmp, {"PATH": ""}) as session:
            before = session.snapshot
            request = None
            if mode != "raw":
                try:
                    request = session.bind(text, expected=before)
                except Clarify:
                    pass
            names, ctx = present(source, text)
            if request is None:
                menu = session.choices(names, expected=before) if mode != "host" else []
            else:
                menu = [dict(id=o.number, target=o.target, op=o.op, arity=o.arity) for o in request.options]
            user = prompt(text, ctx, menu, mode) if mode != "host" else ""
            prep = (time.perf_counter_ns()-start)/1e6
            if mode == "host":
                reply = {"result":"ok", "answer":"", "ms":0}
            else:
                if old:
                    reply = old["reply"]
                else:
                    command = ["bun", str(here.parent/"general/ask.ts"), "--wide"]
                    reply = json.loads(subprocess.check_output(command, input=user.encode(), timeout=35))
                raw = "\n".join([Path("../SPEC.md").read_text(), Path("../grammar.ebnf").read_text(), user])
                assert hashlib.sha256(raw.encode()).hexdigest() == reply["hash"]
            status, digest = reply["result"], None
            if status == "ok":
                try:
                    status, digest = perform(session, request, mode, reply["answer"])
                except ValueError as e:
                    status = str(e)
            total = (time.perf_counter_ns()-start)/1e6
            result = dict(key=key, mode=mode, menu=menu, reply=reply, result=status,
                          c=digest, unchanged=session.snapshot == before, snapshot=session.snapshot,
                          extracted=request is not None)
            if old:
                assert all(old[k]==v for k,v in result.items() if k != "snapshot"), key
                snapshots[key] = session.snapshot
            else:
                with path.open("a") as fp:
                    print(json.dumps(dict(**result, prepMs=prep, totalMs=total)), file=fp)
                print(key, status, round(total, 2), flush=True)


snapshots = {}
if "--snapshots" in sys.argv:
    assert "--live" not in sys.argv and len(archive) == 36
for rep in range(3):
    for i, job in enumerate(jobs):
        for mode in (["host", "raw", "bound"] if (rep+i)%2==0 else ["host", "bound", "raw"]):
            trial(*job, f"{i}/{rep}/{mode}", mode)
print("36 outcomes including 12 deterministic controls")
if "--snapshots" in sys.argv:
    assert set(snapshots) == set(archive)
    Path(sys.argv[sys.argv.index("--snapshots")+1]).write_text(json.dumps(snapshots))
