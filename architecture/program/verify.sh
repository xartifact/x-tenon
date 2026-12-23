#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
bun check.ts examples/*.ten >/dev/null
bun tests.ts
bun test execution.test.ts recovery.test.ts failure.test.ts composition.test.ts payload.test.ts protocol.test.ts methods.test.ts read.test.ts chains.test.ts
bun run.ts --diagnose payload.main examples/payload.ten | diff -u payload-diagnostic.json -
bun composition-cost.ts | diff -u composition-cost.json -
(cd ../core
  bun cases.ts | diff -u evidence/cases.json -
  bun matrix.ts | diff -u evidence/matrix.json -
)
bash ../syntax/verify.sh
shasum -a 256 -c read-model.sha256
bun read-score.ts | diff -u read-score.json -
shasum -a 256 -c pi/results.sha256
bun pi/score.ts | diff -u pi/score.jsonl -
shasum -a 256 -c pi/small/results.sha256
bun pi/small/replay.ts | diff -u pi/small/score.jsonl -
bun pi/small/compare.ts | diff -u pi/small/comparison.json -
shasum -a 256 -c pi/advanced/results.sha256
bun test pi/advanced/advanced.test.ts
bun pi/advanced/score.ts | diff -u pi/advanced/score.jsonl -
shasum -a 256 -c pi/chains/results.sha256
bun pi/chains/replay.ts | diff -u pi/chains/score.jsonl -
bun check.ts --concise ../types/temporary.ten >/dev/null
bun test views/model.test.ts
shasum -a 256 -c views/results.sha256
bun views/report.ts | diff -u views/report.json -
bun views/replay.ts | diff -u views/score.jsonl -
bun test flow/check.test.ts
shasum -a 256 -c flow/results.sha256
bun flow/report.ts | diff -u flow/diagnostics.json -
bun flow/replay.ts | diff -u flow/score.jsonl -
bun test records/records.test.ts
shasum -a 256 -c records/results.sha256
bun records/report.ts | diff -u records/report.json -
bun records/replay.ts | diff -u records/score.jsonl -
bun test projections/projections.test.ts
shasum -a 256 -c projections/results.sha256
bun projections/run.ts | diff -u projections/example.json -
bun projections/report.ts | diff -u projections/report.json -
bun projections/replay.ts | diff -u projections/score.jsonl -
bun test optional/optional.test.ts
shasum -a 256 -c optional/results.sha256
bun optional/run.ts | diff -u optional/example.jsonl -
bun optional/report.ts | diff -u optional/report.json -
bun optional/replay.ts | diff -u optional/score.jsonl -
bun test narrowing/narrowing.test.ts
shasum -a 256 -c narrowing/results.sha256
bun narrowing/run.ts | diff -u narrowing/example.jsonl -
bun narrowing/report.ts | diff -u narrowing/report.json -
bun narrowing/replay.ts | diff -u narrowing/score.jsonl -
bun test conformance/spec.test.ts
shasum -a 256 -c conformance/results.sha256
bun conformance/replay.ts conformance/results.jsonl --legacy | diff -u conformance/initial-score.jsonl -
bun conformance/replay.ts | diff -u conformance/score.jsonl -
bun test frontend/frontend.test.ts
shasum -a 256 -c frontend/results.sha256
bun ../../check.ts frontend/lib.ten frontend/app.ten | diff -u frontend/example.json -
bun frontend/replay.ts | diff -u frontend/score.jsonl -
bun test linking/link.test.ts
shasum -a 256 -c linking/results.sha256
bun linking/report.ts | diff -u linking/report.json -
bun linking/replay.ts | diff -u linking/score.jsonl -

bun test safety/loop.test.ts safety/cleanup.test.ts
shasum -a 256 -c safety/data.sha256
bun safety/loop.ts | diff -u safety/score.jsonl -
