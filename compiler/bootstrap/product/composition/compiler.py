"""Combine a name dependency and a signature change on the bootstrap compiler."""
import hashlib, json, re, struct, subprocess, sys
from pathlib import Path
from tempfile import TemporaryDirectory
from time import perf_counter_ns

here = Path(__file__).resolve().parent
sys.path.insert(0, str(here.parent / "overlay"))
from trial import args, cli, clean, files, Session, write

# Independent fixture oracle. All 7 node sites have simple first four slots.
edited = dict(clean)
counts = [0, 0]
for file in ("expr.tenon", "blocks.tenon"):
    data, n = re.subn(rb"\bappend\(", b"parseExpr(", edited[file])
    counts[0] += n
    data, n = re.subn(rb"\bnode\(([^,\n]+, [^,\n]+, )([^,\n]+), ([^,\n]+), ",
                      rb"append(\1\3, \2, ", data)
    counts[1] += n
    edited[file] = data
assert counts == [5, 7]


def site(data, name):
    return ("expr.tenon", data["expr.tenon"].index(b"fn " + name.encode() + b"(") + 3)


def pack(data):
    return b"TNP1" + b"".join(struct.pack("<I", len(data[f])) + data[f] for f in files)


class Meter(Session):
    size = 0

    def send(self, line):
        self.size += len(line.encode()) + 1
        return super().send(line)


node, append = site(clean, "node"), site(clean, "append")
new, moved = site(edited, "append"), site(edited, "parseExpr")
actions = [(*node, "rename", "append"), (*append, "rename", "parseExpr"), (*node, "swap", 3, 4)]
inverse = [(*moved, "rename", "append"), (*new, "swap", 3, 4), (*new, "rename", "node")]
env = {"PATH": ""}
with TemporaryDirectory() as tmp, TemporaryDirectory() as ref:
    root, cold = Path(tmp), Path(ref)
    write(root, clean)
    write(cold, edited)
    with Session(cli, args, cold, env) as s:
        goal = s.snapshot, s.query([new, moved])
    for folder in (root, cold):
        subprocess.run([cli, "emit", *args, "-o", "out"], cwd=folder, env=env, check=True)
    for pair in range(10 if "--measure" in sys.argv else 1):
        for mode in (["compose", "single"] if pair % 2 else ["single", "compose"]):
            with Meter(cli, args + ["--incremental"], root, env) as s:
                initial = s.snapshot
                t = perf_counter_ns()
                if mode == "single":
                    s.swap(*node, 3, 4, expected=s.snapshot)
                    s.rename(*append, "parseExpr", expected=s.snapshot)
                    r = s.rename(*node, "append", expected=s.snapshot)
                else:
                    r = s.compose(actions, expected=s.snapshot)
                ms = (perf_counter_ns() - t) / 1e6
                size = s.size
                assert (s.snapshot, s.query([new, moved])) == goal
                assert r["cSha256"] == hashlib.sha256((cold / "out").read_bytes()).hexdigest()
                back = s.compose(inverse, expected=s.snapshot)
                assert s.snapshot == initial
                assert back["cSha256"] == hashlib.sha256((root / "out").read_bytes()).hexdigest()
                if "--measure" in sys.argv:
                    print(json.dumps(dict(pair=pair, mode=mode, ms=ms, bytes=size, sha=r["cSha256"])), flush=True)
    if "--measure" not in sys.argv:
        (cold / "compiler.c").write_bytes((cold / "out").read_bytes())
        for gen in (2, 3):
            subprocess.run(["/usr/bin/clang", "-O1", "-std=c11", "compiler.c", "-o", "tenon"], cwd=cold, check=True)
            for data, folder in ((edited, cold), (clean, root)):
                (cold / "program").write_bytes(pack(data))
                result = subprocess.check_output(["./tenon", "program", "emit"], cwd=cold, env=env)
                assert result == (folder / "out").read_bytes()
                if folder == cold:
                    (cold / "compiler.c").write_bytes(result)
            binary = (cold / "tenon").read_bytes()
            if gen == 2:
                previous = binary
            else:
                assert binary == previous
        print("composition: 3 intents, 26 edits, cold graph and C, inverse, migrated binary fixed point and original C passed")
