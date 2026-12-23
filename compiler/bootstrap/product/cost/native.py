"""Compile exactly the same six changed policies, alternating flag order."""
from pathlib import Path
import json,sys,subprocess,tempfile,time,statistics
kit=Path(sys.argv[1]).resolve()
data=Path(__file__).resolve().parents[1]/'delta'
initial=[(data/name).read_bytes() for name in ('shop.contract','rules.ten','limits.ten')]
def read(name):
    return list(map(json.loads,(data/name).read_text().splitlines()))
def call(*args):
    start=time.perf_counter_ns()
    result=subprocess.check_output(args,timeout=15)
    return (time.perf_counter_ns()-start)/1e6,result
body='--body' in sys.argv
samples=[]
with tempfile.TemporaryDirectory() as tmp:
    d=Path(tmp)
    sources=initial.copy()
    for q,r in zip(read('requests.jsonl'),read('responses.jsonl')[1:]):
        if 'error' in r or q['op']=='status': continue
        if q['op']=='refresh': sources=initial.copy()
        else:
            for k,v in q['files'].items(): sources[int(k)]=v.encode()
        if not r['plan']['evaluated']: continue
        for i,s in enumerate(sources): (d/str(i)).write_bytes(s)
        for kind in ('strip','policy'):
            (d/kind).write_bytes(call(kit/'contract',kind,d/'0','all')[1])
        out=d/str(r['revision']+10)
        call(kit/'tenon-explore','--inspect',out,d/'policy',d/'strip',d/'1',d/'2')
        names=[row.split()[1] for row in (out/'graph').read_text().splitlines() if row.startswith('R ')]
        mask=''.join('1' if n in r['plan']['evaluated'] else '0' for n in names)
        assert mask.count('1')==len(r['plan']['evaluated'])
        reference=None
        if body:
            entry=Path(__file__).resolve().with_name('entry.c')
            check=out/'plain'
            call('/usr/bin/clang','-std=c11','-O1',out/'policy.c','-o',check)
            expected=call(check,mask)[1]
            assert len(expected.splitlines())==256
            for trial in range(4):
                exe=out/f'timed{trial}'
                call('/usr/bin/clang','-std=c11','-O1','-I',out,entry,'-o',exe)
                for phase in ('first','warm'):
                    start=time.perf_counter_ns()
                    result=subprocess.run([exe,mask],capture_output=True,timeout=15,check=True)
                    total=(time.perf_counter_ns()-start)/1e6
                    assert result.stdout==expected
                    inside=int(result.stderr)/1e6
                    assert 0<inside<total
                    samples.append(dict(revision=r['revision'],trial=trial,phase=phase,total=total,
                                        inside=inside,outside=total-inside))
            continue
        for trial in range(4):
            for level in ([0,1] if trial%2 else [1,0]):
                exe=out/f'exe{trial}{level}'
                build,_=call('/usr/bin/clang','-std=c11',f'-O{level}',out/'policy.c','-o',exe)
                first,rows=call(exe,mask)
                warm,repeat=call(exe,mask)
                if reference is None: reference=rows
                assert rows==repeat==reference and len(rows.splitlines())==256
                samples.append(dict(revision=r['revision'],trial=trial,level=level,build=build,
                                    first=first,warm=warm,total=build+first,size=exe.stat().st_size))
assert len(samples)==48
if body:
    print(json.dumps(dict(median_ms={phase:{k:statistics.median(s[k] for s in samples if s['phase']==phase)
                  for k in ('total','inside','outside')} for phase in ('first','warm')},samples=samples),indent=2))
    sys.exit(0)
print(json.dumps(dict(median={level:{k:statistics.median(s[k] for s in samples if s['level']==level)
                  for k in ('build','first','warm','total','size')} for level in (0,1)},samples=samples),indent=2))
