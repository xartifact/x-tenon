"""Known-good plans and a post-hoc, non-executing Markdown decoder."""
from experiment import (Path, Session, cli, tasks, here, site, write, env, hashlib,
                        subprocess, json, re, tempfile, execute)
from collections import Counter

answers = {
    "compiler": [["node", "swap", 3, 4], ["append", "rename", "parseExpr"], ["node", "rename", "append"]],
    "move": [["calc", "rename", "quote"], ["calc", "move", "dest"]],
    "evolve": [["calc", "extract", "plusThree"], ["calc", "add-param", "mode", 7], ["calc", "rename", "compute"]],
}
counts = Counter()
for label, src, expected, names, entry, _ in tasks:
    with tempfile.TemporaryDirectory() as tmp, tempfile.TemporaryDirectory() as ref:
        root = Path(tmp)
        write(root, src)
        write(Path(ref), expected)
        args = [*src, "--entry", entry]
        sites = {name: site(src, name) for name in names}
        with Session(cli, args, ref, env) as cold:
            target = cold.snapshot
        subprocess.run([cli, "emit", *args, "-o", "out"], cwd=ref, env=env, check=True)
        digest = hashlib.sha256((Path(ref) / "out").read_bytes()).hexdigest()

        def check(text, mode):
            with Session(cli, args + ["--incremental"], root, env) as s:
                actual = execute(s, text, sites, mode)
                return digest == actual and s.snapshot == target

        for mode in ("single", "compose"):
            assert check(json.dumps(answers[label]), mode), (label, mode)
        for path in ("small.jsonl", "wide.jsonl"):
            for line in (here / path).read_text().splitlines():
                row = json.loads(line)
                name, _, mode = row["key"].split("/")
                if name != label or row["reply"]["result"] != "ok":
                    continue
                text = row["reply"]["answer"]
                match = re.fullmatch(r"\s*```(?:json)?\s*(\[.*?\])\s*```\s*", text, re.S)
                if match:
                    try:
                        if check(match.group(1), mode):
                            counts[path, mode] += 1
                    except (ValueError, TypeError, KeyError):
                        pass
print("Six exact reference plans passed both snapshot and cold C checks")
print("Extra successes with a single Markdown fence only:", sorted(counts.items()))
