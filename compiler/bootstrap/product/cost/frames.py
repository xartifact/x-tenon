"""Byte-for-byte pack oracle, limits and failed staging."""
from pathlib import Path
import struct,tempfile,subprocess,sys
root=Path(sys.argv[1]).resolve()
data=Path(__file__).resolve().parents[1]/'delta'
with tempfile.TemporaryDirectory() as tmp:
    d=Path(tmp)
    def frames(content):
        files=[]
        for i,b in enumerate(content):
            f=d/f'part {i}'
            f.write_bytes(b)
            files.append(f)
        return subprocess.run([root/'frames',str(len(files)),*files],capture_output=True,timeout=10)
    for parts in [[b'',b''],['前移'.encode(),bytes(range(256)),b'\x00'],[b'a'*65536,b'b'*(1048576-65536-8)]]:
        expected=b''.join(struct.pack('<I',len(b))+b for b in parts)
        r=frames(parts)
        assert r.returncode==0 and r.stdout==expected
    assert frames([b'a'*65536,b'b'*(1048576-65536-7)]).returncode==3
    for args in [['-1'],['0'],['1'],['2',d/'part 0'],['2',d/'part 0',''],['2',d/'part 0',d]]:
        assert subprocess.run([root/'frames',*args],capture_output=True).returncode
    policy=d/'policy'
    policy.write_bytes(subprocess.check_output([root/'contract','policy',data/'shop.contract','all']))
    business=d/'business'
    business.write_bytes(subprocess.check_output([root/'contract','strip',data/'shop.contract','all']))
    dest=d/'review'
    base=[root/'tenon-explore','--inspect',dest,policy,business,data/'rules.ten']
    for invalid in [d/'missing',d,d/'part 1']:
        r=subprocess.run([*base,invalid],capture_output=True)
        assert r.returncode and not dest.exists()
    subprocess.run([*base,data/'limits.ten'],check=True)
    normalized=subprocess.check_output([root/'decision','--selective',policy])
    parts=[normalized]+[f.read_bytes() for f in (root/'bootstrap/product/evidence.ten',business,data/'rules.ten',data/'limits.ten')]
    assert (dest/'pack').read_bytes()==b''.join(struct.pack('<I',len(b))+b for b in parts)
print('frames: binary, UTF-8, empty, 1 MiB boundary, rejected inputs, unpublished failures, five-file pack passed')
