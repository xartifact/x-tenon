import { run } from "./budget";
import assert from "node:assert/strict";
assert(Bun.argv.includes("--live"));
const prompt =
  "Given Tenon fn width(b: U64) -> U64 { if b < 9 { return 1 } return 2 }, explain the UTF-8 boundary and propose a corrected version in at least 100 words.";
for (const [limit, deadline] of [
  [32, 12000],
  [1024, 50],
]) {
  const raw = await run(prompt, deadline, limit);
  console.log(JSON.stringify({ limit, deadline, ...raw }));
  assert.notEqual(raw.result, "ok");
  assert.equal(raw.answer, null);
}
