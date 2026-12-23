import json
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
from client import Session

cli = str(Path(sys.argv[1]).resolve())
args = ["--locked"]
pts = [("caller", 53), ("library", 18)]


def setup(root, value):
    root.mkdir()
    (root / "Tenon.pkg").write_text("app.start\ncaller\nlibrary\n")
    (root / "caller").write_text(
        "module app import lib pub fn start()->U64{return lib.add(1)}"
    )
    (root / "library").write_text(
        f"module lib pub fn add(x: U64)->U64{{return x + {value}}}"
    )
    subprocess.run([cli, "lock"], cwd=root, check=True)


def stale(session):
    try:
        session.query(pts)
    except RuntimeError as err:
        assert "H22" in str(err) and session.proc.returncode == 22
    else:
        raise AssertionError("stale data served")


with TemporaryDirectory() as tmp:
    a, b = Path(tmp) / "a", Path(tmp) / "b"
    setup(a, 1)
    setup(b, 2)
    expected = json.loads(
        subprocess.check_output(
            [cli, "query", *args, "--at", "caller", "53", "--at", "library", "18"],
            cwd=a,
        )
    )
    with Session(cli, args, a) as one, Session(cli, args, b) as two:
        assert one.snapshot == expected["snapshot"] != two.snapshot
        assert one.query(pts) == expected["symbols"]
        assert one.query(pts * 128) == expected["symbols"] * 128
        for bad in [
            b"",
            b"1:53 2:0",
            b"0:1",
            b"1:53\0",
            b"1:53 " * 256 + b"1:53",
            b"1:53 " + b"9" * 9000,
            b"brief 1:53 ",
            b"-1:1",
        ]:
            one.proc.stdin.write(bad + b"\n")
            one.proc.stdin.flush()
            assert one.read() == {"error": "H24"}
        assert one.query(pts) == expected["symbols"]
        (a / "library").write_bytes((b / "library").read_bytes())
        stale(one)
        assert two.query(pts)[0]["declaration"]["excerpt"].endswith("+ 2}")
        subprocess.run([cli, "lock"], cwd=a, check=True)
        with Session(cli, args, a) as fresh:
            assert fresh.snapshot == two.snapshot
            assert fresh.query(pts) == two.query(pts)
        (b / "Tenon.lock").unlink()
        stale(two)
    with Session(cli, args, a) as again:
        (a / "Tenon.pkg").write_text("app.start\nlibrary\ncaller\n")
        stale(again)
    bad = subprocess.run(
        [
            cli,
            "serve",
            "caller",
            "library",
            "--entry",
            "app.start",
            "--expect-snapshot",
            one.snapshot,
        ],
        cwd=a,
        stdout=subprocess.PIPE,
    )
    assert (
        bad.returncode == 22
        and json.loads(bad.stdout)["report"]["error"]["code"] == "H22"
    )
print(
    "session: isolated roots, same-size replacement, reopen, pin, manifest, lock and malformed frames passed"
)
