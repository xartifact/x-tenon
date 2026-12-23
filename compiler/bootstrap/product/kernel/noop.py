"""Deny staging or launching commands after the initial transaction."""
import json, shutil, subprocess, sys, tempfile
from pathlib import Path
base=Path(__file__).resolve().parents[1]/'delta'
files=[base/f for f in ('shop.contract','rules.ten','limits.ten')]
with tempfile.TemporaryDirectory() as d:
    kit=Path(d)/'kit'
    shutil.copytree(sys.argv[1],kit)
    driver=kit/'bootstrap/product/delta.pl'
    code=driver.read_text()
    for site in ['sub invoke {','sub write_file {','my $tmp=File::Temp->newdir();']:
        assert code.count(site)==1
        guard=' die "forbidden\\n" if -e "$root/sealed"; '
        code=code.replace(site,site+guard if site.endswith('{') else guard+site)
    driver.write_text(code)
    with subprocess.Popen([kit/'tenon-contract','--incremental',*files],stdin=subprocess.PIPE,
                          stdout=subprocess.PIPE,text=True) as p:
        first=json.loads(p.stdout.readline())
        (kit/'sealed').touch()
        def ask(q):
            print(json.dumps(q),file=p.stdin,flush=True)
            return json.loads(p.stdout.readline())
        for i in range(1,51):
            q={'op':'refresh'} if i%2 else {'op':'edit','files':{'1':files[1].read_text()}}
            reply=ask(dict(q,base=i))
            assert reply['revision']==i+1 and reply['snapshot']==first['snapshot']
            assert reply['facts']==first['facts']
            assert reply['delta']==dict(added={},resolved={},retired={},persisting=first['facts']['contracts'])
            assert reply['plan']==dict(changed=[],affected=[],retired=[],invalidated=[],evaluated=[],
                                       reused=sorted(first['plan']['evaluated']))
            assert ask(dict(q,base=i))==dict(error='stale',revision=i+1)
            assert ask(dict(op='status'))==reply
        p.stdin.close()
        assert p.wait(timeout=5)==0
print('50 identical refresh/edit + 50 stale + 50 status, staging and command guards passed')
