"""Compare an explicit edit list with a single resolved intent on Tenon itself."""
from pathlib import Path
from tempfile import TemporaryDirectory
import hashlib
import subprocess
import sys

here = Path(__file__).resolve().parent
sys.path.insert(0, str(here.parent / "overlay"))
from trial import Session, args, clean, cli, write


class Meter(Session):
    def send(self, line):
        self.request = len(line.encode()) + 1
        return super().send(line)


with TemporaryDirectory() as tmp:
    root = Path(tmp)
    env = {"PATH": ""}
    write(root, clean)
    entry = ("expr.tenon", clean["expr.tenon"].index(b"pub fn node(") + 7)
    config = (cli, args + ["--incremental"], root, env)
    with Meter(*config) as s:
        sym = s.query([entry], brief=True)[0]
        sites = [(item["file"], item["byte"]) for item in [sym["declaration"], *sym["calls"]]]
        assert len(sites) == 7 and len(set(f for f, _ in sites)) == 2
        edits = [(f, at, "node", "appendRecord") for f, at in sites]
        explicit = s.transaction(edits, expected=s.snapshot)
        raw = s.request
        symbols = s.query([entry])
    with Meter(*config) as s:
        initial = s.snapshot
        semantic = s.rename(*entry, "appendRecord", expected=initial)
        intent = s.request
        assert semantic == explicit and s.query([entry]) == symbols
        reverted = s.rename(*entry, "node", expected=s.snapshot)
        assert s.snapshot == initial
        assert s.query([entry], brief=True)[0] == sym
    for expected, current in ((reverted, clean), (semantic, dict(clean))):
        if expected is semantic:
            for f, at in sorted(sites, reverse=True):
                assert current[f][at:at+4] == b"node"
                current[f] = current[f][:at] + b"appendRecord" + current[f][at+4:]
            write(root, current)
        subprocess.run([cli, "emit", *args, "-o", "out"], cwd=root, env=env, check=True)
        assert hashlib.sha256((root / "out").read_bytes()).hexdigest() == expected["cSha256"]
    print(f"expr.node: {len(edits)} sites, request bytes including LF: txn={raw}, intent={intent}, cold C matched both ways")
