#!/bin/bash
set -euo pipefail
tmp=$(mktemp -d)
id=
cleanup(){
    if [[ -n $id ]]; then docker rm -f "$id" >/dev/null; fi
    rm -rf "$tmp"
}
trap cleanup EXIT
tar -xzf "$1"/tenon-0.2.0-cli-macos-arm64.tar.gz -C "$tmp"
(cd "$tmp/tenon-cli";shasum -a256 -c SHA256SUMS >/dev/null)
mkdir "$tmp/transfer"
cp "$1"/tenon-0.2.0-cli-linux-x86_64.tar.gz "$tmp/transfer/kit.tar.gz"
python3 -B - "$tmp" <<'PY'
from pathlib import Path
import tempfile,sys
root=Path(sys.argv[1]).resolve()
kit=root/"tenon-cli"
sys.path[:0]=[str(kit),"bootstrap/product/judgment"]
import session.decisions as decisions
from cases import make
assert Path(decisions.__file__).resolve().parent==kit/"session"
for i in range(4):
    with tempfile.TemporaryDirectory() as project:
        d=make(i,Path(project),kit/"tenon")
        for j,c in enumerate((d.original,*d.candidates)):
            dest=root/"transfer"/f"case{i}_{j}"
            decisions.materialize(dest,c.files)
            (dest/"expected").write_text(" ".join(map(str,c.values))+"\n")
            (dest/"hash").write_text(c.generated+"  cold.c\n")
PY
cat >"$tmp/transfer/test.sh" <<'TEST'
set -euo pipefail
tar -xzf kit.tar.gz
(cd tenon-cli && shasum -a256 -c SHA256SUMS >/dev/null)
count=0
for d in case*; do
    (
        cd "$d"
        ../tenon-cli/tenon emit app rates reserve --entry app.start -o cold.c
        shasum -a256 -c hash >/dev/null
        ../tenon-cli/tenon build app rates reserve --entry app.start -o run
        read -ra values <expected
        for j in "${!values[@]}";do
            code=0
            ./run "$j" >stdout 2>stderr || code=$?
            test ! -s stdout && test ! -s stderr && test "$code" = "${values[j]}" || exit 1
        done
    )
    count=$((count+1))
done
test "$count" = 25
echo "25 projects: 4 original + 21 accepted, identical generated C and native observations on macOS arm64 and Linux x86_64"
TEST
id=$(docker create --network none --platform linux/amd64 "${TENON_LINUX_IMAGE:-tenon-bootstrap:linux-amd64-2077}" /bin/bash test.sh)
docker cp "$tmp/transfer/." "$id:/work"
docker start -a "$id"
test "$(docker inspect -f '{{.State.ExitCode}}' "$id")" = 0
