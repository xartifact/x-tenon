"""Diagnostic timings of repeat stages, separate from end-to-end trials."""
from pathlib import Path
import subprocess, sys, tempfile, statistics, json
from time import perf_counter_ns

kit=Path(sys.argv[1]).resolve()
src=Path(__file__).resolve().parent/'overlap.contract'
with tempfile.TemporaryDirectory() as d:
    prepared=Path(d)/'p'
    subprocess.run([kit/'tenon-contract','--prepare',prepared,src],check=True)
    stages=[]
    for i in range(12):
        row={}
        with tempfile.TemporaryDirectory() as work:
            def stage(name,*args):
                start=perf_counter_ns()
                out=subprocess.check_output(args,cwd=work,timeout=30)
                row[name]=(perf_counter_ns()-start)/1e6
                return out
            stage('copy','cp',prepared/'program',prepared/'snapshot',prepared/'SHA256SUMS','.')
            hashes=stage('checksum','shasum','-a','256','program','snapshot')
            assert hashes==(prepared/'SHA256SUMS').read_bytes()
            first=stage('copied_first','./program')
            assert first==stage('copied_again','./program')
            assert first==stage('original',prepared/'program')
            stages.append(row)
    print(json.dumps(dict(median_ms={k:statistics.median(s[k] for s in stages) for k in stages[0]},samples=stages),indent=2))
