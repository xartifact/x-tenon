#!/bin/bash
set -euo pipefail
d=$(mktemp -d)
id=
cleanup(){
  if [[ -n $id ]];then docker rm -f "$id" >/dev/null;fi
  rm -rf "$d"
}
trap cleanup EXIT
cp bootstrap/product/intent/kit.sh "$d"
sed 's/for t in 0 1;do/for t in 0 1 2 3;do if [[ $t == 3 \&\& ! -f 3.pack ]];then continue;fi/' bootstrap/product/cross/migrated.sh >"$d/migrated.sh"
cp bootstrap/product/cross/kit-check.sh "$d"
cp "$1"/tenon-0.2.0-cli-linux-x86_64.tar.gz "$d/kit.tgz"
id=$(docker create --network none --platform linux/amd64 "${TENON_LINUX_IMAGE:-tenon-bootstrap:linux-amd64-2077}" /bin/bash -ec 'tar -xzf kit.tgz;bash kit-check.sh;bash kit.sh')
docker cp "$d/." "$id:/work"
tar -xzf "$1"/tenon-0.2.0-cli-macos-arm64.tar.gz -C "$d"
echo macOS-arm64
(cd "$d" && bash kit-check.sh && bash kit.sh)
echo Linux-x86_64
docker start -a "$id"
test "$(docker inspect -f '{{.State.ExitCode}}' "$id")" = 0
