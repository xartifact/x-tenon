"""Alternate release order. Sample RSS outside the measured request interval."""
import json,platform,statistics,subprocess,sys,time
from pathlib import Path
data=Path(__file__).resolve().parents[1]/'delta'
files=[data/f for f in ['shop.contract','rules.ten','limits.ten']]
kits=dict(zip(['ms86','ms87'],sys.argv[1:]))
def usage(proc):
    rows=[list(map(int,row.split())) for row in subprocess.check_output(
        ['ps','-axo','pid=,ppid=,rss='],text=True).splitlines()]
    return {pid:rss for pid,parent,rss in rows if proc.pid in (pid,parent)}
runs=[]
for trial in range(4):
    for name in (list(kits)[::-1] if trial%2 else kits):
        with subprocess.Popen([Path(kits[name]).resolve()/'tenon-contract','--incremental',*files],
                              stdin=subprocess.PIPE,stdout=subprocess.PIPE) as proc:
            first=json.loads(proc.stdout.readline())
            before=usage(proc)
            samples=[]
            for base in range(1,101):
                packet=(json.dumps(dict(op='refresh',base=base))+'\n').encode()
                t=time.perf_counter_ns()
                proc.stdin.write(packet)
                proc.stdin.flush()
                reply=json.loads(proc.stdout.readline())
                samples.append((time.perf_counter_ns()-t)/1e6)
                assert reply['revision']==base+1 and reply['facts']==first['facts']
                assert reply['snapshot']==first['snapshot'] and not reply['plan']['evaluated']
                assert reply['delta']['persisting']==first['facts']['contracts']
            after=usage(proc)
            assert before.keys()==after.keys() and len(before)==(1 if name=='ms86' else 2)
            proc.stdin.close()
            assert proc.wait(timeout=5)==0
            runs.append(dict(kit=name,ms=samples,rss_before_kib=sum(before.values()),rss_after_kib=sum(after.values())))
summary={}
for name in kits:
    batches=[r for r in runs if r['kit']==name]
    samples=sorted(t for r in batches for t in r['ms'])
    summary[name]=dict(p50_ms=statistics.median(samples),p95_ms=samples[379],
                       median_rss_after_kib=statistics.median(r['rss_after_kib'] for r in batches))
print(json.dumps(dict(host=platform.platform(),summary=summary,runs=runs),indent=2))
