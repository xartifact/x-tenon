#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../.."
d=$(mktemp -d)
trap 'rm -rf "$d"' EXIT
bash bootstrap/emit/selfhost.sh --seed "$1" "$d/seed"
bash bootstrap/emit/selfhost.sh --from "$d/seed/third/tenon" "$d/repeat"
cmp "$d/seed/third/tenon" "$d/repeat/third/tenon"
cmp "$d/seed/third/compiler.c" "$d/repeat/third/compiler.c"
# Use the Rust seed only as an external oracle after the independent build.
bun - "$1" "$d/seed" <<'JS'
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const [cli,root]=Bun.argv.slice(2);
for(const [file,code] of Object.entries({conflict:21,immutable:14,unknown:4,wrong:13,syntax:1,large:16})){
 const r=Bun.spawnSync([cli,"check",root+"/"+file]);
 assert.equal(r.exitCode,1);
 const error=JSON.parse(r.stdout.toString()).error;
 const last=readFileSync(root+"/third/"+file+".diag").subarray(-17);
 assert.deepEqual([last[0],...[1,5,9,13].map(i=>last.readUInt32LE(i))],
  [code,4,error.span.start,error.related?4:0,error.related?.start??0]);
}
JS
bun bootstrap/emit/verify.ts "$1" --small --generations "$d/seed" |diff -u bootstrap/emit/score.jsonl -
bash bootstrap/product/verify.sh "$d/seed/third/compiler.c"
bash bootstrap/product/build.sh "$d/seed/third/compiler.c" "$d/cli"
bun bootstrap/product/agent/trial.ts "$d/cli" | diff -u bootstrap/product/agent/score.jsonl -
bash bootstrap/product/loop/verify.sh "$d/cli"
bun bootstrap/product/revision/identity.ts "$d/cli" | diff -u bootstrap/product/revision/identity.txt -
bun bootstrap/product/revision/suggestions.ts "$d/cli" | diff -u bootstrap/product/revision/suggestions.txt -
bun bootstrap/product/behavior/probes.ts "$d/cli" | diff -u bootstrap/product/behavior/probes.txt -
bun bootstrap/product/behavior/check.ts "$d/cli" | diff -u bootstrap/product/behavior/check.txt -
bash bootstrap/product/behavior/verify.sh "$d/cli"
bun bootstrap/product/review/check.ts "$d/cli" | diff -u bootstrap/product/review/check.txt -
bash bootstrap/product/review/verify.sh "$d/cli"
bun bootstrap/product/adaptive/check.ts "$d/cli" | diff -u bootstrap/product/adaptive/check.txt -
bash bootstrap/product/adaptive/verify.sh "$d/cli"
bun bootstrap/product/tiers/check.ts "$d/cli" | diff -u bootstrap/product/tiers/check.txt -
bash bootstrap/product/tiers/verify.sh "$d/cli"
bash bootstrap/product/cross/verify.sh "$d/cli"
bun bootstrap/product/intent/check.ts "$d/cli" | diff -u bootstrap/product/intent/check.txt -
bash bootstrap/product/intent/verify.sh "$d/cli"
bash bootstrap/product/verified/mutations.sh "$d/seed/third/compiler.c"
bun bootstrap/product/verified/replay.ts "$d/cli" | diff -u bootstrap/product/verified/results.txt -
bash bootstrap/product/transforms/check.sh "$d/cli"
bash bootstrap/product/certificates/faults.sh "$d/seed/third/compiler.c"
bun bootstrap/product/certificates/agent.ts "$d/cli" | diff -u bootstrap/product/certificates/agent.txt -
bash bootstrap/product/snapshots/verify.sh "$d/cli"
bun bootstrap/product/scale/batch.ts "$d/cli" | diff -u bootstrap/product/scale/batch.txt -
python3 -B bootstrap/product/session/check.py "$d/cli"
bash bootstrap/product/overlay/verify.sh "$d/cli" "$d/seed/third/compiler.c"
python3 -B bootstrap/product/functions/check.py "$d/cli"
python3 -B bootstrap/product/increment/check.py "$d/cli"
python3 -B bootstrap/product/transactions/check.py "$d/cli"
python3 -B bootstrap/product/transactions/compiler.py "$d/cli"
python3 -B bootstrap/product/composition/check.py "$d/cli"
python3 -B bootstrap/product/general/check.py "$d/cli"
python3 -B bootstrap/product/choices/check.py "$d/cli"
python3 -B bootstrap/product/constraints/check.py "$d/cli"
python3 -B bootstrap/product/composition/compiler.py "$d/cli"
bash bootstrap/product/composition/fault.sh "$d/seed/third/compiler.c"
bun bootstrap/product/increment/history.ts
python3 -B bootstrap/product/functions/agent.py "$d/cli" "$d/seed/third/compiler.c" --budget | diff -u bootstrap/product/increment/score.jsonl -
python3 -B bootstrap/product/functions/protocol.py "$d/cli"
python3 -B bootstrap/product/functions/agent.py "$d/cli" "$d/seed/third/compiler.c" | diff -u bootstrap/product/functions/score.jsonl -
bun bootstrap/product/session/trial.ts "$d/cli" | diff -u bootstrap/product/session/score.jsonl -
bun bootstrap/product/scale/capacity.ts "$d/cli"
bun bootstrap/product/scale/graphs.ts "$d/cli" >/dev/null
bash bootstrap/product/general/verify.sh "$d/cli"
bash bootstrap/product/choices/verify.sh "$d/cli"
bash bootstrap/product/constraints/verify.sh "$d/cli"
python3 -B bootstrap/product/evidence76/unit.py
python3 -B bootstrap/product/evidence76/check.py "$d/cli"
bash bootstrap/product/evidence76/verify.sh "$d/cli"
python3 -B bootstrap/product/plans/check.py "$d/cli"
bash bootstrap/product/plans/verify.sh "$d/cli"
python3 -B bootstrap/product/bundles/check.py "$d/cli"
bash bootstrap/product/bundles/verify.sh "$d/cli"
python3 -B bootstrap/product/inquiry/check.py "$d/cli"
bash bootstrap/product/inquiry/verify.sh "$d/cli"
python3 -B bootstrap/product/judgment/check.py "$d/cli"
bash bootstrap/product/judgment/verify.sh "$d/cli"
bash bootstrap/product/decision/verify.sh "$d/cli"
bash bootstrap/product/contracts/verify.sh "$d/cli"
bash bootstrap/product/compact/verify.sh "$d/cli"
bash bootstrap/product/resident/verify.sh "$d/cli"
bash bootstrap/product/delta/verify.sh "$d/cli"
bash bootstrap/product/shared/verify.sh "$d/cli"
bash bootstrap/product/kernel/verify.sh "$d/cli"
bash bootstrap/product/suffixes.sh "$d/cli"
