"""Continuous edits with a fresh TSV oracle for each accepted revision."""
from pathlib import Path
import json,sys,tempfile,subprocess,time,select
base=Path(__file__).resolve().parent
sys.path.insert(0,str(base.parent/'resident'))
from reference import reference
cli=Path(sys.argv[1]).resolve()/'tenon-contract'
initial=[(base/n).read_text() for n in ['shop.contract','rules.ten','limits.ten']]
cases=[]
requests=[]
responses=[]
timing='--measure' in sys.argv

def expand(groups):
    return {(k,i) for k,ranges in groups.items() for lo,hi in ranges for i in range(lo,hi+1)}

def read_reply():
    assert select.select([p.stdout],[],[],15)[0]
    item=json.loads(p.stdout.readline())
    responses.append(item)
    return item

def ask(request):
    requests.append(request)
    p.stdin.write((json.dumps(request)+'\n').encode())
    p.stdin.flush()
    return read_reply()

def compare(label,new,actual,ms,evaluated):
    global sources,state
    for f,content in zip(oracle,new): f.write_text(content)
    start=time.perf_counter_ns()
    rows=subprocess.check_output([cli,'--full',*oracle],text=True,timeout=15)
    fullms=(time.perf_counter_ns()-start)/1e6
    assert actual['revision']==state['revision']+1
    result=reference(rows)
    assert actual['facts']==result,(label,actual,result)
    old=expand(state['facts']['contracts'])
    fresh=expand(result['contracts'])
    retired={x for x in old if x[0] in actual['plan']['retired']}
    for k,expected in [('added',fresh-old),('resolved',old-fresh-retired),('retired',retired),('persisting',old&fresh)]:
        assert expand(actual['delta'][k])==expected,(label,k,actual)
    assert actual['plan']['evaluated']==evaluated,(label,actual['plan'])
    case=dict(label=label,evaluated=evaluated,reused=actual['plan']['reused'],delta=actual['delta'],failed=result['failed'])
    if timing: case.update(incremental_ms=ms,full_ms=fullms)
    cases.append(case)
    state=actual
    sources=new

def edit(label,changes,evaluated=None,refresh=False):
    new=sources.copy()
    for i,s in changes.items(): new[i]=s
    if refresh:
        for f,s in zip(files,new): f.write_text(s)
        req=dict(op='refresh',base=state['revision'])
    else: req=dict(op='edit',base=state['revision'],files=changes)
    start=time.perf_counter_ns()
    actual=ask(req)
    ms=(time.perf_counter_ns()-start)/1e6
    if evaluated is None:
        assert 'error' in actual and ask(dict(op='status'))==state,label
        return
    compare(label,new,actual,ms,evaluated)

with tempfile.TemporaryDirectory() as d:
    files=[Path(d)/('f'+str(i)) for i in range(3)]
    oracle=[Path(d)/('o'+str(i)) for i in range(3)]
    for f,s in zip(files,initial): f.write_text(s)
    state=dict(revision=0,facts=dict(contracts={}))
    start=time.perf_counter_ns()
    p=subprocess.Popen([cli,'--incremental',*files],stdin=subprocess.PIPE,stdout=subprocess.PIPE)
    try:
        first=read_reply()
        allrules=['ceiling','floor','preferred']
        two=['ceiling','preferred']
        compare('initial',initial,first,(time.perf_counter_ns()-start)/1e6,allrules)
        assert ask(dict(op='edit',base=0,files={0:'bad'}))['error']=='stale'
        assert ask(dict(op='edit',base=1,files={3:'bad'}))['error']=='index'
        edit('relocate',{2:'// 前移\n'+initial[2]},[])
        edit('unused',{2:initial[2].replace('n + 1','n + 2')},[])
        edit('leaf',{2:initial[2].replace('250','245')},two)
        edit('predicate',{0:initial[0].replace('2 < result','5 < result')},['floor'])
        edit('prerequisite',{0:sources[0].replace('ceiling == true','ceiling == false')},two)
        assert state['plan']['invalidated']==['preferred']
        edit('malformed',{0:'module invalid',2:initial[2]})
        edit('impure',{2:sources[2].replace('return n <','stdout("noise") return n <')})
        edit('underflow',{1:initial[1].replace('return n }','return n - 1 }')})
        edit('unknown',{0:sources[0].replace('rules.accept','rules.missing')})
        edit('retarget',{1:initial[1].replace('limits.accept(n)','limits.other(n)'),2:initial[2]+'\npub fn other(n: U64) -> Bool { return n < 245 }'},two)
        edit('old edge',{2:sources[2].replace('250','255')},[])
        edit('business',{1:sources[1].replace('return n }','return n + 1 }')},allrules)
        edit('retire',{0:sources[0].replace('    ensures floor = 5 < result;\n','')},[])
        edit('restore',{0:initial[0],1:initial[1],2:initial[2]},allrules,True)
        assert state['snapshot']==first['snapshot']
        edit('unchanged',{},[],True)
        assert [f.read_text() for f in files]==initial
        print(json.dumps(cases,indent=2))
    finally:
        p.stdin.close()
        assert p.wait(timeout=6)==0

if '--record' in sys.argv:
    for key,items in [('requests',requests),('responses',responses)]:
        (base/(key+'.jsonl')).write_text(''.join(json.dumps(i,sort_keys=True,separators=(',',':'))+'\n' for i in items))
