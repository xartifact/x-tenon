"""Local end-to-end timing including CLI start, lowering, audit, build and execution."""
import json
from pathlib import Path
import platform
import statistics
import subprocess
import sys
import tempfile
import time

root = Path(__file__).resolve().parent
tool = Path(sys.argv[1]).resolve() / 'tenon-contract'
cases = {name: (root / (name + '.contract')).read_text() for name in ('rates', 'trial', 'edges', 'hidden')}
for name, threshold in [('late', 61), ('early', 59)]:
    cases[name] = cases['rates'].replace('if n < 60', f'if n < {threshold}')
cases['zero'] = cases['trial'].replace('return 12', 'return 0')
records = []
with tempfile.TemporaryDirectory() as work:
    for name, source in cases.items():
        (Path(work) / name).write_text(source)
    for trial in range(4):
        for mode in (('auto','all') if trial % 2 == 0 else ('all','auto')):
            elapsed = []
            count = failures = detected = 0
            for name in cases:
                start = time.perf_counter_ns()
                out = subprocess.check_output([tool, '--run', mode, name], cwd=work, timeout=60)
                elapsed.append((time.perf_counter_ns() - start) / 1e6)
                rows = out.splitlines()
                bad = sum(row.endswith(b'\tfalse') for row in rows)
                failures += bad
                detected += int(bad > 0)
                count += len(rows)
            assert (count, failures, detected) == ((292,7,4) if mode == 'auto' else (1792,10,4))
            records.append(dict(trial=trial, mode=mode, rows=count, failures=failures, detected=detected,
                                ms=elapsed, total_ms=sum(elapsed)))
print(json.dumps(dict(host=platform.platform(), cases=list(cases), records=records,
                      median_ms={mode: statistics.median(r['total_ms'] for r in records if r['mode']==mode)
                                 for mode in ('auto','all')}), indent=2))
