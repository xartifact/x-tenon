"""Exercise a single committed executable across edits and faults."""
from pathlib import Path
import json,os,shutil,subprocess,sys,tempfile
data=Path(__file__).resolve().parents[1]/'delta'
kit=Path(sys.argv[1]).resolve()
cli=kit/'tenon-contract'
with tempfile.TemporaryDirectory() as d:
    root=Path(d)
    tmp=root/'stage'
    tmp.mkdir()
    rules=root/'rules.ten'
    files=[data/'shop.contract',rules,data/'limits.ten']
    def source(extra):
        return (data/'rules.ten').read_text().replace('return n }',f'return n + {extra} }}')
    safe=2**64-256
    rules.write_text(source(safe))
    def check_rows(reply,text):
        rules.write_text(text)
        expected=json.loads(subprocess.check_output([cli,'--json',*files],timeout=20))
        assert reply['facts']==expected,(reply,expected)
    def runs():
        return list(tmp.glob('*/run'))
    with subprocess.Popen([cli,'--incremental','--reuse-native',*files],env=dict(os.environ,TMPDIR=str(tmp)),
                          stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True) as p:
        def ask(q):
            print(json.dumps(q),file=p.stdin,flush=True)
            return json.loads(p.stdout.readline())
        def change(base,text):
            return ask(dict(op='edit',base=base,files={'1':text}))
        initial=json.loads(p.stdout.readline())
        check_rows(initial,source(safe))
        [program]=runs()
        original=program.stat().st_ino
        # Only n=255 overflows. None of the preceding rows may reach the client.
        assert change(1,source(safe+1))==dict(error='execute',revision=1)
        assert ask(dict(op='status'))==initial
        assert runs()==[program] and program.stat().st_ino==original
        current=change(1,source(safe-1))
        assert current['revision']==2 and current['snapshot']!=initial['snapshot']
        check_rows(current,source(safe-1))
        assert runs()==[program] and program.stat().st_ino==original
        # Force a different outcome with the same generated identifier positions.
        digits='0'*19+'1'
        changed=change(2,source(digits))
        check_rows(changed,source(digits))
        assert changed['facts']!=current['facts'] and runs()==[program]
        program.write_bytes(b'broken')
        fixed=change(3,source('0'*19+'2'))
        check_rows(fixed,source('0'*19+'2'))
        assert len(runs())==1 and not program.exists()
        rev=4
        for i in range(1,6):
            text=source(1).replace('return n + 1','return n'+' + 1'*(i+1))
            reply=change(rev,text)
            rev+=1
            assert reply['revision']==rev and len(runs())==min(4,i+1),reply
        assert ask(dict(op='status'))==reply
        p.stdin.close()
        assert p.wait(timeout=10)==0
    assert not runs(),runs()
print('same executable, late overflow rollback, changed facts, damaged binary rebuild, four-entry cap and cleanup passed')

# Capture a valid parameter frame for a negative replay test in a private kit.
with tempfile.TemporaryDirectory() as d:
    tmp=Path(d)
    copy=tmp/'kit'
    shutil.copytree(kit,copy)
    driver=copy/'bootstrap/product/delta.pl'
    text=driver.read_text()
    line="    my $rows=invoke('execute',"
    assert text.count(line)==1
    driver.write_text(text.replace(line,r'''    write_file("$root/params",read_bytes("$tmp/values"));
    write_file("$root/program",read_bytes("$entry->{dir}/run"));
'''+line))
    files=[data/f for f in ['shop.contract','rules.ten','limits.ten']]
    response=json.loads(subprocess.check_output([copy/'tenon-contract','--incremental','--reuse-native',*files],
                                                 input=b'',timeout=20))
    program=copy/'program'
    program.chmod(0o700)
    params=copy/'params'
    frame=params.read_bytes()
    header,body=frame.split(b'\n',1)
    key,snapshot,mask=header.decode().split()
    assert snapshot==response['snapshot']
    result=subprocess.check_output([program,mask,snapshot,params])
    assert len(result.splitlines())==256
    for invalid in [frame.replace(key.encode(),b'0'*64,1),frame.replace(snapshot.encode(),b'0'*64,1),
                    header+b'0\n'+body,frame[:-1],frame+b'1\n',header+b'\n18446744073709551616\n'+body.split(b'\n',1)[1]]:
        params.write_bytes(invalid)
        r=subprocess.run([program,mask,snapshot,params],capture_output=True,timeout=10)
        assert r.returncode==76 and not r.stdout
print('wrong template, snapshot, mask, truncation, trailing data and out-of-range parameter rejected')
