import json,sys,tempfile
from pathlib import Path
from dataclasses import replace
from cases import make,CASES
from domain import report
from session.decisions import Decision,balanced,questions

def reject(fn):
    try:
        fn()
    except ValueError:
        return
    raise AssertionError("expected rejection")


# Independent business oracle, no compilation or policy code.
def expected(i):
    if i==0:
        return [tuple([6]*j+[0]*(5-j)+[9]) for j in range(5)]
    if i==1:
        return [(12,4,5,6,16),(3,12,5,6,15),(3,4,12,6,7),(3,4,5,12,7)]
    if i==2:
        return [(x,10-x,10) for x in (2,3,4,6,7,8)]
    return [(20,6,6,6,30),(20,12,12,12,30),(20,20,6,6,30),
            (20,20,12,12,30),(20,20,20,6,30),(20,20,20,12,30)]


archive=list(map(json.loads,(Path(__file__).parent/"domains.jsonl").read_text().splitlines()))
for i,case in enumerate(CASES):
    with tempfile.TemporaryDirectory() as tmp:
        root=Path(tmp)
        d=make(i,root,sys.argv[1])
        assert json.loads(json.dumps(report(i,d)))==archive[i]
        assert [c.values for c in d.candidates]==expected(i)
        assert d.excluded[-1][1]=="H25"
        assert len(d.excluded)==(3 if i==2 else 2)
        for c in d.candidates:
            assert c.values!=d.original.values
            s=Decision(d,case[0])
            reject(s.preview)
            reject(lambda:s.ask(0,63))
            while len(s.rows())>1:
                a,b=balanced(s.rows())
                q=s.ask(a,b)
                reject(lambda:s.ask(a,b))
                reject(lambda:s.answer(q["id"],None))
                reject(lambda:s.answer("wrong",True))
                old=len(s.rows())
                assert 0<s.answer(q["id"],c.values[a]<=b)<old
                reject(lambda:s.answer(q["id"],True))
            doc=s.preview()
            assert tuple(x["after"] for x in doc["observations"])==c.values
            if i==2:
                assert len(doc["changedFiles"])==2
            assert s.approve(doc["approvalId"],doc)==c.files
            reject(lambda:s.approve(doc["approvalId"],doc))
        single=replace(d,candidates=d.candidates[:1])
        s=Decision(single,case[0])
        doc=s.preview()
        doc["observations"][0]["after"]=99
        reject(lambda:s.approve(doc["approvalId"],doc))
        a,b=d.candidates[:2]
        tied=replace(d,candidates=(a,replace(b,values=a.values)))
        s=Decision(tied,case[0])
        assert not questions(s.rows())
        reject(s.preview)
        reject(lambda:Decision(replace(d,candidates=()),case[0]))
        s=Decision(single,case[0])
        doc=s.preview()
        (root/"app").write_bytes((root/"app").read_bytes()+b" ")
        reject(lambda:s.approve(doc["approvalId"],doc))
        print(i,len(d.candidates),"behavior profiles: oracle, evidence, stale/tampered/indistinguishable rejection passed")
