from pathlib import Path
import hashlib,json,subprocess,sys,tempfile,select
from reference import reference

def receive(proc):
    assert select.select([proc.stdout],[],[],8)[0], 'session deadline exceeded'
    return json.loads(proc.stdout.readline())

def send(proc,cmd):
    proc.stdin.write(cmd+b'\n')
    proc.stdin.flush()
    return receive(proc)

def open_session(cli,d):
    p=subprocess.Popen([cli,'--session',d],stdin=subprocess.PIPE,stdout=subprocess.PIPE,bufsize=0)
    ready=receive(p)
    assert ready['ready'] and ready['snapshot']==hashlib.sha256((d/'snapshot').read_bytes()).hexdigest()
    return p,ready

def stop(p):
    p.stdin.write(b'quit\n')
    p.stdin.close()
    assert p.wait(timeout=5)==0 and not p.stdout.read()

if __name__=='__main__':
    cli=Path(sys.argv[1]).resolve()/'tenon-contract'
    base=Path(__file__).resolve().parents[1]
    with tempfile.TemporaryDirectory() as tmp:
        a,b=Path(tmp)/'a',Path(tmp)/'b'
        src=Path(tmp)/'src'
        def prepare(path,source):
            src.write_text(source)
            subprocess.run([cli,'--prepare',path,src],check=True)
            rows=subprocess.check_output([cli,'--repeat',path,'--full'],text=True)
            expected=reference(rows)
            for args in [('--json',src),('--repeat',path,'--json')]:
                assert json.loads(subprocess.check_output([cli,*args]))==expected
            return expected
        code=(base/'compact/overlap.contract').read_text()
        x=prepare(a,code)
        y=prepare(b,(base/'contracts/rates.contract').read_text())
        src.unlink()
        p,r=open_session(cli,a)
        q,s=open_session(cli,b)
        assert r['pid']!=s['pid'] and x!=y
        assert send(p,b'stats')==dict(pid=r['pid'],runs=0)
        assert 'error' in send(p,b'invalid')
        (a/'program').write_bytes(b'changed')
        assert subprocess.run([cli,'--session',a],capture_output=True).returncode==3
        for i in range(64):
            assert send(p,b'run')==x and send(q,b'run')==y
        for proc,ready in [(p,r),(q,s)]:
            assert send(proc,b'stats')==dict(pid=ready['pid'],runs=64)
            stop(proc)
        for cmd,rc in [(b'',0),(b'run',2),(b'run\0\n',2),(b'x'*64+b'\n',2)]:
            proc,_=open_session(cli,b)
            out,_=proc.communicate(cmd,timeout=5)
            assert proc.returncode==rc and not out
        src.write_text(code.replace('return 8','return 4 - n'))
        broken=Path(tmp)/'broken'
        subprocess.run([cli,'--prepare',broken,src],check=True)
        proc,_=open_session(cli,broken)
        out,_=proc.communicate(b'run\n',timeout=5)
        assert proc.returncode==70 and not out
    print('two pinned sessions x64, JSON/TSV equivalence, drift, malformed frames, EOF, late trap passed')
