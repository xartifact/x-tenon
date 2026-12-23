"""Six paired passes over the original trace. Only the opt-in flag changes."""
from pathlib import Path
import json,os,platform,shutil,statistics,subprocess,sys,tempfile,time
base=Path(__file__).resolve().parents[1]/'delta'
files=[base/f for f in ('shop.contract','rules.ten','limits.ten')]
def rows(name):
    return list(map(json.loads,(base/name).read_text().splitlines()))
edits=[(q,r) for q,r in zip([None]+rows('requests.jsonl'),rows('responses.jsonl'))
       if 'error' not in r and (not q or q['op']!='status')]
assert len(edits)==12
profile='--profile' in sys.argv
modes=['plain','bound']
trials=[]
with tempfile.TemporaryDirectory() as tmp:
    root=Path(tmp)
    kit=Path(sys.argv[1]).resolve()
    if profile:
        kit=Path(shutil.copytree(kit,root/'kit'))
        driver=kit/'bootstrap/product/delta.pl'
        code=driver.read_text().replace('sub invoke {','use Time::HiRes qw(clock_gettime CLOCK_MONOTONIC);\nsub invoke {\n    my $start=clock_gettime(CLOCK_MONOTONIC);')
        assert code.count('    return $out;')==1
        driver.write_text(code.replace('    return $out;',r'''    if ($stage eq "build" || $stage eq "execute") {
        my $elapsed=clock_gettime(CLOCK_MONOTONIC)-$start;
        open my $log,'>>',$ENV{TENON_TIMES} or die;
        printf $log "%s %.6f\n",$stage,$elapsed*1000;
        close $log;
    }
    return $out;'''))
    for name in modes: (root/name).mkdir()
    for trial in range(6):
        result=[]
        workers={}
        for step,(q,expected) in enumerate(edits):
            row=dict(revision=step+1)
            packet=(json.dumps(q)+'\n').encode()
            for name in (modes if (trial+step)%2 else modes[::-1]):
                directory=root/name
                log=root/(name+'.log')
                if profile: log.write_text('')
                args=[kit/'tenon-contract','--incremental']
                if name=='bound': args.append('--reuse-native')
                env=dict(os.environ,TMPDIR=str(directory),TENON_TIMES=str(log))
                t=time.perf_counter_ns()
                if q is None:
                    workers[name]=subprocess.Popen([*args,*files],env=env,stdin=subprocess.PIPE,stdout=subprocess.PIPE)
                else:
                    workers[name].stdin.write(packet)
                    workers[name].stdin.flush()
                actual=json.loads(workers[name].stdout.readline())
                elapsed=(time.perf_counter_ns()-t)/1e6
                assert actual==expected,(actual,expected)
                programs=list(directory.glob('*/run'))
                assert len(programs)<=4 and (name=='bound' or not programs)
                info=dict(ms=elapsed,retained=sum(f.stat().st_size for f in programs),count=len(programs))
                if profile:
                    for line in log.read_text().splitlines():
                        stage,ms=line.split()
                        info[stage]=float(ms)
                    assert ('execute' in info)==bool(expected['plan']['evaluated'])
                    assert ('build' in info)==('execute' in info and (name=='plain' or step+1 not in (4,5,11)))
                row[name]=info
            result.append(row)
        for proc in workers.values():
            proc.stdin.close()
            assert proc.wait(timeout=10)==0
        assert not list(root.glob('*/*/run'))
        trials.append(result)
summary={}
for mode in modes:
    def total(indices):
        return statistics.median(sum(t[i-1][mode]['ms'] for i in indices) for t in trials)
    summary[mode]=dict(total=total(range(1,13)),edits=total(range(2,12)),first=total([1]),
                       hits=total([4,5,11]),misses=total([6,7,9]),
                       peak_retained_bytes=max(row[mode]['retained'] for t in trials for row in t))
    if profile:
        for kind,indices in [('hit',[4,5,11]),('miss',[6,7,9])]:
            for stage in ('execute','build'):
                summary[mode][kind+'_'+stage]=statistics.median(t[i-1][mode].get(stage,0) for t in trials for i in indices)
print(json.dumps(dict(host=platform.platform(),profile=profile,summary=summary,trials=trials),indent=2))
