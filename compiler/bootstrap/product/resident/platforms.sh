#!/bin/bash
set -euo pipefail
d=$(mktemp -d)
id=
cleanup(){
  if [[ -n $id ]];then docker rm -f "$id" >/dev/null;fi
  rm -rf "$d"
}
trap cleanup EXIT
cp bootstrap/product/compact/{overlap.contract,expected.txt,reuse.sh} "$d/"
cp "$1"/tenon-0.2.0-cli-linux-x86_64.tar.gz "$d/kit.tgz"
cat >"$d/check.sh" <<'CHECK'
set -euo pipefail
(
  cd tenon-cli
  shasum -a 256 -c SHA256SUMS >/dev/null
  ./tenon emit bootstrap/lexer.ten bootstrap/header/header.ten bootstrap/product/evidence.ten bootstrap/product/compact.ten --entry compact.start -o compact.c
  /usr/bin/clang -std=c11 -O1 -I. -c bootstrap/product/encode.c -o rebuilt.o
  cmp encode.o rebuilt.o
)
cli=./tenon-cli/tenon-contract
"$cli" --prepare pinned overlap.contract
"$cli" --json overlap.contract >facts
"$cli" --repeat pinned --json | cmp - facts
{ for ((i=0;i<100;i++));do echo run;done;echo stats;echo quit; } | "$cli" --session pinned >log
test "$(wc -l <log)" -eq 102
head -1 log | grep -q '"ready":true'
tail -1 log | grep -q '"runs":100'
sed -n '2,101p' log | uniq | cmp - facts
sed 's/return 8/return 4 - n/' overlap.contract >bad
"$cli" --prepare broken bad
if echo run | "$cli" --session broken >trap.log 2>error;then exit 1;else test $? = 70;fi
test "$(wc -l <trap.log)" -eq 1
grep -q underflow error
cat facts
CHECK
id=$(docker create --network none --platform linux/amd64 "${TENON_LINUX_IMAGE:-tenon-bootstrap:linux-amd64-2077}" /bin/bash -ec 'tar -xzf kit.tgz;bash check.sh')
docker cp "$d/." "$id:/work"
tar -xzf "$1"/tenon-0.2.0-cli-macos-arm64.tar.gz -C "$d"
echo macOS-arm64
(cd "$d" && bash check.sh)
echo Linux-x86_64
docker start -a "$id"
test "$(docker inspect -f '{{.State.ExitCode}}' "$id")" = 0
docker cp "$id:/work/facts" "$d/linux"
cmp "$d/linux" "$d/facts"
echo 'encoder object reproduced, 100 runs and late trap per platform, native JSON identical'
