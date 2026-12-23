#!/bin/bash
# Run from compiler/ with the directory containing the two release archives.
set -euo pipefail
d=$(mktemp -d)
id=
cleanup(){
  if [[ -n $id ]];then docker rm -f "$id" >/dev/null;fi
  rm -rf "$d"
}
trap cleanup EXIT
cp bootstrap/product/contracts/{*.contract,inline.sh,purity.sh,bounds.sh,after.txt} "$d/"
cp "$1"/tenon-0.2.0-cli-linux-x86_64.tar.gz "$d/kit.tgz"
cat >"$d/check.sh" <<'CHECK'
set -euo pipefail
(
  cd tenon-cli
  shasum -a 256 -c SHA256SUMS >/dev/null
  ./tenon build bootstrap/lexer.ten bootstrap/header/header.ten bootstrap/product/evidence.ten bootstrap/product/contract.ten --entry contract.start -o rebuilt
  cmp contract rebuilt
  ./tenon build bootstrap/{lexer,header/header,names/names,tree/tree,expr/expr,exports/exports,blocks/blocks,bindings/bindings,links/links}.ten bootstrap/product/audit.ten --entry audit.start -o rebuilt-audit
  cmp audit rebuilt-audit
)
bash inline.sh ./tenon-cli
bash purity.sh ./tenon-cli
bash bounds.sh ./tenon-cli | tee results
cmp after.txt results
./tenon-cli/tenon-contract --lower auto rates.contract >lowered
shasum -a 256 lowered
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
echo 'both native analyzers reproduced, identical lowered rates and automatic/exhaustive evidence hashes'
