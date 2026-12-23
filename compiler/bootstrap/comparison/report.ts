import { readFileSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert/strict";
function rows(file: string) {
  return readFileSync(join(import.meta.dir, file + ".jsonl"), "utf8")
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
}
const fresh = rows("fresh");
for (const variant of ["base", "hints", "full"]) {
  let first = 0,
    final = 0,
    repairs = 0;
  for (const unit of ["bindings", "links"]) {
    const scores = rows(
      variant === "base" ? "../" + unit + "/score" : unit + "-" + variant,
    );
    for (let t = 1; t <= 3; t++) {
      const runs = scores.filter((row) => row.trial === t);
      assert.equal(runs.length, runs[0].failure ? 2 : 1);
      first += Number(!runs[0].failure);
      final += Number(!runs.at(-1).failure);
      repairs += runs.length - 1;
    }
  }
  const aligned = fresh.filter(
    (r) => r.variant === variant && r.fullPrompt === (variant === "full"),
  );
  assert.equal(aligned.length, 3);
  const bytes = aligned.map((r) => r.bytes).sort((a, b) => a - b);
  console.log(
    JSON.stringify({
      variant,
      first,
      repairs,
      final,
      aligned: aligned.filter((r) => !r.failure).length,
      bytes,
    }),
  );
}
