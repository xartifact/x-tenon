import sys, hashlib, json, subprocess
from pathlib import Path
from tempfile import TemporaryDirectory
from edits import Menu, Rejected

here = Path(__file__).resolve().parent
sys.path.insert(0, str(here.parent / "overlay"))
from trial import Session, initial, tasks, args, cli, clean, write, cold, sites, live

adapter = (
    here.parent / "increment/budget.ts" if "--budget" in sys.argv else here / "ask.ts"
)


def context(data, i, snap, symbols):
    f, name, _, _, goal = tasks[i]
    start = symbols[i]["declaration"]["byte"] - 3
    end = data[f].index(b"\n}", start) + 2
    body = data[f][start:end]
    return Menu.from_body(snap, f, start, body), body.decode(), goal


def chain(root, n):
    data = initial()
    write(root, data)
    applied = []
    env = {"PATH": ""}
    with Session(cli, [*args, "--incremental"], root, env) as s:
        symbols = s.query(sites(data))
        for i in range(3):
            menu, body, goal = context(data, i, s.snapshot, symbols)
            prompt = (
                f"Tenon compiler maintenance step {i + 1}/3. Prior edits {json.dumps(applied)}. "
                + goal
                + '\nReplace one decimal token. Reply ONLY JSON {"site":N,"new":V} with a 1-based site index and a U64 value.\n'
                + body
                + "\nChoices "
                + json.dumps(menu.choices(), separators=(",", ":"))
            )
            for attempt in range(2):
                key = f"{n}/{i}/{attempt}"
                cmd = ["bun", str(adapter), key] + (["--live"] if live else [])
                r = json.loads(
                    subprocess.check_output(cmd, input=prompt.encode(), timeout=110)
                )
                if r.get("result", "ok") != "ok":
                    print(json.dumps({"id": key, "failure": r["result"]}))
                    if r["result"] not in ("timeout", "truncated"):
                        return False
                    prompt += "\nBudget reached. Return just the edit JSON."
                    continue
                try:
                    response = menu.apply(s, r["answer"])
                except Rejected as err:
                    print(json.dumps({"id": key, "failure": err.feedback}))
                    prompt += "\nRejected. " + json.dumps(err.feedback)
                    continue
                except ValueError as err:
                    print(json.dumps({"id": key, "failure": str(err)}))
                    prompt += "\nRejected by compiler. " + str(err)
                    continue
                pos, old, new = menu.select(r["answer"])
                f = menu.path
                prior = data[f]
                data[f] = prior[:pos] + new.encode() + prior[pos + len(old) :]
                applied.append([f, pos, old, new])
                symbols = s.query(sites(data))
                with TemporaryDirectory() as tmp:
                    p = Path(tmp)
                    write(p, data)
                    assert (s.snapshot, symbols) == cold(p, data, env)
                    subprocess.run(
                        [cli, "emit", *args, "-o", "out"], cwd=p, env=env, check=True
                    )
                    assert (
                        response["cSha256"]
                        == hashlib.sha256((p / "out").read_bytes()).hexdigest()
                    )
                print(
                    json.dumps(
                        {
                            "id": key,
                            "edit": applied[-1],
                            "checked": response["functions"]["checked"],
                        }
                    )
                )
                break
            else:
                return False
        return (
            data == clean
            and response["cSha256"]
            == hashlib.sha256(Path(sys.argv[2]).read_bytes()).hexdigest()
        )


for n in range(3):
    with TemporaryDirectory() as tmp:
        print(json.dumps(dict(round=n, passed=chain(Path(tmp), n))), flush=True)
