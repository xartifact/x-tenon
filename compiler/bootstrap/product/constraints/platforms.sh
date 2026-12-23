#!/bin/bash
set -euo pipefail
tmp=$(mktemp -d)
id=
cleanup(){
    if [[ -n "$id" ]]; then docker rm -f "$id" >/dev/null; fi
    rm -rf "$tmp"
}
trap cleanup EXIT
for platform in macos-arm64 linux-x86_64; do
    mkdir "$tmp/$platform"
    tar -xzf "$1/tenon-0.2.0-cli-$platform.tar.gz" -C "$tmp/$platform"
    (
        cd "$tmp/$platform/tenon-cli"
        shasum -a256 -c SHA256SUMS >/dev/null
        echo 'module app import shop pub fn start()->U64{return shop.price(4)}' > main
        echo 'module shop pub fn price(n: U64)->U64{return n + 6}' > store
    )
done
id=$(docker create -i --network none --platform linux/amd64 "${TENON_LINUX_IMAGE:-tenon-bootstrap:linux-amd64-2077}" ./tenon serve main store --entry app.start --incremental)
docker cp "$tmp/linux-x86_64/tenon-cli/." "$id:/work"
printf '#!/bin/bash\nexec docker start -ai %s\n' "$id" >"$tmp/linux"
chmod +x "$tmp/linux"
for platform in macos-arm64 linux-x86_64; do
    (
        cd "$tmp/$platform/tenon-cli"
        cli=./tenon
        if [[ $platform == linux* ]]; then cli=../../linux; fi
        python3 -B - "$cli" "${2:-}" <<'PY'
from session.client import Session
import sys
with Session(sys.argv[1], ["main","store","--entry","app.start","--incremental"]) as s:
    if sys.argv[2]=="--preview":
        from pathlib import Path
        from session.approval import Review
        assert s.contents(expected=s.snapshot)==tuple((f,Path(f).read_bytes()) for f in ("main","store"))
    if sys.argv[2] in ("--ground","--question","--preview"):
        if sys.argv[2]=="--question":
            from session.clarification import question
            rev = s.snapshot
            q = question(s,"shop.price 改叫 amountDue 还是 itemCost？",
                         "? shop.price amountDue itemCost",expected=rev)
            assert q.alternatives==("amountDue","itemCost") and s.snapshot==rev
        from session.grounding import Question
        before = s.snapshot
        q = s.ground("Rename shop.price to low or high.", "? name low high", expected=before)
        assert q == Question("name",("low","high")) and s.snapshot==before
        req = s.ground("在 shop.price 末尾增加参数 regionCode，给所有调用点传 43。",
                       "add-param shop.price regionCode 43", expected=before)
    else:
        req = s.bind("Add U64 parameter regionCode to shop.price with argument 43", expected=s.snapshot)
    n, = [o.number for o in req.options if o.op=="add-param"]
    print(req.submit(str(n))["cSha256"])
    if sys.argv[2]=="--preview":
        assert s.contents(expected=s.snapshot)==(
            ("main",b"module app import shop pub fn start()->U64{return shop.price(4, 43)}\n"),
            ("store",b"module shop pub fn price(n: U64, regionCode: U64)->U64{return n + 6}\n"))
PY
    ) > "$tmp/$platform.result"
done
test "$(docker inspect -f '{{.State.ExitCode}}' "$id")" = 0
cmp "$tmp/macos-arm64.result" "$tmp/linux-x86_64.result"
cd "$tmp/macos-arm64/tenon-cli"
echo 'module app import shop pub fn start()->U64{return shop.price(4, 43)}' > main
echo 'module shop pub fn price(n: U64, regionCode: U64)->U64{return n + 6}' > store
./tenon emit main store --entry app.start -o cold.c
shasum -a256 cold.c | cut -d' ' -f1 | cmp - "$tmp/macos-arm64.result"
echo "Host binding on macOS arm64 and Linux x86_64 CLIs matched cold C"
cat "$tmp/macos-arm64.result"
