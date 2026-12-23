"""Paired release kits, rotated run order, identical accepted edits and full JSON baseline."""
from pathlib import Path
from statistics import median
import json,platform,subprocess,sys,tempfile,time
base=Path(__file__).resolve().parents[1]/'delta'
kits={k:Path(a).resolve()/'tenon-contract' for k,a in zip(['ms86','ms87'],sys.argv[1:])}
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
for trial in range(6):
    with tempfile.TemporaryDirectory() as d:
        paths=[Path(d)/str(i) for i in range(3)]
        current=initial.copy()
        results=[]
        workers={}
        for i,(request,expected) in enumerate(edits):
            if request:
                if request['op']=='refresh': current=initial.copy()
                else:
                    for k,v in request['files'].items(): current[int(k)]=v
            for p,s in zip(paths,current): p.write_text(s)
            row={'label':labels[i]['label']}
            order=['ms86','ms87','full']
            if trial%2: order.reverse()
            shift=(trial//2+i)%3
            for name in order[shift:]+order[:shift]:
                def execute():
                    if name=='full':
                        return json.loads(subprocess.check_output([kits['ms87'],'--json',*paths],timeout=10))
                    if request is None:
                        workers[name]=subprocess.Popen([kits[name],'--incremental',*files],stdin=subprocess.PIPE,stdout=subprocess.PIPE)
                    else:
                        workers[name].stdin.write((json.dumps(request)+'\n').encode())
                        workers[name].stdin.flush()
                    return json.loads(workers[name].stdout.readline())
                elapsed,output=timed(execute)
                assert output==(expected['facts'] if name=='full' else expected)
                row[name]=elapsed
            results.append(row)
        for proc in workers.values():
            proc.stdin.close()
            assert proc.wait(timeout=5)==0
        trials.append(results)
summary={}
for key in ['ms86','ms87','full']:
    def total(indices):
        return median(sum(t[i][key] for i in indices) for t in trials)
    summary[key]=dict(total=total(range(12)),edits=total(range(1,11)),
                      rebuild=total([3,4,5,6,8,10]),reuse=total([1,2,7,9]),
                      first=total([0]),unchanged=total([11]))
print(json.dumps(dict(host=platform.platform(),median_ms=summary,trials=trials),indent=2))
