import { prompt as originalPrompt, indexPrompt } from "./small";
import { ask } from "../../architecture/program/pi/advanced/agent";
import { revision, skillPath } from "../../architecture/program/frontend/tasks";
import { replayPrompt } from "../agent/archive";
import assert from "node:assert/strict";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import {
  readFileSync,
  writeFileSync,
  appendFileSync,
  mkdtempSync,
  rmSync,
  existsSync,
} from "node:fs";

const cli = resolve(Bun.argv[2] ?? "target/debug/tenon");
const fresh = Bun.argv.includes("--index");
const live = Bun.argv.includes("--repair");
const prompt = fresh ? indexPrompt : originalPrompt;
const root = fresh ? join(import.meta.dir, "index") : import.meta.dir;
const dir = mkdtempSync(join(tmpdir(), "tenon-lexer-"));
const lexer = readFileSync(join(import.meta.dir, "lexer-2047.txt"), "utf8");
const start = lexer.indexOf("{", lexer.indexOf("fn skip(")) + 1;
const end = lexer.indexOf("\n}", start);
const inputs = [
  "",
  "/",
  "//",
  "///",
  "//a\rnot newline",
  "/x",
  "x//foo\ny",
  "  //字🌲\r\n/",
  "//\n//\nx",
  "x \u2003y",
  "///🌲\n\u00a0//\n   /+",
  ' "//" / // ignored\nx',
  "//" + " ".repeat(512) + "\nfoo",
  "a/ /b",
  "//\r\n//",
  lexer,
];
function rows(file: string) {
  return readFileSync(file, "utf8")
    .trim()
    .split("\n")
    .filter(Boolean)
    .map((x) => JSON.parse(x));
}
function build(source: string, out: string) {
  writeFileSync(join(dir, "test.ten"), source);
  const p = Bun.spawnSync(
    [
      cli,
      "build",
      "test.ten",
      "--entry",
      "lexer.start",
      "-o",
      out,
      "--profile",
      "release",
    ],
    { cwd: dir, timeout: 20000 },
  );
  const r = JSON.parse(p.stdout.toString());
  if (p.exitCode === 0) return null;
  assert.ok([1, 2].includes(p.exitCode!));
  return r.error;
}
function run(out: string, i: number) {
  return Bun.spawnSync([join(dir, out), String(i)], {
    cwd: dir,
    env: { PATH: "" },
    timeout: 1500,
    maxBuffer: 1024 * 1024,
  });
}
function evaluate(row: any, question: string, expected: Buffer[]) {
  assert.deepEqual(
    [row.provider, row.model, row.thinking, row.loaded, row.prompt],
    ["x-herald", "Small", "high", true, replayPrompt(row.revision, question)],
  );
  let body;
  try {
    body = JSON.parse(row.answer).body;
  } catch {
    return { format: "expected JSON" };
  }
  if (
    typeof body !== "string" ||
    /["\/]|\b(fn|read|stdout|stderr|arg|emit|part|size|tokenEnd|skip|lineEnd|valid|setByte|release|start\s*\()/.test(
      body,
    )
  )
    return { format: "only pure body using provided helpers" };
  const error = build(
    lexer.slice(0, start) + "\n" + body + lexer.slice(end),
    "candidate",
  );
  if (error)
    return {
      error,
      bodyLine: error.line - lexer.slice(0, start).split("\n").length,
    };
  for (const [i, input] of inputs.entries()) {
    const result = run("candidate", i);
    if (
      result.exitCode !== 0 ||
      result.stderr.length ||
      !result.stdout.equals(expected[i])
    )
      return {
        input: input.slice(0, 100),
        exit: result.exitCode,
        expected: expected[i].subarray(0, 40).toString("hex"),
        actual: result.stdout.subarray(0, 40).toString("hex"),
      };
  }
  return null;
}
try {
  assert.equal(build(lexer, "reference"), null);
  const expected = inputs.map((x, i) => {
    writeFileSync(join(dir, String(i)), x);
    const p = run("reference", i);
    assert.equal(p.exitCode, 0);
    return p.stdout;
  });
  const raw = rows(join(root, "raw.jsonl"));
  assert.deepEqual(
    raw.map((x) => x.trial),
    [1, 2, 3],
  );
  // Repairs belong to the original diagnostics, even if the new compiler
  // accepts an unchanged answer or finds a different first error.
  const baseline = fresh
    ? null
    : rows(join(root, "score.jsonl")).filter((r) => r.round === 1);
  if (baseline)
    assert.deepEqual(
      baseline.map((r) => r.trial),
      [1, 2, 3],
    );
  const path = join(root, "repairs.jsonl");
  const repairs = existsSync(path) ? rows(path) : [];
  let index = 0;
  for (const r of raw) {
    const failure = evaluate(r, prompt, expected);
    console.log(
      JSON.stringify({
        trial: r.trial,
        round: 1,
        suiteSize: inputs.length,
        failure,
      }),
    );
    const original = baseline ? baseline[r.trial - 1].failure : failure;
    if (!original) continue;
    const question =
      prompt +
      "\nYour answer:\n" +
      r.answer +
      "\nNative validation failed (bodyLine is relative to your submitted body): " +
      JSON.stringify(original) +
      "\nRepair your solution. Check all rules. Return the same JSON format.";
    if (live && !repairs[index]) {
      const answer = await ask(question, skillPath);
      const fix = { trial: r.trial, revision, prompt: question, ...answer };
      appendFileSync(path, JSON.stringify(fix) + "\n");
      repairs.push(fix);
    }
    const fix = repairs[index++];
    assert.equal(fix.trial, r.trial);
    const repaired = evaluate(fix, question, expected);
    // Keep strict scoring. Separately test a standalone first-line object
    // to distinguish extra prose from an incorrect Tenon implementation.
    const firstLine = fix.answer.split("\n")[0];
    const firstLineFailure =
      repaired && "format" in repaired && firstLine !== fix.answer
        ? evaluate({ ...fix, answer: firstLine }, question, expected)
        : undefined;
    console.log(
      JSON.stringify({
        trial: r.trial,
        round: 2,
        suiteSize: inputs.length,
        failure: repaired,
        firstLineFailure,
      }),
    );
  }
  assert.equal(index, repairs.length);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
