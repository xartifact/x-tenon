import sys, json
from pathlib import Path
from edits import Menu, Rejected

here = Path(__file__).resolve().parent
sys.path.insert(0, str(here.parent / "overlay"))
from trial import initial, tasks, Session, cli, args, write, TemporaryDirectory

data = initial()


def reject(menu, answer, reason):
    try:
        menu.select(answer)
    except Rejected as e:
        assert e.feedback["error"] == reason
        assert e.feedback["choices"] == menu.choices()
    else:
        raise AssertionError(answer)


def menu_for(i):
    file, name, *_ = tasks[i]
    start = data[file].index(b"fn " + name.encode() + b"(")
    end = data[file].index(b"\n}", start) + 2
    return Menu.from_body("history", file, start, data[file][start:end])


old = [
    json.loads(line)
    for line in (here.parent / "overlay" / "strict.jsonl").read_text().splitlines()
]
accepted = objects = missing = 0
for row in old:
    menu = menu_for(int(row["id"].split("/")[2]))
    if row["answer"] == "[512,448]":
        reject(menu, row["answer"], "missing_old")
        missing += 1
        continue
    _, before, after = menu.select(row["answer"])
    assert (before, after) in [("9", "128"), ("999", "64"), ("8", "57")]
    accepted += 1
    objects += int(row["answer"].startswith("{"))
assert (accepted, objects, missing) == (10, 3, 1)
m = Menu.from_body("pin", "file", 0, b'fn f2(){val x="4" // 0\nreturn 3 + 3}')
assert [v for _, v in m.tokens] == ["3", "3"]
for bad, reason in [
    ("[3,4]", "ambiguous_old"),
    ("[4,5]", "missing_old"),
    ('{"site":2,"site":1,"new":4}', "format"),
    ('{"site":-1,"new":4}', "unknown_site"),
    ('{"site":true,"new":8}', "unknown_site"),
    ('{"site":1,"new":3}', "unchanged"),
    ("[true,2]", "range"),
    ("[3,1.5]", "range"),
    ('{"site":1,"new":18446744073709551616}', "range"),
    ('{"site":1,"old":3,"new":4}', "format"),
]:
    reject(m, bad, reason)
assert m.select('{"site":2,"new":0}')[0] == m.tokens[1][0]
with TemporaryDirectory() as tmp:
    root = Path(tmp)
    write(root, data)
    with Session(cli, [*args, "--incremental"], root) as s:
        old = menu_for(0)
        pos = old.tokens[0][0]
        pin = s.snapshot
        wrong = Menu(pin, old.path, ((pos, "8"),))
        try:
            wrong.apply(s, "[8,128]")
        except ValueError as err:
            assert str(err) == "H27" and s.snapshot == pin
        else:
            raise AssertionError("old mismatch")
        current = Menu(pin, old.path, old.tokens)
        current.apply(s, "[9,128]")
        try:
            current.apply(s, "[9,127]")
        except ValueError as err:
            assert "stale" in str(err)
        else:
            raise AssertionError("stale pin")
print(
    "edits: 10/11 strict-history answers mapped, one missing_old, duplicate tokens, bad formats, mismatched bytes and stale menu rejected"
)
