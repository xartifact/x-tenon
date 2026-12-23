"""One build per sample, then repeated invocations of the same snapshot."""
from pathlib import Path
import json, platform, statistics, subprocess, sys, tempfile, time
from check import verify

base = Path(__file__).resolve().parent
root = Path(sys.argv[1]).resolve()
cli = root/'tenon-contract'
cases = [base/'overlap.contract',base.parent/'contracts/hidden.contract',base.parent/'contracts/rates.contract']
samples=[]
def measure(*args):
    start=time.perf_counter_ns()
    out=subprocess.check_output(args,timeout=60)
    return (time.perf_counter_ns()-start)/1e6,out
for trial in range(5):
    for j in range(len(cases)):
        src=cases[(j+trial)%len(cases)]
        with tempfile.TemporaryDirectory() as work:
            folder=Path(work)/'prepared'
            rows=Path(work)/'rows'
            build,_=measure(cli,'--prepare',folder,src)
            full=subprocess.check_output([folder/'program'])
            rows.write_bytes(full)
            brief=subprocess.check_output([root/'compact',rows])
            verify(full.decode(),brief.decode())
            durations={k:[] for k in ('program','compact','repeat')}
            ops={'program':([folder/'program'],full),'compact':([root/'compact',rows],brief),
                 'repeat':([cli,'--repeat',folder],brief)}
            for i in range(5):
                for key in (list(ops) if i%2==0 else list(reversed(ops))):
                    args,expected=ops[key]
                    ms,out=measure(*args)
                    assert out==expected
                    durations[key].append(ms)
            fresh,out=measure(cli,src)
            assert out==brief
            samples.append(dict(case=src.stem,trial=trial,build=build,fresh=fresh,
                fullBytes=len(full),briefBytes=len(brief),artifactBytes=sum(f.stat().st_size for f in folder.iterdir()),**durations))
medians={k:statistics.median(v for row in samples for v in (row[k] if isinstance(row[k],list) else [row[k]]))
         for k in ('build','program','compact','repeat','fresh','artifactBytes')}
print(json.dumps(dict(host=platform.platform(),medians=medians,samples=samples),indent=2))
