"""Exercise private transition guards independently of the JSON host."""
from pathlib import Path
from subprocess import Popen,PIPE,check_output,run
import struct,sys,tempfile
kit=Path(sys.argv[1]).resolve()
base=Path(__file__).resolve().parents[1]/'delta'
def u32(n):
    return struct.pack('<I',n)
def request(op,*parts,ok=True):
    p.stdin.write(op.encode()+b''.join(struct.pack('>I',len(b))+b for b in parts))
    p.stdin.flush()
    lines=[]
    while True:
        line=p.stdout.readline()
        assert line,op
        if line.startswith(b'.'):
            assert (line==b'.0\n')==ok,(op,line)
            return b''.join(lines)
        lines.append(line)

with tempfile.TemporaryDirectory() as d, Popen([kit/'kernel'],stdin=PIPE,stdout=PIPE) as p:
    source=base/'shop.contract'
    review=Path(d)/'review'
    decl=Path(d)/'decl'
    business=Path(d)/'business'
    for op,dest in [('strip',business),('policy',decl)]:
        dest.write_bytes(check_output([kit/'contract',op,source,'all']))
    run([kit/'tenon-explore','--inspect',review,decl,business,base/'rules.ten',base/'limits.ten'],check=True)
    graph,pack=[(review/name).read_bytes() for name in ['graph','pack']]
    a,b=b'a'*64,b'b'*64
    request('C',ok=False)
    request('H',a,ok=False)
    request('B',u32(1),ok=False)
    assert request('B',u32(0))==b'1\n'
    request('B',u32(0),ok=False)
    request('H',b'short',ok=False)
    assert request('H',a)==b'2\n'
    request('C',ok=False)
    assert b'mask 111\n' in request('P',graph,pack)
    request('C',ok=False)
    assert request('D',b'')==b'failed 0\n'
    request('C')
    request('C',ok=False)
    for stop in range(5):
        assert request('B',u32(1))==b'2\n'
        if stop>0: assert request('H',b)==b'2\n'
        if stop>1: assert b'mask 000\n' in request('P',graph,pack)
        if stop>2: request('D',b'')
        request('A')
        assert request('B',u32(1))==b'2\n'
        assert request('H',a)==b'5\n'
        request('A' if stop<4 else 'C')
    request('B',u32(1),ok=False)
    assert request('B',u32(2))==b'3\n'
    assert request('H',a)==b'5\n'
    request('C')
    p.stdin.close()
    assert p.wait(timeout=5)==0
print('reservation, stale, malformed digest, incomplete/double commit, abort at each phase and stable slot passed')
