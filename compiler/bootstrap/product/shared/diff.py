"""Reference sets over independent old/current domains and contract turnover."""
import random,subprocess,tempfile,sys
from pathlib import Path
r=random.Random(86)
def ranges(points):
    result=[]
    for n in sorted(points):
        if result and result[-1][-1]+1==n: result[-1][-1]=n
        else: result.append([n,n])
    return result

def wire(values):
    if values is None:return '257'
    pairs=ranges(values)
    return ' '.join(map(str,[len(pairs)]+[x for pair in pairs for x in pair]))

with tempfile.TemporaryDirectory() as d:
    path=Path(d)/'sets'
    for trial in range(24):
        expected=[]
        union=set()
        rows=[]
        for j in range(30):
            name='rule'+str(j)
            a,b=({i for i in range(256) if r.random()<chance} for chance in r.choices([0,.03,.5,.97,1],k=2))
            gone=j%7==0
            new=j%7==1
            rows.append(f'{name} {wire(None if new else a)} {wire(None if gone else b)}\n')
            if new:a=set()
            if gone:b=set()
            union|=b
            for kind,points in [('retired' if gone else 'resolved',a-b),('added',b-a),('persisting',a&b),('facts',b)]:
                expected.extend(f'{kind} {name} {lo} {hi}' for lo,hi in ranges(points))
        expected.append('failed '+str(len(union)))
        path.write_text(''.join(rows))
        actual=subprocess.check_output([sys.argv[1],'diff',path],timeout=5,text=True)
        assert sorted(actual.splitlines())==sorted(expected)
print('native interval algebra: 720 pairs of domains, 184320 point comparisons passed')
