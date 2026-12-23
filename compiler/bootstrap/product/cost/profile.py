"""Instrument a private release copy. Compare every accepted response before counting."""
import json, os, re, shutil, statistics, subprocess, sys, tempfile, time
from pathlib import Path
data=Path(__file__).resolve().parents[1]/'delta'
files=[data/f for f in ['shop.contract','rules.ten','limits.ten']]
def rows(name):
    return [json.loads(line) for line in (data/name).read_text().splitlines()]
edits=[(q,r) for q,r in zip([None]+rows('requests.jsonl'),rows('responses.jsonl'))
       if 'error' not in r and (not q or q['op']!='status')]
assert len(edits)==12
def instrument(kit):
    sources=['lexer']+[f'{n}/{n}' for n in 'header names tree expr exports blocks bindings links scalars emit'.split()]
    c=kit/'timed.c'
    subprocess.run([kit/'tenon','emit',*[kit/'bootstrap'/(s+'.ten') for s in sources],
                    '--entry','emit.start','-o',c],check=True)
    text=c.read_text()
    groups={'semantic':['links_prepare','links_checkBody','scalars_standalone','emit_record','emit_acyclic'],
            'generate':['emit_prelude','emit_prototype','emit_lower','emit_finish']}
    for category,names in groups.items():
        for name in names:
            text,n=re.subn(r'^static U ft\d+_'+name+r'\([^;\n]*\)\{',lambda m:m[0]+' TIMER('+category+');',text,flags=re.M)
            assert n==1,name
    c.write_text(text.replace('typedef unsigned long long U;',r'''
#include <time.h>
static long long semantic,generate;
static long long now_ns(void){
    struct timespec t;
    if(clock_gettime(CLOCK_MONOTONIC,&t))abort();
    return t.tv_sec*1000000000LL+t.tv_nsec;
}
struct sample { long long *total,begin; };
static void finish_sample(struct sample *s){ *s->total+=now_ns()-s->begin; }
#define TIMER(k) struct sample timer __attribute__((cleanup(finish_sample)))={&k,now_ns()}
__attribute__((destructor)) static void report(void){
    FILE *f=fopen(getenv("TENON_COST_FILE"),"a");
    if(!f)abort();
    fprintf(f,"semantic %lld\ngenerate %lld\n",semantic,generate);
    fclose(f);
}
typedef unsigned long long U;'''))
    subprocess.run(['/usr/bin/clang','-std=c11','-O1',c,'-o',kit/'frontend'],check=True)
    driver=kit/'bootstrap/product/delta.pl'
    s=driver.read_text().replace('sub invoke {','use Time::HiRes qw(clock_gettime CLOCK_MONOTONIC);\nsub invoke {\n    my $begin=clock_gettime(CLOCK_MONOTONIC);')
    assert s.count('    return $out;')==1
    driver.write_text(s.replace('    return $out;',r'''    my $elapsed=clock_gettime(CLOCK_MONOTONIC)-$begin;
    open my $log,'>>',$ENV{TENON_COST_FILE} or die;
    printf $log "%s %.0f\n",$stage,$elapsed*1e9;
    close $log;
    return $out;'''))
with tempfile.TemporaryDirectory() as tmp:
    kit=Path(tmp)/'kit'
    shutil.copytree(sys.argv[1],kit)
    instrument(kit)
    log=Path(tmp)/'cost'
    trials=[]
    for _ in range(6):
        trial=[]
        log.write_text('')
        start=time.perf_counter_ns()
        with subprocess.Popen([kit/'tenon-contract','--incremental',*files],stdin=subprocess.PIPE,
                              stdout=subprocess.PIPE,env=dict(os.environ,TENON_COST_FILE=str(log))) as p:
            for q,expected in edits:
                if q:
                    log.write_text('')
                    packet=(json.dumps(q)+'\n').encode()
                    start=time.perf_counter_ns()
                    p.stdin.write(packet)
                    p.stdin.flush()
                actual=json.loads(p.stdout.readline())
                total=(time.perf_counter_ns()-start)/1e6
                assert actual==expected
                times={}
                for line in log.read_text().splitlines():
                    name,ns=line.split()
                    times[name]=times.get(name,0)+int(ns)/1e6
                if actual['revision']==12: assert not times
                else:
                    assert times['check']>times['semantic']+times['generate']>0
                    times['inspect_other']=times.pop('check')-times['semantic']-times['generate']
                    assert ('build' in times)==('execute' in times)==bool(actual['plan']['evaluated'])
                times['outside']=total-sum(times.values())
                times['total']=total
                trial.append(times)
            p.stdin.close()
            assert p.wait(timeout=5)==0
        trials.append(trial)
keys=sorted(trials[0][0])
def median(indices):
    return {k:statistics.median(sum(t[i].get(k,0) for i in indices) for t in trials) for k in keys}
print(json.dumps(dict(median_ms=dict(edits=median(range(1,11)),rebuild=median([3,4,5,6,8,10]),
                                     reuse=median([1,2,7,9])),trials=trials),indent=2))
