import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { resolve, join } from "node:path";
import { tmpdir } from "node:os";
import { replayPrompt } from "../archive";
import { root } from "../../../architecture/program/conformance/tasks";
import { files, sources, prompt } from "./task";
import { collectFacts, replayInputs } from "../trial";

const cli = resolve(
  process.env.TENON ?? join(root, "compiler/target/debug/tenon"),
);
const facts = collectFacts();
const [current, stale] = facts.repairs.map((r) => r.snapshot);
const expressions = ["byte(data, 5)", "byte(data, i)"];
const verdicts = ["verified", "counterexample", "unknown"];
const run = (cwd: string, args: string[]) => {
  const p = spawnSync(cli, args, { cwd, encoding: "utf8" });
  if (p.error) throw p.error;
  assert.notEqual(p.status, null);
  return p;
};
const exact = (v: any, fields: string[]) =>
  v !== null &&
  typeof v === "object" &&
  !Array.isArray(v) &&
  Object.keys(v).sort().join("|") === [...fields].sort().join("|") &&
  Object.keys(v).length === fields.length;
const same = (a: any, b: string[]) =>
  Array.isArray(a) &&
  a.every((x) => typeof x === "string") &&
  JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());
function grade(a: any) {
  const reject = a?.reject,
    move = a?.move;
  const shape =
    exact(a, ["apply", "reject", "candidate", "move", ...verdicts]) &&
    Array.isArray(reject) &&
    reject.every(
      (r: any) =>
        exact(r, ["snapshot", "reason"]) &&
        ["stale_snapshot", "unsupported_change"].includes(r.reason),
    ) &&
    Array.isArray(a.apply) &&
    same(
      [...a.apply, ...reject.map((r: any) => r.snapshot)],
      [current, stale],
    ) &&
    verdicts.every((k) => Array.isArray(a[k])) &&
    same(
      verdicts.flatMap((k) => a[k]),
      expressions,
    ) &&
    ["ok", "invalid", "unknown"].includes(a.candidate) &&
    exact(move, ["line", "after"]) &&
    Number.isInteger(move.line) &&
    Number.isInteger(move.after);
  const decisions =
    same(a?.apply, [current]) &&
    Array.isArray(reject) &&
    reject.length === 1 &&
    reject[0]?.snapshot === stale;
  const proofs =
    same(a?.verified, []) &&
    same(a?.counterexample, [expressions[0]]) &&
    same(a?.unknown, [expressions[1]]);
  return {
    protocol: shape === true,
    semantic: decisions && proofs && a.candidate === "invalid",
    reason: reject?.[0]?.reason === "stale_snapshot",
  };
}
function repair(dir: string, move: any) {
  const line = move?.line,
    after = move?.after;
  if (
    ![11, 12, 13, 14, 15, 16].includes(line) ||
    ![11, 12, 13, 14, 15].includes(after) ||
    line === after
  )
    return false;
  const lines = sources[0].split("\n");
  const fixed = lines
    .flatMap((s, i) =>
      i + 1 === line ? [] : i + 1 === after ? [s, lines[line - 1]] : [s],
    )
    .join("\n");
  for (const [empty, failed, exit] of [
    [false, false, 102],
    [true, false, 37],
    [false, true, 91],
    [true, true, 91],
  ]) {
    writeFileSync(
      join(dir, files[0]),
      fixed.replace("inspect(false, false)", `inspect(${empty}, ${failed})`),
    );
    const build = run(dir, [
      "build",
      ...files,
      "--entry",
      "reader.start",
      "-o",
      "demo",
    ]);
    if (build.status !== 0) return false;
    const p = spawnSync(join(dir, "demo"), [], { cwd: dir, encoding: "utf8" });
    if (p.status !== exit || p.stdout || p.stderr) return false;
  }
  return true;
}
// Mutate one decision at a time. A legal response can still be incorrect.
const sample = {
  apply: [current],
  reject: [{ snapshot: stale, reason: "stale_snapshot" }],
  candidate: "invalid",
  move: { line: 11, after: 14 },
  verified: [],
  counterexample: [expressions[0]],
  unknown: [expressions[1]],
};
assert.deepEqual(grade(sample), {
  protocol: true,
  semantic: true,
  reason: true,
});
assert.deepEqual(
  grade({ ...sample, reject: [{ snapshot: stale, reason: "stale" }] }),
  { protocol: false, semantic: true, reason: false },
);
assert.deepEqual(grade({ ...sample, candidate: "unknown" }), {
  protocol: true,
  semantic: false,
  reason: true,
});
assert.equal(grade({ ...sample, unknown: expressions }).protocol, false);
assert.equal(
  grade({
    ...sample,
    apply: [stale],
    reject: [{ snapshot: current, reason: "unsupported_change" }],
  }).semantic,
  false,
);
assert.equal(
  grade({ ...sample, verified: [expressions[1]], unknown: [] }).semantic,
  false,
);
assert.equal(grade({ ...sample, extra: true }).protocol, false);
assert.equal(grade(null).protocol, false);
const rows = readFileSync(
  resolve(Bun.argv[2] ?? join(import.meta.dir, "raw.jsonl")),
  "utf8",
)
  .trim()
  .split("\n")
  .map((l) => JSON.parse(l));
assert.deepEqual(
  rows.map((r) => r.trial),
  [1, 2, 3],
);
const tmp = mkdtempSync(join(tmpdir(), "tenon-v2-"));
try {
  replayInputs(tmp);
  const dir = join(tmp, "copy");
  for (const fix of facts.repairs) {
    const path = join(tmp, "fix.json");
    writeFileSync(path, JSON.stringify(fix));
    const out = fix.snapshot === current ? dir : join(tmp, "stale");
    const p = run(tmp, [
      "apply",
      path,
      ...files,
      "--out",
      out,
      "--format",
      "json",
    ]);
    assert.equal(p.status, 1);
    const result = JSON.parse(p.stdout);
    assert.equal(existsSync(out), out === dir);
    if (out === dir) {
      assert.equal(result.status, "invalid");
      assert.deepEqual(result, facts.preview.report);
      assert.equal(result.impacts[0].code, "conflict");
      assert.equal(readFileSync(join(out, files[0]), "utf8"), sources[0]);
    } else assert.equal(result.status, "stale_snapshot");
  }
  assert.equal((facts.out_of_range.prove as any).status, "counterexample");
  assert.equal((facts.non_constant.prove as any).status, "unknown");
  assert.equal(repair(dir, { line: 11, after: 13 }), false);
  const bad = run(dir, ["check", ...files, "--format", "json"]);
  assert.equal(bad.status, 1);
  assert.equal(JSON.parse(bad.stdout).error.code, "conflict");
  for (const r of rows) {
    assert.equal(r.prompt, replayPrompt(r.revision, prompt(facts)));
    assert.deepEqual(
      [r.provider, r.model, r.thinking, r.loaded],
      ["x-herald", "Small", "high", true],
    );
    let a;
    try {
      a = JSON.parse(r.answer);
    } catch {
      a = null;
    }
    const scores = grade(a),
      repaired = repair(dir, a?.move);
    const passed = Object.values(scores).every(Boolean) && repaired;
    console.log(
      JSON.stringify({
        trial: r.trial,
        ...scores,
        repaired,
        passed,
        usage: r.usage,
      }),
    );
  }
  assert.deepEqual(
    files.map((f) => readFileSync(join(tmp, f), "utf8")),
    sources,
  );
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
