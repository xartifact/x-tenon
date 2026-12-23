#!/bin/bash
# Run from compiler/ on macOS arm64, with the offline linux/amd64 image.
set -euo pipefail
export LC_ALL=C
test "$#" -eq 2 || { echo 'usage: bash release/build.sh compiler.c NEW_DIR' >&2;exit 2; }
test "$(uname -sm)" = 'Darwin arm64'
mkdir "$2"
out=$(cd "$2" && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
p=bootstrap/product
/usr/bin/clang -std=c11 -O1 "$1" -o "$tmp/first"
bash bootstrap/emit/selfhost.sh --from "$tmp/first" "$tmp/chain" >"$out/macos.txt"
cmp "$1" "$tmp/chain/third/compiler.c"
bash "$p/verify.sh" "$tmp/chain/third/compiler.c" >>"$out/macos.txt" 2>&1
bash "$p/kit.sh" "$tmp/chain/third/compiler.c" "$tmp/mac.tar.gz"
tar -xzf "$tmp/mac.tar.gz" -C "$tmp"
test "$("$tmp/tenon-cli/tenon" --version)" = 'tenon 0.2.0'
bash "$p/linux/run.sh" "$1" "$tmp/linux" >"$out/linux.txt" 2>&1 || { tail -25 "$out/linux.txt" >&2;exit 1; }
cmp "$tmp/tenon-cli/compiler.c" "$tmp/linux/tenon-cli/compiler.c"
python3 release/archive.py "$tmp/tenon-cli" "$out/tenon-0.2.0-cli-macos-arm64.tar.gz"
python3 release/archive.py "$tmp/linux/tenon-cli" "$out/tenon-0.2.0-cli-linux-x86_64.tar.gz"
(cd "$out" && shasum -a 256 *.tar.gz >SHA256SUMS && shasum -a 256 -c SHA256SUMS)
