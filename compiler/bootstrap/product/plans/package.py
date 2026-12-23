"""Load the review adapter exclusively from an unpacked distribution."""
from pathlib import Path
import sys,tempfile
kit=Path(sys.argv[1]).resolve()
sys.path.insert(0,str(kit))
from session.approval import Review

with tempfile.TemporaryDirectory() as d:
    root=Path(d)
    src={"main":"module app import shop pub fn start()->U64{return shop.price(4)}",
         "store":"module shop pub fn price(n: U64)->U64{return n + 6}"}
    for f,data in src.items():
        (root/f).write_text(data)
    review=Review(kit/"tenon",root,list(src),"app.start",trusted_sample=True)
    try:
        review.propose("Rename shop.price to chosen","rename shop.price other")
    except ValueError:
        pass
    else:
        raise AssertionError("conflicting name")
    doc=review.propose("Rename shop.price to chosen","rename shop.price chosen")
    assert doc["sampleEqual"] and doc["sample"][0][0]==10
    assert dict(review.approve(doc["approvalId"],doc))=={k:v.replace("price(","chosen(").encode() for k,v in src.items()}
    assert all((root/f).read_text()==data for f,data in src.items())
    print("packaged Review: rejected wrong name, approved two files, native exit 10, project unchanged")
