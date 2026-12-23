"""Trace the actual declaration tables consumed by compare in a private build."""
import shutil,subprocess,sys,tempfile
from pathlib import Path
base=Path(__file__).resolve().parents[1]
data=base/'delta'
with tempfile.TemporaryDirectory() as d:
    kit=Path(d)/'kit'
    shutil.copytree(sys.argv[1],kit)
    src=kit/'bootstrap/product'
    for f in ('worker.c','worker.sh','plan.ten','evidence.ten'):
        shutil.copy(base/f,src)
    for f in ('lexer','header/header','names/names','tree/tree'):
        target=src.parent/(f+'.ten')
        target.parent.mkdir(exist_ok=True)
        shutil.copy(base.parent/(f+'.ten'),target)
    path=src/'worker.c'
    code=path.read_text().replace('return ft0000004_plan_compare(',r'''
    fprintf(stderr,"\nINDEX %d %p %p %p %p\n",getpid(),(void*)old->declarations.p,
            (void*)old->edges.p,(void*)next->declarations.p,(void*)next->edges.p);
    return ft0000004_plan_compare(''')
    path.write_text(code)
    subprocess.run(['bash',src/'worker.sh',kit],check=True)
    (kit/'plan').unlink()
    files=[data/f for f in ('shop.contract','rules.ten','limits.ten')]
    result=subprocess.run([kit/'tenon-contract','--incremental',*files],
        input=(data/'requests.jsonl').read_bytes(),capture_output=True,timeout=50)
    assert result.returncode==0 and result.stdout==(data/'responses.jsonl').read_bytes(),result.stderr
    rows=[line.split() for line in result.stderr.decode().splitlines() if line.startswith('INDEX ')]
    assert len(set(r[1] for r in rows))==1,rows
    assert len(rows)==12,rows
    # Revision 6 is followed by a trapping attempt. Both it and the retry read revision 6.
    for i,r in enumerate(rows[1:],1):
        previous=rows[5 if i==7 else i-1]
        assert r[2:4]==previous[4:] and r[2]!=r[4] and r[3]!=r[5],(i,rows)
print('one PID, 12 candidate indexes, 11 prior table pairs reused including rollback, 22 responses identical')
