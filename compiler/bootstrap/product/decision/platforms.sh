#!/bin/bash
# From compiler/, pass directory containing both archives.
set -euo pipefail
d=$(mktemp -d)
id=
cleanup(){
  if [[ -n $id ]];then docker rm -f "$id" >/dev/null;fi
  rm -rf "$d"
}
trap cleanup EXIT
cp bootstrap/product/decision/{collect.sh,*.ten,*.decision,rows.tsv,contracts.sh} "$d/"
cp "$1"/tenon-0.2.0-cli-linux-x86_64.tar.gz "$d/kit.tgz"
cat >"$d/check.sh" <<'CHECK'
set -euo pipefail
(
  cd tenon-cli
  shasum -a 256 -c SHA256SUMS >/dev/null
  ./tenon build bootstrap/lexer.ten bootstrap/header/header.ten bootstrap/product/evidence.ten bootstrap/product/decision.ten --entry decision.start -o rebuilt
  cmp decision rebuilt
)
bash contracts.sh ./tenon-cli
bash collect.sh ./tenon-cli --lower >lowered
bash collect.sh ./tenon-cli --run >actual
cmp actual rows.tsv
shasum -a 256 lowered actual
CHECK
id=$(docker create --network none --platform linux/amd64 "${TENON_LINUX_IMAGE:-tenon-bootstrap:linux-amd64-2077}" /bin/bash -ec 'tar -xzf kit.tgz;bash check.sh')
docker cp "$d/." "$id:/work"
tar -xzf "$1"/tenon-0.2.0-cli-macos-arm64.tar.gz -C "$d"
echo macOS-arm64
(cd "$d" && bash check.sh)
echo Linux-x86_64
docker start -a "$id"
test "$(docker inspect -f '{{.State.ExitCode}}' "$id")" = 0
docker cp "$id:/work/lowered" "$d/linux"
cmp "$d/linux" "$d/lowered"
echo 'both decision binaries reproduced locally, lowering and 94 rows identical across platforms'
