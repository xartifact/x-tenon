#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"

checksum() {
  if command -v shasum >/dev/null 2>&1; then
    shasum -a 256 "$@"
  else
    sha256sum "$@"
  fi
}

cargo fmt --check
cargo clippy --offline --locked --all-targets -- -D warnings
cargo test --offline --locked
cargo build --offline --locked
target=$(cargo metadata --offline --locked --no-deps --format-version 1 | bun -e 'console.log((await Bun.stdin.json()).target_directory)')
cli="$target/debug/tenon"
test "$("$cli" --version)" = 'tenon 0.2.0'
test "$("$cli" -V)" = 'tenon 0.2.0'
bun baseline/compare.ts "$cli" | diff -u baseline/cases.jsonl -
checksum -c baseline/small.sha256
bun baseline/small.ts "$cli" | diff -u baseline/score.jsonl -
checksum -c native/small.sha256
bun native/replay.ts "$cli" | diff -u native/score.jsonl -
checksum -c views/small.sha256
bun views/report.ts | diff -u views/summary.jsonl -
bun views/replay.ts "$cli" | diff -u views/score.jsonl -
checksum -c edit/data.sha256
bun views/report.ts edit/before.jsonl | diff -u edit/before-summary.jsonl -
bun views/report.ts edit/raw.jsonl | diff -u edit/summary.jsonl -
bun edit/replay.ts "$cli" | diff -u edit/score.jsonl -
checksum -c flow/data.sha256
for trial in raw repeat; do
  bun views/report.ts "flow/$trial.jsonl" | diff -u "flow/$trial-summary.jsonl" -
done
bun flow/replay.ts "$cli" | diff -u flow/score.jsonl -
checksum -c result/data.sha256
bun views/report.ts result/raw.jsonl | diff -u result/summary.jsonl -
bun result/stats.ts | diff -u result/paths-summary.jsonl -
bun result/replay.ts "$cli" | diff -u result/score.jsonl -
bash result/wide/run.sh
bun modules/visibility.ts "$cli"
checksum -c modules/data.sha256
bun modules/replay.ts "$cli" | diff -u modules/score.jsonl -
checksum -c calls/data.sha256
bun calls/replay.ts "$cli" | diff -u calls/score.jsonl -
bun records/migration.ts "$cli"
checksum -c records/data.sha256
bun records/replay.ts "$cli" | diff -u records/score.jsonl -
checksum -c patterns/data.sha256
bun patterns/replay.ts "$cli" | diff -u patterns/score.jsonl -
checksum -c methods/data.sha256
bun methods/replay.ts "$cli" | diff -u methods/score.jsonl -
checksum -c integration/data.sha256
bun integration/replay.ts "$cli" integration/raw.jsonl | diff -u integration/score.jsonl -
checksum -c agent/data.sha256
bun agent/replay.ts agent/raw.jsonl | diff -u agent/score.jsonl -
checksum -c agent/v2/data.sha256
TENON="$cli" bun agent/v2/replay.ts | diff -u agent/v2/score.jsonl -
dir=$(mktemp -d)
trap 'rm -rf "$dir"' EXIT
"$cli" build stdio/scan.ten --entry demo.start -o "$dir/scan" >/dev/null
printf 'abc' > "$dir/abc.txt"
: > "$dir/empty.txt"
mkdir -p "$dir/adir"
printf 'abc' > "$dir/denied.txt"
chmod u-r "$dir/denied.txt"
run() {
  local code=0
  "$dir/scan" "$1" > "$dir/out" 2> "$dir/err" || code=$?
  printf 'exit=%s stdout=' "$code"
  cat "$dir/out"
  printf ' stderr='
  cat "$dir/err"
  printf '\n'
}
if [[ "$(id -u)" == "0" ]]; then
  echo "scan permission case requires non-root; skipped" >&2
  {
    run "$dir/abc.txt"
    run "$dir/empty.txt"
    run "$dir/nope.txt"
    run "$dir/adir"
  } | diff -u <(head -n 4 stdio/scan-expect.txt) -
else
  {
    run "$dir/abc.txt"
    run "$dir/empty.txt"
    run "$dir/nope.txt"
    run "$dir/adir"
    run "$dir/denied.txt"
  } | diff -u stdio/scan-expect.txt -
fi
chmod u+r "$dir/denied.txt"

