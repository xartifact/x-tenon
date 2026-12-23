"""Compile a proposed edit in disposable sessions. A preview grants no permission."""
from dataclasses import dataclass
import difflib
import hashlib
import re
from pathlib import Path
import subprocess
import tempfile

from .client import Session
from .constraints import Clarify, extract
from .grounding import apply_verified, render, proposal


def sha(data):
    return hashlib.sha256(data).hexdigest()


def operations(answer):
    if not isinstance(answer,str) or len(answer)>8191 or not answer.strip() or answer.strip()=="?":
        raise Clarify("need a concrete proposal")
    rows = [r.split(" ") for r in answer.strip().split(";")]
    for row in rows:
        if len(row)!={"rename":3,"move":3,"extract":3,"add-param":4,"swap":4}.get(row[0]):
            raise Clarify("invalid operation or arity")
        if not all(re.fullmatch(r"[a-zA-Z0-9_.-]+", v) for v in row[1:]):
            raise Clarify("invalid field")
    canonical = "; ".join(map(render,rows))
    actions = extract(canonical)
    if proposal(actions)!=answer.strip():
        raise Clarify("noncanonical fields")
    return canonical,actions


def inputs(root, names):
    if not names or len(set(names))!=len(names):
        raise ValueError("missing or duplicate files")
    result = []
    for name in names:
        if not re.fullmatch(r"[a-zA-Z0-9_][a-zA-Z0-9_./-]*",name) or any(
            part in ("",".","..") for part in name.split("/")
        ):
            raise ValueError("invalid relative project path")
        p = root/name
        if p.resolve()!=p or not p.is_file():
            raise ValueError("expected regular project file")
        result.append((name,p.read_bytes()))
    return tuple(result)


def materialize(directory, files):
    for name,data in files:
        path = directory/name
        path.parent.mkdir(parents=True,exist_ok=True)
        path.write_bytes(data)


def observe(cli,args,root,artifact):
    subprocess.run([cli,"build",*args,"-o",artifact],cwd=root,check=True,timeout=60)
    result = subprocess.run([artifact],cwd=root,input=b"",capture_output=True,timeout=5)
    if result.returncode<0:
        raise ValueError("abnormal sample termination")
    return (result.returncode,sha(result.stdout),sha(result.stderr))


@dataclass(frozen=True)
class Preview:
    entry: str
    request: str
    actions: tuple
    before: tuple
    after: tuple
    snapshots: tuple
    generated: tuple
    observations: tuple

    def report(self):
        changes = []
        for (name,old),(path,new) in zip(self.before,self.after):
            if name!=path:
                raise ValueError("file order changed")
            if old!=new:
                diff = list(difflib.unified_diff(old.decode().splitlines(True),new.decode().splitlines(True),
                                                 fromfile=name,tofile=name))
                changes.append(dict(file=name,before=sha(old),after=sha(new),diff=diff))
        return dict(schema="tenon.preview/0.2",entry=self.entry,request=self.request,
                    operations=[dict(target=t,op=op,args=args) for t,op,args in self.actions],
                    files=[(name,sha(data)) for name,data in self.before],changes=changes,
                    snapshots=self.snapshots,coldC=self.generated,coldMatchesOverlay=True,
                    sample=self.observations or None,
                    sampleEqual=self.observations[0]==self.observations[1] if self.observations else None,
                    requiresApproval=True)


def preview(cli,root,names,entry,text,answer,*,trusted_sample=False):
    """Run the no-argument entry only for explicitly trusted test projects."""
    if not isinstance(text,str) or not text.strip() or len(text.encode())>8191:
        raise Clarify("invalid request")
    canonical,actions = operations(answer)
    cli = str(Path(cli).resolve())
    before = inputs(Path(root).resolve(),names)
    args = [*names,"--entry",entry]
    with tempfile.TemporaryDirectory() as temp:
        base = Path(temp).resolve()
        a,b = base/"before",base/"after"
        materialize(a,before)
        with Session(cli,args+["--incremental"],a) as session:
            old = session.snapshot
            if session.contents(expected=old)!=before:
                raise ValueError("unexpected initial contents")
            applied = apply_verified(session.bind(canonical,expected=old))
            target = session.snapshot
            after = session.contents(expected=target)
        if before==after:
            raise Clarify("no change")
        materialize(b,after)
        with Session(cli,args,b) as cold:
            if cold.snapshot!=target or cold.contents(expected=target)!=after:
                raise ValueError("cold snapshot mismatch")
        generated,observations = [],[]
        for i,directory in enumerate((a,b)):
            out = base/f"emit{i}.c"
            subprocess.run([cli,"emit",*args,"-o",out],cwd=directory,check=True,timeout=60)
            generated.append(sha(out.read_bytes()))
            if trusted_sample:
                observations.append(observe(cli,args,directory,base/f"run{i}"))
            if inputs(directory,names)!=(before if i==0 else after):
                raise ValueError("sample modified inputs")
        if generated[1]!=applied["cSha256"]:
            raise ValueError("cold C differs from incremental output")
        return Preview(entry,text,tuple((x.target,x.op,x.args) for x in actions),before,after,
                       (old,target),tuple(generated),tuple(observations))
