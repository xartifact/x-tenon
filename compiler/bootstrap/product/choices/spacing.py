"""Post-hoc analysis only. Never read embedded commands or extract from prose."""
import json, re, tempfile, hashlib, subprocess
from pathlib import Path
from collections import Counter
from paired import tasks, write, env, cli, Session, site, execute, pick, here

for path in ("small.jsonl", "wide.jsonl"):
    rows = [json.loads(line) for line in (here / path).read_text().splitlines()]
    assert len(rows) == 18
    for row in rows:
        if row["status"] != "format":
            continue
        label, rep, mode = row["key"].split("/")
        text = row["reply"]["answer"].strip()
        fenced = re.fullmatch(r"```(?:json|text)?\s*\n([^`]+)\n```", text)
        if fenced:
            text = fenced.group(1).strip()
        if mode == "pick":
            text = re.sub(r"[ \t]*;[ \t]*", ";", text)
            text = re.sub(r"[ \t]+", " ", text)
        _, src, expected, names, entry, _ = next(t for t in tasks if t[0] == label)
        args = [*src, "--entry", entry]
        with tempfile.TemporaryDirectory() as tmp, tempfile.TemporaryDirectory() as ref:
            write(Path(tmp), src)
            write(Path(ref), expected)
            with Session(cli, args, ref, env) as cold:
                target = cold.snapshot
            with Session(cli, args + ["--incremental"], tmp, env) as s:
                try:
                    if mode == "pick":
                        assert s.choices(names, expected=s.snapshot) == row["menu"]
                        result = pick(s, text)
                    else:
                        result = execute(s, text, {name: site(src, name) for name in names}, "compose")
                except (KeyError, ValueError, TypeError):
                    continue
                if (result, s.snapshot) == (row["cold"], target):
                    print(path, row["key"], "additional pass")
