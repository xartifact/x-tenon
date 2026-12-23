import { prompt as exprPrompt } from "../expr/trial";
import { prompt as siftPrompt } from "./trial";
import { prompt as storagePrompt } from "../storage/trial";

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

const expr = Bun.argv.includes("--expr");
const storage = Bun.argv.includes("--storage");
const root = expr
  ? join(import.meta.dir, "../expr")
  : storage
    ? join(import.meta.dir, "../storage")
    : import.meta.dir;
const prompt = expr ? exprPrompt : storage ? storagePrompt : siftPrompt;
const allowed = expr
  ? ["tree.get", "tree.put", "header.wordEnd", "node"]
  : storage
    ? ["read", "arg", "len", "zeros", "build", "slice", "stdout"]
    : ["earlier", "swap"];
const cli = resolve(Bun.argv[2] ?? "target/debug/tenon");
const live = Bun.argv.includes("--repair");
const read = (name: string) => readFileSync(join(root, name), "utf8");
const rows = (name: string) =>
  read(name)
    .trim()
    .split("\n")
    .map((x) => JSON.parse(x));
const original = read(
  expr ? "expr.ten" : storage ? "../tree/tree.ten" : "tree-2054.txt",
);
const begin =
  original.indexOf(
    "{",
    original.indexOf(expr ? "fn finish(" : storage ? "fn start(" : "fn sift("),
  ) + 1;
const end = original.indexOf("\n}", begin);
const cases = expr
  ? [
      "x",
      "a+b-c",
      "a==b",
      "a+b<c-1",
      "f()",
      "f(x,g(y+3),a+b)",
      "byte(b,i+2)",
      "slice(buf,a+1,len(buf)-1)",
      "f(g(edit b),take x,read y)",
      "m.f(read(arg(0)),a-b+c)",
      "z+f(x+1)==g(a,b+c)-2",
      "f(".repeat(15) + "0" + ")".repeat(15),
      ...["read ", "take ", "edit ", ""].flatMap((mode) =>
        ["a", "b+1", "a==b", "a+b<c-1", "next(s,p)", "x//🌲\n+1"].map(
          (value) => "g(x,f(" + mode + value + ",k),v)",
        ),
      ),
    ].map((source) => ({ source }))
  : [
      0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 15, 16, 17, 23, 31, 32, 33, 65, 128, 257,
      1024,
    ].flatMap((n) => {
      const keys = Array.from(
        { length: n },
        (_, i) => "k" + String(i).padStart(5, "0"),
      );
      return [
        keys,
        [...keys].reverse(),
        keys.map(
          (_, i) =>
            ["a", "a1", "a_", "b", "aa", "a", "z", "aB"][(i * 5 + n) % 8],
        ),
      ].map((words) => ({
        source:
          "module lib // 🌲\n" +
          words.map((k) => "import " + k + "\n").join(""),
      }));
    });
const validCount = cases.length;
if (expr)
  cases.push(
    ...["f(x+,y)", "x <", "byte(a,)", "f(x,y+2,)", "f(x==y"].map((source) => ({
      source,
    })),
  );
if (storage)
  cases.push(
    ...["", "module", "module x import", "bad x"].map((source) => ({ source })),
  );
const dir = mkdtempSync(join(tmpdir(), "tenon-tree-"));
function build(code: string, out: string) {
  writeFileSync(join(dir, expr ? "expr.ten" : "tree.ten"), code);
  const r = Bun.spawnSync(
    [
      cli,
      "build",
      "lexer.ten",
      "header.ten",
      "names.ten",
      "tree.ten",
      ...(expr ? ["expr.ten"] : []),
      "--entry",
      expr ? "expr.start" : "tree.start",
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
  const path = join(dir, String(i));
  const r = Bun.spawnSync(
    [join(dir, exe), path, ...(expr ? ["0"] : storage ? [] : [path])],
    {
      timeout: 2000,
    },
  );
  return {
    code: r.exitCode,
    error: r.stderr.toString(),
    bytes: r.stdout.toString("hex"),
  };
}
try {
  if (expr) writeFileSync(join(dir, "tree.ten"), read("../tree/tree.ten"));
  writeFileSync(join(dir, "names.ten"), read("../names/names.ten"));
  writeFileSync(join(dir, "header.ten"), read("../header/header.ten"));
  writeFileSync(join(dir, "lexer.ten"), read("../lexer.ten"));
  assert.equal(build(original, "reference"), null);
  const expected = cases.map(({ source }, i) => {
    writeFileSync(join(dir, String(i)), source);
    const r = run("reference", i);
    assert.equal(r.code, i < validCount ? 0 : 1);
    if (expr) assert.equal(r.bytes.length % 20, 10);
    else
      assert.equal(r.bytes.length, 8 * (source.match(/import /g)?.length ?? 0));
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
      /["/]|\bfn\b/.test(body) ||
      [...body.matchAll(/([\w.]+)\s*\(/g)].some(
        ([, name]) => !allowed.includes(name),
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
        return {
          case: i + 1,
          source: cases[i].source.slice(0, 300),
          expected: expected[i].bytes.slice(0, 120),
          actual: actual.bytes.slice(0, 120),
          expectedCode: expected[i].code,
          code: actual.code,
          error: actual.error,
        };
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
