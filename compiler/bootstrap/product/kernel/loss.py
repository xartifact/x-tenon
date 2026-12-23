"""Drop the second commit acknowledgement in a disposable copy."""
import json,shutil,subprocess,sys,tempfile
from pathlib import Path
data=Path(__file__).resolve().parents[1]/'delta'
with tempfile.TemporaryDirectory() as d:
    kit=Path(d)/'kit'
    shutil.copytree(sys.argv[1],kit)
    cmd=kit/'kernel'
    cmd.rename(kit/'actual')
    cmd.write_text('''#!/usr/bin/env python3
import subprocess,sys,os
with subprocess.Popen([os.path.join(os.path.dirname(sys.argv[0]),"actual")],stdout=subprocess.PIPE) as proc:
    # First revision B,H,P,D,C. Second identical revision B,H,C.
    replies=0
    for line in proc.stdout:
        if line.startswith(b'.'): replies+=1
        if replies==8:
            proc.terminate()
            break
        sys.stdout.buffer.write(line)
        sys.stdout.buffer.flush()
''')
    cmd.chmod(0o755)
    files=[data/f for f in ['shop.contract','rules.ten','limits.ten']]
    result=subprocess.run([kit/'tenon-contract','--incremental',*files],capture_output=True,timeout=15,
                          input=b'{"op":"refresh","base":1}\n{"op":"status"}\n')
    assert result.returncode and b'kernel' in result.stderr,(result.stderr,result.stdout)
    assert json.loads(result.stdout)['revision']==1
print('lost commit acknowledgement closes session without publishing revision 2')
