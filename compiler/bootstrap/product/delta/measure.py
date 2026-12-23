"""Same accepted changes, alternating which path runs first on each trial."""
from pathlib import Path
from statistics import median
import json,platform,subprocess,sys,tempfile,time
base=Path(__file__).resolve().parent
cli=Path(sys.argv[1]).resolve()/'tenon-contract'
files=[base/f for f in ['shop.contract','rules.ten','limits.ten']]
initial=[f.read_text() for f in files]
requests=list(map(json.loads,(base/'requests.jsonl').read_text().splitlines()))
responses=list(map(json.loads,(base/'responses.jsonl').read_text().splitlines()))
labels=json.loads((base/'cases.json').read_text())
edits=[(None,responses[0])]+[(q,r) for q,r in zip(requests,responses[1:]) if q['op']!='status' and 'error' not in r]
assert len(edits)==len(labels)==12
def timed(call):
    start=time.perf_counter_ns()
    data=call()
    return (time.perf_counter_ns()-start)/1e6,data
trials=[]
for trial in range(5):
    with tempfile.TemporaryDirectory() as d:
        paths=[Path(d)/str(i) for i in range(3)]
        current=initial.copy()
        results=[]
        def delta():
            global proc
            if request is None:
                proc=subprocess.Popen([cli,'--incremental',*files],stdin=subprocess.PIPE,stdout=subprocess.PIPE)
            else:
                proc.stdin.write((json.dumps(request)+'\n').encode())
                proc.stdin.flush()
            return json.loads(proc.stdout.readline())
        def full():
            return json.loads(subprocess.check_output([cli,'--json',*paths],timeout=10))
        for i,(request,expected) in enumerate(edits):
            if request:
                if request['op']=='refresh': current=initial.copy()
                else:
                    for k,v in request['files'].items(): current[int(k)]=v
            for p,s in zip(paths,current): p.write_text(s)
            row={'label':labels[i]['label']}
            for method in ([delta,full] if (trial+i)%2==0 else [full,delta]):
                elapsed,output=timed(method)
                assert output==(expected if method==delta else expected['facts'])
                row[method.__name__]=elapsed
            results.append(row)
        proc.stdin.close()
        assert proc.wait(timeout=5)==0
        trials.append(results)
summary={}
for key in ['delta','full']:
    summary[key]={r['label']:median(t[i][key] for t in trials) for i,r in enumerate(trials[0])}
    summary[key]['total']=median(sum(r[key] for r in t) for t in trials)
print(json.dumps(dict(host=platform.platform(),median_ms=summary,trials=trials),indent=2))
