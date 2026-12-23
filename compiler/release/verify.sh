#!/bin/bash
# Run from compiler/. Verify both release archives and extracted CLIs.
set -euo pipefail
export LC_ALL=C
out=$(cd "$1" && pwd)
(cd "$out" && shasum -a 256 -c SHA256SUMS)
d=$(mktemp -d)
id=
cleanup() {
  if [[ -n $id ]];then docker rm -f "$id" >/dev/null;fi
  rm -rf "$d"
}
trap cleanup EXIT
cat >"$d/check.sh" <<'CHECK'
set -euo pipefail
cd tenon-cli
shasum -a 256 -c SHA256SUMS >/dev/null
test "$(./tenon --version)" = 'tenon 0.2.0'
test "$(./tenon -V)" = 'tenon 0.2.0'
test -z "$(find . -name '*.tenon' -print -quit)"
./tenon check examples/main.ten --entry app.start
./tenon build examples/main.ten --entry app.start -o ../demo
code=0
../demo || code=$?
test "$code" = 42
bash bootstrap/product/build.sh compiler.c ../rebuilt
cmp tenon ../rebuilt
echo "$(uname -sm) $(./tenon --version), example exit 42, rebuilt CLI identical"
CHECK
for arch in macos-arm64 linux-x86_64;do
  kit="$out/tenon-0.2.0-cli-$arch.tar.gz"
  mkdir "$d/$arch"
  tar -xzf "$kit" -C "$d/$arch"
  python3 release/archive.py "$d/$arch/tenon-cli" "$d/$arch/check.tar.gz"
  cmp "$kit" "$d/$arch/check.tar.gz"
done
cmp "$d/macos-arm64/tenon-cli/compiler.c" "$d/linux-x86_64/tenon-cli/compiler.c"
(cd "$d/macos-arm64" && bash ../check.sh)
id=$(docker create --network none --platform linux/amd64 "${TENON_LINUX_IMAGE:-tenon-bootstrap:linux-amd64-2077}" /bin/bash check.sh)
docker cp "$d/check.sh" "$id:/work/check.sh"
docker cp "$d/linux-x86_64/tenon-cli" "$id:/work/"
docker start -a "$id"
test "$(docker inspect -f '{{.State.ExitCode}}' "$id")" = 0
for suite in intent execution resident compact contracts decision;do
  bash "bootstrap/product/$suite/platforms.sh" "$out"
done
