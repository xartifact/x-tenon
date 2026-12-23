import { prompt } from "./trial";

import { replayPrompt } from "../../agent/archive";
import { ask } from "../../../architecture/program/pi/advanced/agent";
import {
  revision,
  skillPath,
} from "../../../architecture/program/frontend/tasks";
import assert from "node:assert/strict";
import { isDeepStrictEqual } from "node:util";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import {
  mkdtempSync,
  rmSync,
  readFileSync,
  writeFileSync,
  appendFileSync,
  existsSync,
} from "node:fs";

const root = import.meta.dir;
const cli = resolve(Bun.argv[2] ?? "target/debug/tenon");
const live = Bun.argv.includes("--repair");
const read = (name: string) => readFileSync(join(root, name), "utf8");
const rows = (name: string) =>
  read(name)
    .trim()
    .split("\n")
    .map((x) => JSON.parse(x));
const original = read("exports.ten");
const begin = original.indexOf("{", original.indexOf("fn exported(")) + 1;
const end = original.indexOf("\n}", begin);
const cases: { source: string }[] = [];
for (const visibility of ["", "pub "]) {
  for (const params of [
    "",
    "self: U64",
    "self: Bool",
    "other: read Bytes, self: edit Bytes",
    "selfish: read Bytes",
    "self: read Bytes",
    "self: edit Bytes",
    "self: take Bytes",
    "self: read Score, delta: U64",
    "self //🌲\n: // mode\n read Bytes",
  ]) {
    cases.push({ source: `module lib ${visibility}fn f(${params}) {}` });
  }
  cases.push({
    source: `module lib ${visibility}fn f<T: Ranked>(self: read T) {}`,
  });
}
cases.push(
  {
    source:
      "module lib pub fn f() {} pub fn g(self: edit Bytes) {} fn h(self: read Bytes) {}",
  },
  { source: "module lib pub // hi\n fn // x\n f // y\n (self: take Bytes) {}" },
  { source: read("../../methods/inc.ten") },
  { source: read("../../methods/peek.ten") },
  { source: read("../../methods/model.ten") },
);
const dir = mkdtempSync(join(tmpdir(), "tenon-exports-"));
function build(code: string, out: string) {
  writeFileSync(join(dir, "exports.ten"), code);
  const r = Bun.spawnSync(
    [
      cli,
      "build",
      "lexer.ten",
      "header.ten",
      "exports.ten",
      "--entry",
      "exports.start",
      "-o",
      out,
      "--profile",
      "release",
    ],
    { cwd: dir, timeout: 20000 },
  );
  if (r.exitCode === 0) return null;
  assert.ok(r.exitCode === 1 || r.exitCode === 2, r.stdout.toString());
  return JSON.parse(r.stdout.toString()).error;
}
function run(exe: string, i: number) {
  const r = Bun.spawnSync([join(dir, exe), join(dir, String(i))], {
    timeout: 3000,
  });
  return {
    code: r.exitCode,
    out: r.stdout.toString(),
    error: r.stderr.toString(),
  };
}
try {
  writeFileSync(join(dir, "header.ten"), read("../header/header.ten"));
  writeFileSync(join(dir, "lexer.ten"), read("../lexer.ten"));
  assert.equal(build(original, "reference"), null);
  const expected = cases.map(({ source }, i) => {
    writeFileSync(join(dir, String(i)), source);
    const r = run("reference", i);
    assert.equal(r.code, 0);
    return r;
  });
  function grade(row: any, question: string) {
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
      /["/]|\b(fn|while)\b/.test(body.replace(/"[A-Za-z0-9()<>:,]*"/g, "")) ||
      [...body.replace(/"[^"]*"/g, "").matchAll(/([\w.]+)\s*\(/g)].some(
        ([_, name]) => !["header.next", "header.matches"].includes(name),
      )
    )
      return { format: "only the requested body and helpers" };
    const error = build(
      original.slice(0, begin) + "\n" + body + original.slice(end),
      "candidate",
    );
    if (error)
      return {
        error,
        bodyLine: error.line - original.slice(0, begin).split("\n").length,
      };
    for (let i = 0; i < cases.length; i++) {
      const actual = run("candidate", i);
      if (!isDeepStrictEqual(expected[i], actual))
        return { case: i + 1, ...cases[i], expected: expected[i], actual };
    }
    return null;
  }
  const raw = rows("raw.jsonl");
  assert.deepEqual(
    raw.map((r) => r.trial),
    [1, 2, 3],
  );
  const path = join(root, "repairs.jsonl");
  const fixes = existsSync(path) ? rows("repairs.jsonl") : [];
  let index = 0;
  for (const r of raw) {
    const failure = grade(r, prompt);
    console.log(
      JSON.stringify({
        trial: r.trial,
        round: 1,
        suiteSize: cases.length,
        failure,
      }),
    );
    if (!failure) continue;
    const question =
      prompt +
      "\nYour answer:\n" +
      r.answer +
      "\nFirst native failure:\n" +
      JSON.stringify(failure) +
      "\nRepair your answer. Return ONLY the requested JSON.";
    if (live && !fixes[index]) {
      const fix = {
        trial: r.trial,
        revision,
        prompt: question,
        ...(await ask(question, skillPath)),
      };
      appendFileSync(path, JSON.stringify(fix) + "\n");
      fixes.push(fix);
    }
    const fix = fixes[index++];
    assert.equal(fix.trial, r.trial);
    console.log(
      JSON.stringify({
        trial: r.trial,
        round: 2,
        suiteSize: cases.length,
        failure: grade(fix, question),
      }),
    );
  }
  assert.equal(index, fixes.length);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
