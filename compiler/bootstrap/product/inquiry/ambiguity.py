"""Supplemental challenge. Compare recorded and current rules without a model."""
import sys,tempfile
from pathlib import Path
from collect import here,project,materialize,Inquiry,Clarify
from types import ModuleType
# Run the archived host in the same package namespace for relative imports.
old=ModuleType("session.measured")
old.__package__="session"
sys.modules[old.__name__]=old
exec(compile((here/"measured.py.txt").read_text(),"measured.py.txt","exec"),old.__dict__)
cli=str(Path(sys.argv[1]).resolve())
with tempfile.TemporaryDirectory() as tmp:
    root=Path(tmp)
    text="fix: rename tonumbatype function to conform"
    src=project("tonumbatype")
    materialize(root,tuple((f,t.encode()) for f,t in src.items()))
    args=(cli,tmp,list(src),"app.start",text)
    first=old.Inquiry(*args,trusted_sample=True)
    assert first.facts.value("name")=="conform"
    assert first.preview()["sampleEqual"]
    first.reject()
    print("old: conform passed the sample but differs from the merged name")
    q=Inquiry(*args,trusted_sample=True)
    assert q.field()=="name" and q.prompt() is None
    try:
        q.suggest("conform")
    except Clarify:
        pass
    else:
        raise AssertionError("unsupported proposal accepted")
    q.answer("name","to_numbatype")
    doc=q.preview()
    assert doc["sampleEqual"] and doc["facts"]["answers"]==[["user","name","to_numbatype"]]
    assert b"core.to_numbatype(" in dict(q.approve(doc["approvalId"],doc))["app"]
    print("current: asks for name, accepts explicit follow-up, exit 19 unchanged")
    for original,title in [("hello_pubsub","Rename maps function to something better"),
                           ("compute_coherence_values","renamed a function to be more descriptive")]:
        src=project(original)
        materialize(root,tuple((f,t.encode()) for f,t in src.items()))
        try:
            Inquiry(cli,tmp,list(src),"app.start",title)
        except Clarify:
            continue
        raise AssertionError("missing target guessed")
    print("two missing targets declined")
