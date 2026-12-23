"""Keep one live compiler, compare the same two versions for 100 edits."""

from trial import (
    Path,
    TemporaryDirectory,
    initial,
    write,
    Session,
    args,
    cli,
    cold,
    sites,
    subprocess,
    json,
    tasks,
)


def rss(session):
    return int(
        subprocess.check_output(["ps", "-o", "rss=", "-p", str(session.proc.pid)])
    )


with TemporaryDirectory() as tmp:
    root = Path(tmp)
    cache = root / "cache"
    cache.mkdir(mode=0o700)
    env = {"PATH": "", "TENON_CACHE": str(cache)}
    states = [initial(), initial()]
    f, name, good, bad, _ = tasks[0]
    at = states[0][f].index(bad, states[0][f].index(b"fn width(")) + len(b"b < ")
    states[1][f] = states[0][f][:at] + b"128" + states[0][f][at + 1 :]
    refs = []
    for data in states:
        write(root, data)
        refs.append(cold(root, data, env))
    write(root, states[0])
    with Session(cli, args, root, env) as s:
        samples = {0: rss(s)}
        for step in range(1, 101):
            i = step % 2
            r = s.patch(
                f, at, at + (1 if i else 3), "128" if i else "9", expected=s.snapshot
            )
            assert r["mode"] == "rebase"
            assert (s.snapshot, s.query(sites(states[i]))) == refs[i]
            if step in (1, 2, 10, 25, 50, 75, 100):
                samples[step] = rss(s)
        assert not list(cache.iterdir())
        assert (root / f).read_bytes() == states[0][f]
        print(json.dumps(dict(rssKiB=samples, rows=r["reusedRows"], matches=100)))
