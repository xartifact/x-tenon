#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
if [[ $# == 0 ]];then
  if command -v shasum >/dev/null; then shasum -a 256 -c data.sha256; else sha256sum -c data.sha256; fi
  bun report.ts samples.jsonl | diff -u summary.json -
  exit
fi
[[ $1 == --measure && $(uname -sm) == "Darwin arm64" ]]
zig=${ZIG:-zig}
[[ $("$zig" version) == 0.17.1 ]]
out=$(mktemp -d)
echo "$out"
d=$(mktemp -d)
trap 'rm -rf "$d"' EXIT
cargo build --offline --locked --manifest-path ../../Cargo.toml
cli=$(cargo metadata --offline --locked --no-deps --format-version 1 --manifest-path ../../Cargo.toml | bun -e 'console.log((await Bun.stdin.json()).target_directory)')/debug/tenon
{ uname -sm; sw_vers; sysctl -n machdep.cpu.brand_string hw.memsize; clang --version; "$zig" version; rustc -V; cargo -V; go version; bun --version; shasum -a 256 "$cli"; } > "$out/tools.txt"
"$cli" build scan.ten --entry scan.start -o "$d/tenon" >/dev/null
# Use the identical emitted IR with an isolated clang driver for the O2 experiment.
mkdir "$d/bin"
export TENON_CLANG=$(command -v clang)
cat >"$d/bin/clang" <<'SH'
#!/bin/bash
if [[ " $* " == *" -c "* ]]; then exec "$TENON_CLANG" -O2 "$@"; fi
exec "$TENON_CLANG" "$@"
SH
chmod +x "$d/bin/clang"
PATH="$d/bin:$PATH" "$cli" build scan.ten --entry scan.start -o "$d/tenonO2" >/dev/null
clang -O2 scan.c -o "$d/c"
clang++ -std=c++20 -O2 scan.cpp -o "$d/cpp"
go build -o "$d/go" scan.go
rustc -C opt-level=2 -C overflow-checks=yes -o "$d/rustc" scan.rs
cp scan.rs "$d/"
printf '[package]\nname="scan"\nversion="0.1.0"\nedition="2024"\n[[bin]]\nname="scan"\npath="scan.rs"\n[profile.release]\nopt-level=2\noverflow-checks=true\n' > "$d/Cargo.toml"
cargo build --offline --release --manifest-path "$d/Cargo.toml" --target-dir "$d/target"
cp "$d/target/release/scan" "$d/cargo"
"$zig" build-exe scan.zig --cache-dir "$d/zcache" -O ReleaseSafe -fllvm -femit-bin="$d/zig"
bun bench.ts "$d" >"$out/samples.jsonl"
bun report.ts "$out/samples.jsonl" >"$out/summary.json"
