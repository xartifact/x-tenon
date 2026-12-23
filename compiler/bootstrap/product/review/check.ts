import { Cases, expected } from "./cases";
import { decide, stageArgs, key } from "./decisions";
import { original, entry } from "../behavior/probes";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
const lab = new Cases();
try {
  const items = expected.map((_, i) => lab.review(i));
  const tickets = items.map((x) => x.ref);
  const keys = items.map((x) => key(x.info));
  const answer = JSON.stringify(expected.map((a, i) => [keys[i], a]));
  assert.notEqual(keys[4], keys[6]);
  const pairs = JSON.parse(answer);
  assert.equal(
    decide([keys[0], keys[0]], JSON.stringify([pairs[0], pairs[0]])),
    null,
  );
  for (const wrong of [
    [keys[1], "apply"],
    [keys[1], "approve", "out"],
    [keys[0], "approve"],
    { key: keys[1], action: "approve" },
  ]) {
    assert.equal(decide(keys, JSON.stringify(pairs.with(1, wrong))), null);
  }
  assert.equal(decide([...keys].reverse(), answer), null);
  for (const bad of [
    "[]",
    "{}",
    "bad",
    JSON.stringify([...expected, "approve"]),
    JSON.stringify([
      ...expected.slice(1),
      { action: "approve", path: "../file" },
    ]),
  ])
    assert.equal(decide(keys, bad), null);
  const decisions = decide(keys, answer)!;
  assert.deepEqual(decisions, expected);
  assert.deepEqual(tickets[4], tickets[6]); // same bytes, different external contracts
  assert.equal(stageArgs(tickets[5], "approve", "out"), null);
  lab.put(original);
  const ref = {
    expr: lab.observe("expr"),
    bindings: lab.observe("bindings"),
    exports: lab.observe("exports"),
  };
  for (const [i, action] of decisions.entries()) {
    const data = lab.stage(i, tickets[i], action);
    if (action === "approve") {
      assert.ok(data);
      assert.deepEqual(lab.evaluate(i, data), i < 4 ? ref[entry(i)] : 41);
    } else assert.equal(data, null);
    console.log(i, action);
  }
  for (const [i, wrong] of [
    [4, 41],
    [7, 5],
  ]) {
    const counterexample = lab.stage(i, tickets[i], "approve")!;
    assert.equal(lab.evaluate(i, counterexample), wrong);
    console.log("negative control", i, wrong);
  }
  lab.prepare(1);
  assert.equal(
    lab.invoke(1, "stage", ...stageArgs(tickets[0], "approve", "out")!)
      .exitCode,
    22,
  );
  assert.ok(!existsSync(join(lab.dir, "out")));
} finally {
  lab.close();
}
