#!/bin/bash
set -euo pipefail
d=$(mktemp -d)
id=
cleanup(){
    if [[ -n $id ]];then docker rm -f "$id" >/dev/null;fi
    rm -rf "$d"
}
trap cleanup EXIT
cp bootstrap/product/composition/kit.sh "$d"
if [[ ${2:-} == --choices ]];then touch "$d/choices";fi
cp "$1"/tenon-0.2.0-cli-linux-x86_64.tar.gz "$d/kit.tgz"
id=$(docker create --network none --platform linux/amd64 "${TENON_LINUX_IMAGE:-tenon-bootstrap:linux-amd64-2077}" /bin/bash -ec 'tar -xzf kit.tgz;bash kit.sh')
docker cp "$d/." "$id:/work"
tar -xzf "$1"/tenon-0.2.0-cli-macos-arm64.tar.gz -C "$d"
(cd "$d" && bash kit.sh) >"$d/mac"
docker start -a "$id" >"$d/linux"
test "$(docker inspect -f '{{.State.ExitCode}}' "$id")" = 0
cmp "$d/mac" "$d/linux"
docker cp "$id:/work/compiler.c" "$d/linux.c"
cmp "$d/compiler.c" "$d/linux.c"
echo "macOS arm64 + Linux x86_64, same C"
cat "$d/mac"
