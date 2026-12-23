"""Observe entry counts on the exact accepted MS-085 trace. Wrap a private kit only."""
from pathlib import Path
import json,sys,shutil,tempfile,subprocess
base=Path(__file__).resolve().parents[1]/'delta'
requests=list(map(json.loads,(base/'requests.jsonl').read_text().splitlines()))
responses=list(map(json.loads,(base/'responses.jsonl').read_text().splitlines()))
with tempfile.TemporaryDirectory() as tmp:
    kit=Path(tmp)/'kit'
    shutil.copytree(sys.argv[1],kit)
    events=kit/'events'
    events.touch()
    for name in ['frontend','checked','plan','compact','tenon','impact','audit','contract','decision']:
        cmd=kit/name
        cmd.rename(kit/(name+'.real'))
        cmd.write_text('''#!/bin/bash
set -eu
here=$(dirname "$0")
printf '%s %s\\n' "${0##*/}" "$1" >>"$here/events"
exec "$0.real" "$@"
''')
        cmd.chmod(0o755)
    cli=kit/'tenon-contract'
    files=[base/f for f in ('shop.contract','rules.ten','limits.ten')]
    p=subprocess.Popen([cli,'--incremental',*files],stdin=subprocess.PIPE,stdout=subprocess.PIPE)
    runs=checks=0
    try:
        for i,(q,expected) in enumerate(zip([None]+requests,responses)):
            if q is not None and ('error' in expected or q['op']=='status'): continue
            events.write_bytes(b'')
            if q:
                p.stdin.write((json.dumps(q)+'\n').encode())
                p.stdin.flush()
            actual=json.loads(p.stdout.readline())
            assert actual==expected,(actual,expected)
            names=[line.split()[0] for line in events.read_text().splitlines()]
            changed=int(actual['revision']!=12)
            active=int(bool(actual['plan']['evaluated']))
            assert names.count('frontend')==names.count('checked')==names.count('decision')==changed, names
            assert names.count('compact')==active, names
            assert not set(names).intersection(['tenon','impact','audit']),names
            assert 'contract subset' not in events.read_text()
            checks+=changed
            runs+=active
        assert (checks,runs)==(11,7)
        bad=files[0].read_text().replace('ceiling = rules.accept(result)','ceiling = ceiling')
        p.stdin.write((json.dumps(dict(op='edit',base=12,files={0:bad}))+'\n').encode())
        p.stdin.flush()
        assert json.loads(p.stdout.readline())==dict(error='plan',revision=12)
        p.stdin.write(b'{"op":"status"}\n')
        p.stdin.flush()
        assert json.loads(p.stdout.readline())==responses[-1]
    finally:
        p.stdin.close()
        assert p.wait(timeout=10)==0
    # A masked-out predicate really must not run, even when it would trap.
    badfile=kit/'bad'
    badfile.write_text(bad)
    assert subprocess.run([cli,'--json',badfile,*files[1:]],capture_output=True).returncode!=0
    badfile.write_text('module m pub fn value(n: U64)->U64 {return n}')
    decl=kit/'declaration'
    decl.write_text('module policy import m decision {choose n = [0]; observe result = m.value(n); require okx = result == 0; require trap = result - 1 == 0;}')
    dest=kit/'review'
    subprocess.run([kit/'tenon-explore','--inspect',dest,decl,badfile],check=True)
    exe=kit/'prog'
    subprocess.run(['/usr/bin/clang','-std=c11','-O1',dest/'policy.c','-o',exe],check=True)
    assert subprocess.check_output([exe,'10'])==b'choose.n=0\tobserve.result=0\trequire.okx=true\ttrue\n'
    assert subprocess.run([exe,'11'],capture_output=True).returncode==70
print('12 accepted revisions: 11 frontend invocations, 11 journal readers, 7 execution summaries, zero legacy passes; self-read rollback and selective trap passed')
