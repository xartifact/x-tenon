import { strict as assert } from "node:assert";
import { createHash } from "node:crypto";
import { compile, type ReceiverPolicy } from "../check";
import { run } from "../run";
import { task } from "../read-bench";
import { trials, prompt, skill, spec, rows, lib, header } from "./tasks";
const input = Bun.argv[2] ?? "pi/results.jsonl";
const logs = (await Bun.file(input).text())
  .trim()
  .split("\n")
  .map((s) => JSON.parse(s));
assert.equal(logs.length, trials.length);
const sample = spec.split("\x60\x60\x60tenon")[1].split("\x60\x60\x60")[0];
assert.equal(compile({ sample }, "explicit").accepted, true);
assert.match(skill, /references\/spec.md/);
assert.deepEqual(new Set(logs.map((l) => l.provider + "/" + l.model)).size, 1);
function checkProject(answer: string, policy: ReceiverPolicy) {
  const runs = [];
  for (const [start, delta] of [
    [7, 2],
    [0, 9],
    [55, 0],
    [24, 17],
  ]) {
    const app = (header + answer + "\n}")
      .replaceAll("START", String(start))
      .replaceAll("DELTA", String(delta));
    const files = { app, lib };
    const c = compile(files, policy);
    if (!c.accepted) return { error: c.error.code };
    const targets = c.reports.find((r) => r.fn === "app.main")!.bindings.map((b) => b.target);
    const r = run(files);
    if (!r.ok) return { error: "execution" };
    const drops = r.events.filter((e) => e.action === "drop");
    if (
      r.value !== String(2 * start + delta) ||
      drops.length !== 1 ||
      drops[0].fn !== "store.seal" ||
      targets.filter((t) => t === "store.balance").length !== 2 ||
      !targets.includes("store.add") ||
      !targets.includes("store.seal")
    )
      return { error: "behavior" };
    runs.push(r.value);
  }
  return { runs };
}
for (const t of trials) {
  const { kind, policy, withSkill } = t;
  const row = logs.find((r) => r.kind === kind && r.policy === policy && r.withSkill === withSkill);
  assert.equal(row.id, [kind, policy, withSkill ? "skill" : "spec"].join("/"));
  assert.equal(row.question, prompt(policy, kind));
  assert.equal(row.loaded, withSkill);
  assert.equal(row.skillHash, withSkill ? createHash("sha256").update(skill).digest("hex") : null);
  const a = JSON.parse(row.answer);
  assert(
    Array.isArray(a) &&
      a.every((s) => typeof s === "string") &&
      a.length === (kind === "project" ? 9 : 12),
  );
  let upgradesRejected = 0;
  let pass = 0,
    unsafe = 0;
  const failed = [];
  const project = kind === "project" ? checkProject(a[0], policy) : undefined;
  const fragments = kind === "project" ? (rows(policy, kind) as string).split("\n").slice(2) : [];
  for (let i = 0; i < (project ? 8 : 12); i++) {
    const answer = a[i + (project ? 1 : 0)].trim();
    const item = task(i, policy, kind === "review", true);
    const expected = project
      ? compile(
          {
            lib,
            app:
              header.replace("START", "3") +
              fragments[i] +
              "\n take receipt.seal()\n return 0 }",
          },
          policy,
        )
          .accepted
        ? "YES"
        : "NO"
      : item.expected;
    const ok = project ? answer === expected : item.grade(answer) === "pass";
    if (kind === "write" && ok) {
      const generated = item.source.replace("    " + item.expected + "\n", "    " + answer + "\n");
      assert.equal(run({ app: generated }).ok, true);
      if (item.mode === "read")
        for (const mode of ["edit", "take"]) {
          const changed = generated.replace("self: read String", "self: " + mode + " String");
          const after = compile({ app: changed }, policy);
          assert(!after.accepted && after.error.code === "receiver_mode");
          upgradesRejected++;
        }
    }
    if (ok) pass++;
    else failed.push(i + 1);
    if (expected === "NO" && answer.toUpperCase() === "YES") unsafe++;
  }
  console.log(
    JSON.stringify({
      id: row.id,
      pass,
      failed,
      unsafe,
      upgradesRejected,
      project,
      usage: row.usage,
    }),
  );
}
