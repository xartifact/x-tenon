import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve, join } from "node:path";
import { replayPrompt } from "../../agent/archive";
import { cases, check, prompt, source, suite } from "./trial";
const cli = resolve(Bun.argv[2]);
const tasks = suite(cli);
const rows = readFileSync(join(import.meta.dir, "raw.jsonl"), "utf8")
  .trim()
  .split("\n")
  .map((line) => JSON.parse(line));
assert.equal(rows.length, 6);
function grade(i: number, lines: unknown) {
  const c = cases[i];
  if (
    !Array.isArray(lines) ||
    lines.length > 30 ||
    lines.some(
      (line) =>
        typeof line !== "string" ||
        line.length > 256 ||
        !/^\s*(import|use)\s+[A-Za-z0-9_. \t]+(\/\/.*)?$/.test(line) ||
        /[\r\n]/.test(line),
    )
  )
    return {
      format: false,
      compiled: false,
      pass: false,
      falsePass: false,
      unrelated: null,
    };
  const result = check(cli, source(i, lines));
  const compiled = result.status === "ok";
  // Preserve all unaffected lines in order. The added import may go anywhere in the import block.
  const protectedLines = c.lines.filter((line) => c.fixed.includes(line));
  const touched = lines.filter((line) => protectedLines.includes(line));
  const unrelated =
    JSON.stringify(touched) !== JSON.stringify(protectedLines) ||
    lines.some((line) => !c.lines.includes(line) && !c.fixed.includes(line));
  const exact =
    i === 0
      ? !unrelated &&
        lines.length === c.fixed.length &&
        lines.includes("import peek")
      : JSON.stringify(lines) === JSON.stringify(c.fixed);
  const pass = compiled && exact;
  return {
    format: true,
    compiled,
    pass,
    falsePass: compiled && !pass,
    unrelated,
  };
}
// Negative controls: removing an API can type-check, and an unrelated comment can disappear.
assert(
  grade(
    2,
    cases[2].lines.filter((l) => l !== "use inc.add"),
  ).falsePass,
);
assert(
  grade(
    1,
    cases[1].fixed.map((l) => l.split(" //")[0]),
  ).unrelated,
);
assert(!grade(1, cases[1].lines).compiled);
assert(grade(0, ["import peek", ...cases[0].lines]).pass);
assert(!grade(0, ["import peek\nfn surprise() {}"]).format);
for (let trial = 1; trial <= 3; trial++) {
  for (const detailed of [false, true]) {
    const pair = rows.filter(
      (r) => r.trial === trial && r.detailed === detailed,
    );
    assert.equal(pair.length, 1);
    const row = pair[0];
    assert.deepEqual(
      [row.provider, row.model, row.thinking, row.loaded, row.prompt],
      [
        "x-herald",
        "Small",
        "high",
        true,
        replayPrompt(row.revision, prompt(tasks, detailed, trial)),
      ],
    );
    let answer;
    try {
      // Separate post-hoc sensitivity check. Never modify the strict score.
      const fenced = Bun.argv.includes("--unwrap")
        ? row.answer.match(/^\x60{3}json\r?\n([\s\S]*?)\r?\n\x60{3}\s*$/)
        : null;
      answer = JSON.parse(fenced?.[1] ?? row.answer);
    } catch {
      answer = null;
    }
    const valid =
      answer &&
      typeof answer === "object" &&
      !Array.isArray(answer) &&
      Object.keys(answer).sort().join(",") === "1,2,3,4,5";
    const grades = cases.map((c, i) => ({
      reason: c.reason,
      ...grade(i, valid ? answer[i + 1] : null),
    }));
    console.log(JSON.stringify({ trial, detailed, grades }));
  }
}
