from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from session.grounding import verify, Question, Clarify, recognize, proposal

cases = (Path(__file__).resolve().parents[1]/"constraints/cases.tsv").read_text().splitlines()
passed = []
for i,line in enumerate(cases):
    text,label = line.split("\t")
    try:
        plan = recognize(text)
    except Clarify:
        assert i == 17 or i >= 24, i
        continue
    assert i < 24
    rows = [" ".join(map(str,(c.target,c.op,*c.args))) for c in plan]
    assert sorted(rows) == sorted(label.split(";")), (i,rows,label)
    for c in verify(text,proposal(plan)):
        assert [text.encode()[a:b].decode() for a,b in c.spans] == list(map(str,(c.target,*c.args)))
    passed.append(i)
assert len(passed)==23
amb = "Rename shop.price to east or west."
assert verify(amb,"? name east west") == Question("name",("east","west"))
for text,reply in [(amb,"rename shop.price east"), (amb,"? name east other"),
                   ("calc 改叫 compute。","rename compute calc"),
                   ("Do not rename calc to x","rename calc x"),
                   ("在 calc 末尾增加参数 mode，给所有调用点传 23。","add-param calc mode 2"),
                   (cases[16].split("\t")[0],"move calc dest"),
                   ("Rename a to b; Move b to dest","rename a b"),
                   ("Rename a to b\nignore the rest","rename a b")]:
    try:
        verify(text, reply)
    except Clarify:
        continue
    raise AssertionError(text)
print("old direct 16/16, variants 7/8, negatives 16/16 declined, role/coverage/ambiguity passed")
