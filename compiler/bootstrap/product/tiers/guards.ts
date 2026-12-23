import assert from "node:assert/strict";
import { route, schedule, strong } from "./policy";
import { decide } from "../review/decisions";
const origins = [
  route(false, "x", "x", true),
  route(true, null, null, true),
  route(true, "a", "b", true),
  route(true, "x", "x", false),
  route(true, "x", "x", true),
  route(true, null, "x", true),
];
assert.deepEqual(origins, [
  "no-edit",
  "missing-contract",
  "expand",
  "expand",
  "local",
  "expand",
]);
const order = origins.map((_, i) => i);
for (const failure of [
  null,
  ["defer"] as const,
  decide(["a"], '[["wrong","approve"]]'),
]) {
  const calls = [];
  const final = await schedule(origins, order, true, async (ids, tier) => {
    calls.push([tier, ids]);
    return failure ? [...failure] : null;
  });
  assert.deepEqual(calls, [
    ["Small", [4]],
    [strong, [2, 3, 5, 4]],
  ]);
  assert.deepEqual(final, [
    "defer",
    "defer",
    "unresolved",
    "unresolved",
    "unresolved",
    "unresolved",
  ]);
}
await assert.rejects(() =>
  schedule(origins, [0, 0, 1, 2, 3, 4], true, async () => null),
);
const mixed = await schedule(
  ["local", "local", "local"],
  [0, 1, 2],
  true,
  async (ids, tier) => {
    if (tier === "Small") return ["approve", "reject", "defer"];
    assert.deepEqual(ids, [2]);
    return ["reject"];
  },
);
assert.deepEqual(mixed, ["approve", "reject", "reject"]);
console.log(
  "tier routing: missing context, malformed reply, one escalation, subset and order passed",
);
import { eligible } from "./policy";
const edit = { file: "a", replacement: "total" };
const evidence = {
  scope: "bounded-whole-program-emit",
  search: "unique",
  passed: 1,
  change: { file: "a" },
  trials: [{ emit: true, replacement: "total" }],
};
assert.ok(eligible(edit, evidence));
for (const search of [
  "truncated",
  "incomplete",
  "ambiguous",
  "none",
  "unavailable",
])
  assert.ok(!eligible(edit, { ...evidence, search }));
assert.ok(!eligible({ ...edit, replacement: "backup" }, evidence));
assert.ok(
  !eligible(edit, {
    ...evidence,
    trials: [...evidence.trials, { emit: null, replacement: "backup" }],
  }),
);
