import assert from "node:assert/strict";
import { Cases, expected } from "../review/cases";
import { stageArgs } from "../review/decisions";
import { batch } from "./protocol";
import { existsSync } from "node:fs";
import { join } from "node:path";
const lab = new Cases();
try {
  const items = [4, 5, 6, 7].map((i) => lab.review(i));
  const evidence = items.map((x) => x.info);
  const { data, parse } = batch(evidence);
  const words = data.map(({ tag }, i) => tag + "RDAR"[i]);
  const line = words.join(" ");
  assert.deepEqual(parse(line), expected.slice(4));
  assert.deepEqual(items[0].ref, items[2].ref);
  assert.equal(
    batch(evidence.with(0, evidence[2]).with(2, evidence[0])).parse(line),
    null,
  );
  assert.equal(
    batch(evidence.slice(0, 3)).parse(words.slice(0, 3).join(" ")),
    null,
  );
  assert.throws(() => batch([]));
  assert.throws(() => batch([...evidence, ...evidence]));
  for (const bad of [
    "",
    line + " notes",
    line + "A",
    line.slice(1),
    line.replace(" ", "  "),
    line.replace(" ", "\n"),
    line.replace("D", "X"),
    words.with(1, words[2]).join(" "),
    words.toReversed().join(" "),
    JSON.stringify(line),
  ]) {
    assert.equal(parse(bad), null);
  }
  assert.ok(!existsSync(join(lab.dir, "staged")));
  const actions = parse(line)!;
  for (const [i, action] of actions.entries()) {
    const source = lab.stage(i + 4, items[i].ref, action);
    if (i === 2) assert.equal(lab.evaluate(6, source!), 41);
    else assert.equal(source, null);
  }
  assert.equal(stageArgs(items[1].ref, "approve", "out"), null);
  console.log(
    "short response: contract, order, malformed batch, missing edit and native controls passed",
  );
} finally {
  lab.close();
}
import { nextSize } from "./policy";
assert.equal(nextSize(2, true, 12000, 1200), 4);
assert.equal(nextSize(4, true, 1000, 100), 4);
assert.equal(nextSize(2, true, 12001, 1200), 2);
assert.equal(nextSize(4, true, 30000, 100), 2);
assert.equal(nextSize(4, true, 5000, 3000), 2);
assert.equal(nextSize(2, false, 100, 50), 1);
assert.equal(nextSize(1, false, 90000, 0), 1);
