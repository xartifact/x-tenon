import sys,tempfile
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from session.preview import preview, materialize, inputs
from session.client import Session
from general.check import original,goal
cli = str(Path(sys.argv[1]).resolve())

def reject(fn):
    try:
        fn()
    except ValueError:
        return
    raise AssertionError("unexpected success")

with tempfile.TemporaryDirectory() as d:
    root = Path(d).resolve()
    source = tuple((k,v.encode()) for k,v in original.items())
    materialize(root,source)
    args = (cli,root,list(original),"app.start")
    with Session(cli,[*original,"--entry","app.start"],root) as s:
        assert s.contents(expected=s.snapshot)==source
        reject(lambda:s.send("contents "+"0"*64))
        assert s.contents(expected=s.snapshot)==source
    plan = preview(*args,"Review a five-operation change.",
        "add-param lib.calc mode 7;extract lib.calc plusThree;rename lib.calc compute;swap lib.diff 1 2;move lib.fee dest",
        trusted_sample=True)
    assert dict(plan.after)=={k:v.encode() for k,v in goal.items()}
    r=plan.report()
    assert r["sampleEqual"] and r["sample"][0][0]==20 and len(r["changes"])==3
    assert preview(*args,"Rename this","rename lib.calc newCalc").report()["sample"] is None
    for answer in ["?","rename lib.calc fee","move lib.calc ../other","rename lib.calc x;","swap lib.diff 2 1"]:
        reject(lambda:preview(*args,"test",answer))
    reject(lambda:inputs(root,["../other"]))
    assert inputs(root,list(original))==source
    print("preview: five operations, exact files, cold C, exit 20, no project writes")

from session.approval import Review
import copy
with tempfile.TemporaryDirectory() as d:
    root = Path(d).resolve()
    materialize(root,source)
    review = Review(cli,root,original,"app.start")
    def offer():
        return review.propose("换成 compute", "rename lib.calc compute")
    def yes(doc):
        return review.approve(doc["approvalId"],doc)
    first = offer()
    review.reject()
    reject(lambda:yes(first))
    assert first["approvalId"]!=offer()["approvalId"]
    reject(lambda:yes(first))
    old = offer()
    reject(lambda:review.propose("cancel","?"))
    reject(lambda:yes(old))
    for key in ("operations","request","changes","sample","snapshots","compiler"):
        current=offer()
        changed=copy.deepcopy(current)
        changed[key]=None if key!="sample" else []
        reject(lambda:yes(changed))
        reject(lambda:yes(current))
    current=offer()
    (root/"dest").write_text(original["dest"]+" ")
    reject(lambda:yes(current))
    materialize(root,source)
    reject(lambda:yes(current))
    old = offer()
    revised = review.propose("改为 quote","rename lib.calc quote")
    assert revised["approvalId"]!=old["approvalId"]
    delivered = yes(revised)
    assert dict(delivered)["app"]==original["app"].replace("calc(","quote(").encode()
    reject(lambda:yes(revised))
    assert inputs(root,list(original))==source
    print("approval: reject, revision, tampering, stale disk, single use, immutable delivery")

# A compiler can preserve output while misunderstanding the requested API.
# Proof of a sample result must not serve as approval of an arbitrary name.
with tempfile.TemporaryDirectory() as d:
    root=Path(d).resolve()
    materialize(root,source)
    r=Review(cli,root,original,"app.start",trusted_sample=True)
    reject(lambda:r.propose("Rename lib.calc to compute","rename lib.calc calculate"))
    reject(lambda:r.propose("Rename lib.calc to compute or calculate.","rename lib.calc calculate"))
    reject(lambda:r.propose("Add U64 parameter zone to lib.calc with argument 37","add-param lib.calc zone 38"))
    reject(lambda:r.propose("Rename lib.calc to compute","rename lib.fee compute"))
    wrong=r.propose("I want lib.calc to go by compute now","rename lib.calc calculate")
    assert wrong["sampleEqual"] and wrong["operations"][0]["args"]==["calculate"]
    assert wrong["requiresApproval"]
    r.reject()
    reject(lambda:r.approve(wrong["approvalId"],wrong))
    right=r.propose("Rename lib.calc to compute","rename lib.calc compute")
    assert right["sample"]==wrong["sample"] and right["snapshots"][1]!=wrong["snapshots"][1]
    assert right["operations"][0]["args"]==["compute"]
    delivered=r.approve(right["approvalId"],right)
    assert dict(delivered)["lib"]==original["lib"].replace("calc(","compute(").encode()
    assert inputs(root,list(original))==source
    print("counterexample: wrong API name passed native sample, rejected review prevented delivery")

# Altered CLI bytes and approvals from a different review must both fail closed.
with tempfile.TemporaryDirectory() as d:
    import shutil
    temp=Path(d).resolve()
    root=temp/"source"
    materialize(root,source)
    app=shutil.copy2(cli,temp/"compiler")
    a,b=[Review(app,root,original,"app.start") for _ in range(2)]
    x,y=[r.propose("Rename lib.calc to compute","rename lib.calc compute") for r in (a,b)]
    assert x["approvalId"]!=y["approvalId"]
    reject(lambda:a.approve(y["approvalId"],y))
    app.write_bytes(b"replacement")
    reject(lambda:b.approve(y["approvalId"],y))
    print("cross-review replay and changed compiler declined")
