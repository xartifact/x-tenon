"""Paired Small readings, separate sessions, exact per-contract interval scoring."""
import hashlib, json, subprocess, sys, tempfile, time
from pathlib import Path
from check import verify

base = Path(__file__).resolve().parent
cases = [base/'overlap.contract',base.parent/'contracts/hidden.contract',base.parent/'contracts/rates.contract']
log = base/'responses.jsonl'
cli = Path(sys.argv[1]).resolve()/'tenon-contract'
live = '--live' in sys.argv
history = [json.loads(line) for line in log.read_text().splitlines()] if log.exists() else []
seen = {r['id']:r for r in history}
assert len(history)==len(seen)
instructions = """Report the number of distinct failing inputs and all failures by contract for the complete 0..255 domain. Reply with JSON only, using keys "failed" (integer) and "contracts" (object mapping each failing contract name without require. to its sorted maximal inclusive [lo,hi] ranges, a list of pairs, including [x,x] for singletons). Omit passing contracts. Count each failing input once across contracts. A false requirement fails. The last TSV column is the conjunction. Compact ranges use inclusive a..b or singleton a. Evidence follows.
"""

def oracle(full):
    groups = {}
    failed = set()
    for i,line in enumerate(full.splitlines()):
        for rule in line.split('\t')[2:-1]:
            if not rule.endswith('=false'): continue
            failed.add(i)
            group = groups.setdefault(rule.split('.')[1].split('=')[0],[])
            if group and group[-1][1]+1 == i: group[-1][1]=i
            else: group.append([i,i])
    return dict(failed=len(failed),contracts=groups)

def call(key,prompt):
    start=time.monotonic()
    try:
        reply=json.loads(subprocess.check_output(['bun',base.parent/'evidence76/ask.ts'],input=prompt.encode(),timeout=34))
    except (subprocess.SubprocessError,json.JSONDecodeError):
        reply=dict(result='transport',usage=None,answer=None)
    r=dict(id=key,hash=hashlib.sha256(prompt.encode()).hexdigest(),ms=round((time.monotonic()-start)*1000),reply=reply)
    with log.open('a') as f: print(json.dumps(r,ensure_ascii=False),file=f)
    seen[key]=r

inputs=[]
for src in cases:
    with tempfile.TemporaryDirectory() as d:
        path=Path(d)/'prepared'
        subprocess.run([cli,'--prepare',path,src],check=True)
        full=subprocess.check_output([cli,'--repeat',path,'--full'],text=True)
        brief=subprocess.check_output([cli,'--repeat',path],text=True)
        verify(full,brief)
        inputs.append((dict(full=full,brief=brief),oracle(full)))

stats={}
for rep in range(3):
    for i,(views,expected) in enumerate(inputs):
        for mode in (['full','brief'] if (rep+i)%2==0 else ['brief','full']):
            key=f'{rep}/{cases[i].stem}/{mode}'
            prompt=instructions+views[mode]
            if key not in seen:
                assert live,key
                call(key,prompt)
            r=seen[key]
            a=r['reply']
            assert r['hash']==hashlib.sha256(prompt.encode()).hexdigest()
            if 'hash' in a: assert a['hash']==r['hash']
            ok=False
            if a['result']=='ok':
                assert (a['provider'],a['model'],a['loaded'],a['limits'])==('x-herald','Small',True,[4096])
                try: ok=json.dumps(json.loads(a['answer']),sort_keys=True)==json.dumps(expected,sort_keys=True)
                except (ValueError,TypeError): pass
            u=a['usage']
            s=stats.setdefault(mode,dict(requests=0,correct=0,measured=0,input=0,output=0,ms=0,bytes=0))
            # Secondary, post-hoc score: strip exactly one outer JSON fence.
            answer=(a.get('answer') or '').strip()
            fenced=False
            if answer.startswith('```json\n') and answer.endswith('\n```'):
                try: fenced=json.dumps(json.loads(answer[8:-4]),sort_keys=True)==json.dumps(expected,sort_keys=True)
                except ValueError: pass
            s['fenceTolerant']=s.get('fenceTolerant',0)+int(ok or fenced)
            s['toolText']=s.get('toolText',0)+int('<tool_call>' in answer)
            s['requests']+=1
            s['correct']+=int(ok)
            s['ms']+=r['ms']
            s['bytes']+=len(views[mode].encode())
            if u:
                s['measured']+=1
                s['input']+=u['input']+u['cacheRead']+u['cacheWrite']
                s['output']+=u['output']
            print(key,a['result'],ok,flush=True)
assert len(seen)==18
print(json.dumps(stats,sort_keys=True))
