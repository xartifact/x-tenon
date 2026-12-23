"""Sample native worker RSS in KiB on macOS. The shell parent is excluded."""
from pathlib import Path
import json,subprocess,sys,tempfile
from session import open_session,send,stop
from reference import reference

kit=Path(sys.argv[1]).resolve()
cli=kit/'tenon-contract'
src=Path(__file__).resolve().parents[1]/'compact/overlap.contract'
with tempfile.TemporaryDirectory() as tmp:
    d=Path(tmp)/'work'
    subprocess.run([cli,'--prepare',d,src],check=True)
    expected=reference(subprocess.check_output([cli,'--repeat',d,'--full'],text=True))
    p,info=open_session(cli,d)
    rss={}
    try:
        for i in range(1,10001):
            assert send(p,b'run')==expected
            if i in {1,10,100,1000,5000,10000}:
                assert send(p,b'stats')==dict(pid=info['pid'],runs=i)
                rss[i]=int(subprocess.check_output(['ps','-o','rss=','-p',str(info['pid'])]))
    finally:
        stop(p)
    print(json.dumps(dict(requests=i,inputs=i*256,workerKiB=rss),indent=2))
