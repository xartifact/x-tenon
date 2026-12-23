from pathlib import Path
import tempfile,sys,json
from cases import make,CASES


def report(i,d):
    return dict(request=CASES[i][0],probes=d.probes,initial=d.original.values,rules=d.rules,
                accepted=[dict(values=c.values,c=c.generated) for c in d.candidates],excluded=d.excluded)


if __name__=="__main__":
    for i in range(len(CASES)):
        with tempfile.TemporaryDirectory() as tmp:
            d=make(i,Path(tmp),sys.argv[1])
            print(json.dumps(report(i,d),ensure_ascii=False),flush=True)
