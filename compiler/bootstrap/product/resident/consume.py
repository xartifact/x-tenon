"""Read exact facts with no generative step. Compare to MS-083 without rerunning pi."""
from pathlib import Path
import json, subprocess, sys, tempfile
from reference import reference
from session import open_session,send,stop

base=Path(__file__).resolve().parents[1]
cases=[base/'compact/overlap.contract',base/'contracts/hidden.contract',base/'contracts/rates.contract']

def facts(value):
    if not isinstance(value,dict) or set(value)!={'failed','contracts'}:
        raise ValueError('missing verification response')
    if type(value['failed']) is not int or not isinstance(value['contracts'],dict):
        raise ValueError('wrong verification type')
    union=set()
    for name,ranges in value['contracts'].items():
        if not name or not isinstance(ranges,list) or not ranges:
            raise ValueError('empty failure')
        last=-2
        for pair in ranges:
            if not isinstance(pair,list) or len(pair)!=2 or any(type(x) is not int for x in pair):
                raise ValueError('invalid endpoints')
            lo,hi=pair
            if not last+1<lo<=hi<=255 or lo<0:
                raise ValueError('noncanonical range')
            union.update(range(lo,hi+1))
            last=hi
    if len(union)!=value['failed']:
        raise ValueError('inconsistent affected count')
    return value

if __name__=='__main__':
    cli=Path(sys.argv[1]).resolve()/'tenon-contract'
    expected={}
    for src in cases:
        with tempfile.TemporaryDirectory() as tmp:
            path=Path(tmp)/'artifact'
            subprocess.run([cli,'--prepare',path,src],check=True)
            oracle=reference(subprocess.check_output([cli,'--repeat',path,'--full'],text=True))
            expected[src.stem]=oracle
            p,ready=open_session(cli,path)
            try:
                for _ in range(3):
                    assert facts(send(p,b'run'))==oracle
            finally:
                stop(p)
            print(src.stem,json.dumps(oracle,separators=(',',':')))
    print('native direct: 9/9, 3 distinct programs, 0 model calls')
    logs=[json.loads(l) for l in (base/'compact/responses.jsonl').read_text().splitlines()]
    assert len(logs)==18
    for mode in ['full','brief']:
        good=tokens=0
        for row in logs:
            _,case,route=row['id'].split('/')
            if mode!=route: continue
            reply=row['reply']
            u=reply['usage']
            tokens+=sum(u[k] for k in ['input','cacheRead','cacheWrite','output'])
            try:
                good+=int(facts(json.loads(reply['answer']))==expected[case])
            except (TypeError,ValueError): pass
        print(f'archived Small {mode}: {good}/9, {tokens} total tokens')
    for bad in [{},{'error':'unknown'},{'failed':1,'contracts':{}},{'failed':True,'contracts':{'x':[[0,0]]}},
                {'failed':2,'contracts':{'x':[[1,1],[2,2]]}}]:
        try: facts(bad)
        except ValueError: continue
        raise AssertionError('invalid fact accepted')