checksum -c loops/data.sha256
bun loops/safety.ts "$cli"
bun loops/replay.ts "$cli" | diff -u loops/expected.jsonl -
bun loops/replay.ts "$cli" release | diff -u loops/expected.jsonl -
bash loops/bench/run.sh
checksum -c profiles/data.sha256
bun profiles/report.ts profiles/samples.jsonl | diff -u profiles/summary.jsonl -
checksum -c bootstrap/data.sha256
bun bootstrap/replay.ts "$cli" | diff -u bootstrap/index-score.jsonl -
bun bootstrap/replay.ts "$cli" --index | diff -u bootstrap/index/score.jsonl -
bun bootstrap/header/replay.ts "$cli" | diff -u bootstrap/header/score.jsonl -
bun bootstrap/activation/replay.ts "$cli" | diff -u bootstrap/activation/score.jsonl -
checksum -c bootstrap/names/data.sha256
bun bootstrap/names/report.ts bootstrap/names/samples.jsonl | diff -u bootstrap/names/summary.jsonl -
bash bootstrap/names/run.sh --test-only
bun bootstrap/names/replay.ts "$cli" | diff -u bootstrap/names/score.jsonl -
checksum -c bootstrap/exports/data.sha256
bun bootstrap/exports/replay.ts "$cli" | diff -u bootstrap/exports/score.jsonl -
checksum -c bootstrap/diagnostics/data.sha256
bun bootstrap/diagnostics/replay.ts "$cli" | diff -u bootstrap/diagnostics/score.jsonl -
bun bootstrap/diagnostics/replay.ts "$cli" --unwrap | diff -u bootstrap/diagnostics/unwrapped.jsonl -
checksum -c bootstrap/tree/data.sha256
bun bootstrap/tree/report.ts bootstrap/tree/samples.jsonl | diff -u bootstrap/tree/summary.jsonl -
bash bootstrap/tree/run.sh --test-only
bun bootstrap/tree/replay.ts "$cli" | diff -u bootstrap/tree/score.jsonl -
checksum -c bootstrap/storage/data.sha256
bun bootstrap/tree/replay.ts "$cli" --storage | diff -u bootstrap/storage/score.jsonl -
checksum -c bootstrap/migration/data.sha256
bun bootstrap/migration/replay.ts "$cli" | diff -u bootstrap/migration/score.jsonl -
checksum -c bootstrap/expr/data.sha256
bun bootstrap/tree/replay.ts "$cli" --expr | diff -u bootstrap/expr/score.jsonl -
checksum -c bootstrap/blocks/data.sha256
bun bootstrap/blocks/replay.ts "$cli" | diff -u bootstrap/blocks/score.jsonl -
bun bootstrap/blocks/replay.ts "$cli" --newlines | diff -u bootstrap/blocks/newlines.jsonl -
checksum -c bootstrap/bindings/data.sha256
bun bootstrap/blocks/replay.ts "$cli" --bindings | diff -u bootstrap/bindings/score.jsonl -
bun bootstrap/blocks/replay.ts "$cli" --bindings --reverse-zero | diff -u bootstrap/bindings/reverse-zero.jsonl -
checksum -c bootstrap/links/data.sha256
bash bootstrap/links/verify.sh "$cli"
checksum -c bootstrap/comparison/data.sha256
bash bootstrap/comparison/verify.sh
checksum -c bootstrap/scalars/data.sha256
bash bootstrap/scalars/verify.sh "$cli"
checksum -c bootstrap/access/data.sha256
bun bootstrap/scalars/replay.ts "$cli" --access | diff -u bootstrap/access/score.jsonl -
checksum -c bootstrap/branches/data.sha256
bun bootstrap/scalars/replay.ts "$cli" --branches | diff -u bootstrap/branches/score.jsonl -
checksum -c bootstrap/ranges/data.sha256
bun bootstrap/scalars/replay.ts "$cli" --ranges | diff -u bootstrap/ranges/score.jsonl -
checksum -c bootstrap/emit/data.sha256
bun bootstrap/emit/verify.ts "$cli" --native
bun bootstrap/emit/verify.ts "$cli" --small | diff -u bootstrap/emit/score.jsonl -
bun bootstrap/emit/verify.ts "$cli" --native --storage
bash bootstrap/emit/modules.sh "$cli"
checksum -c bootstrap/product/agent/data.sha256
bash bootstrap/emit/accept.sh "$cli"
checksum -c bootstrap/compare02/data.sha256
bash bootstrap/compare02/verify.sh | diff -u bootstrap/compare02/score.jsonl -
