"""Reference reconstruction directly from TSV, independent of the interval writer."""
from pathlib import Path
import json, subprocess, sys, tempfile

def reference(rows):
    failed=set()
    groups={}
    for n,row in enumerate(rows.splitlines()):
        key, value, *rules, ok = row.split('\t')
        assert int(key.split('=')[1])==n
        for r in rules:
            name,status=r.split('=')
            if status=='false':
                failed.add(n)
                groups.setdefault(name.split('.')[1],set()).add(n)
        assert (ok=='false')==(n in failed)
    assert n==255
    result={}
    for name, points in groups.items():
        starts=sorted(i for i in points if i-1 not in points)
        ends=sorted(i for i in points if i+1 not in points)
        result[name]=[list(pair) for pair in zip(starts,ends)]
    return dict(failed=len(failed),contracts=result)

if __name__=='__main__':
    root=Path(sys.argv[1]).resolve()
    with tempfile.TemporaryDirectory() as d:
        p=Path(d)/'rows'
        def call(rows, valid=True):
            p.write_text(rows)
            out=subprocess.run([root/'compact','--json',p],capture_output=True,text=True,timeout=4)
            if valid:
                assert out.returncode==0 and out.stdout.count('\n')==1
                assert json.loads(out.stdout)==reference(rows)
            else:
                assert out.returncode==2 and not out.stdout
        for count,mod in [(1,0),(1,1),(3,2),(30,11),(30,2)]:
            rows=''
            for n in range(256):
                bits=[mod>0 and (n+j)%mod==0 for j in range(count)]
                rows+=f'choose.x={n}\tobserve.result=0\t'+''.join(
                    f'require.c_{j}={str(not b).lower()}\t' for j,b in enumerate(bits))+str(not any(bits)).lower()+'\n'
            call(rows)
        for bad in [rows[:-1],rows+rows,rows.replace('c_0','c_1'),rows.replace('c_0','c"0'),rows.replace('x=1\t','x=0\t')]:
            call(bad,False)
    print('JSON: 5 full domains reconstructed, 5 malformed streams suppressed')
