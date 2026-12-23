"""End-to-end cost to consume exact verification facts, including JSON decoding."""
import json, platform, statistics, subprocess, sys, tempfile, time
from pathlib import Path
from consume import cases,facts
from session import open_session,send,stop
from reference import reference

cli=Path(sys.argv[1]).resolve()/'tenon-contract'
samples=[]
def timed(action):
    start=time.perf_counter_ns()
    v=action()
    return (time.perf_counter_ns()-start)/1e6,v

for trial in range(5):
    for j in range(3):
        src=cases[(trial+j)%3]
        with tempfile.TemporaryDirectory() as tmp:
            d=Path(tmp)/'prepared'
            prepare,_=timed(lambda:subprocess.check_call([cli,'--prepare',d,src]))
            result=dict(case=src.stem,trial=trial,prepare=prepare,
                        bytes=sum(f.stat().st_size for f in d.iterdir()))
            outputs=[]
            for mode in (['repeat','session'] if (trial+j)%2 else ['session','repeat']):
                if mode=='repeat':
                    ms,v=timed(lambda:facts(json.loads(subprocess.check_output([cli,'--repeat',d,'--json'],timeout=10))))
                    outputs.append(v)
                    result['repeat']=ms
                    continue
                startup,(p,ready)=timed(lambda:open_session(cli,d))
                result['startup']=startup
                times=[]
                try:
                    for _ in range(51):
                        ms,v=timed(lambda:facts(send(p,b'run')))
                        times.append(ms)
                        outputs.append(v)
                    assert send(p,b'stats')==dict(pid=ready['pid'],runs=51)
                finally:
                    result['shutdown'],_=timed(lambda:stop(p))
                result['first']=times[0]
                result['warm']=times[1:]
                result['one']=startup+times[0]+result['shutdown']
                result['batch51']=result['one']+sum(times[1:])
            expected=reference(subprocess.check_output([cli,'--repeat',d,'--full'],text=True))
            assert all(v==expected for v in outputs)
            samples.append(result)

medians={k:statistics.median(r[k] for r in samples) for k in ('prepare','bytes','repeat','startup','first','shutdown','one','batch51')}
warm=sorted(t for r in samples for t in r['warm'])
medians['warm']=statistics.median(warm)
print(json.dumps(dict(host=platform.platform(),medians=medians,p95_warm=warm[(95*len(warm)+99)//100-1],samples=samples),indent=2))
