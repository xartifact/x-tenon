"""Paired fresh executable and reusable runner over the six MS-088 changes."""
from pathlib import Path
import hashlib,json,sys,subprocess,tempfile,time,statistics
kit=Path(sys.argv[1]).resolve()
data=Path(__file__).resolve().parents[1]/'delta'
initial=[(data/name).read_bytes() for name in ('shop.contract','rules.ten','limits.ten')]
def read(name):
    return list(map(json.loads,(data/name).read_text().splitlines()))
def call(*args):
    start=time.perf_counter_ns()
    result=subprocess.check_output(args,timeout=15)
    return (time.perf_counter_ns()-start)/1e6,result

runner=Path(sys.argv[2]).resolve()
policies=[]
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

        c=out/'policy.c'
        key=hashlib.sha256((r['snapshot']+mask).encode()+c.read_bytes()).hexdigest()
        policies.append((out,r['snapshot'],mask))
    for trial in range(4):
        pool={}
        for out,snapshot,mask in policies:
            key=call('perl',Path(__file__).with_name('bind.pl'),out,snapshot,mask)[1].decode()
            reference=None
            for mode in (['module','plain','bound'] if trial%2 else ['bound','plain','module']):
                binary=out/f'{mode}{trial}'
                flags=['-fPIC','-shared','-Dmain=tenon_'+key] if mode=='module' else []
                hit=mode=='bound' and key in pool
                if hit:
                    build,binary=0,pool[key]
                else:
                    c=out/('native.c' if mode=='bound' else 'policy.c')
                    build,_=call('/usr/bin/clang','-std=c11','-O1',*flags,c,'-o',binary)
                    if mode=='bound': pool[key]=binary
                args=[runner,binary,key,mask] if flags else [binary,mask]
                if mode=='bound': args.extend([snapshot,out/'values'])
                first,rows=call(*args)
                warm,again=call(*args)
                if reference is None: reference=rows
                assert rows==again==reference and len(rows.splitlines())==256
                samples.append(dict(revision=int(out.name)-10,trial=trial,mode=mode,build=build,hit=hit,
                                    first=first,warm=warm,total=build+first,size=binary.stat().st_size))
assert len(samples)==72
groups={m:[s for s in samples if s['mode']==m] for m in ('plain','module','bound')}
groups['hits']=[s for s in samples if s['hit']]
print(json.dumps(dict(median={m:{k:statistics.median(s[k] for s in group)
                  for k in ('build','first','warm','total','size')} for m,group in groups.items()},samples=samples),indent=2))
