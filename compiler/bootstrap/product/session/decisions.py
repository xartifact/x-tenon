"""Finite, trusted candidate domains for behavior-changing reviews."""
from dataclasses import dataclass
from pathlib import Path
import subprocess
import tempfile

from .client import Session
from .preview import inputs,materialize,sha


@dataclass(frozen=True)
class Candidate:
    files: tuple
    snapshot: str
    generated: str
    values: tuple


@dataclass(frozen=True)
class Domain:
    cli: str
    tool: str
    root: Path
    entry: str
    probes: tuple
    rules: tuple
    original: Candidate
    candidates: tuple
    excluded: tuple


def _measure(cli,files,entry,probes):
    with tempfile.TemporaryDirectory() as tmp:
        base=Path(tmp)
        work=base/"project"
        materialize(work,files)
        names=[k for k,_ in files]
        with Session(cli,[*names,"--entry",entry],work) as cold:
            rev=cold.snapshot
            if cold.contents(expected=rev)!=files:
                raise ValueError("cold source mismatch")
        subprocess.run([cli,"emit",*names,"--entry",entry,"-o",base/"emit.c"],cwd=work,check=True,timeout=60)
        values=[]
        exe=base/"program"
        subprocess.run([cli,"build",*names,"--entry",entry,"-o",exe],cwd=work,check=True,timeout=60)
        for probe,_ in probes:
            p=subprocess.run([exe,probe],input=b"",capture_output=True,timeout=5,cwd=work)
            if not 0<=p.returncode<=63 or p.stdout or p.stderr:
                raise ValueError("probe must be a silent 0..63 result")
            values.append(p.returncode)
        if inputs(work.resolve(),names)!=files:
            raise ValueError("probe wrote to project")
        return Candidate(files,rev,sha((base/"emit.c").read_bytes()),tuple(values))


def evaluate(cli,root,names,entry,edits,probes,rules,*,trusted=False):
    """Host-supplied edits and checks only. Native programs run without a sandbox."""
    if trusted is not True:
        raise ValueError("requires trusted native fixtures")
    cli=str(Path(cli).resolve())
    root=Path(root).resolve()
    tool=sha(Path(cli).read_bytes())
    names=tuple(names)
    files=inputs(root,names)
    edits=tuple(edits)
    probes=tuple((fn,label) for fn,label in probes)
    rules=tuple(rules)
    if not 1<=len(edits)<=32 or not 1<=len(probes)<=12 or len(set(p[0] for p in probes))!=len(probes):
        raise ValueError("invalid domain size or duplicate probe")
    original=_measure(cli,files,entry,probes)
    accepted=[]
    excluded=[]
    for index,change in enumerate(edits):
        with tempfile.TemporaryDirectory() as tmp:
            materialize(Path(tmp),files)
            with Session(cli,[*names,"--entry",entry,"--incremental"],tmp) as session:
                if session.snapshot!=original.snapshot:
                    raise ValueError("inconsistent baseline")
                try:
                    response=session.transaction(change,expected=original.snapshot)
                except ValueError as exc:
                    if session.contents(expected=original.snapshot)!=files:
                        raise ValueError("failed transaction leaked")
                    excluded.append((index,str(exc)))
                    continue
                draft=session.contents(expected=session.snapshot)
            candidate=_measure(cli,draft,entry,probes)
            if (candidate.snapshot,candidate.generated)!=(response["snapshot"],response["cSha256"]):
                raise ValueError("incremental and cold results disagree")
            failed=[label for label,test in rules if not test(original.values,candidate.values)]
            if failed:
                excluded.append((index,tuple(failed)))
            elif candidate==original or candidate in accepted:
                excluded.append((index,"unchanged or duplicate"))
            else:
                accepted.append(candidate)
    if sha(Path(cli).read_bytes())!=tool or inputs(root,names)!=files:
        raise ValueError("stale evaluation")
    return Domain(cli,tool,root,entry,probes,tuple(k for k,_ in rules),original,tuple(accepted),tuple(excluded))


from .approval import encode
import difflib
import json
import secrets


def questions(rows):
    """All nontrivial binary partitions expressible by one observable threshold."""
    return [(i,t) for i,col in enumerate(zip(*rows)) for t in sorted(set(col))[:-1]]


def split(rows,q):
    i,t=q
    return tuple(row[i]<=t for row in rows)


def balanced(rows):
    def rank(q):
        yes=sum(split(rows,q))
        return max(yes,len(rows)-yes),q
    return min(questions(rows),key=rank,default=None)


class Decision:
    """Only the host may answer questions and authorize the reviewed bytes."""
    def __init__(self,domain,request):
        if not domain.candidates:
            raise ValueError("no viable behavior")
        self._domain=domain
        self._request=request
        self._remaining=domain.candidates
        self._history=[]
        self._question=None
        self._pending=None
        self._closed=False

    def reject(self):
        self._closed=True
        self._question=self._pending=None

    def _check(self):
        d=self._domain
        if self._closed:
            raise ValueError("closed review")
        if (sha(Path(d.cli).read_bytes())!=d.tool or
                inputs(d.root,[k for k,_ in d.original.files])!=d.original.files):
            self.reject()
            raise ValueError("stale domain")

    def rows(self):
        return tuple(c.values for c in self._remaining)

    def ask(self,metric,limit):
        self._check()
        if self._question is not None or type(metric)!=int or type(limit)!=int:
            raise ValueError("invalid or outstanding question")
        if (metric,limit) not in questions(self.rows()):
            raise ValueError("question cannot discriminate or is outside the observed range")
        label=self._domain.probes[metric][1]
        token=secrets.token_hex(16)
        self._question=token,metric,limit
        return dict(id=token,text=f"{label}是否不超过 {limit}？")

    def answer(self,question_id,value):
        self._check()
        if self._question is None or self._question[0]!=question_id or type(value)!=bool:
            raise ValueError("explicit yes/no required for the current question")
        _,i,t=self._question
        self._question=None
        self._history.append((i,t,value))
        self._remaining=tuple(c for c in self._remaining if (c.values[i]<=t)==value)
        return len(self._remaining)

    def preview(self):
        self._check()
        if len(self._remaining)!=1:
            raise ValueError("unresolved behavior; add an observation or reject")
        d=self._domain
        c,=self._remaining
        changes=[]
        for (f,a),(g,b) in zip(d.original.files,c.files):
            if f!=g:
                raise ValueError("inconsistent file set")
            if a!=b:
                delta=difflib.unified_diff(a.decode().splitlines(True),b.decode().splitlines(True),fromfile=f,tofile=f)
                changes.append(dict(file=f,before=sha(a),after=sha(b),diff=list(delta)))
        doc=dict(schema="tenon.behavior/0.2",request=self._request,entry=d.entry,compiler=d.tool,
                 baseline=d.original.snapshot,target=c.snapshot,coldC=[d.original.generated,c.generated],
                 checks=d.rules,changedFiles=changes,nonce=secrets.token_hex(16),
                 answers=[(d.probes[i][1],"<=",t,v) for i,t,v in self._history],
                 observations=[dict(argument=p,label=l,before=a,after=b)
                               for (p,l),a,b in zip(d.probes,d.original.values,c.values)])
        key=sha(encode(doc))
        doc["approvalId"]=key
        encoded=encode(doc)
        self._pending=(key,encoded,c.files)
        return json.loads(encoded)

    def approve(self,key,displayed):
        self._check()
        pending=self._pending
        self.reject()
        if not pending or pending[:2]!=(key,encode(displayed)):
            raise ValueError("explicit approval of current behavior required")
        return pending[2]
