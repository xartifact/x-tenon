import sys,tempfile
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent.parent))
from session.inquiry import inspect, Clarify
from session.preview import materialize
from bundles.cases import source,shadow
cli=str(Path(sys.argv[1]).resolve())

def reject(f):
    try:
        f()
    except ValueError:
        return
    raise AssertionError("unexpected acceptance")

with tempfile.TemporaryDirectory() as d:
    root=Path(d)
    def load(src):
        materialize(root,tuple((f,t.encode()) for f,t in src.items()))
    def facts(text):
        return inspect(cli,root,list(source),"app.start",text)
    load(source)
    full=facts("Rename price to subtotal")
    assert full.missing==() and full.value("target")=="shop.price"
    assert facts("Rename shop.price").missing==("name",)
    assert facts("Move shop.price to fees and rename it to billLine").missing==()
    assert facts("Rename shop.price to one or two").missing==("name",)
    reject(lambda:facts("Don't rename shop.price to total"))
    reject(lambda:facts("Rename missing.price to abc"))
    reject(lambda:facts("Rename shop.idle and move it to fees"))
    load(shadow)
    ambiguous=facts("Rename price to subtotal")
    assert ambiguous.missing==("target",) and len(ambiguous.choices)==2
    exact=facts("把 shop.price 改名为 netCost。")
    assert exact.missing==()
    for k,a,b in exact.evidence:
        assert exact.text.encode()[a:b].decode()==exact.value(k)
    print("facts: compiler-confirmed unique, ambiguous and qualified targets, operation availability, UTF-8 spans")

from session.inquiry import Inquiry
with tempfile.TemporaryDirectory() as d:
    root=Path(d)
    load(shadow)
    def start(text):
        return Inquiry(cli,root,list(source),"app.start",text)
    x=start("Rename price to subtotal")
    assert x.field()=="target" and x.prompt() is None
    reject(lambda:x.suggest("shop.price"))
    reject(lambda:x.answer("name","other"))
    reject(lambda:x.answer("target","app.price"))
    x.answer("target","shop.price")
    doc=x.preview()
    assert b"shop.subtotal" in dict(x.approve(doc["approvalId"],doc))["main"]
    reject(lambda:x.approve(doc["approvalId"],doc))
    x=start("Rename shop.price to subtotal or net")
    assert x.prompt() is None
    reject(lambda:x.preview())
    x.answer("name","net")
    doc=x.preview()
    doc["facts"]["answers"][0][2]="subtotal"
    reject(lambda:x.approve(doc["approvalId"],doc))
    x=start("Please rename shop.price. I prefer `newCost` for readability.")
    assert x.prompt()
    reject(lambda:x.suggest("invented"))
    assert not x.prompt()
    reject(lambda:x.preview())
    x=start("Please rename shop.price. I prefer `newCost` for readability.")
    x.suggest("newCost")
    reject(lambda:x.suggest("newCost"))
    doc=x.preview()
    assert doc["facts"]["answers"]==[["agent","name","newCost"]]
    x.reject()
    reject(lambda:x.approve(doc["approvalId"],doc))
    x=start("Move shop.price to fees and rename it to billLine")
    assert x.field() is None and x.prompt() is None
    assert len(x.preview()["changes"])==3
    x=start("Rename shop.price")
    (root/"rates").write_text(shadow["rates"]+" ")
    reject(lambda:x.answer("name","newPrice"))
    load(shadow)
    reject(lambda:x.answer("name","newPrice"))
    print("inquiry: one field, no invented values, alternatives user-only, stale and tampered approval rejected")
