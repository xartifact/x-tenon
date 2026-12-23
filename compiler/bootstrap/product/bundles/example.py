"""Emit a disposable review document, without authorizing delivery."""
from pathlib import Path
import json,sys,tempfile
from cases import jobs
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from session.migration import MigrationReview
from session.preview import materialize
src,request=jobs[3]
with tempfile.TemporaryDirectory() as tmp:
    materialize(Path(tmp),tuple((f,t.encode()) for f,t in src.items()))
    reviewer=MigrationReview(sys.argv[1],tmp,src,"app.start",trusted_sample=True)
    doc=reviewer.propose(request,"shop.price fees.listedTotal")
    reviewer.reject()
    print(json.dumps(doc,ensure_ascii=False,indent=2))
