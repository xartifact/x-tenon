#!/bin/bash
set -euo pipefail
tmp=$(mktemp -d)
id=
cleanup(){
    if [[ -n $id ]]; then docker rm -f "$id" >/dev/null; fi
    rm -rf "$tmp"
}
trap cleanup EXIT
for platform in macos-arm64 linux-x86_64; do
    mkdir "$tmp/$platform"
    tar -xzf "$1/tenon-0.2.0-cli-$platform.tar.gz" -C "$tmp/$platform"
    (
        cd "$tmp/$platform/tenon-cli"
        shasum -a256 -c SHA256SUMS >/dev/null
        echo 'module app import shop import fees pub fn start()->U64{return shop.price(4) + fees.price(9)}' > main
        echo 'module shop pub fn price(n: U64)->U64{return n + 6} fn idle()->U64{return 1}' > store
        echo 'module fees pub fn price(n: U64)->U64{return n + 1}' > rates
    )
done
id=$(docker create -i --network none --platform linux/amd64 "${TENON_LINUX_IMAGE:-tenon-bootstrap:linux-amd64-2077}" ./tenon serve main store rates --entry app.start --incremental)
docker cp "$tmp/linux-x86_64/tenon-cli/." "$id:/work"
printf '#!/bin/bash\nexec docker start -ai %s\n' "$id" >"$tmp/linux"
chmod +x "$tmp/linux"
for platform in macos-arm64 linux-x86_64; do
    (
        cd "$tmp/$platform/tenon-cli"
        cli=./tenon
        if [[ $platform == linux* ]]; then cli=../../linux; fi
        python3 -B - "$cli" <<'PY'
from session.client import Session
from session.migration import MigrationReview
import sys
from pathlib import Path
files=["main","store","rates"]
with Session(sys.argv[1],[*files,"--entry","app.start","--incremental"]) as s:
    rev=s.snapshot
    original=s.contents(expected=rev)
    c=s.send("migration "+rev+" shop.price fees quoted")
    assert c["steps"]==[dict(op="rename",value="quoted"),dict(op="move",value="fees")]
    assert s.contents(expected=rev)==original
    result=s.bind("Rename shop.price to quoted; Move shop.price to fees",expected=rev)
    ids=result._selections()
    out=result.submit(" ".join(map(str,ids)))
    assert s.snapshot==c["result"]
    edited=s.contents(expected=s.snapshot)
    assert b"fees.quoted(4) + fees.price(9)" in dict(edited)["main"]
    print(out["cSha256"])
if sys.argv[1]=="./tenon":
    r=MigrationReview("./tenon",".",files,"app.start",trusted_sample=True)
    doc=r.propose("Rename shop.price to quoted and move it to fees.","shop.price fees.quoted")
    assert r.approve(doc["approvalId"],doc)==edited and doc["sample"][0][0]==20
PY
    ) >"$tmp/$platform.result"
done
test "$(docker inspect -f '{{.State.ExitCode}}' "$id")" = 0
cmp "$tmp/macos-arm64.result" "$tmp/linux-x86_64.result"
echo 'macOS arm64 and Linux x86_64: original untouched, same-name call isolated, scheduled snapshot matched commit and identical C'
cat "$tmp/macos-arm64.result"
