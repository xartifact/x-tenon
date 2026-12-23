"""Generate fresh slot values after the recognizer is pinned. Score whole requests."""
import hashlib, json, random, statistics, sys, time
from pathlib import Path
here = Path(__file__).resolve().parent
sys.path.insert(0, str(here.parent / "session"))
from constraints import extract, Clarify

def generated(seed):
    rng = random.Random(seed)
    for _ in range(24):
        target = f"pkg{rng.randrange(10000)}.read{rng.randrange(10000000)}"
        name = f"key{rng.randrange(100000000)}"
        num = rng.randrange(10**19)
        left = rng.randrange(1, 25)
        right = left + rng.randrange(1, 10)
        yield f"给{target}追加U64参数{name}，调用时传入{num}。", f"{target} add-param {name} {num}"
        yield f"Rename {target} to {name}", f"{target} rename {name}"
        yield f"从{target}提取函数{name}", f"{target} extract {name}"
        yield f"Swap parameters {left} and {right} of {target}", f"{target} swap {left} {right}"
        yield f"Move {target} to {name}", f"{target} move {name}"
        yield f"Move {target} to {name}; rename {target} to {name} or default", "?"
        yield f"Add U64 parameter {name} to {target} with argument {num} and {num+1}", "?"
        yield f"将 {target} 改名为 {name}；将 {target} 改名为 other", "?"

def predict(text):
    try:
        facts = extract(text)
    except Clarify:
        return "?"
    for f in facts:
        evidence = [text.encode()[a:b].decode() for a, b in f.spans]
        assert evidence == [f.target, *map(str, f.args)]
    return ";".join(" ".join([f.target, f.op, *map(str, f.args)]) for f in facts)

def score(group, cases):
    observations = []
    for text, expected in cases:
        actual = predict(text)
        observations.append(dict(group=group, text=text, expected=expected, actual=actual))
    positives = [x for x in observations if x["expected"] != "?"]
    exact = sum(x["actual"] == x["expected"] for x in positives)
    wrong = sum(x["actual"] != "?" and x["actual"] != x["expected"] for x in observations)
    print(group, "exact", exact, "/", len(positives), "wrong accepts", wrong, "negatives", len(cases)-len(positives))
    return observations

if __name__ == "__main__":
    path = here / "seed.txt"
    if "--new" in sys.argv:
        with path.open("x") as fp:
            print(random.SystemRandom().getrandbits(64), file=fp)
    data = [line.split("\t") for line in (here/"cases.tsv").read_text().splitlines()]
    rows = score("direct", data[:16]) + score("variants", data[16:24]) + score("negative", data[24:])
    rows += score("generated", list(generated(int(path.read_text()))))
    evidence = here / "extraction.jsonl"
    if "--new" in sys.argv:
        with evidence.open("x") as fp:
            for row in rows:
                print(json.dumps(row, ensure_ascii=False), file=fp)
    assert rows == list(map(json.loads, evidence.read_text().splitlines()))
    timing = here / "timing.json"
    if "--new" in sys.argv:
        inputs = [row["text"] for row in rows]
        timings = []
        for _ in range(50):
            for text in inputs:
                t = time.perf_counter_ns()
                try:
                    extract(text)
                except Clarify:
                    pass
                timings.append(time.perf_counter_ns()-t)
        with timing.open("x") as fp:
            json.dump(timings, fp)
    samples = json.loads(timing.read_text())
    assert len(samples) == len(rows)*50
    print("warm extraction us p50 p95", statistics.median(samples)/1000, sorted(samples)[int(.95*len(samples))]/1000)
