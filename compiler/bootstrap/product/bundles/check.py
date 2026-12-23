from pathlib import Path
import tempfile,sys
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from session.client import Session
from session.preview import materialize
from plans.cases import source

cli=str(Path(sys.argv[1]).resolve())
def reject(fn):
    try:
        fn()
    except ValueError:
        return
    raise AssertionError("unexpected acceptance")

with tempfile.TemporaryDirectory() as tmp:
    root=Path(tmp)
    files=tuple((n,t.encode()) for n,t in source.items())
    materialize(root,files)
    for flags in ([],["--incremental"]):
        with Session(cli,[*source,"--entry","app.start",*flags],tmp) as s:
            rev=s.snapshot
            menu=s.choices(["shop.price"],expected=rev)
            def bundle(args):
                return s.send("migration "+rev+" "+args)
            plan=bundle("shop.price fees billItem")
            assert plan["steps"]==[dict(op="rename",value="billItem"),dict(op="move",value="fees")]
            assert plan["target"]=="shop.price" and plan["declaration"]>0 and plan["snapshot"]==rev
            for args in ["shop.price fees other","shop.price shop billItem","fees.price shop x",
                         "price fees x","shop.price missing billItem","shop.price fees price",
                         "shop.price fees x;","shop.price fees x y","shop.idle fees billItem"]:
                reject(lambda:bundle(args))
            assert s.contents(expected=rev)==files
            ids={m["op"]:m["id"] for m in menu}
            s.pick([(ids["move"],"fees"),(ids["rename"],"billItem")],expected=rev)
            assert s.snapshot==plan["result"]
            assert dict(s.contents(expected=s.snapshot))["main"].count(b"fees.billItem(")==2
        assert all((root/n).read_bytes()==b for n,b in files)
print("migration: dry run, same declaration, dependency order, collision, original menu, both modes")

from session.migration import MigrationReview,parse_goal
from plans.cases import cases
with tempfile.TemporaryDirectory() as tmp:
    root=Path(tmp)
    materialize(root,files)
    review=MigrationReview(cli,root,list(source),"app.start",trusted_sample=True)
    request=cases[1][0]
    answer="shop.price fees.billItem"
    d=review.propose(request,answer)
    assert d["sampleEqual"] and d["sample"][0][0]==25
    for bad in ("fees.price fees.billItem","shop.price fees.billItems","shop.price shop.billItem",
                "shop.price fees.billItem;rename fees.other extra","?"):
        reject(lambda:review.propose(request,bad))
    reject(lambda:review.approve(d["approvalId"],d))
    for raw in ("Do not "+request,request+" or other","Rename shop.price to x or y.",
                "Rename shop.price to price.","Move shop.price to fees and rename it to price."):
        reject(lambda:parse_goal(raw))
    reject(lambda:review.propose("I want shop.price to go by compute now","shop.price calculate"))
    rename=review.propose("I want shop.price to go by compute now","shop.price compute")
    assert len(rename["changes"])==2
    for raw in (request,"将 shop.price 改名为 billItem，再移到 fees。",
                "Relocate shop.price to fees under the new name billItem with all callers migrated."):
        d=review.propose(raw,answer)
        assert d["intent"]["candidate"]["target"]=="shop.price"
        a,b=d["intent"]["fields"]["name"]
        assert raw.encode()[a:b]==b"billItem"
        output=review.approve(d["approvalId"],d)
        assert dict(output)["main"].count(b"fees.billItem(")==2
        reject(lambda:review.approve(d["approvalId"],d))
    assert all((root/n).read_bytes()==b for n,b in files)
print("source roles: stale menu, wrong name, destination, original identity, multilingual review passed")

# The destination also owns a price. An intermediate spelling must not capture it.
with tempfile.TemporaryDirectory() as tmp:
    root=Path(tmp)
    src=dict(source)
    src["rates"]+=" pub fn price(n: U64)->U64{return n + 1}"
    src["main"]=src["main"].replace("shop.price(9)","fees.price(9)")
    materialize(root,tuple((k,v.encode()) for k,v in src.items()))
    for order in (list(src),list(reversed(src))):
        r=MigrationReview(cli,root,order,"app.start")
        reject(lambda:r.propose(request,"fees.price fees.billItem"))
        d=r.propose(request,answer)
        d["intent"]["candidate"]["declaration"]+=1
        reject(lambda:r.approve(d["approvalId"],d))
        doc=r.propose(request,answer)
        out=dict(r.approve(doc["approvalId"],doc))
        assert b"fees.billItem(4) + fees.price(9)" in out["main"]
        assert out["rates"].startswith(src["rates"].encode())
    (root/"main").write_text(source["main"].replace(" import fees",""))
    reject(lambda:r.propose(request,answer))
print("same-name isolation, file order, proof tampering and unavailable import verified")

# Declaration coordinates belong to the snapshot. Re-resolve the original
# qualified name after a length-changing edit instead of reusing its offset.
with tempfile.TemporaryDirectory() as tmp:
    root=Path(tmp)
    materialize(root,files)
    with Session(cli,[*source,"--entry","app.start","--incremental"],tmp) as s:
        def offer():
            return s.send(f"migration {s.snapshot} shop.price fees billItem")
        original=offer()
        s.patch("store",0,0,"   ",expected=s.snapshot)
        current=offer()
        assert current["declaration"]==original["declaration"]+3
        assert current["snapshot"]!=original["snapshot"] and current["result"]!=original["result"]
        request=s.bind("Rename shop.price to billItem; Move shop.price to fees",expected=s.snapshot)
        request.submit(" ".join(map(str,request._selections())))
        assert s.snapshot==current["result"]
        assert dict(s.contents(expected=s.snapshot))["main"].count(b"fees.billItem(")==2
    with Session(cli,[*source,"--entry","app.start"],tmp) as s:
        try:
            s.send(f"migration {current['snapshot']} shop.price fees billItem")
        except RuntimeError as e:
            assert "H22" in str(e)
        else:
            raise AssertionError("stale snapshot")
print("re-resolved after offset shift, fresh result committed, stale snapshot rejected")
