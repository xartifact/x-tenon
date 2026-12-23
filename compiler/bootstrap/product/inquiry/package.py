"""Load the final kit without any source-tree imports."""
from pathlib import Path
import sys,tempfile
kit=Path(sys.argv[1]).resolve()
sys.path.insert(0,str(kit))
from session.inquiry import Inquiry
with tempfile.TemporaryDirectory() as tmp:
    files={"a":"module app import costs pub fn start()->U64{return costs.rate(5)}",
           "b":"module costs pub fn rate(x: U64)->U64{return x + 3}"}
    for name,text in files.items():
        (Path(tmp)/name).write_text(text)
    q=Inquiry(kit/"tenon",tmp,files,"app.start","Rename rate",trusted_sample=True)
    assert q.field()=="name" and q.prompt() is None
    q.answer("name","subtotal")
    d=q.preview()
    out=dict(q.approve(d["approvalId"],d))
    assert d["sampleEqual"] and d["sample"][0][0]==8
    assert out=={f:t.replace("rate(","subtotal(").encode() for f,t in files.items()}
    assert all((Path(tmp)/f).read_text()==t for f,t in files.items())
    print("kit: compiler target, name-only question, approval, two files delivered, native exit 8")
