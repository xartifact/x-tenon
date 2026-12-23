#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../.."
d=result/wide

checksum() {
  if command -v shasum >/dev/null 2>&1; then
    shasum -a 256 "$@"
  else
    sha256sum "$@"
  fi
}

if [[ $# == 0 ]]; then
  (cd "$d" && checksum -c data.sha256)
  bun "$d/report.ts" | diff -u "$d/summary.json" -
  bun "$d/page.ts" | diff -u "$d/compare.html" -
  exit
fi
[[ "$1" == "--measure" && "$(uname -sm)" == "Darwin arm64" ]]
out=$(mktemp -d)
echo "$out"
# Resolve an explicit Zig executable first. Otherwise use the recorded upstream distribution.
if [[ -z "${ZIG:-}" ]]; then
  meta=../research/01-build-costs/evidence/zig.json
  tools=$(mktemp -d)
  trap 'rm -rf "$tools"' EXIT
  curl -fsSL --retry 2 "$(jq -r .tarball "$meta")" -o "$tools/zig.tar.xz"
  echo "$(jq -r .shasum "$meta")  $tools/zig.tar.xz" | shasum -a 256 -c -
  tar -xf "$tools/zig.tar.xz" -C "$tools"
  export ZIG="$tools/zig-aarch64-macos-0.17.1/zig"
fi
[[ "$("$ZIG" version)" == "0.17.1" ]]
cargo build --locked --offline
target=$(cargo metadata --offline --locked --no-deps --format-version 1 | bun -e 'console.log((await Bun.stdin.json()).target_directory)')
cli="$target/debug/tenon"
{
  uname -sm
  sw_vers
  sysctl -n machdep.cpu.brand_string hw.memsize
  bun --version
  "$ZIG" version
  clang --version
  clang++ --version
  xcrun --sdk macosx --show-sdk-version
  go version
  rustc -V
  cargo -V
  shasum -a 256 "$cli"
} >"$out/tools.txt"
bun native/compare/bench.ts "$cli" 20 result --wide >"$out/build.jsonl"
bun result/paths.ts "$cli" --wide >"$out/paths.jsonl"
bun "$d/controls.ts" >"$out/controls.jsonl"
bun "$d/report.ts" "$out" >"$out/summary.json"
bun "$d/page.ts" "$out" >"$out/compare.html"
