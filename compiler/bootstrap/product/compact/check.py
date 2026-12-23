"""Independent reconstruction of every (contract, input) violation."""
from pathlib import Path
import subprocess, sys, tempfile, re

def verify(rows, summary):
    expected = {}
    failed = set()
    for i, row in enumerate(rows.splitlines()):
        x, y, *rules, passed = row.split('\t')
        assert int(x.split('=')[1]) == i
        for rule in rules:
            k, v = rule.split('=')
            if v == 'false':
                expected.setdefault(k, set()).add(i)
                failed.add(i)
        assert (i in failed) == (passed == 'false')
    h, *lines = summary.splitlines()
    assert i == 255 and h == f'checked=256 failed={len(failed)}'
    actual = {}
    for line in lines:
        k, example, ranges = re.fullmatch(r'(require\.\w+) sample=(\d+) ranges=(.+)', line).groups()
        assert k not in actual
        values = actual[k] = set()
        last = -2
        for interval in ranges.split(','):
            ends = list(map(int, interval.split('..')))
            assert len(ends) in [1,2] and last+1 < ends[0] <= ends[-1] <= 255
            values.update(range(ends[0], ends[-1]+1))
            last = ends[-1]
        assert int(example) == min(values)
    assert actual == expected

if __name__ == '__main__':
    with tempfile.TemporaryDirectory() as d:
        p = Path(d)/'rows'
        def run(rows, valid=True):
            p.write_text(rows)
            out = subprocess.run([sys.argv[1],p], capture_output=True, text=True,timeout=5)
            if valid:
                assert out.returncode == 0, out
                verify(rows,out.stdout)
            else:
                assert out.returncode == 2 and not out.stdout, out
        def make(groups):
            return ''.join(f'choose.x={i}\tobserve.result=18446744073709551615\t'+
                 ''.join(f'require.c{j}={str(i not in g).lower()}\t' for j,g in enumerate(groups))+
                 str(all(i not in g for g in groups)).lower()+'\n' for i in range(256))
        for groups in [[set()], [range(256)], [range(0,256,2),range(1,256,2)],
                       [range(7,13),range(9,19),{0,255}], [{i,255} for i in range(30)]]:
            run(make(groups))
        s=make([set(),{1}])
        for bad in [s[:-1],s+s,s.replace('x=2\t','x=1\t'),s.replace('c1','c0'),s.replace('c1','c2',1),
                    s.replace('615','616',1), s.replace('true\n','false\n',1),s.replace('true','t',1),
                    make([set()]*31),s.split('\n',1)[1],s.replace('x=0','x=00',1)]:
            run(bad, False)
        print('5 domain shapes reconstructed, 11 invalid streams rejected atomically')
