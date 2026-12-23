import { prompt } from "./trial";
import { inspect } from "../header/inspect";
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
const original = read("../header/header.ten");
const begin = original.indexOf("{", original.indexOf("fn activated(")) + 1;
const end = original.indexOf("\n}", begin);
const prefix = "module a import lib import other ";
const both = "use lib.run use other.run";
const cases = [
  ["", ""],
  ["use lib.run", ""],
  ["use lib.run", "use lib.run"],
  ["use lib.run", "use other.run"],
  ["use lib.run", "use lib.walk"],
  ["use lib.run", "use lib.walk use other.run"],
  ["use lib.run", "use other.run use lib.walk"],
  ["use lib.run", "use library.run use lib.runner"],
  ["use lib.run", "use lib.rUn"],
  ["use lib.run", "use liB.run"],
  ["use lib.run", "// use lib.run"],
  ["use lib.run", "// 🌲\r\nuse lib // hi\n . run // tail"],
  ["use lib.run", "use other.run //use lib.run\nuse lib.run"],
  [both, both],
  [both, "use other.run use lib.run"],
  ["use lib.run use lib.walk", "use lib.run use lib.walk"],
  ["use lib.run use lib.run", both],
  [both + " use lib.run", both],
  ["use lib . run\n//🌲\nuse lib//c\n.run", both],
  ["use lib . run\n// use lib.walk\nuse lib.walk", both],
  ["use lib.run use other.walk", both + " use lib.walk"],
  ["use lib.walk use other.run use lib.run", "use lib.walk " + both],
  ["use lib.run", "use lib.run2 use lib.run_ use lib.run"],
  ["use other.run", "use lib.run use other.run // eof"],
  ["use lib.run", "use lib.run " + "// x\n".repeat(64)],
  ["use lib.run", "use lib.walk ".repeat(40) + "use lib.run"],
].map(([suffix, methods]) => ({
  source: prefix + suffix,
  methods,
  available: "lib other",
}));
cases.push({
  source: read("../../methods/client.ten"),
  available: "model peek inc",
  methods: "use peek.advance use inc.advance",
});
const dir = mkdtempSync(join(tmpdir(), "tenon-activation-"));
function build(code: string, out: string) {
  writeFileSync(join(dir, "header.ten"), code);
  const r = Bun.spawnSync(
    [
      cli,
      "build",
      "lexer.ten",
      "header.ten",
      "--entry",
      "header.activate",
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
  const { available, methods } = cases[i];
  return inspect(join(dir, exe), join(dir, String(i)), available, methods);
}
try {
  writeFileSync(join(dir, "lexer.ten"), read("../lexer.ten"));
  assert.equal(build(original, "reference"), null);
  const expected = cases.map(({ source }, i) => {
    writeFileSync(join(dir, String(i)), source);
    return run("reference", i);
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
      /["/]|\bfn\b/.test(body) ||
      [...body.matchAll(/([\w.]+)\s*\(/g)].some(
        ([_, name]) => !["lexer.skip", "next", "matches", "len"].includes(name),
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
