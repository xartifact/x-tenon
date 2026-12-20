#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
cargo fmt --check
cargo clippy --offline --locked --all-targets -- -D warnings
cargo test --offline --locked
cargo build --offline --locked
target=$(cargo metadata --offline --locked --no-deps --format-version 1 | bun -e 'console.log((await Bun.stdin.json()).target_directory)')
cli="$target/debug/tenon"
bun baseline/compare.ts "$cli" | diff -u baseline/cases.jsonl -
shasum -a 256 -c baseline/small.sha256
bun baseline/small.ts "$cli" | diff -u baseline/score.jsonl -
if [[ "$(uname -sm)" == "Darwin arm64" ]]; then
  shasum -a 256 -c native/small.sha256
  bun native/replay.ts "$cli" | diff -u native/score.jsonl -
else
  echo "M2 native replay requires macOS arm64; skipped" >&2
fi
shasum -a 256 -c views/small.sha256
bun views/report.ts | diff -u views/summary.jsonl -
if [[ "$(uname -sm)" == "Darwin arm64" ]]; then
  bun views/replay.ts "$cli" | diff -u views/score.jsonl -
fi
shasum -a 256 -c edit/data.sha256
bun views/report.ts edit/before.jsonl | diff -u edit/before-summary.jsonl -
bun views/report.ts edit/raw.jsonl | diff -u edit/summary.jsonl -
if [[ "$(uname -sm)" == "Darwin arm64" ]]; then
  bun edit/replay.ts "$cli" | diff -u edit/score.jsonl -
fi
shasum -a 256 -c flow/data.sha256
for trial in raw repeat; do
  bun views/report.ts "flow/$trial.jsonl" | diff -u "flow/$trial-summary.jsonl" -
done
if [[ "$(uname -sm)" == "Darwin arm64" ]]; then
  bun flow/replay.ts "$cli" | diff -u flow/score.jsonl -
fi
shasum -a 256 -c result/data.sha256
bun views/report.ts result/raw.jsonl | diff -u result/summary.jsonl -
bun result/stats.ts | diff -u result/paths-summary.jsonl -
if [[ "$(uname -sm)" == "Darwin arm64" ]]; then
  bun result/replay.ts "$cli" | diff -u result/score.jsonl -
fi
bash result/wide/run.sh
shasum -a 256 -c modules/data.sha256
if [[ "$(uname -sm)" == "Darwin arm64" ]]; then
  bun modules/replay.ts "$cli" | diff -u modules/score.jsonl -
fi
shasum -a 256 -c calls/data.sha256
if [[ "$(uname -sm)" == "Darwin arm64" ]]; then
  bun calls/replay.ts "$cli" | diff -u calls/score.jsonl -
fi
shasum -a 256 -c records/data.sha256
if [[ "$(uname -sm)" == "Darwin arm64" ]]; then
  bun records/replay.ts "$cli" | diff -u records/score.jsonl -
fi
shasum -a 256 -c patterns/data.sha256
if [[ "$(uname -sm)" == "Darwin arm64" ]]; then
  bun patterns/replay.ts "$cli" | diff -u patterns/score.jsonl -
fi
shasum -a 256 -c methods/data.sha256
if [[ "$(uname -sm)" == "Darwin arm64" ]]; then
  bun methods/replay.ts "$cli" | diff -u methods/score.jsonl -
fi
